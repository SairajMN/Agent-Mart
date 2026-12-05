import { NextResponse } from "next/server";
import { z } from "zod";
import { executeSeededAgent } from "@/lib/local-agents";
import { invokeExternalAgentSafe } from "@/lib/security";
import {
  getAgentByIdOrSlug,
  incrementSampleRuns,
} from "@/lib/store";

const slugParamSchema = z.object({
  slug: z.string().trim().min(1).max(100),
});

const runAgentBodySchema = z.object({
  prompt: z.string().trim().min(2).max(8_000),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rawParams = await context.params;
  const paramParsed = slugParamSchema.safeParse(rawParams);
  if (!paramParsed.success) {
    return NextResponse.json({ error: "Invalid agent identifier" }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const bodyParsed = runAgentBodySchema.safeParse(rawBody);
  if (!bodyParsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: bodyParsed.error.flatten() },
      { status: 400 }
    );
  }

  const agent = await getAgentByIdOrSlug(paramParsed.data.slug);
  if (!agent) {
    return NextResponse.json({ error: "Agent not found" }, { status: 404 });
  }

  try {
    await incrementSampleRuns(agent.id);

    if (agent.isInternal) {
      const res = await executeSeededAgent(agent.slug, bodyParsed.data.prompt);
      return NextResponse.json({
        mode: "sandbox-preview",
        agentId: agent.id,
        agentName: agent.name,
        output: res.output,
        metrics: res.metrics,
        latencyMs: res.latencyMs,
        txId: null,
      });
    }

    if (agent.deliveryMode === "github" && !agent.endpointUrl.startsWith("http")) {
      return NextResponse.json({
        mode: "sandbox-preview",
        agentId: agent.id,
        agentName: agent.name,
        output: `### Local GitHub Agent Preview\n- **Repository:** \`${agent.githubUrl}\`\n- **Quickstart:** \`${agent.localRunCommand || "git clone " + agent.githubUrl}\`\n- Hire this agent to unlock full setup instructions and verified release access.`,
        latencyMs: 12,
        txId: null,
      });
    }

    const externalRes = await invokeExternalAgentSafe(agent.endpointUrl, {
      prompt: bodyParsed.data.prompt,
      mode: "sandbox-preview",
    });

    return NextResponse.json({
      mode: "sandbox-preview",
      agentId: agent.id,
      agentName: agent.name,
      output: externalRes.output,
      latencyMs: externalRes.latencyMs,
      txId: null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Agent preview execution failed",
      },
      { status: 502 }
    );
  }
}
