"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatBrl, formatDateBr } from "@/components/legal/legal-client";

interface PublicProposal {
  client_name: string;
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
  accepted_at: string | null;
  accepted_by_name: string | null;
}

export default function PublicProposalPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [proposal, setProposal] = useState<PublicProposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/legal/proposals/public?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Proposta indisponível");
        setProposal(json.proposal);
        setName(json.proposal?.client_name ?? "");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Erro ao carregar"));
  }, [token]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const res = await fetch("/api/legal/proposals/public", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, accepted_by_name: name }),
    });
    const json = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setError(json.error ?? "Não foi possível registrar o aceite.");
      return;
    }
    setProposal((prev) =>
      prev
        ? {
            ...prev,
            status: json.status,
            accepted_at: json.accepted_at,
            accepted_by_name: json.accepted_by_name,
          }
        : prev,
    );
  };

  return (
    <main className="min-h-screen bg-muted/30 px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center gap-2 text-primary">
          <Scale className="h-6 w-6" />
          <span className="text-lg font-bold tracking-tight">Proposta de Honorários</span>
        </div>

        {error ? (
          <Card className="border-destructive/40">
            <CardContent className="py-8 text-center text-sm text-destructive">
              {error}
            </CardContent>
          </Card>
        ) : !proposal ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              Carregando proposta...
            </CardContent>
          </Card>
        ) : (
          <Card className="border-border bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="text-xl">{proposal.title}</CardTitle>
              <p className="text-sm text-muted-foreground">
                Preparada para <strong>{proposal.client_name}</strong> · válida até{" "}
                {formatDateBr(proposal.valid_until)}
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Escopo do serviço
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                  {proposal.scope_summary}
                </p>
              </div>

              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-4 text-sm">
                <div className="flex justify-between">
                  <span>Valor fixo total</span>
                  <strong className="text-base">{formatBrl(proposal.total_cents)}</strong>
                </div>
                {proposal.upfront_cents > 0 ? (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Entrada</span>
                    <span>{formatBrl(proposal.upfront_cents)}</span>
                  </div>
                ) : null}
                {proposal.installment_cents > 0 ? (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Parcelamento</span>
                    <span>
                      {proposal.installment_count}x de {formatBrl(proposal.installment_cents)}
                    </span>
                  </div>
                ) : null}
                {proposal.success_fee_percent > 0 ? (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Honorários de êxito</span>
                    <span>{proposal.success_fee_percent}% ao final</span>
                  </div>
                ) : null}
              </div>

              {proposal.status === "aceita" || proposal.status === "convertida" ? (
                <div className="flex items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <div>
                    <p className="font-semibold">Proposta aceita com sucesso</p>
                    <p className="text-xs">
                      Confirmada por {proposal.accepted_by_name} em{" "}
                      {formatDateBr(proposal.accepted_at)}. O escritório dará início à contratação e ao seu acesso ao Portal do Cliente.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAccept} className="space-y-3 border-t border-border pt-4">
                  <div>
                    <Label htmlFor="accept-name">Nome completo para aceite</Label>
                    <Input
                      id="accept-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? "Registrando aceite..." : "Aceitar proposta de honorários"}
                  </Button>
                  <p className="text-center text-[11px] text-muted-foreground">
                    Ao aceitar, a equipe jurídica receberá notificação imediata para formalizar o contrato e liberar o Portal do Cliente.
                  </p>
                </form>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
