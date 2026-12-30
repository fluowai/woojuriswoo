import { NextResponse } from "next/server";
import { processBillingWebhook } from "@/lib/saas/billing";
import { PAYMENT_PROVIDERS, type PaymentProvider } from "@/lib/saas/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider: rawProvider } = await context.params;
  if (!(PAYMENT_PROVIDERS as readonly string[]).includes(rawProvider)) {
    return NextResponse.json(
      { error: "Provedor de webhook inválido." },
      { status: 404 },
    );
  }

  const rawBody = await request.text();
  const result = processBillingWebhook({
    provider: rawProvider as PaymentProvider,
    rawBody,
    headers: request.headers,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    received: true,
    idempotent_duplicate: result.idempotentDuplicate,
    settled: result.settled,
    checkout_id: result.checkoutId,
  });
}
