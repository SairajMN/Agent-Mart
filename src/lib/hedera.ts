import {
  AccountId,
  Client,
  Hbar,
  HbarUnit,
  PrivateKey,
  TopicCreateTransaction,
  TopicId,
  TopicMessageSubmitTransaction,
  TransferTransaction,
} from "@hashgraph/sdk";
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
  HTTPFacilitatorClient,
} from "@x402/core/http";
import { x402ResourceServer } from "@x402/core/server";
import type {
  Network,
  PaymentPayload,
  PaymentRequired,
  PaymentRequirements,
} from "@x402/core/types";
import { ExactHederaScheme } from "@x402/hedera/exact/server";

const TINYBARS_PER_HBAR = 100_000_000;

let cachedHcsTopicId: string | null = process.env.HEDERA_HCS_TOPIC_ID || null;

export interface ConciergeHederaConfig {
  network: "testnet" | "mainnet";
  caipNetwork: Network;
  conciergeAccountId: string | null;
  hasOperatorCredentials: boolean;
  facilitatorUrl: string;
  hcsTopicId: string | null;
  mirrorNodeBaseUrl: string;
  hashScanBaseUrl: string;
}

export function getConciergeHederaConfig(): ConciergeHederaConfig {
  const isMainnet = process.env.HEDERA_NETWORK === "mainnet";
  const network = isMainnet ? "mainnet" : "testnet";
  const conciergeAccountId = process.env.HEDERA_CONCIERGE_ACCOUNT_ID || null;
  const hasKey = Boolean(process.env.HEDERA_CONCIERGE_PRIVATE_KEY);

  return {
    network,
    caipNetwork: isMainnet ? "hedera:mainnet" : "hedera:testnet",
    conciergeAccountId,
    hasOperatorCredentials: Boolean(conciergeAccountId && hasKey),
    facilitatorUrl:
      process.env.BLOCKY402_FACILITATOR_URL ||
      "https://api.testnet.blocky402.com",
    hcsTopicId: cachedHcsTopicId,
    mirrorNodeBaseUrl: isMainnet
      ? "https://mainnet.mirrornode.hedera.com"
      : "https://testnet.mirrornode.hedera.com",
    hashScanBaseUrl: isMainnet
      ? "https://hashscan.io/mainnet"
      : "https://hashscan.io/testnet",
  };
}

function parseHederaPrivateKey(rawKey: string): PrivateKey {
  const cleaned = rawKey.trim();
  if (cleaned.startsWith("0x") || cleaned.length === 64) {
    return PrivateKey.fromStringECDSA(cleaned.replace(/^0x/, ""));
  }
  return PrivateKey.fromString(cleaned);
}

function createConciergeClient(): Client {
  const cfg = getConciergeHederaConfig();
  if (!cfg.conciergeAccountId || !process.env.HEDERA_CONCIERGE_PRIVATE_KEY) {
    throw new Error(
      "HEDERA_CONCIERGE_ACCOUNT_ID and HEDERA_CONCIERGE_PRIVATE_KEY are required for live Hedera settlement"
    );
  }

  const client =
    cfg.network === "mainnet" ? Client.forMainnet() : Client.forTestnet();
  client.setOperator(
    AccountId.fromString(cfg.conciergeAccountId),
    parseHederaPrivateKey(process.env.HEDERA_CONCIERGE_PRIVATE_KEY)
  );
  return client;
}

const hederaExactScheme = new ExactHederaScheme();

export function createBlocky402Server() {
  const cfg = getConciergeHederaConfig();
  const facilitatorClient = new HTTPFacilitatorClient({
    url: cfg.facilitatorUrl,
  });
  const resourceServer = new x402ResourceServer(facilitatorClient).register(
    cfg.caipNetwork,
    hederaExactScheme
  );
  return { facilitatorClient, resourceServer, cfg };
}

