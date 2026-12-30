import { NextResponse } from "next/server";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";
import { getPlatformOverview, upsertSaasPlanAdmin } from "@/lib/saas/billing";

export async function GET(request: Request) {
  try {
    await requireLegalPermission(request, "saas_platform", "read");
    const overview = getPlatformOverview();
    return NextResponse.json({ plans: overview.plans });
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireLegalPermission(request, "saas_platform", "manage");
    const body = (await request.json()) as {
      code?: string;
      name?: string;
      description?: string;
      price_cents?: number;
      trial_days?: number;
      max_users?: number;
      max_cases?: number;
      max_oab_monitors?: number;
      is_active?: boolean;
    };
    if (!body.code) {
      return NextResponse.json({ error: "Informe code do plano." }, { status: 400 });
    }
    const plan = upsertSaasPlanAdmin({
      actorUserId: user.userId,
      actorRole: user.legalRole,
      code: body.code,
      patch: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.price_cents !== undefined ? { price_cents: Math.max(0, Math.round(body.price_cents)) } : {}),
        ...(body.trial_days !== undefined ? { trial_days: Math.max(0, Math.round(body.trial_days)) } : {}),
        ...(body.max_users !== undefined ? { max_users: Math.round(body.max_users) } : {}),
        ...(body.max_cases !== undefined ? { max_cases: Math.round(body.max_cases) } : {}),
        ...(body.max_oab_monitors !== undefined ? { max_oab_monitors: Math.round(body.max_oab_monitors) } : {}),
        ...(body.is_active !== undefined ? { is_active: Boolean(body.is_active) } : {}),
      },
    });
    return NextResponse.json({ plan });
  } catch (err) {
    if (err instanceof Error && !("status" in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return legalErrorResponse(err);
  }
}
