"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  Lock,
  Play,
  Plus,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { parseEther, zeroAddress } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { EnsBadge } from "@/components/EnsBadge";
import { FormattedResult } from "@/components/ui/FormattedResult";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { AGENT_MART_ESCROW_ABI, CONTRACT_ADDRESSES } from "@/lib/contracts";
import type { LiveBountyRequest, MarketplaceAgent } from "@/lib/store";

interface RequestsViewProps {
  isVerified: boolean;
  prefilledPrompt: string;
  onClearPrefill: () => void;
  onRequireVerify: () => void;
  onOpenGovernance: () => void;
}

function BountyStagePill({
  status,
}: {
  status: LiveBountyRequest["status"];
}) {
  const step = status === "Open" ? 1 : status === "Submitted" ? 2 : 3;
  return (
    <div className="flex items-center gap-1.5 text-[11px]">
      <span
        className={`rounded-full px-2.5 py-0.5 font-medium ${
          step >= 1
            ? "border border-[#303030] bg-[#191919] text-[#FFFFFF]"
            : "text-[#6E6E6E]"
        }`}
      >
        1. Funded
      </span>
      <span className="text-[#525252]">→</span>
      <span
        className={`rounded-full px-2.5 py-0.5 font-medium ${
          step === 2
            ? "border border-white/45 bg-white/12 text-white"
            : step > 2
              ? "border border-[#303030] bg-[#191919] text-[#FFFFFF]"
              : "text-[#6E6E6E]"
        }`}
      >
        2. In Review
      </span>
      <span className="text-[#525252]">→</span>
      <span
        className={`rounded-full px-2.5 py-0.5 font-medium ${
          status === "Completed"
            ? "border border-white bg-white text-black font-semibold"
            : "text-[#6E6E6E]"
        }`}
      >
        {status === "Cancelled" ? "Refunded" : "3. Paid Out"}
      </span>
    </div>
  );
}

