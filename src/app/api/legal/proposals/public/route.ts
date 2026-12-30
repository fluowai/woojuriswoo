import { NextResponse } from "next/server";
import {
  acceptProposalByToken,
  computeProposalTotalCents,
  getOfficeOpsStore,
} from "@/lib/legal/office-ops";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim();
  if (!token) {
    return NextResponse.json({ error: "Token obrigatório." }, { status: 400 });
  }
  const ops = getOfficeOpsStore();
  const proposal = ops.proposals.find((p) => p.public_token === token);
  if (!proposal) {
    return NextResponse.json({ error: "Proposta não encontrada." }, { status: 404 });
  }
  // Exposição mínima para o cliente — sem account_id nem IDs internos
  return NextResponse.json({
    proposal: {
      client_name: proposal.client_name,
      practice_area: proposal.practice_area,
      title: proposal.title,
      scope_summary: proposal.scope_summary,
      fee_model: proposal.fee_model,
      upfront_cents: proposal.upfront_cents,
      installment_count: proposal.installment_count,
      installment_cents: proposal.installment_cents,
      success_fee_percent: proposal.success_fee_percent,
      total_cents: computeProposalTotalCents(proposal),
      status: proposal.status,
      valid_until: proposal.valid_until,
      accepted_at: proposal.accepted_at,
      accepted_by_name: proposal.accepted_by_name,
    },
  });
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    token?: string;
    accepted_by_name?: string;
  };
  const token = String(body.token ?? "").trim();
  const name = String(body.accepted_by_name ?? "").trim();
  if (!token || name.length < 3) {
    return NextResponse.json(
      { error: "Informe token e nome completo para registrar o aceite." },
      { status: 400 },
    );
  }
  const updated = acceptProposalByToken({ token, acceptedByName: name });
  if (!updated) {
    return NextResponse.json({ error: "Proposta não encontrada." }, { status: 404 });
  }
  return NextResponse.json({
    accepted: true,
    status: updated.status,
    accepted_at: updated.accepted_at,
    accepted_by_name: updated.accepted_by_name,
  });
}
