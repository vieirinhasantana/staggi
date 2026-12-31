import { describe, expect, it } from "vitest";
import { parseLookthroughExposure } from "./lookthroughParser";
import { parseAssetQuote } from "./quoteParser";
import { parseAssetDividends } from "./dividendsParser";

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
});
