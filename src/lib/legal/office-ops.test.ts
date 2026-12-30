import { beforeEach, describe, expect, it } from "vitest";
import { generateClientFriendlySummary } from "./client-summary";
import {
  acceptProposalByToken,
  computeProposalTotalCents,
  convertProposalToOfficeRecords,
  createProposal,
  getOfficeOverview360,
  resetOfficeOpsStoreForTests,
} from "./office-ops";
import { DEMO_ACCOUNTS, getLegalStore, resetLegalStoreForTests } from "./store";

describe("WooJuris All-in-One Office Ops", () => {
  beforeEach(() => {
    resetLegalStoreForTests();
    resetOfficeOpsStoreForTests();
  });

  it("calcula total de proposta em centavos e converte 1-clique de forma idempotente", () => {
    const proposal = createProposal({
      accountId: DEMO_ACCOUNTS.WOOTECH_SC,
      actorUserId: "user-socio-1",
      clientName: "Maria Teste",
      clientEmail: "maria@example.com",
      practiceArea: "civel",
      title: "Ação revisional contratual",
      scopeSummary: "Atuação completa em 1º grau.",
      feeModel: "hibrido",
      upfrontCents: 100000,
      installmentCount: 3,
      installmentCents: 50000,
      successFeePercent: 15,
    });

    expect(computeProposalTotalCents(proposal)).toBe(250000);

    const accepted = acceptProposalByToken({
      token: proposal.public_token,
      acceptedByName: "Maria Teste",
    });
    expect(accepted?.status).toBe("aceita");

    const first = convertProposalToOfficeRecords({
      accountId: DEMO_ACCOUNTS.WOOTECH_SC,
      proposalId: proposal.id,
      actorUserId: "user-socio-1",
      actorRole: "partner_admin",
    });
    expect(first.alreadyConverted).toBe(false);
    expect(first.receivableId).toBeTruthy();

    const legal = getLegalStore();
    expect(legal.matters.some((m) => m.id === first.matterId)).toBe(true);
    expect(legal.contracts.some((c) => c.id === first.contractId)).toBe(true);
    expect(legal.receivables.some((r) => r.id === first.receivableId)).toBe(true);
    expect(legal.portalInvitations.some((p) => p.token === first.portalToken)).toBe(true);

    // Segunda chamada deve ser idempotente (sem duplicar pasta/contrato/parcelas)
    const second = convertProposalToOfficeRecords({
      accountId: DEMO_ACCOUNTS.WOOTECH_SC,
      proposalId: proposal.id,
      actorUserId: "user-socio-1",
      actorRole: "partner_admin",
    });
    expect(second.alreadyConverted).toBe(true);
    expect(second.matterId).toBe(first.matterId);
  });

  it("gera resumo simples ao cliente e omite detalhes técnicos em pasta sigilosa", () => {
    const normal = generateClientFriendlySummary({
      clientName: "João Silva",
      matterTitle: "Indenizatória",
      technicalText: "Autos conclusos para sentença.",
      isRestricted: false,
    });
    expect(normal.clientMessage).toContain("Olá, João!");
    expect(normal.clientMessage).toContain("sentença");
    expect(normal.requiresLawyerReview).toBe(true);

    const restricted = generateClientFriendlySummary({
      clientName: "João Silva",
      matterTitle: "Caso Reservado",
      technicalText: "Segredo de justiça: laudo confidencial.",
      isRestricted: true,
    });
    expect(restricted.clientMessage).not.toContain("laudo confidencial");
    expect(restricted.confidentialityWarning).toBeTruthy();
  });

  it("agrega corretamente indicadores na visão 360º do escritório", () => {
    const overview = getOfficeOverview360(DEMO_ACCOUNTS.WOOTECH_SC);
    expect(overview.summary.oabs_monitoradas).toBeGreaterThanOrEqual(1);
    expect(overview.summary.propostas_abertas).toBeGreaterThanOrEqual(1);
    expect(overview.summary.tickets_suporte_abertos).toBeGreaterThanOrEqual(1);
    expect(overview.onboarding.length).toBe(6);
  });
});
