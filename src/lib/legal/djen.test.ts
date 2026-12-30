import { describe, expect, it, vi } from "vitest";
import {
  buildDjenSearchUrl,
  computeCpc224Dates,
  deduplicateDjenItems,
  fetchDjenPublications,
  getSaoPauloSyncWindow,
  normalizeDjenItem,
} from "./djen";

describe("DJEN/CNJ official client", () => {
  it("calcula corretamente dataPublicacao e inicioPrazo conforme CPC art. 224 §§ 2º e 3º", () => {
    // Sexta-feira 2026-12-04 -> publicação segunda 2026-12-07 -> início terça 2026-12-08
    const dates = computeCpc224Dates("2026-12-04");
    expect(dates.dataDisponibilizacao).toBe("2026-12-04");
    expect(dates.dataPublicacaoEstimada).toBe("2026-12-07");
    expect(dates.inicioPrazoEstimado).toBe("2026-12-08");
  });

  it("respeita feriados ao calcular publicação e início do prazo", () => {
    // 2026-12-04 (sexta), feriado em 2026-12-07 (segunda) -> pub 2026-12-08 -> início 2026-12-09
    const dates = computeCpc224Dates("2026-12-04", new Set(["2026-12-07"]));
    expect(dates.dataPublicacaoEstimada).toBe("2026-12-08");
    expect(dates.inicioPrazoEstimado).toBe("2026-12-09");
  });

  it("gera janela ontem+hoje no fuso America/Sao_Paulo", () => {
    // 2026-12-30T01:30:00Z ainda é 2026-12-29 em São Paulo (-03:00)
    const win = getSaoPauloSyncWindow(new Date("2026-12-30T01:30:00.000Z"));
    expect(win.end).toBe("2026-12-29");
    expect(win.start).toBe("2026-12-28");
  });

  it("monta URL oficial e deduplica por externalId", () => {
    const url = buildDjenSearchUrl({
      numeroOab: "45.812",
      ufOab: "sc",
      dataDisponibilizacaoInicio: "2026-12-28",
      dataDisponibilizacaoFim: "2026-12-29",
    });
    expect(url).toContain("https://comunicaapi.pje.jus.br/api/v1/comunicacao?");
    expect(url).toContain("numeroOab=45812");
    expect(url).toContain("ufOab=SC");

    const item = normalizeDjenItem({
      id: 123,
      hash: "abc-hash",
      data_disponibilizacao: "2026-12-28",
      siglaTribunal: "TJSC",
      texto: "<p>Intimação para manifestação.</p>",
    });
    expect(item.certidaoUrl).toBe(
      "https://comunicaapi.pje.jus.br/api/v1/comunicacao/abc-hash/certidao",
    );
    expect(item.requiresHumanValidation).toBe(true);

    const dedup = deduplicateDjenItems([item, item], new Set(["999"]));
    expect(dedup.unique).toHaveLength(1);
    expect(dedup.duplicatesSkipped).toBe(1);
  });

  it("reporta explicitamente HTTP 403 como geo_blocked sem quebrar", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response("Forbidden", { status: 403 }));
    const res = await fetchDjenPublications({
      numeroOab: "45812",
      ufOab: "SC",
      dataDisponibilizacaoInicio: "2026-12-28",
      dataDisponibilizacaoFim: "2026-12-29",
      fetchImpl: mockFetch as unknown as typeof fetch,
      maxRetries: 0,
    });
    expect(res.status).toBe("geo_blocked");
    expect(res.message).toContain("403");
    expect(res.items).toHaveLength(0);
  });
});
