import type { ParsedEfficientFrontier, FrontierPlotPoint, FrontierWeightRow } from "$lib/types";

function toNum(v: unknown): number {
  if (typeof v === "number") return v;
  const n = parseFloat(
    String(v || "")
      .replace(/%/g, "")
      .replace(/,/g, ".")
      .trim()
  );
  return Number.isFinite(n) ? n : 0;
}

function mapPoint(
  raw: Record<string, unknown> | undefined,
  fallbackLabel: string
): FrontierPlotPoint {
  return {
    label: String(raw?.label || fallbackLabel),
    volatilityPct: toNum(raw?.volatility_pct ?? raw?.volatilityPct),
    expectedReturnPct: toNum(raw?.expected_return_pct ?? raw?.expectedReturnPct),
    sharpe:
      raw?.sharpe_ratio !== undefined || raw?.sharpe !== undefined
        ? toNum(raw?.sharpe_ratio ?? raw?.sharpe)
        : undefined,
  };
}

export function parseEfficientFrontier(text: string): ParsedEfficientFrontier | null {
  if (!text || text.length < 40) return null;

  const fenceMatch = text.match(/```staggi-frontier\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      const obj = JSON.parse(fenceMatch[1].trim());
      const curveRaw = Array.isArray(obj.frontier_curve || obj.frontierCurve)
        ? obj.frontier_curve || obj.frontierCurve
        : [];
      if (curveRaw.length < 2) return null;

      const weightsRaw = Array.isArray(obj.weight_comparison_table || obj.weightsTable)
        ? obj.weight_comparison_table || obj.weightsTable
        : [];

      const weightsTable: FrontierWeightRow[] = weightsRaw.map((w: Record<string, unknown>) => ({
        ticker: String(w.ticker || ""),
        currentPct: toNum(w.current_weight_pct ?? w.currentPct),
        minVarPct: toNum(w.min_variance_weight_pct ?? w.minVarPct),
        maxSharpePct: toNum(w.max_sharpe_weight_pct ?? w.maxSharpePct),
        deltaPct: toNum(w.delta_to_max_sharpe_pct ?? w.deltaPct),
      }));

      const indivRaw = Array.isArray(obj.individual_assets || obj.individualAssets)
        ? obj.individual_assets || obj.individualAssets
        : [];

      return {
        title: obj.title || "Fronteira Eficiente de Markowitz (Look-Through)",
        clientName: obj.client_name || obj.clientName,
        useLookthrough: obj.use_lookthrough_covariance !== false,
        summary: obj.executive_summary || obj.summary || "",
        currentPortfolio:
          obj.current_portfolio || obj.currentPortfolio
            ? mapPoint(obj.current_portfolio || obj.currentPortfolio, "Carteira Atual")
            : undefined,
        minVariancePortfolio: mapPoint(
          obj.min_variance_portfolio || obj.minVariancePortfolio,
          "Mínima Variância"
        ),
        maxSharpePortfolio: mapPoint(
          obj.max_sharpe_portfolio || obj.maxSharpePortfolio,
          "Máximo Sharpe"
        ),
        frontierCurve: curveRaw.map((p: Record<string, unknown>, idx: number) =>
          mapPoint(p, `F${idx + 1}`)
        ),
        individualAssets: indivRaw.map((a: Record<string, unknown>) =>
          mapPoint(a, String(a?.label || "Asset"))
        ),
        weightsTable,
      };
    } catch {
      return null;
    }
  }

  return null;
}
