import type {
  ParsedAssetQuote,
  EventDetailItem,
  CorporateEventCategory,
  CorporateEventItem,
  ParsedCorporateEvents,
  ParsedValuationProjection,
  DividendPayoutItem,
  AnnualDyHistoryItem,
  ParsedAssetDividends,
  ComparisonRow,
  ParsedComparisonTable,
  AssetProfileField,
  ParsedAssetProfile,
  PortfolioAllocationItem,
  ParsedPortfolioDistribution,
  LookthroughClassRow,
  LookthroughIssuerRow,
  ParsedLookthroughExposure,
  FrontierPlotPoint,
  FrontierWeightRow,
  ParsedEfficientFrontier,
  TradeBreakdownRow,
  ParsedTradePerformance,
} from "$lib/types";

export type {
  ParsedAssetQuote,
  EventDetailItem,
  CorporateEventCategory,
  CorporateEventItem,
  ParsedCorporateEvents,
  ParsedValuationProjection,
  DividendPayoutItem,
  AnnualDyHistoryItem,
  ParsedAssetDividends,
  ComparisonRow,
  ParsedComparisonTable,
  AssetProfileField,
  ParsedAssetProfile,
  PortfolioAllocationItem,
  ParsedPortfolioDistribution,
  LookthroughClassRow,
  LookthroughIssuerRow,
  ParsedLookthroughExposure,
  FrontierPlotPoint,
  FrontierWeightRow,
  ParsedEfficientFrontier,
  TradeBreakdownRow,
  ParsedTradePerformance,
};

// Re-export modular parser functions
export {
  parseSingleAssetProfile,
  parseAssetProfiles,
  parseAssetProfile,
  detectAuditedSource,
} from "./parsers/profileParser";

export { parseAssetQuote } from "./parsers/quoteParser";

export { parseCorporateEvents } from "./parsers/corporateEventsParser";

export { parseValuationProjection } from "./parsers/valuationParser";

export { parseAssetDividends } from "./parsers/dividendsParser";

export { parseComparisonTable } from "./parsers/comparisonTableParser";

export { parsePortfolioDistribution } from "./parsers/portfolioDistributionParser";

export { parseLookthroughExposure } from "./parsers/lookthroughParser";

export { parseEfficientFrontier } from "./parsers/efficientFrontierParser";

export { parseTradePerformance } from "./parsers/tradePerformanceParser";

export { sanitizeHtml, renderMarkdown } from "./markdownRenderer";
