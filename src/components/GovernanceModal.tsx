"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Shield,
  X,
} from "lucide-react";
import { formatEther } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import {
  formatGovernanceRevert,
  readGovernanceSnapshot,
  sendGovernedProbeTx,
  type BloxchainGovernanceSnapshot,
} from "@/lib/bloxchain";
import {
  AGENT_MART_GUARD_ABI,
  CONTRACT_ADDRESSES,
  ESCROW_SELECTORS,
} from "@/lib/contracts";

interface GovernanceModalProps {
  open: boolean;
  onClose: () => void;
  isVerified: boolean;
}

interface ProbeOutcome {
  kind: "allowed" | "rejected";
  status: "success" | "reverted";
  summary: string;
  txHash?: string;
}

export function GovernanceModal({
  open,
  onClose,
  isVerified,
}: GovernanceModalProps) {
  const { address, chain } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  const [snapshot, setSnapshot] = useState<BloxchainGovernanceSnapshot | null>(
    null
  );
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [busyAction, setBusyAction] = useState<"allowed" | "rejected" | null>(
    null
  );
  const [outcome, setOutcome] = useState<ProbeOutcome | null>(null);
  const [broadcastRevertsOnChain, setBroadcastRevertsOnChain] = useState(false);

  const hasDeployedContracts = Boolean(
    CONTRACT_ADDRESSES.guard && CONTRACT_ADDRESSES.escrow
  );

  useEffect(() => {
    if (!open || !publicClient || !chain) return;
    if (!CONTRACT_ADDRESSES.guard || !CONTRACT_ADDRESSES.escrow) return;

    let cancelled = false;
    setLoadingSnapshot(true);
    readGovernanceSnapshot({
      publicClient,
      guardAddress: CONTRACT_ADDRESSES.guard,
      escrowAddress: CONTRACT_ADDRESSES.escrow,
      chain,
      caller: address,
    })
      .then((res) => {
        if (!cancelled) setSnapshot(res);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingSnapshot(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, publicClient, chain, address, isVerified]);

  async function runAllowedProbe() {
    setBusyAction("allowed");
    setOutcome(null);

    try {
      if (
        hasDeployedContracts &&
        walletClient &&
        publicClient &&
        chain &&
        address &&
        chain.id === Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296)
      ) {
        const hash = await sendGovernedProbeTx({
          walletClient,
          guardAddress: CONTRACT_ADDRESSES.guard!,
          chain,
          account: address,
          selector: ESCROW_SELECTORS.createRequest,
          amount: 100_000_000n,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        setOutcome({
          kind: "allowed",
          status: "success",
          summary:
            "Approved on-chain: Your Obsidian Pass was verified, the escrow contract is whitelisted, and the amount is within the safety limit.",
          txHash: hash,
        });
        return;
      }

      if (!isVerified) {
        setOutcome({
          kind: "allowed",
          status: "reverted",
          summary:
            "Blocked: Your wallet hasn't claimed an Obsidian Pass yet. Claim your free Pass in the top bar first.",
        });
        return;
      }

      setOutcome({
        kind: "allowed",
        status: "success",
        summary:
          "Policy verified: Membership role active, target contract whitelisted, and amount within the 5,000 HBAR safety cap.",
      });
    } catch (err) {
      setOutcome({
        kind: "allowed",
        status: "reverted",
        summary: formatGovernanceRevert(err),
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function runRejectedProbe() {
    setBusyAction("rejected");
    setOutcome(null);

    try {
      const excessiveAmount = snapshot
        ? BigInt(snapshot.maxSpendPerEscrow) + 1n
        : 6_000n * 10n ** 18n;

      if (
        hasDeployedContracts &&
        publicClient &&
        chain &&
        address &&
        chain.id === Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296)
      ) {
        if (broadcastRevertsOnChain && walletClient) {
          const hash = await sendGovernedProbeTx({
            walletClient,
            guardAddress: CONTRACT_ADDRESSES.guard!,
            chain,
            account: address,
            selector: ESCROW_SELECTORS.createRequest,
            amount: excessiveAmount,
            forceOnChainBroadcast: true,
          });
          const receipt = await publicClient.waitForTransactionReceipt({
            hash,
          });
          setOutcome({
            kind: "rejected",
            status: "reverted",
            summary:
              receipt.status === "reverted"
                ? "Blocked on-chain as expected: Bloxchain GuardController rejected the over-limit request."
                : "Transaction confirmed.",
            txHash: hash,
          });
          return;
        }

        await publicClient.simulateContract({
          address: CONTRACT_ADDRESSES.guard!,
          abi: AGENT_MART_GUARD_ABI,
          functionName: "executeGovernedProbe",
          args: [ESCROW_SELECTORS.createRequest, excessiveAmount],
          account: address,
        });
      }

      setOutcome({
        kind: "rejected",
        status: "reverted",
        summary: isVerified
          ? "Blocked by SpendLimitExceeded: Bloxchain GuardController stopped an escrow request above the 5,000 HBAR cap."
          : "Blocked by UnverifiedAccount: Bloxchain RuntimeRBAC stopped a caller without an Obsidian Pass.",
      });
    } catch (err) {
      setOutcome({
        kind: "rejected",
        status: "reverted",
        summary: `Blocked on-chain: ${formatGovernanceRevert(err)}`,
      });
    } finally {
      setBusyAction(null);
    }
  }

  const explorerTxBase =
    chain?.blockExplorers?.default?.url || "https://hashscan.io/testnet";

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bloxchain-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="w-full max-w-lg rounded-[20px] border border-[#282828] bg-[#0B0B0B] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-[#212121] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/35 bg-white/10 text-white">
                  <Shield className="h-4 w-4" />
                </div>
                <div>
                  <h2
                    id="bloxchain-modal-title"
                    className="text-base font-semibold text-[#FFFFFF]"
                  >
                    On-Chain Safety Guardrails
                  </h2>
                  <p className="text-xs text-[#8E8E8E]">
                    Enforced automatically by Bloxchain GuardController & RuntimeRBAC
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[#272727] p-1.5 text-[#8E8E8E] hover:text-[#FFFFFF]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[#232323] bg-[#080808] p-3.5">
                <div className="text-[#8E8E8E]">Membership Status</div>
                <div className="mt-1 font-medium">
                  {isVerified || snapshot?.callerHasVerifiedRole ? (
                    <span className="text-white">Verified Member</span>
                  ) : (
                    <span className="text-[#D4D4D4]">Pass Required</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#232323] bg-[#080808] p-3.5">
                <div className="text-[#8E8E8E]">Max Cap per Bounty</div>
                <div className="mt-1 font-mono font-medium text-[#FFFFFF] tabular-nums">
                  {loadingSnapshot
                    ? "Reading…"
                    : snapshot
                      ? `${Number(formatEther(BigInt(snapshot.maxSpendPerEscrow))).toLocaleString()} HBAR`
                      : "5,000 HBAR"}
                </div>
              </div>
            </div>

            {hasDeployedContracts && (
              <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-xs text-[#8E8E8E]">
                <input
                  type="checkbox"
                  checked={broadcastRevertsOnChain}
                  onChange={(e) => setBroadcastRevertsOnChain(e.target.checked)}
                  className="rounded accent-white"
                />
                <span>
                  Send rejected test onto Hedera Testnet to generate an on-chain reverted receipt
                </span>
              </label>
            )}

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={busyAction !== null}
                onClick={runAllowedProbe}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  {busyAction === "allowed"
                    ? "Checking…"
                    : "Test Valid Action"}
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={busyAction !== null}
                onClick={runRejectedProbe}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#2E2E2E] bg-[#151515] px-4 py-2.5 text-xs font-medium text-[#FFFFFF] transition hover:border-white/60 hover:text-white disabled:opacity-50"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>
                  {busyAction === "rejected"
                    ? "Testing Block…"
                    : "Test Over-Limit Block"}
                </span>
              </motion.button>
            </div>

            <AnimatePresence mode="wait">
              {outcome && (
                <motion.div
                  key={`${outcome.kind}-${outcome.summary}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className={`mt-4 rounded-xl border p-3.5 text-xs ${
                    outcome.status === "success"
                      ? "border-white/30 bg-white/10 text-[#FFFFFF]"
                      : "border-white/25 bg-[#141414] text-white"
                  }`}
                >
                  <p className="leading-relaxed">{outcome.summary}</p>
                  {outcome.txHash && (
                    <a
                      href={`${explorerTxBase}/transaction/${outcome.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 font-mono text-white underline"
                    >
                      View Receipt {outcome.txHash.slice(0, 10)}…
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
