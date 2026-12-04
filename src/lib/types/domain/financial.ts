export interface DividendItem {
  ticker: string;
  type: "Dividendo" | "JCP" | "Rendimento FII";
  valuePerShare: number;
  totalValue: number;
  dataCom: string;
  paymentDate: string;
  status: "Provisionado" | "Pago";
}

export interface MarketNewsItem {
  id: string;
  title: string;
  source: string;
  publishedAt: string;
  ticker: string;
  sentiment: "positive" | "negative" | "neutral";
  aiSummary: string;
  impactLevel: "Alta" | "Média" | "Informativa";
  url?: string;
}

export interface StatementEntry {
  id: string;
  date: string;
  description: string;
  asset: string;
  category: "Provento" | "Aplicação" | "Resgate" | "Imposto (IR)";
  value: number;
  isCredit: boolean;
  retentionNote?: string;
}

export interface ExecutiveReportData {
  title: string;
  generatedAt: string;
  aum: string;
  riskScore: string;
  volatility12m: string;
  sharpeRatio: string;
  geminiExecutiveSummary: string;
  keyActionItems: string[];
  rebalanceRecommendations: Array<{
    assetClass: string;
    action: "Aumentar" | "Reduzir" | "Manter";
    targetDelta: string;
    rationale: string;
  }>;
}

export interface StockQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  currency: string;
  high52: number;
  low52: number;
  dividendYield: number;
  volume: string;
  source: "mcp-yahoo-finance";
}

export interface ParsedAssetQuote {
  companyName: string;
  ticker: string;
  price: string;
  dateInfo?: string;
  change: string;
  isPositive: boolean;
  dividendYield?: string;
  pl?: string;
  pvp?: string;
  relevantFact?: string;
  dayHigh?: string;
  dayLow?: string;
  volume?: string;
  historyPrices?: number[];
}

export interface EventDetailItem {
  label: string;
  value: string;
}

export type CorporateEventCategory = 
  | "Earnings"
  | "Tech & AI"
  | "Strategy"
  | "Operations"
  | "Pricing"
  | "Dividends"
  | "General"
  | "Resultados" 
  | "Tecnologia & IA" 
  | "Estratégia" 
  | "Operacional" 
  | "Preços" 
  | "Proventos" 
  | "Geral";

export interface CorporateEventItem {
  number: number;
  title: string;
  category: CorporateEventCategory;
  description: string;
  details: EventDetailItem[];
}

export interface ParsedCorporateEvents {
  companyName: string;
  ticker: string;
  intro: string;
  events: CorporateEventItem[];
  footer?: string;
}

export interface ParsedValuationProjection {
  companyName: string;
  ticker: string;
  currentPrice?: string;
  targetPrice?: string;
  grahamPrice?: string;
  bazinCeilingPrice?: string;
  safetyMargin?: string;
  projectedDy?: string;
  roe?: string;
  pl?: string;
  pvp?: string;
  recommendation?: string;
  summary: string;
}

export interface DividendPayoutItem {
  type: "JCP" | "Dividendo";
  value: string;
  exDate: string;
  payDate: string;
}

export interface AnnualDyHistoryItem {
  year: string;
  totalPaid: string;
  avgPrice: string;
  dy: string;
}

export interface ParsedAssetDividends {
  companyName: string;
  ticker: string;
  intro: string;
  payouts: DividendPayoutItem[];
  annualHistory: AnnualDyHistoryItem[];
  footer?: string;
}

export interface ComparisonRow {
  metric: string;
  values: string[];
}

export interface ParsedComparisonTable {
  title?: string;
  headers: string[];
  rows: ComparisonRow[];
  intro?: string;
  footer?: string;
}

export interface AssetProfileField {
  label: string;
  value: string;
}

export interface ParsedAssetProfile {
  identifier: string;
  name: string;
  price?: string;
  currency?: string;
  change?: string;
  assetType?: string;
  manager?: string;
  assetClass?: string;
  focus?: string;
  domicile?: string;
  distribution?: string;
  fields: AssetProfileField[];
  summary?: string;
  mcpSource?: string;
}

