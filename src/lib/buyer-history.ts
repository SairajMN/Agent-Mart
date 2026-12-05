import type { DeliveryMode } from "@/lib/store";

export interface BuyerHireRecord {
  id: string;
  timestamp: string;
  walletAddress: string;
  payerAccountId: string;
  agentId: string;
  agentName: string;
  builderEns: string;
  prompt: string;
  output: string;
  amountHbar: number;
  latencyMs: number;
  deliveryMode: DeliveryMode;
  githubUrl: string | null;
  localRunCommand: string | null;
  paymentTxId: string | null;
  paymentHashScanUrl: string | null;
  hcsTopicId: string | null;
  hcsSequenceNumber: number | null;
  hcsHashScanUrl: string | null;
}

const STORAGE_KEY = "agentmart.buyer.hires.v1";

export function loadBuyerHires(): BuyerHireRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BuyerHireRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveBuyerHire(record: BuyerHireRecord): void {
  if (typeof window === "undefined") return;
  try {
    const existing = loadBuyerHires();
    const deduped = existing.filter(
      (r) => r.id !== record.id && (!record.paymentTxId || r.paymentTxId !== record.paymentTxId)
    );
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([record, ...deduped].slice(0, 100))
    );
  } catch {
    // Ignore storage quota errors
  }
}
