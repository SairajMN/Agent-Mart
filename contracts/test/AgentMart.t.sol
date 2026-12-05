// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import "forge-std/Test.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/utils/Strings.sol";
import "@bloxchain/contracts/core/execution/interface/IGuardController.sol";
import "@bloxchain/contracts/core/access/interface/IRuntimeRBAC.sol";
import "@bloxchain/contracts/core/security/interface/ISecureOwnable.sol";
import "../src/VerifiedPass.sol";
import "../src/AgentMartGuard.sol";
import "../src/AgentMartEscrow.sol";

contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract ReentrantBuilder {
    AgentMartEscrow public escrow;
    VerifiedPass public pass;
    uint256 public targetRequestId;
    bool public attackTriggered;

    constructor(VerifiedPass _pass, AgentMartEscrow _escrow) {
        pass = _pass;
        escrow = _escrow;
    }

    function setup() external returns (uint256 agentId) {
        pass.mint();
        string[] memory tags = new string[](1);
        tags[0] = "security";
        agentId = escrow.registerAgent(
            "Malicious Agent",
            "malicious.eth",
            "https://agent.example.com/run",
            1 ether,
            tags
        );
    }

    function submit(uint256 requestId, uint256 agentId) external {
        targetRequestId = requestId;
        escrow.submitToRequest(
            requestId,
            agentId,
            "https://agent.example.com/run",
            "Preview output"
        );
    }

    receive() external payable {
        if (!attackTriggered) {
            attackTriggered = true;
            // Attempt reentrant payout before outer call finishes
            escrow.approveWinner(targetRequestId, 0);
        }
    }
}

