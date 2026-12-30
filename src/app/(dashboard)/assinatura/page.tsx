"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, CreditCard, ExternalLink, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  formatBrl,
  legalFetch,
  useDemoPersona,
} from "@/components/legal/legal-client";
import {
  LegalErrorState,
  LegalLoadingState,
  LegalPageHeader,
  StatusPill,
} from "@/components/legal/legal-ui";
import {
  PAYMENT_PROVIDER_LABELS,
  PAYMENT_PROVIDERS,
  type PaymentProvider,
  type SaasPlan,
} from "@/lib/saas/types";

interface BillingSnapshot {
  subscription: {
    status: string;
    plan_code: string;
    provider: string | null;
  };
  plan: SaasPlan;
  trial_days_left: number | null;
  quotas: Record<
    string,
    { current: number; limit: number; allowed: boolean; remaining: number | null }
  >;
  available_plans: SaasPlan[];
  checkouts: Array<{
    id: string;
    plan_code: string;
    provider: string;
    amount_cents: number;
    status: string;
    checkout_url: string;
    payment_environment: string;
  }>;
}

const QUOTA_LABELS: Record<string, string> = {
  users: "Usuários da equipe",
  cases: "Processos monitorados",
  oab_monitors: "OABs no DJEN/CNJ",
  whatsapp_channels: "Canais WhatsApp",
  ai_messages_month: "Mensagens de IA / mês",
};

export default function AssinaturaPage() {
  const { userId } = useDemoPersona();
  const [data, setData] = useState<BillingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<PaymentProvider>("abacatepay");
  const [startingPlan, setStartingPlan] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await legalFetch<BillingSnapshot>("/api/billing/status");
    if (!res.ok) {
      setError(res.error ?? "Não foi possível carregar assinatura.");
    } else {
      setData(res.data ?? null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, userId]);

  const handleCheckout = async (planCode: string) => {
    setStartingPlan(planCode);
    const res = await legalFetch<{
      checkout: { checkout_url: string; payment_environment: string };
    }>("/api/billing/checkout", {
      method: "POST",
      body: JSON.stringify({ plan_code: planCode, provider }),
    });
    setStartingPlan(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `Checkout gerado via ${provider} (${res.data?.checkout.payment_environment}).`,
    );
    void load();
  };

  if (loading) return <LegalLoadingState label="Carregando assinatura e limites..." />;
  if (error || !data) {
    return <LegalErrorState message={error ?? "Sem dados de assinatura"} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <LegalPageHeader
        title="Assinatura & Planos SaaS"
        description="Gerencie o plano do seu escritório, acompanhe cotas em tempo real e realize pagamentos via Mercado Pago, PagBank, AbacatePay (Pix), Asaas ou Stripe."
        badge={data.plan.name}
      />

      <Card className="border-border bg-card">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-base">
            <span className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" />
              Uso atual — Plano {data.plan.name}
            </span>
            <StatusPill
              label={data.subscription.status === "active" ? "Ativo" : data.subscription.status}
              tone={data.subscription.status === "active" ? "success" : "warning"}
            />
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Object.entries(data.quotas).map(([key, q]) => (
            <div key={key} className="rounded-lg border border-border p-3 text-xs">
              <p className="text-muted-foreground">{QUOTA_LABELS[key] ?? key}</p>
              <p className="mt-1 text-lg font-bold">
                {q.current} / {q.limit < 0 ? "∞" : q.limit}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
        <span className="font-semibold text-foreground">Meio de pagamento:</span>
        {PAYMENT_PROVIDERS.map((p) => (
          <Button
            key={p}
            size="sm"
            variant={provider === p ? "default" : "outline"}
            onClick={() => setProvider(p)}
          >
            {PAYMENT_PROVIDER_LABELS[p]}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {data.available_plans.map((plan) => {
          const isCurrent = plan.code === data.subscription.plan_code;
          return (
            <Card
              key={plan.id}
              className={`flex flex-col border ${
                plan.highlight ? "border-primary shadow-sm" : "border-border"
              }`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  {plan.highlight ? (
                    <StatusPill label="Mais popular" tone="primary" />
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">{plan.description}</p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-4">
                <div className="space-y-3">
                  <p className="text-2xl font-bold">
                    {plan.price_cents ? formatBrl(plan.price_cents) : "Sob medida"}
                    <span className="text-xs font-normal text-muted-foreground">/mês</span>
                  </p>
                  <ul className="space-y-1.5 text-xs text-foreground/90">
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      {plan.max_users < 0 ? "Usuários ilimitados" : `Até ${plan.max_users} usuário(s)`}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      {plan.max_cases < 0 ? "Processos ilimitados" : `Até ${plan.max_cases} processos`}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      {plan.max_oab_monitors < 0
                        ? "OABs DJEN ilimitadas"
                        : `${plan.max_oab_monitors} OAB(s) no DJEN`}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      {plan.trial_days} dias grátis de avaliação
                    </li>
                  </ul>
                </div>

                <Button
                  className="w-full"
                  variant={isCurrent ? "outline" : "default"}
                  disabled={startingPlan === plan.code}
                  onClick={() => handleCheckout(plan.code)}
                >
                  {startingPlan === plan.code
                    ? "Gerando checkout..."
                    : isCurrent
                      ? "Renovar / Trocar meio"
                      : "Assinar este plano"}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {data.checkouts.length > 0 ? (
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Histórico de Checkouts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.checkouts.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-xs"
              >
                <div>
                  <span className="font-semibold uppercase">{c.plan_code}</span> ·{" "}
                  {c.provider} ({c.payment_environment}) · {formatBrl(c.amount_cents)}
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill
                    label={c.status}
                    tone={c.status === "paid" ? "success" : "warning"}
                  />
                  <a
                    href={c.checkout_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    Abrir <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
