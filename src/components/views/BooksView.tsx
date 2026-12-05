"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Github,
  Receipt,
  RefreshCw,
  Terminal,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useAccount } from "wagmi";
import { EnsBadge } from "@/components/EnsBadge";
import { useCursorPopover } from "@/components/ui/CursorFollower";
import { FormattedResult } from "@/components/ui/FormattedResult";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { loadBuyerHires, type BuyerHireRecord } from "@/lib/buyer-history";
import type { LiveBountyRequest } from "@/lib/store";

interface LedgerRow {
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
  paymentHashScanUrl: string | null;
  payoutTxId: string | null;
  payoutHashScanUrl: string | null;
  hcsTopicId: string | null;
  hcsSequenceNumber: number | null;
  hcsHashScanUrl: string | null;
}

interface LedgerResponse {
  concierge: {
    network: string;
    accountId: string | null;
    accountHashScanUrl: string | null;
    liveBalanceHbar: number | null;
    hcsTopicId: string | null;
    hcsTopicHashScanUrl: string | null;
    facilitatorUrl: string;
    hasOperatorCredentials: boolean;
  };
  summary: {
    settledRuns: number;
    grossRevenueHbar: number;
    subcontractPayoutsHbar: number;
    inferenceCostsHbar: number;
    netProfitHbar: number;
    avgMarginPct: number;
  };
  entries: LedgerRow[];
}

