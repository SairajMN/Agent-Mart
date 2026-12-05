import { createPublicClient, http, isAddress, type Address } from "viem";
import { mainnet } from "viem/chains";
import { normalize } from "viem/ens";

const mainnetRpc =
  process.env.NEXT_PUBLIC_MAINNET_ENS_RPC_URL || "https://ethereum-rpc.publicnode.com";

export const ensClient = createPublicClient({
  chain: mainnet,
  transport: http(mainnetRpc, { timeout: 6_000 }),
});

export interface ResolvedIdentity {
  address: Address | null;
  ensName: string | null;
  avatarUrl: string | null;
  displayLabel: string;
}

const identityCache = new Map<string, { expiresAt: number; data: ResolvedIdentity }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

export function truncateAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export async function resolveIdentity(input: string): Promise<ResolvedIdentity> {
  const trimmed = input.trim();
  const cached = identityCache.get(trimmed.toLowerCase());
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let address: Address | null = null;
  let ensName: string | null = null;
  let avatarUrl: string | null = null;

  try {
    if (isAddress(trimmed)) {
      address = trimmed;
      ensName = await ensClient.getEnsName({ address });
      if (ensName) {
        avatarUrl = await ensClient.getEnsAvatar({ name: normalize(ensName) });
      }
    } else if (trimmed.includes(".")) {
      const normalized = normalize(trimmed);
      ensName = normalized;
      address = await ensClient.getEnsAddress({ name: normalized });
      avatarUrl = await ensClient.getEnsAvatar({ name: normalized });
    }
  } catch {
    // Graceful fallback to raw address/ENS label when public RPC is rate-limited
  }

  const displayLabel = ensName || (address ? truncateAddress(address) : trimmed);
  const resolved: ResolvedIdentity = { address, ensName, avatarUrl, displayLabel };

  identityCache.set(trimmed.toLowerCase(), {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: resolved,
  });

  return resolved;
}
