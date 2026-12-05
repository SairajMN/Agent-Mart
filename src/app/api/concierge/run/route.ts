import { NextResponse } from "next/server";
import { createPublicClient, http, type Address } from "viem";
import { hederaTestnet, sepolia } from "viem/chains";
import { z } from "zod";
import { CONTRACT_ADDRESSES, VERIFIED_PASS_ABI } from "@/lib/contracts";
import {
  buildConciergePaymentRequired,
  buildHashScanTopicUrl,
  buildHashScanTxUrl,
  logProfitToHcs,
  payBuilderSubcontract,
  verifyAndSettleX402Header,
} from "@/lib/hedera";
import { executeSeededAgent } from "@/lib/local-agents";
import { invokeExternalAgentSafe } from "@/lib/security";
import {
  appendLedgerEntry,
  getAgentByIdOrSlug,
  incrementAgentRuns,
} from "@/lib/store";

const runBodySchema = z.object({
  agentId: z.string().trim().min(1).max(100),
  prompt: z.string().trim().min(2).max(8_000),
  requesterAddress: z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/)
    .optional(),
});

const activeChain =
  process.env.NEXT_PUBLIC_CHAIN_ID === "296" ? hederaTestnet : sepolia;

const evmPublicClient = createPublicClient({
  chain: activeChain,
  transport: http(
    process.env.NEXT_PUBLIC_EVM_RPC_URL ||
      (activeChain.id === 296
        ? "https://testnet.hashio.io/api"
        : "https://ethereum-sepolia-rpc.publicnode.com"),
    { timeout: 6_000 }
  ),
});

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const parsed = runBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { agentId, prompt, requesterAddress } = parsed.data;
  const agent = await getAgentByIdOrSlug(agentId);
  if (!agent) {
    return NextResponse.json({ error: "Agent not found" }, { status: 404 });
  }

  if (CONTRACT_ADDRESSES.verifiedPass && requesterAddress) {
    try {
      const balance = await evmPublicClient.readContract({
        address: CONTRACT_ADDRESSES.verifiedPass,
        abi: VERIFIED_PASS_ABI,
        functionName: "balanceOf",
        args: [requesterAddress as Address],
      });
      if (balance === 0n) {
        return NextResponse.json(
          {
            error:
              "VerifiedPass SBT required on-chain before hiring Concierge agents",
          },
          { status: 403 }
        );
      }
    } catch {
      // Allow external Hedera-native x402 counterparties when EVM RPC is unreachable
    }
  }

  const challenge = await buildConciergePaymentRequired({
    resourceUrl: request.url,
    agentName: agent.name,
    priceHbar: agent.priceHbar,
  });

  const paymentHeader =
    request.headers.get("payment-signature") ||
    request.headers.get("x-payment");

  if (!paymentHeader) {
    return NextResponse.json(
      {
        ...challenge.paymentRequired,
        quote: {
          agentId: agent.id,
          agentName: agent.name,
          builderEns: agent.builderEns,
          grossRevenueHbar: agent.priceHbar,
          subcontractCostHbar: agent.subcontractCostHbar,
          inferenceCostHbar: agent.inferenceCostHbar,
          netProfitHbar: Number(
            (
              agent.priceHbar -
              agent.subcontractCostHbar -
              agent.inferenceCostHbar
            ).toFixed(4)
          ),
        },
      },
      {
        status: 402,
        headers: {
          "PAYMENT-REQUIRED": challenge.encodedHeader,
          "Cache-Control": "no-store",
        },
      }
    );
  }

  let settledPayment: {
    payer: string;
    paymentTxId: string | null;
    encodedResponseHeader: string;
  };
  try {
    settledPayment = await verifyAndSettleX402Header({
      paymentSignatureHeader: paymentHeader,
      requirements: challenge.requirements,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "x402 payment verification failed",
      },
      {
        status: 402,
        headers: {
          "PAYMENT-REQUIRED": challenge.encodedHeader,
          "Cache-Control": "no-store",
        },
      }
    );
  }

  let agentOutput: string;
  let latencyMs: number;
  try {
    if (agent.isInternal) {
      const result = await executeSeededAgent(agent.slug, prompt);
      agentOutput = result.output;
      latencyMs = result.latencyMs;
    } else {
      const externalResult = await invokeExternalAgentSafe(agent.endpointUrl, {
        prompt,
        mode: "concierge-subcontract",
      });
      agentOutput = externalResult.output;
      latencyMs = externalResult.latencyMs;
    }
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Subcontracted agent execution failed",
      },
      { status: 502 }
    );
  }

  let payoutTxId: string | null = null;
  try {
    payoutTxId = await payBuilderSubcontract({
      builderHederaAccountId: agent.hederaPayTo,
      amountHbar: agent.subcontractCostHbar,
      memo: `AgentMart subcontract:${agent.id}`,
    });
  } catch {
    payoutTxId = null;
  }

  const totalCost = Number(
    (agent.subcontractCostHbar + agent.inferenceCostHbar).toFixed(4)
  );
  const netProfit = Number((agent.priceHbar - totalCost).toFixed(4));
  const marginPct = Number(((netProfit / agent.priceHbar) * 100).toFixed(1));
  const timestamp = new Date().toISOString();

  const hcsAttestation = await logProfitToHcs({
    timestamp,
    agentId: agent.id,
    revenue: agent.priceHbar,
    cost: totalCost,
    netProfit,
    txId: settledPayment.paymentTxId,
  }).catch(() => ({
    topicId: null,
    sequenceNumber: null,
    hcsTxId: null,
  }));

  const ledgerEntry = await appendLedgerEntry({
    timestamp,
    agentId: agent.id,
    agentName: agent.name,
    builderAddress: agent.builderAddress,
    builderEns: agent.builderEns || agent.builderAddress,
    counterparty: settledPayment.payer,
    revenueHbar: agent.priceHbar,
    subcontractCostHbar: agent.subcontractCostHbar,
    inferenceCostHbar: agent.inferenceCostHbar,
    netProfitHbar: netProfit,
    marginPct,
    paymentTxId: settledPayment.paymentTxId,
    payoutTxId,
    hcsTopicId: hcsAttestation.topicId,
    hcsSequenceNumber: hcsAttestation.sequenceNumber,
    settlementMode: payoutTxId || hcsAttestation.hcsTxId ? "hedera-live" : "x402-verified",
  });

  await incrementAgentRuns(agent.id, latencyMs);

  return NextResponse.json(
    {
      mode: "x402-settled",
      agentId: agent.id,
      agentName: agent.name,
      output: agentOutput,
      latencyMs,
      delivery: {
        deliveryMode: agent.deliveryMode,
        githubUrl: agent.githubUrl,
        localRunCommand: agent.localRunCommand,
        endpointUrl: agent.endpointUrl,
      },
      receipt: {
        ledgerId: ledgerEntry.id,
        payer: settledPayment.payer,
        paymentTxId: settledPayment.paymentTxId,
        paymentHashScanUrl: buildHashScanTxUrl(settledPayment.paymentTxId),
        payoutTxId,
        payoutHashScanUrl: buildHashScanTxUrl(payoutTxId),
        hcsTopicId: hcsAttestation.topicId,
        hcsSequenceNumber: hcsAttestation.sequenceNumber,
        hcsHashScanUrl: buildHashScanTopicUrl(hcsAttestation.topicId),
        revenueHbar: agent.priceHbar,
        costHbar: totalCost,
        netProfitHbar: netProfit,
        marginPct,
      },
    },
    {
      status: 200,
      headers: {
        "PAYMENT-RESPONSE": settledPayment.encodedResponseHeader,
        "Cache-Control": "no-store",
      },
    }
  );
}
