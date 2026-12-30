import { NextResponse } from "next/server";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";
import { getPlatformOverview } from "@/lib/saas/billing";

export async function GET(request: Request) {
  try {
    await requireLegalPermission(request, "saas_platform", "manage");
    const overview = getPlatformOverview();
    return NextResponse.json({ audit: overview.recent_audit });
  } catch (err) {
    return legalErrorResponse(err);
  }
}
