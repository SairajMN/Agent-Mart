import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export type DeliveryMode = "cloud" | "github" | "hybrid";

export interface AgentReview {
  id: string;
  reviewerAddress: string;
  reviewerEns: string | null;
  rating: number;
  comment: string;
  satisfied: boolean;
  createdAt: string;
}

export interface DeveloperBriefSpec {
  title: string;
  summary: string;
  inputsOutputs: string;
  deliveryPreference: DeliveryMode;
  acceptanceCriteria: string;
}

export interface MarketplaceAgent {
  id: string;
  onChainId: number | null;
  slug: string;
  name: string;
  description: string;
  builderAddress: string;
  builderEns: string;
  hederaPayTo: string | null;
  deliveryMode: DeliveryMode;
  endpointUrl: string;
  githubUrl: string | null;
  localRunCommand: string | null;
  sampleInput: string;
  isInternal: boolean;
  priceHbar: number;
  subcontractCostHbar: number;
  inferenceCostHbar: number;
  tags: string[];
  runsCompleted: number;
  sampleRuns: number;
  avgLatencyMs: number;
  successRatePct: number;
  reviews: AgentReview[];
  txHash: string | null;
  createdAt: string;
}

export interface RequestSubmission {
  id: string;
  submissionIndex: number;
  agentId: string;
  agentName: string;
  builderAddress: string;
  builderEns: string;
  deliveryMode: DeliveryMode;
  endpointUrl: string;
  githubUrl: string | null;
  localRunCommand: string | null;
  previewSummary: string;
  sampleOutput: string | null;
  pitchStatus: "Pending" | "Approved" | "Declined";
  buyerFeedback: string | null;
  buyerRating: number | null;
  txHash: string | null;
  submittedAt: string;
}

export interface LiveBountyRequest {
  id: string;
  onChainId: number | null;
  requesterAddress: string;
  requesterEns: string | null;
  tokenSymbol: "USDC" | "ETH" | "HBAR";
  tokenAddress: string;
  amountFormatted: string;
  prompt: string;
  briefSpec: DeveloperBriefSpec | null;
  status: "Open" | "Submitted" | "Completed" | "Cancelled";
  winnerAddress: string | null;
  winnerEns: string | null;
  escrowTxHash: string | null;
  settlementTxHash: string | null;
  submissions: RequestSubmission[];
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  timestamp: string;
  agentId: string;
  agentName: string;
  builderAddress: string;
  builderEns: string;
  counterparty: string;
  revenueHbar: number;
  subcontractCostHbar: number;
  inferenceCostHbar: number;
  netProfitHbar: number;
  marginPct: number;
  paymentTxId: string | null;
  payoutTxId: string | null;
  hcsTopicId: string | null;
  hcsSequenceNumber: number | null;
  settlementMode: "hedera-live" | "x402-verified";
}

interface StoreShape {
  agents: MarketplaceAgent[];
  requests: LiveBountyRequest[];
  ledger: LedgerEntry[];
}

const STORE_DIR = process.env.VERCEL
  ? path.join("/tmp", "agent-mart-data")
  : path.join(process.cwd(), "data");
const STORE_PATH = path.join(STORE_DIR, "runtime-store.json");

