// ============================================================
// WooJuris — Cliente Oficial da API Pública do DJEN / CNJ
//
// Endpoint oficial (produção, sem API key):
//   GET https://comunicaapi.pje.jus.br/api/v1/comunicacao
//   GET https://comunicaapi.pje.jus.br/api/v1/comunicacao/{hash}/certidao
//
// Regras críticas de domínio (CPC art. 224 §§ 2º e 3º):
//   1. `dataDisponibilizacao` != `dataPublicacao` != `inicioPrazo`
//   2. `dataPublicacao` = 1º dia útil seguinte à disponibilização
//   3. `inicioPrazo` = 1º dia útil seguinte à publicação
//   4. Fuso obrigatório: `America/Sao_Paulo`
//   5. Janela recomendada: ontem + hoje, com deduplicação por `id`
//   6. HTTP 403 geralmente indica geo-bloqueio fora do Brasil —
//      exigir deploy em região BR (`sa-east-1` / `southamerica-east1`).
//   7. Nenhum item do DJEN cria prazo `confirmado` automaticamente!
// ============================================================

export const DJEN_API_BASE = "https://comunicaapi.pje.jus.br/api/v1";

export interface DjenQueryParams {
  numeroOab?: string;
  ufOab?: string;
  numeroProcesso?: string;
  siglaTribunal?: string;
  dataDisponibilizacaoInicio: string; // YYYY-MM-DD
  dataDisponibilizacaoFim: string; // YYYY-MM-DD
  pagina?: number;
  itensPorPagina?: number;
}

export interface DjenRawItem {
  id: number | string;
  hash?: string;
  data_disponibilizacao?: string;
  datadisponibilizacao?: string;
  siglaTribunal?: string;
  tipoComunicacao?: string;
  nomeOrgao?: string;
  texto?: string;
  numero_processo?: string;
  numeroprocessocommascara?: string;
}

export interface DjenNormalizedPublication {
  externalId: string;
  hash: string | null;
  cnjNumber: string | null;
  tribunalSigla: string;
  orgaoJulgador: string;
  communicationType: string;
  dataDisponibilizacao: string; // YYYY-MM-DD
  dataPublicacaoEstimada: string; // CPC art. 224 § 2º
  inicioPrazoEstimado: string; // CPC art. 224 § 3º
  textoResumo: string;
  textoCompleto: string;
  certidaoUrl: string | null;
  requiresHumanValidation: true;
}

export type DjenSyncOutcome =
  | {
      status: "ok" | "homologacao";
      windowStart: string;
      windowEnd: string;
      items: DjenNormalizedPublication[];
      duplicatesSkipped: number;
      message: string;
    }
  | {
      status: "geo_blocked" | "rate_limited" | "erro";
      windowStart: string;
      windowEnd: string;
      items: DjenNormalizedPublication[];
      duplicatesSkipped: number;
      httpStatus?: number;
      message: string;
    };

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatIsoUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function nextBusinessDayUtc(
  isoDate: string,
  holidays: ReadonlySet<string> = new Set(),
): string {
  const cursor = parseIsoUtc(isoDate);
  while (true) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const dow = cursor.getUTCDay();
    const iso = formatIsoUtc(cursor);
    if (dow !== 0 && dow !== 6 && !holidays.has(iso)) {
      return iso;
    }
  }
}

/**
 * Aplica a regra do CPC art. 224 §§ 2º e 3º:
 *   Disponibilização (D) -> Publicação (1º dia útil após D) -> Início do prazo (1º dia útil após Publicação).
 *   * Sempre sujeito à conferência de feriados/suspensões locais!
 */
export function computeCpc224Dates(
  dataDisponibilizacao: string,
  holidays: ReadonlySet<string> = new Set(),
) {
  const dataPublicacaoEstimada = nextBusinessDayUtc(dataDisponibilizacao, holidays);
  const inicioPrazoEstimado = nextBusinessDayUtc(dataPublicacaoEstimada, holidays);
  return {
    dataDisponibilizacao: dataDisponibilizacao.slice(0, 10),
    dataPublicacaoEstimada,
    inicioPrazoEstimado,
  };
}

