// ============================================================
// WooJuris — Resumo em Linguagem Simples para o Cliente
//
// Inspirado no diferencial de comunicação transparente do Astrea,
// CaseHub e Portal do Cliente: transforma publicações/andamentos
// técnicos em mensagens claras para WhatsApp ou Portal, sempre
// marcando revisão humana antes do envio e respeitando sigilo.
// ============================================================

export interface PlainLanguageSummary {
  headline: string;
  clientMessage: string;
  nextStepHint: string;
  requiresLawyerReview: true;
  confidentialityWarning: string | null;
}

const JARGON_REPLACEMENTS: Array<{ pattern: RegExp; simple: string }> = [
  {
    pattern: /conclus[oõ]s\s+para\s+despacho/i,
    simple: "O processo está na mesa do juiz aguardando uma orientação inicial ou decisão simples.",
  },
  {
    pattern: /conclus[oõ]s\s+para\s+senten[cç]a/i,
    simple: "O processo chegou à fase final de análise e está com o juiz para decisão final (sentença).",
  },
  {
    pattern: /juntada\s+de\s+peti[cç][aã]o/i,
    simple: "Um novo documento ou manifestação formal foi anexado ao processo.",
  },
  {
    pattern: /laudo\s+pericial/i,
    simple: "O especialista nomeado pelo juiz entregou a avaliação técnica. Nossa equipe vai analisar e se manifestar.",
  },
  {
    pattern: /audi[eê]ncia\s+(designada|de\s+concilia[cç][aã]o|de\s+instru[cç][aã]o)/i,
    simple: "Uma nova audiência foi marcada pela Justiça. Em breve confirmaremos data, horário e orientações com você.",
  },
  {
    pattern: /expedi[cç][aã]o\s+de\s+mandado|citat[oó]ri/i,
    simple: "A Justiça emitiu uma ordem oficial para avisar formalmente a outra parte.",
  },
  {
    pattern: /tr[aâ]nsito\s+em\s+julgado/i,
    simple: "A decisão se tornou definitiva e não cabem mais recursos comuns.",
  },
  {
    pattern: /recurso\s+inominado|apela[cç][aã]o|agravo/i,
    simple: "Houve pedido para que um tribunal superior reavalie uma decisão do processo.",
  },
  {
    pattern: /intima[cç][aã]o.*manifesta[cç][aã]o/i,
    simple: "A Justiça pediu que os advogados apresentem uma resposta dentro do prazo legal.",
  },
  {
    pattern: /alvar[aá]|rpv|precat[oó]rio/i,
    simple: "Há movimentação relacionada à liberação ou pagamento de valores no processo.",
  },
];

export function generateClientFriendlySummary(params: {
  clientName: string;
  matterTitle: string;
  technicalText: string;
  isRestricted?: boolean;
}): PlainLanguageSummary {
  const firstName = params.clientName.trim().split(/\s+/)[0] || "Cliente";
  const cleaned = params.technicalText.replace(/\s+/g, " ").trim();

  if (params.isRestricted) {
    return {
      headline: "Atualização confidencial disponível",
      clientMessage: `Olá, ${firstName}. Houve uma nova movimentação no seu caso "${params.matterTitle}". Por questões de sigilo, os detalhes completos serão repassados diretamente pelo advogado responsável.`,
      nextStepHint: "Aguardar contato direto do advogado responsável.",
      requiresLawyerReview: true,
      confidentialityWarning:
        "Pasta marcada com barreira de sigilo: texto técnico omitido do resumo automático.",
    };
  }

  let explanation =
    "Houve uma nova movimentação oficial no seu processo e nossa equipe jurídica já está acompanhando.";
  let nextStepHint = "Você não precisa fazer nada agora; avisaremos assim que houver nova etapa.";

  for (const rule of JARGON_REPLACEMENTS) {
    if (rule.pattern.test(cleaned)) {
      explanation = rule.simple;
      if (/audi[eê]ncia/i.test(cleaned)) {
        nextStepHint = "Fique atento ao WhatsApp e à sua agenda para confirmar presença.";
      } else if (/laudo|intima[cç][aã]o|manifesta[cç][aã]o/i.test(cleaned)) {
        nextStepHint = "Nossa equipe está preparando a manifestação dentro do prazo.";
      } else if (/alvar[aá]|rpv|precat[oó]rio/i.test(cleaned)) {
        nextStepHint = "Nossa equipe confirmará os próximos passos para recebimento.";
      }
      break;
    }
  }

  return {
    headline: "Nova movimentação no seu caso",
    clientMessage: `Olá, ${firstName}! Temos uma atualização sobre "${params.matterTitle}": ${explanation} Próximo passo: ${nextStepHint}`,
    nextStepHint,
    requiresLawyerReview: true,
    confidentialityWarning: null,
  };
}
