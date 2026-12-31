import type {
  ParsedLookthroughExposure,
  LookthroughClassRow,
  LookthroughIssuerRow,
} from "$lib/types";

function parsePct(raw: unknown): number {
  if (typeof raw === "number") return raw;
  const clean = String(raw || "")
    .replace(/%/g, "")
    .replace(/\+/g, "")
    .replace(/,/g, ".")
    .trim();
  const n = parseFloat(clean);
  return Number.isFinite(n) ? n : 0;
}

export function parseLookthroughExposure(text: string): ParsedLookthroughExposure | null {
  if (!text || text.length < 40) return null;

  // 1. Check explicit structured JSON fence ```staggi-lookthrough ... ```
  const fenceMatch = text.match(/```staggi-lookthrough\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      const obj = JSON.parse(fenceMatch[1].trim());
      const surf = obj.surface_allocation_by_class || obj.surfaceAllocation || {};
      const eff = obj.effective_allocation_by_class || obj.effectiveAllocation || {};
      const checks = Array.isArray(obj.mandate_class_checks) ? obj.mandate_class_checks : [];

      const classes: LookthroughClassRow[] =
        checks.length > 0
          ? checks.map((c: Record<string, unknown>) => ({
              assetClass: String(c.asset_class || c.assetClass || "Asset"),
              surfacePct: parsePct(c.surface_weight_pct ?? c.surfacePct),
              effectivePct: parsePct(c.effective_lookthrough_pct ?? c.effectivePct),
              targetPct: c.target_pct !== undefined ? parsePct(c.target_pct) : undefined,
              withinBand: c.within_band !== undefined ? Boolean(c.within_band) : true,
            }))
          : Object.keys({ ...surf, ...eff }).map((k) => ({
              assetClass: k,
              surfacePct: parsePct(surf[k]),
              effectivePct: parsePct(eff[k]),
            }));

      const rawIssuers = Array.isArray(obj.top_effective_issuers || obj.issuers)
        ? obj.top_effective_issuers || obj.issuers
        : [];
      const issuers: LookthroughIssuerRow[] = rawIssuers
        .slice(0, 10)
        .map((im: Record<string, unknown>) => ({
          ticker: String(im.ticker || ""),
          name: String(im.name || im.ticker || ""),
          directPct: parsePct(im.direct_weight_pct ?? im.directPct),
          indirectPct: parsePct(im.indirect_weight_pct ?? im.indirectPct),
          effectivePct: parsePct(im.effective_total_weight_pct ?? im.effectivePct),
          doubleExposure: Boolean(im.double_exposure ?? im.doubleExposure),
          sources: Array.isArray(im.contributing_sources)
            ? im.contributing_sources
                .map((s: { source?: string }) => s.source?.split(" (")[0] || s.source)
                .join(" + ")
            : typeof im.sources === "string"
              ? im.sources
              : undefined,
        }));

      const isCompliant =
        obj.is_compliant !== undefined ? Boolean(obj.is_compliant) : !obj.rebalance_needed;
      const rebalanceNeeded =
        obj.rebalance_needed !== undefined ? Boolean(obj.rebalance_needed) : !isCompliant;

      return {
        title: obj.title || "Raio-X de Alocação Efetiva (Look-Through) & Enquadramento",
        clientName: obj.client_name || obj.clientName,
        riskProfile: obj.risk_profile || obj.riskProfile,
        isCompliant,
        rebalanceNeeded,
        mandateStatusLabel: isCompliant
          ? "Carteira Enquadrada via Look-Through • Zero Giro Necessário"
          : "Desvio de Política Detectado Pós-Look-Through",
        verdict:
          obj.executive_verdict ||
          obj.verdict ||
          "Decomposição consolidada dos ativos subjacentes detidos diretamente e via Fundos/ETFs.",
        weightedExpenseBps:
          obj.weighted_expense_ratio_bps !== undefined
            ? parsePct(obj.weighted_expense_ratio_bps)
            : undefined,
        classes,
        issuers,
        alerts: Array.isArray(obj.overlap_and_concentration_alerts || obj.alerts)
          ? obj.overlap_and_concentration_alerts || obj.alerts
          : [],
      };
    } catch {
      // Fall through to markdown heuristic parser
    }
  }

  return null;
}
