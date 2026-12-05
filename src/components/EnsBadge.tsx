"use client";

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useCursorPopover } from "@/components/ui/CursorFollower";

interface IdentityPayload {
  address: string | null;
  ensName: string | null;
  avatarUrl: string | null;
  displayLabel: string;
}

interface EnsBadgeProps {
  addressOrEns: string;
  initialEns?: string | null;
  initialAvatar?: string | null;
  showVerifiedDot?: boolean;
  roleLabel?: string;
}

function shortAddr(val: string): string {
  if (val.includes(".")) return val;
  if (val.length < 12) return val;
  return `${val.slice(0, 6)}…${val.slice(-4)}`;
}

export function EnsBadge({
  addressOrEns,
  initialEns,
  initialAvatar,
  showVerifiedDot = false,
  roleLabel = "ENS Verified Builder",
}: EnsBadgeProps) {
  const { showCursor, hideCursor } = useCursorPopover();
  const [identity, setIdentity] = useState<IdentityPayload>({
    address: addressOrEns.startsWith("0x") ? addressOrEns : null,
    ensName: initialEns || (addressOrEns.includes(".") ? addressOrEns : null),
    avatarUrl: initialAvatar || null,
    displayLabel:
      initialEns ||
      (addressOrEns.includes(".") ? addressOrEns : shortAddr(addressOrEns)),
  });

  useEffect(() => {
    let cancelled = false;
    if (!addressOrEns) return;

    fetch(`/api/ens?q=${encodeURIComponent(addressOrEns)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.identity) {
          setIdentity(data.identity);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [addressOrEns]);

  return (
    <span
      onMouseEnter={() =>
        showCursor({
          kind: "profile",
          handle: identity.displayLabel,
          address: identity.address,
          avatarUrl: identity.avatarUrl,
          role: roleLabel,
        })
      }
      onMouseLeave={hideCursor}
      className="inline-flex cursor-default items-center gap-1.5 rounded-full border border-[#292929] bg-[#141414] px-2.5 py-0.5 font-mono text-xs text-white tabular-nums transition hover:border-white/50"
    >
      {identity.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={identity.avatarUrl}
          alt={identity.displayLabel}
          className="h-4 w-4 rounded-full object-cover grayscale"
        />
      ) : (
        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white text-[9px] font-bold text-black">
          {identity.displayLabel.slice(0, 2).toUpperCase()}
        </span>
      )}
      <span>{identity.displayLabel}</span>
      {showVerifiedDot && (
        <CheckCircle2
          className="h-3 w-3 text-white"
          aria-label="Verified Builder"
        />
      )}
    </span>
  );
}
