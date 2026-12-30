// ============================================================
// WooJuris SaaS — Serviços de Assinatura, Checkout e Platform
// ============================================================

import { randomUUID } from "node:crypto";
import { getLegalStore } from "@/lib/legal/store";
import {
  decryptCredentials,
  encryptCredentials,
  maskCredentialsMap,
} from "./crypto";
import {
  createGatewayCheckout,
  normalizePaymentWebhook,
  verifyWebhookSignature,
} from "./gateway";
import {
  evaluateTenantQuotas,
  getTrialDaysLeft,
  isSubscriptionAccessible,
} from "./plans";
import { appendPlatformAudit, getSaasStore } from "./store";
import type {
  AccountSubscription,
  BillingCheckoutSession,
  PaymentEnvironment,
  PaymentProvider,
  SaasPlan,
  SubscriptionStatus,
  TenantUsageSnapshot,
} from "./types";

export function getTenantUsageSnapshot(accountId: string): TenantUsageSnapshot {
  const legal = getLegalStore();
  const cases = legal.cases.filter((c) => c.account_id === accountId).length;
  const users = legal.matters.filter((m) => m.account_id === accountId).length > 0 ? 3 : 1;
  return {
    users,
    cases,
    oab_monitors: 2,
    whatsapp_channels: 1,
    ai_messages_month: 342,
  };
}

export function getAccountBillingSnapshot(accountId: string) {
  const saas = getSaasStore();
  let sub = saas.subscriptions.find((s) => s.account_id === accountId);
  if (!sub) {
    const defaultPlan = saas.plans.find((p) => p.code === "escritorio") ?? saas.plans[0];
    const trialEnds = new Date(
      Date.now() + defaultPlan.trial_days * 86_400_000,
    ).toISOString();
    sub = {
      id: `sub-${accountId}`,
      account_id: accountId,
      account_name: "Escritório",
      plan_id: defaultPlan.id,
      plan_code: defaultPlan.code,
      status: "trialing",
      provider: null,
      provider_subscription_id: null,
      trial_ends_at: trialEnds,
      current_period_start: new Date().toISOString(),
      current_period_end: trialEnds,
      canceled_at: null,
      updated_at: new Date().toISOString(),
    };
    saas.subscriptions.push(sub);
  }

  const plan =
    saas.plans.find((p) => p.id === sub!.plan_id || p.code === sub!.plan_code) ??
    saas.plans[0];
  const usage = getTenantUsageSnapshot(accountId);
  const quotas = evaluateTenantQuotas(plan, usage);
  const checkouts = saas.checkoutSessions
    .filter((c) => c.account_id === accountId)
    .slice(0, 15);
  const activeProviders = saas.paymentConnections.map((c) => ({
    provider: c.provider,
    environment: c.environment,
    status: c.status,
  }));

  return {
    subscription: sub,
    plan,
    accessible: isSubscriptionAccessible(sub),
    trial_days_left: getTrialDaysLeft(sub),
    usage,
    quotas,
    available_plans: saas.plans.filter((p) => p.is_active).sort((a, b) => a.sort_order - b.sort_order),
    available_providers: activeProviders,
    checkouts,
  };
}

function getDecryptedConnectionCredentials(
  provider: PaymentProvider,
): { environment: PaymentEnvironment; credentials: Record<string, string> } {
  const saas = getSaasStore();
  const conn = saas.paymentConnections.find(
    (c) => c.scope_type === "platform" && c.provider === provider,
  );
  if (!conn) {
    return { environment: "sandbox", credentials: {} };
  }
  if (!conn.credentials_encrypted) {
    return { environment: conn.environment, credentials: {} };
  }
  try {
    const raw = decryptCredentials(conn.credentials_encrypted);
    const strMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      strMap[k] = String(v ?? "");
    }
    return { environment: conn.environment, credentials: strMap };
  } catch {
    return { environment: conn.environment, credentials: {} };
  }
}

