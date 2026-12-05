"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  RefreshCw,
  Terminal,
  TrendingUp,
} from "lucide-react";
import { EnsBadge } from "@/components/EnsBadge";
import { useCursorPopover } from "@/components/ui/CursorFollower";
import { SpotlightCard } from "@/components/ui/SpotlightCard";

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
  const { showCursor, hideCursor } = useCursorPopover();
  const [data, setData] = useState<LedgerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCliDrawer, setShowCliDrawer] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchLedger = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/ledger?limit=50");
      const json = await res.json();
      if (res.ok) setData(json);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger, refreshSignal]);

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
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[#FFFFFF]">
            Concierge Live Financials
          </h1>
          <p className="mt-1 text-sm text-[#8E8E8E]">
            Real-time revenue, Builder subcontract payouts, and net profit attested on Hedera Consensus Service.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchLedger}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#111111] px-3.5 py-2 text-xs font-medium text-[#D4D4D4] transition hover:border-[#3B3B3B] hover:text-[#FFFFFF]"
        >
          <RefreshCw className="h-3.5 w-3.5 text-white" />
          Refresh Balance
        </button>
      </div>

      {/* Hero Financial Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <SpotlightCard accentRim className="p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white">
                <TrendingUp className="h-3 w-3" />
                Autonomous Operating Profit
              </div>
              <div className="mt-3 font-mono text-3xl font-semibold tracking-tight text-[#FFFFFF] tabular-nums">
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
                <div className="mt-1 font-mono font-semibold text-[#FFFFFF]">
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

          {/* Visual Unit Economics Split */}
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

        {/* Treasury Telemetry */}
        <SpotlightCard className="flex flex-col justify-between p-6 lg:col-span-5">
          <div>
            <h3 className="text-sm font-semibold text-[#FFFFFF]">
              Concierge Hedera Treasury
            </h3>
            <p className="mt-0.5 text-xs text-[#8E8E8E]">
              Live balance queried directly from Hedera Testnet Mirror Node.
            </p>

            <div className="mt-4 space-y-2.5 text-xs tabular-nums">
              <div className="flex items-center justify-between rounded-xl border border-[#232323] bg-[#080808] px-3.5 py-2.5">
                <span className="text-[#8E8E8E]">Treasury Balance</span>
                <span className="font-mono font-semibold text-[#FFFFFF]">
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
                  <span className="text-[#6E6E6E]">Auto-created on 1st run</span>
                )}
              </div>
            </div>
          </div>
        </SpotlightCard>
      </div>

      {/* Verified Receipts Table */}
      <SpotlightCard className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F1F1F] px-6 py-4">
          <div>
            <h3 className="text-sm font-semibold text-[#FFFFFF]">
              On-Chain Settlement Receipts
            </h3>
            <p className="text-xs text-[#8E8E8E]">
              Every row links directly to its HashScan transaction and HCS consensus log.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCliDrawer((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#131313] px-3 py-1.5 text-xs text-[#8E8E8E] transition hover:text-[#FFFFFF]"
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
                className="inline-flex items-center gap-1 rounded-md border border-[#282828] bg-[#131313] px-2.5 py-1 text-[11px] text-[#FFFFFF]"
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
                    <strong className="text-[#FFFFFF]">Ask Concierge</strong> to record your first live HashScan + HCS receipt.
                  </td>
                </tr>
              )}

              {data?.entries.map((row) => (
                <motion.tr
                  key={row.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="border-b border-[#1A1A1A] last:border-0 hover:bg-white/[0.015]"
                >
                  <td className="px-6 py-3.5 font-mono text-[#8E8E8E] tabular-nums">
                    {new Date(row.timestamp)
                      .toISOString()
                      .replace("T", " ")
                      .slice(0, 19)}
                  </td>
                  <td className="px-6 py-3.5">
                    <div className="font-medium text-[#FFFFFF]">
                      {row.agentName}
                    </div>
                    <div className="mt-1">
                      <EnsBadge addressOrEns={row.builderEns} />
                    </div>
                  </td>
                  <td className="px-6 py-3.5 font-mono text-[#D4D4D4]">
                    {row.counterparty}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono text-[#FFFFFF] tabular-nums">
                    +{row.revenueHbar.toFixed(2)} HBAR
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono text-[#8E8E8E] tabular-nums">
                    -{(row.subcontractCostHbar + row.inferenceCostHbar).toFixed(2)}{" "}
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
                          className="inline-flex items-center gap-0.5 text-[#FFFFFF] hover:underline"
                        >
                          HCS{row.hcsSequenceNumber ? `#${row.hcsSequenceNumber}` : ""}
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
    </div>
  );
}
