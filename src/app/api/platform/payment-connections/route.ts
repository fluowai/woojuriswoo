import { NextResponse } from "next/server";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";
import {
  getPlatformOverview,
  upsertPlatformPaymentConnection,
} from "@/lib/saas/billing";
import {
  PAYMENT_PROVIDERS,
  type PaymentEnvironment,
  type PaymentProvider,
} from "@/lib/saas/types";

export async function GET(request: Request) {
  try {
    await requireLegalPermission(request, "saas_platform", "manage");
    const overview = getPlatformOverview();
    return NextResponse.json({
      payment_connections: overview.payment_connections,
    });
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireLegalPermission(request, "saas_platform", "manage");
    const body = (await request.json()) as {
      provider?: string;
      environment?: PaymentEnvironment;
      credentials?: Record<string, string>;
    };
    const provider = String(body.provider ?? "") as PaymentProvider;
    if (!(PAYMENT_PROVIDERS as readonly string[]).includes(provider)) {
      return NextResponse.json(
        { error: "Provedor de pagamento inválido." },
        { status: 400 },
      );
    }
    const environment: PaymentEnvironment =
      body.environment === "production" ? "production" : "sandbox";

    upsertPlatformPaymentConnection({
      actorUserId: user.userId,
      actorRole: user.legalRole,
      provider,
      environment,
      credentials: body.credentials ?? {},
    });

    const overview = getPlatformOverview();
    return NextResponse.json({
      saved: true,
      payment_connections: overview.payment_connections,
    });
  } catch (err) {
    if (err instanceof Error && !("status" in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return legalErrorResponse(err);
  }
}
