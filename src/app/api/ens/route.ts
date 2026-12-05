import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveIdentity } from "@/lib/ens";

const querySchema = z.object({
  q: z.string().trim().min(1).max(120),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({ q: searchParams.get("q") ?? "" });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameter", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const identity = await resolveIdentity(parsed.data.q);
  return NextResponse.json({ identity });
}
