// ============================================================
// WooJuris SaaS — Adaptadores Multi-Gateway Brasileiros
//
// Portado/adaptado de `fluowai/woochat` (`platform/billing.ts`,
// `payments/abacatepay.ts`, `saas/gateway.ts`).
//
// Regras de segurança:
// - Zero chaves reais hardcoded.
// - Em `production`, falha explicitamente se faltar credencial ou
//   se o gateway rejeitar a requisição (nunca aprova falsamente).
// - Em `sandbox` (ou homologação), retorna link de simulação
//   auditável para testes de fluxo ponta a ponta.
// ============================================================

import { randomUUID } from "node:crypto";
import { verifyHmacSha256, constantTimeEqual } from "./crypto";
import type { PaymentEnvironment, PaymentProvider, SaasPlan } from "./types";

export interface CheckoutGatewayInput {
  checkoutId: string;
  accountId: string;
  accountName: string;
  customerEmail: string;
  plan: SaasPlan;
  provider: PaymentProvider;
  environment: PaymentEnvironment;
  credentials: Record<string, string>;
  appBaseUrl: string;
}

export interface CheckoutGatewayOutput {
  providerSessionId: string;
  checkoutUrl: string;
  pixQrCode: string | null;
  rawPayload: Record<string, unknown>;
}

export interface NormalizedWebhookEvent {
  eventId: string;
  eventType: string;
  checkoutId: string | null;
  providerSessionId: string | null;
  providerPaymentId: string;
  status: "paid" | "failed" | "canceled" | "pending";
  amountCents: number | null;
}

function cleanBaseUrl(url: string): string {
  return (url || "http://localhost:3000").replace(/\/+$/, "");
}

function buildSandboxCheckout(
  input: CheckoutGatewayInput,
): CheckoutGatewayOutput {
  const sessionId = `sbx_${input.provider}_${randomUUID().slice(0, 12)}`;
  const backUrl = `${cleanBaseUrl(input.appBaseUrl)}/assinatura?checkout=${encodeURIComponent(input.checkoutId)}&sim=1`;
  const amountReais = ((input.plan.price_cents ?? 0) / 100).toFixed(2);
  const pixQrCode =
    input.provider === "abacatepay" || input.provider === "mercadopago" || input.provider === "asaas"
      ? `00020126580014BR.GOV.BCB.PIX0136woojuris-sandbox-${sessionId}5204000053039865406${amountReais}5802BR5916WOOJURIS SANDBOX6009SAO PAULO62070503***6304ABCD`
      : null;

  return {
    providerSessionId: sessionId,
    checkoutUrl: backUrl,
    pixQrCode,
    rawPayload: {
      mode: "sandbox",
      provider: input.provider,
      note: "Sessão simulada — configure credenciais de produção no Console Platform.",
    },
  };
}

