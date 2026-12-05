"use client";

import { useRef, useState, type MouseEvent } from "react";
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from "motion/react";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Fingerprint,
  Lock,
  Plus,
  RotateCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAccount, useSwitchChain, useWalletClient } from "wagmi";
import { useCursorPopover } from "@/components/ui/CursorFollower";
import { CONTRACT_ADDRESSES } from "@/lib/contracts";

interface VerifiedPassCardProps {
  isVerified: boolean;
  tokenId?: number | null;
  walletAddress?: string;
  ensName?: string | null;
  avatarUrl?: string | null;
  minting?: boolean;
  onMint?: () => void;
}

function formatSerial(num?: number | null): string {
  const n = num && num > 0 ? num : 1;
  return String(n).padStart(4, "0");
}

function shortHex(addr?: string): string {
  if (!addr) return "WALLET NOT CONNECTED";
  return `${addr.slice(0, 6)}...${addr.slice(-6)}`.toUpperCase();
}

export function VerifiedPassCard({
  isVerified,
  tokenId,
  walletAddress,
  ensName,
  avatarUrl,
  minting = false,
  onMint,
}: VerifiedPassCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [flipped, setFlipped] = useState(false);
  const { showCursor, hideCursor } = useCursorPopover();

  const rotX = useMotionValue(0);
  const rotY = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(35);

  const springRotX = useSpring(rotX, { stiffness: 260, damping: 24, mass: 0.5 });
  const springRotY = useSpring(rotY, { stiffness: 260, damping: 24, mass: 0.5 });
  const springGlareX = useSpring(glareX, { stiffness: 220, damping: 26 });
  const springGlareY = useSpring(glareY, { stiffness: 220, damping: 26 });

  const holoSheen = useMotionTemplate`radial-gradient(320px circle at ${springGlareX}% ${springGlareY}%, rgba(56,189,248,0.26), rgba(168,85,247,0.14) 35%, rgba(16,185,129,0.12) 60%, transparent 78%)`;

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    rotX.set((0.5 - py) * 18);
    rotY.set((px - 0.5) * 22);
    glareX.set(px * 100);
    glareY.set(py * 100);
  }

  function handleMouseEnter() {
    showCursor({
      kind: "pill",
      label: flipped ? "Flip to Front ↻" : "Flip NFT Card ↻",
      sublabel: isVerified ? `#${formatSerial(tokenId)}` : "UNMINTED",
      inverted: isVerified,
    });
  }

  function handleMouseLeave() {
    rotX.set(0);
    rotY.set(0);
    glareX.set(50);
    glareY.set(35);
    hideCursor();
  }

  const contractAddr = CONTRACT_ADDRESSES.verifiedPass;
  const hashScanUrl = contractAddr
    ? `https://hashscan.io/testnet/contract/${contractAddr}`
    : "https://hashscan.io/testnet";

  return (
    <div className="flex flex-col items-center">
      <div
        style={{ perspective: 1200 }}
        className="w-full max-w-[340px] select-none"
      >
        <motion.div
          ref={cardRef}
          onMouseMove={handleMouseMove}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onClick={() => setFlipped((f) => !f)}
          style={{
            rotateX: springRotX,
            rotateY: springRotY,
            transformStyle: "preserve-3d",
          }}
          whileTap={{ scale: 0.985 }}
          className="relative aspect-square w-full cursor-pointer"
        >
          <motion.div
            animate={{ rotateY: flipped ? 180 : 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            style={{ transformStyle: "preserve-3d" }}
            className="relative h-full w-full"
          >
            {/* FRONT FACE — 1:1 Colorful Holographic NFT */}
            <div
              style={{ backfaceVisibility: "hidden" }}
              className="absolute inset-0 overflow-hidden rounded-[26px] p-[2px] shadow-2xl"
            >
              {/* Iridescent Prism Outer Border */}
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-[26px]"
                style={{
                  background: isVerified
                    ? "linear-gradient(135deg, #10B981, #06B6D4, #8B5CF6, #F59E0B)"
                    : "linear-gradient(135deg, #3F3F46, #27272A, #52525B)",
                }}
              />

              <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[24px] bg-[#09090F] p-5">
                {/* Multi-stop Aurora Mesh */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: isVerified
                      ? "radial-gradient(circle at 18% 15%, rgba(16,185,129,0.36), transparent 55%), radial-gradient(circle at 86% 84%, rgba(139,92,246,0.40), transparent 55%), radial-gradient(circle at 80% 20%, rgba(6,182,212,0.22), transparent 45%)"
                      : "radial-gradient(circle at 20% 15%, rgba(255,255,255,0.08), transparent 55%)",
                  }}
                />

                {/* Holographic Prism Rings & Emblem */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 360 360"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <defs>
                    <linearGradient id="card-prism" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#10B981" />
                      <stop offset="35%" stopColor="#06B6D4" />
                      <stop offset="70%" stopColor="#8B5CF6" />
                      <stop offset="100%" stopColor="#F59E0B" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="180"
                    cy="168"
                    r="84"
                    fill="none"
                    stroke="url(#card-prism)"
                    strokeOpacity={isVerified ? "0.35" : "0.14"}
                    strokeWidth="1.2"
                  />
                  <circle
                    cx="180"
                    cy="168"
                    r="62"
                    fill="none"
                    stroke="url(#card-prism)"
                    strokeOpacity={isVerified ? "0.65" : "0.2"}
                    strokeWidth="1.5"
                  />
                  <circle
                    cx="180"
                    cy="168"
                    r="42"
                    fill="url(#card-prism)"
                    fillOpacity={isVerified ? "0.14" : "0.05"}
                    stroke="url(#card-prism)"
                    strokeOpacity={isVerified ? "0.8" : "0.25"}
                    strokeWidth="1.5"
                  />
                  <polygon
                    points="180,136 206,168 180,200 154,168"
                    fill="url(#card-prism)"
                    fillOpacity={isVerified ? "0.9" : "0.3"}
                  />
                </svg>

                {/* Cursor-tracked Iridescent Foil */}
                <motion.div
                  aria-hidden="true"
                  style={{ background: holoSheen }}
                  className="pointer-events-none absolute inset-0 rounded-[24px]"
                />

                {/* Header */}
                <div className="relative z-10 flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-xl font-mono text-xs font-extrabold text-[#09090F]"
                      style={{
                        background:
                          "linear-gradient(135deg, #10B981, #06B6D4, #8B5CF6, #F59E0B)",
                      }}
                    >
                      AM
                    </div>
                    <div>
                      <div className="text-xs font-bold tracking-[0.14em] text-white">
                        AGENT MART
                      </div>
                      <div className="font-mono text-[10px] tracking-wider text-cyan-200">
                        SOULBOUND PASS
                      </div>
                    </div>
                  </div>

                  {isVerified ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      VERIFIED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[10px] tracking-wider text-[#A1A1AA]">
                      <Lock className="h-2.5 w-2.5" />
                      UNISSUED
                    </span>
                  )}
                </div>

                {/* Center Serial */}
                <div className="relative z-10 mt-28 text-center">
                  <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-slate-400">
                    EDITION SERIAL
                  </div>
                  <div className="mt-0.5 font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
                    {isVerified
                      ? `PASS #${formatSerial(tokenId)}`
                      : "PASS #----"}
                  </div>
                </div>

                {/* Footer */}
                <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-3">
                  <div className="flex items-center gap-2">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt={ensName || "Holder"}
                        className="h-6 w-6 rounded-full border border-white/25 object-cover"
                      />
                    ) : (
                      <div className="flex h-6 w-6 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-500/10">
                        <Fingerprint className="h-3.5 w-3.5 text-cyan-300" />
                      </div>
                    )}
                    <div className="font-mono text-[11px] text-slate-200 tabular-nums">
                      {ensName || shortHex(walletAddress)}
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-amber-200">
                    <RotateCw className="h-3 w-3" />
                    FLIP
                  </div>
                </div>
              </div>
            </div>

            {/* BACK FACE */}
            <div
              style={{
                backfaceVisibility: "hidden",
                transform: "rotateY(180deg)",
              }}
              className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[26px] border border-white/20 bg-[#0A0A0F] pb-5 pt-4 shadow-2xl"
            >
              <div
                className="h-9 w-full border-y border-white/15"
                style={{
                  background:
                    "linear-gradient(90deg, rgba(16,185,129,0.25), rgba(6,182,212,0.25), rgba(139,92,246,0.25), rgba(245,158,11,0.25))",
                }}
              />

              <div className="space-y-3 px-6 text-xs">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-[#8E8E8E]">Transfer Lock</span>
                  <span className="font-mono text-[11px] text-emerald-300">
                    SOULBOUND (ERC-721)
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-[#8E8E8E]">On-Chain Role</span>
                  <span className="font-mono text-[11px] text-cyan-200">
                    VERIFIED_MEMBER_ROLE
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#8E8E8E]">Artwork Format</span>
                  <span className="font-mono text-[11px] text-violet-200">
                    1:1 On-Chain SVG
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between px-6 pt-1">
                <span className="font-mono text-[10px] text-[#737373] tabular-nums">
                  {contractAddr
                    ? `${contractAddr.slice(0, 10)}…${contractAddr.slice(-6)}`
                    : "HEDERA EVM TESTNET"}
                </span>
                <a
                  href={hashScanUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-white hover:underline"
                >
                  Inspect Contract
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>

      {!isVerified && onMint && (
        <motion.button
          type="button"
          whileHover={{ scale: 1.015 }}
          whileTap={{ scale: 0.975 }}
          disabled={minting}
          onClick={onMint}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-black shadow-lg transition hover:bg-[#E5E5E5] disabled:opacity-50"
        >
          <Fingerprint className="h-4 w-4" />
          {minting ? "Issuing On-Chain Pass…" : "Claim Free Soulbound Pass"}
        </motion.button>
      )}
    </div>
  );
}

interface PassModalProps {
  open: boolean;
  onClose: () => void;
  isVerified: boolean;
  tokenId?: number | null;
  walletAddress?: string;
  ensName?: string | null;
  avatarUrl?: string | null;
  minting: boolean;
  statusMessage?: string | null;
  onMint: () => void;
}

export function PassShowcaseModal({
  open,
  onClose,
  isVerified,
  tokenId,
  walletAddress,
  ensName,
  avatarUrl,
  minting,
  statusMessage,
  onMint,
}: PassModalProps) {
  const { chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { data: walletClient } = useWalletClient();
  const [walletHint, setWalletHint] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState(false);

  const targetChainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296);
  const passAddress = CONTRACT_ADDRESSES.verifiedPass;
  const effectiveTokenId = tokenId && tokenId > 0 ? tokenId : 1;

  async function handleAddToWallet() {
    setWalletHint(null);
    if (!passAddress || !walletClient) return;

    try {
      if (chainId !== targetChainId) {
        await switchChainAsync({ chainId: targetChainId });
      }
      const provider = (
        window as unknown as {
          ethereum?: {
            request: (args: {
              method: string;
              params: unknown;
            }) => Promise<unknown>;
          };
        }
      ).ethereum;

      if (!provider) {
        setWalletHint(
          "Open your wallet's NFT tab on Hedera Testnet (Chain 296) and import manually."
        );
        return;
      }

      await provider.request({
        method: "wallet_watchAsset",
        params: {
          type: "ERC721",
          options: {
            address: passAddress,
            tokenId: String(effectiveTokenId),
          },
        },
      });
      setWalletHint("Pass added to your wallet's NFT list on Hedera Testnet.");
    } catch (err) {
      setWalletHint(
        err instanceof Error
          ? err.message.split("\n")[0]
          : "Use the Contract Address & Token ID below to import manually."
      );
    }
  }

  function copyContract() {
    if (!passAddress) return;
    navigator.clipboard.writeText(passAddress);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 1600);
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Agent Mart Pass"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="relative w-full max-w-lg rounded-[22px] border border-[#262626] bg-[#0B0B0B] p-6 shadow-2xl"
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 rounded-full border border-[#2A2A2A] bg-[#141414] p-1.5 text-[#8E8E8E] transition hover:text-white"
              aria-label="Close pass modal"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-5 text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2A2A] bg-[#141414] px-3 py-1 text-[11px] font-medium text-[#D4D4D4]">
                <ShieldCheck className="h-3.5 w-3.5 text-white" />
                Gasless On-Chain Credential
              </div>
              <h2 className="mt-2.5 text-lg font-semibold tracking-tight text-white">
                {isVerified
                  ? "Your Pass is Active On-Chain"
                  : "Claim Your Free Pass"}
              </h2>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#8E8E8E]">
                Sign once with any wallet—Agent Mart sponsors the Hedera gas to mint your non-transferable ERC-721 Pass directly on-chain.
              </p>
            </div>

            <VerifiedPassCard
              isVerified={isVerified}
              tokenId={tokenId}
              walletAddress={walletAddress}
              ensName={ensName}
              avatarUrl={avatarUrl}
              minting={minting}
              onMint={onMint}
            />

            {isVerified && (
              <div className="mt-5 space-y-3">
                <div className="flex items-center justify-center gap-2 text-xs text-white">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Verified on-chain for Concierge x402, Publishing & Escrow
                  </span>
                </div>

                {passAddress && (
                  <div className="rounded-xl border border-[#242424] bg-[#070707] p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-[#8E8E8E]">
                          Hedera Testnet (Chain 296) · Token ID #
                          {effectiveTokenId}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-white tabular-nums">
                          {passAddress.slice(0, 12)}…{passAddress.slice(-8)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={copyContract}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#2B2B2B] bg-[#141414] px-2.5 py-1.5 text-[11px] text-white transition hover:border-white/40"
                        >
                          {copiedAddr ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedAddr ? "Copied" : "Copy"}
                        </button>

                        <button
                          type="button"
                          onClick={handleAddToWallet}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black transition hover:bg-[#E5E5E5]"
                        >
                          <Plus className="h-3 w-3" />
                          Add NFT to Wallet
                        </button>
                      </div>
                    </div>

                    {walletHint && (
                      <p className="mt-2 border-t border-[#1E1E1E] pt-2 text-[11px] text-[#D4D4D4]">
                        {walletHint}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {statusMessage && (
              <p className="mt-4 rounded-xl border border-[#262626] bg-[#141414] px-3.5 py-2.5 text-center text-xs text-[#D4D4D4]">
                {statusMessage}
              </p>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
