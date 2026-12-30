import { NextResponse } from "next/server";
import { getOfficeOverview360 } from "@/lib/legal/office-ops";
import {
  legalErrorResponse,
  resolveLegalUser,
} from "@/lib/legal/server-context";

export async function GET(request: Request) {
  try {
    const user = await resolveLegalUser(request);
    const overview = getOfficeOverview360(user.accountId);
    return NextResponse.json(overview);
  } catch (err) {
    return legalErrorResponse(err);
  }
}
