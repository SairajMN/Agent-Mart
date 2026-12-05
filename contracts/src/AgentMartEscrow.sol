// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./VerifiedPass.sol";
import "./AgentMartGuard.sol";

/// @title AgentMartEscrow
/// @notice Non-custodial, adminless agent registry and bounty escrow gated by VerifiedPass SBT
///         and Bloxchain GuardController / RuntimeRBAC policies.
contract AgentMartEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum RequestStatus {
        Open,
        Submitted,
        Completed,
        Cancelled
    }

    struct Agent {
        uint256 id;
        address builder;
        string name;
        string ensName;
        string endpointUrl;
        uint256 pricePerRun;
        string[] tags;
        bool active;
        uint64 createdAt;
    }

    struct EscrowRequest {
        uint256 id;
        address requester;
        address token;
        uint256 amount;
        string prompt;
        RequestStatus status;
        address winner;
        uint64 createdAt;
    }

    struct Submission {
        uint256 agentId;
        address builder;
        string endpointUrl;
        string previewSummary;
        uint64 submittedAt;
    }

    error ZeroAddress();
    error InvalidAmount();
    error EmptyField();
    error UnverifiedCaller(address caller);
    error AgentNotFound(uint256 agentId);
    error NotAgentBuilder(address caller, address builder);
    error RequestNotFound(uint256 requestId);
    error NotRequester(address caller, address requester);
    error InvalidRequestState(uint256 requestId, RequestStatus current);
    error InvalidSubmission(uint256 requestId, uint256 submissionIndex);
    error NativeValueMismatch(uint256 expected, uint256 actual);
    error UnsupportedFeeOnTransferToken();
    error NativeTransferFailed();

    event AgentRegistered(
        uint256 indexed agentId,
        address indexed builder,
        string name,
        string ensName,
        string endpointUrl,
        uint256 pricePerRun
    );
    event RequestCreated(
        uint256 indexed requestId,
        address indexed requester,
        address indexed token,
        uint256 amount,
        string prompt
    );
    event SubmissionAdded(
        uint256 indexed requestId,
        uint256 indexed submissionIndex,
        address indexed builder,
        uint256 agentId,
        string endpointUrl
    );
    event WinnerApproved(
        uint256 indexed requestId,
        address indexed winner,
        address indexed token,
        uint256 amount
    );
    event RequestCancelled(
        uint256 indexed requestId,
        address indexed requester,
        address indexed token,
        uint256 amount
    );

    VerifiedPass public immutable verifiedPass;
    AgentMartGuard public immutable guard;

    uint256 public agentCount;
    uint256 public requestCount;

    mapping(uint256 => Agent) private _agents;
    mapping(uint256 => EscrowRequest) public requests;
    mapping(uint256 => Submission[]) private _submissions;

    modifier onlyVerified() {
        if (verifiedPass.balanceOf(msg.sender) == 0) {
            revert UnverifiedCaller(msg.sender);
        }
        _;
    }

    constructor(address verifiedPassAddress, address guardAddress) {
        if (verifiedPassAddress == address(0) || guardAddress == address(0)) {
            revert ZeroAddress();
        }
        verifiedPass = VerifiedPass(verifiedPassAddress);
        guard = AgentMartGuard(guardAddress);
    }

    function registerAgent(
        string calldata name,
        string calldata ensName,
        string calldata endpointUrl,
        uint256 pricePerRun,
        string[] calldata tags
    ) external onlyVerified returns (uint256 agentId) {
        if (bytes(name).length == 0 || bytes(endpointUrl).length == 0) revert EmptyField();
        if (pricePerRun == 0) revert InvalidAmount();

        guard.enforceExecution(msg.sender, this.registerAgent.selector, address(this), pricePerRun);

        agentId = ++agentCount;
        Agent storage agent = _agents[agentId];
        agent.id = agentId;
        agent.builder = msg.sender;
        agent.name = name;
        agent.ensName = ensName;
        agent.endpointUrl = endpointUrl;
        agent.pricePerRun = pricePerRun;
        agent.active = true;
        agent.createdAt = uint64(block.timestamp);

        for (uint256 i = 0; i < tags.length; i++) {
            agent.tags.push(tags[i]);
        }

        emit AgentRegistered(agentId, msg.sender, name, ensName, endpointUrl, pricePerRun);
    }

    function createRequest(
        address token,
        uint256 amount,
        string calldata prompt
    ) external payable nonReentrant onlyVerified returns (uint256 requestId) {
        if (amount == 0) revert InvalidAmount();
        if (bytes(prompt).length == 0) revert EmptyField();

        if (token == address(0)) {
            if (msg.value != amount) revert NativeValueMismatch(amount, msg.value);
        } else {
            if (msg.value != 0) revert NativeValueMismatch(0, msg.value);
        }

        guard.enforceExecution(msg.sender, this.createRequest.selector, address(this), amount);

        requestId = ++requestCount;
        requests[requestId] = EscrowRequest({
            id: requestId,
            requester: msg.sender,
            token: token,
            amount: amount,
            prompt: prompt,
            status: RequestStatus.Open,
            winner: address(0),
            createdAt: uint64(block.timestamp)
        });

        if (token != address(0)) {
            uint256 balanceBefore = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
            uint256 received = IERC20(token).balanceOf(address(this)) - balanceBefore;
            if (received != amount) revert UnsupportedFeeOnTransferToken();
        }

        emit RequestCreated(requestId, msg.sender, token, amount, prompt);
    }

    function submitToRequest(
        uint256 requestId,
        uint256 agentId,
        string calldata endpointUrl,
        string calldata previewSummary
    ) external onlyVerified returns (uint256 submissionIndex) {
        EscrowRequest storage req = requests[requestId];
        if (req.requester == address(0)) revert RequestNotFound(requestId);
        if (req.status != RequestStatus.Open && req.status != RequestStatus.Submitted) {
            revert InvalidRequestState(requestId, req.status);
        }
        if (bytes(endpointUrl).length == 0) revert EmptyField();

        if (agentId != 0) {
            Agent storage agent = _agents[agentId];
            if (agent.id == 0 || !agent.active) revert AgentNotFound(agentId);
            if (agent.builder != msg.sender) revert NotAgentBuilder(msg.sender, agent.builder);
        }

        guard.enforceExecution(msg.sender, this.submitToRequest.selector, address(this), 0);

        if (req.status == RequestStatus.Open) {
            req.status = RequestStatus.Submitted;
        }

        submissionIndex = _submissions[requestId].length;
        _submissions[requestId].push(
            Submission({
                agentId: agentId,
                builder: msg.sender,
                endpointUrl: endpointUrl,
                previewSummary: previewSummary,
                submittedAt: uint64(block.timestamp)
            })
        );

        emit SubmissionAdded(requestId, submissionIndex, msg.sender, agentId, endpointUrl);
    }

    function approveWinner(
        uint256 requestId,
        uint256 submissionIndex
    ) external nonReentrant onlyVerified {
        EscrowRequest storage req = requests[requestId];
        if (req.requester == address(0)) revert RequestNotFound(requestId);
        if (msg.sender != req.requester) revert NotRequester(msg.sender, req.requester);
        if (req.status != RequestStatus.Submitted) {
            revert InvalidRequestState(requestId, req.status);
        }
        if (submissionIndex >= _submissions[requestId].length) {
            revert InvalidSubmission(requestId, submissionIndex);
        }

        address winner = _submissions[requestId][submissionIndex].builder;
        if (winner == address(0)) revert ZeroAddress();

        guard.enforceExecution(msg.sender, this.approveWinner.selector, address(this), 0);

        req.status = RequestStatus.Completed;
        req.winner = winner;
        uint256 payout = req.amount;
        address token = req.token;

        emit WinnerApproved(requestId, winner, token, payout);

        _payout(token, winner, payout);
    }

    function cancelRequest(uint256 requestId) external nonReentrant onlyVerified {
        EscrowRequest storage req = requests[requestId];
        if (req.requester == address(0)) revert RequestNotFound(requestId);
        if (msg.sender != req.requester) revert NotRequester(msg.sender, req.requester);
        if (req.status != RequestStatus.Open && req.status != RequestStatus.Submitted) {
            revert InvalidRequestState(requestId, req.status);
        }

        // Cancellation refunds locked funds to the requester without guard blocking so user capital is never trapped.
        req.status = RequestStatus.Cancelled;
        uint256 refund = req.amount;
        address token = req.token;

        emit RequestCancelled(requestId, msg.sender, token, refund);

        _payout(token, req.requester, refund);
    }

    function getAgent(uint256 agentId) external view returns (Agent memory) {
        if (_agents[agentId].id == 0) revert AgentNotFound(agentId);
        return _agents[agentId];
    }

    function getSubmissions(uint256 requestId) external view returns (Submission[] memory) {
        return _submissions[requestId];
    }

    function _payout(address token, address recipient, uint256 amount) internal {
        if (token == address(0)) {
            (bool ok, ) = recipient.call{value: amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            IERC20(token).safeTransfer(recipient, amount);
        }
    }
}
