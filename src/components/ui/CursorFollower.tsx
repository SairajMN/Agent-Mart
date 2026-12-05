"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useMotionValue, useSpring } from "motion/react";
import { ArrowUpRight, CheckCircle2, Sparkles } from "lucide-react";

export type CursorPopoverPayload =
  | {
      kind: "pill";
      label: string;
      sublabel?: string;
      inverted?: boolean;
      external?: boolean;
    }
  | {
      kind: "profile";
      handle: string;
      address?: string | null;
      avatarUrl?: string | null;
      role?: string;
    }
  | null;

interface CursorContextValue {
  showCursor: (payload: CursorPopoverPayload) => void;
  hideCursor: () => void;
}

const CursorContext = createContext<CursorContextValue>({
  showCursor: () => {},
  hideCursor: () => {},
});

export function useCursorPopover() {
  return useContext(CursorContext);
}

export function CursorProvider({ children }: { children: ReactNode }) {
  const [payload, setPayload] = useState<CursorPopoverPayload>(null);
  const [finePointer, setFinePointer] = useState(false);

  const rawX = useMotionValue(-200);
  const rawY = useMotionValue(-200);

  const springX = useSpring(rawX, { stiffness: 520, damping: 36, mass: 0.32 });
  const springY = useSpring(rawY, { stiffness: 520, damping: 36, mass: 0.32 });

  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine)");
    setFinePointer(mq.matches);

    const onMove = (e: MouseEvent) => {
      rawX.set(e.clientX + 16);
      rawY.set(e.clientY + 16);
    };
    const onLeave = () => setPayload(null);

    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("scroll", onLeave, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("scroll", onLeave);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, [rawX, rawY]);

  const showCursor = useCallback((next: CursorPopoverPayload) => {
    setPayload(next);
  }, []);

  const hideCursor = useCallback(() => {
    setPayload(null);
  }, []);

  const value = useMemo(
    () => ({ showCursor, hideCursor }),
    [showCursor, hideCursor]
  );

  return (
    <CursorContext.Provider value={value}>
      {children}
      {finePointer && (
        <motion.div
          style={{ x: springX, y: springY }}
          className="pointer-events-none fixed left-0 top-0 z-[90]"
          aria-hidden="true"
        >
          <AnimatePresence mode="wait">
            {payload && payload.kind === "pill" && (
              <motion.div
                key={`pill-${payload.label}`}
                initial={{ opacity: 0, scale: 0.86, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 4 }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
                className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium shadow-2xl ${
                  payload.inverted
                    ? "border-white bg-white text-black"
                    : "border-[#2E2E2E] bg-[#111111]/95 text-white"
                }`}
              >
                {payload.inverted && <Sparkles className="h-3 w-3 text-black" />}
                <span>{payload.label}</span>
                {payload.sublabel && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      payload.inverted ? "text-black/70" : "text-[#A3A3A3]"
                    }`}
                  >
                    {payload.sublabel}
                  </span>
                )}
                {payload.external && (
                  <ArrowUpRight
                    className={`h-3 w-3 ${
                      payload.inverted ? "text-black" : "text-[#A3A3A3]"
                    }`}
                  />
                )}
              </motion.div>
            )}

            {payload && payload.kind === "profile" && (
              <motion.div
                key={`profile-${payload.handle}`}
                initial={{ opacity: 0, scale: 0.88, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: 4 }}
                transition={{ type: "spring", stiffness: 480, damping: 30 }}
                className="w-56 rounded-xl border border-[#2E2E2E] bg-[#0D0D0D]/98 p-3 shadow-2xl"
              >
                <div className="flex items-center gap-2.5">
                  {payload.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={payload.avatarUrl}
                      alt={payload.handle}
                      className="h-8 w-8 rounded-full border border-[#333333] object-cover grayscale"
                    />
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white text-black font-mono text-xs font-bold">
                      {payload.handle.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 truncate text-xs font-semibold text-white">
                      <span className="truncate">{payload.handle}</span>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-white" />
                    </div>
                    <div className="text-[11px] text-[#8E8E8E]">
                      {payload.role || "ENS Verified Builder"}
                    </div>
                  </div>
                </div>
                {payload.address && (
                  <div className="mt-2 border-t border-[#222222] pt-2 font-mono text-[10px] text-[#8E8E8E] tabular-nums">
                    {payload.address.slice(0, 10)}…{payload.address.slice(-8)}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </CursorContext.Provider>
  );
}
