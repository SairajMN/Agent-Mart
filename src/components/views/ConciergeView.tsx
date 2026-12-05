"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Code2,
  FileCode2,
  Gauge,
  Github,
  LineChart,
  Lock,
  Megaphone,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  X,
  Zap,
} from "lucide-react";
import { parseEther, zeroAddress } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { EnsBadge } from "@/components/EnsBadge";
import { VerifiedPassCard } from "@/components/VerifiedPassCard";
import { useCursorPopover } from "@/components/ui/CursorFollower";
import { FormattedResult } from "@/components/ui/FormattedResult";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { VoiceRecorderButton } from "@/components/ui/VoiceRecorderButton";
import { AGENT_MART_ESCROW_ABI, CONTRACT_ADDRESSES } from "@/lib/contracts";
import { saveBuyerHire } from "@/lib/buyer-history";
import type { DeliveryMode, DeveloperBriefSpec } from "@/lib/store";

export interface RecommendedAgentQuote {
  id: string;
  slug: string;
  name: string;
  description: string;
  builderAddress: string;
  builderEns: string;
  deliveryMode: DeliveryMode;
  endpointUrl: string;
  githubUrl: string | null;
  localRunCommand: string | null;
  sampleInput: string;
  priceHbar: number;
  avgLatencyMs: number;
  successRatePct: number;
  avgRating: number | null;
  reviewCount: number;
  tags: string[];
  resolvedIdentity?: {
    displayLabel: string;
    ensName: string | null;
    avatarUrl: string | null;
    githubHandle?: string | null;
  };
  quote: {
    grossPriceHbar: number;
    subcontractPayoutHbar: number;
    inferenceCostHbar: number;
    conciergeMarginHbar: number;
    conciergeMarginPct: number;
  };
}

interface ChatTurn {
  id: string;
  userPrompt: string;
  voiceAudioUrl?: string;
  matched: boolean;
  reply: string;
  recommendedAgent: RecommendedAgentQuote | null;
  draftBrief: DeveloperBriefSpec | null;
  executionResult?: {
    mode: "sandbox-preview" | "x402-settled";
    output: string;
    latencyMs: number;
    delivery?: {
      deliveryMode: DeliveryMode;
      githubUrl: string | null;
      localRunCommand: string | null;
      endpointUrl: string;
    };
    receipt?: {
      payer: string;
      paymentTxId: string | null;
      paymentHashScanUrl: string | null;
      hcsTopicId: string | null;
      hcsSequenceNumber: number | null;
      hcsHashScanUrl: string | null;
      revenueHbar: number;
      costHbar: number;
      netProfitHbar: number;
      marginPct: number;
    };
  };
  feedbackSubmitted?: boolean;
}

interface X402ChallengeState {
  turnId: string;
  agent: RecommendedAgentQuote;
  prompt: string;
  paymentRequiredHeader: string;
  payTo: string;
  amountTinybars: string;
  network: string;
  feePayer?: string;
}

interface ConciergeViewProps {
  isVerified: boolean;
  tokenId?: number | null;
  walletAddress?: string;
  holderEns?: string | null;
  holderAvatar?: string | null;
  mintingPass: boolean;
  initialSelectedAgent?: { id: string; name: string } | null;
  onBriefPublished: () => void;
  onMintPass: () => void;
  onInspectPass: () => void;
  onPnlRecorded: () => void;
}

const STARTER_CARDS = [
  {
    icon: Megaphone,
    title: "Marketing Lead-Gen Agent",
    price: "Custom Brief",
    desc: "Ask for an agent that doesn't exist yet to trigger the Spec Architect.",
    prompt:
      "I need a marketing agent that searches recent social posts and gathers qualified B2B leads for me.",
  },
  {
    icon: ShieldAlert,
    title: "Audit a Solidity Contract",
    price: "1.20 HBAR",
    desc: "Check reentrancy, CEI ordering, and ERC-4626 vault risks.",
    prompt:
      "Audit this Solidity withdraw pattern: `(bool ok,) = msg.sender.call{value: shares}(\"\"); balances[msg.sender] = 0;` and check ERC-4626 share inflation.",
  },
  {
    icon: LineChart,
    title: "Live Network & Liquidity Brief",
    price: "0.85 HBAR",
    desc: "Real-time Ethereum gas + Hedera supply execution strategy.",
    prompt:
      "Generate a live Ethereum gas & Hedera network supply market brief for routing high-frequency x402 agent settlements.",
  },
  {
    icon: Gauge,
    title: "Cut EVM Storage & Calldata Gas",
    price: "1.00 HBAR",
    desc: "Slot packing and custom-error refactors with opcode savings.",
    prompt:
      "Optimize gas on `function register(string memory name, string[] memory tags) external { require(bytes(name).length > 0, \"Empty name\"); }`",
  },
];

