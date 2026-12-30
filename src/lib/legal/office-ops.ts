// ============================================================
// WooJuris All-in-One — Operações Unificadas do Escritório
//
// Conecta ponta a ponta:
//   Atendimento → Proposta/Fechamento (1-clique: Pasta + Contrato
//   + Parcelas + Portal) → Monitoramento DJEN/CNJ → Prazos →
//   Tarefas & Produtividade (pontos) → Suporte ao Cliente (SLA)
//   → Onboarding Guiado → Plano SaaS.
// ============================================================

import { randomBytes, randomUUID } from "node:crypto";
import { getAccountBillingSnapshot } from "@/lib/saas/billing";
import {
  fetchDjenPublications,
  getSaoPauloSyncWindow,
  type DjenNormalizedPublication,
  type DjenSyncOutcome,
} from "./djen";
import {
  appendAuditEvent,
  DEMO_ACCOUNTS,
  getLegalStore,
} from "./store";
import type {
  Installment,
  LegalCommunication,
  LegalContract,
  Matter,
  PracticeArea,
  PortalInvitation,
  Receivable,
} from "./types";

export interface OabMonitorRecord {
  id: string;
  account_id: string;
  lawyer_name: string;
  oab_number: string;
  oab_uf: string;
  is_active: boolean;
  last_synced_at: string | null;
  last_sync_status:
    | "nunca_sincronizado"
    | "ok"
    | "homologacao"
    | "geo_blocked"
    | "rate_limited"
    | "erro";
  last_sync_message: string | null;
  publications_found_total: number;
  created_at: string;
}

export interface DjenStoredPublication extends DjenNormalizedPublication {
  id: string;
  account_id: string;
  monitor_id: string | null;
  sent_to_communications: boolean;
  synced_at: string;
}

export type ProposalStatus =
  | "rascunho"
  | "enviada"
  | "aceita"
  | "convertida"
  | "recusada"
  | "expirada";

export interface LegalProposalRecord {
  id: string;
  account_id: string;
  public_token: string;
  client_name: string;
  client_email: string | null;
  client_phone: string | null;
  practice_area: PracticeArea;
  title: string;
  scope_summary: string;
  fee_model: "fixo" | "exito" | "hibrido" | "mensal";
  upfront_cents: number;
  installment_count: number;
  installment_cents: number;
  success_fee_percent: number;
  status: ProposalStatus;
  valid_until: string | null;
  accepted_at: string | null;
  accepted_by_name: string | null;
  converted_matter_id: string | null;
  converted_contract_id: string | null;
  converted_portal_token: string | null;
  converted_at: string | null;
  created_by_user_id: string;
  created_at: string;
}

export interface SupportTicketMessage {
  id: string;
  author_type: "cliente" | "equipe";
  author_name: string;
  body: string;
  created_at: string;
}

export interface LegalSupportTicket {
  id: string;
  account_id: string;
  matter_id: string | null;
  matter_title: string | null;
  client_name: string;
  subject: string;
  category: "andamento" | "documento" | "financeiro" | "audiencia" | "geral";
  channel: "portal" | "whatsapp" | "email" | "telefone";
  priority: "baixa" | "media" | "alta" | "urgente";
  status: "aberto" | "em_atendimento" | "aguardando_cliente" | "resolvido";
  assigned_user_name: string | null;
  sla_due_at: string;
  messages: SupportTicketMessage[];
  created_at: string;
  updated_at: string;
}

export interface OfficeProductivityTask {
  id: string;
  account_id: string;
  matter_id: string | null;
  title: string;
  category:
    | "atendimento"
    | "proposta"
    | "peticao"
    | "audiencia"
    | "protocolo"
    | "cobranca"
    | "suporte";
  status: "a_fazer" | "em_andamento" | "aguardando_cliente" | "concluida";
  priority: "baixa" | "media" | "alta" | "critica";
  productivity_points: number;
  assigned_name: string;
  due_date: string | null;
  completed_at: string | null;
}

export interface OnboardingChecklistItem {
  key: string;
  label: string;
  description: string;
  href: string;
  completed: boolean;
}

export interface OfficeOpsState {
  oabMonitors: OabMonitorRecord[];
  djenPublications: DjenStoredPublication[];
  proposals: LegalProposalRecord[];
  supportTickets: LegalSupportTicket[];
  productivityTasks: OfficeProductivityTask[];
  onboardingCompleted: Record<string, Set<string>>;
}

