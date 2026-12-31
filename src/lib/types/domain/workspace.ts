/**
 * Domain contracts for the Staggi Market & Portfolio Intelligence Workspace.
 * Independent of any specific market-data provider or UI component library.
 */

export type FreshnessStatus = "fresh" | "delayed" | "stale" | "unknown";
export type CompletenessStatus = "complete" | "partial";

export interface SourceProvenance {
  source_id: string;
  provider_id: string;
  provider_name: string;
  source_type: "market-data" | "news" | "macro" | "calendar" | "internal";
  retrieved_at: string;
  published_at?: string | null;
  observed_at?: string | null;
  source_url?: string | null;
  is_delayed?: boolean | null;
  delay_seconds?: number | null;
}

export interface StaggiWarning {
  code: string;
  message: string;
  severity: "info" | "warning" | "error";
}

export interface StaggiDataMeta {
  schema_version: "1.0";
  request_id: string;
  generated_at: string;
  as_of?: string | null;
  completeness: CompletenessStatus;
  freshness: {
    status: FreshnessStatus;
    age_seconds?: number | null;
    explanation?: string | null;
  };
  sources: SourceProvenance[];
  warnings: StaggiWarning[];
  is_demo?: boolean;
}

export type ActionKey =
  | "asset.open"
  | "asset.analyze"
  | "asset.compare"
  | "watchlist.add_instrument"
  | "news.view_impact"
  | "briefing.prepare"
  | "portfolio.open_review"
  | "portfolio.view_affected"
  | "portfolio.compare"
  | "scenario.run"
  | "analysis.save"
  | "workflow.create_review_task"
  | "workflow.assign_review"
  | "workflow.update_review_status"
  | "assistant.ask_with_context";

export interface TargetRef {
  entity_type: string;
  entity_id: string;
}

export interface AvailableAction {
  action_key: ActionKey | string;
  target_ref: TargetRef;
  reason_code: string;
  availability: "available" | "unavailable" | "requires_permission";
  confirmation_level: "none" | "preview" | "explicit";
}

export interface StaggiToolResponse<TData> {
  data: TData;
  meta: StaggiDataMeta;
}

export interface NormalizedInstrument {
  instrument_id: string;
  symbol: string;
  name: string;
  exchange_mic?: string | null;
  exchange_name?: string | null;
  country_code?: string | null;
  asset_type: string;
  currency?: string | null;
  isin?: string | null;
  provider_symbols?: Record<string, string>;
}

export interface NormalizedQuote {
  instrument: NormalizedInstrument;
  price: number;
  currency: string;
  previous_close?: number | null;
  change?: number | null;
  change_percent?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  volume?: number | null;
  market_state: "pre" | "regular" | "post" | "closed" | "unknown";
  observed_at?: string | null;
  sparkline?: number[];
  available_actions: AvailableAction[];
}

export interface NormalizedTimeSeriesPoint {
  timestamp: string;
  value: number;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  close?: number | null;
  volume?: number | null;
}

export interface NormalizedTimeSeries {
  instrument_id: string;
  symbol: string;
  series_type: "price" | "total-return" | "yield" | "macro" | "volume";
  interval: string;
  range_key: string;
  currency?: string | null;
  unit?: string | null;
  points: NormalizedTimeSeriesPoint[];
}

export interface MarketMover {
  instrument: NormalizedInstrument;
  price: number;
  currency: string;
  change?: number | null;
  change_percent: number;
  volume?: number | null;
  period: string;
  available_actions: AvailableAction[];
}

export interface MacroDriverImpactChannel {
  asset_class: string;
  direction: "supportive" | "adverse" | "mixed" | "neutral" | "insufficient_data";
  rationale: string;
}

export interface MacroDriver {
  driver_id: string;
  name: string;
  category: string;
  state: "supportive" | "adverse" | "mixed" | "neutral" | "insufficient_data";
  intensity?: number | null;
  methodology_note: string;
  last_event?: string | null;
  observed_at?: string | null;
  affected_asset_classes: string[];
  impact_channels: MacroDriverImpactChannel[];
  confidence: "low" | "medium" | "high" | "unknown";
  available_actions: AvailableAction[];
}

export interface NewsArticle {
  article_id: string;
  title: string;
  publisher: string;
  published_at?: string | null;
  retrieved_at: string;
  url?: string | null;
  summary?: string | null;
}

export interface NewsStory {
  story_id: string;
  headline: string;
  summary: string;
  category: string;
  status: "new" | "developing" | "updated" | "closed";
  updated_at: string;
  source_count: number;
  related_symbols: string[];
  affected_asset_classes: string[];
  articles: NewsArticle[];
  available_actions: AvailableAction[];
}