export function ConciergeView({
  isVerified,
  tokenId,
  walletAddress,
  holderEns,
  holderAvatar,
  mintingPass,
  initialSelectedAgent,
  onBriefPublished,
  onMintPass,
  onPnlRecorded,
}: ConciergeViewProps) {
  const { chain } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const { showCursor, hideCursor } = useCursorPopover();

  const [input, setInput] = useState(
    initialSelectedAgent
      ? `Use ${initialSelectedAgent.name}: review our escrow contract invariants and payout safety.`
      : ""
  );
  const [pendingVoiceUrl, setPendingVoiceUrl] = useState<string | undefined>();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [history, setHistory] = useState<
    Array<{ role: "user" | "assistant"; content: string }>
  >([]);
  const [activeBrief, setActiveBrief] = useState<DeveloperBriefSpec | null>(
    null
  );
  const [bountyBudget, setBountyBudget] = useState("75");
  const [bountyToken, setBountyToken] = useState<"HBAR" | "USDC" | "ETH">(
    "HBAR"
  );
  const [publishingBrief, setPublishingBrief] = useState(false);

  const [searching, setSearching] = useState(false);
  const [runningTurnId, setRunningTurnId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inline buyer review / dissatisfaction state per turn
  const [reviewOpenTurnId, setReviewOpenTurnId] = useState<string | null>(null);
  const [reviewSatisfied, setReviewSatisfied] = useState(true);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  // x402 Checkout Modal
  const [challenge, setChallenge] = useState<X402ChallengeState | null>(null);
  const [payerAccountId, setPayerAccountId] = useState("");
  const [payerPrivateKey, setPayerPrivateKey] = useState("");
  const [rawPaymentSig, setRawPaymentSig] = useState("");
  const [showAdvancedHeader, setShowAdvancedHeader] = useState(false);
  const [paymentStep, setPaymentStep] = useState<
    "quoted" | "signing" | "settling"
  >("quoted");
  const [paymentError, setPaymentError] = useState<string | null>(null);

  async function submitPrompt(promptText: string, voiceUrl?: string) {
    const trimmed = promptText.trim();
    if (!trimmed) return;

    setSearching(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/concierge/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          history,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not process your request.");
      }

      const newTurn: ChatTurn = {
        id: `turn-${Date.now()}`,
        userPrompt: trimmed,
        voiceAudioUrl: voiceUrl || pendingVoiceUrl,
        matched: data.matched,
        reply: data.reply,
        recommendedAgent: data.recommendedAgent,
        draftBrief: data.draftBrief ?? null,
      };

      setTurns((prev) => [newTurn, ...prev]);
      setHistory((prev) => [
        ...prev,
        { role: "user", content: trimmed },
        { role: "assistant", content: data.reply },
      ]);
      if (data.draftBrief) {
        setActiveBrief(data.draftBrief);
      }
      setInput("");
      setPendingVoiceUrl(undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Concierge error");
    } finally {
      setSearching(false);
    }
  }

  function resetConversation() {
    setTurns([]);
    setHistory([]);
    setActiveBrief(null);
    setErrorMsg(null);
  }

  async function publishDeveloperBrief() {
    if (!activeBrief) return;
    setErrorMsg(null);

    if (!walletAddress) {
      setErrorMsg("Connect your wallet in the top right before publishing a Developer Brief.");
      return;
    }
    if (!isVerified) {
      onMintPass();
      return;
    }

    setPublishingBrief(true);
    try {
      let escrowTxHash: string | null = null;
      if (
        CONTRACT_ADDRESSES.escrow &&
        walletClient &&
        publicClient &&
        chain?.id === Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296) &&
        (bountyToken === "HBAR" || bountyToken === "ETH")
      ) {
        const weiValue = parseEther(bountyBudget);
        const hash = await walletClient.writeContract({
          address: CONTRACT_ADDRESSES.escrow,
          abi: AGENT_MART_ESCROW_ABI,
          functionName: "createRequest",
          args: [zeroAddress, weiValue, activeBrief.summary],
          value: weiValue,
          account: walletAddress as `0x${string}`,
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
          requesterAddress: walletAddress,
          tokenSymbol: bountyToken,
          tokenAddress: zeroAddress,
          amountFormatted: bountyBudget,
          prompt: activeBrief.summary,
          briefSpec: activeBrief,
          escrowTxHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish Developer Brief");
      }

      setActiveBrief(null);
      onBriefPublished();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to lock bounty escrow"
      );
    } finally {
      setPublishingBrief(false);
    }
  }

  async function runSandboxPreview(turn: ChatTurn) {
    if (!turn.recommendedAgent) return;
    setRunningTurnId(turn.id);
    setErrorMsg(null);

    try {
      const res = await fetch(`/api/agents/${turn.recommendedAgent.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: turn.userPrompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Preview run failed");
      }

      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id
            ? {
                ...t,
                executionResult: {
                  mode: "sandbox-preview",
                  output: data.output,
                  latencyMs: data.latencyMs,
                },
              }
            : t
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setRunningTurnId(null);
    }
  }

  async function submitBuyerReview(turn: ChatTurn) {
    if (!turn.recommendedAgent || !walletAddress) {
      setErrorMsg("Connect your wallet to post a verified review.");
      return;
    }
    setSavingReview(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: turn.recommendedAgent.id,
          reviewerAddress: walletAddress,
          rating: reviewRating,
          comment:
            reviewComment.trim() ||
            (reviewSatisfied
              ? "Fast, accurate output."
              : "Sample output did not match my requirements."),
          satisfied: reviewSatisfied,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Could not submit review");
      }
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id ? { ...t, feedbackSubmitted: true } : t
        )
      );
      setReviewOpenTurnId(null);
      setReviewComment("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Review failed");
    } finally {
      setSavingReview(false);
    }
  }

  async function initiateX402Quote(turn: ChatTurn) {
    if (!turn.recommendedAgent) return;
    if (!isVerified) {
      onMintPass();
      return;
    }

    setRunningTurnId(turn.id);
    setPaymentError(null);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/concierge/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: turn.recommendedAgent.id,
          prompt: turn.userPrompt,
          requesterAddress: walletAddress,
        }),
      });

      const paymentHeader = res.headers.get("PAYMENT-REQUIRED") || "";
      const body = await res.json();

      if (res.status !== 402) {
        throw new Error(body.error || `Unexpected response (${res.status})`);
      }

      const accept = body.accepts?.[0] ?? {};
      setPaymentStep("quoted");
      setChallenge({
        turnId: turn.id,
        agent: turn.recommendedAgent,
        prompt: turn.userPrompt,
        paymentRequiredHeader: paymentHeader,
        payTo: accept.payTo || "0.0.11730342",
        amountTinybars: accept.amount || "0",
        network: accept.network || "hedera:testnet",
        feePayer: accept.extra?.feePayer,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to prepare payment quote"
      );
    } finally {
      setRunningTurnId(null);
    }
  }

  async function settleX402AndExecute() {
    if (!challenge) return;
    setPaymentError(null);

    try {
      let signatureHeader = rawPaymentSig.trim();

      if (!signatureHeader) {
        if (!payerAccountId.trim() || !payerPrivateKey.trim()) {
          throw new Error(
            "Enter your Hedera Testnet Account ID (0.0.xxxx) and key to sign this payment."
          );
        }

        setPaymentStep("signing");
        const signRes = await fetch("/api/concierge/sign-x402", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentRequiredHeader: challenge.paymentRequiredHeader,
            payerAccountId: payerAccountId.trim(),
            payerPrivateKey: payerPrivateKey.trim(),
          }),
        });
        const signData = await signRes.json();
        if (!signRes.ok) {
          throw new Error(signData.error || "Could not sign payment");
        }
        signatureHeader = signData.paymentSignatureHeader;
      }

      setPaymentStep("settling");
      const runRes = await fetch("/api/concierge/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "PAYMENT-SIGNATURE": signatureHeader,
        },
        body: JSON.stringify({
          agentId: challenge.agent.id,
          prompt: challenge.prompt,
          requesterAddress: walletAddress,
        }),
      });

      const runData = await runRes.json();
      if (!runRes.ok) {
        throw new Error(runData.error || "Payment settlement failed");
      }

      setTurns((prev) =>
        prev.map((t) =>
          t.id === challenge.turnId
            ? {
                ...t,
                executionResult: {
                  mode: "x402-settled",
                  output: runData.output,
                  latencyMs: runData.latencyMs,
                  delivery: runData.delivery,
                  receipt: runData.receipt,
                },
              }
            : t
        )
      );
      saveBuyerHire({
        id: runData.receipt?.ledgerId || `hire-${Date.now()}`,
        timestamp: new Date().toISOString(),
        walletAddress: walletAddress || "",
        payerAccountId: runData.receipt?.payer || payerAccountId.trim(),
        agentId: challenge.agent.id,
        agentName: challenge.agent.name,
        builderEns: challenge.agent.builderEns || challenge.agent.builderAddress,
        prompt: challenge.prompt,
        output: runData.output,
        amountHbar: challenge.agent.priceHbar,
        latencyMs: runData.latencyMs,
        deliveryMode: runData.delivery?.deliveryMode ?? challenge.agent.deliveryMode,
        githubUrl: runData.delivery?.githubUrl ?? challenge.agent.githubUrl,
        localRunCommand: runData.delivery?.localRunCommand ?? challenge.agent.localRunCommand,
        paymentTxId: runData.receipt?.paymentTxId ?? null,
        paymentHashScanUrl: runData.receipt?.paymentHashScanUrl ?? null,
        hcsTopicId: runData.receipt?.hcsTopicId ?? null,
        hcsSequenceNumber: runData.receipt?.hcsSequenceNumber ?? null,
        hcsHashScanUrl: runData.receipt?.hcsHashScanUrl ?? null,
      });
      setPayerPrivateKey("");
      setRawPaymentSig("");
      setChallenge(null);
      onPnlRecorded();
    } catch (err) {
      setPaymentStep("quoted");
      setPaymentError(
        err instanceof Error ? err.message : "Payment settlement failed"
      );
    }
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Main Conversational Column */}
      <div className="space-y-6 lg:col-span-7 xl:col-span-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-white sm:text-3xl">
              Find an agent—or speak a brief to get one built.
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#8E8E8E]">
              Search existing agents and test a free sample before paying. If your agent doesn&apos;t exist yet, brief the Concierge by voice or text, set your budget, and send it straight to developers.
            </p>
          </div>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={resetConversation}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#111111] px-3 py-1.5 text-xs text-[#8E8E8E] transition hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              New Session
            </button>
          )}
        </div>

        {/* Voice + Text Composer */}
        <SpotlightCard className="p-2" accentRim>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitPrompt(input);
            }}
          >
            <label htmlFor="concierge-input" className="sr-only">
              Describe the agent you need
            </label>
            <textarea
              id="concierge-input"
              rows={3}
              value={input}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitPrompt(input);
                }
              }}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                activeBrief
                  ? "Reply by voice or text with platform details, lead fields, or online vs local GitHub preference…"
                  : "e.g. 'I need a marketing agent that searches social posts and gathers B2B leads for me'…"
              }
              className="w-full resize-none rounded-xl bg-transparent px-3.5 py-2.5 text-sm text-white placeholder:text-[#6E6E6E] focus:outline-none"
            />
            {pendingVoiceUrl && (
              <div className="mx-3 mb-2 flex items-center justify-between rounded-lg border border-[#262626] bg-[#111111] px-3 py-1.5 text-xs text-[#D4D4D4]">
                <span>Voice note attached & transcribed</span>
                <audio src={pendingVoiceUrl} controls className="h-6 w-40" />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E1E1E] px-3 pt-2.5 pb-1">
              <div className="flex items-center gap-2">
                <VoiceRecorderButton
                  onTranscript={(text, audioUrl) => {
                    setInput((prev) => (prev ? `${prev} ${text}` : text));
                    setPendingVoiceUrl(audioUrl);
                  }}
                  onError={(msg) => setErrorMsg(msg)}
                />
                <span className="hidden text-xs text-[#6E6E6E] sm:inline">
                  Speak or type · Press{" "}
                  <kbd className="rounded border border-[#2B2B2B] bg-[#151515] px-1.5 py-0.5 font-mono text-[10px] text-[#8E8E8E]">
                    Enter
                  </kbd>
                </span>
              </div>

              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                disabled={searching || !input.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-[#E5E5E5] disabled:opacity-40"
              >
                <span>
                  {searching
                    ? "Thinking…"
                    : activeBrief
                      ? "Update Brief"
                      : "Search / Brief Agent"}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>
            </div>
          </form>
        </SpotlightCard>

        {errorMsg && (
          <div className="rounded-xl border border-white/30 bg-[#141414] px-4 py-3 text-xs text-white">
            {errorMsg}
          </div>
        )}

        {/* Starter Scenarios */}
        {turns.length === 0 && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[#8E8E8E]">
                Try an example scenario
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {STARTER_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <SpotlightCard
                    key={card.title}
                    liftOnHover
                    onClick={() => submitPrompt(card.prompt)}
                    cursorHint={{
                      kind: "pill",
                      label: "Try Scenario",
                      sublabel: card.price,
                      inverted: true,
                    }}
                    className="p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2B2B2B] bg-[#161616] text-white">
                        <Icon className="h-4 w-4" />
                      </div>
                      <span className="rounded-full border border-[#282828] bg-[#131313] px-2.5 py-0.5 font-mono text-[11px] text-[#D4D4D4] tabular-nums">
                        {card.price}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-medium text-white">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#8E8E8E]">
                      {card.desc}
                    </p>
                  </SpotlightCard>
                );
              })}
            </div>
          </div>
        )}

        {/* Conversation Turns */}
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {turns.map((turn) => {
              const agent = turn.recommendedAgent;
              const quote = agent?.quote;
              const builderPct = quote
                ? Math.round(
                    (quote.subcontractPayoutHbar / quote.grossPriceHbar) * 100
                  )
                : 80;

              return (
                <motion.div
                  key={turn.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                >
                  <SpotlightCard className="p-5" accentRim={turn.matched}>
                    <div className="border-b border-[#212121] pb-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#8E8E8E]">
                          You
                        </span>
                        {turn.voiceAudioUrl && (
                          <audio
                            src={turn.voiceAudioUrl}
                            controls
                            className="h-6 w-36"
                          />
                        )}
                      </div>
                      <p className="mt-1 text-sm text-white">
                        {turn.userPrompt}
                      </p>
                    </div>

                    {turn.matched && agent && quote ? (
                      <div className="mt-4">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-semibold text-white">
                                {agent.name}
                              </h3>
                              <span className="rounded-full border border-white/30 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white">
                                {agent.deliveryMode === "hybrid"
                                  ? "Cloud + GitHub Code"
                                  : agent.deliveryMode === "github"
                                    ? "GitHub Local Package"
                                    : "Cloud API"}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs text-[#8E8E8E]">
                              <EnsBadge
                                addressOrEns={
                                  agent.builderEns || agent.builderAddress
                                }
                                initialEns={agent.resolvedIdentity?.ensName}
                                initialAvatar={
                                  agent.resolvedIdentity?.avatarUrl
                                }
                                showVerifiedDot
                              />
                              <span className="font-mono text-[11px] text-white tabular-nums">
                                ★ {agent.avgRating ?? "New"} ({agent.reviewCount})
                              </span>
                              <span className="font-mono text-[11px] tabular-nums">
                                {agent.successRatePct}% success ·{" "}
                                {agent.avgLatencyMs}ms
                              </span>
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="font-mono text-lg font-semibold text-white tabular-nums">
                              {quote.grossPriceHbar.toFixed(2)} HBAR
                            </div>
                            <div className="text-[11px] text-[#8E8E8E]">
                              Try free sample first · Pay if satisfied
                            </div>
                          </div>
                        </div>

                        {/* Revenue Split */}
                        <div className="mt-4 rounded-xl border border-[#232323] bg-[#080808] p-3">
                          <div className="flex items-center justify-between text-[11px] text-[#8E8E8E] tabular-nums">
                            <span>
                              Creator Earns:{" "}
                              <strong className="font-mono text-white">
                                {quote.subcontractPayoutHbar.toFixed(2)} HBAR
                              </strong>{" "}
                              ({builderPct}%)
                            </span>
                            <span>
                              Concierge Margin:{" "}
                              <strong className="font-mono text-white">
                                +{quote.conciergeMarginHbar.toFixed(2)} HBAR
                              </strong>{" "}
                              ({quote.conciergeMarginPct}%)
                            </span>
                          </div>
                          <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-[#1A1A1A]">
                            <div
                              style={{ width: `${builderPct}%` }}
                              className="bg-white/40"
                            />
                            <div
                              style={{ width: `${100 - builderPct}%` }}
                              className="bg-white"
                            />
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="mt-4 flex flex-wrap items-center gap-2.5">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            disabled={runningTurnId === turn.id}
                            onMouseEnter={() =>
                              showCursor({
                                kind: "pill",
                                label: "Test Before Paying",
                                sublabel: "0 HBAR",
                              })
                            }
                            onMouseLeave={hideCursor}
                            onClick={() => runSandboxPreview(turn)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#151515] px-4 py-2.5 text-xs font-medium text-white transition hover:border-white/50 disabled:opacity-50"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>
                              {runningTurnId === turn.id
                                ? "Testing Sample…"
                                : "1. Test Free Sample"}
                            </span>
                          </motion.button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            disabled={runningTurnId === turn.id}
                            onMouseEnter={() =>
                              showCursor({
                                kind: "pill",
                                label: isVerified
                                  ? "Approve & Unlock Agent"
                                  : "Claim Free Pass First",
                                sublabel: `${quote.grossPriceHbar.toFixed(2)} HBAR`,
                                inverted: true,
                              })
                            }
                            onMouseLeave={hideCursor}
                            onClick={() => initiateX402Quote(turn)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5] disabled:opacity-50"
                          >
                            {isVerified ? (
                              <Zap className="h-3.5 w-3.5" />
                            ) : (
                              <Lock className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {isVerified
                                ? `2. Satisfied — Pay & Unlock (${quote.grossPriceHbar.toFixed(2)} HBAR)`
                                : "Claim Pass to Hire"}
                            </span>
                          </motion.button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-4 rounded-xl border border-[#252525] bg-[#090909] p-4">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white">
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Concierge Spec Architect</span>
                        </div>
                        <div className="mt-2">
                          <FormattedResult content={turn.reply} />
                        </div>
                      </div>
                    )}

                    {/* Sample or Paid Output + Satisfaction / Unlocked Delivery Vault */}
                    {turn.executionResult && agent && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mt-5 space-y-4 rounded-xl border border-[#252525] bg-[#080808] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1C1C1C] pb-2.5">
                          <div className="flex items-center gap-2">
                            {turn.executionResult.mode === "x402-settled" ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-black">
                                <CheckCircle2 className="h-3 w-3" />
                                Settled & Agent Unlocked
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E2E2E] bg-[#161616] px-2.5 py-0.5 text-[11px] text-[#D4D4D4]">
                                <Sparkles className="h-3 w-3 text-white" />
                                Sample Preview (Unbilled)
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-[#6E6E6E] tabular-nums">
                            {turn.executionResult.latencyMs}ms
                          </span>
                        </div>

                        <FormattedResult content={turn.executionResult.output} />

                        {/* Unlocked Agent Delivery Bundle (shown once paid) */}
                        {turn.executionResult.mode === "x402-settled" && (
                          <div className="rounded-xl border border-white/25 bg-[#111111] p-4">
                            <div className="flex items-center gap-2 text-xs font-semibold text-white">
                              <FileCode2 className="h-4 w-4" />
                              <span>Delivered Agent Package & Integration</span>
                            </div>
                            <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                              {agent.githubUrl && (
                                <a
                                  href={agent.githubUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center justify-between rounded-lg border border-[#2B2B2B] bg-[#080808] px-3 py-2 font-mono text-white hover:border-white/50"
                                >
                                  <span className="inline-flex items-center gap-1.5">
                                    <Github className="h-3.5 w-3.5" />
                                    GitHub Source Code
                                  </span>
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </a>
                              )}
                              {agent.localRunCommand && (
                                <div className="rounded-lg border border-[#2B2B2B] bg-[#080808] px-3 py-2 font-mono text-[11px] text-[#D4D4D4]">
                                  Run locally: <code>{agent.localRunCommand}</code>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Buyer Satisfaction & Review Loop */}
                        {!turn.feedbackSubmitted ? (
                          <div className="border-t border-[#1C1C1C] pt-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-[#8E8E8E]">
                                {turn.executionResult.mode === "sandbox-preview"
                                  ? "Did this sample meet your expectations?"
                                  : "Leave a verified review for this creator:"}
                              </span>
                              <div className="flex items-center gap-2">
                                {turn.executionResult.mode ===
                                  "sandbox-preview" && (
                                  <button
                                    type="button"
                                    onClick={() => initiateX402Quote(turn)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
                                  >
                                    <ThumbsUp className="h-3 w-3" />
                                    Yes — Pay & Unlock Full Agent
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewOpenTurnId(turn.id);
                                    setReviewSatisfied(
                                      turn.executionResult?.mode ===
                                        "x402-settled"
                                    );
                                    setReviewRating(
                                      turn.executionResult?.mode ===
                                        "x402-settled"
                                        ? 5
                                        : 2
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#2B2B2B] bg-[#141414] px-3 py-1.5 text-xs text-[#D4D4D4] hover:text-white"
                                >
                                  {turn.executionResult.mode ===
                                  "sandbox-preview" ? (
                                    <>
                                      <ThumbsDown className="h-3 w-3" />
                                      Not Satisfied / Leave Review
                                    </>
                                  ) : (
                                    <>
                                      <Star className="h-3 w-3" />
                                      Rate & Review
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            {reviewOpenTurnId === turn.id && (
                              <div className="mt-3 space-y-2.5 rounded-xl border border-[#262626] bg-[#111111] p-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs text-[#D4D4D4]">
                                    Rating:
                                  </span>
                                  <div className="flex items-center gap-1">
                                    {[1, 2, 3, 4, 5].map((n) => (
                                      <button
                                        key={n}
                                        type="button"
                                        onClick={() => setReviewRating(n)}
                                        className={`px-1 font-mono text-sm ${
                                          n <= reviewRating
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
                                  value={reviewComment}
                                  onChange={(e) =>
                                    setReviewComment(e.target.value)
                                  }
                                  placeholder="Share what worked or what was missing (no charge applied if unsatisfied)…"
                                  className="w-full rounded-lg border border-[#282828] bg-[#080808] px-3 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setReviewOpenTurnId(null)}
                                    className="px-2.5 py-1 text-xs text-[#8E8E8E]"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingReview}
                                    onClick={() => submitBuyerReview(turn)}
                                    className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black"
                                  >
                                    {savingReview ? "Saving…" : "Post Review"}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="border-t border-[#1C1C1C] pt-2.5 text-xs text-[#8E8E8E]">
                            ✓ Review recorded on this agent&apos;s performance profile.
                          </div>
                        )}

                        {turn.executionResult.receipt && (
                          <div className="flex flex-wrap items-center gap-4 border-t border-[#1C1C1C] pt-3 text-xs tabular-nums">
                            <span className="font-mono text-white">
                              Concierge Net Profit: +
                              {turn.executionResult.receipt.netProfitHbar.toFixed(
                                2
                              )}{" "}
                              HBAR
                            </span>
                            {turn.executionResult.receipt
                              .paymentHashScanUrl && (
                              <a
                                href={
                                  turn.executionResult.receipt
                                    .paymentHashScanUrl
                                }
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-white underline-offset-4 hover:underline"
                              >
                                HashScan Receipt
                                <ArrowUpRight className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </SpotlightCard>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>

      {/* Right Column: Live Developer Brief Card (when commissioning) + 3D Pass */}
      <aside className="space-y-5 lg:col-span-5 xl:col-span-4">
        <AnimatePresence>
          {activeBrief && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
            >
              <SpotlightCard accentRim className="p-5">
                <div className="flex items-center justify-between border-b border-[#222222] pb-3">
                  <div className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-white" />
                    <h2 className="text-sm font-semibold text-white">
                      Live Developer Brief
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveBrief(null)}
                    className="text-xs text-[#8E8E8E] hover:text-white"
                  >
                    Clear
                  </button>
                </div>

                <div className="mt-3.5 space-y-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-[#8E8E8E]">
                      Agent Title
                    </label>
                    <input
                      value={activeBrief.title}
                      onChange={(e) =>
                        setActiveBrief({
                          ...activeBrief,
                          title: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#282828] bg-[#070707] px-2.5 py-1.5 text-xs font-medium text-white focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#8E8E8E]">
                      Brief & Workflow Specification
                    </label>
                    <textarea
                      rows={3}
                      value={activeBrief.summary}
                      onChange={(e) =>
                        setActiveBrief({
                          ...activeBrief,
                          summary: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#282828] bg-[#070707] p-2.5 text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#8E8E8E]">
                      Inputs & Expected Outputs
                    </label>
                    <input
                      value={activeBrief.inputsOutputs}
                      onChange={(e) =>
                        setActiveBrief({
                          ...activeBrief,
                          inputsOutputs: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#282828] bg-[#070707] px-2.5 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#8E8E8E]">
                      How Should Developers Deliver It?
                    </label>
                    <div className="mt-1 grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "cloud", label: "Online API" },
                          { id: "github", label: "GitHub Local" },
                          { id: "hybrid", label: "Both" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setActiveBrief({
                              ...activeBrief,
                              deliveryPreference: opt.id,
                            })
                          }
                          className={`rounded-lg border py-1.5 text-[11px] font-medium transition ${
                            activeBrief.deliveryPreference === opt.id
                              ? "border-white bg-white text-black"
                              : "border-[#282828] bg-[#111111] text-[#8E8E8E] hover:text-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-[#222222] pt-3">
                    <label className="block text-[11px] font-medium text-white">
                      Your Budget for Developers (Escrow Protected)
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={bountyBudget}
                        onChange={(e) => setBountyBudget(e.target.value)}
                        className="flex-1 rounded-lg border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-white focus:outline-none"
                      />
                      <select
                        value={bountyToken}
                        onChange={(e) =>
                          setBountyToken(
                            e.target.value as "HBAR" | "USDC" | "ETH"
                          )
                        }
                        className="rounded-lg border border-[#282828] bg-[#161616] px-3 font-mono text-xs text-white"
                      >
                        <option value="HBAR">HBAR</option>
                        <option value="USDC">USDC</option>
                        <option value="ETH">ETH</option>
                      </select>
                    </div>
                    <p className="mt-1.5 text-[11px] text-[#8E8E8E]">
                      Developers only get paid after you test their sample/GitHub code and approve it.
                    </p>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    disabled={publishingBrief}
                    onClick={publishDeveloperBrief}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5] disabled:opacity-50"
                  >
                    <span>
                      {publishingBrief
                        ? "Broadcasting Brief…"
                        : `Send Brief to Developers (${bountyBudget} ${bountyToken})`}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </motion.button>
                </div>
              </SpotlightCard>
            </motion.div>
          )}
        </AnimatePresence>

        <SpotlightCard className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Your Membership Pass
              </h2>
              <p className="text-xs text-[#8E8E8E]">
                Hover to tilt · Click card to flip
              </p>
            </div>
            <span className="rounded-full border border-[#282828] bg-[#141414] px-2.5 py-0.5 font-mono text-[10px] text-[#8E8E8E]">
              ERC-721 SBT
            </span>
          </div>

          <VerifiedPassCard
            isVerified={isVerified}
            tokenId={tokenId}
            walletAddress={walletAddress}
            ensName={holderEns}
            avatarUrl={holderAvatar}
            minting={mintingPass}
            onMint={onMintPass}
          />
        </SpotlightCard>
      </aside>

      {/* x402 Checkout Modal */}
      <AnimatePresence>
        {challenge && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="w-full max-w-md rounded-[20px] border border-[#282828] bg-[#0B0B0B] p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between border-b border-[#212121] pb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    x402 INSTANT CHECKOUT
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-white">
                    Unlock {challenge.agent.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setChallenge(null)}
                  className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
                <div className="rounded-lg border border-white/35 bg-white/10 py-1 text-white">
                  1. Quoted
                </div>
                <div
                  className={`rounded-lg border py-1 ${
                    paymentStep === "signing" || paymentStep === "settling"
                      ? "border-white/35 bg-white/10 text-white"
                      : "border-[#252525] bg-[#141414] text-[#6E6E6E]"
                  }`}
                >
                  2. Sign
                </div>
                <div
                  className={`rounded-lg border py-1 ${
                    paymentStep === "settling"
                      ? "border-white/35 bg-white/10 text-white"
                      : "border-[#252525] bg-[#141414] text-[#6E6E6E]"
                  }`}
                >
                  3. Unlock
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-[#232323] bg-[#070707] p-3.5 text-xs tabular-nums">
                <div className="flex justify-between py-1">
                  <span className="text-[#8E8E8E]">Total Due</span>
                  <span className="font-mono font-semibold text-white">
                    {challenge.agent.priceHbar.toFixed(2)} HBAR
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#8E8E8E]">Includes</span>
                  <span className="text-white">
                    {challenge.agent.deliveryMode === "hybrid"
                      ? "Live Execution + GitHub Source"
                      : challenge.agent.deliveryMode === "github"
                        ? "GitHub Source Package"
                        : "Live Cloud Execution"}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#8E8E8E]">Network Gas</span>
                  <span className="text-white">Sponsored by Blocky402</span>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Your Hedera Testnet Account ID
                  </label>
                  <input
                    type="text"
                    value={payerAccountId}
                    onChange={(e) => setPayerAccountId(e.target.value)}
                    placeholder="e.g. 0.0.512345"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Hedera Testnet Private Key{" "}
                    <span className="font-normal text-[#6E6E6E]">
                      (ephemeral sign only)
                    </span>
                  </label>
                  <input
                    type="password"
                    value={payerPrivateKey}
                    onChange={(e) => setPayerPrivateKey(e.target.value)}
                    placeholder="0x…"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvancedHeader((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#8E8E8E] hover:text-white"
                >
                  <ChevronDown
                    className={`h-3 w-3 transition ${
                      showAdvancedHeader ? "rotate-180" : ""
                    }`}
                  />
                  Advanced: Paste external x402 signature header
                </button>

                {showAdvancedHeader && (
                  <input
                    type="text"
                    value={rawPaymentSig}
                    onChange={(e) => setRawPaymentSig(e.target.value)}
                    placeholder="Base64 PAYMENT-SIGNATURE…"
                    className="w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                  />
                )}
              </div>

              {paymentError && (
                <p className="mt-3 rounded-xl border border-white/35 bg-[#141414] p-2.5 text-xs text-white">
                  {paymentError}
                </p>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={paymentStep !== "quoted"}
                onClick={settleX402AndExecute}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <Zap className="h-4 w-4" />
                {paymentStep === "signing"
                  ? "Signing Hedera Transfer…"
                  : paymentStep === "settling"
                    ? "Settling with Blocky402…"
                    : `Authorize ${challenge.agent.priceHbar.toFixed(2)} HBAR & Unlock`}
              </motion.button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