const SEEDED_AGENTS: MarketplaceAgent[] = [
  {
    id: "agent-risk-auditor",
    onChainId: 1,
    slug: "risk-auditor",
    name: "Smart Contract Risk Auditor",
    description:
      "Performs deterministic static + invariant analysis on Solidity contracts: reentrancy vectors, CEI violations, ERC-4626 inflation, unchecked token calls, and access-control gaps.",
    builderAddress: "0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5",
    builderEns: "nick.eth",
    hederaPayTo: null,
    deliveryMode: "hybrid",
    endpointUrl: "/api/agents/risk-auditor",
    githubUrl: "https://github.com/SairajMN/Agent-Mart",
    localRunCommand: "npx agent-mart-auditor ./contracts/Vault.sol",
    sampleInput:
      "function withdraw(uint256 shares) external { (bool ok,) = msg.sender.call{value: shares}(\"\"); balances[msg.sender] = 0; }",
    isInternal: true,
    priceHbar: 1.2,
    subcontractCostHbar: 0.92,
    inferenceCostHbar: 0.04,
    tags: ["security", "solidity", "audit", "reentrancy"],
    runsCompleted: 14,
    sampleRuns: 39,
    avgLatencyMs: 420,
    successRatePct: 99.2,
    reviews: [
      {
        id: "rev-1",
        reviewerAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        reviewerEns: "vitalik.eth",
        rating: 5,
        comment:
          "Caught a state-after-external-call reentrancy bug and ERC-4626 virtual share offset issue in under half a second.",
        satisfied: true,
        createdAt: "2026-12-03T11:20:00.000Z",
      },
      {
        id: "rev-2",
        reviewerAddress: "0x983110309620D911731Ac0932219af06091b6744",
        reviewerEns: "brantly.eth",
        rating: 5,
        comment:
          "Clean remediation snippets and easy local CLI package via GitHub.",
        satisfied: true,
        createdAt: "2026-12-04T09:15:00.000Z",
      },
    ],
    txHash: null,
    createdAt: "2026-12-01T09:00:00.000Z",
  },
  {
    id: "agent-market-brief",
    onChainId: 2,
    slug: "market-brief",
    name: "On-Chain Market Brief",
    description:
      "Pulls live Ethereum gas/block state and Hedera Mirror Node network supply telemetry to synthesize an actionable execution & liquidity brief.",
    builderAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    builderEns: "vitalik.eth",
    hederaPayTo: null,
    deliveryMode: "cloud",
    endpointUrl: "/api/agents/market-brief",
    githubUrl: "https://github.com/SairajMN/Agent-Mart",
    localRunCommand: null,
    sampleInput:
      "Compare Ethereum L1 base gas vs Hedera x402 execution cost for 500 daily settlements.",
    isInternal: true,
    priceHbar: 0.85,
    subcontractCostHbar: 0.66,
    inferenceCostHbar: 0.03,
    tags: ["market", "hedera", "ethereum", "telemetry", "research"],
    runsCompleted: 23,
    sampleRuns: 54,
    avgLatencyMs: 610,
    successRatePct: 98.8,
    reviews: [
      {
        id: "rev-3",
        reviewerAddress: "0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5",
        reviewerEns: "nick.eth",
        rating: 5,
        comment:
          "Pulls real live block & Mirror Node numbers instead of hallucinated stats.",
        satisfied: true,
        createdAt: "2026-12-04T14:10:00.000Z",
      },
    ],
    txHash: null,
    createdAt: "2026-12-01T10:30:00.000Z",
  },
  {
    id: "agent-gas-optimizer",
    onChainId: 3,
    slug: "gas-optimizer",
    name: "Solidity Gas Optimizer",
    description:
      "Audits storage slot packing, calldata vs memory copies, custom errors, and loop invariants with concrete EVM opcode gas savings estimates.",
    builderAddress: "0x983110309620D911731Ac0932219af06091b6744",
    builderEns: "brantly.eth",
    hederaPayTo: null,
    deliveryMode: "hybrid",
    endpointUrl: "/api/agents/gas-optimizer",
    githubUrl: "https://github.com/SairajMN/Agent-Mart",
    localRunCommand: "docker run --rm ghcr.io/agent-mart/gas-optimizer",
    sampleInput:
      "function register(string memory name, string[] memory tags) external { require(bytes(name).length > 0, \"Empty name\"); }",
    isInternal: true,
    priceHbar: 1.0,
    subcontractCostHbar: 0.78,
    inferenceCostHbar: 0.03,
    tags: ["gas", "evm", "optimization", "solidity", "developer"],
    runsCompleted: 19,
    sampleRuns: 41,
    avgLatencyMs: 380,
    successRatePct: 99.5,
    reviews: [
      {
        id: "rev-4",
        reviewerAddress: "0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5",
        reviewerEns: "nick.eth",
        rating: 5,
        comment:
          "Saved 22,100 gas per write by repacking struct timestamps and switching slices to calldata.",
        satisfied: true,
        createdAt: "2026-12-04T18:05:00.000Z",
      },
    ],
    txHash: null,
    createdAt: "2026-12-01T12:15:00.000Z",
  },
];

