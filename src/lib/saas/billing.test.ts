import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS } from "@/lib/legal/store";
import {
  getAccountBillingSnapshot,
  getPlatformOverview,
  processBillingWebhook,
  startBillingCheckout,
  upsertPlatformPaymentConnection,
} from "./billing";
import {
  decryptCredentials,
  encryptCredentials,
  maskSecretValue,
  signHmacSha256,
} from "./crypto";
import { checkQuota } from "./plans";
import { resetSaasStoreForTests } from "./store";

describe("WooJuris SaaS Billing & Multi-Tenant Platform", () => {
  beforeEach(() => {
    resetSaasStoreForTests();
  });

  it("criptografa e descriptografa credenciais de gateway com AES-256-GCM e mascara exibição", () => {
    const encrypted = encryptCredentials({ access_token: "sk_test_1234567890abcdef" });
    expect(encrypted.split(":")).toHaveLength(3);
    expect(encrypted).not.toContain("sk_test_1234567890abcdef");

    const plain = decryptCredentials(encrypted);
    expect(plain.access_token).toBe("sk_test_1234567890abcdef");
    expect(maskSecretValue("sk_test_1234567890abcdef")).toBe("sk_t••••cdef");
  });

  it("enforça limites de plano e ilimitado (-1)", () => {
    expect(checkQuota(1, 1, "OABs").allowed).toBe(false);
    expect(checkQuota(0, 1, "OABs").allowed).toBe(true);
    expect(checkQuota(999, -1, "processos").allowed).toBe(true);
  });

  it("rejeita webhook sem assinatura válida e liquida checkout com HMAC + idempotência", async () => {
    const secret = "whsec_test_woojuris_secret";
    upsertPlatformPaymentConnection({
      actorUserId: "user-platform-1",
      actorRole: "platform_ops",
      provider: "abacatepay",
      environment: "sandbox",
      credentials: { webhook_secret: secret },
    });

    const checkout = await startBillingCheckout({
      accountId: DEMO_ACCOUNTS.BETA_SP,
      accountName: "Silva & Mendes Advogados",
      customerEmail: "contato@silvamendes.example",
      actorUserId: "user-outra-banca",
      actorRole: "partner_admin",
      planCode: "banca_pro",
      provider: "abacatepay",
      appBaseUrl: "http://localhost:3000",
    });

    const payload = JSON.stringify({
      event_id: "evt_abacate_001",
      event: "billing.paid",
      data: {
        id: "pay_001",
        checkout_id: checkout.id,
        status: "paid",
        amount_cents: checkout.amount_cents,
      },
    });

    // 1. Sem assinatura -> 401
    const bad = processBillingWebhook({
      provider: "abacatepay",
      rawBody: payload,
      headers: new Headers({ "x-webhook-signature": "invalida" }),
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.status).toBe(401);

    // 2. Com assinatura válida -> liquida e ativa plano Banca Pro
    const sig = signHmacSha256(payload, secret);
    const ok = processBillingWebhook({
      provider: "abacatepay",
      rawBody: payload,
      headers: new Headers({ "x-webhook-signature": sig }),
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.settled).toBe(true);
      expect(ok.idempotentDuplicate).toBe(false);
    }

    const snap = getAccountBillingSnapshot(DEMO_ACCOUNTS.BETA_SP);
    expect(snap.subscription.status).toBe("active");
    expect(snap.subscription.plan_code).toBe("banca_pro");

    // 3. Replay do mesmo evento -> idempotente sem duplicar
    const replay = processBillingWebhook({
      provider: "abacatepay",
      rawBody: payload,
      headers: new Headers({ "x-webhook-signature": sig }),
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) {
      expect(replay.idempotentDuplicate).toBe(true);
      expect(replay.settled).toBe(false);
    }

    // 4. MRR do Console Platform atualizado (199 + 399 = 598)
    const platform = getPlatformOverview();
    expect(platform.metrics.mrr_cents).toBe(59800);
    expect(platform.metrics.active_tenants).toBe(2);
  });
});