/**
 * Calcula a janela recomendada "ontem + hoje" no fuso oficial `America/Sao_Paulo`.
 */
export function getSaoPauloSyncWindow(now: Date = new Date()): {
  start: string;
  end: string;
} {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const end = formatter.format(now);
  const yesterday = parseIsoUtc(end);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return {
    start: formatIsoUtc(yesterday),
    end,
  };
}

function summarizeText(raw: string): string {
  const plain = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= 220) return plain;
  return `${plain.slice(0, 217)}...`;
}

export function normalizeDjenItem(
  item: DjenRawItem,
  holidays: ReadonlySet<string> = new Set(),
): DjenNormalizedPublication {
  const rawDisp =
    item.data_disponibilizacao ??
    item.datadisponibilizacao ??
    getSaoPauloSyncWindow().end;
  const dates = computeCpc224Dates(rawDisp, holidays);
  const rawText = String(item.texto ?? "").trim();
  const cnj = item.numeroprocessocommascara ?? item.numero_processo ?? null;
  const hash = item.hash ? String(item.hash) : null;

  return {
    externalId: String(item.id),
    hash,
    cnjNumber: cnj,
    tribunalSigla: item.siglaTribunal ?? "TJ",
    orgaoJulgador: item.nomeOrgao ?? "Órgão julgador",
    communicationType: item.tipoComunicacao ?? "Intimação",
    dataDisponibilizacao: dates.dataDisponibilizacao,
    dataPublicacaoEstimada: dates.dataPublicacaoEstimada,
    inicioPrazoEstimado: dates.inicioPrazoEstimado,
    textoResumo: summarizeText(rawText || "Publicação recebida do DJEN/CNJ."),
    textoCompleto: rawText,
    certidaoUrl: hash ? `${DJEN_API_BASE}/comunicacao/${hash}/certidao` : null,
    requiresHumanValidation: true,
  };
}

export function deduplicateDjenItems(
  items: DjenNormalizedPublication[],
  existingExternalIds: ReadonlySet<string>,
): { unique: DjenNormalizedPublication[]; duplicatesSkipped: number } {
  const seen = new Set(existingExternalIds);
  const unique: DjenNormalizedPublication[] = [];
  let duplicatesSkipped = 0;

  for (const item of items) {
    if (seen.has(item.externalId)) {
      duplicatesSkipped++;
      continue;
    }
    seen.add(item.externalId);
    unique.push(item);
  }
  return { unique, duplicatesSkipped };
}

export function buildDjenSearchUrl(params: DjenQueryParams): string {
  const sp = new URLSearchParams();
  if (params.numeroOab) sp.set("numeroOab", params.numeroOab.replace(/\D/g, ""));
  if (params.ufOab) sp.set("ufOab", params.ufOab.toUpperCase().slice(0, 2));
  if (params.numeroProcesso) {
    sp.set("numeroProcesso", params.numeroProcesso.replace(/\D/g, ""));
  }
  if (params.siglaTribunal) sp.set("siglaTribunal", params.siglaTribunal.toUpperCase());
  sp.set("dataDisponibilizacaoInicio", params.dataDisponibilizacaoInicio);
  sp.set("dataDisponibilizacaoFim", params.dataDisponibilizacaoFim);
  sp.set("pagina", String(params.pagina ?? 1));
  sp.set("itensPorPagina", String(params.itensPorPagina ?? 50));
  return `${DJEN_API_BASE}/comunicacao?${sp.toString()}`;
}