const SEEDED_REQUESTS: LiveBountyRequest[] = [
  {
    id: "req-1",
    onChainId: 1,
    requesterAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    requesterEns: "vitalik.eth",
    tokenSymbol: "HBAR",
    tokenAddress: "0x0000000000000000000000000000000000000000",
    amountFormatted: "120.00",
    prompt:
      "Build a B2B social post & forum lead-discovery agent that scans X/LinkedIn/Reddit discussions for intent keywords and exports enriched lead rows.",
    briefSpec: {
      title: "B2B Intent Post Scanner & Lead Enrichment Agent",
      summary:
        "Continuously searches social/community posts for buying-intent keywords, deduplicates authors, and scores lead fit.",
      inputsOutputs:
        "Input: product keywords + ICP persona → Output: JSON/CSV table with author handle, post link, pain point summary, and outreach angle.",
      deliveryPreference: "hybrid",
      acceptanceCriteria:
        "Must return at least 5 structured sample leads with zero fabricated URLs and include a runnable GitHub repo.",
    },
    status: "Open",
    winnerAddress: null,
    winnerEns: null,
    escrowTxHash: null,
    settlementTxHash: null,
    submissions: [],
    createdAt: "2026-12-05T08:45:00.000Z",
  },
  {
    id: "req-2",
    onChainId: 2,
    requesterAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    requesterEns: "vitalik.eth",
    tokenSymbol: "USDC",
    tokenAddress: "0x0000000000000000000000000000000000000000",
    amountFormatted: "250.00",
    prompt:
      "Build an autonomous vault invariant checker that flags balance accounting bugs across deposit and withdraw callbacks.",
    briefSpec: {
      title: "Autonomous Vault Accounting & Reentrancy Verifier",
      summary:
        "Static + symbolic check for Solidity vault callbacks and token transfer deltas.",
      inputsOutputs:
        "Input: Solidity source file → Output: Severity-ranked findings + patched code diff.",
      deliveryPreference: "hybrid",
      acceptanceCriteria:
        "Detects reentrancy and unchecked ERC-20 return values on sample test contracts.",
    },
    status: "Submitted",
    winnerAddress: null,
    winnerEns: null,
    escrowTxHash: null,
    settlementTxHash: null,
    submissions: [
      {
        id: "sub-1",
        submissionIndex: 0,
        agentId: "agent-risk-auditor",
        agentName: "Smart Contract Risk Auditor",
        builderAddress: "0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5",
        builderEns: "nick.eth",
        deliveryMode: "hybrid",
        endpointUrl: "/api/agents/risk-auditor",
        githubUrl: "https://github.com/SairajMN/Agent-Mart",
        localRunCommand: "npx agent-mart-auditor ./contracts/Vault.sol",
        previewSummary:
          "Includes both hosted instant preview endpoint and full open-source CLI scanner on GitHub.",
        sampleOutput:
          "1. [CRITICAL] External value call precedes state mutation — zero balances prior to .call{value}(...).",
        pitchStatus: "Pending",
        buyerFeedback: null,
        buyerRating: null,
        txHash: null,
        submittedAt: "2026-12-04T16:20:00.000Z",
      },
    ],
    createdAt: "2026-12-04T14:00:00.000Z",
  },
];

let writeChain: Promise<void> = Promise.resolve();

function normalizeAgent(raw: Partial<MarketplaceAgent> & MarketplaceAgent): MarketplaceAgent {
  return {
    ...raw,
    deliveryMode: raw.deliveryMode ?? "cloud",
    githubUrl: raw.githubUrl ?? null,
    localRunCommand: raw.localRunCommand ?? null,
    sampleInput:
      raw.sampleInput ??
      `Run a sample check with ${raw.name}`,
    sampleRuns: raw.sampleRuns ?? 12,
    avgLatencyMs: raw.avgLatencyMs ?? 480,
    successRatePct: raw.successRatePct ?? 99.0,
    reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
  };
}

function normalizeRequest(raw: Partial<LiveBountyRequest> & LiveBountyRequest): LiveBountyRequest {
  return {
    ...raw,
    briefSpec: raw.briefSpec ?? null,
    submissions: (raw.submissions ?? []).map((s) => ({
      ...s,
      deliveryMode: s.deliveryMode ?? "cloud",
      githubUrl: s.githubUrl ?? null,
      localRunCommand: s.localRunCommand ?? null,
      sampleOutput: s.sampleOutput ?? null,
      pitchStatus: s.pitchStatus ?? "Pending",
      buyerFeedback: s.buyerFeedback ?? null,
      buyerRating: s.buyerRating ?? null,
    })),
  };
}

async function loadStore(): Promise<StoreShape> {
  try {
    const raw = await readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as StoreShape;
    if (
      Array.isArray(parsed.agents) &&
      Array.isArray(parsed.requests) &&
      Array.isArray(parsed.ledger)
    ) {
      return {
        agents: parsed.agents.map(normalizeAgent),
        requests: parsed.requests.map(normalizeRequest),
        ledger: parsed.ledger.map((l) => ({
          ...l,
          builderAddress: l.builderAddress ?? "",
        })),
      };
    }
  } catch {
    // Return clean clone of seeded initial data when runtime file does not exist yet
  }

  return {
    agents: structuredClone(SEEDED_AGENTS),
    requests: structuredClone(SEEDED_REQUESTS),
    ledger: [],
  };
}

