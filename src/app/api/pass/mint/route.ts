import { NextResponse } from "next/server";
import { PrivateKey } from "@hashgraph/sdk";
import {
  createPublicClient,
  createWalletClient,
  http,
  verifyMessage,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet, sepolia } from "viem/chains";
import { z } from "zod";
import { CONTRACT_ADDRESSES, VERIFIED_PASS_ABI } from "@/lib/contracts";

const mintBodySchema = z.object({
  address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  message: z.string().min(10).max(500),
  signature: z.string().regex(/^0x[a-fA-F0-9]+$/),
});

function extractEvmHexKey(rawKey: string): Hex {
  const cleaned = rawKey.trim();
  if (/^0x[0-9a-fA-F]{64}$/.test(cleaned)) return cleaned as Hex;
  if (/^[0-9a-fA-F]{64}$/.test(cleaned)) return `0x${cleaned}` as Hex;
  const pk = PrivateKey.fromString(cleaned);
  return `0x${pk.toStringRaw()}` as Hex;
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const parsed = mintBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid signature payload", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const holder = parsed.data.address as Address;

  if (!parsed.data.message.toLowerCase().includes(holder.toLowerCase())) {
    return NextResponse.json(
      { error: "Signed message does not match wallet address" },
      { status: 400 }
    );
  }

  const validSig = await verifyMessage({
    address: holder,
    message: parsed.data.message,
    signature: parsed.data.signature as Hex,
  }).catch(() => false);

  if (!validSig) {
    return NextResponse.json(
      { error: "Wallet signature verification failed" },
      { status: 401 }
    );
  }

  const passAddress = CONTRACT_ADDRESSES.verifiedPass;
  const rawOperatorKey =
    process.env.DEPLOYER_PRIVATE_KEY || process.env.HEDERA_CONCIERGE_PRIVATE_KEY;

  if (!passAddress || !rawOperatorKey) {
    return NextResponse.json({
      mintedOnChain: false,
      txHash: null,
      tokenId: 1,
    });
  }

  const targetChain =
    process.env.NEXT_PUBLIC_CHAIN_ID === "11155111" ? sepolia : hederaTestnet;
  const rpcUrl =
    process.env.NEXT_PUBLIC_EVM_RPC_URL ||
    (targetChain.id === 296
      ? "https://testnet.hashio.io/api"
      : "https://ethereum-sepolia-rpc.publicnode.com");

  const publicClient = createPublicClient({
    chain: targetChain,
    transport: http(rpcUrl, { timeout: 20_000 }),
  });

  const existingBalance = await publicClient.readContract({
    address: passAddress,
    abi: VERIFIED_PASS_ABI,
    functionName: "balanceOf",
    args: [holder],
  });

  if (existingBalance > 0n) {
    const existingId = await publicClient.readContract({
      address: passAddress,
      abi: VERIFIED_PASS_ABI,
      functionName: "passOf",
      args: [holder],
    });
    return NextResponse.json({
      mintedOnChain: true,
      alreadyMinted: true,
      txHash: null,
      tokenId: Number(existingId),
    });
  }

  const relayerAccount = privateKeyToAccount(extractEvmHexKey(rawOperatorKey));
  const walletClient = createWalletClient({
    account: relayerAccount,
    chain: targetChain,
    transport: http(rpcUrl, { timeout: 20_000 }),
  });

  const txHash = await walletClient.writeContract({
    address: passAddress,
    abi: VERIFIED_PASS_ABI,
    functionName: "mintFor",
    args: [holder],
    gas: 400_000n,
  });

  await publicClient.waitForTransactionReceipt({ hash: txHash });

  const tokenId = await publicClient.readContract({
    address: passAddress,
    abi: VERIFIED_PASS_ABI,
    functionName: "passOf",
    args: [holder],
  });

  return NextResponse.json({
    mintedOnChain: true,
    txHash,
    tokenId: Number(tokenId),
  });
}
