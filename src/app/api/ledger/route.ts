import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildHashScanTopicUrl,
  buildHashScanTxUrl,
  fetchConciergeMirrorBalance,
  getConciergeHederaConfig,
} from "@/lib/hedera";
import { listLedgerEntries } from "@/lib/store";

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

  const [entries, mirrorAccount] = await Promise.all([
    listLedgerEntries(),
    fetchConciergeMirrorBalance(),
  ]);

  const cfg = getConciergeHederaConfig();
  const sliced = entries.slice(0, parsed.data.limit).map((row) => ({
    ...row,
    paymentHashScanUrl: buildHashScanTxUrl(row.paymentTxId),
    payoutHashScanUrl: buildHashScanTxUrl(row.payoutTxId),
    hcsHashScanUrl: buildHashScanTopicUrl(row.hcsTopicId),
  }));

  const grossRevenueHbar = Number(
    entries.reduce((acc, r) => acc + r.revenueHbar, 0).toFixed(4)
  );
  const subcontractPayoutsHbar = Number(
    entries.reduce((acc, r) => acc + r.subcontractCostHbar, 0).toFixed(4)
  );
  const inferenceCostsHbar = Number(
    entries.reduce((acc, r) => acc + r.inferenceCostHbar, 0).toFixed(4)
  );
  const netProfitHbar = Number(
    entries.reduce((acc, r) => acc + r.netProfitHbar, 0).toFixed(4)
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
      settledRuns: entries.length,
      grossRevenueHbar,
      subcontractPayoutsHbar,
      inferenceCostsHbar,
      netProfitHbar,
      avgMarginPct,
    },
    entries: sliced,
  });
}