function addDaysIso(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function buildInitialOfficeOpsState(): OfficeOpsState {
  const acc = DEMO_ACCOUNTS.WOOTECH_SC;
  const now = new Date().toISOString();

  return {
    oabMonitors: [
      {
        id: "oab-mon-1",
        account_id: acc,
        lawyer_name: "Dra. Camila Nogueira",
        oab_number: "45812",
        oab_uf: "SC",
        is_active: true,
        last_synced_at: now,
        last_sync_status: "homologacao",
        last_sync_message: "Pronto para coleta oficial via DJEN/CNJ.",
        publications_found_total: 1,
        created_at: now,
      },
      {
        id: "oab-mon-2",
        account_id: acc,
        lawyer_name: "Dr. Rafael Almeida",
        oab_number: "51204",
        oab_uf: "SC",
        is_active: true,
        last_synced_at: null,
        last_sync_status: "nunca_sincronizado",
        last_sync_message: "Clique em Sincronizar para consultar o DJEN.",
        publications_found_total: 0,
        created_at: now,
      },
    ],
    djenPublications: [
      {
        id: "djen-pub-seed-1",
        account_id: acc,
        monitor_id: "oab-mon-1",
        externalId: "99001122",
        hash: "exemplo-seed-tjsc",
        cnjNumber: "5012345-67.2026.8.24.0023",
        tribunalSigla: "TJSC",
        orgaoJulgador: "2ª Vara Cível da Capital",
        communicationType: "Intimação",
        dataDisponibilizacao: addDaysIso(-1),
        dataPublicacaoEstimada: addDaysIso(0),
        inicioPrazoEstimado: addDaysIso(1),
        textoResumo:
          "Intimação para manifestação sobre o laudo pericial no prazo de 15 dias úteis.",
        textoCompleto:
          "Ficam as partes intimadas para que, no prazo de 15 (quinze) dias úteis, se manifestem sobre o laudo pericial apresentado nos autos.",
        certidaoUrl: "https://comunicaapi.pje.jus.br/api/v1/comunicacao/exemplo-seed-tjsc/certidao",
        requiresHumanValidation: true,
        sent_to_communications: false,
        synced_at: now,
      },
    ],
    proposals: [
      {
        id: "prop-demo-1",
        account_id: acc,
        public_token: "woojuris-prop-horizonte",
        client_name: "Construtora Horizonte Ltda",
        client_email: "juridico@horizonte.example",
        client_phone: "+5548999990001",
        practice_area: "empresarial",
        title: "Revisão e blindagem contratual de fornecedores",
        scope_summary:
          "Auditoria de 6 contratos estratégicos, renegociação de cláusulas de multa e acompanhamento consultivo por 3 meses.",
        fee_model: "hibrido",
        upfront_cents: 250000,
        installment_count: 3,
        installment_cents: 150000,
        success_fee_percent: 10,
        status: "aceita",
        valid_until: addDaysIso(10),
        accepted_at: now,
        accepted_by_name: "Marcos Oliveira (Diretor)",
        converted_matter_id: null,
        converted_contract_id: null,
        converted_portal_token: null,
        converted_at: null,
        created_by_user_id: "user-socio-1",
        created_at: now,
      },
      {
        id: "prop-demo-2",
        account_id: acc,
        public_token: "woojuris-prop-ana-souza",
        client_name: "Ana Paula Souza",
        client_email: "ana.souza@example.com",
        client_phone: "+5548999990002",
        practice_area: "trabalhista",
        title: "Reclamação trabalhista — verbas rescisórias e horas extras",
        scope_summary:
          "Análise de contracheques, elaboração de petição inicial, audiências e acompanhamento até sentença.",
        fee_model: "exito",
        upfront_cents: 0,
        installment_count: 1,
        installment_cents: 0,
        success_fee_percent: 30,
        status: "enviada",
        valid_until: addDaysIso(7),
        accepted_at: null,
        accepted_by_name: null,
        converted_matter_id: null,
        converted_contract_id: null,
        converted_portal_token: null,
        converted_at: null,
        created_by_user_id: "user-adv-1",
        created_at: now,
      },
    ],
    supportTickets: [
      {
        id: "tkt-demo-1",
        account_id: acc,
        matter_id: null,
        matter_title: "Ação Indenizatória · Porto Sul",
        client_name: "Carlos Eduardo Ferreira",
        subject: "Qual a previsão para a próxima audiência?",
        category: "audiencia",
        channel: "portal",
        priority: "alta",
        status: "aberto",
        assigned_user_name: "Dra. Camila Nogueira",
        sla_due_at: new Date(Date.now() + 6 * 3_600_000).toISOString(),
        messages: [
          {
            id: "msg-1",
            author_type: "cliente",
            author_name: "Carlos Eduardo Ferreira",
            body: "Bom dia! Recebi o aviso no portal e queria confirmar se a audiência será presencial ou por vídeo.",
            created_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
          },
        ],
        created_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
        updated_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      },
      {
        id: "tkt-demo-2",
        account_id: acc,
        matter_id: null,
        matter_title: "Consultivo Societário · Alfa Tech",
        client_name: "Alfa Tech S.A.",
        subject: "Segunda via do boleto da parcela 2/6",
        category: "financeiro",
        channel: "whatsapp",
        priority: "media",
        status: "em_atendimento",
        assigned_user_name: "Financeiro",
        sla_due_at: new Date(Date.now() + 14 * 3_600_000).toISOString(),
        messages: [
          {
            id: "msg-2",
            author_type: "cliente",
            author_name: "Beatriz (Alfa Tech)",
            body: "Olá, podem reenviar o Pix/boleto da parcela com vencimento esta semana?",
            created_at: new Date(Date.now() - 4 * 3_600_000).toISOString(),
          },
        ],
        created_at: new Date(Date.now() - 4 * 3_600_000).toISOString(),
        updated_at: new Date(Date.now() - 4 * 3_600_000).toISOString(),
      },
    ],
    productivityTasks: [
      {
        id: "otask-1",
        account_id: acc,
        matter_id: null,
        title: "Manifestar sobre laudo pericial (TJSC)",
        category: "peticao",
        status: "em_andamento",
        priority: "critica",
        productivity_points: 50,
        assigned_name: "Dra. Camila Nogueira",
        due_date: addDaysIso(2),
        completed_at: null,
      },
      {
        id: "otask-2",
        account_id: acc,
        matter_id: null,
        title: "Converter proposta aceita da Construtora Horizonte",
        category: "proposta",
        status: "a_fazer",
        priority: "alta",
        productivity_points: 30,
        assigned_name: "Dr. Rafael Almeida",
        due_date: addDaysIso(1),
        completed_at: null,
      },
      {
        id: "otask-3",
        account_id: acc,
        matter_id: null,
        title: "Responder dúvida de audiência no Portal",
        category: "suporte",
        status: "a_fazer",
        priority: "alta",
        productivity_points: 15,
        assigned_name: "Dra. Camila Nogueira",
        due_date: addDaysIso(0),
        completed_at: null,
      },
      {
        id: "otask-4",
        account_id: acc,
        matter_id: null,
        title: "Conciliar honorários recebidos via Pix",
        category: "cobranca",
        status: "concluida",
        priority: "media",
        productivity_points: 20,
        assigned_name: "Financeiro",
        due_date: addDaysIso(-1),
        completed_at: now,
      },
    ],
    onboardingCompleted: {
      [acc]: new Set(["oab_monitor", "office_profile"]),
    },
  };
}

const globalForOfficeOps = globalThis as typeof globalThis & {
  __woojurisOfficeOps?: OfficeOpsState;
};

export function getOfficeOpsStore(): OfficeOpsState {
  if (!globalForOfficeOps.__woojurisOfficeOps) {
    globalForOfficeOps.__woojurisOfficeOps = buildInitialOfficeOpsState();
  }
  return globalForOfficeOps.__woojurisOfficeOps;
}

export function resetOfficeOpsStoreForTests(): OfficeOpsState {
  globalForOfficeOps.__woojurisOfficeOps = buildInitialOfficeOpsState();
  return globalForOfficeOps.__woojurisOfficeOps;
}

export function computeProposalTotalCents(p: {
  upfront_cents: number;
  installment_count: number;
  installment_cents: number;
}): number {
  return (
    Math.max(0, Math.round(p.upfront_cents)) +
    Math.max(0, Math.round(p.installment_count)) *
      Math.max(0, Math.round(p.installment_cents))
  );
}

export function createProposal(params: {
  accountId: string;
  actorUserId: string;
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
  practiceArea: PracticeArea;
  title: string;
  scopeSummary: string;
  feeModel: LegalProposalRecord["fee_model"];
  upfrontCents: number;
  installmentCount: number;
  installmentCents: number;
  successFeePercent: number;
  validDays?: number;
}): LegalProposalRecord {
  const ops = getOfficeOpsStore();
  const record: LegalProposalRecord = {
    id: `prop-${randomUUID().slice(0, 8)}`,
    account_id: params.accountId,
    public_token: `prop-${randomBytes(8).toString("hex")}`,
    client_name: params.clientName.trim(),
    client_email: params.clientEmail?.trim() || null,
    client_phone: params.clientPhone?.trim() || null,
    practice_area: params.practiceArea,
    title: params.title.trim(),
    scope_summary: params.scopeSummary.trim(),
    fee_model: params.feeModel,
    upfront_cents: Math.max(0, Math.round(params.upfrontCents)),
    installment_count: Math.max(1, Math.min(60, Math.round(params.installmentCount || 1))),
    installment_cents: Math.max(0, Math.round(params.installmentCents)),
    success_fee_percent: Math.max(0, Math.min(100, Number(params.successFeePercent || 0))),
    status: "enviada",
    valid_until: addDaysIso(params.validDays ?? 7),
    accepted_at: null,
    accepted_by_name: null,
    converted_matter_id: null,
    converted_contract_id: null,
    converted_portal_token: null,
    converted_at: null,
    created_by_user_id: params.actorUserId,
    created_at: new Date().toISOString(),
  };
  ops.proposals.unshift(record);
  return record;
}

export function acceptProposalByToken(params: {
  token: string;
  acceptedByName: string;
}): LegalProposalRecord | null {
  const ops = getOfficeOpsStore();
  const proposal = ops.proposals.find((p) => p.public_token === params.token);
  if (!proposal) return null;
  if (proposal.status === "convertida" || proposal.status === "aceita") {
    return proposal;
  }
  proposal.status = "aceita";
  proposal.accepted_at = new Date().toISOString();
  proposal.accepted_by_name = params.acceptedByName.trim();
  return proposal;
}

/**
 * Conversão idempotente 1-clique:
 *   Proposta aceita -> Pasta Jurídica (`Matter`) + Contrato (`LegalContract`)
 *   + Contas a Receber / Parcelas (`Receivable`) + Convite do Portal do Cliente (`PortalInvitation`).
 */
export function convertProposalToOfficeRecords(params: {
  accountId: string;
  proposalId: string;
  actorUserId: string;
  actorRole: string;
}): {
  proposal: LegalProposalRecord;
  matterId: string;
  contractId: string;
  portalToken: string;
  receivableId: string | null;
  alreadyConverted: boolean;
} {
  const ops = getOfficeOpsStore();
  const legal = getLegalStore();
  const proposal = ops.proposals.find(
    (p) => p.id === params.proposalId && p.account_id === params.accountId,
  );
  if (!proposal) {
    throw new Error("Proposta não encontrada para este escritório.");
  }

  if (
    proposal.status === "convertida" &&
    proposal.converted_matter_id &&
    proposal.converted_contract_id
  ) {
    return {
      proposal,
      matterId: proposal.converted_matter_id,
      contractId: proposal.converted_contract_id,
      portalToken: proposal.converted_portal_token ?? "",
      receivableId: null,
      alreadyConverted: true,
    };
  }

  const now = new Date().toISOString();
  const matterId = `matter-prop-${proposal.id}`;
  const entityId = `entity-prop-${proposal.id}`;
  const contractId = `contract-prop-${proposal.id}`;
  const portalToken = `portal-${randomBytes(8).toString("hex")}`;
  const totalValueCents = computeProposalTotalCents(proposal);

  const matter: Matter = {
    id: matterId,
    account_id: params.accountId,
    code: `PASTA-${new Date().getFullYear()}-${String(legal.matters.length + 1).padStart(4, "0")}`,
    title: `${proposal.title} — ${proposal.client_name}`,
    matter_type: "consultoria",
    practice_area: proposal.practice_area,
    status: "ativo",
    priority: "alta",
    object_description: proposal.scope_summary,
    lead_lawyer_user_id: params.actorUserId,
    is_restricted: false,
    confidentiality_level: "interno",
    members: [
      {
        user_id: params.actorUserId,
        full_name: "Advogado responsável",
        member_role: "responsavel",
        can_view_strategy: true,
        is_active: true,
      },
    ],
    access_grants: [],
    parties: [
      {
        id: `party-${proposal.id}`,
        entity_id: entityId,
        entity_name: proposal.client_name,
        person_type: "PF",
        party_role: "cliente",
        is_primary: true,
        poa_registered: false,
      },
    ],
    checklists: [],
    closure_checklist_completed: false,
    accountability_completed: false,
    client_delivery_approved: false,
    retention_policy_years: 5,
    created_at: now,
    updated_at: now,
  };
  legal.matters.unshift(matter);

  const mappedFeeModel: LegalContract["fee_model"] =
    proposal.fee_model === "hibrido"
      ? "misto"
      : proposal.fee_model === "mensal"
        ? "recorrente"
        : proposal.fee_model;

  const contract: LegalContract = {
    id: contractId,
    account_id: params.accountId,
    matter_id: matterId,
    contract_number: `CTR-${new Date().getFullYear()}-${String(legal.contracts.length + 1).padStart(4, "0")}`,
    title: `Contrato de Honorários — ${proposal.client_name}`,
    contract_kind: "honorarios",
    scope_description: proposal.scope_summary,
    fee_model: mappedFeeModel,
    total_value_cents: totalValueCents,
    installments_count: proposal.installment_count,
    success_fee_percent: proposal.success_fee_percent || null,
    signature_method: "eletronica_simples",
    signature_provider: "manual",
    status: proposal.accepted_at ? "assinado" : "enviado",
    receivables_generated: totalValueCents > 0,
    signed_at: proposal.accepted_at,
    signers: [
      {
        name: proposal.client_name,
        email: proposal.client_email ?? "cliente@pendente.local",
        role: "Contratante",
        signed_at: proposal.accepted_at,
      },
    ],
    created_at: now,
  };
  legal.contracts.unshift(contract);

  let receivableId: string | null = null;
  if (totalValueCents > 0) {
    receivableId = `rec-prop-${proposal.id}`;
    const installments: Installment[] = [];
    let seq = 1;
    if (proposal.upfront_cents > 0) {
      installments.push({
        id: `inst-${proposal.id}-entry`,
        receivable_id: receivableId,
        installment_number: seq++,
        due_date: addDaysIso(3),
        amount_cents: proposal.upfront_cents,
        paid_cents: 0,
        status: "aberto",
        billing_provider: "pix_adapter",
        nfse_status: "nao_emitida",
      });
    }
    if (proposal.installment_cents > 0) {
      for (let i = 0; i < proposal.installment_count; i++) {
        installments.push({
          id: `inst-${proposal.id}-${i + 1}`,
          receivable_id: receivableId,
          installment_number: seq++,
          due_date: addDaysIso(30 * (i + 1)),
          amount_cents: proposal.installment_cents,
          paid_cents: 0,
          status: "aberto",
          billing_provider: "pix_adapter",
          nfse_status: "nao_emitida",
        });
      }
    }

    const ownFund = legal.fundAccounts.find(
      (f) => f.account_id === params.accountId && f.account_kind === "escritorio_propria",
    );
    const receivable: Receivable = {
      id: receivableId,
      account_id: params.accountId,
      matter_id: matterId,
      contract_id: contractId,
      fund_account_id: ownFund?.id ?? "fund-escritorio",
      revenue_class: "receita_propria",
      description: `Honorários — ${proposal.title}`,
      total_cents: totalValueCents,
      discount_cents: 0,
      paid_cents: 0,
      status: "aberto",
      competence_month: now.slice(0, 7),
      idempotency_key: `prop-convert-${proposal.id}`,
      installments,
    };
    legal.receivables.unshift(receivable);
  }

  const invitation: PortalInvitation = {
    id: `pinv-${proposal.id}`,
    account_id: params.accountId,
    matter_id: matterId,
    entity_id: entityId,
    entity_name: proposal.client_name,
    token: portalToken,
    scope_role: "cliente",
    is_revoked: false,
    expires_at: new Date(Date.now() + 90 * 86_400_000).toISOString(),
  };
  legal.portalInvitations.unshift(invitation);

  proposal.status = "convertida";
  proposal.converted_matter_id = matterId;
  proposal.converted_contract_id = contractId;
  proposal.converted_portal_token = portalToken;
  proposal.converted_at = now;

  appendAuditEvent({
    account_id: params.accountId,
    actor_user_id: params.actorUserId,
    actor_role: params.actorRole as never,
    operation: "proposal.converted_one_click",
    resource_type: "matters",
    resource_id: matterId,
    outcome: "allowed",
    reason: `Proposta ${proposal.id} convertida em pasta, contrato, financeiro e portal do cliente.`,
    correlation_id: `prop-${proposal.id}`,
  });

  return {
    proposal,
    matterId,
    contractId,
    portalToken,
    receivableId,
    alreadyConverted: false,
  };
}

export async function syncOabMonitorDjen(params: {
  accountId: string;
  monitorId: string;
  fetchImpl?: typeof fetch;
  useHomologationFallback?: boolean;
}): Promise<{ monitor: OabMonitorRecord; outcome: DjenSyncOutcome; pushedToInbox: number }> {
  const ops = getOfficeOpsStore();
  const legal = getLegalStore();
  const monitor = ops.oabMonitors.find(
    (m) => m.id === params.monitorId && m.account_id === params.accountId,
  );
  if (!monitor) {
    throw new Error("Monitoramento de OAB não encontrado.");
  }

  const window = getSaoPauloSyncWindow();
  const existingIds = new Set(
    ops.djenPublications
      .filter((p) => p.account_id === params.accountId)
      .map((p) => p.externalId),
  );

  const outcome = await fetchDjenPublications({
    numeroOab: monitor.oab_number,
    ufOab: monitor.oab_uf,
    dataDisponibilizacaoInicio: window.start,
    dataDisponibilizacaoFim: window.end,
    existingExternalIds: existingIds,
    fetchImpl: params.fetchImpl,
    useHomologationFallback: params.useHomologationFallback,
  });

  monitor.last_synced_at = new Date().toISOString();
  monitor.last_sync_status = outcome.status;
  monitor.last_sync_message = outcome.message;

  let pushedToInbox = 0;
  for (const item of outcome.items) {
    const stored: DjenStoredPublication = {
      ...item,
      id: `djen-${randomUUID().slice(0, 8)}`,
      account_id: params.accountId,
      monitor_id: monitor.id,
      sent_to_communications: true,
      synced_at: monitor.last_synced_at,
    };
    ops.djenPublications.unshift(stored);
    monitor.publications_found_total++;

    const comm: LegalCommunication = {
      id: `comm-djen-${stored.externalId}`,
      account_id: params.accountId,
      communication_kind: "intimacao",
      source_name: "djen",
      external_identifier: stored.externalId,
      dedup_hash: `djen:${stored.externalId}`,
      official_link: stored.certidaoUrl,
      available_date: stored.dataDisponibilizacao,
      publication_date: stored.dataPublicacaoEstimada,
      collected_at: stored.synced_at,
      received_out_of_order: false,
      queue_status: "nova",
      summary: `[DJEN ${stored.tribunalSigla}] ${stored.communicationType} — ${stored.cnjNumber ?? "sem CNJ"} (início estimado ${stored.inicioPrazoEstimado})`,
      content_excerpt: stored.textoResumo,
    };
    if (!legal.communications.some((c) => c.dedup_hash === comm.dedup_hash)) {
      legal.communications.unshift(comm);
      pushedToInbox++;
    }
  }

  return { monitor, outcome, pushedToInbox };
}

export function getOfficeOverview360(accountId: string) {
  const legal = getLegalStore();
  const ops = getOfficeOpsStore();
  const billing = getAccountBillingSnapshot(accountId);

  const intakes = legal.intakes.filter((i) => i.account_id === accountId);
  const matters = legal.matters.filter((m) => m.account_id === accountId);
  const cases = legal.cases.filter((c) => c.account_id === accountId);
  const comms = legal.communications.filter((c) => c.account_id === accountId);
  const deadlines = legal.deadlines.filter((d) => d.account_id === accountId);
  const receivables = legal.receivables.filter((r) => r.account_id === accountId);

  const proposals = ops.proposals.filter((p) => p.account_id === accountId);
  const tickets = ops.supportTickets.filter((t) => t.account_id === accountId);
  const tasks = ops.productivityTasks.filter((t) => t.account_id === accountId);
  const monitors = ops.oabMonitors.filter((m) => m.account_id === accountId);
  const pubs = ops.djenPublications.filter((p) => p.account_id === accountId);

  const totalOpenReceivablesCents = receivables.reduce(
    (sum, r) => sum + Math.max(0, r.total_cents - r.paid_cents),
    0,
  );
  const totalReceivedCents = receivables.reduce((sum, r) => sum + r.paid_cents, 0);
  const openProposalValueCents = proposals
    .filter((p) => p.status === "enviada" || p.status === "aceita")
    .reduce((sum, p) => sum + computeProposalTotalCents(p), 0);
  const completedPoints = tasks
    .filter((t) => t.status === "concluida")
    .reduce((sum, t) => sum + t.productivity_points, 0);
  const totalPoints = tasks.reduce((sum, t) => sum + t.productivity_points, 0);

  const onboarding: OnboardingChecklistItem[] = [
    {
      key: "office_profile",
      label: "Configurar perfil e equipe do escritório",
      description: "Defina unidades, papéis RBAC e barreira de sigilo.",
      href: "/team",
      completed: true,
    },
    {
      key: "whatsapp_channel",
      label: "Conectar canal WhatsApp / Triagem",
      description: "Ative atendimento unificado ligado ao funil jurídico.",
      href: "/channels",
      completed: intakes.length > 0,
    },
    {
      key: "oab_monitor",
      label: "Cadastrar OAB para monitoramento DJEN/CNJ",
      description: "Receba intimações diárias com cálculo CPC art. 224.",
      href: "/cases",
      completed: monitors.length > 0,
    },
    {
      key: "first_proposal",
      label: "Enviar 1ª proposta de honorários com link público",
      description: "Converta em pasta, contrato e parcelas em 1 clique.",
      href: "/propostas",
      completed: proposals.length > 0,
    },
    {
      key: "portal_support",
      label: "Ativar Portal e Suporte ao Cliente",
      description: "Reduza mensagens repetidas com transparência e SLA.",
      href: "/suporte",
      completed: tickets.length > 0,
    },
    {
      key: "billing_plan",
      label: "Revisar plano e gateway de assinatura",
      description: "Acompanhe trial, cotas e cobrança recorrente.",
      href: "/assinatura",
      completed: billing.subscription.status === "active",
    },
  ];

  return {
    summary: {
      leads_triagem: intakes.filter((i) => i.stage !== "convertido" && i.stage !== "arquivado").length,
      propostas_abertas: proposals.filter((p) => p.status === "enviada" || p.status === "aceita").length,
      propostas_valor_aberto_cents: openProposalValueCents,
      pastas_ativas: matters.filter((m) => m.status === "ativo").length,
      processos_monitorados: cases.length,
      oabs_monitoradas: monitors.filter((m) => m.is_active).length,
      publicacoes_djen_pendentes: pubs.filter((p) => !p.sent_to_communications).length,
      comunicacoes_novas: comms.filter((c) => c.queue_status === "nova" || c.queue_status === "em_revisao").length,
      prazos_pendentes_validacao: deadlines.filter((d) => d.status === "sugerido" || d.status === "em_revisao").length,
      prazos_confirmados: deadlines.filter((d) => d.status === "confirmado").length,
      tickets_suporte_abertos: tickets.filter((t) => t.status !== "resolvido").length,
      tarefas_abertas: tasks.filter((t) => t.status !== "concluida").length,
      pontos_produtividade_concluidos: completedPoints,
      pontos_produtividade_totais: totalPoints,
      financeiro_receber_cents: totalOpenReceivablesCents,
      financeiro_recebido_cents: totalReceivedCents,
    },
    billing: {
      plan_name: billing.plan.name,
      plan_code: billing.plan.code,
      status: billing.subscription.status,
      trial_days_left: billing.trial_days_left,
      accessible: billing.accessible,
      quotas: billing.quotas,
    },
    onboarding,
    highlights: {
      recent_proposals: proposals.slice(0, 4),
      urgent_tickets: tickets.filter((t) => t.status !== "resolvido").slice(0, 4),
      recent_djen: pubs.slice(0, 4),
      next_tasks: tasks.filter((t) => t.status !== "concluida").slice(0, 5),
    },
  };
}