export async function buildConciergePaymentRequired(params: {
  resourceUrl: string;
  agentName: string;
  priceHbar: number;
}): Promise<{
  paymentRequired: PaymentRequired;
  encodedHeader: string;
  requirements: PaymentRequirements;
}> {
  const { facilitatorClient, cfg } = createBlocky402Server();
  const tinybars = Math.max(1, Math.round(params.priceHbar * TINYBARS_PER_HBAR));
  const payTo = cfg.conciergeAccountId || "0.0.5284100";

  let feePayer: string | undefined;
  try {
    const supported = await facilitatorClient.getSupported();
    const match = supported.kinds?.find(
      (k) => k.network === cfg.caipNetwork && k.scheme === "exact"
    );
    if (match?.extra && typeof match.extra.feePayer === "string") {
      feePayer = match.extra.feePayer;
    }
  } catch {
    // Facilitator /supported lookup is optional when building initial 402 challenge
  }

  const baseReq: PaymentRequirements = {
    scheme: "exact",
    network: cfg.caipNetwork,
    asset: "0.0.0",
    amount: String(tinybars),
    payTo,
    maxTimeoutSeconds: 120,
    extra: feePayer ? { feePayer } : {},
  };

  const enhanced = feePayer
    ? await hederaExactScheme.enhancePaymentRequirements(
        baseReq,
        {
          x402Version: 2,
          scheme: "exact",
          network: cfg.caipNetwork,
          extra: { feePayer },
        },
        []
      )
    : baseReq;

  const paymentRequired: PaymentRequired = {
    x402Version: 2,
    error: "x402 Payment Required to execute Concierge Agent subcontract",
    resource: {
      url: params.resourceUrl,
      description: `Agent Mart Concierge execution: ${params.agentName}`,
      mimeType: "application/json",
    },
    accepts: [enhanced],
  };

  return {
    paymentRequired,
    encodedHeader: encodePaymentRequiredHeader(paymentRequired),
    requirements: enhanced,
  };
}

export async function verifyAndSettleX402Header(params: {
  paymentSignatureHeader: string;
  requirements: PaymentRequirements;
}): Promise<{
  payer: string;
  paymentTxId: string | null;
  encodedResponseHeader: string;
}> {
  const { facilitatorClient } = createBlocky402Server();
  const payload: PaymentPayload = decodePaymentSignatureHeader(
    params.paymentSignatureHeader
  );

  const verification = await facilitatorClient.verify(
    payload,
    params.requirements
  );
  if (!verification.isValid) {
    throw new Error(
      verification.invalidReason ||
        "Blocky402 facilitator rejected x402 payment signature"
    );
  }

  const settlement = await facilitatorClient.settle(
    payload,
    params.requirements
  );
  if (!settlement.success) {
    throw new Error(
      settlement.errorReason || "Blocky402 on-chain settlement failed"
    );
  }

  return {
    payer: settlement.payer || verification.payer || "hedera-counterparty",
    paymentTxId: settlement.transaction || null,
    encodedResponseHeader: encodePaymentResponseHeader(settlement),
  };
}

export async function payBuilderSubcontract(params: {
  builderHederaAccountId: string | null;
  amountHbar: number;
  memo: string;
}): Promise<string | null> {
  const cfg = getConciergeHederaConfig();
  if (!cfg.hasOperatorCredentials || !params.builderHederaAccountId) {
    return null;
  }
  if (params.builderHederaAccountId === cfg.conciergeAccountId) {
    return null;
  }

  const client = createConciergeClient();
  try {
    const tinybars = Math.round(params.amountHbar * TINYBARS_PER_HBAR);
    const tx = await new TransferTransaction()
      .addHbarTransfer(
        AccountId.fromString(cfg.conciergeAccountId!),
        Hbar.from(-tinybars, HbarUnit.Tinybar)
      )
      .addHbarTransfer(
        AccountId.fromString(params.builderHederaAccountId),
        Hbar.from(tinybars, HbarUnit.Tinybar)
      )
      .setTransactionMemo(params.memo.slice(0, 96))
      .execute(client);

    await tx.getReceipt(client);
    return tx.transactionId.toString();
  } finally {
    client.close();
  }
}

export interface HcsPnlPayload {
  timestamp: string;
  agentId: string;
  revenue: number;
  cost: number;
  netProfit: number;
  txId: string | null;
}