export async function fetchDjenPublications(
  params: DjenQueryParams & {
    existingExternalIds?: ReadonlySet<string>;
    holidays?: ReadonlySet<string>;
    fetchImpl?: typeof fetch;
    maxRetries?: number;
    useHomologationFallback?: boolean;
  },
): Promise<DjenSyncOutcome> {
  const fetchFn = params.fetchImpl ?? fetch;
  const maxRetries = Math.max(0, params.maxRetries ?? 2);
  const existing = params.existingExternalIds ?? new Set<string>();
  const url = buildDjenSearchUrl(params);

  let lastStatus: number | undefined;
  let lastError = "";

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchFn(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "WooJuris-SaaS/1.0 (+djen-sync)",
        },
        signal: AbortSignal.timeout(12_000),
      });
      lastStatus = res.status;

      if (res.status === 403) {
        return {
          status: "geo_blocked",
          windowStart: params.dataDisponibilizacaoInicio,
          windowEnd: params.dataDisponibilizacaoFim,
          items: [],
          duplicatesSkipped: 0,
          httpStatus: 403,
          message:
            "API do DJEN/CNJ retornou HTTP 403 (bloqueio geográfico provável fora do Brasil). Implante o backend em região Brasil (ex.: sa-east-1 / southamerica-east1) para coleta direta.",
        };
      }

      if (res.status === 429) {
        return {
          status: "rate_limited",
          windowStart: params.dataDisponibilizacaoInicio,
          windowEnd: params.dataDisponibilizacaoFim,
          items: [],
          duplicatesSkipped: 0,
          httpStatus: 429,
          message:
            "Limite de taxa atingido no DJEN/CNJ (HTTP 429). Aguarde alguns minutos antes de sincronizar novamente.",
        };
      }

      if (res.status >= 500 && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        continue;
      }

      if (!res.ok) {
        lastError = `DJEN retornou HTTP ${res.status}.`;
        break;
      }

      const payload = (await res.json()) as {
        items?: DjenRawItem[];
        data?: DjenRawItem[];
      };
      const rawList = Array.isArray(payload.items)
        ? payload.items
        : Array.isArray(payload.data)
          ? payload.data
          : [];
      const normalized = rawList.map((row) =>
        normalizeDjenItem(row, params.holidays),
      );
      const { unique, duplicatesSkipped } = deduplicateDjenItems(
        normalized,
        existing,
      );

      return {
        status: "ok",
        windowStart: params.dataDisponibilizacaoInicio,
        windowEnd: params.dataDisponibilizacaoFim,
        items: unique,
        duplicatesSkipped,
        message: `Sincronização concluída: ${unique.length} nova(s) publicação(ões), ${duplicatesSkipped} duplicada(s) ignorada(s).`,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Falha de rede ao consultar DJEN.";
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
      }
    }
  }

  if (params.useHomologationFallback) {
    const oabTag = params.numeroOab ? `${params.numeroOab}/${params.ufOab ?? "SC"}` : "CNJ";
    const sample = normalizeDjenItem(
      {
        id: `demo-djen-${oabTag}-${params.dataDisponibilizacaoFim}`,
        hash: "exemplo-certidao-homologacao",
        data_disponibilizacao: params.dataDisponibilizacaoFim,
        siglaTribunal: params.siglaTribunal ?? "TJSC",
        tipoComunicacao: "Intimação",
        nomeOrgao: "2ª Vara Cível da Comarca da Capital",
        numeroprocessocommascara:
          params.numeroProcesso ?? "5012345-67.2026.8.24.0023",
        texto:
          "Intimam-se as partes para manifestação sobre o laudo pericial apresentado no prazo de 15 (quinze) dias úteis, nos termos do CPC.",
      },
      params.holidays,
    );
    const { unique, duplicatesSkipped } = deduplicateDjenItems([sample], existing);
    return {
      status: "homologacao",
      windowStart: params.dataDisponibilizacaoInicio,
      windowEnd: params.dataDisponibilizacaoFim,
      items: unique,
      duplicatesSkipped,
      message: `Ambiente de homologação: consulta ao DJEN simulada para OAB ${oabTag} (${lastError || "sem acesso direto nesta região"}).`,
    };
  }

  return {
    status: "erro",
    windowStart: params.dataDisponibilizacaoInicio,
    windowEnd: params.dataDisponibilizacaoFim,
    items: [],
    duplicatesSkipped: 0,
    httpStatus: lastStatus,
    message: lastError || "Não foi possível consultar a API do DJEN/CNJ.",
  };
}
