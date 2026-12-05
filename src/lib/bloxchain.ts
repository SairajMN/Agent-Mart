import {
  GuardController,
  RuntimeRBAC,
  explainError,
  INTERFACE_IDS,
  supportsInterface,
} from "@bloxchain/sdk";
import {
  keccak256,
  toBytes,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { AGENT_MART_GUARD_ABI, ESCROW_SELECTORS } from "./contracts";

export const VERIFIED_MEMBER_ROLE_HASH = keccak256(
  toBytes("VERIFIED_MEMBER_ROLE")
);

export interface BloxchainGovernanceSnapshot {
  guardAddress: Address;
  escrowAddress: Address;
  supportsGuardController: boolean;
  supportsRuntimeRBAC: boolean;
  callerHasVerifiedRole: boolean;
  maxSpendPerEscrow: string;
  whitelistedTargets: Address[];
  policyAllowed: boolean;
  policyReason: string;
}

export function createBloxchainClients(
  publicClient: PublicClient,
  walletClient: WalletClient | undefined,
  guardAddress: Address,
  chain: Chain,
  readAs?: Address
) {
  const guardController = new GuardController(
    publicClient,
    walletClient,
    guardAddress,
    chain,
    readAs
  );
  const runtimeRBAC = new RuntimeRBAC(
    publicClient,
    walletClient,
    guardAddress,
    chain,
    readAs
  );
  return { guardController, runtimeRBAC };
}

export async function readGovernanceSnapshot(params: {
  publicClient: PublicClient;
  guardAddress: Address;
  escrowAddress: Address;
  chain: Chain;
  caller?: Address;
  probeAmountWei?: bigint;
}): Promise<BloxchainGovernanceSnapshot> {
  const {
    publicClient,
    guardAddress,
    escrowAddress,
    chain,
    caller,
    probeAmountWei = 1_000_000n,
  } = params;

  const { guardController, runtimeRBAC } = createBloxchainClients(
    publicClient,
    undefined,
    guardAddress,
    chain
  );

  const ownerAddress = await guardController.owner();
  guardController.setReadSender(ownerAddress);
  runtimeRBAC.setReadSender(ownerAddress);

  const [
    supportsGuard,
    supportsRbac,
    maxSpend,
    whitelistedTargets,
    callerHasRole,
    policyCheck,
  ] = await Promise.all([
    supportsInterface(guardController, INTERFACE_IDS.IGuardController),
    supportsInterface(runtimeRBAC, INTERFACE_IDS.IRuntimeRBAC),
    publicClient.readContract({
      address: guardAddress,
      abi: AGENT_MART_GUARD_ABI,
      functionName: "maxSpendPerEscrow",
    }),
    guardController
      .getFunctionWhitelistTargets(ESCROW_SELECTORS.createRequest)
      .catch(() => [escrowAddress]),
    caller
      ? runtimeRBAC.hasRole(VERIFIED_MEMBER_ROLE_HASH, caller)
      : Promise.resolve(false),
    caller
      ? publicClient.readContract({
          address: guardAddress,
          abi: AGENT_MART_GUARD_ABI,
          functionName: "checkPolicy",
          args: [
            caller,
            ESCROW_SELECTORS.createRequest,
            escrowAddress,
            probeAmountWei,
          ],
        })
      : Promise.resolve([false, "Connect wallet to evaluate policy"] as const),
  ]);

  return {
    guardAddress,
    escrowAddress,
    supportsGuardController: supportsGuard,
    supportsRuntimeRBAC: supportsRbac,
    callerHasVerifiedRole: callerHasRole,
    maxSpendPerEscrow: maxSpend.toString(),
    whitelistedTargets,
    policyAllowed: policyCheck[0],
    policyReason: policyCheck[1],
  };
}

export function formatGovernanceRevert(error: unknown): string {
  try {
    const explained = explainError(error, {
      abi: AGENT_MART_GUARD_ABI,
    });
    if (explained.errorName && explained.errorName !== "Unknown") {
      return `${explained.errorName}: ${explained.message}`;
    }
    if (explained.message) return explained.message;
  } catch {
    // Fall back to standard message extraction below
  }

  if (error instanceof Error) {
    const firstLine = error.message.split("\n")[0];
    return firstLine.slice(0, 180);
  }
  return "Transaction rejected by Bloxchain GuardController";
}

export async function sendGovernedProbeTx(params: {
  walletClient: WalletClient;
  guardAddress: Address;
  chain: Chain;
  account: Address;
  selector?: Hex;
  amount: bigint;
  forceOnChainBroadcast?: boolean;
}): Promise<Hex> {
  const {
    walletClient,
    guardAddress,
    chain,
    account,
    selector = ESCROW_SELECTORS.createRequest,
    amount,
    forceOnChainBroadcast = false,
  } = params;

  return walletClient.writeContract({
    address: guardAddress,
    abi: AGENT_MART_GUARD_ABI,
    functionName: "executeGovernedProbe",
    args: [selector, amount],
    account,
    chain,
    // Explicit gas limit allows broadcasting intentional guardrail-rejection demos on-chain
    ...(forceOnChainBroadcast ? { gas: 250_000n } : {}),
  });
}
