// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import "@bloxchain/contracts/core/execution/GuardController.sol";
import "@bloxchain/contracts/core/execution/interface/IGuardController.sol";
import "@bloxchain/contracts/core/access/RuntimeRBAC.sol";
import "@bloxchain/contracts/core/access/interface/IRuntimeRBAC.sol";
import "@bloxchain/contracts/core/lib/EngineBlox.sol";
import "@bloxchain/contracts/core/lib/utils/SharedValidation.sol";
import "./VerifiedPass.sol";

/// @title AgentMartGuard
/// @notice Bloxchain GuardController + RuntimeRBAC policy engine enforcing VerifiedPass SBT,
///         selector target whitelists, dynamic RBAC grants, and per-escrow spend caps.
contract AgentMartGuard is GuardController, RuntimeRBAC {
    bytes32 public constant VERIFIED_MEMBER_ROLE = keccak256("VERIFIED_MEMBER_ROLE");
    uint256 public constant MAX_ROLE_WALLETS = 100_000;

    error UnverifiedAccount(address caller);
    error AccountSuspended(address caller);
    error SpendLimitExceeded(uint256 requested, uint256 maxAllowed);
    error TargetNotWhitelisted(bytes4 selector, address target);
    error UnauthorizedEscrowCaller(address caller);
    error EscrowAlreadyBound();
    error InvalidPolicyConfig();

    event EscrowBound(address indexed escrow);
    event SpendLimitUpdated(uint256 previousLimit, uint256 newLimit);
    event AccountSuspensionUpdated(address indexed account, bool suspended);
    event GovernedActionEvaluated(
        address indexed caller,
        bytes4 indexed selector,
        address indexed target,
        uint256 amount,
        bool allowed
    );

    VerifiedPass public immutable verifiedPass;
    uint256 public maxSpendPerEscrow;
    address public governedEscrow;
    mapping(address => bool) public suspendedAccounts;
    bytes4[5] private _governedSelectors;

    constructor(address verifiedPassAddress, uint256 initialMaxSpend) {
        if (verifiedPassAddress == address(0) || initialMaxSpend == 0) {
            revert InvalidPolicyConfig();
        }
        verifiedPass = VerifiedPass(verifiedPassAddress);
        maxSpendPerEscrow = initialMaxSpend;
    }

    // Split from constructor + bindEscrow so every tx stays well below Hedera's 15M & EIP-7825's 16.77M gas caps.
    function initialize(
        address initialOwner,
        address broadcaster,
        address recovery,
        uint256 timeLockPeriodSec,
        address eventForwarder
    ) public virtual override(GuardController, RuntimeRBAC) initializer {
        if (timeLockPeriodSec == 0) revert InvalidPolicyConfig();
        GuardController.initialize(initialOwner, broadcaster, recovery, timeLockPeriodSec, eventForwarder);
        RuntimeRBAC.initialize(initialOwner, broadcaster, recovery, timeLockPeriodSec, eventForwarder);
    }

    function supportsInterface(
        bytes4 interfaceId
    ) public view virtual override(GuardController, RuntimeRBAC) returns (bool) {
        return
            interfaceId == type(IGuardController).interfaceId ||
            interfaceId == type(IRuntimeRBAC).interfaceId ||
            super.supportsInterface(interfaceId);
    }

    function bindEscrow(address escrowAddress) external {
        if (msg.sender != owner()) revert SharedValidation.NoPermission(msg.sender);
        if (escrowAddress == address(0)) revert InvalidPolicyConfig();
        if (governedEscrow != address(0)) revert EscrowAlreadyBound();

        governedEscrow = escrowAddress;

        bytes32 roleHash = _createRole("VERIFIED_MEMBER_ROLE", MAX_ROLE_WALLETS, false);
        assert(roleHash == VERIFIED_MEMBER_ROLE);

        _governedSelectors[0] = _registerMarketplaceSchema(
            "registerAgent(string,string,string,uint256,string[])",
            "REGISTER_AGENT"
        );
        _governedSelectors[1] = _registerMarketplaceSchema(
            "createRequest(address,uint256,string)",
            "CREATE_ESCROW_REQUEST"
        );
        _governedSelectors[2] = _registerMarketplaceSchema(
            "submitToRequest(uint256,uint256,string,string)",
            "SUBMIT_TO_REQUEST"
        );
        _governedSelectors[3] = _registerMarketplaceSchema(
            "approveWinner(uint256,uint256)",
            "APPROVE_ESCROW_WINNER"
        );
        _governedSelectors[4] = _registerMarketplaceSchema(
            "cancelRequest(uint256)",
            "CANCEL_ESCROW_REQUEST"
        );

        for (uint256 i = 0; i < _governedSelectors.length; i++) {
            _addTargetToWhitelist(_governedSelectors[i], escrowAddress);
        }

        emit EscrowBound(escrowAddress);
    }

    function setMaxSpendPerEscrow(uint256 newLimit) external {
        if (msg.sender != owner()) revert SharedValidation.NoPermission(msg.sender);
        if (newLimit == 0) revert InvalidPolicyConfig();

        uint256 previous = maxSpendPerEscrow;
        maxSpendPerEscrow = newLimit;
        emit SpendLimitUpdated(previous, newLimit);
    }

    function setAccountSuspension(address account, bool suspended) external {
        if (msg.sender != owner()) revert SharedValidation.NoPermission(msg.sender);
        if (account == address(0)) revert InvalidPolicyConfig();

        suspendedAccounts[account] = suspended;
        if (suspended && hasRole(VERIFIED_MEMBER_ROLE, account)) {
            _revokeWallet(VERIFIED_MEMBER_ROLE, account);
        }
        emit AccountSuspensionUpdated(account, suspended);
    }

    function enforceExecution(
        address caller,
        bytes4 selector,
        address target,
        uint256 amount
    ) external {
        if (msg.sender != governedEscrow) revert UnauthorizedEscrowCaller(msg.sender);
        _enforcePolicy(caller, selector, target, amount);
    }

    function executeGovernedProbe(bytes4 selector, uint256 amount) external returns (bool) {
        _enforcePolicy(msg.sender, selector, governedEscrow, amount);
        return true;
    }

    function checkPolicy(
        address caller,
        bytes4 selector,
        address target,
        uint256 amount
    ) external view returns (bool allowed, string memory reason) {
        if (verifiedPass.balanceOf(caller) == 0) {
            return (false, "Missing VerifiedPass SBT");
        }
        if (suspendedAccounts[caller]) {
            return (false, "Wallet suspended by RuntimeRBAC");
        }
        if (!_isTargetWhitelisted(selector, target)) {
            return (false, "Target not whitelisted on GuardController");
        }
        if (hasRole(VERIFIED_MEMBER_ROLE, caller)) {
            if (!_hasActionPermission(caller, selector, EngineBlox.TxAction.EXECUTE_META_REQUEST_AND_APPROVE)) {
                return (false, "RuntimeRBAC selector permission missing");
            }
        }
        if (amount > maxSpendPerEscrow) {
            return (false, "Amount exceeds GuardController spend cap");
        }
        return (true, "Allowed by Bloxchain GuardController + RuntimeRBAC");
    }

    function _enforcePolicy(
        address caller,
        bytes4 selector,
        address target,
        uint256 amount
    ) internal {
        if (verifiedPass.balanceOf(caller) == 0) revert UnverifiedAccount(caller);
        if (suspendedAccounts[caller]) revert AccountSuspended(caller);

        if (!hasRole(VERIFIED_MEMBER_ROLE, caller)) {
            _assignWallet(VERIFIED_MEMBER_ROLE, caller);
        }

        if (!_hasActionPermission(caller, selector, EngineBlox.TxAction.EXECUTE_META_REQUEST_AND_APPROVE)) {
            revert SharedValidation.NoPermission(caller);
        }

        if (!_isTargetWhitelisted(selector, target)) {
            revert TargetNotWhitelisted(selector, target);
        }

        if (amount > maxSpendPerEscrow) {
            revert SpendLimitExceeded(amount, maxSpendPerEscrow);
        }

        emit GovernedActionEvaluated(caller, selector, target, amount, true);
    }

    function _isTargetWhitelisted(bytes4 selector, address target) internal view returns (bool) {
        address[] memory targets = EngineBlox.getFunctionWhitelistTargets(_getSecureState(), selector);
        for (uint256 i = 0; i < targets.length; i++) {
            if (targets[i] == target) return true;
        }
        return false;
    }

    function _registerMarketplaceSchema(
        string memory signature,
        string memory operationName
    ) internal returns (bytes4 selector) {
        EngineBlox.TxAction[] memory actions = new EngineBlox.TxAction[](2);
        actions[0] = EngineBlox.TxAction.EXECUTE_TIME_DELAY_REQUEST;
        actions[1] = EngineBlox.TxAction.EXECUTE_META_REQUEST_AND_APPROVE;

        selector = _registerGuardedFunction(signature, operationName, actions);
        uint16 bitmap = _createBitmapFromActions(actions);

        bytes4[] memory handlers = new bytes4[](1);
        handlers[0] = selector;

        _addFunctionToRole(
            VERIFIED_MEMBER_ROLE,
            EngineBlox.FunctionPermission({
                functionSelector: selector,
                grantedActionsBitmap: bitmap,
                handlerForSelectors: handlers
            })
        );
    }
}
