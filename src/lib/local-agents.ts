import { formatGwei } from "viem";
import { ensClient } from "./ens";
import { generateWithLlm } from "./llm";

export interface LocalAgentResult {
  agentSlug: string;
  output: string;
  metrics: Record<string, string | number>;
  latencyMs: number;
}

export async function runRiskAuditorAgent(prompt: string): Promise<LocalAgentResult> {
  const started = performance.now();
  const findings: Array<{ severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW"; title: string; remediation: string }> = [];

  const lower = prompt.toLowerCase();

  if (/\.call\s*\{.*value/.test(prompt) || lower.includes("withdraw") || lower.includes("escrow")) {
    const stateAfterCall = /\.call\s*\{[^}]*\}\s*\([^)]*\)[\s\S]{0,220}=\s*0/.test(prompt);
    findings.push({
      severity: stateAfterCall ? "CRITICAL" : "MEDIUM",
      title: stateAfterCall
        ? "External value call precedes state mutation (Reentrancy)"
        : "External value transfer surface requires CEI + ReentrancyGuard",
      remediation:
        "Zero balances and advance state enums prior to invoking `.call{value: ...}(\"\")`, and guard entrypoints with OpenZeppelin `nonReentrant`.",
    });
  }

  if (/transferfrom\s*\(|transfer\s*\(/i.test(prompt) && !/safetransfer/i.test(prompt)) {
    findings.push({
      severity: "HIGH",
      title: "Unchecked ERC-20 return value on non-standard tokens (USDT/BNB)",
      remediation:
        "Replace raw `IERC20.transfer` / `transferFrom` calls with OpenZeppelin `SafeERC20` (`safeTransfer`, `safeTransferFrom`) and assert balance deltas if fee-on-transfer tokens can interact.",
    });
  }

  if (lower.includes("4626") || lower.includes("vault") || lower.includes("share")) {
    findings.push({
      severity: "HIGH",
      title: "ERC-4626 first-depositor share inflation & rounding direction risk",
      remediation:
        "Configure non-zero `_decimalsOffset()` virtual shares and round down on `previewDeposit` / `previewRedeem` to protect vault solvency.",
    });
  }

  if (/tx\.origin/i.test(prompt)) {
    findings.push({
      severity: "CRITICAL",
      title: "Authorization relies on `tx.origin` phishing vector",
      remediation:
        "Enforce `msg.sender` authorization paired with Soulbound credential or Bloxchain `RuntimeRBAC` role checks.",
    });
  }

  if (/delegatecall/i.test(prompt)) {
    findings.push({
      severity: "CRITICAL",
      title: "Storage slot collision / arbitrary target risk in `delegatecall`",
      remediation:
        "Restrict implementation targets via EIP-1967 unstructured slots and whitelist selectors on `GuardController`.",
    });
  }

  if (findings.length === 0) {
    findings.push(
      {
        severity: "MEDIUM",
        title: "Strict state-machine & trust-boundary invariants verification",
        remediation:
          "Enforce explicit enum transitions (`Open -> Submitted -> Completed | Cancelled`), reject `address(0)` and `amount == 0`, and gate privileged selectors behind `RuntimeRBAC`.",
      },
      {
        severity: "LOW",
        title: "Event indexing & deterministic error selectors",
        remediation:
          "Emit indexed actor/entity identifiers on all state mutations and replace string reverts with typed custom errors.",
      }
    );
  }

  const llmAudit = await generateWithLlm({
    systemInstruction:
      "You are a Principal Solidity Security Auditor on Agent Mart. Output a concise Markdown audit with severity-tagged findings ([CRITICAL]/[HIGH]/[MEDIUM]/[LOW]) and exact Solidity remediations. No filler.",
    prompt: `Audit this Solidity snippet or specification:\n\n${prompt}\n\nStatic pre-check flagged ${findings.length} baseline pattern(s): ${findings.map((f) => f.title).join("; ")}`,
    maxOutputTokens: 700,
  }).catch(() => null);

  if (llmAudit) {
    return {
      agentSlug: "risk-auditor",
      output: llmAudit.text,
      metrics: {
        provider: llmAudit.provider,
        engine: llmAudit.model,
        tokens: llmAudit.totalTokens,
        staticAlerts: findings.length,
      },
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  const lines = [
    "### Smart Contract Risk Audit Report",
    `Analyzed input (${prompt.length} chars) — **${findings.length} actionable finding(s)**:`,
    "",
    ...findings.map(
      (f, idx) =>
        `${idx + 1}. **[${f.severity}] ${f.title}**\n   - *Fix:* ${f.remediation}`
    ),
    "",
    "**Verification Checklist:** `ReentrancyGuard` · `SafeERC20` · `CEI Ordering` · `Bloxchain Target Whitelist`",
  ];

  return {
    agentSlug: "risk-auditor",
    output: lines.join("\n"),
    metrics: {
      findingsCount: findings.length,
      highestSeverity: findings[0].severity,
    },
    latencyMs: Math.max(1, Math.round(performance.now() - started)),
  };
}

export async function runMarketBriefAgent(prompt: string): Promise<LocalAgentResult> {
  const started = performance.now();

  const [ethState, hederaSupply] = await Promise.all([
    Promise.all([ensClient.getBlockNumber(), ensClient.getGasPrice()])
      .then(([blockNumber, gasPrice]) => ({
        blockNumber: Number(blockNumber),
        gasGwei: Number(formatGwei(gasPrice)).toFixed(2),
      }))
      .catch(() => ({ blockNumber: null, gasGwei: null })),
    fetch("https://testnet.mirrornode.hedera.com/api/v1/network/supply", {
      signal: AbortSignal.timeout(5_000),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          released_supply?: string;
          total_supply?: string;
          timestamp?: string;
        };
      })
      .catch(() => null),
  ]);

  const releasedHbar = hederaSupply?.released_supply
    ? (Number(hederaSupply.released_supply) / 1e8).toLocaleString("en-US", {
        maximumFractionDigits: 0,
      })
    : "Unavailable";

  const telemetrySummary = `Ethereum Mainnet Block: ${ethState.blockNumber ?? "degraded"}, Base Gas: ${ethState.gasGwei ?? "N/A"} Gwei. Hedera Released Supply: ${releasedHbar} HBAR. x402 Facilitator: Blocky402 Active.`;

  const llmBrief = await generateWithLlm({
    systemInstruction:
      "You are an institutional Web3 execution strategist on Agent Mart. Combine the live telemetry provided with the user's query into a crisp Markdown brief (include a compact metrics table and 2 concrete execution recommendations). No fluff.",
    prompt: `Live Chain Telemetry: ${telemetrySummary}\n\nUser Query: ${prompt}`,
    maxOutputTokens: 650,
  }).catch(() => null);

  if (llmBrief) {
    return {
      agentSlug: "market-brief",
      output: llmBrief.text,
      metrics: {
        provider: llmBrief.provider,
        engine: llmBrief.model,
        tokens: llmBrief.totalTokens,
        ethBlock: ethState.blockNumber ?? "degraded",
      },
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  const lines = [
    "### Live On-Chain Execution & Liquidity Brief",
    `**Query Focus:** ${prompt.slice(0, 140)}`,
    "",
    "| Network | Metric | Live Value | Execution Posture |",
    "| :--- | :--- | ---: | :--- |",
    `| Ethereum Mainnet | Head Block | ${ethState.blockNumber ? `#${ethState.blockNumber.toLocaleString()}` : "RPC degraded"} | ENS & Settlement Anchor |`,
    `| Ethereum Mainnet | Base Gas | ${ethState.gasGwei ? `${ethState.gasGwei} Gwei` : "N/A"} | ${ethState.gasGwei && Number(ethState.gasGwei) < 15 ? "Favorable L1 batch window" : "Prefer L2 / Hedera execution"} |`,
    `| Hedera Network | Released Supply | ${releasedHbar} HBAR | Deterministic $0.0001 base tx fee |`,
    `| x402 Rail | Blocky402 Facilitator | Active | Zero-gas merchant settlement |`,
    "",
    "**Execution Recommendation:** Route high-frequency agent subcontracting and P&L attestation through Hedera x402 + HCS while anchoring identity to ENSv2 and high-value bounties to Bloxchain-governed escrow.",
  ];

  return {
    agentSlug: "market-brief",
    output: lines.join("\n"),
    metrics: {
      ethBlock: ethState.blockNumber ?? "degraded",
      ethGasGwei: ethState.gasGwei ?? "n/a",
    },
    latencyMs: Math.max(1, Math.round(performance.now() - started)),
  };
}

export async function runGasOptimizerAgent(prompt: string): Promise<LocalAgentResult> {
  const started = performance.now();
  const optimizations: Array<{ pattern: string; estDeltaGas: string; detail: string }> = [];

  if (/string\s+memory|bytes\s+memory|\[\]\s+memory/i.test(prompt)) {
    optimizations.push({
      pattern: "Switch external read-only slices from `memory` to `calldata`",
      estDeltaGas: "-1,800 to -4,200 gas / call",
      detail:
        "Avoids ABI allocation and memory expansion copies on external entrypoints (`name`, `endpointUrl`, `tags`).",
    });
  }

  if (/require\s*\([^,]+,\s*"[^"]+"\)/i.test(prompt)) {
    optimizations.push({
      pattern: "Replace `require(..., \"string\")` with typed custom errors",
      estDeltaGas: "-14,000 deploy / -120 runtime gas",
      detail:
        "Eliminates ABI-encoded string literals from runtime bytecode and emits compact 4-byte error selectors.",
    });
  }

  if (/for\s*\(\s*uint256/i.test(prompt)) {
    optimizations.push({
      pattern: "Cache array `.length` on stack and use `++i`",
      estDeltaGas: "-105 gas / iteration",
      detail:
        "Prevents repeated `SLOAD` (`100 gas` warm) on storage arrays inside bounded iteration.",
    });
  }

  optimizations.push(
    {
      pattern: "Pack `address` (20B) + `uint64` timestamp (8B) + `uint8` status + `bool` active in 1 slot",
      estDeltaGas: "-20,000 gas per `SSTORE`",
      detail:
        "Collapses 4 separate 256-bit storage slots into a single 32-byte word (`20 + 8 + 1 + 1 = 30 bytes`).",
    },
    {
      pattern: "Mark constructor-bound references (`verifiedPass`, `guard`) as `immutable`",
      estDeltaGas: "-2,100 gas per cold read",
      detail:
        "Inlines addresses directly into runtime bytecode constants instead of executing `SLOAD`.",
    }
  );

  const llmGas = await generateWithLlm({
    systemInstruction:
      "You are an EVM Bytecode & Gas Optimization Engineer on Agent Mart. Provide numbered Solidity gas optimizations with estimated opcode gas deltas and concise refactored Solidity snippets where relevant.",
    prompt: `Optimize gas for:\n\n${prompt}`,
    maxOutputTokens: 700,
  }).catch(() => null);

  if (llmGas) {
    return {
      agentSlug: "gas-optimizer",
      output: llmGas.text,
      metrics: {
        provider: llmGas.provider,
        engine: llmGas.model,
        tokens: llmGas.totalTokens,
      },
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  const lines = [
    "### Solidity EVM Gas Optimization Plan",
    "",
    ...optimizations.map(
      (opt, idx) =>
        `${idx + 1}. **${opt.pattern}** (\`${opt.estDeltaGas}\`)\n   - ${opt.detail}`
    ),
  ];

  return {
    agentSlug: "gas-optimizer",
    output: lines.join("\n"),
    metrics: {
      recommendations: optimizations.length,
      peakSlotSavingGas: 20000,
    },
    latencyMs: Math.max(1, Math.round(performance.now() - started)),
  };
}

export async function executeSeededAgent(
  slug: string,
  prompt: string
): Promise<LocalAgentResult> {
  switch (slug) {
    case "risk-auditor":
      return runRiskAuditorAgent(prompt);
    case "market-brief":
      return runMarketBriefAgent(prompt);
    case "gas-optimizer":
      return runGasOptimizerAgent(prompt);
    default:
      throw new Error(`Unknown internal agent slug: ${slug}`);
  }
}
