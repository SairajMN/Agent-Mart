import { createPublicClient, http, isAddress, type Address } from "viem";
import { mainnet } from "viem/chains";
import { normalize } from "viem/ens";

const mainnetRpc =
  process.env.NEXT_PUBLIC_MAINNET_ENS_RPC_URL ||
  "https://ethereum-rpc.publicnode.com";

export const ensClient = createPublicClient({
  chain: mainnet,
  transport: http(mainnetRpc, { timeout: 6_000 }),
});

export interface ResolvedIdentity {
  address: Address | null;
  ensName: string | null;
  avatarUrl: string | null;
  githubHandle: string | null;
  websiteUrl: string | null;
  bio: string | null;
  displayLabel: string;
}

const identityCache = new Map<
  string,
  { expiresAt: number; data: ResolvedIdentity }
>();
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
  let githubHandle: string | null = null;
  let websiteUrl: string | null = null;
  let bio: string | null = null;

  try {
    if (isAddress(trimmed)) {
      address = trimmed;
      ensName = await ensClient.getEnsName({ address });
    } else if (trimmed.includes(".")) {
      const normalized = normalize(trimmed);
      ensName = normalized;
      address = await ensClient.getEnsAddress({ name: normalized });
    }

    if (ensName) {
      const normalized = normalize(ensName);
      const [avatar, github, url, description] = await Promise.all([
        ensClient.getEnsAvatar({ name: normalized }).catch(() => null),
        ensClient
          .getEnsText({ name: normalized, key: "com.github" })
          .catch(() => null),
        ensClient
          .getEnsText({ name: normalized, key: "url" })
          .catch(() => null),
        ensClient
          .getEnsText({ name: normalized, key: "description" })
          .catch(() => null),
      ]);
      avatarUrl = avatar;
      githubHandle = github;
      websiteUrl = url;
      bio = description;
    }
  } catch {
    // Graceful fallback when public ENS RPC is rate-limited
  }

  const displayLabel =
    ensName || (address ? truncateAddress(address) : trimmed);
  const resolved: ResolvedIdentity = {
    address,
    ensName,
    avatarUrl,
    githubHandle,
    websiteUrl,
    bio,
    displayLabel,
  };

  identityCache.set(trimmed.toLowerCase(), {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: resolved,
  });

  return resolved;
}
