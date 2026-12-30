import { NextResponse } from "next/server";
import {
  computeProposalTotalCents,
  convertProposalToOfficeRecords,
  createProposal,
  getOfficeOpsStore,
  type LegalProposalRecord,
} from "@/lib/legal/office-ops";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";
import { PRACTICE_AREAS, type PracticeArea } from "@/lib/legal/types";

export async function GET(request: Request) {
  try {
    const user = await requireLegalPermission(request, "contracts", "read");
    const ops = getOfficeOpsStore();
    const proposals = ops.proposals
      .filter((p) => p.account_id === user.accountId)
      .map((p) => ({
        ...p,
        total_cents: computeProposalTotalCents(p),
      }));
    return NextResponse.json({ proposals });
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireLegalPermission(request, "contracts", "write");
    const body = (await request.json()) as {
      client_name?: string;
      client_email?: string;
      client_phone?: string;
      practice_area?: string;
      title?: string;
      scope_summary?: string;
      fee_model?: LegalProposalRecord["fee_model"];
      upfront_cents?: number;
      installment_count?: number;
      installment_cents?: number;
      success_fee_percent?: number;
      valid_days?: number;
    };

    if (!body.client_name?.trim() || !body.title?.trim() || !body.scope_summary?.trim()) {
      return NextResponse.json(
        { error: "Informe cliente, título e escopo da proposta." },
        { status: 400 },
      );
    }

    const practiceArea = (PRACTICE_AREAS as readonly string[]).includes(
      body.practice_area ?? "",
    )
      ? (body.practice_area as PracticeArea)
      : "civel";

    const proposal = createProposal({
      accountId: user.accountId,
      actorUserId: user.userId,
      clientName: body.client_name,
      clientEmail: body.client_email,
      clientPhone: body.client_phone,
      practiceArea,
      title: body.title,
      scopeSummary: body.scope_summary,
      feeModel: body.fee_model ?? "fixo",
      upfrontCents: Number(body.upfront_cents ?? 0),
      installmentCount: Number(body.installment_count ?? 1),
      installmentCents: Number(body.installment_cents ?? 0),
      successFeePercent: Number(body.success_fee_percent ?? 0),
      validDays: body.valid_days ? Number(body.valid_days) : 7,
    });

    return NextResponse.json(
      { proposal: { ...proposal, total_cents: computeProposalTotalCents(proposal) } },
      { status: 201 },
    );
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireLegalPermission(request, "contracts", "write");
    const body = (await request.json()) as {
      action?: "convert" | "decline" | "mark_accepted";
      proposal_id?: string;
      accepted_by_name?: string;
    };

    if (!body.proposal_id) {
      return NextResponse.json({ error: "Informe proposal_id." }, { status: 400 });
    }

    const ops = getOfficeOpsStore();
    const proposal = ops.proposals.find(
      (p) => p.id === body.proposal_id && p.account_id === user.accountId,
    );
    if (!proposal) {
      return NextResponse.json({ error: "Proposta não encontrada." }, { status: 404 });
    }

    if (body.action === "convert") {
      const converted = convertProposalToOfficeRecords({
        accountId: user.accountId,
        proposalId: proposal.id,
        actorUserId: user.userId,
        actorRole: user.legalRole,
      });
      return NextResponse.json(converted);
    }

    if (body.action === "decline") {
      proposal.status = "recusada";
      return NextResponse.json({ proposal });
    }

    if (body.action === "mark_accepted") {
      proposal.status = "aceita";
      proposal.accepted_at = new Date().toISOString();
      proposal.accepted_by_name = body.accepted_by_name?.trim() || proposal.client_name;
      return NextResponse.json({ proposal });
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && !("status" in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return legalErrorResponse(err);
  }
}
