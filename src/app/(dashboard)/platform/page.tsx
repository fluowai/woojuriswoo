"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Building2, KeyRound, ShieldCheck, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatBrl,
  formatDateBr,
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

interface PlatformData {
  metrics: {
    mrr_cents: number;
    arr_cents: number;
    total_tenants: number;
    active_tenants: number;
    trialing_tenants: number;
    past_due_tenants: number;
  };
  tenants: Array<{
    id: string;
    account_id: string;
    account_name: string;
    plan_name: string;
    plan_code: string;
    status: string;
    price_cents: number;
    trial_days_left: number | null;
  }>;
  plans: SaasPlan[];
  payment_connections: Array<{
    id: string;
    provider: PaymentProvider;
    environment: string;
    status: string;
    credentials_masked: Record<string, string>;
    last_error: string | null;
  }>;
  recent_audit: Array<{
    id: string;
    actor_role: string;
    operation: string;
    outcome: string;
    summary: string;
    created_at: string;
  }>;
}

export default function PlatformConsolePage() {
  const { userId } = useDemoPersona();
  const [data, setData] = useState<PlatformData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  const [connProvider, setConnProvider] = useState<PaymentProvider>("mercadopago");
  const [connEnv, setConnEnv] = useState<"sandbox" | "production">("sandbox");
  const [connToken, setConnToken] = useState("");
  const [connWebhookSecret, setConnWebhookSecret] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await legalFetch<PlatformData>("/api/platform/tenants");
    if (!res.ok) {
      setError({ message: res.error ?? "Acesso restrito ao console SaaS", status: res.status });
    } else {
      setData(res.data ?? null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, userId]);

  const handleSaveGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await legalFetch("/api/platform/payment-connections", {
      method: "POST",
      body: JSON.stringify({
        provider: connProvider,
        environment: connEnv,
        credentials: {
          access_token: connToken,
          api_key: connToken,
          secret_key: connToken,
          webhook_secret: connWebhookSecret,
        },
      }),
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Conexão salva com criptografia AES-256-GCM.");
    setConnToken("");
    setConnWebhookSecret("");
    void load();
  };

  if (loading) return <LegalLoadingState label="Carregando Console SaaS..." />;
  if (error || !data) {
    return (
      <LegalErrorState
        message={
          error?.message ??
          "Apenas perfis platform_ops e reseller_admin podem operar o Console SaaS."
        }
        status={error?.status}
        onRetry={load}
      />
    );
  }

  return (
    <div className="space-y-6">
      <LegalPageHeader
        title="Console SaaS & Revenda White Label"
        description="MRR/ARR, gestão de escritórios assinantes, gateways de pagamento criptografados e auditoria — sem acesso rotineiro ao conteúdo sigiloso dos processos."
        badge="Platform Ops"
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border">
          <CardContent className="p-4">
            <p className="flex items-center justify-between text-xs text-muted-foreground">
              MRR Atual <TrendingUp className="h-4 w-4 text-emerald-500" />
            </p>
            <p className="mt-2 text-2xl font-bold">{formatBrl(data.metrics.mrr_cents)}</p>
            <p className="text-xs text-muted-foreground">ARR {formatBrl(data.metrics.arr_cents)}</p>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4">
            <p className="flex items-center justify-between text-xs text-muted-foreground">
              Escritórios <Building2 className="h-4 w-4 text-primary" />
            </p>
            <p className="mt-2 text-2xl font-bold">{data.metrics.total_tenants}</p>
            <p className="text-xs text-muted-foreground">
              {data.metrics.active_tenants} ativo(s) · {data.metrics.trialing_tenants} em trial
            </p>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Gateways Configurados</p>
            <p className="mt-2 text-2xl font-bold">{data.payment_connections.length}</p>
            <p className="text-xs text-muted-foreground">AES-256-GCM em repouso</p>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4">
            <p className="flex items-center justify-between text-xs text-muted-foreground">
              Sigilo Jurídico <ShieldCheck className="h-4 w-4 text-emerald-500" />
            </p>
            <p className="mt-2 text-lg font-bold">Isolamento ativo</p>
            <p className="text-xs text-muted-foreground">Acesso a pastas exige break-glass</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border bg-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Escritórios Assinantes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.tenants.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
            >
              <div>
                <p className="font-semibold">{t.account_name}</p>
                <p className="text-xs text-muted-foreground">
                  Plano {t.plan_name} · {formatBrl(t.price_cents)}/mês
                </p>
              </div>
              <StatusPill
                label={t.status === "active" ? "Ativo" : t.status}
                tone={t.status === "active" ? "success" : "warning"}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-border bg-card">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-primary" />
            Configurar Gateway de Pagamento (Criptografado)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSaveGateway} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label>Provedor</Label>
              <select
                value={connProvider}
                onChange={(e) => setConnProvider(e.target.value as PaymentProvider)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                {PAYMENT_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {PAYMENT_PROVIDER_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Ambiente</Label>
              <select
                value={connEnv}
                onChange={(e) => setConnEnv(e.target.value as "sandbox" | "production")}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                <option value="sandbox">Sandbox</option>
                <option value="production">Produção</option>
              </select>
            </div>
            <div>
              <Label>Token / API Key</Label>
              <Input
                type="password"
                value={connToken}
                onChange={(e) => setConnToken(e.target.value)}
                placeholder="Cole a chave do gateway"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label>Webhook Secret</Label>
                <Input
                  type="password"
                  value={connWebhookSecret}
                  onChange={(e) => setConnWebhookSecret(e.target.value)}
                  placeholder="Segredo HMAC"
                />
              </div>
              <Button type="submit" size="sm">
                Salvar
              </Button>
            </div>
          </form>

          <div className="grid gap-2 md:grid-cols-2">
            {data.payment_connections.map((c) => (
              <div key={c.id} className="rounded-lg border border-border p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase">{c.provider}</span>
                  <StatusPill
                    label={`${c.environment} · ${c.status}`}
                    tone={c.status === "active" ? "success" : "warning"}
                  />
                </div>
                {c.last_error ? (
                  <p className="mt-1 text-muted-foreground">{c.last_error}</p>
                ) : null}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="border-border bg-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Auditoria Platform</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.recent_audit.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs"
            >
              <div>
                <span className="font-semibold">{a.operation}</span> — {a.summary}
              </div>
              <span className="text-muted-foreground">{formatDateBr(a.created_at)}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
