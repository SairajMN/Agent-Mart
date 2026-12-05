import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildHashScanTopicUrl,
  buildHashScanTxUrl,
  fetchConciergeMirrorBalance,
  fetchHcsTopicEntries,
  getConciergeHederaConfig,
} from "@/lib/hedera";
import { listAgents, listLedgerEntries, type LedgerEntry } from "@/lib/store";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    limit: searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const cfg = getConciergeHederaConfig();
  const [localEntries, hcsEntries, mirrorAccount, agents] = await Promise.all([
    listLedgerEntries(),
    fetchHcsTopicEntries(parsed.data.limit),
    fetchConciergeMirrorBalance(),
    listAgents(),
  ]);

  const agentById = new Map(agents.map((a) => [a.id, a]));
  const merged = new Map<string, LedgerEntry>();

  for (const row of localEntries) {
    const key = row.paymentTxId || row.id;
    merged.set(key, row);
  }

  for (const hcs of hcsEntries) {
    const key = hcs.txId || `hcs-${hcs.sequenceNumber}`;
    if (merged.has(key)) {
      const existing = merged.get(key)!;
      if (!existing.hcsSequenceNumber && hcs.sequenceNumber) {
        existing.hcsSequenceNumber = hcs.sequenceNumber;
      }
      if (!existing.hcsTopicId && cfg.hcsTopicId) {
        existing.hcsTopicId = cfg.hcsTopicId;
      }
      continue;
    }

    const agent = agentById.get(hcs.agentId);
    const subCost = agent?.subcontractCostHbar ?? Number((hcs.cost * 0.95).toFixed(4));
    const infCost = Number(Math.max(0, hcs.cost - subCost).toFixed(4));
    const marginPct =
      hcs.revenue > 0
        ? Number(((hcs.netProfit / hcs.revenue) * 100).toFixed(1))
        : 0;

    merged.set(key, {
      id: `hcs-${hcs.sequenceNumber}`,
      timestamp: hcs.timestamp,
      agentId: hcs.agentId,
      agentName: agent?.name ?? hcs.agentId,
      builderAddress: agent?.builderAddress ?? "",
      builderEns: agent?.builderEns || agent?.builderAddress || "verified.eth",
      counterparty: "Hedera x402 Payer",
      revenueHbar: hcs.revenue,
      subcontractCostHbar: subCost,
      inferenceCostHbar: infCost,
      netProfitHbar: hcs.netProfit,
      marginPct,
      paymentTxId: hcs.txId,
      payoutTxId: null,
      hcsTopicId: cfg.hcsTopicId,
      hcsSequenceNumber: hcs.sequenceNumber,
      settlementMode: "hedera-live",
    });
  }

  const combinedEntries = Array.from(merged.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  const sliced = combinedEntries.slice(0, parsed.data.limit).map((row) => ({
    ...row,
    paymentHashScanUrl: buildHashScanTxUrl(row.paymentTxId),
    payoutHashScanUrl: buildHashScanTxUrl(row.payoutTxId),
    hcsHashScanUrl: buildHashScanTopicUrl(row.hcsTopicId),
  }));

  const grossRevenueHbar = Number(
    combinedEntries.reduce((acc, r) => acc + r.revenueHbar, 0).toFixed(4)
  );
  const subcontractPayoutsHbar = Number(
    combinedEntries.reduce((acc, r) => acc + r.subcontractCostHbar, 0).toFixed(4)
  );
  const inferenceCostsHbar = Number(
    combinedEntries.reduce((acc, r) => acc + r.inferenceCostHbar, 0).toFixed(4)
  );
  const netProfitHbar = Number(
    combinedEntries.reduce((acc, r) => acc + r.netProfitHbar, 0).toFixed(4)
  );
  const avgMarginPct =
    grossRevenueHbar > 0
      ? Number(((netProfitHbar / grossRevenueHbar) * 100).toFixed(1))
      : 0;

  return NextResponse.json({
    concierge: {
      network: cfg.network,
      accountId: cfg.conciergeAccountId,
      accountHashScanUrl: cfg.conciergeAccountId
        ? `${cfg.hashScanBaseUrl}/account/${encodeURIComponent(cfg.conciergeAccountId)}`
        : null,
      liveBalanceHbar: mirrorAccount.balanceHbar,
      hcsTopicId: cfg.hcsTopicId,
      hcsTopicHashScanUrl: buildHashScanTopicUrl(cfg.hcsTopicId),
      facilitatorUrl: cfg.facilitatorUrl,
      hasOperatorCredentials: cfg.hasOperatorCredentials,
    },
    summary: {
      settledRuns: combinedEntries.length,
      grossRevenueHbar,
      subcontractPayoutsHbar,
      inferenceCostsHbar,
      netProfitHbar,
      avgMarginPct,
    },
    entries: sliced,
  });
}
