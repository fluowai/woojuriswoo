// ============================================================
// WooJuris SaaS — Catálogo de Planos Jurídicos e Entitlements
//
// Precificação ancorada no benchmark do mercado brasileiro (dez/2026):
// Projuris ADV (R$ 79/mês solo), CaseHub (R$ 169,90/mês ilimitado),
// ADVBOX (R$ 220+/mês), EasyJur (R$ 229+/mês), Astrea Up (R$ 249/mês).
// ============================================================

import type {
  AccountSubscription,
  LegalSaasModule,
  SaasPlan,
  TenantUsageSnapshot,
} from "./types";

export const DEFAULT_LEGAL_PLANS: readonly SaasPlan[] = [
  {
    id: "plan-solo",
    code: "solo",
    name: "Solo",
    description:
      "Para advogado autônomo gerenciar atendimento, propostas, processos (DataJud/DJEN), prazos e financeiro em um painel só.",
    audience: "law_firm",
    billing_interval: "monthly",
    price_cents: 9900,
    trial_days: 7,
    max_users: 1,
    max_cases: 100,
    max_oab_monitors: 1,
    max_whatsapp_channels: 1,
    max_ai_messages_month: 1000,
    modules: [
      "inbox",
      "funil",
      "clients",
      "conflicts",
      "matters",
      "cases",
      "djen",
      "communications",
      "deadlines",
      "agenda",
      "proposals",
      "documents",
      "contracts",
      "finance",
      "portal",
      "support",
    ],
    is_active: true,
    sort_order: 1,
  },
  {
    id: "plan-escritorio",
    code: "escritorio",
    name: "Escritório",
    description:
      "Preço único por banca com equipe, portal do cliente, suporte integrado, WhatsApp e monitoramento DJEN multi-OAB.",
    audience: "law_firm",
    billing_interval: "monthly",
    price_cents: 19900,
    trial_days: 7,
    max_users: 10,
    max_cases: 1000,
    max_oab_monitors: 5,
    max_whatsapp_channels: 2,
    max_ai_messages_month: 5000,
    modules: [
      "inbox",
      "funil",
      "clients",
      "conflicts",
      "matters",
      "cases",
      "djen",
      "communications",
      "deadlines",
      "agenda",
      "proposals",
      "documents",
      "contracts",
      "finance",
      "portal",
      "support",
      "automations",
      "ai_assist",
    ],
    is_active: true,
    sort_order: 2,
    highlight: true,
  },
  {
    id: "plan-banca-pro",
    code: "banca_pro",
    name: "Banca Pro",
    description:
      "Usuários e processos ilimitados, fluxos automáticos, IA com base jurídica, relatórios gerenciais, API e auditoria LGPD.",
    audience: "law_firm",
    billing_interval: "monthly",
    price_cents: 39900,
    trial_days: 14,
    max_users: -1,
    max_cases: -1,
    max_oab_monitors: 20,
    max_whatsapp_channels: 5,
    max_ai_messages_month: 25000,
    modules: [
      "inbox",
      "funil",
      "clients",
      "conflicts",
      "matters",
      "cases",
      "djen",
      "communications",
      "deadlines",
      "agenda",
      "proposals",
      "documents",
      "contracts",
      "finance",
      "portal",
      "support",
      "automations",
      "flows",
      "broadcasts",
      "ai_assist",
      "reports",
      "api_access",
    ],
    is_active: true,
    sort_order: 3,
  },
  {
    id: "plan-whitelabel",
    code: "whitelabel",
    name: "Revenda White Label",
    description:
      "Para consultorias e operações jurídicas revenderem a plataforma com marca própria e múltiplos escritórios isolados.",
    audience: "reseller",
    billing_interval: "monthly",
    price_cents: 99000,
    trial_days: 14,
    max_users: -1,
    max_cases: -1,
    max_oab_monitors: -1,
    max_whatsapp_channels: -1,
    max_ai_messages_month: -1,
    modules: [
      "inbox",
      "funil",
      "clients",
      "conflicts",
      "matters",
      "cases",
      "djen",
      "communications",
      "deadlines",
      "agenda",
      "proposals",
      "documents",
      "contracts",
      "finance",
      "portal",
      "support",
      "automations",
      "flows",
      "broadcasts",
      "ai_assist",
      "reports",
      "api_access",
      "white_label",
    ],
    is_active: true,
    sort_order: 4,
  },
];

export interface QuotaCheckResult {
  allowed: boolean;
  limit: number;
  current: number;
  remaining: number | null; // null = ilimitado
  reason?: string;
}

export function checkQuota(
  current: number,
  limit: number,
  label: string,
): QuotaCheckResult {
  if (limit < 0) {
    return { allowed: true, limit, current, remaining: null };
  }
  const remaining = Math.max(0, limit - current);
  if (current >= limit) {
    return {
      allowed: false,
      limit,
      current,
      remaining: 0,
      reason: `Limite do plano atingido para ${label} (${current}/${limit}). Faça upgrade para continuar expandindo.`,
    };
  }
  return { allowed: true, limit, current, remaining };
}

export function isSubscriptionAccessible(
  subscription: Pick<AccountSubscription, "status" | "trial_ends_at">,
  now: Date = new Date(),
): boolean {
  if (subscription.status === "active") return true;
  if (subscription.status === "past_due") return true; // carência operacional
  if (subscription.status === "trialing") {
    if (!subscription.trial_ends_at) return true;
    return new Date(subscription.trial_ends_at).getTime() > now.getTime();
  }
  return false;
}

export function getTrialDaysLeft(
  subscription: Pick<AccountSubscription, "status" | "trial_ends_at">,
  now: Date = new Date(),
): number | null {
  if (subscription.status !== "trialing" || !subscription.trial_ends_at) {
    return null;
  }
  const diffMs = new Date(subscription.trial_ends_at).getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / 86_400_000));
}

export function hasModuleAccess(
  plan: SaasPlan | undefined,
  moduleCode: LegalSaasModule,
): boolean {
  if (!plan || !plan.is_active) return false;
  return plan.modules.includes(moduleCode);
}

export function evaluateTenantQuotas(
  plan: SaasPlan,
  usage: TenantUsageSnapshot,
) {
  return {
    users: checkQuota(usage.users, plan.max_users, "usuários"),
    cases: checkQuota(usage.cases, plan.max_cases, "processos"),
    oab_monitors: checkQuota(usage.oab_monitors, plan.max_oab_monitors, "OABs monitoradas (DJEN)"),
    whatsapp_channels: checkQuota(
      usage.whatsapp_channels,
      plan.max_whatsapp_channels,
      "canais WhatsApp",
    ),
    ai_messages_month: checkQuota(
      usage.ai_messages_month,
      plan.max_ai_messages_month,
      "mensagens de IA/mês",
    ),
  };
}
