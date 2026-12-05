import { NextResponse } from "next/server";
import { x402Client } from "@x402/core/client";
import {
  decodePaymentRequiredHeader,
  encodePaymentSignatureHeader,
} from "@x402/core/http";
import {
  createClientHederaSigner,
  ExactHederaScheme,
  PrivateKey,
} from "@x402/hedera";
import { z } from "zod";
import { getConciergeHederaConfig } from "@/lib/hedera";

const signBodySchema = z.object({
  paymentRequiredHeader: z.string().trim().min(16).max(16_384),
  payerAccountId: z.string().trim().regex(/^0\.0\.\d+$/),
  payerPrivateKey: z.string().trim().min(32).max(256),
});

function parseClientKey(raw: string): PrivateKey {
  const cleaned = raw.trim();
  if (cleaned.startsWith("0x") || cleaned.length === 64) {
    return PrivateKey.fromStringECDSA(cleaned.replace(/^0x/, ""));
  }
  return PrivateKey.fromString(cleaned);
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  const parsed = signBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { paymentRequiredHeader, payerAccountId, payerPrivateKey } = parsed.data;
  const { caipNetwork } = getConciergeHederaConfig();

  try {
    const paymentRequired = decodePaymentRequiredHeader(paymentRequiredHeader);
    const signer = createClientHederaSigner(
      payerAccountId,
      parseClientKey(payerPrivateKey),
      { network: caipNetwork }
    );

    const client = new x402Client()
      .setSpendControls({
        allowedAssets: [
          {
            network: caipNetwork,
            asset: "0.0.0",
            maxAmountPerPayment: "100000000000", // 1,000 HBAR safety cap in tinybars
          },
        ],
      })
      .register(caipNetwork, new ExactHederaScheme(signer));

    const payload = await client.createPaymentPayload(paymentRequired);
    const paymentSignatureHeader = encodePaymentSignatureHeader(payload);

    return NextResponse.json(
      { paymentSignatureHeader },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to construct signed x402 Hedera payload",
      },
      { status: 400 }
    );
  }
}