export interface EconomicEvent {
  event_id: string;
  title: string;
  country: string;
  region: string;
  category: string;
  scheduled_at: string;
  timezone: string;
  importance: "low" | "medium" | "high";
  previous?: number | null;
  consensus?: number | null;
  forecast_min?: number | null;
  forecast_max?: number | null;
  actual?: number | null;
  unit?: string | null;
  surprise?: number | null;
  playbook_hawkish?: string;
  playbook_dovish?: string;
  affected_clients?: Array<{
    client_id: string;
    client_name: string;
    account_number?: string;
    nav?: number;
    currency?: string;
    exposure_reason: string;
    suggested_prompt: string;
  }>;
  related_symbols: string[];
  related_drivers: string[];
  available_actions: AvailableAction[];
}

export interface AssetDriverSummary {
  symbol: string;
  price?: number | null;
  change_percent?: number | null;
  currency: string;
  driver_headline: string;
  driver_category: string;
  rationale: string;
  affected_clients_count: number;
  total_client_exposure: number;
  related_news: NewsStory[];
  observed_at: string;
}

export interface RelativeStrengthItem {
  symbol: string;
  label: string;
  group: "sectors" | "fx" | "commodities" | "rates";
  price: number;
  change_1d_pct: number;
  change_1w_pct: number;
  change_1m_pct: number;
  strength_score: number;
}

export interface CotPositioningItem {
  contract: string;
  symbol: string;
  asset_class: string;
  report_date: string;
  commercial_net: number;
  non_commercial_net: number;
  net_pct_oi: number;
  weekly_change_net: number;
  crowding_signal: "crowded_long" | "crowded_short" | "neutral";
  rationale: string;
}

export interface MarketStrengthAndCotData {
  as_of: string;
  strength_items: RelativeStrengthItem[];
  cot_items: CotPositioningItem[];
}

export interface MarketRegimeSummary {
  regime: "risk_on" | "risk_off" | "mixed" | "unavailable";
  score?: number;
  vix_level?: number | null;
  dxy_change_pct?: number | null;
  us10y_change_pct?: number | null;
  playbook_summary?: string;
  rationale: string;
  factors: string[];
  observed_at: string;
}

export interface MarketOverviewData {
  regime: MarketRegimeSummary;
  ticker_strip: NormalizedQuote[];
  movers: MarketMover[];
  macro_drivers: MacroDriver[];
  top_stories: NewsStory[];
  next_events: EconomicEvent[];
}

export interface AdvisorReviewItem {
  review_id: string;
  client_id: string;
  client_label: string;
  account_number?: string;
  nav?: number | null;
  currency?: string;
  portfolio_id: string;
  portfolio_label: string;
  reason: string;
  priority: "high" | "medium" | "low";
  priority_rationale: string;
  related_exposure: string;
  detected_at: string;
  suggested_next_step: string;
  status: "new" | "in_review" | "waiting_approval" | "completed" | "dismissed";
  assigned_to?: string | null;
  available_actions: AvailableAction[];
}

export interface PortfolioHolding {
  instrument_id: string;
  symbol: string;
  name: string;
  asset_class: string;
  quantity: number;
  price: number;
  market_value: number;
  weight_pct: number;
  currency: string;
  as_of: string;
  source: string;
}

export interface PortfolioSummary {
  portfolio_id: string;
  client_label: string;
  portfolio_label: string;
  mandate: string;
  base_currency: string;
  total_value: number | null;
  open_reviews: number;
  as_of: string;
  allocations: Array<{ dimension: string; label: string; weight_pct: number }>;
  holdings: PortfolioHolding[];
  top_exposures: string[];
}

export interface PortfolioImpactItem {
  portfolio_id: string;
  portfolio_label: string;
  impact_type: "direct" | "indirect" | "unknown";
  exposure_percent?: number | null;
  base_currency: string;
  affected_instruments: string[];
  methodology: string;
  assumptions: string[];
  limitations: string[];
  available_actions: AvailableAction[];
}

export type AnalysisRunStatus =
  "queued" | "running" | "waiting_for_input" | "completed" | "failed" | "cancelled";

export type AnalysisStepStatus =
  "pending" | "running" | "completed" | "waiting_for_input" | "failed" | "skipped" | "cancelled";

export interface AnalysisStepState {
  step_id: string;
  step_key: string;
  status: AnalysisStepStatus;
  order: number;
  started_at?: string | null;
  completed_at?: string | null;
  updated_at: string;
  summary?: string | null;
  warning_codes?: string[];
  evidence_refs?: string[];
  retryable: boolean;
}