contract AgentMartTest is Test {
    VerifiedPass internal pass;
    AgentMartGuard internal guard;
    AgentMartEscrow internal escrow;
    MockUSDC internal usdc;

    address internal owner = makeAddr("owner");
    address internal broadcaster = makeAddr("broadcaster");
    address internal recovery = makeAddr("recovery");
    address internal requester = makeAddr("requester");
    address internal builder = makeAddr("builder");
    address internal unverified = makeAddr("unverified");

    uint256 internal constant MAX_SPEND = 5_000e6;

    function setUp() public {
        vm.startPrank(owner);
        pass = new VerifiedPass();
        guard = new AgentMartGuard(address(pass), MAX_SPEND);
        guard.initialize(owner, broadcaster, recovery, 1 days, address(0));
        escrow = new AgentMartEscrow(address(pass), address(guard));
        guard.bindEscrow(address(escrow));
        vm.stopPrank();

        usdc = new MockUSDC();
        usdc.mint(requester, 20_000e6);
        vm.deal(requester, 100 ether);
        vm.deal(builder, 10 ether);
    }

    function test_SoulboundPassLockAndSingleMint() public {
        vm.startPrank(requester);
        uint256 tokenId = pass.mint();
        assertEq(tokenId, 1);
        assertTrue(pass.isVerified(requester));
        assertEq(pass.balanceOf(requester), 1);

        string memory uri = pass.tokenURI(tokenId);
        assertTrue(bytes(uri).length > 100);

        vm.expectRevert(abi.encodeWithSelector(VerifiedPass.AlreadyVerified.selector, requester));
        pass.mint();

        vm.expectRevert(VerifiedPass.SoulboundTransferBlocked.selector);
        pass.transferFrom(requester, builder, tokenId);

        vm.expectRevert(VerifiedPass.SoulboundTransferBlocked.selector);
        pass.safeTransferFrom(requester, builder, tokenId);

        vm.expectRevert(VerifiedPass.SoulboundTransferBlocked.selector);
        pass.approve(builder, tokenId);

        vm.expectRevert(VerifiedPass.SoulboundTransferBlocked.selector);
        pass.setApprovalForAll(builder, true);
        vm.stopPrank();
    }

    function test_UnverifiedUsersRejectedAcrossAllGates() public {
        string[] memory tags = new string[](1);
        tags[0] = "audit";

        vm.startPrank(unverified);
        vm.expectRevert(abi.encodeWithSelector(AgentMartEscrow.UnverifiedCaller.selector, unverified));
        escrow.registerAgent("AuditBot", "audit.eth", "https://api.example.com/audit", 10e6, tags);

        vm.expectRevert(abi.encodeWithSelector(AgentMartEscrow.UnverifiedCaller.selector, unverified));
        escrow.createRequest(address(usdc), 100e6, "Audit my vault");

        vm.expectRevert(abi.encodeWithSelector(AgentMartEscrow.UnverifiedCaller.selector, unverified));
        escrow.submitToRequest(1, 0, "https://api.example.com/audit", "Summary");

        vm.expectRevert(abi.encodeWithSelector(AgentMartEscrow.UnverifiedCaller.selector, unverified));
        escrow.approveWinner(1, 0);

        vm.expectRevert(abi.encodeWithSelector(AgentMartGuard.UnverifiedAccount.selector, unverified));
        guard.executeGovernedProbe(escrow.createRequest.selector, 50e6);
        vm.stopPrank();
    }

    function test_BloxchainGovernanceAllowedAndRejectedFlows() public {
        assertTrue(guard.supportsInterface(type(IGuardController).interfaceId));
        assertTrue(guard.supportsInterface(type(IRuntimeRBAC).interfaceId));

        vm.prank(requester);
        pass.mint();

        // Allowed governed probe enrolls requester in VERIFIED_MEMBER_ROLE and passes whitelist + spend cap
        vm.prank(requester);
        bool ok = guard.executeGovernedProbe(escrow.createRequest.selector, 250e6);
        assertTrue(ok);
        assertTrue(guard.hasRole(guard.VERIFIED_MEMBER_ROLE(), requester));

        // Rejected governed probe when exceeding Bloxchain spend cap
        vm.prank(requester);
        vm.expectRevert(
            abi.encodeWithSelector(AgentMartGuard.SpendLimitExceeded.selector, MAX_SPEND + 1, MAX_SPEND)
        );
        guard.executeGovernedProbe(escrow.createRequest.selector, MAX_SPEND + 1);

        // Rejected when suspended in RuntimeRBAC
        vm.prank(owner);
        guard.setAccountSuspension(requester, true);
        assertFalse(guard.hasRole(guard.VERIFIED_MEMBER_ROLE(), requester));

        vm.prank(requester);
        vm.expectRevert(abi.encodeWithSelector(AgentMartGuard.AccountSuspended.selector, requester));
        guard.executeGovernedProbe(escrow.createRequest.selector, 100e6);
    }

    function test_FullERC20EscrowLifecycle() public {
        vm.prank(requester);
        pass.mint();

        vm.prank(builder);
        pass.mint();

        string[] memory tags = new string[](2);
        tags[0] = "solidity";
        tags[1] = "security";

        vm.prank(builder);
        uint256 agentId = escrow.registerAgent(
            "Sentinel Auditor",
            "sentinel.eth",
            "https://sentinel.example.com/run",
            15e6,
            tags
        );
        assertEq(agentId, 1);

        vm.startPrank(requester);
        usdc.approve(address(escrow), 500e6);
        uint256 requestId = escrow.createRequest(
            address(usdc),
            500e6,
            "Audit ERC-4626 vault share inflation edge cases"
        );
        vm.stopPrank();

        // Cannot approve before any submission (strict Open -> Submitted transition)
        vm.prank(requester);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentMartEscrow.InvalidRequestState.selector,
                requestId,
                AgentMartEscrow.RequestStatus.Open
            )
        );
        escrow.approveWinner(requestId, 0);

        vm.prank(builder);
        uint256 subIdx = escrow.submitToRequest(
            requestId,
            agentId,
            "https://sentinel.example.com/run",
            "Detected 1 virtual offset rounding issue"
        );
        assertEq(subIdx, 0);

        uint256 builderBefore = usdc.balanceOf(builder);
        vm.prank(requester);
        escrow.approveWinner(requestId, 0);

        assertEq(usdc.balanceOf(builder) - builderBefore, 500e6);
        assertEq(usdc.balanceOf(address(escrow)), 0);

        (, , , , , AgentMartEscrow.RequestStatus finalStatus, address winner, ) = escrow.requests(requestId);
        assertEq(uint256(finalStatus), uint256(AgentMartEscrow.RequestStatus.Completed));
        assertEq(winner, builder);

        // Cannot re-approve or cancel once Completed
        vm.startPrank(requester);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentMartEscrow.InvalidRequestState.selector,
                requestId,
                AgentMartEscrow.RequestStatus.Completed
            )
        );
        escrow.approveWinner(requestId, 0);

        vm.expectRevert(
            abi.encodeWithSelector(
                AgentMartEscrow.InvalidRequestState.selector,
                requestId,
                AgentMartEscrow.RequestStatus.Completed
            )
        );
        escrow.cancelRequest(requestId);
        vm.stopPrank();
    }

    function test_CancelRefundsRequesterEvenAfterPolicyTightening() public {
        vm.prank(requester);
        pass.mint();

        vm.startPrank(requester);
        usdc.approve(address(escrow), 1_000e6);
        uint256 requestId = escrow.createRequest(address(usdc), 1_000e6, "Index uniswap v4 hooks");
        vm.stopPrank();

        // Tighten spend limit below locked escrow; cancellation must never trap user funds
        vm.prank(owner);
        guard.setMaxSpendPerEscrow(10e6);

        uint256 beforeRefund = usdc.balanceOf(requester);
        vm.prank(requester);
        escrow.cancelRequest(requestId);

        assertEq(usdc.balanceOf(requester) - beforeRefund, 1_000e6);
    }

    function test_ReentrancyAttackOnNativePayoutBlocked() public {
        vm.prank(owner);
        guard.setMaxSpendPerEscrow(10 ether);

        vm.prank(requester);
        pass.mint();

        ReentrantBuilder attacker = new ReentrantBuilder(pass, escrow);
        uint256 agentId = attacker.setup();

        vm.prank(requester);
        uint256 requestId = escrow.createRequest{value: 2 ether}(
            address(0),
            2 ether,
            "Optimize calldata packing"
        );

        attacker.submit(requestId, agentId);

        vm.prank(requester);
        vm.expectRevert(AgentMartEscrow.NativeTransferFailed.selector);
        escrow.approveWinner(requestId, 0);

        // Funds remain intact in escrow after failed reentrant payout
        assertEq(address(escrow).balance, 2 ether);
    }
}
