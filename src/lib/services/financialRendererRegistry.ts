import type { SemanticViewType } from "$lib/types";

/**
 * Local allowlist mapping semantic domain block types to Staggi presentation metadata.
 * Never executes arbitrary component names, HTML, CSS, or dynamic imports from MCP/LLM payloads.
 */
export interface RendererDescriptor {
  semanticType: SemanticViewType;
  componentKey: string;
  title: string;
  supportsExport: boolean;
}

const ALLOWLISTED_RENDERERS: Record<SemanticViewType, RendererDescriptor> = {
  metric: {
    semanticType: "metric",
    componentKey: "MetricValue",
    title: "Key Metric",
    supportsExport: false,
  },
  quote: {
    semanticType: "quote",
    componentKey: "AssetQuoteCard",
    title: "Market Quote",
    supportsExport: false,
  },
  timeseries: {
    semanticType: "timeseries",
    componentKey: "TimeSeriesChart",
    title: "Time Series",
    supportsExport: true,
  },
  comparison_table: {
    semanticType: "comparison_table",
    componentKey: "ComparisonTableCard",
    title: "Comparison Table",
    supportsExport: true,
  },
  allocation_breakdown: {
    semanticType: "allocation_breakdown",
    componentKey: "PortfolioDistributionCard",
    title: "Allocation Breakdown",
    supportsExport: true,
  },
  exposure_matrix: {
    semanticType: "exposure_matrix",
    componentKey: "ExposureMatrix",
    title: "Factor Exposure Matrix",
    supportsExport: true,
  },
  scenario_comparison: {
    semanticType: "scenario_comparison",
    componentKey: "ScenarioComparison",
    title: "Scenario Stress Comparison",
    supportsExport: true,
  },
  news_story: {
    semanticType: "news_story",
    componentKey: "NewsStoryCard",
    title: "News Story",
    supportsExport: false,
  },
  event_timeline: {
    semanticType: "event_timeline",
    componentKey: "EconomicCalendarList",
    title: "Economic Events",
    supportsExport: false,
  },
  source_list: {
    semanticType: "source_list",
    componentKey: "SourceList",
    title: "Evidence & Sources",
    supportsExport: false,
  },
  action_checklist: {
    semanticType: "action_checklist",
    componentKey: "AnalysisProgressChecklist",
    title: "Execution Checklist",
    supportsExport: false,
  },
};

export function resolveSemanticRenderer(type: string): RendererDescriptor | null {
  if (Object.prototype.hasOwnProperty.call(ALLOWLISTED_RENDERERS, type)) {
    return ALLOWLISTED_RENDERERS[type as SemanticViewType];
  }
  return null;
}

export function isAllowlistedSemanticType(type: string): type is SemanticViewType {
  return Object.prototype.hasOwnProperty.call(ALLOWLISTED_RENDERERS, type);
}
