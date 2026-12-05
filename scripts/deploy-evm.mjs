import { readFileSync, writeFileSync } from "node:fs";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseEther,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet, sepolia } from "viem/chains";
import { PrivateKey } from "@hashgraph/sdk";

function extractEvmHexKey(rawKey) {
  const cleaned = rawKey.trim();
  if (/^0x[0-9a-fA-F]{64}$/.test(cleaned)) return cleaned;
  if (/^[0-9a-fA-F]{64}$/.test(cleaned)) return `0x${cleaned}`;
  const pk = PrivateKey.fromString(cleaned);
  return `0x${pk.toStringRaw()}`;
}

function linkBytecode(bytecodeHex, linkReferences, deployedLibs) {
  let linked = bytecodeHex.replace(/^0x/, "");
  for (const fileRefs of Object.values(linkReferences)) {
    for (const [libName, positions] of Object.entries(fileRefs)) {
      const addr = deployedLibs[libName]?.replace(/^0x/, "").toLowerCase();
      if (!addr || addr.length !== 40) {
        throw new Error(`Missing linked address for library ${libName}`);
      }
      for (const { start, length } of positions) {
        const charStart = start * 2;
        const charLen = length * 2;
        linked =
          linked.slice(0, charStart) + addr + linked.slice(charStart + charLen);
      }
    }
  }
  return `0x${linked}`;
}

function loadArtifact(relPath) {
  return JSON.parse(readFileSync(`contracts/out/${relPath}`, "utf8"));
}

async function hasCode(publicClient, address) {
  if (!address) return false;
  const code = await publicClient.getCode({ address });
  return Boolean(code && code !== "0x");
}

