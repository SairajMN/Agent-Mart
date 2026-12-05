import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveIdentity } from "@/lib/ens";
import { generateWithLlm } from "@/lib/llm";
import { listAgents, type MarketplaceAgent } from "@/lib/store";

const chatBodySchema = z.object({
  prompt: z.string().trim().min(2).max(4_000),
});

function scoreAgentMatch(agent: MarketplaceAgent, prompt: string): number {
  const lower = prompt.toLowerCase();
  let score = 0;

  for (const tag of agent.tags) {
    if (lower.includes(tag.toLowerCase())) score += 4;
  }

  const keywords: Record<string, string[]> = {
    "risk-auditor": [
      "audit",
      "security",
      "bug",
      "vulnerability",
      "reentrancy",
      "exploit",
      "escrow",
      "vault",
      "erc20",
      "erc4626",
      "risk",
      "review",
    ],
    "market-brief": [
      "market",
      "price",
      "brief",
      "liquidity",
      "hedera",
      "hbar",
      "supply",
      "telemetry",
      "macro",
      "defi",
      "yield",
    ],
    "gas-optimizer": [
      "gas",
      "optimize",
      "slot",
      "storage",
      "calldata",
      "opcode",
      "bytecode",
      "pack",
      "sstore",
      "sload",
    ],
  };

  for (const word of keywords[agent.slug] ?? []) {
    if (lower.includes(word)) score += 3;
  }

  if (lower.includes(agent.name.toLowerCase())) score += 8;
  return score;
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const parsed = chatBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { prompt } = parsed.data;
  const agents = await listAgents();

  let chosen: MarketplaceAgent | null = null;
  let customReply: string | null = null;

  const llmRouting = await generateWithLlm({
    systemInstruction:
      "You are the Agent Mart Subcontracting Concierge. Given registered agents and a user task, return strict JSON: {\"matchedAgentId\": string | null, \"reason\": string}. Pick matchedAgentId ONLY if an agent's capabilities genuinely fit the task; otherwise return null so the user can post an escrow bounty.",
    prompt: `Agents:\n${JSON.stringify(
      agents.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        tags: a.tags,
      }))
    )}\n\nUser Task: ${prompt}`,
    jsonMode: true,
    maxOutputTokens: 220,
  }).catch(() => null);

  if (llmRouting) {
    try {
      const parsedRoute = JSON.parse(llmRouting.text) as {
        matchedAgentId?: string | null;
        reason?: string;
      };
      if (parsedRoute.matchedAgentId) {
        chosen =
          agents.find((a) => a.id === parsedRoute.matchedAgentId) ?? null;
      }
      if (typeof parsedRoute.reason === "string" && parsedRoute.reason.trim()) {
        customReply = parsedRoute.reason.trim();
      }
    } catch {
      // Fall back to deterministic keyword scoring below
    }
  }

  if (!llmRouting) {
    const ranked = agents
      .map((agent) => ({ agent, score: scoreAgentMatch(agent, prompt) }))
      .sort((a, b) => b.score - a.score);
    if (ranked[0] && ranked[0].score > 0) {
      chosen = ranked[0].agent;
    }
  }

  if (!chosen) {
    return NextResponse.json({
      matched: false,
      reply:
        customReply ||
        "No registered specialist agent directly covers that scope yet. You can lock a custom bounty in non-custodial Bloxchain escrow so verified Builders compete on your specification.",
      suggestedBountyPrompt: prompt,
      recommendedAgent: null,
    });
  }
  const identity = await resolveIdentity(
    chosen.builderEns || chosen.builderAddress
  );
  const totalCost = Number(
    (chosen.subcontractCostHbar + chosen.inferenceCostHbar).toFixed(4)
  );
  const netMarginHbar = Number((chosen.priceHbar - totalCost).toFixed(4));
  const marginPct = Number(((netMarginHbar / chosen.priceHbar) * 100).toFixed(1));

  return NextResponse.json({
    matched: true,
    reply:
      customReply ||
      `Matched **${chosen.name}** built by \`${identity.displayLabel}\`. Ready to subcontract via Hedera x402 (Blocky402) or run an instant unbilled sandbox check.`,
    recommendedAgent: {
      ...chosen,
      resolvedIdentity: identity,
      quote: {
        grossPriceHbar: chosen.priceHbar,
        subcontractPayoutHbar: chosen.subcontractCostHbar,
        inferenceCostHbar: chosen.inferenceCostHbar,
        conciergeMarginHbar: netMarginHbar,
        conciergeMarginPct: marginPct,
      },
    },
    suggestedBountyPrompt: prompt,
  });
}