export async function createGatewayCheckout(
  input: CheckoutGatewayInput,
  fetchImpl: typeof fetch = fetch,
): Promise<CheckoutGatewayOutput> {
  if (!input.plan.price_cents || input.plan.price_cents <= 0) {
    throw new Error("Plano selecionado não possui valor recorrente configurado.");
  }

  const hasToken =
    Boolean(input.credentials.access_token) ||
    Boolean(input.credentials.api_key) ||
    Boolean(input.credentials.secret_key);

  if (input.environment === "sandbox" && !hasToken) {
    return buildSandboxCheckout(input);
  }

  if (!hasToken) {
    throw new Error(
      `Credenciais do provedor "${input.provider}" não configuradas para o ambiente ${input.environment}.`,
    );
  }

  const base = cleanBaseUrl(input.appBaseUrl);
  const successUrl = `${base}/assinatura?status=success&checkout=${encodeURIComponent(input.checkoutId)}`;
  const cancelUrl = `${base}/assinatura?status=canceled&checkout=${encodeURIComponent(input.checkoutId)}`;
  const webhookUrl = `${base}/api/webhooks/payments/${input.provider}`;

  if (input.provider === "mercadopago") {
    const res = await fetchImpl("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.credentials.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        external_reference: input.checkoutId,
        notification_url: webhookUrl,
        items: [
          {
            id: input.plan.code,
            title: `WooJuris SaaS — Plano ${input.plan.name}`,
            quantity: 1,
            currency_id: "BRL",
            unit_price: input.plan.price_cents / 100,
          },
        ],
        payer: { email: input.customerEmail },
        back_urls: {
          success: successUrl,
          pending: `${base}/assinatura?status=pending&checkout=${encodeURIComponent(input.checkoutId)}`,
          failure: cancelUrl,
        },
        auto_return: "approved",
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || !data.id || !data.init_point) {
      throw new Error(`Mercado Pago retornou HTTP ${res.status} ao criar preferência.`);
    }
    return {
      providerSessionId: String(data.id),
      checkoutUrl: String(
        input.environment === "sandbox" && data.sandbox_init_point
          ? data.sandbox_init_point
          : data.init_point,
      ),
      pixQrCode: null,
      rawPayload: { id: data.id, status: "created" },
    };
  }

  if (input.provider === "pagbank") {
    const apiBase =
      input.environment === "sandbox"
        ? "https://sandbox.api.pagseguro.com"
        : "https://api.pagseguro.com";
    const res = await fetchImpl(`${apiBase}/checkouts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.credentials.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        reference_id: input.checkoutId,
        items: [
          {
            reference_id: input.plan.code,
            name: `WooJuris SaaS — Plano ${input.plan.name}`,
            quantity: 1,
            unit_amount: input.plan.price_cents,
          },
        ],
        redirect_url: successUrl,
        notification_urls: [webhookUrl],
      }),
    });
    const data = (await res.json()) as {
      id?: string;
      links?: Array<{ rel?: string; href?: string }>;
    };
    const payLink = data.links?.find((l) => l.rel === "PAY")?.href;
    if (!res.ok || !data.id || !payLink) {
      throw new Error(`PagBank retornou HTTP ${res.status} ao criar checkout.`);
    }
    return {
      providerSessionId: data.id,
      checkoutUrl: payLink,
      pixQrCode: null,
      rawPayload: { id: data.id },
    };
  }

  if (input.provider === "abacatepay") {
    const res = await fetchImpl("https://api.abacatepay.com/v1/billing/create", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.credentials.api_key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        frequency: "ONE_TIME",
        methods: ["PIX"],
        externalId: input.checkoutId,
        returnUrl: cancelUrl,
        completionUrl: successUrl,
        products: [
          {
            externalId: input.plan.code,
            name: `WooJuris SaaS — Plano ${input.plan.name}`,
            quantity: 1,
            price: input.plan.price_cents,
          },
        ],
        customer: {
          name: input.accountName,
          email: input.customerEmail,
        },
      }),
    });
    const json = (await res.json()) as { data?: Record<string, unknown> };
    const billing = json.data;
    if (!res.ok || !billing?.id || !billing?.url) {
      throw new Error(`AbacatePay retornou HTTP ${res.status} ao criar cobrança Pix.`);
    }
    return {
      providerSessionId: String(billing.id),
      checkoutUrl: String(billing.url),
      pixQrCode: billing.brCode ? String(billing.brCode) : null,
      rawPayload: { id: billing.id },
    };
  }

  if (input.provider === "asaas") {
    const apiBase =
      input.environment === "sandbox"
        ? "https://sandbox.asaas.com/api/v3"
        : "https://api.asaas.com/v3";
    const res = await fetchImpl(`${apiBase}/paymentLinks`, {
      method: "POST",
      headers: {
        access_token: input.credentials.api_key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: `WooJuris SaaS — ${input.plan.name}`,
        description: `Assinatura ${input.accountName}`,
        value: input.plan.price_cents / 100,
        billingType: "UNDEFINED",
        chargeType: "RECURRENT",
        subscriptionCycle: input.plan.billing_interval === "yearly" ? "YEARLY" : "MONTHLY",
        externalReference: input.checkoutId,
        callback: {
          successUrl,
          autoRedirect: true,
        },
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || !data.id || !data.url) {
      throw new Error(`Asaas retornou HTTP ${res.status} ao criar link de pagamento.`);
    }
    return {
      providerSessionId: String(data.id),
      checkoutUrl: String(data.url),
      pixQrCode: null,
      rawPayload: { id: data.id },
    };
  }

  // Stripe
  const form = new URLSearchParams({
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: input.checkoutId,
    customer_email: input.customerEmail,
    "line_items[0][price_data][currency]": "brl",
    "line_items[0][price_data][product_data][name]": `WooJuris SaaS — Plano ${input.plan.name}`,
    "line_items[0][price_data][unit_amount]": String(input.plan.price_cents),
    "line_items[0][quantity]": "1",
    "metadata[checkout_id]": input.checkoutId,
    "metadata[account_id]": input.accountId,
  });
  const res = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.credentials.secret_key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok || !data.id || !data.url) {
    throw new Error(`Stripe retornou HTTP ${res.status} ao criar sessão de checkout.`);
  }
  return {
    providerSessionId: String(data.id),
    checkoutUrl: String(data.url),
    pixQrCode: null,
    rawPayload: { id: data.id },
  };
}

export function verifyWebhookSignature(params: {
  provider: PaymentProvider;
  rawBody: string;
  headers: Headers;
  webhookSecret: string | null;
  environment: PaymentEnvironment;
}): boolean {
  // Em sandbox sem secret cadastrado, aceita somente se header explícito de teste vier marcado.
  if (!params.webhookSecret) {
    return (
      params.environment === "sandbox" &&
      params.headers.get("x-woojuris-sandbox-webhook") === "1"
    );
  }

  if (params.provider === "asaas") {
    const token = params.headers.get("asaas-access-token") ?? "";
    return constantTimeEqual(token, params.webhookSecret);
  }

  const candidateSig =
    params.headers.get("x-webhook-signature") ??
    params.headers.get("x-signature") ??
    params.headers.get("stripe-signature") ??
    params.headers.get("x-abacatepay-signature") ??
    "";

  if (!candidateSig) return false;

  // Formato Stripe `t=...,v1=...` ou HMAC hex simples
  if (params.provider === "stripe" && candidateSig.includes("v1=")) {
    const parts = Object.fromEntries(
      candidateSig.split(",").map((p) => {
        const [k, v] = p.split("=");
        return [k?.trim(), v?.trim()];
      }),
    );
    if (parts.t && parts.v1) {
      return verifyHmacSha256(
        `${parts.t}.${params.rawBody}`,
        parts.v1,
        params.webhookSecret,
      );
    }
  }

  return verifyHmacSha256(params.rawBody, candidateSig, params.webhookSecret);
}

export function normalizePaymentWebhook(
  provider: PaymentProvider,
  payload: Record<string, unknown>,
): NormalizedWebhookEvent {
  const data = (payload.data && typeof payload.data === "object"
    ? payload.data
    : payload) as Record<string, unknown>;

  const rawStatus = String(
    data.status ?? payload.event ?? payload.type ?? "",
  ).toLowerCase();

  let status: NormalizedWebhookEvent["status"] = "pending";
  if (
    rawStatus.includes("paid") ||
    rawStatus.includes("approved") ||
    rawStatus.includes("confirmed") ||
    rawStatus.includes("received") ||
    rawStatus.includes("completed")
  ) {
    status = "paid";
  } else if (rawStatus.includes("cancel") || rawStatus.includes("refund")) {
    status = "canceled";
  } else if (rawStatus.includes("fail") || rawStatus.includes("reject") || rawStatus.includes("expired")) {
    status = "failed";
  }

  const rawAmount =
    data.amount_cents ??
    data.amount ??
    data.transaction_amount ??
    data.value ??
    null;

  let amountCents: number | null = null;
  if (typeof rawAmount === "number" && Number.isFinite(rawAmount)) {
    // Se vier em centavos explicitamente (campo amount_cents ou integer grande)
    if (data.amount_cents !== undefined || provider === "abacatepay" || provider === "pagbank" || provider === "stripe") {
      amountCents = Math.round(rawAmount);
    } else {
      amountCents = Math.round(rawAmount * 100);
    }
  }

  const paymentId = String(
    data.payment_id ?? data.id ?? payload.id ?? `evt_${randomUUID().slice(0, 8)}`,
  );
  const eventId = String(
    payload.event_id ?? payload.id ?? `${provider}:${paymentId}:${rawStatus}`,
  );
  const checkoutId =
    (data.checkout_id as string) ??
    (data.external_reference as string) ??
    (data.externalReference as string) ??
    (data.reference_id as string) ??
    (data.client_reference_id as string) ??
    (payload.checkout_id as string) ??
    null;

  const providerSessionId =
    (data.provider_session_id as string) ??
    (data.session_id as string) ??
    (data.billing_id as string) ??
    null;

  return {
    eventId,
    eventType: String(payload.event ?? payload.type ?? `${provider}.payment`),
    checkoutId,
    providerSessionId,
    providerPaymentId: paymentId,
    status,
    amountCents,
  };
}