export function RequestsView({
  isVerified,
  prefilledPrompt,
  onClearPrefill,
  onRequireVerify,
  onOpenGovernance,
}: RequestsViewProps) {
  const { address, chain } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  const [requests, setRequests] = useState<LiveBountyRequest[]>([]);
  const [agents, setAgents] = useState<MarketplaceAgent[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);

  const [showCreateModal, setShowCreateModal] = useState(
    Boolean(prefilledPrompt)
  );
  const [prompt, setPrompt] = useState(prefilledPrompt);
  const [amount, setAmount] = useState("0.10");
  const [tokenSymbol, setTokenSymbol] = useState<"HBAR" | "ETH" | "USDC">(
    "HBAR"
  );
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeSubmitId, setActiveSubmitId] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [previewSummary, setPreviewSummary] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, string>>({});

  useEffect(() => {
    if (prefilledPrompt) {
      setPrompt(prefilledPrompt);
      setShowCreateModal(true);
      onClearPrefill();
    }
  }, [prefilledPrompt, onClearPrefill]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const query =
        statusFilter !== "ALL"
          ? `?status=${encodeURIComponent(statusFilter)}`
          : "";
      const [reqRes, agentRes] = await Promise.all([
        fetch(`/api/requests${query}`),
        fetch("/api/agents"),
      ]);
      const reqJson = await reqRes.json();
      const agentJson = await agentRes.json();
      if (reqRes.ok && Array.isArray(reqJson.requests)) {
        setRequests(reqJson.requests);
      }
      if (agentRes.ok && Array.isArray(agentJson.agents)) {
        setAgents(agentJson.agents);
        if (agentJson.agents[0] && !selectedAgentId) {
          setSelectedAgentId(agentJson.agents[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, selectedAgentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!address) {
      setErrorMsg("Connect your wallet in the top right before funding a bounty.");
      return;
    }
    if (!isVerified) {
      onRequireVerify();
      return;
    }

    setCreating(true);
    try {
      let escrowTxHash: string | null = null;
      if (
        CONTRACT_ADDRESSES.escrow &&
        walletClient &&
        publicClient &&
        chain?.id === Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296) &&
        (tokenSymbol === "HBAR" || tokenSymbol === "ETH")
      ) {
        const weiValue = parseEther(amount);
        const hash = await walletClient.writeContract({
          address: CONTRACT_ADDRESSES.escrow,
          abi: AGENT_MART_ESCROW_ABI,
          functionName: "createRequest",
          args: [zeroAddress, weiValue, prompt.trim()],
          value: weiValue,
          account: address,
          chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        escrowTxHash = hash;
      }

      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          requesterAddress: address,
          tokenSymbol,
          tokenAddress: zeroAddress,
          amountFormatted: amount,
          prompt: prompt.trim(),
          escrowTxHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create bounty");
      }

      setPrompt("");
      setShowCreateModal(false);
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Escrow transaction cancelled"
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleBuilderSubmit(req: LiveBountyRequest) {
    setErrorMsg(null);
    if (!address) {
      setErrorMsg("Connect your wallet first to submit your agent.");
      return;
    }
    if (!isVerified) {
      onRequireVerify();
      return;
    }

    const chosen = agents.find((a) => a.id === selectedAgentId);
    if (!chosen) return;

    setSubmittingId(req.id);
    try {
      let txHash: string | null = null;
      if (
        CONTRACT_ADDRESSES.escrow &&
        req.onChainId &&
        walletClient &&
        publicClient &&
        chain?.id === Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296)
      ) {
        const hash = await walletClient.writeContract({
          address: CONTRACT_ADDRESSES.escrow,
          abi: AGENT_MART_ESCROW_ABI,
          functionName: "submitToRequest",
          args: [
            BigInt(req.onChainId),
            BigInt(chosen.onChainId ?? 0),
            chosen.endpointUrl,
            previewSummary.trim() || chosen.description,
          ],
          account: address,
          chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        txHash = hash;
      }

      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          requestId: req.id,
          agentId: chosen.id,
          builderAddress: address,
          endpointUrl: chosen.endpointUrl,
          previewSummary: previewSummary.trim() || chosen.description,
          txHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Submission failed");

      setPreviewSummary("");
      setActiveSubmitId(null);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleTestSubmission(
    req: LiveBountyRequest,
    subId: string,
    agentId: string
  ) {
    const target = agents.find((a) => a.id === agentId);
    const slug = target?.slug || agentId;
    setTestResults((prev) => ({
      ...prev,
      [subId]: "Running preview against your bounty prompt…",
    }));

    const res = await fetch(`/api/agents/${slug}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: req.prompt }),
    });
    const data = await res.json();
    setTestResults((prev) => ({
      ...prev,
      [subId]: res.ok ? data.output : `Error: ${data.error || "Failed"}`,
    }));
  }

  async function handleApproveWinner(
    req: LiveBountyRequest,
    submissionIndex: number
  ) {
    setErrorMsg(null);
    if (!address) {
      setErrorMsg("Connect the Requester wallet to release funds.");
      return;
    }
    if (!isVerified) {
      onRequireVerify();
      return;
    }

    const key = `${req.id}-${submissionIndex}`;
    setApprovingKey(key);
    try {
      let settlementTxHash: string | null = null;
      if (
        CONTRACT_ADDRESSES.escrow &&
        req.onChainId &&
        walletClient &&
        publicClient &&
        chain?.id === Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296)
      ) {
        const hash = await walletClient.writeContract({
          address: CONTRACT_ADDRESSES.escrow,
          abi: AGENT_MART_ESCROW_ABI,
          functionName: "approveWinner",
          args: [BigInt(req.onChainId), BigInt(submissionIndex)],
          account: address,
          chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        settlementTxHash = hash;
      }

      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve",
          requestId: req.id,
          submissionIndex,
          requesterAddress: address,
          settlementTxHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Escrow release failed");

      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Escrow approval failed"
      );
    } finally {
      setApprovingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[#FFFFFF]">
            No-Admin Bounty Board
          </h1>
          <p className="mt-1 text-sm text-[#8E8E8E]">
            Lock a bounty in smart-contract escrow, test Builder submissions side by side, and release payment in one click.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenGovernance}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#111111] px-3.5 py-2.5 text-xs font-medium text-[#D4D4D4] transition hover:border-[#3B3B3B] hover:text-[#FFFFFF]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-white" />
            <span>Safety Rules</span>
          </button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              if (!isVerified) {
                onRequireVerify();
                return;
              }
              setShowCreateModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5]"
          >
            {isVerified ? (
              <Plus className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            <span>Post New Bounty</span>
          </motion.button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: "ALL", label: "All Bounties" },
          { id: "Open", label: "Open" },
          { id: "Submitted", label: "Ready to Review" },
          { id: "Completed", label: "Paid Out" },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => setStatusFilter(st.id)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              statusFilter === st.id
                ? "border-[#FFFFFF] bg-[#FFFFFF] text-black"
                : "border-[#252525] bg-[#0F0F0F] text-[#8E8E8E] hover:text-[#FFFFFF]"
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-white/35 bg-[#141414] px-4 py-3 text-xs text-white">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-[14px] border border-[#222222] bg-[#0A0A0A]"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((req) => {
            const isRequester =
              address &&
              req.requesterAddress.toLowerCase() === address.toLowerCase();

            return (
              <SpotlightCard
                key={req.id}
                accentRim={req.status === "Completed"}
                className="p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1F1F1F] pb-4">
                  <div className="space-y-2 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-3">
                      <BountyStagePill status={req.status} />
                      <span className="text-xs text-[#6E6E6E]">Posted by</span>
                      <EnsBadge
                        addressOrEns={req.requesterEns || req.requesterAddress}
                        roleLabel="Bounty Requester"
                      />
                    </div>
                    <p className="pt-1 text-base font-medium leading-snug text-[#FFFFFF]">
                      {req.prompt}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/25 bg-white/[0.05] px-4 py-2.5 text-right tabular-nums">
                    <div className="font-mono text-lg font-semibold text-white">
                      {req.amountFormatted} {req.tokenSymbol}
                    </div>
                    <div className="text-[11px] text-[#8E8E8E]">
                      Locked in Escrow
                    </div>
                  </div>
                </div>

                {/* Submissions Area */}
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#8E8E8E]">
                      Builder Submissions ({req.submissions.length})
                    </span>

                    {(req.status === "Open" || req.status === "Submitted") && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSubmitId(
                            activeSubmitId === req.id ? null : req.id
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#141414] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] transition hover:border-white/50"
                      >
                        <Send className="h-3 w-3 text-white" />
                        <span>Submit Your Agent</span>
                      </button>
                    )}
                  </div>

                  {activeSubmitId === req.id && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#262626] bg-[#080808] p-3.5 md:grid-cols-4"
                    >
                      <select
                        value={selectedAgentId}
                        onChange={(e) => setSelectedAgentId(e.target.value)}
                        className="rounded-xl border border-[#282828] bg-[#121212] px-3 py-2 text-xs text-[#FFFFFF]"
                      >
                        {agents.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                      <input
                        value={previewSummary}
                        onChange={(e) => setPreviewSummary(e.target.value)}
                        placeholder="Briefly describe how your agent solves this…"
                        className="rounded-xl border border-[#282828] bg-[#121212] px-3 py-2 text-xs text-[#FFFFFF] md:col-span-2"
                      />
                      <button
                        type="button"
                        disabled={submittingId === req.id}
                        onClick={() => handleBuilderSubmit(req)}
                        className="rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-black disabled:opacity-50"
                      >
                        {submittingId === req.id
                          ? "Submitting…"
                          : "Send Entry"}
                      </button>
                    </motion.div>
                  )}

                  {req.submissions.length === 0 && (
                    <p className="rounded-xl border border-dashed border-[#242424] bg-[#090909] px-4 py-3 text-xs text-[#6E6E6E]">
                      No Builder submissions yet—be the first verified Builder to submit an agent endpoint.
                    </p>
                  )}

                  {req.submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-[#242424] bg-[#080808] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="text-sm font-semibold text-[#FFFFFF]">
                            {sub.agentName}
                          </span>
                          <EnsBadge
                            addressOrEns={sub.builderEns || sub.builderAddress}
                            showVerifiedDot
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleTestSubmission(req, sub.id, sub.agentId)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B2B2B] bg-[#131313] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] transition hover:border-[#3E3E3E]"
                          >
                            <Play className="h-3 w-3 text-white" />
                            Test Agent
                          </button>

                          {req.status === "Submitted" && (
                            <button
                              type="button"
                              disabled={
                                approvingKey ===
                                  `${req.id}-${sub.submissionIndex}` ||
                                !isRequester
                              }
                              title={
                                isRequester
                                  ? "Release bounty funds to this Builder"
                                  : "Only the wallet that posted this bounty can release funds"
                              }
                              onClick={() =>
                                handleApproveWinner(req, sub.submissionIndex)
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {approvingKey ===
                              `${req.id}-${sub.submissionIndex}`
                                ? "Releasing…"
                                : isRequester
                                  ? "Release Bounty"
                                  : "Requester Only"}
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="mt-2 text-xs leading-relaxed text-[#8E8E8E]">
                        {sub.previewSummary}
                      </p>

                      {testResults[sub.id] && (
                        <div className="mt-3 rounded-xl border border-[#222222] bg-[#0F0F0F] p-3.5">
                          <FormattedResult content={testResults[sub.id]} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {req.status === "Completed" && req.winnerAddress && (
                  <div className="mt-4 flex items-center justify-between border-t border-[#1F1F1F] pt-3 text-xs">
                    <span className="font-medium text-white">
                      Bounty paid out directly from escrow to:
                    </span>
                    <EnsBadge
                      addressOrEns={req.winnerEns || req.winnerAddress}
                      showVerifiedDot
                    />
                  </div>
                )}
              </SpotlightCard>
            );
          })}
        </div>
      )}

      {/* Post Bounty Modal */}
      <AnimatePresence>
        {showCreateModal && (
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
              onSubmit={handleCreateRequest}
              className="w-full max-w-lg rounded-[20px] border border-[#282828] bg-[#0B0B0B] p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between border-b border-[#212121] pb-4">
                <div>
                  <h3 className="text-base font-semibold text-[#FFFFFF]">
                    Fund a New Agent Bounty
                  </h3>
                  <p className="mt-0.5 text-xs text-[#8E8E8E]">
                    Funds stay locked in non-custodial escrow until you approve a winning Builder—or cancel anytime for an instant refund.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-[#FFFFFF]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    What should the agent do?
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe inputs, data sources, and what output you expect…"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] p-3 text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Bounty Reward
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="flex-1 rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-[#FFFFFF] tabular-nums focus:border-white focus:outline-none"
                    />
                    <select
                      value={tokenSymbol}
                      onChange={(e) =>
                        setTokenSymbol(
                          e.target.value as "HBAR" | "ETH" | "USDC"
                        )
                      }
                      className="rounded-xl border border-[#282828] bg-[#161616] px-3.5 font-mono text-xs text-[#FFFFFF]"
                    >
                      <option value="HBAR">HBAR</option>
                      <option value="ETH">ETH</option>
                      <option value="USDC">USDC</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-[#282828] px-4 py-2 text-xs text-[#8E8E8E] hover:text-[#FFFFFF]"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={creating}
                  className="rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
                >
                  {creating ? "Locking Escrow…" : "Lock Funds & Post"}
                </motion.button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
