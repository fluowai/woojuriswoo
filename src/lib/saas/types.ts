// ============================================================
// WooJuris SaaS — Tipos de Planos, Assinaturas e Billing BR
// ============================================================

export type PaymentProvider =
  | "mercadopago"
  | "pagbank"
  | "abacatepay"
  | "asaas"
  | "stripe";

export const PAYMENT_PROVIDERS: readonly PaymentProvider[] = [
  "mercadopago",
  "pagbank",
  "abacatepay",
  "asaas",
  "stripe",
] as const;

export const PAYMENT_PROVIDER_LABELS: Record<PaymentProvider, string> = {
  mercadopago: "Mercado Pago (Pix / Cartão / Boleto)",
  pagbank: "PagBank (Checkout / Pix / Cartão)",
  abacatepay: "AbacatePay (Pix Instantâneo)",
  asaas: "Asaas (Assinaturas / Boleto / Pix)",
  stripe: "Stripe (Cartão Recorrente)",
};

export type PaymentEnvironment = "sandbox" | "production";
export type PaymentScope = "platform" | "reseller";

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "suspended";

export type BillingInterval = "monthly" | "yearly";

export type LegalSaasModule =
  | "inbox"
  | "funil"
  | "clients"
  | "conflicts"
  | "matters"
  | "cases"
  | "djen"
  | "communications"
  | "deadlines"
  | "agenda"
  | "proposals"
  | "documents"
  | "contracts"
  | "finance"
  | "portal"
  | "support"
  | "automations"
  | "flows"
  | "broadcasts"
  | "ai_assist"
  | "reports"
  | "api_access"
  | "white_label";

export interface SaasPlan {
  id: string;
  code: string;
  name: string;
  description: string;
  audience: "law_firm" | "reseller";
  billing_interval: BillingInterval;
  price_cents: number | null;
  trial_days: number;
  max_users: number; // -1 = ilimitado
  max_cases: number; // -1 = ilimitado
  max_oab_monitors: number; // -1 = ilimitado
  max_whatsapp_channels: number; // -1 = ilimitado
  max_ai_messages_month: number; // -1 = ilimitado
  modules: LegalSaasModule[];
  is_active: boolean;
  sort_order: number;
  highlight?: boolean;
}

export interface AccountSubscription {
  id: string;
  account_id: string;
  account_name: string;
  plan_id: string;
  plan_code: string;
  status: SubscriptionStatus;
  provider: PaymentProvider | null;
  provider_subscription_id: string | null;
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string | null;
  canceled_at: string | null;
  updated_at: string;
}

export interface TenantUsageSnapshot {
  users: number;
  cases: number;
  oab_monitors: number;
  whatsapp_channels: number;
  ai_messages_month: number;
}

export interface PaymentConnectionRecord {
  id: string;
  scope_type: PaymentScope;
  reseller_id: string | null;
  provider: PaymentProvider;
  environment: PaymentEnvironment;
  credentials_encrypted: string;
  credentials_masked: Record<string, string>;
  status: "untested" | "active" | "error";
  last_tested_at: string | null;
  last_error: string | null;
  updated_at: string;
}

export interface BillingCheckoutSession {
  id: string;
  account_id: string;
  plan_id: string;
  plan_code: string;
  provider: PaymentProvider;
  provider_session_id: string;
  provider_payment_id: string | null;
  payment_environment: PaymentEnvironment;
  checkout_url: string;
  pix_qr_code: string | null;
  amount_cents: number;
  currency: "BRL";
  status: "pending" | "paid" | "expired" | "failed" | "canceled";
  created_at: string;
  paid_at: string | null;
}

export interface PlatformAuditLog {
  id: string;
  actor_user_id: string;
  actor_role: string;
  scope_account_id: string | null;
  operation: string;
  resource_type: string;
  resource_id: string | null;
  outcome: "success" | "denied" | "error";
  summary: string;
  created_at: string;
}
