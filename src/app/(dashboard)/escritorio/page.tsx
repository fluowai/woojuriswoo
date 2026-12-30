"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  CreditCard,
  FileSignature,
  Headphones,
  Landmark,
  MessageSquare,
  Sparkles,
  Trophy,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { DjenMonitorCard } from "@/components/legal/djen-monitor-card";

interface OverviewResponse {
  summary: {
    leads_triagem: number;
    propostas_abertas: number;
    propostas_valor_aberto_cents: number;
    pastas_ativas: number;
    processos_monitorados: number;
    oabs_monitoradas: number;
    comunicacoes_novas: number;
    prazos_pendentes_validacao: number;
    prazos_confirmados: number;
    tickets_suporte_abertos: number;
    tarefas_abertas: number;
    pontos_produtividade_concluidos: number;
    pontos_produtividade_totais: number;
    financeiro_receber_cents: number;
    financeiro_recebido_cents: number;
  };
  billing: {
    plan_name: string;
    status: string;
    trial_days_left: number | null;
  };
  onboarding: Array<{
    key: string;
    label: string;
    description: string;
    href: string;
    completed: boolean;
  }>;
  highlights: {
    recent_proposals: Array<{
      id: string;
      client_name: string;
      title: string;
      status: string;
      valid_until: string | null;
    }>;
    urgent_tickets: Array<{
      id: string;
      client_name: string;
      subject: string;
      priority: string;
      sla_due_at: string;
    }>;
    next_tasks: Array<{
      id: string;
      title: string;
      category: string;
      priority: string;
      productivity_points: number;
      assigned_name: string;
      status: string;
    }>;
  };
}

