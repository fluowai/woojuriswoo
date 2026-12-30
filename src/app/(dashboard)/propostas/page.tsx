"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CheckCheck, Copy, ExternalLink, Plus, Rocket } from "lucide-react";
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

interface ProposalItem {
  id: string;
  public_token: string;
  client_name: string;
  client_email: string | null;
  practice_area: string;
  title: string;
  scope_summary: string;
  fee_model: string;
  upfront_cents: number;
  installment_count: number;
  installment_cents: number;
  success_fee_percent: number;
  total_cents: number;
  status: string;
  valid_until: string | null;
  accepted_by_name: string | null;
  converted_matter_id: string | null;
  converted_portal_token: string | null;
}

export default function PropostasPage() {
  const { userId } = useDemoPersona();
  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState("");
  const [upfrontReais, setUpfrontReais] = useState("1500");
  const [installments, setInstallments] = useState("3");
  const [installmentReais, setInstallmentReais] = useState("1000");
  const [successPct, setSuccessPct] = useState("10");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await legalFetch<{ proposals: ProposalItem[] }>("/api/legal/proposals");
    if (!res.ok) {
      setError({ message: res.error ?? "Erro ao carregar propostas", status: res.status });
    } else {
      setProposals(res.data?.proposals ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, userId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await legalFetch("/api/legal/proposals", {
      method: "POST",
      body: JSON.stringify({
        client_name: clientName,
        client_email: clientEmail,
        practice_area: "civel",
        title,
        scope_summary: scope,
        fee_model: Number(successPct) > 0 ? "hibrido" : "fixo",
        upfront_cents: Math.round(Number(upfrontReais || 0) * 100),
        installment_count: Number(installments || 1),
        installment_cents: Math.round(Number(installmentReais || 0) * 100),
        success_fee_percent: Number(successPct || 0),
      }),
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Proposta criada com link público de aceite.");
    setClientName("");
    setClientEmail("");
    setTitle("");
    setScope("");
    setShowForm(false);
    void load();
  };

  const handleConvert = async (proposalId: string) => {
    const res = await legalFetch<{
      alreadyConverted?: boolean;
      matterId?: string;
    }>("/api/legal/proposals", {
      method: "PATCH",
      body: JSON.stringify({ action: "convert", proposal_id: proposalId }),
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.data?.alreadyConverted
        ? "Esta proposta já havia sido convertida anteriormente."
        : "Pasta jurídica, contrato, parcelas e convite do Portal criados em 1 clique!",
    );
    void load();
  };

  const handleCopyLink = (token: string) => {
    const url = `${window.location.origin}/proposta/${token}`;
    void navigator.clipboard?.writeText(url);
    toast.success("Link público copiado para enviar no WhatsApp!");
  };

  if (loading) return <LegalLoadingState label="Carregando propostas comerciais..." />;
  if (error) {
    return (
      <LegalErrorState message={error.message} status={error.status} onRetry={load} />
    );
  }

  return (
    <div className="space-y-5">
      <LegalPageHeader
        title="Propostas & Fechamento de Contratos"
        description="Envie propostas com link público de aceite pelo WhatsApp e converta em 1 clique para Pasta Jurídica + Contrato + Parcelas + Portal do Cliente."
        badge="Comercial"
        actions={
          <Button size="sm" onClick={() => setShowForm((v) => !v)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Nova Proposta
          </Button>
        }
      />

      {showForm ? (
        <Card className="border-primary/30 bg-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Nova Proposta de Honorários</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Cliente</Label>
                <Input value={clientName} onChange={(e) => setClientName(e.target.value)} required />
              </div>
              <div>
                <Label>E-mail (opcional)</Label>
                <Input
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Título da proposta</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Ação de cobrança empresarial"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Escopo resumido</Label>
                <Input
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  placeholder="Descreva entregas, fases e o que está incluído"
                  required
                />
              </div>
              <div>
                <Label>Entrada (R$)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={upfrontReais}
                  onChange={(e) => setUpfrontReais(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Parcelas</Label>
                  <Input
                    type="number"
                    min="1"
                    max="60"
                    value={installments}
                    onChange={(e) => setInstallments(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Valor parcela (R$)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={installmentReais}
                    onChange={(e) => setInstallmentReais(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <Label>Êxito (%)</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={successPct}
                  onChange={(e) => setSuccessPct(e.target.value)}
                />
              </div>
              <div className="flex items-end justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Cancelar
                </Button>
                <Button type="submit">Criar proposta</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {proposals.map((p) => (
          <Card key={p.id} className="border-border bg-card">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{p.title}</CardTitle>
                  <p className="text-xs text-muted-foreground">{p.client_name}</p>
                </div>
                <StatusPill
                  label={p.status}
                  tone={
                    p.status === "convertida" || p.status === "aceita"
                      ? "success"
                      : p.status === "recusada"
                        ? "danger"
                        : "primary"
                  }
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-xs text-muted-foreground">{p.scope_summary}</p>
              <div className="rounded-lg bg-muted/40 p-3 text-xs">
                <div className="flex justify-between">
                  <span>Valor fixo total</span>
                  <span className="font-semibold">{formatBrl(p.total_cents)}</span>
                </div>
                {p.success_fee_percent > 0 ? (
                  <div className="mt-1 flex justify-between text-muted-foreground">
                    <span>Honorários de êxito</span>
                    <span>{p.success_fee_percent}%</span>
                  </div>
                ) : null}
                <div className="mt-1 flex justify-between text-muted-foreground">
                  <span>Validade</span>
                  <span>{formatDateBr(p.valid_until)}</span>
                </div>
                {p.accepted_by_name ? (
                  <div className="mt-1 flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                    <CheckCheck className="h-3.5 w-3.5" /> Aceita por {p.accepted_by_name}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => handleCopyLink(p.public_token)}>
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copiar link
                </Button>
                <Link href={`/proposta/${p.public_token}`} target="_blank">
                  <Button size="sm" variant="outline">
                    <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                    Abrir link
                  </Button>
                </Link>
                {p.status !== "convertida" ? (
                  <Button size="sm" onClick={() => handleConvert(p.id)}>
                    <Rocket className="mr-1.5 h-3.5 w-3.5" />
                    Converter em 1 clique
                  </Button>
                ) : p.converted_portal_token ? (
                  <Link href={`/portal-cliente/${p.converted_portal_token}`} target="_blank">
                    <Button size="sm" variant="secondary">
                      Abrir Portal do Cliente
                    </Button>
                  </Link>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
