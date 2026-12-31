import { describe, expect, it } from "vitest";
import { parseLookthroughExposure } from "./lookthroughParser";
import { parseAssetQuote } from "./quoteParser";
import { parseAssetDividends } from "./dividendsParser";
import { parseEfficientFrontier } from "./efficientFrontierParser";
import { parsePortfolioDistribution } from "./portfolioDistributionParser";
import { parseTradePerformance } from "./tradePerformanceParser";
import { parseCorporateEvents } from "./corporateEventsParser";

describe("financial message parsers", () => {
  it("parses fenced staggi-lookthrough JSON payload", () => {
    const md = `
\`\`\`staggi-lookthrough
{
  "client_name": "Carlos Mendes",
  "risk_profile": "Moderate",
  "is_compliant": true,
  "rebalance_needed": false,
  "surface_allocation_by_class": { "Funds": 100 },
  "effective_allocation_by_class": { "Equity": 58, "Fixed Income": 34, "Cash": 8 },
  "mandate_class_checks": [
    {
      "asset_class": "Equity",
      "surface_weight_pct": 0,
      "effective_lookthrough_pct": 58,
      "min_pct": 40,
      "target_pct": 55,
      "max_pct": 65,
      "status": "COMPLIANT"
    }
  ],
  "top_effective_issuers": [
    { "ticker": "NVDA", "effective_weight_pct": 4.2 }
  ]
}
\`\`\`
`;
    const parsed = parseLookthroughExposure(md);
    expect(parsed).not.toBeNull();
    expect(parsed?.clientName).toBe("Carlos Mendes");
    expect(parsed?.isCompliant).toBe(true);
    expect(parsed?.rebalanceNeeded).toBe(false);
    expect(parsed?.classes).toHaveLength(1);
    expect(parsed?.classes[0].effectivePct).toBe(58);
  });

  it("parses asset quote and returns null on non-quote text", () => {
    expect(parseAssetQuote("Olá, tudo bem?")).toBeNull();

    const quote = parseAssetQuote(
      "Para Petrobras (PETR4.SA):\nCotação Atual: R$ 38,45 (2026-12-30)"
    );
    expect(quote).not.toBeNull();
    expect(quote?.ticker).toBe("PETR4.SA");
    expect(quote?.price).toContain("38,45");
  });

  it("parses asset dividends table and ignores unrelated text", () => {
    expect(parseAssetDividends("Resumo de mercado sem proventos.")).toBeNull();

    const md = [
      "Histórico de proventos para o Petrobras (PETR4.SA):",
      "Tipo | Data Ex | Pagamento | Valor",
      "JCP | 2026-11-20 | 2026-12-15 | R$ 0,85",
      "DIV | 2026-08-12 | 2026-09-01 | R$ 1,10",
    ].join("\n");

    const parsed = parseAssetDividends(md);
    expect(parsed).not.toBeNull();
    expect(parsed?.ticker).toBe("PETR4.SA");
    expect(parsed?.payouts.length).toBe(2);
  });

  it("parses fenced staggi-frontier payload", () => {
    expect(parseEfficientFrontier("short")).toBeNull();
    const md = `
\`\`\`staggi-frontier
{
  "client_name": "Ana Lima",
  "min_variance_portfolio": { "label": "MinVar", "volatility_pct": 6.2, "expected_return_pct": 11.4, "sharpe_ratio": 0.45 },
  "max_sharpe_portfolio": { "label": "MaxSharpe", "volatility_pct": 8.5, "expected_return_pct": 14.8, "sharpe_ratio": 0.72 },
  "frontier_curve": [
    { "label": "P1", "volatility_pct": 6.2, "expected_return_pct": 11.4 },
    { "label": "P2", "volatility_pct": 8.5, "expected_return_pct": 14.8 }
  ],
  "weight_comparison_table": [
    { "ticker": "PETR4", "current_weight_pct": 20, "min_variance_weight_pct": 10, "max_sharpe_weight_pct": 25, "delta_to_max_sharpe_pct": 5 }
  ]
}
\`\`\`
`;
    const parsed = parseEfficientFrontier(md);
    expect(parsed).not.toBeNull();
    expect(parsed?.clientName).toBe("Ana Lima");
    expect(parsed?.frontierCurve).toHaveLength(2);
    expect(parsed?.weightsTable[0].ticker).toBe("PETR4");
    expect(parsed?.maxSharpePortfolio.sharpe).toBe(0.72);
  });

  it("parses fenced staggi-trade-perf payload", () => {
    expect(parseTradePerformance("no block here")).toBeNull();
    const md = `
\`\`\`staggi-trade-perf
{
  "currency": "BRL",
  "consolidated_summary": {
    "gross_capital_invested": 100000,
    "realized_capital_gain": 5200,
    "unrealized_capital_gain": 8400,
    "total_dividends_received": 3100,
    "net_total_return_amount": 16700,
    "net_total_return_pct": 16.7,
    "cumulative_yield_on_cost_pct": 3.1,
    "consolidated_xirr_annualized_pct": 19.4
  },
  "positions_breakdown": [
    {
      "ticker": "ITUB4.SA",
      "asset_name": "Itaú Unibanco",
      "gross_capital_invested": 50000,
      "current_market_value": 58000,
      "realized_capital_gain": 0,
      "unrealized_capital_gain": 8000,
      "dividends_and_income_received": 2000,
      "total_return_pct": 20.0,
      "yield_on_cost_pct": 4.0,
      "xirr_annualized_pct": 22.5
    }
  ]
}
\`\`\`
`;
    const parsed = parseTradePerformance(md);
    expect(parsed).not.toBeNull();
    expect(parsed?.currencySymbol).toBe("R$");
    expect(parsed?.isPositive).toBe(true);
    expect(parsed?.rows).toHaveLength(1);
    expect(parsed?.rows[0].ticker).toBe("ITUB4.SA");
  });

  it("parses portfolio distribution markdown table", () => {
    expect(parsePortfolioDistribution("Conversa genérica sem tabela.")).toBeNull();
    const md = [
      "Distribuição da carteira do cliente João Silva:",
      "Patrimônio Total: R$ 1.000.000,00",
      "| Classe de Ativos | Valor | Percentual |",
      "|---|---|---|",
      "| Renda Fixa | R$ 600.000,00 | 60% |",
      "| Ações Brasil | R$ 400.000,00 | 40% |",
    ].join("\n");

    const parsed = parsePortfolioDistribution(md);
    expect(parsed).not.toBeNull();
    expect(parsed?.items.length).toBeGreaterThanOrEqual(2);
  });

  it("parses corporate events list and ignores markdown tables", () => {
    expect(parseCorporateEvents("| Col1 | Col2 |\n|---|---|\n| a | b |")).toBeNull();
    const md = [
      "Fatos relevantes mais recentes sobre Petrobras (PETR4.SA):",
      "1. Resultado 4T26: Lucro líquido avançou 12% na comparação anual com forte geração de caixa.",
      "2. Proventos anunciados: Conselho aprovou distribuição de R$ 2,50 por ação aos acionistas.",
    ].join("\n");

    const parsed = parseCorporateEvents(md);
    expect(parsed).not.toBeNull();
    expect(parsed?.ticker).toBe("PETR4.SA");
    expect(parsed?.events).toHaveLength(2);
    expect(parsed?.events[0].category).toBe("Earnings");
    expect(parsed?.events[1].category).toBe("Dividends");
  });
});
