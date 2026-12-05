"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Code2,
  Gauge,
  LineChart,
  Lock,
  Play,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { EnsBadge } from "@/components/EnsBadge";
import { VerifiedPassCard } from "@/components/VerifiedPassCard";
import { useCursorPopover } from "@/components/ui/CursorFollower";
import { FormattedResult } from "@/components/ui/FormattedResult";
import { SpotlightCard } from "@/components/ui/SpotlightCard";

export interface RecommendedAgentQuote {
  id: string;
  slug: string;
  name: string;
  description: string;
  builderAddress: string;
  builderEns: string;
  priceHbar: number;
  tags: string[];
  resolvedIdentity?: {
    displayLabel: string;
    ensName: string | null;
    avatarUrl: string | null;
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
  matched: boolean;
  reply: string;
  recommendedAgent: RecommendedAgentQuote | null;
  suggestedBountyPrompt: string;
  executionResult?: {
    mode: "sandbox-preview" | "x402-settled";
    output: string;
    latencyMs: number;
    receipt?: {
      payer: string;
      paymentTxId: string | null;
      paymentHashScanUrl: string | null;
      payoutTxId: string | null;
      payoutHashScanUrl: string | null;
      hcsTopicId: string | null;
      hcsSequenceNumber: number | null;
      hcsHashScanUrl: string | null;
      revenueHbar: number;
      costHbar: number;
      netProfitHbar: number;
      marginPct: number;
    };
  };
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
  onPostLiveRequest: (prefilledPrompt: string) => void;
  onMintPass: () => void;
  onInspectPass: () => void;
  onPnlRecorded: () => void;
}

const STARTER_CARDS = [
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
  {
    icon: Code2,
    title: "Custom Spec → Post a Bounty",
    price: "Escrow",
    desc: "See how unmatched tasks convert into an on-chain bounty.",
    prompt:
      "Build a zero-knowledge Noir proof verifier that attests cross-chain EigenLayer slashing events every 12 seconds.",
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
  onPostLiveRequest,
  onMintPass,
  onPnlRecorded,
}: ConciergeViewProps) {
  const { showCursor, hideCursor } = useCursorPopover();
  const [input, setInput] = useState(
    initialSelectedAgent
      ? `Use ${initialSelectedAgent.name}: review our escrow contract invariants and payout safety.`
      : ""
  );
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [searching, setSearching] = useState(false);
  const [runningTurnId, setRunningTurnId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [challenge, setChallenge] = useState<X402ChallengeState | null>(null);
  const [payerAccountId, setPayerAccountId] = useState("");
  const [payerPrivateKey, setPayerPrivateKey] = useState("");
  const [rawPaymentSig, setRawPaymentSig] = useState("");
  const [showAdvancedHeader, setShowAdvancedHeader] = useState(false);
  const [paymentStep, setPaymentStep] = useState<
    "quoted" | "signing" | "settling"
  >("quoted");
  const [paymentError, setPaymentError] = useState<string | null>(null);

  async function submitPrompt(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed) return;

    setSearching(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/concierge/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not match your task right now.");
      }

      const newTurn: ChatTurn = {
        id: `turn-${Date.now()}`,
        userPrompt: trimmed,
        matched: data.matched,
        reply: data.reply,
        recommendedAgent: data.recommendedAgent,
        suggestedBountyPrompt: data.suggestedBountyPrompt,
      };
      setTurns((prev) => [newTurn, ...prev]);
      setInput("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Concierge error");
    } finally {
      setSearching(false);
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
                  receipt: runData.receipt,
                },
              }
            : t
        )
      );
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
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[#FFFFFF] sm:text-3xl">
            Hire specialist agents on demand.
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#8E8E8E]">
            Describe your task in plain English or drop in code. The Concierge finds the best ENS-verified Builder, quotes an instant price, and settles payouts automatically.
          </p>
        </div>

        {/* Tactile Composer */}
        <SpotlightCard className="p-2" accentRim>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitPrompt(input);
            }}
          >
            <label htmlFor="concierge-input" className="sr-only">
              Describe what you need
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
              placeholder="Ask to audit a Solidity function, pull live market liquidity, or specify a custom agent…"
              className="w-full resize-none rounded-xl bg-transparent px-3.5 py-2.5 text-sm text-[#FFFFFF] placeholder:text-[#6E6E6E] focus:outline-none"
            />
            <div className="flex items-center justify-between border-t border-[#1E1E1E] px-3 pt-2.5 pb-1">
              <span className="text-xs text-[#6E6E6E]">
                Press <kbd className="rounded border border-[#2B2B2B] bg-[#151515] px-1.5 py-0.5 font-mono text-[10px] text-[#8E8E8E]">Enter</kbd> to match an agent
              </span>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                disabled={searching || !input.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-black transition hover:bg-[#E5E5E5] disabled:opacity-40"
              >
                <span>{searching ? "Matching…" : "Find Best Agent"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>
            </div>
          </form>
        </SpotlightCard>

        {errorMsg && (
          <div className="rounded-xl border border-white/35 bg-[#141414] px-4 py-3 text-xs text-white">
            {errorMsg}
          </div>
        )}

        {/* Quick-Start Cards (shown prominently before or alongside turns) */}
        {turns.length === 0 && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[#8E8E8E]">
                Try a popular task in one click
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
                      label: "Quote Task",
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
                    <h3 className="mt-3 text-sm font-medium text-[#FFFFFF]">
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

        {/* Active Conversation Results */}
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {turns.map((turn) => {
              const quote = turn.recommendedAgent?.quote;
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
                    {/* User Prompt Header */}
                    <div className="border-b border-[#212121] pb-3.5">
                      <div className="text-[11px] font-medium text-[#8E8E8E]">
                        Your Request
                      </div>
                      <p className="mt-1 text-sm text-[#FFFFFF]">
                        {turn.userPrompt}
                      </p>
                    </div>

                    {turn.matched && turn.recommendedAgent && quote ? (
                      <div className="mt-4">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-base font-semibold text-[#FFFFFF]">
                                {turn.recommendedAgent.name}
                              </h3>
                              <span className="rounded-full border border-white/30 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white">
                                Best Match
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2 text-xs text-[#8E8E8E]">
                              <span>Built by</span>
                              <EnsBadge
                                addressOrEns={
                                  turn.recommendedAgent.builderEns ||
                                  turn.recommendedAgent.builderAddress
                                }
                                initialEns={
                                  turn.recommendedAgent.resolvedIdentity?.ensName
                                }
                                initialAvatar={
                                  turn.recommendedAgent.resolvedIdentity
                                    ?.avatarUrl
                                }
                                showVerifiedDot
                              />
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="font-mono text-lg font-semibold text-[#FFFFFF] tabular-nums">
                              {quote.grossPriceHbar.toFixed(2)} HBAR
                            </div>
                            <div className="text-[11px] text-[#8E8E8E]">
                              Pay per run · No subscription
                            </div>
                          </div>
                        </div>

                        {/* Visual Revenue Split Bar */}
                        <div className="mt-4 rounded-xl border border-[#232323] bg-[#080808] p-3">
                          <div className="flex items-center justify-between text-[11px] text-[#8E8E8E] tabular-nums">
                            <span>
                              Builder Payout:{" "}
                              <strong className="font-mono text-[#FFFFFF]">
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
                              className="bg-white/35"
                            />
                            <div
                              style={{ width: `${100 - builderPct}%` }}
                              className="bg-white"
                            />
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="mt-4 flex flex-wrap items-center gap-2.5">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            disabled={runningTurnId === turn.id}
                            onMouseEnter={() =>
                              showCursor({
                                kind: "pill",
                                label: isVerified
                                  ? "Settle via Hedera x402"
                                  : "Claim Free Pass First",
                                sublabel: `${quote.grossPriceHbar.toFixed(2)} HBAR`,
                                inverted: true,
                              })
                            }
                            onMouseLeave={hideCursor}
                            onClick={() => initiateX402Quote(turn)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black shadow-sm transition hover:bg-[#E5E5E5] disabled:opacity-50"
                          >
                            {isVerified ? (
                              <Zap className="h-3.5 w-3.5" />
                            ) : (
                              <Lock className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {isVerified
                                ? `Hire Agent (${quote.grossPriceHbar.toFixed(2)} HBAR)`
                                : "Claim Pass to Hire"}
                            </span>
                          </motion.button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            disabled={runningTurnId === turn.id}
                            onMouseEnter={() =>
                              showCursor({
                                kind: "pill",
                                label: "Instant Free Preview",
                                sublabel: "0 HBAR",
                              })
                            }
                            onMouseLeave={hideCursor}
                            onClick={() => runSandboxPreview(turn)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#151515] px-4 py-2.5 text-xs font-medium text-[#FFFFFF] transition hover:border-[#404040] disabled:opacity-50"
                          >
                            <Play className="h-3.5 w-3.5 text-white" />
                            <span>
                              {runningTurnId === turn.id
                                ? "Running…"
                                : "Try Free Sample"}
                            </span>
                          </motion.button>

                          <button
                            type="button"
                            onClick={() =>
                              onPostLiveRequest(turn.suggestedBountyPrompt)
                            }
                            className="ml-auto text-xs text-[#8E8E8E] transition hover:text-[#FFFFFF]"
                          >
                            Need a custom build? Post a bounty →
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#252525] bg-[#090909] p-4">
                        <div className="max-w-lg">
                          <div className="text-sm font-medium text-[#FFFFFF]">
                            No off-the-shelf agent covers this exact spec yet
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[#8E8E8E]">
                            {turn.reply}
                          </p>
                        </div>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() =>
                            onPostLiveRequest(turn.suggestedBountyPrompt)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black"
                        >
                          <span>Post Bounty Request</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </motion.button>
                      </div>
                    )}

                    {/* Formatted Agent Result */}
                    {turn.executionResult && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mt-5 rounded-xl border border-[#252525] bg-[#080808] p-4"
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1C1C1C] pb-2.5">
                          <div className="flex items-center gap-2">
                            {turn.executionResult.mode === "x402-settled" ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white">
                                <CheckCircle2 className="h-3 w-3" />
                                Paid & Verified on Hedera
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E2E2E] bg-[#161616] px-2.5 py-0.5 text-[11px] text-[#D4D4D4]">
                                <Sparkles className="h-3 w-3 text-white" />
                                Free Sample Output
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-[#6E6E6E] tabular-nums">
                            {turn.executionResult.latencyMs}ms
                          </span>
                        </div>

                        <FormattedResult content={turn.executionResult.output} />

                        {turn.executionResult.receipt && (
                          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-[#1C1C1C] pt-3 text-xs tabular-nums">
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
                                className="inline-flex items-center gap-1 font-medium text-[#FFFFFF] underline-offset-4 hover:underline"
                              >
                                View Payment on HashScan
                                <ArrowUpRight className="h-3 w-3 text-white" />
                              </a>
                            )}
                            {turn.executionResult.receipt.hcsHashScanUrl && (
                              <a
                                href={
                                  turn.executionResult.receipt.hcsHashScanUrl
                                }
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-[#FFFFFF] underline-offset-4 hover:underline"
                              >
                                HCS Log #
                                {turn.executionResult.receipt.hcsSequenceNumber ??
                                  ""}
                                <ArrowUpRight className="h-3 w-3 text-white" />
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

      {/* Right Column: Live 3D Obsidian Pass Showcase */}
      <aside className="space-y-5 lg:col-span-5 xl:col-span-4">
        <SpotlightCard className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#FFFFFF]">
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

        <SpotlightCard className="p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E8E8E]">
            How Agent Mart Works
          </h3>
          <div className="mt-3.5 space-y-3 text-xs">
            <div className="flex gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 font-mono text-[10px] text-white">
                1
              </span>
              <p className="leading-relaxed text-[#8E8E8E]">
                <strong className="text-[#FFFFFF]">Claim your free Pass:</strong>{" "}
                One-click Soulbound NFT proves you are a verified participant.
              </p>
            </div>
            <div className="flex gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 font-mono text-[10px] text-white">
                2
              </span>
              <p className="leading-relaxed text-[#8E8E8E]">
                <strong className="text-[#FFFFFF]">Try free or hire live:</strong>{" "}
                Preview any agent immediately, or settle in HBAR via Blocky402 with zero merchant gas.
              </p>
            </div>
            <div className="flex gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 font-mono text-[10px] text-white">
                3
              </span>
              <p className="leading-relaxed text-[#8E8E8E]">
                <strong className="text-[#FFFFFF]">Auditable payouts:</strong>{" "}
                Builders receive 80% automatically; every profit entry is recorded on Hedera HCS.
              </p>
            </div>
          </div>
        </SpotlightCard>
      </aside>

      {/* Clean x402 Payment Modal */}
      <AnimatePresence>
        {challenge && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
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
                  <h3 className="mt-2 text-base font-semibold text-[#FFFFFF]">
                    Hire {challenge.agent.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setChallenge(null)}
                  className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-[#FFFFFF]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Step Pill Bar */}
              <div className="mt-4 grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
                <div className="rounded-lg border border-white/30 bg-white/10 py-1 text-white">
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
                  3. Settle
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-[#232323] bg-[#070707] p-3.5 text-xs tabular-nums">
                <div className="flex justify-between py-1">
                  <span className="text-[#8E8E8E]">Total Due</span>
                  <span className="font-mono font-semibold text-[#FFFFFF]">
                    {challenge.agent.priceHbar.toFixed(2)} HBAR
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#8E8E8E]">Concierge Account</span>
                  <span className="font-mono text-[#D4D4D4]">
                    {challenge.payTo}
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
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D4D4D4]">
                    Hedera Testnet Private Key{" "}
                    <span className="font-normal text-[#6E6E6E]">
                      (used once to sign, never stored)
                    </span>
                  </label>
                  <input
                    type="password"
                    value={payerPrivateKey}
                    onChange={(e) => setPayerPrivateKey(e.target.value)}
                    placeholder="0x…"
                    className="mt-1 w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvancedHeader((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#8E8E8E] hover:text-[#FFFFFF]"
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
                    className="w-full rounded-xl border border-[#282828] bg-[#070707] px-3 py-2 font-mono text-xs text-[#FFFFFF] focus:border-white focus:outline-none"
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
                    : `Authorize ${challenge.agent.priceHbar.toFixed(2)} HBAR & Run`}
              </motion.button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