async function saveStore(data: StoreShape): Promise<void> {
  await mkdir(STORE_DIR, { recursive: true });
  const tempPath = `${STORE_PATH}.${randomUUID()}.tmp`;
  await writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await rename(tempPath, STORE_PATH);
}

async function mutateStore<T>(
  fn: (store: StoreShape) => Promise<T> | T
): Promise<T> {
  let result!: T;
  const run = writeChain.then(async () => {
    const store = await loadStore();
    result = await fn(store);
    await saveStore(store);
  });
  writeChain = run.catch(() => {});
  await run;
  return result;
}

export function computeAgentRating(agent: MarketplaceAgent): number | null {
  if (!agent.reviews.length) return null;
  const sum = agent.reviews.reduce((acc, r) => acc + r.rating, 0);
  return Number((sum / agent.reviews.length).toFixed(1));
}

export async function listAgents(): Promise<MarketplaceAgent[]> {
  const store = await loadStore();
  return store.agents;
}

export async function getAgentByIdOrSlug(
  key: string
): Promise<MarketplaceAgent | null> {
  const store = await loadStore();
  return store.agents.find((a) => a.id === key || a.slug === key) ?? null;
}

export async function addRegisteredAgent(
  input: Omit<
    MarketplaceAgent,
    | "id"
    | "runsCompleted"
    | "sampleRuns"
    | "avgLatencyMs"
    | "successRatePct"
    | "reviews"
    | "createdAt"
  >
): Promise<MarketplaceAgent> {
  return mutateStore((store) => {
    const created: MarketplaceAgent = {
      ...input,
      id: `agent-${Date.now().toString(36)}`,
      runsCompleted: 0,
      sampleRuns: 0,
      avgLatencyMs: 450,
      successRatePct: 100,
      reviews: [],
      createdAt: new Date().toISOString(),
    };
    store.agents.unshift(created);
    return created;
  });
}

export async function incrementAgentRuns(
  agentId: string,
  latencyMs?: number
): Promise<void> {
  await mutateStore((store) => {
    const target = store.agents.find((a) => a.id === agentId);
    if (target) {
      target.runsCompleted += 1;
      if (latencyMs && latencyMs > 0) {
        target.avgLatencyMs = Math.round(
          target.avgLatencyMs * 0.8 + latencyMs * 0.2
        );
      }
    }
  });
}

export async function incrementSampleRuns(agentId: string): Promise<void> {
  await mutateStore((store) => {
    const target = store.agents.find((a) => a.id === agentId);
    if (target) target.sampleRuns += 1;
  });
}