export async function startBillingCheckout(params: {
  accountId: string;
  accountName: string;
  customerEmail: string;
  actorUserId: string;
  actorRole: string;
  planCode: string;
  provider: PaymentProvider;
  appBaseUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<BillingCheckoutSession> {
  const saas = getSaasStore();
  const plan = saas.plans.find(
    (p) => p.code === params.planCode && p.is_active,
  );
  if (!plan || !plan.price_cents) {
    throw new Error("Plano não encontrado ou indisponível para autoatendimento.");
  }

  const checkoutId = randomUUID();
  const { environment, credentials } = getDecryptedConnectionCredentials(
    params.provider,
  );

  const gatewayRes = await createGatewayCheckout(
    {
      checkoutId,
      accountId: params.accountId,
      accountName: params.accountName,
      customerEmail: params.customerEmail,
      plan,
      provider: params.provider,
      environment,
      credentials,
      appBaseUrl: params.appBaseUrl,
    },
    params.fetchImpl,
  );

  const session: BillingCheckoutSession = {
    id: checkoutId,
    account_id: params.accountId,
    plan_id: plan.id,
    plan_code: plan.code,
    provider: params.provider,
    provider_session_id: gatewayRes.providerSessionId,
    provider_payment_id: null,
    payment_environment: environment,
    checkout_url: gatewayRes.checkoutUrl,
    pix_qr_code: gatewayRes.pixQrCode,
    amount_cents: plan.price_cents,
    currency: "BRL",
    status: "pending",
    created_at: new Date().toISOString(),
    paid_at: null,
  };

  saas.checkoutSessions.unshift(session);

  appendPlatformAudit({
    actor_user_id: params.actorUserId,
    actor_role: params.actorRole,
    scope_account_id: params.accountId,
    operation: "billing.checkout_created",
    resource_type: "billing_checkout_sessions",
    resource_id: session.id,
    outcome: "success",
    summary: `Checkout criado para plano ${plan.name} via ${params.provider} (${environment}).`,
  });

  return session;
}

export function processBillingWebhook(params: {
  provider: PaymentProvider;
  rawBody: string;
  headers: Headers;
}):
  | { ok: true; idempotentDuplicate: boolean; settled: boolean; checkoutId: string | null }
  | { ok: false; status: number; error: string } {
  const { environment, credentials } = getDecryptedConnectionCredentials(
    params.provider,
  );
  const webhookSecret = credentials.webhook_secret || null;

  const valid = verifyWebhookSignature({
    provider: params.provider,
    rawBody: params.rawBody,
    headers: params.headers,
    webhookSecret,
    environment,
  });

  if (!valid) {
    appendPlatformAudit({
      actor_user_id: "webhook",
      actor_role: "system",
      scope_account_id: null,
      operation: "billing.webhook_rejected",
      resource_type: "billing_webhook_events",
      resource_id: params.provider,
      outcome: "denied",
      summary: `Assinatura inválida recebida no webhook ${params.provider}.`,
    });
    return { ok: false, status: 401, error: "Assinatura de webhook inválida." };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(params.rawBody) as Record<string, unknown>;
  } catch {
    return { ok: false, status: 400, error: "JSON de webhook inválido." };
  }

  const normalized = normalizePaymentWebhook(params.provider, parsed);
  const saas = getSaasStore();

  // Deduplicação idempotente por (provider, event_id)
  if (
    saas.processedWebhookEvents.some(
      (e) => e.provider === params.provider && e.event_id === normalized.eventId,
    )
  ) {
    return {
      ok: true,
      idempotentDuplicate: true,
      settled: false,
      checkoutId: normalized.checkoutId,
    };
  }

  const session = saas.checkoutSessions.find(
    (s) =>
      s.provider === params.provider &&
      ((normalized.checkoutId && s.id === normalized.checkoutId) ||
        (normalized.providerSessionId &&
          s.provider_session_id === normalized.providerSessionId)),
  );

  saas.processedWebhookEvents.unshift({
    provider: params.provider,
    event_id: normalized.eventId,
    checkout_id: session?.id ?? null,
    processed_at: new Date().toISOString(),
  });

  if (!session) {
    return {
      ok: true,
      idempotentDuplicate: false,
      settled: false,
      checkoutId: null,
    };
  }

  if (normalized.status === "paid") {
    if (
      normalized.amountCents !== null &&
      normalized.amountCents !== session.amount_cents
    ) {
      appendPlatformAudit({
        actor_user_id: "webhook",
        actor_role: "system",
        scope_account_id: session.account_id,
        operation: "billing.amount_mismatch",
        resource_type: "billing_checkout_sessions",
        resource_id: session.id,
        outcome: "denied",
        summary: `Divergência de valor no webhook ${params.provider}: recebido ${normalized.amountCents}, esperado ${session.amount_cents}.`,
      });
      return { ok: false, status: 422, error: "Valor pago diverge do checkout." };
    }

    if (session.status === "paid") {
      return {
        ok: true,
        idempotentDuplicate: true,
        settled: false,
        checkoutId: session.id,
      };
    }

    const plan = saas.plans.find((p) => p.id === session.plan_id);
    const periodDays = plan?.billing_interval === "yearly" ? 365 : 30;
    const now = new Date();
    const periodEnd = new Date(now.getTime() + periodDays * 86_400_000).toISOString();

    session.status = "paid";
    session.provider_payment_id = normalized.providerPaymentId;
    session.paid_at = now.toISOString();

    const sub = saas.subscriptions.find((s) => s.account_id === session.account_id);
    if (sub) {
      sub.plan_id = session.plan_id;
      sub.plan_code = session.plan_code;
      sub.status = "active";
      sub.provider = params.provider;
      sub.provider_subscription_id = normalized.providerPaymentId;
      sub.trial_ends_at = null;
      sub.current_period_start = now.toISOString();
      sub.current_period_end = periodEnd;
      sub.canceled_at = null;
      sub.updated_at = now.toISOString();
    } else {
      saas.subscriptions.push({
        id: `sub-${session.account_id}`,
        account_id: session.account_id,
        account_name: "Escritório",
        plan_id: session.plan_id,
        plan_code: session.plan_code,
        status: "active",
        provider: params.provider,
        provider_subscription_id: normalized.providerPaymentId,
        trial_ends_at: null,
        current_period_start: now.toISOString(),
        current_period_end: periodEnd,
        canceled_at: null,
        updated_at: now.toISOString(),
      });
    }

    appendPlatformAudit({
      actor_user_id: "webhook",
      actor_role: "system",
      scope_account_id: session.account_id,
      operation: "billing.checkout_settled",
      resource_type: "account_subscriptions",
      resource_id: session.id,
      outcome: "success",
      summary: `Pagamento liquidado via ${params.provider} — plano ${session.plan_code} ativado.`,
    });

    return {
      ok: true,
      idempotentDuplicate: false,
      settled: true,
      checkoutId: session.id,
    };
  }

  if (normalized.status === "failed" || normalized.status === "canceled") {
    if (session.status === "pending") {
      session.status = normalized.status;
    }
  }

  return {
    ok: true,
    idempotentDuplicate: false,
    settled: false,
    checkoutId: session.id,
  };
}

export function getPlatformOverview() {
  const saas = getSaasStore();
  let mrrCents = 0;
  let activeCount = 0;
  let trialingCount = 0;
  let pastDueCount = 0;

  const tenants = saas.subscriptions.map((sub) => {
    const plan = saas.plans.find((p) => p.id === sub.plan_id || p.code === sub.plan_code);
    if (sub.status === "active" && plan?.price_cents) {
      activeCount++;
      mrrCents +=
        plan.billing_interval === "yearly"
          ? Math.round(plan.price_cents / 12)
          : plan.price_cents;
    } else if (sub.status === "trialing") {
      trialingCount++;
    } else if (sub.status === "past_due") {
      pastDueCount++;
    }
    return {
      ...sub,
      plan_name: plan?.name ?? sub.plan_code,
      price_cents: plan?.price_cents ?? 0,
      trial_days_left: getTrialDaysLeft(sub),
    };
  });

  return {
    metrics: {
      mrr_cents: mrrCents,
      arr_cents: mrrCents * 12,
      total_tenants: saas.subscriptions.length,
      active_tenants: activeCount,
      trialing_tenants: trialingCount,
      past_due_tenants: pastDueCount,
    },
    tenants,
    plans: saas.plans.sort((a, b) => a.sort_order - b.sort_order),
    payment_connections: saas.paymentConnections.map((c) => ({
      id: c.id,
      scope_type: c.scope_type,
      provider: c.provider,
      environment: c.environment,
      credentials_masked: c.credentials_masked,
      status: c.status,
      last_tested_at: c.last_tested_at,
      last_error: c.last_error,
      updated_at: c.updated_at,
    })),
    recent_audit: saas.auditLogs.slice(0, 30),
  };
}

export function upsertPlatformPaymentConnection(params: {
  actorUserId: string;
  actorRole: string;
  provider: PaymentProvider;
  environment: PaymentEnvironment;
  credentials: Record<string, string>;
}) {
  const saas = getSaasStore();
  let encrypted = "";
  const hasAnySecret = Object.values(params.credentials).some(
    (v) => v && v.trim().length > 0,
  );
  if (hasAnySecret) {
    encrypted = encryptCredentials(params.credentials);
  }
  const masked = maskCredentialsMap(params.credentials);
  const now = new Date().toISOString();

  const existing = saas.paymentConnections.find(
    (c) => c.scope_type === "platform" && c.provider === params.provider,
  );
  if (existing) {
    existing.environment = params.environment;
    if (encrypted) {
      existing.credentials_encrypted = encrypted;
      existing.credentials_masked = masked;
    }
    existing.status = hasAnySecret ? "active" : "untested";
    existing.last_error = hasAnySecret
      ? null
      : "Credenciais vazias — operando em sandbox.";
    existing.updated_at = now;
  } else {
    saas.paymentConnections.push({
      id: `conn-${params.provider}-platform`,
      scope_type: "platform",
      reseller_id: null,
      provider: params.provider,
      environment: params.environment,
      credentials_encrypted: encrypted,
      credentials_masked: masked,
      status: hasAnySecret ? "active" : "untested",
      last_tested_at: hasAnySecret ? now : null,
      last_error: hasAnySecret
        ? null
        : "Credenciais vazias — operando em sandbox.",
      updated_at: now,
    });
  }

  appendPlatformAudit({
    actor_user_id: params.actorUserId,
    actor_role: params.actorRole,
    scope_account_id: null,
    operation: "payment_connection.upserted",
    resource_type: "platform_payment_connections",
    resource_id: params.provider,
    outcome: "success",
    summary: `Conexão ${params.provider} salva (${params.environment}) — valores sensíveis criptografados em repouso.`,
  });
}

export function updateTenantSubscriptionAdmin(params: {
  actorUserId: string;
  actorRole: string;
  accountId: string;
  status?: SubscriptionStatus;
  planCode?: string;
}): AccountSubscription {
  const saas = getSaasStore();
  const sub = saas.subscriptions.find((s) => s.account_id === params.accountId);
  if (!sub) throw new Error("Escritório/assinatura não encontrado.");

  if (params.planCode) {
    const plan = saas.plans.find((p) => p.code === params.planCode);
    if (!plan) throw new Error("Plano informado não existe.");
    sub.plan_id = plan.id;
    sub.plan_code = plan.code;
  }
  if (params.status) {
    sub.status = params.status;
    if (params.status === "canceled") sub.canceled_at = new Date().toISOString();
  }
  sub.updated_at = new Date().toISOString();

  appendPlatformAudit({
    actor_user_id: params.actorUserId,
    actor_role: params.actorRole,
    scope_account_id: sub.account_id,
    operation: "tenant.subscription_updated",
    resource_type: "account_subscriptions",
    resource_id: sub.id,
    outcome: "success",
    summary: `Assinatura de ${sub.account_name} atualizada: plano=${sub.plan_code}, status=${sub.status}.`,
  });

  return sub;
}

export function upsertSaasPlanAdmin(params: {
  actorUserId: string;
  actorRole: string;
  code: string;
  patch: Partial<Pick<SaasPlan, "name" | "description" | "price_cents" | "trial_days" | "max_users" | "max_cases" | "max_oab_monitors" | "is_active">>;
}): SaasPlan {
  const saas = getSaasStore();
  const plan = saas.plans.find((p) => p.code === params.code);
  if (!plan) throw new Error("Plano não encontrado.");
  Object.assign(plan, params.patch);
  appendPlatformAudit({
    actor_user_id: params.actorUserId,
    actor_role: params.actorRole,
    scope_account_id: null,
    operation: "plan.updated",
    resource_type: "plans",
    resource_id: plan.code,
    outcome: "success",
    summary: `Plano ${plan.name} atualizado (valor=${plan.price_cents ?? 0} centavos, ativo=${plan.is_active}).`,
  });
  return plan;
}
