import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveIdentity } from "@/lib/ens";
import { assertSafeExternalWebhookUrl } from "@/lib/security";
import {
  addRequestSubmission,
  approveRequestWinner,
  cancelBountyRequest,
  createBountyRequest,
  declineRequestSubmission,
  getAgentByIdOrSlug,
  listRequests,
} from "@/lib/store";

const getRequestsQuerySchema = z.object({
  status: z.enum(["Open", "Submitted", "Completed", "Cancelled"]).optional(),
});

const briefSpecSchema = z
  .object({
    title: z.string().trim().min(3).max(140),
    summary: z.string().trim().min(6).max(1_200),
    inputsOutputs: z.string().trim().min(3).max(600),
    deliveryPreference: z.enum(["cloud", "github", "hybrid"]),
    acceptanceCriteria: z.string().trim().min(3).max(600),
  })
  .nullable()
  .optional()
  .default(null);

const requestMutationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    requesterAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    tokenSymbol: z.enum(["USDC", "ETH", "HBAR"]),
    tokenAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    amountFormatted: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,8})?$/)
      .refine((v) => Number(v) > 0, "Amount must be positive"),
    prompt: z.string().trim().min(8).max(2_000),
    briefSpec: briefSpecSchema,
    onChainId: z.number().int().positive().nullable().optional().default(null),
    escrowTxHash: z
      .string()
      .regex(/^0x[a-fA-F0-9]{64}$/)
      .nullable()
      .optional()
      .default(null),
  }),
  z.object({
    action: z.literal("submit"),
    requestId: z.string().trim().min(1).max(80),
    agentId: z.string().trim().max(100).optional().default(""),
    agentName: z.string().trim().max(100).optional().default(""),
    builderAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    deliveryMode: z
      .enum(["cloud", "github", "hybrid"])
      .optional()
      .default("hybrid"),
    endpointUrl: z.string().trim().max(240).optional().default(""),
    githubUrl: z.string().trim().url().max(240).nullable().optional().default(null),
    localRunCommand: z
      .string()
      .trim()
      .max(180)
      .nullable()
      .optional()
      .default(null),
    previewSummary: z.string().trim().min(6).max(800),
    sampleOutput: z
      .string()
      .trim()
      .max(2_000)
      .nullable()
      .optional()
      .default(null),
    txHash: z
      .string()
      .regex(/^0x[a-fA-F0-9]{64}$/)
      .nullable()
      .optional()
      .default(null),
  }),
  z.object({
    action: z.literal("approve"),
    requestId: z.string().trim().min(1).max(80),
    submissionIndex: z.number().int().min(0).max(500),
    requesterAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    rating: z.number().int().min(1).max(5).optional(),
    feedback: z.string().trim().max(500).optional(),
    settlementTxHash: z
      .string()
      .regex(/^0x[a-fA-F0-9]{64}$/)
      .nullable()
      .optional()
      .default(null),
  }),
  z.object({
    action: z.literal("decline"),
    requestId: z.string().trim().min(1).max(80),
    submissionIndex: z.number().int().min(0).max(500),
    requesterAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    feedback: z.string().trim().min(3).max(500),
    rating: z.number().int().min(1).max(5).optional(),
  }),
  z.object({
    action: z.literal("cancel"),
    requestId: z.string().trim().min(1).max(80),
    requesterAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    refundTxHash: z
      .string()
      .regex(/^0x[a-fA-F0-9]{64}$/)
      .nullable()
      .optional()
      .default(null),
  }),
]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = getRequestsQuerySchema.safeParse({
    status: searchParams.get("status") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid status filter", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let items = await listRequests();
  if (parsed.data.status) {
    items = items.filter((r) => r.status === parsed.data.status);
  }

  const enriched = await Promise.all(
    items.map(async (item) => {
      const reqIdentity = await resolveIdentity(
        item.requesterEns || item.requesterAddress
      );
      return {
        ...item,
        requesterIdentity: reqIdentity,
      };
    })
  );

  return NextResponse.json({ requests: enriched });
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const parsed = requestMutationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const body = parsed.data;

  try {
    if (body.action === "create") {
      const identity = await resolveIdentity(body.requesterAddress);
      const created = await createBountyRequest({
        onChainId: body.onChainId,
        requesterAddress: body.requesterAddress,
        requesterEns: identity.ensName,
        tokenSymbol: body.tokenSymbol,
        tokenAddress: body.tokenAddress,
        amountFormatted: body.amountFormatted,
        prompt: body.prompt,
        briefSpec: body.briefSpec,
        escrowTxHash: body.escrowTxHash,
      });
      return NextResponse.json({ request: created }, { status: 201 });
    }

    if (body.action === "submit") {
      const agent = body.agentId
        ? await getAgentByIdOrSlug(body.agentId)
        : null;
      const effectiveEndpoint = body.endpointUrl || agent?.endpointUrl || "";
      if (
        effectiveEndpoint &&
        !effectiveEndpoint.startsWith("/api/agents/")
      ) {
        await assertSafeExternalWebhookUrl(effectiveEndpoint);
      }

      const identity = await resolveIdentity(body.builderAddress);
      const updated = await addRequestSubmission(body.requestId, {
        agentId: agent?.id || body.agentId || `pitch-${Date.now().toString(36)}`,
        agentName: body.agentName || agent?.name || "Custom Builder Pitch",
        builderAddress: body.builderAddress,
        builderEns: identity.ensName || agent?.builderEns || "",
        deliveryMode: body.deliveryMode,
        endpointUrl: effectiveEndpoint || body.githubUrl || "https://github.com",
        githubUrl: body.githubUrl || agent?.githubUrl || null,
        localRunCommand:
          body.localRunCommand || agent?.localRunCommand || null,
        previewSummary: body.previewSummary,
        sampleOutput: body.sampleOutput,
        txHash: body.txHash,
      });
      return NextResponse.json({ request: updated });
    }

    if (body.action === "decline") {
      const updated = await declineRequestSubmission({
        requestId: body.requestId,
        submissionIndex: body.submissionIndex,
        requesterAddress: body.requesterAddress,
        feedback: body.feedback,
        rating: body.rating,
      });
      return NextResponse.json({ request: updated });
    }

    if (body.action === "cancel") {
      const updated = await cancelBountyRequest({
        requestId: body.requestId,
        requesterAddress: body.requesterAddress,
        refundTxHash: body.refundTxHash,
      });
      return NextResponse.json({ request: updated });
    }

    const updated = await approveRequestWinner({
      requestId: body.requestId,
      submissionIndex: body.submissionIndex,
      requesterAddress: body.requesterAddress,
      settlementTxHash: body.settlementTxHash,
      rating: body.rating,
      feedback: body.feedback,
    });
    return NextResponse.json({ request: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Request mutation failed" },
      { status: 400 }
    );
  }
}
