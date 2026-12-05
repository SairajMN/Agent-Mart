import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export interface MarketplaceAgent {
  id: string;
  onChainId: number | null;
  slug: string;
  name: string;
  description: string;
  builderAddress: string;
  builderEns: string;
  hederaPayTo: string | null;
  endpointUrl: string;
  isInternal: boolean;
  priceHbar: number;
  subcontractCostHbar: number;
  inferenceCostHbar: number;
  tags: string[];
  runsCompleted: number;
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
  endpointUrl: string;
  previewSummary: string;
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

const STORE_DIR = path.join(process.cwd(), "data");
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
    endpointUrl: "/api/agents/risk-auditor",
    isInternal: true,
    priceHbar: 1.2,
    subcontractCostHbar: 0.92,
    inferenceCostHbar: 0.04,
    tags: ["security", "solidity", "audit", "reentrancy"],
    runsCompleted: 14,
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
    endpointUrl: "/api/agents/market-brief",
    isInternal: true,
    priceHbar: 0.85,
    subcontractCostHbar: 0.66,
    inferenceCostHbar: 0.03,
    tags: ["market", "hedera", "ethereum", "telemetry", "defi"],
    runsCompleted: 23,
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
    endpointUrl: "/api/agents/gas-optimizer",
    isInternal: true,
    priceHbar: 1.0,
    subcontractCostHbar: 0.78,
    inferenceCostHbar: 0.03,
    tags: ["gas", "evm", "optimization", "solidity"],
    runsCompleted: 19,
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
    tokenSymbol: "USDC",
    tokenAddress: "0x0000000000000000000000000000000000000000",
    amountFormatted: "250.00",
    prompt:
      "Build an autonomous Uniswap v4 hook invariant checker that flags non-monotonic delta accounting across beforeSwap and afterSwap callbacks.",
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
        endpointUrl: "/api/agents/risk-auditor",
        previewSummary:
          "Flags BalanceDelta sign inversions, transient storage lock bypasses, and unguarded hookData decoding.",
        txHash: null,
        submittedAt: "2026-12-04T16:20:00.000Z",
      },
    ],
    createdAt: "2026-12-04T14:00:00.000Z",
  },
  {
    id: "req-2",
    onChainId: 2,
    requesterAddress: "0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5",
    requesterEns: "nick.eth",
    tokenSymbol: "ETH",
    tokenAddress: "0x0000000000000000000000000000000000000000",
    amountFormatted: "0.15",
    prompt:
      "Monitor Hedera HTS USDC bridge liquidity depth vs Ethereum Sepolia settlement latency and emit JSON alerts.",
    status: "Open",
    winnerAddress: null,
    winnerEns: null,
    escrowTxHash: null,
    settlementTxHash: null,
    submissions: [],
    createdAt: "2026-12-05T08:45:00.000Z",
  },
];

let writeChain: Promise<void> = Promise.resolve();

async function loadStore(): Promise<StoreShape> {
  try {
    const raw = await readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as StoreShape;
    if (
      Array.isArray(parsed.agents) &&
      Array.isArray(parsed.requests) &&
      Array.isArray(parsed.ledger)
    ) {
      return parsed;
    }
  } catch {
    // Initialize store on first access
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

async function mutateStore<T>(fn: (store: StoreShape) => Promise<T> | T): Promise<T> {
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

export async function listAgents(): Promise<MarketplaceAgent[]> {
  const store = await loadStore();
  return store.agents;
}

export async function getAgentByIdOrSlug(key: string): Promise<MarketplaceAgent | null> {
  const store = await loadStore();
  return (
    store.agents.find((a) => a.id === key || a.slug === key) ?? null
  );
}

export async function addRegisteredAgent(
  input: Omit<MarketplaceAgent, "id" | "runsCompleted" | "createdAt">
): Promise<MarketplaceAgent> {
  return mutateStore((store) => {
    const created: MarketplaceAgent = {
      ...input,
      id: `agent-${Date.now().toString(36)}`,
      runsCompleted: 0,
      createdAt: new Date().toISOString(),
    };
    store.agents.unshift(created);
    return created;
  });
}

export async function incrementAgentRuns(agentId: string): Promise<void> {
  await mutateStore((store) => {
    const target = store.agents.find((a) => a.id === agentId);
    if (target) target.runsCompleted += 1;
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
  sub: Omit<RequestSubmission, "id" | "submissionIndex" | "submittedAt">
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
      throw new Error(`Invalid state transition from ${req.status} to Completed`);
    }
    const winningSub = req.submissions[params.submissionIndex];
    if (!winningSub) throw new Error("Submission index out of bounds");

    req.status = "Completed";
    req.winnerAddress = winningSub.builderAddress;
    req.winnerEns = winningSub.builderEns;
    req.settlementTxHash = params.settlementTxHash;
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