async function main() {
  const rawKey =
    process.env.DEPLOYER_PRIVATE_KEY || process.env.HEDERA_CONCIERGE_PRIVATE_KEY;
  if (!rawKey) {
    throw new Error(
      "Set HEDERA_CONCIERGE_PRIVATE_KEY or DEPLOYER_PRIVATE_KEY in .env before deploying."
    );
  }

  const targetChain =
    process.env.DEPLOY_TARGET === "sepolia" ? sepolia : hederaTestnet;
  const rpcUrl =
    targetChain.id === sepolia.id
      ? process.env.NEXT_PUBLIC_EVM_RPC_URL ||
        "https://ethereum-sepolia-rpc.publicnode.com"
      : "https://testnet.hashio.io/api";

  const account = privateKeyToAccount(extractEvmHexKey(rawKey));
  const publicClient = createPublicClient({
    chain: targetChain,
    transport: http(rpcUrl, { timeout: 30_000 }),
  });
  const walletClient = createWalletClient({
    account,
    chain: targetChain,
    transport: http(rpcUrl, { timeout: 30_000 }),
  });

  console.log(`Deploying Agent Mart to ${targetChain.name} (${targetChain.id}) as ${account.address}...`);

  async function deployRaw(name, abi, bytecode, args = [], gas = 10_000_000n) {
    const hash = await walletClient.deployContract({
      abi,
      bytecode,
      args,
      gas,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success" || !receipt.contractAddress) {
      throw new Error(`Failed deploying ${name} (tx: ${hash})`);
    }
    console.log(`  [OK] ${name}: ${receipt.contractAddress}`);
    return receipt.contractAddress;
  }

  // Reuse already-deployed Hedera Testnet libraries/SBT if bytecode exists on-chain
  const presetHedera =
    targetChain.id === hederaTestnet.id
      ? {
          EngineBlox: "0x0b98218ae24d9bcfec7bf61f5a8029e173650ca9",
          GuardControllerDefinitions: "0xc4e91264175a4a9dba06ff5ccc8f39c7a34cc80f",
          RuntimeRBACDefinitions: "0xc83ba4bf1c488b2b8040e59011b4ebb55f103e0a",
        }
      : {};

  const engineArt = loadArtifact("EngineBlox.sol/EngineBlox.json");
  const engineAddr = (await hasCode(publicClient, presetHedera.EngineBlox))
    ? (console.log(`  [REUSE] EngineBlox: ${presetHedera.EngineBlox}`),
      presetHedera.EngineBlox)
    : await deployRaw("EngineBlox", engineArt.abi, engineArt.bytecode.object);

  const guardDefArt = loadArtifact(
    "GuardControllerDefinitions.sol/GuardControllerDefinitions.json"
  );
  const guardDefAddr = (await hasCode(
    publicClient,
    presetHedera.GuardControllerDefinitions
  ))
    ? (console.log(
        `  [REUSE] GuardControllerDefinitions: ${presetHedera.GuardControllerDefinitions}`
      ),
      presetHedera.GuardControllerDefinitions)
    : await deployRaw(
        "GuardControllerDefinitions",
        guardDefArt.abi,
        guardDefArt.bytecode.object
      );

  const rbacDefArt = loadArtifact(
    "RuntimeRBACDefinitions.sol/RuntimeRBACDefinitions.json"
  );
  const rbacDefAddr = (await hasCode(
    publicClient,
    presetHedera.RuntimeRBACDefinitions
  ))
    ? (console.log(
        `  [REUSE] RuntimeRBACDefinitions: ${presetHedera.RuntimeRBACDefinitions}`
      ),
      presetHedera.RuntimeRBACDefinitions)
    : await deployRaw(
        "RuntimeRBACDefinitions",
        rbacDefArt.abi,
        rbacDefArt.bytecode.object
      );

  const passArt = loadArtifact("VerifiedPass.sol/VerifiedPass.json");
  const passAddr = (await hasCode(publicClient, presetHedera.VerifiedPass))
    ? (console.log(`  [REUSE] VerifiedPass: ${presetHedera.VerifiedPass}`),
      presetHedera.VerifiedPass)
    : await deployRaw("VerifiedPass", passArt.abi, passArt.bytecode.object);

  const guardArt = loadArtifact("AgentMartGuard.sol/AgentMartGuard.json");
  const linkedGuardBytecode = linkBytecode(
    guardArt.bytecode.object,
    guardArt.bytecode.linkReferences,
    {
      EngineBlox: engineAddr,
      GuardControllerDefinitions: guardDefAddr,
      RuntimeRBACDefinitions: rbacDefAddr,
    }
  );

  const guardAddr = await deployRaw(
    "AgentMartGuard",
    guardArt.abi,
    linkedGuardBytecode,
    [passAddr, parseEther("5000")],
    12_000_000n
  );

  const initHash = await walletClient.writeContract({
    address: guardAddr,
    abi: guardArt.abi,
    functionName: "initialize",
    args: [
      account.address,
      "0xB0ADCa5700000000000000000000000000000001",
      "0x5Ec07e5700000000000000000000000000000002",
      86400n,
      "0x0000000000000000000000000000000000000000",
    ],
    gas: 12_000_000n,
  });
  const initReceipt = await publicClient.waitForTransactionReceipt({ hash: initHash });
  if (initReceipt.status !== "success") {
    throw new Error(`AgentMartGuard.initialize reverted (${initHash})`);
  }
  console.log(`  [OK] AgentMartGuard.initialize()`);

  const escrowArt = loadArtifact("AgentMartEscrow.sol/AgentMartEscrow.json");
  const escrowAddr = await deployRaw(
    "AgentMartEscrow",
    escrowArt.abi,
    escrowArt.bytecode.object,
    [passAddr, guardAddr],
    8_000_000n
  );

  const bindHash = await walletClient.writeContract({
    address: guardAddr,
    abi: guardArt.abi,
    functionName: "bindEscrow",
    args: [escrowAddr],
    gas: 10_000_000n,
  });
  const bindReceipt = await publicClient.waitForTransactionReceipt({ hash: bindHash });
  if (bindReceipt.status !== "success") {
    throw new Error(`AgentMartGuard.bindEscrow reverted (${bindHash})`);
  }
  console.log(`  [OK] AgentMartGuard.bindEscrow(${escrowAddr})`);

  let envText = readFileSync(".env", "utf8");
  const updates = {
    NEXT_PUBLIC_CHAIN_ID: String(targetChain.id),
    NEXT_PUBLIC_EVM_RPC_URL: rpcUrl,
    NEXT_PUBLIC_VERIFIED_PASS_ADDRESS: passAddr,
    NEXT_PUBLIC_BLOXCHAIN_GUARD_ADDRESS: guardAddr,
    NEXT_PUBLIC_AGENT_MART_ESCROW_ADDRESS: escrowAddr,
  };

  for (const [key, val] of Object.entries(updates)) {
    const pattern = new RegExp(`^${key}=.*$`, "m");
    if (pattern.test(envText)) {
      envText = envText.replace(pattern, `${key}=${val}`);
    } else {
      envText = `${envText.trimEnd()}\n${key}=${val}\n`;
    }
  }
  writeFileSync(".env", envText, "utf8");
  console.log("Updated .env with live contract addresses.");
}

main().catch((err) => {
  console.error("Deployment error:", err.message || err);
  process.exit(1);
});