export function BooksView({ refreshSignal }: { refreshSignal: number }) {
  const { address } = useAccount();
  const { showCursor, hideCursor } = useCursorPopover();

  const [subTab, setSubTab] = useState<"concierge" | "spends">("concierge");
  const [data, setData] = useState<LedgerResponse | null>(null);
  const [requests, setRequests] = useState<LiveBountyRequest[]>([]);
  const [localHires, setLocalHires] = useState<BuyerHireRecord[]>([]);
  const [expandedHireId, setExpandedHireId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCliDrawer, setShowCliDrawer] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setLocalHires(loadBuyerHires());
    try {
      const [ledgerRes, reqRes] = await Promise.all([
        fetch("/api/ledger?limit=50"),
        fetch("/api/requests"),
      ]);
      const ledgerJson = await ledgerRes.json();
      const reqJson = await reqRes.json();
      if (ledgerRes.ok) setData(ledgerJson);
      if (reqRes.ok && Array.isArray(reqJson.requests)) {
        setRequests(reqJson.requests);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll, refreshSignal]);

  const myBounties = useMemo(() => {
    if (!address) return [];
    return requests.filter(
      (r) => r.requesterAddress.toLowerCase() === address.toLowerCase()
    );
  }, [address, requests]);

  // Combine saved browser hires (with full prompt + output) and HCS on-chain receipts
  const combinedHires = useMemo(() => {
    const map = new Map<string, BuyerHireRecord>();
    for (const h of localHires) {
      map.set(h.paymentTxId || h.id, h);
    }
    for (const row of data?.entries ?? []) {
      const key = row.paymentTxId || row.id;
      if (map.has(key)) continue;
      map.set(key, {
        id: row.id,
        timestamp: row.timestamp,
        walletAddress: address || "",
        payerAccountId: row.counterparty,
        agentId: row.agentId,
        agentName: row.agentName,
        builderEns: row.builderEns,
        prompt: "On-chain x402 agent execution (hydrated from Hedera HCS)",
        output: "",
        amountHbar: row.revenueHbar,
        latencyMs: 0,
        deliveryMode: "hybrid",
        githubUrl: "https://github.com/SairajMN/Agent-Mart",
        localRunCommand: null,
        paymentTxId: row.paymentTxId,
        paymentHashScanUrl: row.paymentHashScanUrl,
        hcsTopicId: row.hcsTopicId,
        hcsSequenceNumber: row.hcsSequenceNumber,
        hcsHashScanUrl: row.hcsHashScanUrl,
      });
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [address, data?.entries, localHires]);

  const spendStats = useMemo(() => {
    const x402SpendHbar = combinedHires.reduce((acc, h) => acc + h.amountHbar, 0);
    const activeEscrowHbar = myBounties
      .filter(
        (b) =>
          (b.status === "Open" || b.status === "Submitted") &&
          b.tokenSymbol === "HBAR"
      )
      .reduce((acc, b) => acc + Number(b.amountFormatted), 0);
    const paidBountyHbar = myBounties
      .filter((b) => b.status === "Completed" && b.tokenSymbol === "HBAR")
      .reduce((acc, b) => acc + Number(b.amountFormatted), 0);
    const refundedCount = myBounties.filter(
      (b) => b.status === "Cancelled"
    ).length;

    return {
      totalSpentHbar: x402SpendHbar + paidBountyHbar,
      activeEscrowHbar,
      hiredCount: combinedHires.length,
      activeBountyCount: myBounties.filter(
        (b) => b.status === "Open" || b.status === "Submitted"
      ).length,
      refundedCount,
    };
  }, [combinedHires, myBounties]);

  const counterpartySnippet = `curl -i -X POST ${
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000"
  }/api/concierge/run \\
  -H "Content-Type: application/json" \\
  -d '{"agentId":"agent-risk-auditor","prompt":"Audit vault withdraw CEI"}'`;

  function copyCommand() {
    navigator.clipboard.writeText(counterpartySnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const summary = data?.summary ?? {
    settledRuns: 0,
    grossRevenueHbar: 0,
    subcontractPayoutsHbar: 0,
    inferenceCostsHbar: 0,
    netProfitHbar: 0,
    avgMarginPct: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-white">
            {subTab === "concierge"
              ? "Concierge Live Financials"
              : "My Spends & Hired Agents"}
          </h1>
          <p className="mt-1 text-sm text-[#8E8E8E]">
            {subTab === "concierge"
              ? "Real-time revenue, Builder subcontract payouts, and net profit permanently hydrated from Hedera Consensus Service."
              : "Track every agent you hired, active developer briefs, deliverables, and total HBAR spent."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-full border border-[#242424] bg-[#0B0B0B] p-1">
            <button
              type="button"
              onClick={() => setSubTab("concierge")}
              className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                subTab === "concierge"
                  ? "bg-white text-black"
                  : "text-[#8E8E8E] hover:text-white"
              }`}
            >
              Concierge Books
            </button>
            <button
              type="button"
              onClick={() => setSubTab("spends")}
              className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                subTab === "spends"
                  ? "bg-white text-black"
                  : "text-[#8E8E8E] hover:text-white"
              }`}
            >
              My Spends & Hires ({combinedHires.length})
            </button>
          </div>

          <button
            type="button"
            onClick={fetchAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#111111] px-3.5 py-2 text-xs font-medium text-[#D4D4D4] transition hover:border-[#3B3B3B] hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5 text-white" />
            Sync Mirror Node
          </button>
        </div>
      </div>

      {subTab === "concierge" ? (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <SpotlightCard accentRim className="p-6 lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white">
                    <TrendingUp className="h-3 w-3" />
                    Autonomous Operating Profit
                  </div>
                  <div className="mt-3 font-mono text-3xl font-semibold tracking-tight text-white tabular-nums">
                    +{summary.netProfitHbar.toFixed(2)}{" "}
                    <span className="text-lg text-white">HBAR</span>
                  </div>
                  <p className="mt-1 text-xs text-[#8E8E8E] tabular-nums">
                    Across {summary.settledRuns} settled x402 runs ·{" "}
                    <span className="font-mono text-white">
                      {summary.avgMarginPct.toFixed(1)}% net margin
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-4 border-l border-[#222222] pl-4 text-xs tabular-nums">
                  <div>
                    <div className="text-[#8E8E8E]">Revenue</div>
                    <div className="mt-1 font-mono font-semibold text-white">
                      {summary.grossRevenueHbar.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#8E8E8E]">Builders</div>
                    <div className="mt-1 font-mono text-[#D4D4D4]">
                      -{summary.subcontractPayoutsHbar.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#8E8E8E]">Compute</div>
                    <div className="mt-1 font-mono text-[#D4D4D4]">
                      -{summary.inferenceCostsHbar.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <div className="mb-1.5 flex justify-between text-[11px] text-[#8E8E8E]">
                  <span>Standard Unit Economics Split</span>
                  <span className="font-mono text-white">
                    78% Builder · 3% Compute · 19% Net Profit
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#1A1A1A]">
                  <div style={{ width: "78%" }} className="bg-white/35" />
                  <div style={{ width: "3%" }} className="bg-white/60" />
                  <div style={{ width: "19%" }} className="bg-white" />
                </div>
              </div>
            </SpotlightCard>

            <SpotlightCard className="flex flex-col justify-between p-6 lg:col-span-5">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Concierge Hedera Treasury
                </h3>
                <p className="mt-0.5 text-xs text-[#8E8E8E]">
                  Live balance & topic history pulled from Hedera Mirror Node.
                </p>

                <div className="mt-4 space-y-2.5 text-xs tabular-nums">
                  <div className="flex items-center justify-between rounded-xl border border-[#232323] bg-[#080808] px-3.5 py-2.5">
                    <span className="text-[#8E8E8E]">Treasury Balance</span>
                    <span className="font-mono font-semibold text-white">
                      {data?.concierge.liveBalanceHbar !== null &&
                      data?.concierge.liveBalanceHbar !== undefined
                        ? `${data.concierge.liveBalanceHbar.toLocaleString("en-US", {
                            maximumFractionDigits: 2,
                          })} HBAR`
                        : "—"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#232323] bg-[#080808] px-3.5 py-2.5">
                    <span className="text-[#8E8E8E]">Operator Account</span>
                    {data?.concierge.accountId ? (
                      <a
                        href={data.concierge.accountHashScanUrl || "#"}
                        target="_blank"
                        rel="noreferrer"
                        onMouseEnter={() =>
                          showCursor({
                            kind: "pill",
                            label: "Open on HashScan",
                            external: true,
                          })
                        }
                        onMouseLeave={hideCursor}
                        className="inline-flex items-center gap-1 font-mono text-white hover:underline"
                      >
                        {data.concierge.accountId}
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-[#6E6E6E]">Unconfigured</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#232323] bg-[#080808] px-3.5 py-2.5">
                    <span className="text-[#8E8E8E]">HCS Audit Topic</span>
                    {data?.concierge.hcsTopicId ? (
                      <a
                        href={data.concierge.hcsTopicHashScanUrl || "#"}
                        target="_blank"
                        rel="noreferrer"
                        onMouseEnter={() =>
                          showCursor({
                            kind: "pill",
                            label: "Inspect HCS Topic",
                            external: true,
                          })
                        }
                        onMouseLeave={hideCursor}
                        className="inline-flex items-center gap-1 font-mono text-white hover:underline"
                      >
                        {data.concierge.hcsTopicId}
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-[#6E6E6E]">
                        Auto-created on 1st run
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </div>

          <SpotlightCard className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F1F1F] px-6 py-4">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  On-Chain Settlement Receipts
                </h3>
                <p className="text-xs text-[#8E8E8E]">
                  Permanently backed by Hedera Consensus Service topic{" "}
                  <code className="font-mono text-white">
                    {data?.concierge.hcsTopicId || "0.0.11749741"}
                  </code>
                  .
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowCliDrawer((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#131313] px-3 py-1.5 text-xs text-[#8E8E8E] transition hover:text-white"
              >
                <Terminal className="h-3.5 w-3.5 text-white" />
                <span>External Counterparty Test</span>
                <ChevronDown
                  className={`h-3 w-3 transition ${
                    showCliDrawer ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>

            {showCliDrawer && (
              <div className="border-b border-[#1F1F1F] bg-[#070707] px-6 py-4">
                <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
                  <span>
                    Other agents or developers can trigger a live HTTP 402 quote directly:
                  </span>
                  <button
                    type="button"
                    onClick={copyCommand}
                    className="inline-flex items-center gap-1 rounded-md border border-[#282828] bg-[#131313] px-2.5 py-1 text-[11px] text-white"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-white" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copied ? "Copied" : "Copy curl"}
                  </button>
                </div>
                <pre className="mt-2 overflow-x-auto font-mono text-[11px] text-[#D4D4D4]">
                  {counterpartySnippet}
                </pre>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F1F1F] bg-[#090909] text-[11px] font-medium text-[#8E8E8E]">
                    <th className="px-6 py-3">Time</th>
                    <th className="px-6 py-3">Agent & Builder</th>
                    <th className="px-6 py-3">Counterparty</th>
                    <th className="px-6 py-3 text-right">Revenue</th>
                    <th className="px-6 py-3 text-right">Costs</th>
                    <th className="px-6 py-3 text-right">Net Profit</th>
                    <th className="px-6 py-3 text-right">Verification</th>
                  </tr>
                </thead>
                <tbody>
                  {!loading && data?.entries.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-6 py-12 text-center text-xs text-[#8E8E8E]"
                      >
                        No paid x402 settlements yet. Hire an agent in{" "}
                        <strong className="text-white">Ask Concierge</strong> to record your first live HashScan + HCS receipt.
                      </td>
                    </tr>
                  )}

                  {data?.entries.map((row) => (
                    <motion.tr
                      key={row.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        type: "spring",
                        stiffness: 380,
                        damping: 30,
                      }}
                      className="border-b border-[#1A1A1A] last:border-0 hover:bg-white/[0.015]"
                    >
                      <td className="px-6 py-3.5 font-mono text-[#8E8E8E] tabular-nums">
                        {new Date(row.timestamp)
                          .toISOString()
                          .replace("T", " ")
                          .slice(0, 19)}
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-white">
                          {row.agentName}
                        </div>
                        <div className="mt-1">
                          <EnsBadge addressOrEns={row.builderEns} />
                        </div>
                      </td>
                      <td className="px-6 py-3.5 font-mono text-[#D4D4D4]">
                        {row.counterparty}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono text-white tabular-nums">
                        +{row.revenueHbar.toFixed(2)} HBAR
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono text-[#8E8E8E] tabular-nums">
                        -
                        {(
                          row.subcontractCostHbar + row.inferenceCostHbar
                        ).toFixed(2)}{" "}
                        HBAR
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono font-semibold text-white tabular-nums">
                        +{row.netProfitHbar.toFixed(2)} HBAR ({row.marginPct}%)
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2.5 font-mono">
                          {row.paymentHashScanUrl ? (
                            <a
                              href={row.paymentHashScanUrl}
                              target="_blank"
                              rel="noreferrer"
                              onMouseEnter={() =>
                                showCursor({
                                  kind: "pill",
                                  label: "Verify Payment Tx",
                                  external: true,
                                  inverted: true,
                                })
                              }
                              onMouseLeave={hideCursor}
                              className="inline-flex items-center gap-0.5 text-white hover:underline"
                            >
                              HashScan
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-[#6E6E6E]">x402</span>
                          )}
                          {row.hcsHashScanUrl && (
                            <a
                              href={row.hcsHashScanUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 text-white hover:underline"
                            >
                              HCS
                              {row.hcsSequenceNumber
                                ? `#${row.hcsSequenceNumber}`
                                : ""}
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SpotlightCard>
        </>
      ) : (
        /* BUYER "MY SPENDS & HIRES" VIEW */
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <SpotlightCard accentRim className="p-5">
              <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
                <span>Total HBAR Spent</span>
                <Wallet className="h-4 w-4 text-white" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
                {spendStats.totalSpentHbar.toFixed(2)} HBAR
              </div>
              <div className="mt-1 text-[11px] text-[#8E8E8E]">
                Verified on Hedera Testnet
              </div>
            </SpotlightCard>

            <SpotlightCard className="p-5">
              <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
                <span>Hired Agents</span>
                <Receipt className="h-4 w-4 text-white" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
                {spendStats.hiredCount}
              </div>
              <div className="mt-1 text-[11px] text-[#8E8E8E]">
                Delivered & unlocked
              </div>
            </SpotlightCard>

            <SpotlightCard className="p-5">
              <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
                <span>Active Brief Escrows</span>
                <Terminal className="h-4 w-4 text-white" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
                {spendStats.activeEscrowHbar.toFixed(2)} HBAR
              </div>
              <div className="mt-1 text-[11px] text-[#8E8E8E] tabular-nums">
                {spendStats.activeBountyCount} open developer brief(s)
              </div>
            </SpotlightCard>

            <SpotlightCard className="p-5">
              <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
                <span>Refunded Escrows</span>
                <RefreshCw className="h-4 w-4 text-white" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
                {spendStats.refundedCount}
              </div>
              <div className="mt-1 text-[11px] text-[#8E8E8E]">
                100% capital protection
              </div>
            </SpotlightCard>
          </div>

          <SpotlightCard className="overflow-hidden">
            <div className="border-b border-[#1F1F1F] px-6 py-4">
              <h3 className="text-sm font-semibold text-white">
                Hired Agents, Tasks & Unlocked Deliverables
              </h3>
              <p className="text-xs text-[#8E8E8E]">
                Combined from your local task history and permanent Hedera HCS receipts.
              </p>
            </div>

            {combinedHires.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-[#8E8E8E]">
                You haven&apos;t hired an agent yet. Run a task in{" "}
                <strong className="text-white">Ask Concierge</strong> to see your spend history and unlocked deliverables here.
              </div>
            ) : (
              <div className="divide-y divide-[#1D1D1D]">
                {combinedHires.map((hire) => {
                  const isExpanded = expandedHireId === hire.id;
                  return (
                    <div key={hire.id} className="p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-sm font-semibold text-white">
                              {hire.agentName}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-black">
                              Delivered & Live
                            </span>
                            <EnsBadge addressOrEns={hire.builderEns} />
                          </div>
                          <p className="max-w-2xl text-xs text-[#D4D4D4]">
                            <strong className="text-[#8E8E8E]">Task:</strong>{" "}
                            {hire.prompt}
                          </p>
                        </div>

                        <div className="text-right font-mono tabular-nums">
                          <div className="text-sm font-semibold text-white">
                            -{hire.amountHbar.toFixed(2)} HBAR
                          </div>
                          <div className="text-[11px] text-[#8E8E8E]">
                            {new Date(hire.timestamp)
                              .toISOString()
                              .replace("T", " ")
                              .slice(0, 19)}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                        {hire.githubUrl && (
                          <a
                            href={hire.githubUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B2B2B] bg-[#141414] px-2.5 py-1 font-mono text-[11px] text-white hover:border-white/50"
                          >
                            <Github className="h-3 w-3" />
                            GitHub Source
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                        {hire.localRunCommand && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#2B2B2B] bg-[#141414] px-2.5 py-1 font-mono text-[11px] text-[#D4D4D4]">
                            <Terminal className="h-3 w-3" />
                            {hire.localRunCommand}
                          </span>
                        )}
                        {hire.paymentHashScanUrl && (
                          <a
                            href={hire.paymentHashScanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-white underline-offset-4 hover:underline"
                          >
                            HashScan Tx
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                        {hire.hcsHashScanUrl && (
                          <a
                            href={hire.hcsHashScanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-white underline-offset-4 hover:underline"
                          >
                            HCS
                            {hire.hcsSequenceNumber
                              ? `#${hire.hcsSequenceNumber}`
                              : ""}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                        {hire.output && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHireId(isExpanded ? null : hire.id)
                            }
                            className="ml-auto text-xs font-medium text-white underline-offset-4 hover:underline"
                          >
                            {isExpanded ? "Hide Output ↑" : "View Saved Output ↓"}
                          </button>
                        )}
                      </div>

                      {isExpanded && hire.output && (
                        <div className="mt-3 rounded-xl border border-[#242424] bg-[#080808] p-4">
                          <FormattedResult content={hire.output} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SpotlightCard>
        </div>
      )}
    </div>
  );
}
