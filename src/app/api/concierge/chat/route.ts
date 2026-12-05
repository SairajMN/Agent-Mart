import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveIdentity } from "@/lib/ens";
import { generateWithLlm } from "@/lib/llm";
import {
  computeAgentRating,
  listAgents,
  type DeveloperBriefSpec,
  type MarketplaceAgent,
} from "@/lib/store";

const historyTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4_000),
});

const chatBodySchema = z.object({
  prompt: z.string().trim().min(2).max(4_000),
  history: z.array(historyTurnSchema).max(12).optional().default([]),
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
      "vulnerability",
      "reentrancy",
      "exploit",
      "escrow",
      "vault",
      "erc20",
      "erc4626",
    ],
    "market-brief": [
      "crypto market",
      "hbar",
      "hedera",
      "gas price",
      "defi liquidity",
      "supply",
      "telemetry",
    ],
    "gas-optimizer": [
      "solidity gas",
      "slot packing",
      "calldata",
      "opcode",
      "bytecode",
      "sstore",
      "sload",
    ],
  };

  for (const word of keywords[agent.slug] ?? []) {
    if (lower.includes(word)) score += 4;
  }

  if (lower.includes(agent.name.toLowerCase())) score += 10;
  return score;
}

function buildFallbackBrief(
  prompt: string,
  history: Array<{ role: string; content: string }>
): { reply: string; draftBrief: DeveloperBriefSpec } {
  const combined = [...history.filter((h) => h.role === "user").map((h) => h.content), prompt].join(" ");
  const lower = combined.toLowerCase();

  const deliveryPreference =
    lower.includes("local") || lower.includes("docker") || lower.includes("cli")
      ? "github"
      : lower.includes("online") && !lower.includes("github")
        ? "cloud"
        : "hybrid";

  const shortTitle =
    prompt.length > 52 ? `${prompt.slice(0, 49).trim()}…` : prompt;

  const isFirstTurn = history.length === 0;
  const reply = isFirstTurn
    ? "This specialist agent doesn't exist in the directory yet. I've started drafting a **Developer Brief** on the right so builders can create and pitch it for you. Reply by voice or text with any extra details—such as target platforms/APIs, output format (CSV, JSON, webhook), and whether you want it hosted online or delivered as GitHub code—then set your price to publish it."
    : "Updated your **Developer Brief** with those details. Review the specification card, set the bounty reward you want to offer developers, and publish when ready.";

  return {
    reply,
    draftBrief: {
      title: `Custom Agent: ${shortTitle}`,
      summary: combined.slice(0, 360),
      inputsOutputs:
        "Input: User query / parameters → Output: Structured JSON or Markdown report with verified sources.",
      deliveryPreference,
      acceptanceCriteria:
        "Builder must attach a working interactive sample or GitHub repository and pass buyer review before escrow release.",
    },
  };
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

  const { prompt, history } = parsed.data;
  const agents = await listAgents();

  let chosen: MarketplaceAgent | null = null;
  let customReply: string | null = null;
  let draftBrief: DeveloperBriefSpec | null = null;

  const transcriptText = [
    ...history.map((h) => `${h.role.toUpperCase()}: ${h.content}`),
    `USER: ${prompt}`,
  ].join("\n");

  const llmDecision = await generateWithLlm({
    systemInstruction: `You are the Agent Mart Concierge & Spec Architect.
Given registered marketplace agents and the conversation so far, return STRICT JSON matching this exact shape:
{
  "matchedAgentId": string | null,
  "reply": string,
  "draftBrief": {
    "title": string,
    "summary": string,
    "inputsOutputs": string,
    "deliveryPreference": "cloud" | "github" | "hybrid",
    "acceptanceCriteria": string
  } | null
}
Rules:
1. Set matchedAgentId ONLY when a registered agent genuinely solves the user's domain (do NOT force-match a Solidity auditor or crypto market brief to a marketing/lead-gen/sales/general request).
2. When no agent matches (matchedAgentId = null), act as a sharp Product Spec Architect: tell the user clearly that no existing agent covers this yet, ask 1-2 short, practical follow-up questions (data sources, output format, online vs local GitHub delivery) if needed, and populate draftBrief synthesizing everything the user has shared across the conversation so developers can pitch and build it.`,
    prompt: `Registered Agents:\n${JSON.stringify(
      agents.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        tags: a.tags,
      }))
    )}\n\nConversation:\n${transcriptText}`,
    jsonMode: true,
    maxOutputTokens: 520,
  }).catch(() => null);

  if (llmDecision) {
    try {
      const parsedOut = JSON.parse(llmDecision.text) as {
        matchedAgentId?: string | null;
        reply?: string;
        draftBrief?: DeveloperBriefSpec | null;
      };
      if (parsedOut.matchedAgentId) {
        chosen =
          agents.find((a) => a.id === parsedOut.matchedAgentId) ?? null;
      }
      if (typeof parsedOut.reply === "string" && parsedOut.reply.trim()) {
        customReply = parsedOut.reply.trim();
      }
      if (
        !chosen &&
        parsedOut.draftBrief &&
        typeof parsedOut.draftBrief.title === "string"
      ) {
        draftBrief = {
          title: parsedOut.draftBrief.title,
          summary: parsedOut.draftBrief.summary || prompt,
          inputsOutputs:
            parsedOut.draftBrief.inputsOutputs ||
            "Structured input parameters → Verified JSON/Markdown output",
          deliveryPreference:
            parsedOut.draftBrief.deliveryPreference === "cloud" ||
            parsedOut.draftBrief.deliveryPreference === "github"
              ? parsedOut.draftBrief.deliveryPreference
              : "hybrid",
          acceptanceCriteria:
            parsedOut.draftBrief.acceptanceCriteria ||
            "Must pass interactive sample check and provide GitHub code or live endpoint.",
        };
      }
    } catch {
      // Fall back below
    }
  }

  if (!llmDecision && history.length === 0) {
    const ranked = agents
      .map((agent) => ({ agent, score: scoreAgentMatch(agent, prompt) }))
      .sort((a, b) => b.score - a.score);
    if (ranked[0] && ranked[0].score >= 4) {
      chosen = ranked[0].agent;
    }
  }

  if (!chosen) {
    const fallback = buildFallbackBrief(prompt, history);
    return NextResponse.json({
      matched: false,
      reply: customReply || fallback.reply,
      draftBrief: draftBrief || fallback.draftBrief,
      suggestedBountyPrompt: (draftBrief || fallback.draftBrief).summary,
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
      `Matched **${chosen.name}** by \`${identity.displayLabel}\`. Test a free sample first—only settle if satisfied.`,
    recommendedAgent: {
      ...chosen,
      avgRating: computeAgentRating(chosen),
      reviewCount: chosen.reviews.length,
      resolvedIdentity: identity,
      quote: {
        grossPriceHbar: chosen.priceHbar,
        subcontractPayoutHbar: chosen.subcontractCostHbar,
        inferenceCostHbar: chosen.inferenceCostHbar,
        conciergeMarginHbar: netMarginHbar,
        conciergeMarginPct: marginPct,
      },
    },
    draftBrief: null,
    suggestedBountyPrompt: prompt,
  });
}
