import { NextResponse } from "next/server";
import {
  legalErrorResponse,
  resolveLegalUser,
} from "@/lib/legal/server-context";
import { getAccountBillingSnapshot } from "@/lib/saas/billing";

export async function GET(request: Request) {
  try {
    const user = await resolveLegalUser(request);
    const snapshot = getAccountBillingSnapshot(user.accountId);
    return NextResponse.json(snapshot);
  } catch (err) {
    return legalErrorResponse(err);
  }
}