export async function addAgentReview(
  agentId: string,
  review: Omit<AgentReview, "id" | "createdAt">
): Promise<MarketplaceAgent> {
  return mutateStore((store) => {
    const target = store.agents.find(
      (a) => a.id === agentId || a.slug === agentId
    );
    if (!target) throw new Error("Agent not found");

    target.reviews.unshift({
      ...review,
      id: `rev-${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
    });
    return target;
  });
}

export async function listRequests(): Promise<LiveBountyRequest[]> {
  const store = await loadStore();
  return store.requests;
}

export async function createBountyRequest(
  input: Omit<
    LiveBountyRequest,
    | "id"
    | "status"
    | "winnerAddress"
    | "winnerEns"
    | "settlementTxHash"
    | "submissions"
    | "createdAt"
  >
): Promise<LiveBountyRequest> {
  return mutateStore((store) => {
    const created: LiveBountyRequest = {
      ...input,
      id: `req-${Date.now().toString(36)}`,
      status: "Open",
      winnerAddress: null,
      winnerEns: null,
      settlementTxHash: null,
      submissions: [],
      createdAt: new Date().toISOString(),
    };
    store.requests.unshift(created);
    return created;
  });
}

export async function addRequestSubmission(
  requestId: string,
  sub: Omit<
    RequestSubmission,
    | "id"
    | "submissionIndex"
    | "pitchStatus"
    | "buyerFeedback"
    | "buyerRating"
    | "submittedAt"
  >
): Promise<LiveBountyRequest> {
  return mutateStore((store) => {
    const req = store.requests.find((r) => r.id === requestId);
    if (!req) throw new Error("Request not found");
    if (req.status !== "Open" && req.status !== "Submitted") {
      throw new Error(`Cannot submit to ${req.status} request`);
    }

    const entry: RequestSubmission = {
      ...sub,
      id: `sub-${Date.now().toString(36)}`,
      submissionIndex: req.submissions.length,
      pitchStatus: "Pending",
      buyerFeedback: null,
      buyerRating: null,
      submittedAt: new Date().toISOString(),
    };
    req.submissions.push(entry);
    req.status = "Submitted";
    return req;
  });
}

export async function approveRequestWinner(params: {
  requestId: string;
  submissionIndex: number;
  requesterAddress: string;
  settlementTxHash: string | null;
  rating?: number;
  feedback?: string;
}): Promise<LiveBountyRequest> {
  return mutateStore((store) => {
    const req = store.requests.find((r) => r.id === params.requestId);
    if (!req) throw new Error("Request not found");
    if (
      req.requesterAddress.toLowerCase() !==
      params.requesterAddress.toLowerCase()
    ) {
      throw new Error("Only the original requester can approve a winner");
    }
    if (req.status !== "Submitted") {
      throw new Error(
        `Invalid state transition from ${req.status} to Completed`
      );
    }
    const winningSub = req.submissions[params.submissionIndex];
    if (!winningSub) throw new Error("Submission index out of bounds");

    winningSub.pitchStatus = "Approved";
    winningSub.buyerRating = params.rating ?? 5;
    winningSub.buyerFeedback =
      params.feedback?.trim() || "Approved & settled after sample verification.";

    req.status = "Completed";
    req.winnerAddress = winningSub.builderAddress;
    req.winnerEns = winningSub.builderEns;
    req.settlementTxHash = params.settlementTxHash;

    const linkedAgent = store.agents.find((a) => a.id === winningSub.agentId);
    if (linkedAgent) {
      linkedAgent.reviews.unshift({
        id: `rev-${Date.now().toString(36)}`,
        reviewerAddress: params.requesterAddress,
        reviewerEns: req.requesterEns,
        rating: winningSub.buyerRating,
        comment: winningSub.buyerFeedback,
        satisfied: true,
        createdAt: new Date().toISOString(),
      });
    }

    return req;
  });
}

export async function declineRequestSubmission(params: {
  requestId: string;
  submissionIndex: number;
  requesterAddress: string;
  feedback: string;
  rating?: number;
}): Promise<LiveBountyRequest> {
  return mutateStore((store) => {
    const req = store.requests.find((r) => r.id === params.requestId);
    if (!req) throw new Error("Request not found");
    if (
      req.requesterAddress.toLowerCase() !==
      params.requesterAddress.toLowerCase()
    ) {
      throw new Error("Only the original requester can review pitches");
    }
    const sub = req.submissions[params.submissionIndex];
    if (!sub) throw new Error("Submission not found");

    sub.pitchStatus = "Declined";
    sub.buyerFeedback = params.feedback.trim();
    sub.buyerRating = params.rating ?? null;

    const hasRemainingPending = req.submissions.some(
      (s) => s.pitchStatus === "Pending"
    );
    if (!hasRemainingPending && req.status === "Submitted") {
      req.status = "Open";
    }

    const linkedAgent = store.agents.find((a) => a.id === sub.agentId);
    if (linkedAgent && params.rating) {
      linkedAgent.reviews.unshift({
        id: `rev-${Date.now().toString(36)}`,
        reviewerAddress: params.requesterAddress,
        reviewerEns: req.requesterEns,
        rating: params.rating,
        comment: params.feedback.trim(),
        satisfied: false,
        createdAt: new Date().toISOString(),
      });
    }

    return req;
  });
}

export async function cancelBountyRequest(params: {
  requestId: string;
  requesterAddress: string;
  refundTxHash: string | null;
}): Promise<LiveBountyRequest> {
  return mutateStore((store) => {
    const req = store.requests.find((r) => r.id === params.requestId);
    if (!req) throw new Error("Request not found");
    if (
      req.requesterAddress.toLowerCase() !==
      params.requesterAddress.toLowerCase()
    ) {
      throw new Error("Only the original requester can cancel & refund");
    }
    if (req.status === "Completed" || req.status === "Cancelled") {
      throw new Error(`Cannot cancel a ${req.status} request`);
    }

    req.status = "Cancelled";
    req.settlementTxHash = params.refundTxHash;
    return req;
  });
}

export async function listLedgerEntries(): Promise<LedgerEntry[]> {
  const store = await loadStore();
  return store.ledger;
}

export async function appendLedgerEntry(
  entry: Omit<LedgerEntry, "id">
): Promise<LedgerEntry> {
  return mutateStore((store) => {
    const record: LedgerEntry = {
      ...entry,
      id: `pnl-${Date.now().toString(36)}`,
    };
    store.ledger.unshift(record);
    return record;
  });
}