export interface AnalysisRunState {
  run_id: string;
  analysis_type: "portfolio_review" | "event_impact" | "risk_review" | string;
  subject_id: string;
  status: AnalysisRunStatus;
  completed_steps: number;
  total_steps: number;
  progress_percent?: number;
  steps: AnalysisStepState[];
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  result_ref?: string | null;
  result_payload?: Record<string, unknown> | null;
  error?: { code: string; message: string; retryable: boolean } | null;
}

export type SpotlightEntityType =
  | "instrument"
  | "company"
  | "client"
  | "portfolio"
  | "news-story"
  | "economic-event"
  | "macro-indicator"
  | "research"
  | "task"
  | "navigation"
  | "action";

export interface SpotlightResult {
  id: string;
  type: SpotlightEntityType;
  title: string;
  subtitle?: string;
  description?: string;
  route?: string;
  score: number;
  match_reason?: string;
  quick_facts?: Record<string, unknown>;
  freshness?: FreshnessStatus;
  provider_id?: string;
  retrieved_at?: string;
  available_actions: AvailableAction[];
}

export interface SpotlightGroup {
  scope: string;
  items: SpotlightResult[];
}

export interface QuickActionSuggestion {
  id: string;
  action_key: ActionKey;
  label: string;
  reason: string;
  priority: number;
  target_ref: TargetRef;
}

export type SemanticViewType =
  | "metric"
  | "quote"
  | "timeseries"
  | "comparison_table"
  | "allocation_breakdown"
  | "exposure_matrix"
  | "scenario_comparison"
  | "news_story"
  | "event_timeline"
  | "source_list"
  | "action_checklist";

export type WorkspaceDestination = "today" | "overview" | "markets" | "portfolios" | "research";

export interface AdvisorTodayBrief {
  as_of: string;
  market_regime: string;
  regime_score?: number;
  regime_factors?: string[];
  regime_playbook?: string;
  market_rationale: string;
  key_benchmarks: Array<{
    symbol: string;
    price: number;
    currency: string;
    change_percent?: number | null;
  }>;
  priority_clients: AdvisorReviewItem[];
  suitability_breaches?: Array<{
    client_id: string;
    client_name: string;
    account_number?: string;
    nav?: number;
    currency?: string;
    risk_profile: string;
    breach_type: string;
    metric_label: string;
    current_pct: number;
    limit_pct: number;
    excess_pct: number;
    suggested_action?: string;
  }>;
  open_tasks?: Array<{
    task_id: string;
    title: string;
    entity_id?: string;
    account_number?: string;
    nav?: number | null;
    currency?: string;
    due_date?: string | null;
    category: string;
  }>;
  idle_cash_clients?: Array<{
    client_id: string;
    client_name: string;
    account_number?: string;
    nav?: number;
    currency?: string;
    cash_balance: number;
    cash_pct: number;
    email?: string;
    phone?: string;
  }>;
  upcoming_income?: Array<{
    client_id: string;
    client_name: string;
    account_number?: string;
    nav?: number;
    ticker: string;
    event_type: string;
    payment_date: string;
    estimated_amount: number;
    currency: string;
  }>;
  upcoming_birthdays?: Array<{
    client_id: string;
    client_name: string;
    account_number?: string;
    nav?: number;
    currency?: string;
    email?: string;
    phone?: string;
    birth_date: string;
    days_until: number;
    age_turning?: number | null;
  }>;
  top_headlines: Array<{
    story_id: string;
    headline: string;
    category: string;
    source_count: number;
    url?: string | null;
    publisher?: string | null;
    related_symbols?: string[];
    affected_clients_count?: number;
    affected_clients?: string[];
  }>;
  upcoming_events: Array<{
    event_id: string;
    title: string;
    country: string;
    scheduled_at: string;
    importance: string;
    consensus?: number | null;
    previous?: number | null;
    forecast_min?: number | null;
    forecast_max?: number | null;
    unit?: string | null;
    playbook_hawkish?: string;
    playbook_dovish?: string;
    affected_clients_count?: number;
    affected_clients?: Array<{
      client_id: string;
      client_name: string;
      account_number?: string;
      nav?: number;
      currency?: string;
      exposure_reason: string;
      suggested_prompt: string;
    }>;
  }>;
}

export type DrawerContext =
  | { kind: "driver"; driver: MacroDriver }
  | { kind: "story"; story: NewsStory }
  | { kind: "asset"; symbol: string; quote?: NormalizedQuote }
  | { kind: "review"; review: AdvisorReviewItem }
  | { kind: "portfolio"; portfolio: PortfolioSummary }
  | {
      kind: "briefing";
      title: string;
      subjectId: string;
      keyPoints: string[];
      sources: string[];
      limitations: string[];
    }
  | { kind: "ask"; initialPrompt?: string; contextLabel?: string }
  | null;
