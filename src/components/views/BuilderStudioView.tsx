"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  Code2,
  Coins,
  Github,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from "lucide-react";
import { useAccount } from "wagmi";
import { EnsBadge } from "@/components/EnsBadge";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import type { LiveBountyRequest, MarketplaceAgent } from "@/lib/store";

interface EnrichedAgent extends MarketplaceAgent {
  avgRating: number | null;
}

interface BuilderStudioViewProps {
  onGoPublishAgent: () => void;
  onGoPitchBrief: () => void;
}

const DEMO_CREATORS = [
  { label: "nick.eth", key: "nick.eth" },
  { label: "vitalik.eth", key: "vitalik.eth" },
  { label: "brantly.eth", key: "brantly.eth" },
];

export function BuilderStudioView({
  onGoPublishAgent,
  onGoPitchBrief,
}: BuilderStudioViewProps) {
  const { address } = useAccount();

  const [agents, setAgents] = useState<EnrichedAgent[]>([]);
  const [requests, setRequests] = useState<LiveBountyRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCreatorKey, setActiveCreatorKey] = useState<string>("me");

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [agRes, reqRes] = await Promise.all([
        fetch("/api/agents"),
        fetch("/api/requests"),
      ]);
      const agJson = await agRes.json();
      const reqJson = await reqRes.json();
      if (agRes.ok && Array.isArray(agJson.agents)) setAgents(agJson.agents);
      if (reqRes.ok && Array.isArray(reqJson.requests))
        setRequests(reqJson.requests);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const myAgents = useMemo(() => {
    if (activeCreatorKey === "me") {
      if (!address) return [];
      return agents.filter(
        (a) => a.builderAddress.toLowerCase() === address.toLowerCase()
      );
    }
    return agents.filter(
      (a) => a.builderEns.toLowerCase() === activeCreatorKey.toLowerCase()
    );
  }, [activeCreatorKey, address, agents]);

  const wonBounties = useMemo(() => {
    return requests.filter((r) => {
      if (r.status !== "Completed") return false;
      if (activeCreatorKey === "me") {
        return (
          Boolean(address) &&
          r.winnerAddress?.toLowerCase() === address?.toLowerCase()
        );
      }
      return r.winnerEns?.toLowerCase() === activeCreatorKey.toLowerCase();
    });
  }, [activeCreatorKey, address, requests]);

  const openBriefs = useMemo(
    () =>
      requests.filter(
        (r) => r.status === "Open" || r.status === "Submitted"
      ),
    [requests]
  );

  const stats = useMemo(() => {
    const netAgentEarningsHbar = myAgents.reduce(
      (acc, a) => acc + a.runsCompleted * a.subcontractCostHbar,
      0
    );
    const grossUserSpendHbar = myAgents.reduce(
      (acc, a) => acc + a.runsCompleted * a.priceHbar,
      0
    );
    const bountyEarningsHbar = wonBounties.reduce(
      (acc, b) =>
        acc + (b.tokenSymbol === "HBAR" ? Number(b.amountFormatted) : 0),
      0
    );
    const totalPaidRuns = myAgents.reduce((acc, a) => acc + a.runsCompleted, 0);
    const totalSamples = myAgents.reduce((acc, a) => acc + a.sampleRuns, 0);
    const conversionPct =
      totalSamples > 0
        ? Math.min(100, Math.round((totalPaidRuns / totalSamples) * 100))
        : 0;

    const allReviews = myAgents.flatMap((a) => a.reviews);
    const avgRating =
      allReviews.length > 0
        ? (
            allReviews.reduce((acc, r) => acc + r.rating, 0) /
            allReviews.length
          ).toFixed(1)
        : "—";

    return {
      totalEarnedHbar: netAgentEarningsHbar + bountyEarningsHbar,
      grossUserSpendHbar,
      totalPaidRuns,
      totalSamples,
      conversionPct,
      avgRating,
      reviewCount: allReviews.length,
    };
  }, [myAgents, wonBounties]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-white">
            Creator Earnings & Agent Studio
          </h1>
          <p className="mt-1 text-sm text-[#8E8E8E]">
            Track how much your published agents earn from users, monitor buyer ratings, and pitch open Developer Briefs.
          </p>
        </div>

        {/* Creator Selector (My Wallet + Seeded Creators for Instant Inspection) */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#242424] bg-[#0B0B0B] p-1">
          <button
            type="button"
            onClick={() => setActiveCreatorKey("me")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              activeCreatorKey === "me"
                ? "bg-white text-black"
                : "text-[#8E8E8E] hover:text-white"
            }`}
          >
            My Wallet
          </button>
          {DEMO_CREATORS.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setActiveCreatorKey(c.key)}
              className={`rounded-full px-3 py-1 font-mono text-xs transition ${
                activeCreatorKey === c.key
                  ? "bg-white text-black font-semibold"
                  : "text-[#8E8E8E] hover:text-white"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Creator KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SpotlightCard accentRim className="p-5">
          <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
            <span>My Net Earnings (80%)</span>
            <Coins className="h-4 w-4 text-white" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            +{stats.totalEarnedHbar.toFixed(2)} HBAR
          </div>
          <div className="mt-1 text-[11px] text-[#8E8E8E] tabular-nums">
            From {stats.grossUserSpendHbar.toFixed(2)} HBAR gross user spend
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-5">
          <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
            <span>Paid Hires by Users</span>
            <Users className="h-4 w-4 text-white" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {stats.totalPaidRuns}
          </div>
          <div className="mt-1 text-[11px] text-[#8E8E8E] tabular-nums">
            {stats.totalSamples} free sample trials run
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-5">
          <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
            <span>Sample → Paid Conversion</span>
            <TrendingUp className="h-4 w-4 text-white" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {stats.conversionPct}%
          </div>
          <div className="mt-1 text-[11px] text-[#8E8E8E]">
            Satisfaction-gated settlement
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-5">
          <div className="flex items-center justify-between text-xs text-[#8E8E8E]">
            <span>Buyer Reputation</span>
            <Star className="h-4 w-4 text-white" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            ★ {stats.avgRating}
          </div>
          <div className="mt-1 text-[11px] text-[#8E8E8E] tabular-nums">
            {stats.reviewCount} verified buyer review(s)
          </div>
        </SpotlightCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Creator's Published Agents & Earnings Table */}
        <div className="space-y-4 lg:col-span-7">
          <SpotlightCard className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#1F1F1F] px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Published Agents & User Revenue
                </h2>
                <p className="text-xs text-[#8E8E8E]">
                  Per-agent breakdown of user hires, payouts received, and reviews.
                </p>
              </div>
              <button
                type="button"
                onClick={onGoPublishAgent}
                className="rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
              >
                + New Agent
              </button>
            </div>

            {!loading && myAgents.length === 0 ? (
              <div className="p-8 text-center">
                <Sparkles className="mx-auto h-5 w-5 text-[#8E8E8E]" />
                <p className="mt-2 text-xs text-[#8E8E8E]">
                  {activeCreatorKey === "me" && !address
                    ? "Connect your wallet in the top right (or click nick.eth above to preview a live creator portfolio)."
                    : "You haven't published an agent under this wallet yet. Publish a Cloud API or GitHub repo to start earning 80% per run."}
                </p>
                <button
                  type="button"
                  onClick={onGoPublishAgent}
                  className="mt-4 rounded-xl border border-[#2B2B2B] bg-[#141414] px-4 py-2 text-xs font-medium text-white hover:border-white/50"
                >
                  Publish Your First Agent
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#1D1D1D]">
                {myAgents.map((ag) => {
                  const earned = ag.runsCompleted * ag.subcontractCostHbar;
                  const gross = ag.runsCompleted * ag.priceHbar;
                  return (
                    <motion.div
                      key={ag.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white">
                              {ag.name}
                            </span>
                            <span className="rounded border border-[#2B2B2B] bg-[#141414] px-2 py-0.5 font-mono text-[10px] uppercase text-[#D4D4D4]">
                              {ag.deliveryMode}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#8E8E8E] tabular-nums">
                            <span>
                              Price: <strong className="font-mono text-white">{ag.priceHbar.toFixed(2)} HBAR</strong>
                            </span>
                            <span>·</span>
                            <span>{ag.runsCompleted} paid hires</span>
                            <span>·</span>
                            <span>{ag.sampleRuns} samples</span>
                            <span>·</span>
                            <span>★ {ag.avgRating ?? "New"}</span>
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums">
                          <div className="text-base font-semibold text-white">
                            +{earned.toFixed(2)} HBAR
                          </div>
                          <div className="text-[11px] text-[#8E8E8E]">
                            from {gross.toFixed(2)} HBAR user spend
                          </div>
                        </div>
                      </div>

                      {ag.githubUrl && (
                        <div className="mt-2.5">
                          <a
                            href={ag.githubUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#8E8E8E] hover:text-white"
                          >
                            <Github className="h-3 w-3" />
                            {ag.githubUrl}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        </div>
                      )}

                      {ag.reviews[0] && (
                        <div className="mt-3 rounded-xl border border-[#222222] bg-[#070707] p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-[#8E8E8E]">
                              Latest Buyer Feedback:
                            </span>
                            <span className="font-mono text-white">
                              {"★".repeat(ag.reviews[0].rating)}
                            </span>
                          </div>
                          <p className="mt-1 text-[#D4D4D4]">
                            &ldquo;{ag.reviews[0].comment}&rdquo;
                          </p>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            )}
          </SpotlightCard>
        </div>

        {/* Right Feed: Open Developer Briefs ("Ads for Developers") */}
        <div className="space-y-4 lg:col-span-5">
          <SpotlightCard className="p-5">
            <div className="flex items-center justify-between border-b border-[#1F1F1F] pb-3.5">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-white" />
                <h2 className="text-sm font-semibold text-white">
                  Open Buyer Briefs ({openBriefs.length})
                </h2>
              </div>
              <span className="font-mono text-[10px] uppercase text-[#8E8E8E]">
                Build & Earn
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {openBriefs.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border border-[#242424] bg-[#080808] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-semibold text-white">
                      {b.briefSpec?.title || b.prompt.slice(0, 64)}
                    </h3>
                    <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-black tabular-nums">
                      {b.amountFormatted} {b.tokenSymbol}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#8E8E8E]">
                    {b.briefSpec?.summary || b.prompt}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-[#1C1C1C] pt-2.5">
                    <EnsBadge
                      addressOrEns={b.requesterEns || b.requesterAddress}
                      roleLabel="Commissioning Buyer"
                    />
                    <button
                      type="button"
                      onClick={onGoPitchBrief}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-white hover:underline"
                    >
                      Pitch GitHub / Sample
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </SpotlightCard>
        </div>
      </div>
    </div>
  );
}
