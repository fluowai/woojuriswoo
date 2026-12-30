// ============================================================
// WooJuris SaaS — Repositório Dual-Mode (Planos, Assinaturas,
// Conexões de Pagamento, Checkout Sessions e Auditoria Platform)
// ============================================================

import { DEMO_ACCOUNTS } from "@/lib/legal/store";
import { DEFAULT_LEGAL_PLANS } from "./plans";
import type {
  AccountSubscription,
  BillingCheckoutSession,
  PaymentConnectionRecord,
  PlatformAuditLog,
  SaasPlan,
} from "./types";

export interface SaasWorkspaceState {
  plans: SaasPlan[];
  subscriptions: AccountSubscription[];
  paymentConnections: PaymentConnectionRecord[];
  checkoutSessions: BillingCheckoutSession[];
  processedWebhookEvents: Array<{
    provider: string;
    event_id: string;
    checkout_id: string | null;
    processed_at: string;
  }>;
  auditLogs: PlatformAuditLog[];
}

function buildInitialSaasState(): SaasWorkspaceState {
  const now = new Date();
  const in30Days = new Date(now.getTime() + 30 * 86_400_000).toISOString();
  const in5Days = new Date(now.getTime() + 5 * 86_400_000).toISOString();

  return {
    plans: DEFAULT_LEGAL_PLANS.map((p) => ({ ...p, modules: [...p.modules] })),
    subscriptions: [
      {
        id: "sub-wootech-sc",
        account_id: DEMO_ACCOUNTS.WOOTECH_SC,
        account_name: "Wootech Advocacia · Florianópolis",
        plan_id: "plan-escritorio",
        plan_code: "escritorio",
        status: "active",
        provider: "asaas",
        provider_subscription_id: "sub_asaas_demo_001",
        trial_ends_at: null,
        current_period_start: new Date(now.getTime() - 10 * 86_400_000).toISOString(),
        current_period_end: in30Days,
        canceled_at: null,
        updated_at: now.toISOString(),
      },
      {
        id: "sub-outra-banca",
        account_id: DEMO_ACCOUNTS.BETA_SP,
        account_name: "Silva & Mendes Advogados",
        plan_id: "plan-solo",
        plan_code: "solo",
        status: "trialing",
        provider: null,
        provider_subscription_id: null,
        trial_ends_at: in5Days,
        current_period_start: new Date(now.getTime() - 2 * 86_400_000).toISOString(),
        current_period_end: in5Days,
        canceled_at: null,
        updated_at: now.toISOString(),
      },
    ],
    paymentConnections: [
      {
        id: "conn-mp-platform",
        scope_type: "platform",
        reseller_id: null,
        provider: "mercadopago",
        environment: "sandbox",
        credentials_encrypted: "",
        credentials_masked: {
          access_token: "",
          webhook_secret: "",
        },
        status: "untested",
        last_tested_at: null,
        last_error: "Modo sandbox ativo. Configure credenciais reais no console Platform.",
        updated_at: now.toISOString(),
      },
      {
        id: "conn-abacate-platform",
        scope_type: "platform",
        reseller_id: null,
        provider: "abacatepay",
        environment: "sandbox",
        credentials_encrypted: "",
        credentials_masked: {
          api_key: "",
          webhook_secret: "",
        },
        status: "untested",
        last_tested_at: null,
        last_error: "Pronto para Pix sandbox. Informe api_key real para produção.",
        updated_at: now.toISOString(),
      },
    ],
    checkoutSessions: [],
    processedWebhookEvents: [],
    auditLogs: [
      {
        id: "paudit-001",
        actor_user_id: "user-platform-1",
        actor_role: "platform_ops",
        scope_account_id: null,
        operation: "platform.seed",
        resource_type: "plans",
        resource_id: null,
        outcome: "success",
        summary: "Catálogo inicial de 4 planos jurídicos provisionado (Solo, Escritório, Banca Pro, White Label).",
        created_at: new Date(now.getTime() - 86_400_000).toISOString(),
      },
      {
        id: "paudit-002",
        actor_user_id: "user-platform-1",
        actor_role: "platform_ops",
        scope_account_id: DEMO_ACCOUNTS.WOOTECH_SC,
        operation: "subscription.activated",
        resource_type: "account_subscriptions",
        resource_id: "sub-wootech-sc",
        outcome: "success",
        summary: "Escritório Wootech Advocacia ativo no plano Escritório (R$ 199,00/mês).",
        created_at: new Date(now.getTime() - 10 * 86_400_000).toISOString(),
      },
    ],
  };
}

const globalForSaas = globalThis as typeof globalThis & {
  __woojurisSaasStore?: SaasWorkspaceState;
};

export function getSaasStore(): SaasWorkspaceState {
  if (!globalForSaas.__woojurisSaasStore) {
    globalForSaas.__woojurisSaasStore = buildInitialSaasState();
  }
  return globalForSaas.__woojurisSaasStore;
}

export function resetSaasStoreForTests(): SaasWorkspaceState {
  globalForSaas.__woojurisSaasStore = buildInitialSaasState();
  return globalForSaas.__woojurisSaasStore;
}

export function appendPlatformAudit(
  entry: Omit<PlatformAuditLog, "id" | "created_at">,
): PlatformAuditLog {
  const store = getSaasStore();
  const record: PlatformAuditLog = {
    ...entry,
    id: `paudit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    created_at: new Date().toISOString(),
  };
  store.auditLogs.unshift(record);
  return record;
}
