"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  CheckCircle2,
  Github,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Terminal,
  ThumbsDown,
  X,
} from "lucide-react";
import { parseEther, zeroAddress } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { EnsBadge } from "@/components/EnsBadge";
import { FormattedResult } from "@/components/ui/FormattedResult";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { AGENT_MART_ESCROW_ABI, CONTRACT_ADDRESSES } from "@/lib/contracts";
import type {
  DeliveryMode,
  LiveBountyRequest,
  MarketplaceAgent,
} from "@/lib/store";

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
  if (status === "Cancelled") {
    return (
      <span className="rounded-full border border-[#333333] bg-[#141414] px-2.5 py-0.5 text-[11px] text-[#8E8E8E]">
        Cancelled & Refunded
      </span>
    );
  }
  const step = status === "Open" ? 1 : status === "Submitted" ? 2 : 3;
  return (
    <div className="flex items-center gap-1.5 text-[11px]">
      <span
        className={`rounded-full px-2.5 py-0.5 font-medium ${
          step >= 1
            ? "border border-[#303030] bg-[#191919] text-white"
            : "text-[#6E6E6E]"
        }`}
      >
        1. Open Brief
      </span>
      <span className="text-[#525252]">→</span>
      <span
        className={`rounded-full px-2.5 py-0.5 font-medium ${
          step === 2
            ? "border border-white/45 bg-white/12 text-white"
            : step > 2
              ? "border border-[#303030] bg-[#191919] text-white"
              : "text-[#6E6E6E]"
        }`}
      >
        2. Pitches Ready
      </span>
      <span className="text-[#525252]">→</span>
      <span
        className={`rounded-full px-2.5 py-0.5 font-medium ${
          status === "Completed"
            ? "bg-white font-semibold text-black"
            : "text-[#6E6E6E]"
        }`}
      >
        3. Delivered & Paid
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

  // Create Brief Modal
  const [showCreateModal, setShowCreateModal] = useState(
    Boolean(prefilledPrompt)
  );
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState(prefilledPrompt);
  const [inputsOutputs, setInputsOutputs] = useState("");
  const [deliveryPref, setDeliveryPref] = useState<DeliveryMode>("hybrid");
  const [amount, setAmount] = useState("75");
  const [tokenSymbol, setTokenSymbol] = useState<"HBAR" | "ETH" | "USDC">(
    "HBAR"
  );
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Pitch Submission State
  const [activePitchReqId, setActivePitchReqId] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [customPitchName, setCustomPitchName] = useState("");
  const [pitchDeliveryMode, setPitchDeliveryMode] =
    useState<DeliveryMode>("hybrid");
  const [pitchGithubUrl, setPitchGithubUrl] = useState("");
  const [pitchLocalCmd, setPitchLocalCmd] = useState("");
  const [pitchEndpointUrl, setPitchEndpointUrl] = useState("");
  const [previewSummary, setPreviewSummary] = useState("");
  const [sampleOutputText, setSampleOutputText] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Buyer Review / Approve / Decline / Cancel State
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<{
    reqId: string;
    subIdx: number;
  } | null>(null);
  const [declineFeedback, setDeclineFeedback] = useState("");
  const [declineRating, setDeclineRating] = useState(2);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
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
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!address) {
      setErrorMsg("Connect your wallet in the top right before funding a brief.");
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
          briefSpec: {
            title: title.trim() || prompt.trim().slice(0, 60),
            summary: prompt.trim(),
            inputsOutputs:
              inputsOutputs.trim() ||
              "Input parameters → Structured JSON/Markdown output",
            deliveryPreference: deliveryPref,
            acceptanceCriteria:
              "Must provide working sample output and GitHub repository or live endpoint.",
          },
          escrowTxHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish Developer Brief");
      }

      setTitle("");
      setPrompt("");
      setInputsOutputs("");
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

  async function handleBuilderPitch(req: LiveBountyRequest) {
    setErrorMsg(null);
    if (!address) {
      setErrorMsg("Connect your wallet first to pitch your agent.");
      return;
    }
    if (!isVerified) {
      onRequireVerify();
      return;
    }

    const chosen = agents.find((a) => a.id === selectedAgentId);
    const effectiveName =
      customPitchName.trim() || chosen?.name || "Custom Builder Agent";
    const effectiveGithub = pitchGithubUrl.trim() || chosen?.githubUrl || null;
    const effectiveEndpoint =
      pitchEndpointUrl.trim() || chosen?.endpointUrl || "";

    if (!previewSummary.trim()) {
      setErrorMsg("Describe your pitch and how your agent solves this brief.");
      return;
    }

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
            BigInt(chosen?.onChainId ?? 0),
            effectiveEndpoint || effectiveGithub || "https://github.com",
            previewSummary.trim(),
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
          agentId: chosen?.id || "",
          agentName: effectiveName,
          builderAddress: address,
          deliveryMode: pitchDeliveryMode,
          endpointUrl: effectiveEndpoint,
          githubUrl: effectiveGithub,
          localRunCommand: pitchLocalCmd.trim() || chosen?.localRunCommand || null,
          previewSummary: previewSummary.trim(),
          sampleOutput: sampleOutputText.trim() || null,
          txHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Pitch submission failed");

      setCustomPitchName("");
      setPitchGithubUrl("");
      setPitchLocalCmd("");
      setPitchEndpointUrl("");
      setPreviewSummary("");
      setSampleOutputText("");
      setActivePitchReqId(null);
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
    agentId: string,
    fallbackSample: string | null
  ) {
    const target = agents.find((a) => a.id === agentId);
    if (!target && fallbackSample) {
      setTestResults((prev) => ({ ...prev, [subId]: fallbackSample }));
      return;
    }
    const slug = target?.slug || agentId;
    setTestResults((prev) => ({
      ...prev,
      [subId]: "Running live sample check against your brief…",
    }));

    const res = await fetch(`/api/agents/${slug}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: req.prompt }),
    });
    const data = await res.json();
    setTestResults((prev) => ({
      ...prev,
      [subId]: res.ok
        ? data.output
        : fallbackSample || `Error: ${data.error || "Sample unavailable"}`,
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
          rating: 5,
          feedback: "Verified sample & GitHub delivery—escrow released.",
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

  async function handleDeclinePitch() {
    if (!declineTarget || !address) return;
    setErrorMsg(null);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "decline",
          requestId: declineTarget.reqId,
          submissionIndex: declineTarget.subIdx,
          requesterAddress: address,
          feedback:
            declineFeedback.trim() ||
            "Sample did not satisfy the acceptance criteria.",
          rating: declineRating,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not decline pitch");

      setDeclineTarget(null);
      setDeclineFeedback("");
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Decline failed");
    }
  }

  async function handleCancelAndRefund(req: LiveBountyRequest) {
    if (!address) return;
    setErrorMsg(null);
    setCancellingId(req.id);
    try {
      let refundTxHash: string | null = null;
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
          functionName: "cancelRequest",
          args: [BigInt(req.onChainId)],
          account: address,
          chain,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        refundTxHash = hash;
      }

      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cancel",
          requestId: req.id,
          requesterAddress: address,
          refundTxHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Refund failed");

      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-white">
            Developer Briefs & Bounties
          </h1>
          <p className="mt-1 text-sm text-[#8E8E8E]">
            Commissioned agent requests posted by buyers. Builders pitch GitHub code + live samples; buyers only release escrow if satisfied.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenGovernance}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#111111] px-3.5 py-2.5 text-xs font-medium text-[#D4D4D4] transition hover:border-[#3B3B3B] hover:text-white"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-white" />
            <span>Escrow Guardrails</span>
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
            <span>Post Developer Brief</span>
          </motion.button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: "ALL", label: "All Briefs" },
          { id: "Open", label: "Open for Builders" },
          { id: "Submitted", label: "Pitches Ready" },
          { id: "Completed", label: "Delivered & Paid" },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => setStatusFilter(st.id)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              statusFilter === st.id
                ? "border-white bg-white text-black"
                : "border-[#252525] bg-[#0F0F0F] text-[#8E8E8E] hover:text-white"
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
              className="h-48 animate-pulse rounded-[14px] border border-[#222222] bg-[#0A0A0A]"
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
                      <span className="text-xs text-[#6E6E6E]">Buyer:</span>
                      <EnsBadge
                        addressOrEns={req.requesterEns || req.requesterAddress}
                        roleLabel="Brief Requester"
                      />
                    </div>
                    <h3 className="pt-1 text-base font-semibold text-white">
                      {req.briefSpec?.title || req.prompt}
                    </h3>
                    {req.briefSpec && (
                      <div className="space-y-1 text-xs text-[#8E8E8E]">
                        <p>{req.briefSpec.summary}</p>
                        <p className="font-mono text-[11px] text-[#D4D4D4]">
                          {req.briefSpec.inputsOutputs} · Delivery:{" "}
                          <span className="uppercase text-white">
                            {req.briefSpec.deliveryPreference}
                          </span>
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="rounded-xl border border-white/25 bg-white/[0.05] px-4 py-2.5 text-right tabular-nums">
                      <div className="font-mono text-lg font-semibold text-white">
                        {req.amountFormatted} {req.tokenSymbol}
                      </div>
                      <div className="text-[11px] text-[#8E8E8E]">
                        Escrow Reward
                      </div>
                    </div>

                    {isRequester &&
                      (req.status === "Open" || req.status === "Submitted") && (
                        <button
                          type="button"
                          disabled={cancellingId === req.id}
                          onClick={() => handleCancelAndRefund(req)}
                          className="inline-flex items-center gap-1 text-[11px] text-[#8E8E8E] hover:text-white"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {cancellingId === req.id
                            ? "Refunding…"
                            : "Cancel & Refund 100%"}
                        </button>
                      )}
                  </div>
                </div>

                {/* Builder Pitches */}
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#8E8E8E]">
                      Developer Pitches ({req.submissions.length})
                    </span>

                    {(req.status === "Open" || req.status === "Submitted") && (
                      <button
                        type="button"
                        onClick={() =>
                          setActivePitchReqId(
                            activePitchReqId === req.id ? null : req.id
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#141414] px-3 py-1.5 text-xs font-medium text-white transition hover:border-white/50"
                      >
                        <Send className="h-3 w-3" />
                        <span>Pitch Agent + GitHub Code</span>
                      </button>
                    )}
                  </div>

                  {activePitchReqId === req.id && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="space-y-3 rounded-xl border border-[#262626] bg-[#080808] p-4 text-xs"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] text-[#8E8E8E]">
                            Link Existing Agent (optional)
                          </label>
                          <select
                            value={selectedAgentId}
                            onChange={(e) => setSelectedAgentId(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#282828] bg-[#121212] px-2.5 py-2 text-xs text-white"
                          >
                            <option value="">Custom New Build</option>
                            {agents.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#8E8E8E]">
                            Agent / Pitch Name
                          </label>
                          <input
                            value={customPitchName}
                            onChange={(e) => setCustomPitchName(e.target.value)}
                            placeholder="LeadPulse Scraper v1"
                            className="mt-1 w-full rounded-lg border border-[#282828] bg-[#121212] px-2.5 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#8E8E8E]">
                            Delivery Format
                          </label>
                          <select
                            value={pitchDeliveryMode}
                            onChange={(e) =>
                              setPitchDeliveryMode(
                                e.target.value as DeliveryMode
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-[#282828] bg-[#121212] px-2.5 py-2 text-xs text-white"
                          >
                            <option value="hybrid">Online API + GitHub</option>
                            <option value="github">GitHub Repo (Local)</option>
                            <option value="cloud">Online API Endpoint</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] text-[#8E8E8E]">
                            GitHub Repository URL
                          </label>
                          <input
                            value={pitchGithubUrl}
                            onChange={(e) => setPitchGithubUrl(e.target.value)}
                            placeholder="https://github.com/you/agent"
                            className="mt-1 w-full rounded-lg border border-[#282828] bg-[#121212] px-2.5 py-2 font-mono text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#8E8E8E]">
                            Local Run Command
                          </label>
                          <input
                            value={pitchLocalCmd}
                            onChange={(e) => setPitchLocalCmd(e.target.value)}
                            placeholder="npx leadpulse --keywords 'CRM'"
                            className="mt-1 w-full rounded-lg border border-[#282828] bg-[#121212] px-2.5 py-2 font-mono text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#8E8E8E]">
                            Live HTTPS Endpoint (optional)
                          </label>
                          <input
                            value={pitchEndpointUrl}
                            onChange={(e) =>
                              setPitchEndpointUrl(e.target.value)
                            }
                            placeholder="https://api.example.com/run"
                            className="mt-1 w-full rounded-lg border border-[#282828] bg-[#121212] px-2.5 py-2 font-mono text-xs text-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] text-[#8E8E8E]">
                            Pitch Summary (How it works)
                          </label>
                          <textarea
                            rows={2}
                            value={previewSummary}
                            onChange={(e) => setPreviewSummary(e.target.value)}
                            placeholder="Explains architecture, data sources, and local/cloud setup…"
                            className="mt-1 w-full rounded-lg border border-[#282828] bg-[#121212] p-2.5 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#8E8E8E]">
                            Example Sample Output for Buyer Review
                          </label>
                          <textarea
                            rows={2}
                            value={sampleOutputText}
                            onChange={(e) =>
                              setSampleOutputText(e.target.value)
                            }
                            placeholder="Paste real sample output rows so the buyer can verify quality before paying…"
                            className="mt-1 w-full rounded-lg border border-[#282828] bg-[#121212] p-2.5 font-mono text-xs text-white"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActivePitchReqId(null)}
                          className="px-3 py-1.5 text-xs text-[#8E8E8E]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingId === req.id}
                          onClick={() => handleBuilderPitch(req)}
                          className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black disabled:opacity-50"
                        >
                          {submittingId === req.id
                            ? "Submitting Pitch…"
                            : "Submit Pitch & Sample"}
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {req.submissions.length === 0 && (
                    <p className="rounded-xl border border-dashed border-[#242424] bg-[#090909] px-4 py-3 text-xs text-[#6E6E6E]">
                      Open brief waiting for developer pitches—attach a GitHub repo or live sample above to claim this reward.
                    </p>
                  )}

                  {req.submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-[#242424] bg-[#080808] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-sm font-semibold text-white">
                            {sub.agentName}
                          </span>
                          <EnsBadge
                            addressOrEns={sub.builderEns || sub.builderAddress}
                            showVerifiedDot
                          />
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                              sub.pitchStatus === "Approved"
                                ? "bg-white font-semibold text-black"
                                : sub.pitchStatus === "Declined"
                                  ? "border border-[#333333] text-[#8E8E8E]"
                                  : "border border-white/30 text-white"
                            }`}
                          >
                            {sub.pitchStatus}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleTestSubmission(
                                req,
                                sub.id,
                                sub.agentId,
                                sub.sampleOutput
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B2B2B] bg-[#131313] px-3 py-1.5 text-xs font-medium text-white transition hover:border-[#3E3E3E]"
                          >
                            <Play className="h-3 w-3" />
                            Test Sample
                          </button>

                          {req.status === "Submitted" &&
                            sub.pitchStatus === "Pending" && (
                              <>
                                <button
                                  type="button"
                                  disabled={!isRequester}
                                  onClick={() =>
                                    setDeclineTarget({
                                      reqId: req.id,
                                      subIdx: sub.submissionIndex,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#2B2B2B] bg-[#131313] px-3 py-1.5 text-xs text-[#D4D4D4] hover:text-white disabled:opacity-40"
                                >
                                  <ThumbsDown className="h-3 w-3" />
                                  Not Satisfied
                                </button>

                                <button
                                  type="button"
                                  disabled={
                                    approvingKey ===
                                      `${req.id}-${sub.submissionIndex}` ||
                                    !isRequester
                                  }
                                  title={
                                    isRequester
                                      ? "Satisfied — Release escrow to Builder"
                                      : "Only the buyer who funded this brief can release escrow"
                                  }
                                  onClick={() =>
                                    handleApproveWinner(
                                      req,
                                      sub.submissionIndex
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {approvingKey ===
                                  `${req.id}-${sub.submissionIndex}`
                                    ? "Releasing…"
                                    : isRequester
                                      ? "Satisfied — Approve & Pay"
                                      : "Buyer Only"}
                                </button>
                              </>
                            )}
                        </div>
                      </div>

                      <p className="mt-2 text-xs leading-relaxed text-[#8E8E8E]">
                        {sub.previewSummary}
                      </p>

                      {/* Attached GitHub & Local Run Info */}
                      <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-xs">
                        {sub.githubUrl && (
                          <a
                            href={sub.githubUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-[#262626] bg-[#111111] px-2.5 py-1 font-mono text-[11px] text-white hover:border-white/50"
                          >
                            <Github className="h-3 w-3" />
                            GitHub Source
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                        {sub.localRunCommand && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#262626] bg-[#111111] px-2.5 py-1 font-mono text-[11px] text-[#D4D4D4]">
                            <Terminal className="h-3 w-3" />
                            {sub.localRunCommand}
                          </span>
                        )}
                      </div>

                      {sub.buyerFeedback && (
                        <div className="mt-2.5 rounded-lg border border-[#222222] bg-[#111111] px-3 py-2 text-xs text-[#D4D4D4]">
                          <strong>Buyer Review:</strong> {sub.buyerFeedback}
                        </div>
                      )}

                      {declineTarget?.reqId === req.id &&
                        declineTarget.subIdx === sub.submissionIndex && (
                          <div className="mt-3 space-y-2 rounded-xl border border-[#282828] bg-[#111111] p-3 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-white">
                                Decline Pitch (Escrow Remains Safe — $0 Charged)
                              </span>
                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => setDeclineRating(n)}
                                    className={`px-1 font-mono ${
                                      n <= declineRating
                                        ? "text-white"
                                        : "text-[#525252]"
                                    }`}
                                  >
                                    ★
                                  </button>
                                ))}
                              </div>
                            </div>
                            <input
                              value={declineFeedback}
                              onChange={(e) =>
                                setDeclineFeedback(e.target.value)
                              }
                              placeholder="Tell the developer what needs fixing or why you're declining…"
                              className="w-full rounded-lg border border-[#282828] bg-[#070707] px-3 py-1.5 text-xs text-white"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setDeclineTarget(null)}
                                className="px-2.5 py-1 text-xs text-[#8E8E8E]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={handleDeclinePitch}
                                className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black"
                              >
                                Submit Feedback & Decline
                              </button>
                            </div>
                          </div>
                        )}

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
                      Approved & escrow settled directly to:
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

      {/* Post Brief Modal */}
      <AnimatePresence>
        {showCreateModal && (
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
              onSubmit={handleCreateRequest}
              className="w-full max-w-lg rounded-[20px] border border-[#282828] bg-[#0B0B0B] p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between border-b border-[#212121] pb-4">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Post a Developer Brief
                  </h3>
                  <p className="mt-0.5 text-xs text-[#8E8E8E]">
                    Broadcast your spec & price to developers. Funds only release if you approve a pitch—or refund 100% anytime.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Brief Title
                  </label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="B2B Social Lead Discovery & Enrichment Agent"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    What should the agent do?
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe platforms, workflow, and acceptance test…"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] p-3 text-xs text-white focus:border-white focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      Expected Inputs → Outputs
                    </label>
                    <input
                      value={inputsOutputs}
                      onChange={(e) => setInputsOutputs(e.target.value)}
                      placeholder="Keywords → Enriched CSV leads"
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#D4D4D4]">
                      Preferred Delivery
                    </label>
                    <select
                      value={deliveryPref}
                      onChange={(e) =>
                        setDeliveryPref(e.target.value as DeliveryMode)
                      }
                      className="mt-1 w-full rounded-xl border border-[#282828] bg-[#161616] px-3 py-2 text-xs text-white"
                    >
                      <option value="hybrid">Online API + GitHub Code</option>
                      <option value="github">GitHub Repo (Local)</option>
                      <option value="cloud">Online API Only</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Escrow Budget
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="flex-1 rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-white focus:outline-none"
                    />
                    <select
                      value={tokenSymbol}
                      onChange={(e) =>
                        setTokenSymbol(
                          e.target.value as "HBAR" | "ETH" | "USDC"
                        )
                      }
                      className="rounded-xl border border-[#282828] bg-[#161616] px-3.5 font-mono text-xs text-white"
                    >
                      <option value="HBAR">HBAR</option>
                      <option value="USDC">USDC</option>
                      <option value="ETH">ETH</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-[#282828] px-4 py-2 text-xs text-[#8E8E8E] hover:text-white"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={creating}
                  className="rounded-xl bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
                >
                  {creating ? "Locking Escrow…" : "Lock Budget & Broadcast Brief"}
                </motion.button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
