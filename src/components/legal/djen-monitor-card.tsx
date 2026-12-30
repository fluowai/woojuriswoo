"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, Plus, Radar, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateBr, legalFetch } from "./legal-client";
import { StatusPill } from "./legal-ui";

interface OabMonitor {
  id: string;
  lawyer_name: string;
  oab_number: string;
  oab_uf: string;
  is_active: boolean;
  last_synced_at: string | null;
  last_sync_status: string;
  last_sync_message: string | null;
  publications_found_total: number;
}

interface DjenPublication {
  id: string;
  externalId: string;
  cnjNumber: string | null;
  tribunalSigla: string;
  orgaoJulgador: string;
  communicationType: string;
  dataDisponibilizacao: string;
  dataPublicacaoEstimada: string;
  inicioPrazoEstimado: string;
  textoResumo: string;
  certidaoUrl: string | null;
}

export function DjenMonitorCard() {
  const [monitors, setMonitors] = useState<OabMonitor[]>([]);
  const [publications, setPublications] = useState<DjenPublication[]>([]);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [lawyerName, setLawyerName] = useState("");
  const [oabNumber, setOabNumber] = useState("");
  const [oabUf, setOabUf] = useState("SC");

  const load = useCallback(async () => {
    const res = await legalFetch<{
      monitors: OabMonitor[];
      publications: DjenPublication[];
    }>("/api/legal/djen");
    if (res.ok && res.data) {
      setMonitors(res.data.monitors);
      setPublications(res.data.publications);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await legalFetch("/api/legal/djen", {
      method: "POST",
      body: JSON.stringify({
        action: "add_monitor",
        lawyer_name: lawyerName,
        oab_number: oabNumber,
        oab_uf: oabUf,
      }),
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("OAB adicionada ao monitoramento DJEN/CNJ.");
    setLawyerName("");
    setOabNumber("");
    setShowForm(false);
    void load();
  };

  const handleSync = async (monitorId: string) => {
    setSyncingId(monitorId);
    const res = await legalFetch<{ outcome?: { message?: string } }>("/api/legal/djen", {
      method: "POST",
      body: JSON.stringify({ action: "sync", monitor_id: monitorId }),
    });
    setSyncingId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.data?.outcome?.message ?? "Sincronização DJEN concluída.");
    void load();
  };

  return (
    <Card className="border-border bg-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Radar className="h-4 w-4 text-primary" />
            Monitoramento Oficial DJEN / CNJ (por OAB)
          </CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Distingue automaticamente disponibilização, publicação estimada e início do prazo (CPC art. 224 §§ 2º e 3º). Requer validação humana.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setShowForm((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Adicionar OAB
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {showForm ? (
          <form
            onSubmit={handleAdd}
            className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-4"
          >
            <div className="sm:col-span-2">
              <Label htmlFor="djen-lawyer">Advogado(a)</Label>
              <Input
                id="djen-lawyer"
                value={lawyerName}
                onChange={(e) => setLawyerName(e.target.value)}
                placeholder="Ex.: Dra. Helena Costa"
                required
              />
            </div>
            <div>
              <Label htmlFor="djen-num">Nº OAB</Label>
              <Input
                id="djen-num"
                value={oabNumber}
                onChange={(e) => setOabNumber(e.target.value)}
                placeholder="45812"
                required
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="w-20">
                <Label htmlFor="djen-uf">UF</Label>
                <Input
                  id="djen-uf"
                  value={oabUf}
                  maxLength={2}
                  onChange={(e) => setOabUf(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <Button type="submit" size="sm">
                Salvar
              </Button>
            </div>
          </form>
        ) : null}

        <div className="grid gap-2 md:grid-cols-2">
          {monitors.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium">{m.lawyer_name}</span>
                  <StatusPill label={`OAB ${m.oab_number}/${m.oab_uf}`} tone="primary" />
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {m.last_sync_message ?? "Sem sincronização recente."}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={syncingId === m.id}
                onClick={() => handleSync(m.id)}
              >
                <RefreshCw
                  className={`mr-1.5 h-3.5 w-3.5 ${syncingId === m.id ? "animate-spin" : ""}`}
                />
                Sincronizar
              </Button>
            </div>
          ))}
        </div>

        {publications.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Últimas publicações capturadas ({publications.length})
            </p>
            <div className="space-y-2">
              {publications.slice(0, 5).map((pub) => (
                <div
                  key={pub.id}
                  className="rounded-lg border border-border bg-muted/20 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill label={pub.tribunalSigla} tone="primary" />
                      <span className="font-semibold text-foreground">
                        {pub.cnjNumber ?? "Processo não informado"}
                      </span>
                      <span className="text-muted-foreground">{pub.communicationType}</span>
                    </div>
                    {pub.certidaoUrl ? (
                      <a
                        href={pub.certidaoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        Certidão PDF <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-foreground/90">{pub.textoResumo}</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                    <span>Disp.: {formatDateBr(pub.dataDisponibilizacao)}</span>
                    <span>Pub. est.: {formatDateBr(pub.dataPublicacaoEstimada)}</span>
                    <span className="font-medium text-amber-700 dark:text-amber-300">
                      Início prazo est.: {formatDateBr(pub.inicioPrazoEstimado)} (validar feriados locais)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
