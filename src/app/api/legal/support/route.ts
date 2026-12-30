import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  getOfficeOpsStore,
  type LegalSupportTicket,
} from "@/lib/legal/office-ops";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";

const SLA_HOURS_BY_PRIORITY: Record<LegalSupportTicket["priority"], number> = {
  urgente: 2,
  alta: 6,
  media: 24,
  baixa: 48,
};

export async function GET(request: Request) {
  try {
    const user = await requireLegalPermission(request, "portal_admin", "read");
    const ops = getOfficeOpsStore();
    const tickets = ops.supportTickets.filter(
      (t) => t.account_id === user.accountId,
    );
    return NextResponse.json({ tickets });
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireLegalPermission(request, "portal_admin", "write");
    const body = (await request.json()) as {
      client_name?: string;
      matter_title?: string;
      subject?: string;
      message?: string;
      category?: LegalSupportTicket["category"];
      channel?: LegalSupportTicket["channel"];
      priority?: LegalSupportTicket["priority"];
    };
    if (!body.client_name?.trim() || !body.subject?.trim() || !body.message?.trim()) {
      return NextResponse.json(
        { error: "Informe cliente, assunto e mensagem inicial." },
        { status: 400 },
      );
    }
    const priority = body.priority ?? "media";
    const now = new Date();
    const slaDue = new Date(
      now.getTime() + SLA_HOURS_BY_PRIORITY[priority] * 3_600_000,
    ).toISOString();

    const ticket: LegalSupportTicket = {
      id: `tkt-${randomUUID().slice(0, 8)}`,
      account_id: user.accountId,
      matter_id: null,
      matter_title: body.matter_title?.trim() || null,
      client_name: body.client_name.trim(),
      subject: body.subject.trim(),
      category: body.category ?? "geral",
      channel: body.channel ?? "portal",
      priority,
      status: "aberto",
      assigned_user_name: user.fullName,
      sla_due_at: slaDue,
      messages: [
        {
          id: `msg-${randomUUID().slice(0, 8)}`,
          author_type: "cliente",
          author_name: body.client_name.trim(),
          body: body.message.trim(),
          created_at: now.toISOString(),
        },
      ],
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    };
    getOfficeOpsStore().supportTickets.unshift(ticket);
    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireLegalPermission(request, "portal_admin", "write");
    const body = (await request.json()) as {
      ticket_id?: string;
      status?: LegalSupportTicket["status"];
      reply?: string;
    };
    if (!body.ticket_id) {
      return NextResponse.json({ error: "Informe ticket_id." }, { status: 400 });
    }
    const ticket = getOfficeOpsStore().supportTickets.find(
      (t) => t.id === body.ticket_id && t.account_id === user.accountId,
    );
    if (!ticket) {
      return NextResponse.json({ error: "Chamado não encontrado." }, { status: 404 });
    }
    const now = new Date().toISOString();
    if (body.reply?.trim()) {
      ticket.messages.push({
        id: `msg-${randomUUID().slice(0, 8)}`,
        author_type: "equipe",
        author_name: user.fullName,
        body: body.reply.trim(),
        created_at: now,
      });
      if (!body.status && ticket.status === "aberto") {
        ticket.status = "em_atendimento";
      }
    }
    if (body.status) {
      ticket.status = body.status;
    }
    ticket.updated_at = now;
    return NextResponse.json({ ticket });
  } catch (err) {
    return legalErrorResponse(err);
  }
}