export async function logProfitToHcs(payload: HcsPnlPayload): Promise<{
  topicId: string | null;
  sequenceNumber: number | null;
  hcsTxId: string | null;
}> {
  const cfg = getConciergeHederaConfig();
  if (!cfg.hasOperatorCredentials) {
    return { topicId: cfg.hcsTopicId, sequenceNumber: null, hcsTxId: null };
  }

  const client = createConciergeClient();
  try {
    if (!cachedHcsTopicId) {
      const createTx = await new TopicCreateTransaction()
        .setTopicMemo("Agent Mart Concierge P&L Ledger")
        .execute(client);
      const createReceipt = await createTx.getReceipt(client);
      if (createReceipt.topicId) {
        cachedHcsTopicId = createReceipt.topicId.toString();
      }
    }

    if (!cachedHcsTopicId) {
      return { topicId: null, sequenceNumber: null, hcsTxId: null };
    }

    const submitTx = await new TopicMessageSubmitTransaction()
      .setTopicId(TopicId.fromString(cachedHcsTopicId))
      .setMessage(JSON.stringify(payload))
      .execute(client);

    const receipt = await submitTx.getReceipt(client);
    return {
      topicId: cachedHcsTopicId,
      sequenceNumber: receipt.topicSequenceNumber
        ? Number(receipt.topicSequenceNumber.toString())
        : null,
      hcsTxId: submitTx.transactionId.toString(),
    };
  } finally {
    client.close();
  }
}

export function buildHashScanTxUrl(txId: string | null): string | null {
  if (!txId) return null;
  const { hashScanBaseUrl } = getConciergeHederaConfig();
  return `${hashScanBaseUrl}/transaction/${encodeURIComponent(txId)}`;
}

export function buildHashScanTopicUrl(topicId: string | null): string | null {
  if (!topicId) return null;
  const { hashScanBaseUrl } = getConciergeHederaConfig();
  return `${hashScanBaseUrl}/topic/${encodeURIComponent(topicId)}`;
}

export interface MirrorHcsRecord {
  sequenceNumber: number;
  consensusTimestamp: string;
  timestamp: string;
  agentId: string;
  revenue: number;
  cost: number;
  netProfit: number;
  txId: string | null;
}

export async function fetchHcsTopicEntries(limit = 50): Promise<MirrorHcsRecord[]> {
  const cfg = getConciergeHederaConfig();
  if (!cfg.hcsTopicId) return [];

  try {
    const res = await fetch(
      `${cfg.mirrorNodeBaseUrl}/api/v1/topics/${encodeURIComponent(cfg.hcsTopicId)}/messages?limit=${limit}&order=desc`,
      { signal: AbortSignal.timeout(6_000), cache: "no-store" }
    );
    if (!res.ok) return [];

    const data = (await res.json()) as {
      messages?: Array<{
        sequence_number?: number;
        consensus_timestamp?: string;
        message?: string;
      }>;
    };

    const records: MirrorHcsRecord[] = [];
    for (const msg of data.messages ?? []) {
      if (!msg.message) continue;
      try {
        const decoded = JSON.parse(
          Buffer.from(msg.message, "base64").toString("utf8")
        ) as Partial<HcsPnlPayload>;
        if (typeof decoded.revenue !== "number" || typeof decoded.netProfit !== "number") {
          continue;
        }
        records.push({
          sequenceNumber: msg.sequence_number ?? 0,
          consensusTimestamp: msg.consensus_timestamp ?? "",
          timestamp: decoded.timestamp || new Date().toISOString(),
          agentId: decoded.agentId || "agent-risk-auditor",
          revenue: decoded.revenue,
          cost: decoded.cost ?? Number((decoded.revenue - decoded.netProfit).toFixed(4)),
          netProfit: decoded.netProfit,
          txId: decoded.txId ?? null,
        });
      } catch {
        // Ignore malformed topic messages
      }
    }
    return records;
  } catch {
    return [];
  }
}

export async function fetchConciergeMirrorBalance(): Promise<{
  accountId: string | null;
  balanceHbar: number | null;
}> {
  const cfg = getConciergeHederaConfig();
  if (!cfg.conciergeAccountId) {
    return { accountId: null, balanceHbar: null };
  }

  try {
    const res = await fetch(
      `${cfg.mirrorNodeBaseUrl}/api/v1/accounts/${encodeURIComponent(cfg.conciergeAccountId)}`,
      { signal: AbortSignal.timeout(5_000) }
    );
    if (!res.ok) return { accountId: cfg.conciergeAccountId, balanceHbar: null };
    const data = (await res.json()) as { balance?: { balance?: number } };
    const tinybars = data.balance?.balance;
    return {
      accountId: cfg.conciergeAccountId,
      balanceHbar:
        typeof tinybars === "number"
          ? Number((tinybars / TINYBARS_PER_HBAR).toFixed(4))
          : null,
    };
  } catch {
    return { accountId: cfg.conciergeAccountId, balanceHbar: null };
  }
}
