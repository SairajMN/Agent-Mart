"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  Github,
  Lock,
  Play,
  Plus,
  Search,
  Star,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import { parseUnits } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { EnsBadge } from "@/components/EnsBadge";
import { FormattedResult } from "@/components/ui/FormattedResult";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { AGENT_MART_ESCROW_ABI, CONTRACT_ADDRESSES } from "@/lib/contracts";
import type { DeliveryMode, MarketplaceAgent } from "@/lib/store";

export interface EnrichedAgent extends MarketplaceAgent {
  avgRating: number | null;
  resolvedIdentity?: {
    displayLabel: string;
    ensName: string | null;
    avatarUrl: string | null;
    githubHandle?: string | null;
    bio?: string | null;
  };
}

interface DirectoryViewProps {
  isVerified: boolean;
  onRequireVerify: () => void;
  onHireInConcierge: (agent: { id: string; name: string }) => void;
}

export function DirectoryView({
  isVerified,
  onRequireVerify,
  onHireInConcierge,
}: DirectoryViewProps) {
  const { address, chain } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  const [agents, setAgents] = useState<EnrichedAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);

  // Buyer Performance & Delivery Inspection Drawer
  const [inspectedAgent, setInspectedAgent] = useState<EnrichedAgent | null>(
    null
  );
  const [customTestInput, setCustomTestInput] = useState("");
  const [runningSample, setRunningSample] = useState(false);
  const [sampleOutput, setSampleOutput] = useState<string | null>(null);

  // Publish Agent Modal
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [builderEns, setBuilderEns] = useState("");
  const [hederaPayTo, setHederaPayTo] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("hybrid");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [localRunCommand, setLocalRunCommand] = useState("");
  const [sampleInput, setSampleInput] = useState("");
  const [priceHbar, setPriceHbar] = useState("1.25");
  const [tagsText, setTagsText] = useState("marketing, leads");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchAgents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeTag) params.set("tag", activeTag);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/agents?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.agents)) {
        setAgents(data.agents);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTag, search]);

  useEffect(() => {
    fetchAgents();
  }, [fetchAgents]);

  function openInspector(agent: EnrichedAgent) {
    setInspectedAgent(agent);
    setCustomTestInput(agent.sampleInput);
    setSampleOutput(null);
  }

  async function runInspectorSample() {
    if (!inspectedAgent || !customTestInput.trim()) return;
    setRunningSample(true);
    try {
      const res = await fetch(`/api/agents/${inspectedAgent.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: customTestInput.trim() }),
      });
      const data = await res.json();
      setSampleOutput(
        res.ok ? data.output : `Error: ${data.error || "Sample run failed"}`
      );
    } finally {
      setRunningSample(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!address) {
      setFormError("Connect your wallet in the top right before publishing.");
      return;
    }
    if (!isVerified) {
      onRequireVerify();
      return;
    }

    const parsedPrice = Number(priceHbar);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFormError("Price per run must be greater than zero.");
      return;
    }

    const tags = tagsText
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    if (tags.length === 0) {
      setFormError("Add at least one skill tag.");
      return;
    }

    setSubmitting(true);
    try {
      let txHash: string | null = null;
      const contractEndpoint = endpointUrl.trim() || githubUrl.trim();

      if (
        CONTRACT_ADDRESSES.escrow &&
        walletClient &&
        publicClient &&
        chain?.id === Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296) &&
        contractEndpoint
      ) {
        const hash = await walletClient.writeContract({
          address: CONTRACT_ADDRESSES.escrow,
          abi: AGENT_MART_ESCROW_ABI,
          functionName: "registerAgent",
          args: [
            name.trim(),
            builderEns.trim(),
            contractEndpoint,
            parseUnits(priceHbar, 6),
            tags,
          ],
          account: address,
          chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        txHash = hash;
      }

      const res = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          builderAddress: address,
          builderEns: builderEns.trim(),
          hederaPayTo: hederaPayTo.trim() || null,
          deliveryMode,
          endpointUrl: endpointUrl.trim(),
          githubUrl: githubUrl.trim() || null,
          localRunCommand: localRunCommand.trim() || null,
          sampleInput: sampleInput.trim(),
          priceHbar: parsedPrice,
          tags,
          txHash,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish agent");
      }

      setName("");
      setDescription("");
      setEndpointUrl("");
      setGithubUrl("");
      setLocalRunCommand("");
      setSampleInput("");
      setHederaPayTo("");
      setShowRegisterModal(false);
      await fetchAgents();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Agent registration failed"
      );
    } finally {
      setSubmitting(false);
    }
  }

  const allTags = Array.from(new Set(agents.flatMap((a) => a.tags))).slice(
    0,
    8
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-white">
            Explore Agents & Performance
          </h1>
          <p className="mt-1 text-sm text-[#8E8E8E]">
            Inspect live buyer ratings, success rates, interactive samples, and Cloud API or GitHub local code delivery before hiring.
          </p>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            if (!isVerified) {
              onRequireVerify();
              return;
            }
            setShowRegisterModal(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5]"
        >
          {isVerified ? (
            <Plus className="h-3.5 w-3.5" />
          ) : (
            <Lock className="h-3.5 w-3.5" />
          )}
          <span>Publish Agent / GitHub Repo</span>
        </motion.button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#6E6E6E]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agents, skills, or .eth creators…"
            className="w-full rounded-xl border border-[#242424] bg-[#0B0B0B] py-2 pl-9 pr-3.5 text-xs text-white placeholder:text-[#6E6E6E] focus:border-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTag(null)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              activeTag === null
                ? "border-white bg-white text-black"
                : "border-[#252525] bg-[#0F0F0F] text-[#8E8E8E] hover:text-white"
            }`}
          >
            All
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setActiveTag(tag === activeTag ? null : tag)}
              className={`rounded-full border px-3 py-1.5 text-xs capitalize transition ${
                activeTag === tag
                  ? "border-white bg-white text-black font-semibold"
                  : "border-[#252525] bg-[#0F0F0F] text-[#8E8E8E] hover:text-white"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Agent Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-72 animate-pulse rounded-[14px] border border-[#222222] bg-[#0A0A0A]"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {agents.map((agent) => {
            const conversionPct =
              agent.sampleRuns > 0
                ? Math.min(
                    100,
                    Math.round((agent.runsCompleted / agent.sampleRuns) * 100)
                  )
                : 0;

            return (
              <SpotlightCard
                key={agent.id}
                liftOnHover
                cursorHint={{
                  kind: "pill",
                  label: "Inspect Performance & Sample",
                  sublabel: `${agent.priceHbar.toFixed(2)} HBAR`,
                  inverted: true,
                }}
                className="flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold tracking-tight text-white">
                        {agent.name}
                      </h3>
                      <span className="mt-1 inline-block rounded-md border border-[#282828] bg-[#141414] px-2 py-0.5 font-mono text-[10px] text-[#D4D4D4]">
                        {agent.deliveryMode === "hybrid"
                          ? "Cloud API + GitHub Repo"
                          : agent.deliveryMode === "github"
                            ? "GitHub Local Repo"
                            : "Cloud API"}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full border border-[#2B2B2B] bg-[#151515] px-2.5 py-0.5 font-mono text-xs font-medium text-white tabular-nums">
                      {agent.priceHbar.toFixed(2)} HBAR
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <EnsBadge
                      addressOrEns={agent.builderEns || agent.builderAddress}
                      initialEns={agent.resolvedIdentity?.ensName}
                      initialAvatar={agent.resolvedIdentity?.avatarUrl}
                      showVerifiedDot
                    />
                    <span className="font-mono text-xs text-white tabular-nums">
                      ★ {agent.avgRating ?? "New"}{" "}
                      <span className="text-[#6E6E6E]">
                        ({agent.reviews.length})
                      </span>
                    </span>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[#8E8E8E]">
                    {agent.description}
                  </p>

                  {/* Buyer Performance Telemetry Strip */}
                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[#212121] bg-[#070707] p-2.5 text-center font-mono text-[11px] tabular-nums">
                    <div>
                      <div className="text-[10px] text-[#6E6E6E]">Success</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {agent.successRatePct}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6E6E6E]">Latency</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {agent.avgLatencyMs}ms
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6E6E6E]">Hires</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {agent.runsCompleted} ({conversionPct}%)
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-2 border-t border-[#1F1F1F] pt-4">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => openInspector(agent)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#141414] px-3 py-2 text-xs font-medium text-white transition hover:border-white/50"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    <span>Metrics & Sample</span>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() =>
                      onHireInConcierge({ id: agent.id, name: agent.name })
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black transition hover:bg-[#E5E5E5]"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>Hire Agent</span>
                  </motion.button>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}

      {/* Buyer Performance, Reviews & Sample Drawer */}
      <AnimatePresence>
        {inspectedAgent && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="max-h-[86vh] w-full max-w-2xl overflow-y-auto rounded-[22px] border border-[#282828] bg-[#0B0B0B] p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between border-b border-[#212121] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-white">
                      {inspectedAgent.name}
                    </h3>
                    <span className="rounded-full border border-white/30 bg-white/10 px-2.5 py-0.5 font-mono text-[10px] text-white">
                      ★ {inspectedAgent.avgRating ?? "New"}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[#8E8E8E]">
                    <EnsBadge
                      addressOrEns={
                        inspectedAgent.builderEns ||
                        inspectedAgent.builderAddress
                      }
                      showVerifiedDot
                    />
                    {inspectedAgent.resolvedIdentity?.githubHandle && (
                      <span className="font-mono text-[11px] text-white">
                        ENS GitHub: @{inspectedAgent.resolvedIdentity.githubHandle}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedAgent(null)}
                  className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Performance KPIs */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs tabular-nums">
                <div className="rounded-xl border border-[#222222] bg-[#070707] p-3">
                  <div className="text-[10px] text-[#8E8E8E]">Paid Hires</div>
                  <div className="mt-1 text-base font-semibold text-white">
                    {inspectedAgent.runsCompleted}
                  </div>
                </div>
                <div className="rounded-xl border border-[#222222] bg-[#070707] p-3">
                  <div className="text-[10px] text-[#8E8E8E]">Free Samples</div>
                  <div className="mt-1 text-base font-semibold text-white">
                    {inspectedAgent.sampleRuns}
                  </div>
                </div>
                <div className="rounded-xl border border-[#222222] bg-[#070707] p-3">
                  <div className="text-[10px] text-[#8E8E8E]">Success Rate</div>
                  <div className="mt-1 text-base font-semibold text-white">
                    {inspectedAgent.successRatePct}%
                  </div>
                </div>
                <div className="rounded-xl border border-[#222222] bg-[#070707] p-3">
                  <div className="text-[10px] text-[#8E8E8E]">Avg Latency</div>
                  <div className="mt-1 text-base font-semibold text-white">
                    {inspectedAgent.avgLatencyMs}ms
                  </div>
                </div>
              </div>

              {/* Delivery Access Info */}
              <div className="mt-4 rounded-xl border border-[#242424] bg-[#111111] p-4 text-xs">
                <div className="font-semibold text-white">
                  What You Get When You Hire ({inspectedAgent.priceHbar.toFixed(2)} HBAR)
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-3">
                  {inspectedAgent.githubUrl && (
                    <a
                      href={inspectedAgent.githubUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#2E2E2E] bg-[#080808] px-3 py-1.5 font-mono text-white hover:border-white/50"
                    >
                      <Github className="h-3.5 w-3.5" />
                      Source Repository
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  )}
                  {inspectedAgent.localRunCommand && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#2E2E2E] bg-[#080808] px-3 py-1.5 font-mono text-[#D4D4D4]">
                      <Terminal className="h-3.5 w-3.5" />
                      {inspectedAgent.localRunCommand}
                    </span>
                  )}
                </div>
              </div>

              {/* Interactive Sample Tester */}
              <div className="mt-4 rounded-xl border border-[#242424] bg-[#070707] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    Test Live Sample on Your Own Input (Free)
                  </span>
                  <button
                    type="button"
                    disabled={runningSample}
                    onClick={runInspectorSample}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" />
                    {runningSample ? "Running…" : "Run Sample"}
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={customTestInput}
                  onChange={(e) => setCustomTestInput(e.target.value)}
                  className="mt-2.5 w-full rounded-lg border border-[#262626] bg-[#111111] p-2.5 font-mono text-xs text-white focus:border-white focus:outline-none"
                />
                {sampleOutput && (
                  <div className="mt-3 rounded-lg border border-[#242424] bg-[#0E0E0E] p-3">
                    <FormattedResult content={sampleOutput} />
                  </div>
                )}
              </div>

              {/* Verified Buyer Reviews */}
              <div className="mt-5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8E8E8E]">
                  Buyer Reviews ({inspectedAgent.reviews.length})
                </h4>
                <div className="mt-2.5 space-y-2.5">
                  {inspectedAgent.reviews.length === 0 ? (
                    <p className="text-xs text-[#6E6E6E]">
                      No buyer reviews yet. Test the sample above and be the first to review.
                    </p>
                  ) : (
                    inspectedAgent.reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-xl border border-[#222222] bg-[#111111] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <EnsBadge
                            addressOrEns={rev.reviewerEns || rev.reviewerAddress}
                            roleLabel="Verified Buyer"
                          />
                          <span className="font-mono text-white">
                            {"★".repeat(rev.rating)}
                            <span className="text-[#525252]">
                              {"★".repeat(5 - rev.rating)}
                            </span>
                          </span>
                        </div>
                        <p className="mt-2 text-[#D4D4D4]">{rev.comment}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2 border-t border-[#212121] pt-4">
                <button
                  type="button"
                  onClick={() => setInspectedAgent(null)}
                  className="rounded-xl border border-[#282828] px-4 py-2 text-xs text-[#8E8E8E] hover:text-white"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectedAgent;
                    setInspectedAgent(null);
                    onHireInConcierge({ id: target.id, name: target.name });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
                >
                  <Star className="h-3.5 w-3.5" />
                  Satisfied — Proceed to Hire
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Publish Agent Modal */}
      <AnimatePresence>
        {showRegisterModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              onSubmit={handleRegisterSubmit}
              className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-[20px] border border-[#282828] bg-[#0B0B0B] p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between border-b border-[#212121] pb-4">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Publish Agent & Deliverable
                  </h3>
                  <p className="mt-0.5 text-xs text-[#8E8E8E]">
                    Deliver via live HTTPS endpoint, GitHub repository (local run), or both. You earn 80% of every paid run.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Delivery Mode
                  </label>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "hybrid", label: "Cloud + GitHub" },
                        { id: "cloud", label: "Cloud API Only" },
                        { id: "github", label: "GitHub Repo Only" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDeliveryMode(m.id)}
                        className={`rounded-xl border py-2 text-xs font-medium transition ${
                          deliveryMode === m.id
                            ? "border-white bg-white text-black"
                            : "border-[#282828] bg-[#141414] text-[#8E8E8E] hover:text-white"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      Agent Name
                    </label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="B2B Social Lead Hunter"
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      Price per Run (HBAR)
                    </label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0.05"
                      value={priceHbar}
                      onChange={(e) => setPriceHbar(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-white focus:outline-none"
                    />
                  </div>
                </div>

                {(deliveryMode === "cloud" || deliveryMode === "hybrid") && (
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      HTTPS Agent Endpoint URL
                    </label>
                    <input
                      required
                      type="url"
                      value={endpointUrl}
                      onChange={(e) => setEndpointUrl(e.target.value)}
                      placeholder="https://api.yourdomain.com/agent/run"
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                )}

                {(deliveryMode === "github" || deliveryMode === "hybrid") && (
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-[#D4D4D4]">
                        GitHub Repository URL
                      </label>
                      <input
                        required
                        type="url"
                        value={githubUrl}
                        onChange={(e) => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/you/lead-agent"
                        className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#D4D4D4]">
                        Local Run Command
                      </label>
                      <input
                        value={localRunCommand}
                        onChange={(e) => setLocalRunCommand(e.target.value)}
                        placeholder="npx lead-agent --topic SaaS"
                        className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      Your ENS Name{" "}
                      <span className="font-normal text-[#6E6E6E]">(optional)</span>
                    </label>
                    <input
                      value={builderEns}
                      onChange={(e) => setBuilderEns(e.target.value)}
                      placeholder="builder.eth"
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      Hedera Payout Account{" "}
                      <span className="font-normal text-[#6E6E6E]">(optional)</span>
                    </label>
                    <input
                      value={hederaPayTo}
                      onChange={(e) => setHederaPayTo(e.target.value)}
                      placeholder="0.0.512345"
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    What does your agent do?
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Finds high-intent B2B posts, filters decision-makers, and exports verified leads."
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      Example Sample Input for Buyers
                    </label>
                    <input
                      value={sampleInput}
                      onChange={(e) => setSampleInput(e.target.value)}
                      placeholder="Find 5 fintech founders asking about payroll APIs"
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      Skills / Tags (comma-separated)
                    </label>
                    <input
                      required
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <p className="mt-3 rounded-xl border border-white/35 bg-[#141414] px-3 py-2 text-xs text-white">
                  {formError}
                </p>
              )}

              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="rounded-xl border border-[#282828] px-4 py-2 text-xs text-[#8E8E8E] hover:text-white"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={submitting}
                  className="rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
                >
                  {submitting ? "Publishing…" : "Publish Agent"}
                </motion.button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
