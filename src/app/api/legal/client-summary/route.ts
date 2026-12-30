import { NextResponse } from "next/server";
import { generateClientFriendlySummary } from "@/lib/legal/client-summary";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";

export async function POST(request: Request) {
  try {
    await requireLegalPermission(request, "communications", "read");
    const body = (await request.json()) as {
      client_name?: string;
      matter_title?: string;
      technical_text?: string;
      is_restricted?: boolean;
    };
    if (!body.technical_text?.trim()) {
      return NextResponse.json(
        { error: "Informe technical_text para gerar o resumo." },
        { status: 400 },
      );
    }
    const summary = generateClientFriendlySummary({
      clientName: body.client_name ?? "Cliente",
      matterTitle: body.matter_title ?? "seu processo",
      technicalText: body.technical_text,
      isRestricted: Boolean(body.is_restricted),
    });
    return NextResponse.json(summary);
  } catch (err) {
    return legalErrorResponse(err);
  }
}