export interface PortfolioAllocationItem {
  label: string;
  category?: string;
  value?: string;
  percentage: number;
  percentageFormatted: string;
  currentPercentage?: number;
  currentPercentageFormatted?: string;
  targetPercentage?: number;
  targetPercentageFormatted?: string;
  deltaPercentage?: number;
  deltaFormatted?: string;
  action?: string;
  color: string;
}

export interface ParsedPortfolioDistribution {
  title: string;
  clientName?: string;
  totalValue?: string;
  items: PortfolioAllocationItem[];
  intro?: string;
  isRebalancing?: boolean;
}

export interface MeetingActionItem {
  task: string;
  assignee: "ADVISOR" | "CLIENT" | "OPERATIONS" | string;
  deadline?: string;
  status?: string;
}

export interface MeetingInsights {
  executive_summary: string;
  financial_goals: string[];
  liquidity_needs: string[];
  liquidity_timeframe?: string;
  liquidity_level?: "LOW" | "MEDIUM" | "HIGH" | "IMMEDIATE" | string;
  risk_sentiment?: "CONSERVATIVE" | "MODERATE" | "AGGRESSIVE" | string;
  vetoed_sectors: string[];
  vetoed_assets: string[];
  personal_context?: string[];
  action_items: MeetingActionItem[];
}

export interface LiveMeetingSession {
  session_id: string;
  client_id: string;
  meeting_title: string;
  mode: "HYBRID" | "LOCAL_MIC" | "SYSTEM_AUDIO";
  started_at: string;
  is_active: boolean;
  duration_seconds?: number;
}

export interface TradeIdeaBasketItem {
  ticker: string;
  action: "BUY" | "SELL";
  target_price?: number;
  weight_percent?: number;
  rationale?: string;
}

export interface TradeProposalBasket {
  client_id: string;
  trades: TradeIdeaBasketItem[];
  current_asset_ticker?: string;
  strategic_notes?: string;
}

export interface LookthroughClassRow {
  assetClass: string;
  surfacePct: number;
  effectivePct: number;
  targetPct?: number;
  withinBand?: boolean;
}

export interface LookthroughIssuerRow {
  ticker: string;
  name: string;
  directPct: number;
  indirectPct: number;
  effectivePct: number;
  doubleExposure: boolean;
  sources?: string;
}

export interface ParsedLookthroughExposure {
  title: string;
  clientName?: string;
  riskProfile?: string;
  isCompliant: boolean;
  rebalanceNeeded: boolean;
  mandateStatusLabel: string;
  verdict: string;
  weightedExpenseBps?: number;
  classes: LookthroughClassRow[];
  issuers: LookthroughIssuerRow[];
  alerts: string[];
}

export interface FrontierPlotPoint {
  label: string;
  volatilityPct: number;
  expectedReturnPct: number;
  sharpe?: number;
}

export interface FrontierWeightRow {
  ticker: string;
  currentPct: number;
  minVarPct: number;
  maxSharpePct: number;
  deltaPct: number;
}

export interface ParsedEfficientFrontier {
  title: string;
  clientName?: string;
  useLookthrough: boolean;
  summary: string;
  currentPortfolio?: FrontierPlotPoint;
  minVariancePortfolio: FrontierPlotPoint;
  maxSharpePortfolio: FrontierPlotPoint;
  frontierCurve: FrontierPlotPoint[];
  individualAssets: FrontierPlotPoint[];
  weightsTable: FrontierWeightRow[];
}

export interface TradeBreakdownRow {
  ticker: string;
  name?: string;
  invested: string;
  currentValue: string;
  realizedGain: string;
  unrealizedGain: string;
  dividends: string;
  totalReturnPct: string;
  yocPct: string;
  xirrPct: string;
}

export interface ParsedTradePerformance {
  title: string;
  currencySymbol: string;
  investedTotal: string;
  realizedPnl: string;
  unrealizedPnl: string;
  dividendsTotal: string;
  feeDrag?: string;
  netTotalGain: string;
  netTotalReturnPct: string;
  yocPct: string;
  xirrPct: string;
  isPositive: boolean;
  rows: TradeBreakdownRow[];
  summary?: string;
}
