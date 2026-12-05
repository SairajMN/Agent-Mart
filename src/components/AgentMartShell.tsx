"use client";

import { useCallback, useEffect, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { motion } from "motion/react";
import {
  CheckCircle2,
  ChevronDown,
  Fingerprint,
  Shield,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  useAccount,
  useReadContract,
  useWalletClient,
} from "wagmi";
import { GovernanceModal } from "@/components/GovernanceModal";
import { PassShowcaseModal } from "@/components/VerifiedPassCard";
import {
  CursorProvider,
  useCursorPopover,
} from "@/components/ui/CursorFollower";
import { BooksView } from "@/components/views/BooksView";
import { BuilderStudioView } from "@/components/views/BuilderStudioView";
import { ConciergeView } from "@/components/views/ConciergeView";
import { DirectoryView } from "@/components/views/DirectoryView";
import { RequestsView } from "@/components/views/RequestsView";
import { CONTRACT_ADDRESSES, VERIFIED_PASS_ABI } from "@/lib/contracts";

type TabId = "concierge" | "directory" | "requests" | "studio" | "books";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "concierge", label: "Ask Concierge" },
  { id: "directory", label: "Explore Agents" },
  { id: "requests", label: "Developer Briefs" },
  { id: "studio", label: "Creator Studio" },
  { id: "books", label: "Live Financials" },
];

