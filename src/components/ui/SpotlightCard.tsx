"use client";

import { useRef, type MouseEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  useCursorPopover,
  type CursorPopoverPayload,
} from "@/components/ui/CursorFollower";

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  cursorHint?: CursorPopoverPayload;
  liftOnHover?: boolean;
  accentRim?: boolean;
  onClick?: () => void;
}

export function SpotlightCard({
  children,
  className = "",
  cursorHint,
  liftOnHover = false,
  accentRim = false,
  onClick,
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { showCursor, hideCursor } = useCursorPopover();

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
  }

  function handleMouseEnter() {
    if (cursorHint) showCursor(cursorHint);
  }

  function handleMouseLeave() {
    if (cursorHint) hideCursor();
  }

  const rimColor = accentRim
    ? "rgba(255, 255, 255, 0.34)"
    : "rgba(255, 255, 255, 0.16)";

  return (
    <motion.div
      ref={ref}
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      whileHover={liftOnHover ? { y: -2.5 } : undefined}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className={`group relative overflow-hidden rounded-[14px] border border-[#222222] machined-surface ${
        onClick ? "cursor-pointer" : ""
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-[14px] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background: `radial-gradient(340px circle at var(--mx, 50%) var(--my, 0%), ${rimColor}, transparent 45%)`,
          maskImage:
            "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          maskComposite: "exclude",
          WebkitMaskComposite: "xor",
          padding: "1px",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            "radial-gradient(420px circle at var(--mx, 50%) var(--my, 0%), rgba(255,255,255,0.03), transparent 50%)",
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}
