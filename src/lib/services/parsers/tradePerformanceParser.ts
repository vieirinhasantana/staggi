import type { ParsedTradePerformance, TradeBreakdownRow } from "$lib/types";

function fmtMoney(val: unknown, sym: string): string {
  const n = typeof val === "number" ? val : parseFloat(String(val || "0"));
  if (!Number.isFinite(n)) return `${sym} 0,00`;
  const sign = n < 0 ? "-" : "";
  return `${sign}${sym} ${Math.abs(n).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtPct(val: unknown): string {
  const n = typeof val === "number" ? val : parseFloat(String(val || "0"));
  if (!Number.isFinite(n)) return "0,00%";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2).replace(".", ",")}%`;
}

export function parseTradePerformance(text: string): ParsedTradePerformance | null {
  if (!text || text.length < 40) return null;

  const fenceMatch = text.match(/```staggi-trade-perf\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      const obj = JSON.parse(fenceMatch[1].trim());
      const s = obj.consolidated_summary || obj.summary_metrics || obj;
      const curr = String(obj.currency || "USD").toUpperCase();
      const sym = curr === "BRL" ? "R$" : "US$";
      const netGainNum = Number(s.net_total_return_amount ?? s.netTotalGain ?? 0);

      const rawRows = Array.isArray(obj.positions_breakdown || obj.rows)
        ? obj.positions_breakdown || obj.rows
        : [];

      const rows: TradeBreakdownRow[] = rawRows.map((r: Record<string, unknown>) => ({
        ticker: String(r.ticker || ""),
        name: String(r.asset_name || r.name || r.ticker || ""),
        invested: fmtMoney(r.gross_capital_invested ?? r.invested, sym),
        currentValue: fmtMoney(r.current_market_value ?? r.currentValue, sym),
        realizedGain: fmtMoney(r.realized_capital_gain ?? r.realizedGain, sym),
        unrealizedGain: fmtMoney(r.unrealized_capital_gain ?? r.unrealizedGain, sym),
        dividends: fmtMoney(r.dividends_and_income_received ?? r.dividends, sym),
        totalReturnPct: fmtPct(r.total_return_pct ?? r.totalReturnPct),
        yocPct: fmtPct(r.yield_on_cost_pct ?? r.yocPct),
        xirrPct: fmtPct(r.xirr_annualized_pct ?? r.xirrPct),
      }));

      return {
        title: obj.title || "Atribuição de Performance de Trades & Proventos",
        currencySymbol: sym,
        investedTotal: fmtMoney(s.gross_capital_invested ?? s.investedTotal, sym),
        realizedPnl: fmtMoney(s.realized_capital_gain ?? s.realizedPnl, sym),
        unrealizedPnl: fmtMoney(s.unrealized_capital_gain ?? s.unrealizedPnl, sym),
        dividendsTotal: fmtMoney(s.total_dividends_received ?? s.dividendsTotal, sym),
        feeDrag: s.estimated_fund_fee_drag ? fmtMoney(s.estimated_fund_fee_drag, sym) : undefined,
        netTotalGain: fmtMoney(netGainNum, sym),
        netTotalReturnPct: fmtPct(s.net_total_return_pct ?? s.netTotalReturnPct),
        yocPct: fmtPct(s.cumulative_yield_on_cost_pct ?? s.yocPct),
        xirrPct: fmtPct(s.consolidated_xirr_annualized_pct ?? s.xirrPct),
        isPositive: netGainNum >= 0,
        rows,
        summary: obj.summary || undefined,
      };
    } catch {
      return null;
    }
  }

  return null;
}
