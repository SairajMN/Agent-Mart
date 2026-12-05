import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveIdentity } from "@/lib/ens";
import { assertSafeExternalWebhookUrl } from "@/lib/security";
import {
  addRegisteredAgent,
  computeAgentRating,
  listAgents,
} from "@/lib/store";

const getAgentsQuerySchema = z.object({
  tag: z.string().trim().max(40).optional(),
  search: z.string().trim().max(120).optional(),
  builder: z.string().trim().max(100).optional(),
});

const githubUrlSchema = z
  .string()
  .trim()
  .url()
  .max(240)
  .refine(
    (u) => u.startsWith("https://github.com/") || u.startsWith("https://gitlab.com/"),
    "Repository URL must start with https://github.com/ or https://gitlab.com/"
  );

const registerAgentBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(400),
  builderAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  builderEns: z.string().trim().max(100).optional().default(""),
  hederaPayTo: z
    .string()
    .regex(/^0\.0\.\d+$/)
    .nullable()
    .optional()
    .default(null),
  deliveryMode: z
    .enum(["cloud", "github", "hybrid"])
    .optional()
    .default("cloud"),
  endpointUrl: z.string().trim().max(240).optional().default(""),
  githubUrl: githubUrlSchema.nullable().optional().default(null),
  localRunCommand: z.string().trim().max(180).nullable().optional().default(null),
  sampleInput: z.string().trim().max(400).optional().default(""),
  priceHbar: z.number().positive().max(10_000),
  tags: z.array(z.string().trim().min(1).max(24)).min(1).max(8),
  onChainId: z.number().int().positive().nullable().optional().default(null),
  txHash: z
    .string()
    .regex(/^0x[a-fA-F0-9]{64}$/)
    .nullable()
    .optional()
    .default(null),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = getAgentsQuerySchema.safeParse({
    tag: searchParams.get("tag") ?? undefined,
    search: searchParams.get("search") ?? undefined,
    builder: searchParams.get("builder") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid filter parameters", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let agents = await listAgents();
  if (parsed.data.tag) {
    const tagLower = parsed.data.tag.toLowerCase();
    agents = agents.filter((a) =>
      a.tags.some((t) => t.toLowerCase() === tagLower)
    );
  }
  if (parsed.data.builder) {
    const b = parsed.data.builder.toLowerCase();
    agents = agents.filter(
      (a) =>
        a.builderAddress.toLowerCase() === b ||
        a.builderEns.toLowerCase() === b
    );
  }
  if (parsed.data.search) {
    const q = parsed.data.search.toLowerCase();
    agents = agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.builderEns.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  const enriched = await Promise.all(
    agents.map(async (agent) => {
      const identity = await resolveIdentity(
        agent.builderEns || agent.builderAddress
      );
      return {
        ...agent,
        avgRating: computeAgentRating(agent),
        resolvedIdentity: identity,
      };
    })
  );

  return NextResponse.json({ agents: enriched });
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const parsed = registerAgentBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;

  if (
    (data.deliveryMode === "cloud" || data.deliveryMode === "hybrid") &&
    !data.endpointUrl
  ) {
    return NextResponse.json(
      { error: "HTTPS Endpoint URL is required for Cloud or Hybrid agents" },
      { status: 400 }
    );
  }

  if (
    (data.deliveryMode === "github" || data.deliveryMode === "hybrid") &&
    !data.githubUrl
  ) {
    return NextResponse.json(
      { error: "GitHub Repository URL is required for GitHub or Hybrid agents" },
      { status: 400 }
    );
  }

  if (data.endpointUrl) {
    try {
      await assertSafeExternalWebhookUrl(data.endpointUrl);
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Agent endpoint failed SSRF safety validation",
        },
        { status: 400 }
      );
    }
  }

  const identity = await resolveIdentity(
    data.builderEns || data.builderAddress
  );
  const subcontractCostHbar = Number((data.priceHbar * 0.8).toFixed(4));
  const inferenceCostHbar = Number((data.priceHbar * 0.02).toFixed(4));
  const slug = data.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  const created = await addRegisteredAgent({
    onChainId: data.onChainId,
    slug: `${slug}-${Date.now().toString(36).slice(-4)}`,
    name: data.name,
    description: data.description,
    builderAddress: data.builderAddress,
    builderEns: identity.ensName || data.builderEns,
    hederaPayTo: data.hederaPayTo,
    deliveryMode: data.deliveryMode,
    endpointUrl: data.endpointUrl || data.githubUrl || "",
    githubUrl: data.githubUrl,
    localRunCommand: data.localRunCommand,
    sampleInput: data.sampleInput || `Test ${data.name} with sample input`,
    isInternal: false,
    priceHbar: data.priceHbar,
    subcontractCostHbar,
    inferenceCostHbar,
    tags: data.tags,
    txHash: data.txHash,
  });

  return NextResponse.json(
    {
      agent: {
        ...created,
        avgRating: null,
        resolvedIdentity: identity,
      },
    },
    { status: 201 }
  );
}
