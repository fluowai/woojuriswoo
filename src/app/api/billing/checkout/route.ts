import { NextResponse } from "next/server";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";
import { startBillingCheckout } from "@/lib/saas/billing";
import { PAYMENT_PROVIDERS, type PaymentProvider } from "@/lib/saas/types";

export async function POST(request: Request) {
  try {
    const user = await requireLegalPermission(
      request,
      "office_settings",
      "manage",
    );
    const body = (await request.json()) as {
      plan_code?: string;
      provider?: string;
    };

    const planCode = String(body.plan_code ?? "").trim();
    const provider = String(body.provider ?? "mercadopago").trim() as PaymentProvider;

    if (!planCode) {
      return NextResponse.json(
        { error: "Informe o código do plano desejado." },
        { status: 400 },
      );
    }
    if (!(PAYMENT_PROVIDERS as readonly string[]).includes(provider)) {
      return NextResponse.json(
        { error: `Provedor de pagamento não suportado: ${provider}.` },
        { status: 400 },
      );
    }

    const origin = new URL(request.url).origin;
    const checkout = await startBillingCheckout({
      accountId: user.accountId,
      accountName: user.fullName || "Escritório",
      customerEmail: user.email || "financeiro@escritorio.local",
      actorUserId: user.userId,
      actorRole: user.legalRole,
      planCode,
      provider,
      appBaseUrl: process.env.NEXT_PUBLIC_APP_URL || origin,
    });

    return NextResponse.json({ checkout }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && !("status" in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return legalErrorResponse(err);
  }
}
