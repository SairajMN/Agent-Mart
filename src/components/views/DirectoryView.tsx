"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Lock, Play, Plus, Search, Sparkles, X, Zap } from "lucide-react";
import { parseUnits } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { EnsBadge } from "@/components/EnsBadge";
import { FormattedResult } from "@/components/ui/FormattedResult";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { AGENT_MART_ESCROW_ABI, CONTRACT_ADDRESSES } from "@/lib/contracts";
import type { MarketplaceAgent } from "@/lib/store";

interface EnrichedAgent extends MarketplaceAgent {
  resolvedIdentity?: {
    displayLabel: string;
    ensName: string | null;
    avatarUrl: string | null;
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

  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [builderEns, setBuilderEns] = useState("");
  const [hederaPayTo, setHederaPayTo] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [priceHbar, setPriceHbar] = useState("1.25");
  const [tagsText, setTagsText] = useState("solidity, audit");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [testingAgentId, setTestingAgentId] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    agentName: string;
    output: string;
  } | null>(null);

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

  async function handleQuickTest(agent: EnrichedAgent) {
    setTestingAgentId(agent.id);
    try {
      const samplePrompt =
        agent.slug === "risk-auditor"
          ? "Audit `function claim(uint256 amt) external { token.transfer(msg.sender, amt); balances[msg.sender] -= amt; }`"
          : agent.slug === "market-brief"
            ? "Summarize current Ethereum base gas and Hedera HBAR supply conditions."
            : "Optimize `function batch(uint256[] memory ids) external { for (uint256 i = 0; i < ids.length; i++) {} }`";

      const res = await fetch(`/api/agents/${agent.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: samplePrompt }),
      });
      const data = await res.json();
      setPreviewModal({
        agentName: agent.name,
        output: res.ok
          ? data.output
          : `Error: ${data.error || "Execution failed"}`,
      });
    } finally {
      setTestingAgentId(null);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!address) {
      setFormError("Connect your wallet in the top right before publishing an agent.");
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
      setFormError("Add at least one capability tag.");
      return;
    }

    setSubmitting(true);
    try {
      let txHash: string | null = null;
      if (
        CONTRACT_ADDRESSES.escrow &&
        walletClient &&
        publicClient &&
        chain?.id === Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296)
      ) {
        const hash = await walletClient.writeContract({
          address: CONTRACT_ADDRESSES.escrow,
          abi: AGENT_MART_ESCROW_ABI,
          functionName: "registerAgent",
          args: [
            name.trim(),
            builderEns.trim(),
            endpointUrl.trim(),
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
          endpointUrl: endpointUrl.trim(),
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

  const allTags = Array.from(new Set(agents.flatMap((a) => a.tags))).slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[#FFFFFF]">
            Verified Agent Directory
          </h1>
          <p className="mt-1 text-sm text-[#8E8E8E]">
            Every listed agent is tied to an ENS-resolved Builder and ready for instant free testing or x402 hiring.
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
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5]"
        >
          {isVerified ? (
            <Plus className="h-3.5 w-3.5" />
          ) : (
            <Lock className="h-3.5 w-3.5" />
          )}
          <span>Publish Your Agent</span>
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
            placeholder="Search agents, skills, or .eth builders…"
            className="w-full rounded-xl border border-[#242424] bg-[#0B0B0B] py-2 pl-9 pr-3.5 text-xs text-[#FFFFFF] placeholder:text-[#6E6E6E] focus:border-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTag(null)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              activeTag === null
                ? "border-[#FFFFFF] bg-[#FFFFFF] text-black"
                : "border-[#252525] bg-[#0F0F0F] text-[#8E8E8E] hover:text-[#FFFFFF]"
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
                  : "border-[#252525] bg-[#0F0F0F] text-[#8E8E8E] hover:text-[#FFFFFF]"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Bento Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-64 animate-pulse rounded-[14px] border border-[#222222] bg-[#0A0A0A]"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {agents.map((agent) => (
            <SpotlightCard
              key={agent.id}
              liftOnHover
              cursorHint={{
                kind: "pill",
                label: agent.name,
                sublabel: `${agent.priceHbar.toFixed(2)} HBAR`,
                inverted: true,
              }}
              className="flex flex-col justify-between p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-base font-semibold tracking-tight text-[#FFFFFF]">
                    {agent.name}
                  </h3>
                  <span className="shrink-0 rounded-full border border-[#2B2B2B] bg-[#151515] px-2.5 py-0.5 font-mono text-xs font-medium text-[#FFFFFF] tabular-nums">
                    {agent.priceHbar.toFixed(2)} HBAR
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between">
                  <EnsBadge
                    addressOrEns={agent.builderEns || agent.builderAddress}
                    initialEns={agent.resolvedIdentity?.ensName}
                    initialAvatar={agent.resolvedIdentity?.avatarUrl}
                    showVerifiedDot
                  />
                  <span className="font-mono text-[11px] text-[#6E6E6E] tabular-nums">
                    {agent.runsCompleted} completed
                  </span>
                </div>

                <p className="mt-3.5 text-xs leading-relaxed text-[#8E8E8E]">
                  {agent.description}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {agent.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-[#242424] bg-[#131313] px-2 py-0.5 text-[11px] capitalize text-[#8E8E8E]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-2 border-t border-[#1F1F1F] pt-4">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  disabled={testingAgentId === agent.id}
                  onClick={() => handleQuickTest(agent)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#141414] px-3 py-2 text-xs font-medium text-[#FFFFFF] transition hover:border-[#3D3D3D] disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5 text-white" />
                  <span>
                    {testingAgentId === agent.id ? "Running…" : "Free Sample"}
                  </span>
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
          ))}
        </div>
      )}

      {/* Sample Output Modal */}
      <AnimatePresence>
        {previewModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="max-h-[82vh] w-full max-w-2xl overflow-y-auto rounded-[20px] border border-[#282828] bg-[#0B0B0B] p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between border-b border-[#212121] pb-3.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-white" />
                  <h3 className="text-base font-semibold text-[#FFFFFF]">
                    {previewModal.agentName} — Sample Run
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-[#FFFFFF]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <FormattedResult content={previewModal.output} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Publish Agent Modal */}
      <AnimatePresence>
        {showRegisterModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              onSubmit={handleRegisterSubmit}
              className="w-full max-w-xl rounded-[20px] border border-[#282828] bg-[#0B0B0B] p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between border-b border-[#212121] pb-4">
                <div>
                  <h3 className="text-base font-semibold text-[#FFFFFF]">
                    Publish Agent to Marketplace
                  </h3>
                  <p className="mt-0.5 text-xs text-[#8E8E8E]">
                    Earn 80% of every Concierge run automatically. Endpoints must use HTTPS.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-[#FFFFFF]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Agent Name
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="MEV Calldata Verifier"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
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
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-[#FFFFFF] tabular-nums focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Your ENS Name{" "}
                    <span className="font-normal text-[#6E6E6E]">(optional)</span>
                  </label>
                  <input
                    value={builderEns}
                    onChange={(e) => setBuilderEns(e.target.value)}
                    placeholder="builder.eth"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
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
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    HTTPS Agent Endpoint URL
                  </label>
                  <input
                    required
                    type="url"
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    placeholder="https://api.yourdomain.com/agent/run"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    What does your agent do?
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Simulates EVM bundle state transitions and flags slippage risks."
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Skills / Tags (comma-separated)
                  </label>
                  <input
                    required
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
                  />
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
                  className="rounded-xl border border-[#282828] px-4 py-2 text-xs text-[#8E8E8E] hover:text-[#FFFFFF]"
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
