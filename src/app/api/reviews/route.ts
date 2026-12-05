import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveIdentity } from "@/lib/ens";
import { addAgentReview, computeAgentRating } from "@/lib/store";

const reviewBodySchema = z.object({
  agentId: z.string().trim().min(1).max(100),
  reviewerAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(600),
  satisfied: z.boolean(),
});

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const parsed = reviewBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid review payload", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const identity = await resolveIdentity(parsed.data.reviewerAddress);
    const updatedAgent = await addAgentReview(parsed.data.agentId, {
      reviewerAddress: parsed.data.reviewerAddress,
      reviewerEns: identity.ensName,
      rating: parsed.data.rating,
      comment: parsed.data.comment,
      satisfied: parsed.data.satisfied,
    });

    return NextResponse.json({
      agent: {
        ...updatedAgent,
        avgRating: computeAgentRating(updatedAgent),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save review" },
      { status: 400 }
    );
  }
}
