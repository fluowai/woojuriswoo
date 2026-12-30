import { NextResponse } from "next/server";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";
import {
  getPlatformOverview,
  updateTenantSubscriptionAdmin,
} from "@/lib/saas/billing";
import type { SubscriptionStatus } from "@/lib/saas/types";

export async function GET(request: Request) {
  try {
    await requireLegalPermission(request, "saas_platform", "manage");
    return NextResponse.json(getPlatformOverview());
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireLegalPermission(request, "saas_platform", "manage");
    const body = (await request.json()) as {
      account_id?: string;
      status?: SubscriptionStatus;
      plan_code?: string;
    };
    if (!body.account_id) {
      return NextResponse.json({ error: "Informe account_id." }, { status: 400 });
    }
    const subscription = updateTenantSubscriptionAdmin({
      actorUserId: user.userId,
      actorRole: user.legalRole,
      accountId: body.account_id,
      status: body.status,
      planCode: body.plan_code,
    });
    return NextResponse.json({ subscription });
  } catch (err) {
    if (err instanceof Error && !("status" in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return legalErrorResponse(err);
  }
}