export default function Escritorio360Page() {
  const { userId } = useDemoPersona();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [summaryDemo, setSummaryDemo] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await legalFetch<OverviewResponse>("/api/legal/overview");
    if (!res.ok) {
      setError({ message: res.error ?? "Erro ao carregar painel 360º", status: res.status });
    } else {
      setData(res.data ?? null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, userId]);

  const handleCompleteTask = async (taskId: string) => {
    const res = await legalFetch("/api/legal/tasks", {
      method: "PATCH",
      body: JSON.stringify({ task_id: taskId, status: "concluida" }),
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Tarefa concluída e pontos somados ao escritório.");
    void load();
  };

  const handleTestPlainSummary = async () => {
    const res = await legalFetch<{ clientMessage: string }>("/api/legal/client-summary", {
      method: "POST",
      body: JSON.stringify({
        client_name: "Carlos Eduardo",
        matter_title: "Ação Indenizatória Porto Sul",
        technical_text:
          "Intimação das partes para manifestação sobre o laudo pericial no prazo de 15 dias úteis.",
      }),
    });
    if (res.ok && res.data) {
      setSummaryDemo(res.data.clientMessage);
    } else {
      toast.error(res.error);
    }
  };

  if (loading) return <LegalLoadingState label="Montando visão 360º do escritório..." />;
  if (error || !data) {
    return (
      <LegalErrorState
        message={error?.message ?? "Dados indisponíveis"}
        status={error?.status}
        onRetry={load}
      />
    );
  }

  const s = data.summary;
  const completedSteps = data.onboarding.filter((i) => i.completed).length;

  return (
    <div className="space-y-6">
      <LegalPageHeader
        title="Escritório 360º — Painel Único"
        description="Do atendimento inicial no WhatsApp ao fechamento da proposta, monitoramento DJEN/DataJud, prazos, tarefas, suporte ao cliente e financeiro."
        badge={`Plano ${data.billing.plan_name}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/propostas">
              <Button size="sm">
                <FileSignature className="mr-1.5 h-4 w-4" />
                Nova Proposta
              </Button>
            </Link>
            <Link href="/assinatura">
              <Button size="sm" variant="outline">
                <CreditCard className="mr-1.5 h-4 w-4" />
                Assinatura
              </Button>
            </Link>
          </div>
        }
      />

      {/* Fluxo Ponta a Ponta */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/inbox">
          <Card className="h-full border-border transition-colors hover:border-primary/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">1. Atendimento & Triagem</span>
                <MessageSquare className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 text-2xl font-bold">{s.leads_triagem}</p>
              <p className="text-xs text-muted-foreground">leads ativos no funil jurídico</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/propostas">
          <Card className="h-full border-border transition-colors hover:border-primary/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">2. Fechamento Comercial</span>
                <FileSignature className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 text-2xl font-bold">{s.propostas_abertas}</p>
              <p className="text-xs text-muted-foreground">
                {formatBrl(s.propostas_valor_aberto_cents)} em propostas abertas
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/cases">
          <Card className="h-full border-border transition-colors hover:border-primary/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">3. Processos & DJEN</span>
                <Landmark className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 text-2xl font-bold">{s.processos_monitorados}</p>
              <p className="text-xs text-muted-foreground">
                {s.oabs_monitoradas} OAB(s) · {s.comunicacoes_novas} aviso(s) novo(s)
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/deadlines">
          <Card className="h-full border-border transition-colors hover:border-primary/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">4. Prazos</span>
                <Clock className="h-4 w-4 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-bold">{s.prazos_pendentes_validacao}</p>
              <p className="text-xs text-muted-foreground">
                aguardando validação ({s.prazos_confirmados} confirmados)
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/suporte">
          <Card className="h-full border-border transition-colors hover:border-primary/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">5. Suporte ao Cliente</span>
                <Headphones className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 text-2xl font-bold">{s.tickets_suporte_abertos}</p>
              <p className="text-xs text-muted-foreground">chamados abertos no portal/WhatsApp</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/finance">
          <Card className="h-full border-border transition-colors hover:border-primary/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">6. A Receber</span>
                <Wallet className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-bold">{formatBrl(s.financeiro_receber_cents)}</p>
              <p className="text-xs text-muted-foreground">
                {formatBrl(s.financeiro_recebido_cents)} já recebidos
              </p>
            </CardContent>
          </Card>
        </Link>

        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">7. Produtividade</span>
              <Trophy className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">
              {s.pontos_produtividade_concluidos}/{s.pontos_produtividade_totais} pts
            </p>
            <p className="text-xs text-muted-foreground">
              {s.tarefas_abertas} tarefa(s) em andamento
            </p>
          </CardContent>
        </Card>

        <Link href="/assinatura">
          <Card className="h-full border-primary/30 bg-primary/5">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-primary">8. Plano SaaS</span>
                <StatusPill
                  label={data.billing.status === "active" ? "Ativo" : "Trial"}
                  tone={data.billing.status === "active" ? "success" : "warning"}
                />
              </div>
              <p className="mt-2 text-2xl font-bold text-foreground">{data.billing.plan_name}</p>
              <p className="text-xs text-muted-foreground">
                {data.billing.trial_days_left !== null
                  ? `${data.billing.trial_days_left} dias restantes de teste`
                  : "Renovação automática ativa"}
              </p>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Monitoramento DJEN */}
      <DjenMonitorCard />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Tarefas & Produtividade */}
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-base">
              <span>Fila de Tarefas (Pontuação)</span>
              <span className="text-xs font-normal text-muted-foreground">
                Inspirado em ADVBOX & Astrea
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.highlights.next_tasks.map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{task.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {task.assigned_name} · {task.productivity_points} pts
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleCompleteTask(task.id)}
                >
                  Concluir
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Onboarding Guiado */}
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-base">
              <span>Checklist de Implantação do Escritório</span>
              <StatusPill label={`${completedSteps}/${data.onboarding.length}`} tone="primary" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.onboarding.map((step) => (
              <Link
                key={step.key}
                href={step.href}
                className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5 text-xs transition-colors hover:bg-muted/50"
              >
                <div className="flex items-center gap-2.5">
                  {step.completed ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <div>
                    <p className="font-medium text-foreground">{step.label}</p>
                    <p className="text-muted-foreground">{step.description}</p>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Tradutor em Linguagem Simples */}
      <Card className="border-border bg-card">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Resumo em Linguagem Simples (WhatsApp & Portal)
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Traduz intimações técnicas para o cliente sem juridiquês, sempre respeitando sigilo e revisão humana.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={handleTestPlainSummary}>
            Gerar exemplo de resumo
          </Button>
        </CardHeader>
        {summaryDemo ? (
          <CardContent>
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-foreground">
              {summaryDemo}
            </div>
          </CardContent>
        ) : null}
      </Card>

      {/* Suporte & Propostas Recentes */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base">Chamados de Suporte Abertos</CardTitle>
            <Link href="/suporte" className="text-xs text-primary hover:underline">
              Ver todos
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.highlights.urgent_tickets.map((t) => (
              <div key={t.id} className="rounded-lg border border-border p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{t.client_name}</span>
                  <StatusPill
                    label={t.priority}
                    tone={t.priority === "alta" || t.priority === "urgente" ? "danger" : "warning"}
                  />
                </div>
                <p className="mt-1 text-foreground/90">{t.subject}</p>
                <p className="mt-1 text-muted-foreground">SLA até {formatDateBr(t.sla_due_at)}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base">Propostas Comerciais Recentes</CardTitle>
            <Link href="/propostas" className="text-xs text-primary hover:underline">
              Gerenciar
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.highlights.recent_proposals.map((p) => (
              <div key={p.id} className="rounded-lg border border-border p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{p.client_name}</span>
                  <StatusPill
                    label={p.status}
                    tone={p.status === "aceita" || p.status === "convertida" ? "success" : "primary"}
                  />
                </div>
                <p className="mt-1 text-foreground/90">{p.title}</p>
                <p className="mt-1 text-muted-foreground">Validade: {formatDateBr(p.valid_until)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
