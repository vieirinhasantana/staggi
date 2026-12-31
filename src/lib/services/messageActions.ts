import { detectConversationLanguage } from "./languageDetect";

export interface ContextualCta {
  label: string;
  kind: "action" | "question";
  prompt: string;
}

function normalizeCtaItems(parsed: unknown[]): ContextualCta[] {
  return parsed
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
    .filter((x) => typeof x.label === "string" && typeof x.prompt === "string")
    .slice(0, 3)
    .map((x) => ({
      label: String(x.label).trim(),
      kind: (x.kind === "question" ? "question" : "action") as "action" | "question",
      prompt: String(x.prompt).trim(),
    }));
}

export function extractStaggiActionsBlock(raw: string): {
  items: ContextualCta[];
  stripped: string;
} {
  const fencedMatch = raw.match(
    /```(?:staggi-actions|json)?\s*(\[\s*\{[\s\S]*?"label"[\s\S]*?"prompt"[\s\S]*?\}\s*\])\s*```/i
  );
  if (fencedMatch?.[1]) {
    try {
      const parsed = JSON.parse(fencedMatch[1].trim());
      if (Array.isArray(parsed)) {
        return {
          items: normalizeCtaItems(parsed),
          stripped: raw.replace(fencedMatch[0], "").trim(),
        };
      }
    } catch {
      // fall through
    }
  }

  const bareMatch = raw.match(/(\[\s*\{[\s\S]*?"label"[\s\S]*?"prompt"[\s\S]*?\}\s*\])/);
  if (bareMatch?.[1] && bareMatch.index !== undefined) {
    try {
      const parsed = JSON.parse(bareMatch[1].trim());
      if (Array.isArray(parsed)) {
        return {
          items: normalizeCtaItems(parsed),
          stripped: raw.replace(bareMatch[0], "").trim(),
        };
      }
    } catch {
      // fall through
    }
  }

  return {
    items: [],
    stripped: raw
      .replace(/```staggi-actions[\s\S]*?```/gi, "")
      .replace(/```staggi-actions[\s\S]*$/gi, "")
      .replace(/```json\s*\[\s*\{[\s\S]*?"label"[\s\S]*?"prompt"[\s\S]*?\}\s*\]\s*```/gi, "")
      .replace(/\[\s*\{[\s\S]*?"label"[\s\S]*?"prompt"[\s\S]*?\}\s*\]/gi, "")
      .trim(),
  };
}

export function buildFallbackCtas(cleanDisplayText: string): ContextualCta[] {
  const lower = cleanDisplayText.toLowerCase();
  const lang = detectConversationLanguage(cleanDisplayText);

  if (
    /\b(overweight|desenquadrad[oa]|acima do perfil|excesso de exposi[cç][aã]o|concentra[cç][aã]o|sair de|reduzir)\b/.test(
      lower
    )
  ) {
    if (lang === "pt") {
      return [
        {
          label: "Rotacionar Excesso -> Trade Ideas",
          kind: "action",
          prompt:
            "Recomende Trade Ideas específicas alinhadas ao Second Brain e ao perfil deste cliente para substituir a classe acima do alvo.",
        },
        {
          label: "Redigir E-mail da Proposta",
          kind: "action",
          prompt:
            "Redija um e-mail claro, executivo e pronto para enviar ao cliente com esta proposta de rotação, em português.",
        },
        {
          label: "Qual o impacto fiscal?",
          kind: "question",
          prompt:
            "Qual seria o impacto tributário e de custos ao rotacionar essa posição acima do alvo?",
        },
      ];
    }
    return [
      {
        label: "Rotate Overweight -> Trade Ideas",
        kind: "action",
        prompt:
          "Recommend specific Trade Ideas aligned with this client's Second Brain and suitability to replace the overweight asset class.",
      },
      {
        label: "Draft Proposal Email",
        kind: "action",
        prompt:
          "Draft a concise, client-ready rotation proposal email based on this analysis in the same language as our conversation.",
      },
      {
        label: "What is the tax impact?",
        kind: "question",
        prompt: "What would be the tax and fee impact of rotating out of this overweight position?",
      },
    ];
  }
  if (
    /\b(portfolio|carteira|rebalance|rebalanceamento|aloca[cç][aã]o|allocation|look-?through|enquadramento)\b/.test(
      lower
    )
  ) {
    if (lang === "pt") {
      return [
        {
          label: "Gerar Trade Ideas",
          kind: "action",
          prompt:
            "Gere Trade Ideas concretas alinhadas ao Second Brain e ao perfil deste cliente com base nesta análise.",
        },
        {
          label: "Simular Rebalanceamento",
          kind: "action",
          prompt:
            "Simule uma proposta concreta de rebalanceamento com pesos-alvo e ordens com base nesta análise.",
        },
        {
          label: "Redigir E-mail da Proposta",
          kind: "action",
          prompt:
            "Redija um e-mail claro, executivo e pronto para enviar ao cliente com esta proposta de rebalanceamento, em português.",
        },
      ];
    }
    return [
      {
        label: "Generate Trade Ideas",
        kind: "action",
        prompt:
          "Generate concrete Trade Ideas aligned with this client's Second Brain and suitability based on this portfolio analysis.",
      },
      {
        label: "Simulate Rebalance",
        kind: "action",
        prompt:
          "Simulate a concrete rebalance proposal with target weights and trade deltas based on this analysis.",
      },
      {
        label: "Draft Proposal Email",
        kind: "action",
        prompt:
          "Draft a concise, client-ready portfolio rebalance proposal email based on this analysis in the same language as our conversation.",
      },
    ];
  }
  if (
    /\b(second brain|reuni[aã]o|meeting|prefer[eê]ncias|suitability|cliente|client)\b/.test(lower)
  ) {
    return [
      {
        label: "Tailored Trade Ideas",
        kind: "action",
        prompt:
          "Recommend top trade ideas tailored to this client's Second Brain, avoiding any prior vetoes.",
      },
      {
        label: "Prepare Briefing",
        kind: "action",
        prompt:
          "Prepare a concise 1-minute executive briefing for the next contact with this client.",
      },
      {
        label: "Open Portfolios",
        kind: "action",
        prompt: "/portfolios",
      },
    ];
  }
  if (
    /\b(ticker|cota[cç][aã]o|price|valuation|p\/l|dividend|dy|yield|etf|fundo|a[cç][aã]o|stock)\b/.test(
      lower
    )
  ) {
    return [
      {
        label: "Quant & Risk Metrics",
        kind: "action",
        prompt:
          "Compute standalone quantitative risk/return metrics and stress scenarios for this asset.",
      },
      {
        label: "Compare Peers",
        kind: "question",
        prompt: "Compare this asset against 2–3 peer alternatives with risk-adjusted metrics.",
      },
      {
        label: "Which clients fit this?",
        kind: "question",
        prompt:
          "Which clients fit this investment based on their Second Brain and portfolio allocation?",
      },
    ];
  }
  return [
    {
      label: "Turn into Client Summary",
      kind: "action",
      prompt: "Turn this analysis into a concise, client-ready executive summary.",
    },
    {
      label: "What are the main risks?",
      kind: "question",
      prompt: "What are the main downside risks and caveats I should watch here?",
    },
    {
      label: "What should I ask next?",
      kind: "question",
      prompt: "Suggest 3 deeper follow-up angles worth investigating based on this.",
    },
  ];
}

export function getAlternatingPhrases(currentText: string): string[] {
  const lower = currentText.toLowerCase();
  if (lower.startsWith("running /")) {
    return [
      "Researching client & context...",
      "Gathering portfolio & Second Brain data...",
      "Cross-checking positions & metrics...",
      "Consolidating response...",
    ];
  }
  if (lower.includes("portfolio") || lower.includes("position")) {
    return [
      currentText,
      "Reading portfolio positions...",
      "Evaluating asset distribution...",
      "Consolidating position balances...",
      "Analyzing allocations...",
    ];
  }
  if (lower.includes("rebalance") || lower.includes("balance") || lower.includes("structur")) {
    return [
      currentText,
      "Balancing portfolio structure...",
      "Calculating target weights...",
      "Evaluating delta adjustments...",
      "Formulating allocation strategy...",
    ];
  }
  if (
    lower.includes("quote") ||
    lower.includes("price") ||
    lower.includes("market") ||
    lower.includes("telemetry")
  ) {
    return [
      currentText,
      "Fetching market telemetry...",
      "Querying latest price quotes...",
      "Verifying financial multiples...",
      "Auditing market data...",
    ];
  }
  if (
    lower.includes("filing") ||
    lower.includes("sec") ||
    lower.includes("report") ||
    lower.includes("dividend")
  ) {
    return [
      currentText,
      "Searching regulatory disclosures...",
      "Auditing dividend history...",
      "Extracting financial facts...",
    ];
  }
  if (lower.includes("synthesiz") || lower.includes("finaliz") || lower.includes("respons")) {
    return [
      "Synthesizing response...",
      "Formatting executive insights...",
      "Structuring fiduciary reply...",
    ];
  }
  return [
    currentText,
    "Consulting data sources...",
    "Analyzing parameters...",
    "Formulating insights...",
    "Thinking...",
  ];
}
