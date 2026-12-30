"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Headphones, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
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

interface Ticket {
  id: string;
  client_name: string;
  matter_title: string | null;
  subject: string;
  category: string;
  channel: string;
  priority: string;
  status: string;
  sla_due_at: string;
  messages: Array<{
    id: string;
    author_type: string;
    author_name: string;
    body: string;
    created_at: string;
  }>;
}

export default function SuportePage() {
  const { userId } = useDemoPersona();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [showNew, setShowNew] = useState(false);
  const [clientName, setClientName] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await legalFetch<{ tickets: Ticket[] }>("/api/legal/support");
    if (!res.ok) {
      setError({ message: res.error ?? "Erro ao carregar suporte", status: res.status });
    } else {
      setTickets(res.data?.tickets ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, userId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await legalFetch("/api/legal/support", {
      method: "POST",
      body: JSON.stringify({
        client_name: clientName,
        subject,
        message,
        channel: "portal",
        priority: "media",
      }),
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Chamado registrado com SLA automático.");
    setClientName("");
    setSubject("");
    setMessage("");
    setShowNew(false);
    void load();
  };

  const handleReply = async (ticketId: string, resolve = false) => {
    const reply = replyDrafts[ticketId]?.trim();
    if (!reply && !resolve) return;
    const res = await legalFetch("/api/legal/support", {
      method: "PATCH",
      body: JSON.stringify({
        ticket_id: ticketId,
        reply,
        status: resolve ? "resolvido" : "em_atendimento",
      }),
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(resolve ? "Chamado resolvido!" : "Resposta enviada ao cliente.");
    setReplyDrafts((prev) => ({ ...prev, [ticketId]: "" }));
    void load();
  };

  if (loading) return <LegalLoadingState label="Carregando central de suporte..." />;
  if (error) {
    return (
      <LegalErrorState message={error.message} status={error.status} onRetry={load} />
    );
  }

  return (
    <div className="space-y-5">
      <LegalPageHeader
        title="Suporte ao Cliente (Portal & WhatsApp)"
        description="Centralize dúvidas de andamentos, boletos e documentos com SLA por prioridade e histórico auditável."
        badge="Pós-venda"
        actions={
          <Button size="sm" onClick={() => setShowNew((v) => !v)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Novo Chamado
          </Button>
        }
      />

      {showNew ? (
        <Card className="border-primary/30 bg-card">
          <CardContent className="pt-4">
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Cliente</Label>
                <Input value={clientName} onChange={(e) => setClientName(e.target.value)} required />
              </div>
              <div>
                <Label>Assunto</Label>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} required />
              </div>
              <div className="sm:col-span-2">
                <Label>Mensagem</Label>
                <Input value={message} onChange={(e) => setMessage(e.target.value)} required />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="outline" onClick={() => setShowNew(false)}>
                  Cancelar
                </Button>
                <Button type="submit">Abrir chamado</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-4">
        {tickets.map((t) => (
          <Card key={t.id} className="border-border bg-card">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Headphones className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">{t.subject}</CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill label={t.channel} tone="neutral" />
                  <StatusPill
                    label={t.priority}
                    tone={t.priority === "alta" || t.priority === "urgente" ? "danger" : "warning"}
                  />
                  <StatusPill
                    label={t.status}
                    tone={t.status === "resolvido" ? "success" : "primary"}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {t.client_name} {t.matter_title ? `· ${t.matter_title}` : ""} · SLA:{" "}
                {formatDateBr(t.sla_due_at)}
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                {t.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg p-3 text-xs ${
                      m.author_type === "equipe"
                        ? "border border-primary/20 bg-primary/5"
                        : "border border-border bg-muted/40"
                    }`}
                  >
                    <p className="font-semibold text-foreground">{m.author_name}</p>
                    <p className="mt-0.5 text-foreground/90">{m.body}</p>
                  </div>
                ))}
              </div>
              {t.status !== "resolvido" ? (
                <div className="flex flex-wrap gap-2">
                  <Input
                    className="flex-1"
                    placeholder="Escreva uma resposta clara ao cliente..."
                    value={replyDrafts[t.id] ?? ""}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                    }
                  />
                  <Button size="sm" onClick={() => handleReply(t.id, false)}>
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                    Responder
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleReply(t.id, true)}>
                    Resolver
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