function ShellContent() {
  const { address, isConnected } = useAccount();
  const { data: walletClient } = useWalletClient();
  const { showCursor, hideCursor } = useCursorPopover();

  const [activeTab, setActiveTab] = useState<TabId>("concierge");
  const [mintingPass, setMintingPass] = useState(false);
  const [mintStatus, setMintStatus] = useState<string | null>(null);
  const [passModalOpen, setPassModalOpen] = useState(false);
  const [governanceOpen, setGovernanceOpen] = useState(false);
  const [holderIdentity, setHolderIdentity] = useState<{
    ensName: string | null;
    avatarUrl: string | null;
  }>({ ensName: null, avatarUrl: null });

  const [prefilledRequestPrompt, setPrefilledRequestPrompt] = useState("");
  const [selectedAgent, setSelectedAgent] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [ledgerRefreshCount, setLedgerRefreshCount] = useState(0);

  const passChainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || 296);

  const { data: onChainBalance, refetch: refetchPass } = useReadContract({
    address: CONTRACT_ADDRESSES.verifiedPass ?? undefined,
    abi: VERIFIED_PASS_ABI,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: passChainId,
    query: {
      enabled: Boolean(CONTRACT_ADDRESSES.verifiedPass && address),
    },
  });

  const { data: onChainTokenId, refetch: refetchTokenId } = useReadContract({
    address: CONTRACT_ADDRESSES.verifiedPass ?? undefined,
    abi: VERIFIED_PASS_ABI,
    functionName: "passOf",
    args: address ? [address] : undefined,
    chainId: passChainId,
    query: {
      enabled: Boolean(CONTRACT_ADDRESSES.verifiedPass && address),
    },
  });

  useEffect(() => {
    if (!address) {
      setHolderIdentity({ ensName: null, avatarUrl: null });
      return;
    }
    let cancelled = false;
    fetch(`/api/ens?q=${encodeURIComponent(address)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.identity) {
          setHolderIdentity({
            ensName: d.identity.ensName,
            avatarUrl: d.identity.avatarUrl,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [address]);

  // Verification is read from the on-chain SBT only, matching the server-side gate in /api/concierge/run.
  const isVerified = Boolean(
    address && onChainBalance !== undefined && onChainBalance > 0n
  );

  const tokenIdNum =
    onChainTokenId && onChainTokenId > 0n ? Number(onChainTokenId) : null;

  const handleMintVerifiedPass = useCallback(async () => {
    setMintStatus(null);
    setPassModalOpen(true);
    if (!isConnected || !address || !walletClient) {
      setMintStatus("Connect your wallet in the top right first, then claim your free Pass.");
      return;
    }

    setMintingPass(true);
    try {
      const message = `Claim Agent Mart Soulbound Pass\nWallet: ${address}\nIssued: ${new Date().toISOString()}`;
      const signature = await walletClient.signMessage({ account: address, message });

      setMintStatus("Signature verified. Minting your Pass on Hedera Testnet…");
      const res = await fetch("/api/pass/mint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, message, signature }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Pass mint failed");

      await Promise.all([refetchPass(), refetchTokenId()]);
      setMintStatus(
        data.alreadyMinted
          ? `This wallet already holds Pass #${String(data.tokenId).padStart(4, "0")}.`
          : `Pass #${String(data.tokenId).padStart(4, "0")} minted on-chain. You can now hire agents.`
      );
    } catch (err) {
      setMintStatus(
        err instanceof Error ? err.message.split("\n")[0] : "Mint cancelled"
      );
    } finally {
      setMintingPass(false);
    }
  }, [address, isConnected, refetchPass, refetchTokenId, walletClient]);

  return (
    <div className="min-h-screen text-[#FFFFFF]">
      <header className="sticky top-0 z-40 border-b border-[#1C1C1C] bg-[#000000]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/30 bg-white/10 font-mono text-xs font-bold text-white shadow-inner">
              AM
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-[#FFFFFF]">
                  Agent Mart
                </span>
                <span className="hidden items-center gap-1 rounded-full border border-[#252525] bg-[#111111] px-2 py-0.5 font-mono text-[10px] text-[#8E8E8E] sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  Hedera x402
                </span>
              </div>
            </div>
          </div>

          {/* Segmented Pill Nav */}
          <nav
            aria-label="Marketplace Navigation"
            className="order-3 flex w-full items-center justify-center overflow-x-auto rounded-full border border-[#212121] bg-[#0B0B0B] p-1 md:order-2 md:w-auto"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "text-[#FFFFFF]"
                      : "text-[#8E8E8E] hover:text-[#E5E5E5]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="segmented-nav-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-full border border-white/[0.08] bg-[#1F1F1F] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="order-2 flex items-center gap-2 md:order-3">
            <button
              type="button"
              onMouseEnter={() =>
                showCursor({
                  kind: "pill",
                  label: "Test On-Chain Guardrails",
                  sublabel: "Bloxchain",
                })
              }
              onMouseLeave={hideCursor}
              onClick={() => setGovernanceOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#242424] bg-[#0F0F0F] px-2.5 py-1.5 text-xs text-[#8E8E8E] transition hover:border-[#383838] hover:text-[#FFFFFF]"
            >
              <Shield className="h-3.5 w-3.5 text-white" />
              <span className="hidden sm:inline">Guard</span>
            </button>

            {isVerified ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onMouseEnter={() =>
                  showCursor({
                    kind: "pill",
                    label: "Inspect 3D Obsidian Pass",
                    sublabel: `#${String(tokenIdNum ?? 0).padStart(4, "0")}`,
                    inverted: true,
                  })
                }
                onMouseLeave={hideCursor}
                onClick={() => setPassModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Pass #{String(tokenIdNum ?? 0).padStart(4, "0")}</span>
              </motion.button>
            ) : (
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onMouseEnter={() =>
                  showCursor({
                    kind: "pill",
                    label: "Free Soulbound NFT",
                    sublabel: "1-Click Mint",
                    inverted: true,
                  })
                }
                onMouseLeave={hideCursor}
                onClick={() => setPassModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black shadow-sm transition hover:bg-[#E5E5E5]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Claim Pass</span>
              </motion.button>
            )}

            <ConnectButton.Custom>
              {({
                account,
                chain: rkChain,
                openAccountModal,
                openChainModal,
                openConnectModal,
                mounted,
              }) => {
                const connected = mounted && account && rkChain;
                if (!connected) {
                  return (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      onClick={openConnectModal}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2E2E] bg-[#151515] px-3.5 py-1.5 text-xs font-medium text-[#FFFFFF] transition hover:border-[#424242] hover:bg-[#1E1E1E]"
                    >
                      <Wallet className="h-3.5 w-3.5 text-white" />
                      Connect
                    </motion.button>
                  );
                }

                return (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={openChainModal}
                      className="hidden items-center gap-1 rounded-xl border border-[#242424] bg-[#0F0F0F] px-2.5 py-1.5 text-xs text-[#D4D4D4] transition hover:border-[#383838] lg:inline-flex"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      <span>{rkChain.name}</span>
                      <ChevronDown className="h-3 w-3 text-[#6E6E6E]" />
                    </button>

                    <button
                      type="button"
                      onClick={openAccountModal}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#282828] bg-[#131313] px-3 py-1.5 font-mono text-xs text-[#FFFFFF] tabular-nums transition hover:border-[#3D3D3D]"
                    >
                      <Fingerprint className="h-3.5 w-3.5 text-white" />
                      <span>
                        {holderIdentity.ensName || account.displayName}
                      </span>
                    </button>
                  </div>
                );
              }}
            </ConnectButton.Custom>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {activeTab === "concierge" && (
          <ConciergeView
            key={selectedAgent?.id ?? "default"}
            isVerified={isVerified}
            tokenId={tokenIdNum}
            walletAddress={address}
            holderEns={holderIdentity.ensName}
            holderAvatar={holderIdentity.avatarUrl}
            mintingPass={mintingPass}
            initialSelectedAgent={selectedAgent}
            onBriefPublished={() => setActiveTab("requests")}
            onMintPass={handleMintVerifiedPass}
            onInspectPass={() => setPassModalOpen(true)}
            onPnlRecorded={() => setLedgerRefreshCount((c) => c + 1)}
          />
        )}

        {activeTab === "directory" && (
          <DirectoryView
            isVerified={isVerified}
            onRequireVerify={() => setPassModalOpen(true)}
            onHireInConcierge={(agent) => {
              setSelectedAgent(agent);
              setActiveTab("concierge");
            }}
          />
        )}

        {activeTab === "requests" && (
          <RequestsView
            isVerified={isVerified}
            prefilledPrompt={prefilledRequestPrompt}
            onClearPrefill={() => setPrefilledRequestPrompt("")}
            onRequireVerify={() => setPassModalOpen(true)}
            onOpenGovernance={() => setGovernanceOpen(true)}
          />
        )}

        {activeTab === "studio" && (
          <BuilderStudioView
            onGoPublishAgent={() => setActiveTab("directory")}
            onGoPitchBrief={() => setActiveTab("requests")}
          />
        )}

        {activeTab === "books" && (
          <BooksView refreshSignal={ledgerRefreshCount} />
        )}
      </main>

      <PassShowcaseModal
        open={passModalOpen}
        onClose={() => setPassModalOpen(false)}
        isVerified={isVerified}
        tokenId={tokenIdNum}
        walletAddress={address}
        ensName={holderIdentity.ensName}
        avatarUrl={holderIdentity.avatarUrl}
        minting={mintingPass}
        statusMessage={mintStatus}
        onMint={handleMintVerifiedPass}
      />

      <GovernanceModal
        open={governanceOpen}
        onClose={() => setGovernanceOpen(false)}
        isVerified={isVerified}
      />
    </div>
  );
}

export function AgentMartShell() {
  return (
    <CursorProvider>
      <ShellContent />
    </CursorProvider>
  );
}
