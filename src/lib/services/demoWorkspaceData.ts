import type {
  AdvisorReviewItem,
  EconomicEvent,
  MacroDriver,
  MarketOverviewData,
  NewsStory,
  NormalizedQuote,
  NormalizedTimeSeries,
  PortfolioSummary,
  StaggiDataMeta,
} from "$lib/types";

const NOW_ISO = new Date().toISOString();

export function createDemoMeta(
  explanation = "Offline DEMO dataset — connect an MCP Server for live data."
): StaggiDataMeta {
  return {
    schema_version: "1.0",
    request_id: `demo-${Date.now()}`,
    generated_at: NOW_ISO,
    as_of: NOW_ISO,
    completeness: "complete",
    freshness: {
      status: "unknown",
      explanation,
    },
    sources: [
      {
        source_id: "staggi:demo",
        provider_id: "demo",
        provider_name: "DEMO Workspace",
        source_type: "internal",
        retrieved_at: NOW_ISO,
      },
    ],
    warnings: [
      {
        code: "DEMO_MODE",
        message: explanation,
        severity: "info",
      },
    ],
    is_demo: true,
  };
}

export const DEMO_TICKER_STRIP: NormalizedQuote[] = [
  {
    instrument: {
      instrument_id: "inst:INDEX:GSPC",
      symbol: "S&P 500",
      name: "S&P 500 Index",
      asset_type: "index",
      currency: "USD",
    },
    price: 5984.2,
    currency: "USD",
    change: 24.8,
    change_percent: 0.42,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [5940, 5952, 5948, 5965, 5972, 5984.2],
    available_actions: [
      {
        action_key: "asset.open",
        target_ref: { entity_type: "instrument", entity_id: "inst:INDEX:GSPC" },
        reason_code: "INSPECT",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "asset.analyze",
        target_ref: { entity_type: "instrument", entity_id: "inst:INDEX:GSPC" },
        reason_code: "ANALYZE",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    instrument: {
      instrument_id: "inst:INDEX:IXIC",
      symbol: "NASDAQ",
      name: "Nasdaq Composite",
      asset_type: "index",
      currency: "USD",
    },
    price: 19620.5,
    currency: "USD",
    change: 118.4,
    change_percent: 0.61,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [19420, 19480, 19510, 19505, 19590, 19620.5],
    available_actions: [
      {
        action_key: "asset.open",
        target_ref: { entity_type: "instrument", entity_id: "inst:INDEX:IXIC" },
        reason_code: "INSPECT",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    instrument: {
      instrument_id: "inst:BVMF:IBOV",
      symbol: "IBOV",
      name: "Ibovespa",
      asset_type: "index",
      currency: "BRL",
    },
    price: 124850,
    currency: "BRL",
    change: -640,
    change_percent: -0.51,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [125800, 125600, 125300, 125100, 124950, 124850],
    available_actions: [
      {
        action_key: "asset.open",
        target_ref: { entity_type: "instrument", entity_id: "inst:BVMF:IBOV" },
        reason_code: "INSPECT",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    instrument: {
      instrument_id: "inst:FX:DXY",
      symbol: "DXY",
      name: "US Dollar Index",
      asset_type: "fx",
      currency: "USD",
    },
    price: 107.82,
    currency: "USD",
    change: 0.34,
    change_percent: 0.32,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [107.2, 107.4, 107.35, 107.6, 107.7, 107.82],
    available_actions: [],
  },
  {
    instrument: {
      instrument_id: "inst:RATES:US10Y",
      symbol: "US 10Y",
      name: "US 10Y Treasury Yield",
      asset_type: "yield",
      currency: "%",
    },
    price: 4.52,
    currency: "%",
    change: 0.05,
    change_percent: 1.12,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [4.41, 4.44, 4.46, 4.48, 4.5, 4.52],
    available_actions: [],
  },
  {
    instrument: {
      instrument_id: "inst:CMD:GOLD",
      symbol: "GOLD",
      name: "Gold Futures",
      asset_type: "commodity",
      currency: "USD",
    },
    price: 2635.4,
    currency: "USD",
    change: -12.1,
    change_percent: -0.46,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [2655, 2650, 2648, 2642, 2638, 2635.4],
    available_actions: [],
  },
  {
    instrument: {
      instrument_id: "inst:FX:USDBRL",
      symbol: "USD/BRL",
      name: "US Dollar / Brazilian Real",
      asset_type: "fx",
      currency: "BRL",
    },
    price: 6.08,
    currency: "BRL",
    change: 0.04,
    change_percent: 0.66,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [6.01, 6.02, 6.04, 6.05, 6.06, 6.08],
    available_actions: [],
  },
];

export const DEMO_WATCHLIST: NormalizedQuote[] = [
  {
    instrument: {
      instrument_id: "inst:BVMF:PETR4",
      symbol: "PETR4",
      name: "Petrobras PN",
      exchange_name: "B3",
      country_code: "BR",
      asset_type: "equity",
      currency: "BRL",
    },
    price: 38.45,
    currency: "BRL",
    change: 0.55,
    change_percent: 1.45,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [37.4, 37.8, 37.9, 38.1, 38.2, 38.45],
    available_actions: [
      {
        action_key: "asset.open",
        target_ref: { entity_type: "instrument", entity_id: "inst:BVMF:PETR4" },
        reason_code: "INSPECT",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "asset.analyze",
        target_ref: { entity_type: "instrument", entity_id: "inst:BVMF:PETR4" },
        reason_code: "ANALYZE",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "asset.compare",
        target_ref: { entity_type: "instrument", entity_id: "inst:BVMF:PETR4" },
        reason_code: "COMPARE",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    instrument: {
      instrument_id: "inst:BVMF:VALE3",
      symbol: "VALE3",
      name: "Vale ON",
      exchange_name: "B3",
      country_code: "BR",
      asset_type: "equity",
      currency: "BRL",
    },
    price: 56.12,
    currency: "BRL",
    change: -0.78,
    change_percent: -1.37,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [57.2, 56.9, 56.7, 56.5, 56.3, 56.12],
    available_actions: [
      {
        action_key: "asset.open",
        target_ref: { entity_type: "instrument", entity_id: "inst:BVMF:VALE3" },
        reason_code: "INSPECT",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "asset.analyze",
        target_ref: { entity_type: "instrument", entity_id: "inst:BVMF:VALE3" },
        reason_code: "ANALYZE",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    instrument: {
      instrument_id: "inst:BVMF:ITUB4",
      symbol: "ITUB4",
      name: "Itaú Unibanco PN",
      exchange_name: "B3",
      country_code: "BR",
      asset_type: "equity",
      currency: "BRL",
    },
    price: 32.8,
    currency: "BRL",
    change: 0.28,
    change_percent: 0.86,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [32.1, 32.3, 32.4, 32.5, 32.7, 32.8],
    available_actions: [
      {
        action_key: "asset.open",
        target_ref: { entity_type: "instrument", entity_id: "inst:BVMF:ITUB4" },
        reason_code: "INSPECT",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "asset.analyze",
        target_ref: { entity_type: "instrument", entity_id: "inst:BVMF:ITUB4" },
        reason_code: "ANALYZE",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    instrument: {
      instrument_id: "inst:NASDAQ:NVDA",
      symbol: "NVDA",
      name: "NVIDIA Corp.",
      exchange_name: "NASDAQ",
      country_code: "US",
      asset_type: "equity",
      currency: "USD",
    },
    price: 138.6,
    currency: "USD",
    change: 2.95,
    change_percent: 2.17,
    market_state: "regular",
    observed_at: NOW_ISO,
    sparkline: [133.5, 134.2, 135.8, 136.1, 137.4, 138.6],
    available_actions: [
      {
        action_key: "asset.open",
        target_ref: { entity_type: "instrument", entity_id: "inst:NASDAQ:NVDA" },
        reason_code: "INSPECT",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "asset.analyze",
        target_ref: { entity_type: "instrument", entity_id: "inst:NASDAQ:NVDA" },
        reason_code: "ANALYZE",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
];

export const DEMO_MACRO_DRIVERS: MacroDriver[] = [
  {
    driver_id: "drv:policy_rates",
    name: "Policy Rates / Central Banks",
    category: "Monetary",
    state: "mixed",
    intensity: 0.72,
    methodology_note:
      "Evaluates front-end policy path across Fed and BCB Copom by asset-class transmission.",
    last_event: "FOMC & Copom restrictive guidance",
    observed_at: NOW_ISO,
    affected_asset_classes: ["US Treasury Duration", "Money Market / Cash"],
    impact_channels: [
      {
        asset_class: "US Treasury Duration",
        direction: "adverse",
        rationale: "Higher-for-longer policy rates keep term yields elevated.",
      },
      {
        asset_class: "Money Market / Cash",
        direction: "supportive",
        rationale: "Short-duration sovereign bills capture elevated carry.",
      },
    ],
    confidence: "high",
    available_actions: [
      {
        action_key: "portfolio.view_affected",
        target_ref: { entity_type: "macro-indicator", entity_id: "drv:policy_rates" },
        reason_code: "CHECK_EXPOSURE",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "assistant.ask_with_context",
        target_ref: { entity_type: "macro-indicator", entity_id: "drv:policy_rates" },
        reason_code: "EXPLAIN",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    driver_id: "drv:inflation",
    name: "Inflation",
    category: "Macro",
    state: "mixed",
    intensity: 0.65,
    methodology_note:
      "Tracks core CPI / IPCA surprises relative to inflation-linked vs nominal duration.",
    last_event: "Core services inflation sticky above target",
    observed_at: NOW_ISO,
    affected_asset_classes: ["Inflation-Linked Bonds", "Long-Duration Nominal"],
    impact_channels: [
      {
        asset_class: "Inflation-Linked Bonds",
        direction: "supportive",
        rationale: "NTN-B / TIPS indexation protects real purchasing power.",
      },
      {
        asset_class: "Long-Duration Nominal",
        direction: "adverse",
        rationale: "Sticky inflation limits nominal duration compression.",
      },
    ],
    confidence: "medium",
    available_actions: [
      {
        action_key: "portfolio.view_affected",
        target_ref: { entity_type: "macro-indicator", entity_id: "drv:inflation" },
        reason_code: "CHECK_EXPOSURE",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    driver_id: "drv:usd_fx",
    name: "USD & FX",
    category: "FX",
    state: "adverse",
    intensity: 0.78,
    methodology_note: "DXY and USD/BRL trend impact on unhedged EM portfolios vs USD exporters.",
    last_event: "DXY firm near 107.8; USD/BRL above 6.05",
    observed_at: NOW_ISO,
    affected_asset_classes: ["EM & BRL Assets", "USD Exporters"],
    impact_channels: [
      {
        asset_class: "EM & BRL Assets",
        direction: "adverse",
        rationale: "Stronger USD tightens emerging-market financial conditions.",
      },
      {
        asset_class: "USD Exporters",
        direction: "supportive",
        rationale: "FX translation tailwind for dollar-earning corporates.",
      },
    ],
    confidence: "high",
    available_actions: [
      {
        action_key: "portfolio.view_affected",
        target_ref: { entity_type: "macro-indicator", entity_id: "drv:usd_fx" },
        reason_code: "CHECK_FX",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    driver_id: "drv:sovereign_yields",
    name: "Sovereign / Real Yields",
    category: "Rates",
    state: "adverse",
    intensity: 0.75,
    methodology_note:
      "US 10Y and local real yield curve slope impact on duration and equity multiples.",
    last_event: "US 10Y yield +5 bps to 4.52%",
    observed_at: NOW_ISO,
    affected_asset_classes: ["Long-Duration Bonds", "Growth Equities"],
    impact_channels: [
      {
        asset_class: "Long-Duration Bonds",
        direction: "adverse",
        rationale: "Rising real yields mark down long-maturity bond prices.",
      },
      {
        asset_class: "Growth Equities",
        direction: "adverse",
        rationale: "Higher discount rates compress long-duration cash flows.",
      },
    ],
    confidence: "high",
    available_actions: [
      {
        action_key: "portfolio.view_affected",
        target_ref: { entity_type: "macro-indicator", entity_id: "drv:sovereign_yields" },
        reason_code: "CHECK_DURATION",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    driver_id: "drv:credit",
    name: "Credit Spreads",
    category: "Credit",
    state: "supportive",
    intensity: 0.55,
    methodology_note: "IG and HY spread dispersion relative to historical medians.",
    last_event: "IG spreads stable near cycle tights",
    observed_at: NOW_ISO,
    affected_asset_classes: ["Investment Grade Credit"],
    impact_channels: [
      {
        asset_class: "Investment Grade Credit",
        direction: "supportive",
        rationale: "Stable corporate balance sheets support carry.",
      },
    ],
    confidence: "medium",
    available_actions: [],
  },
  {
    driver_id: "drv:commodities",
    name: "Commodities / Energy",
    category: "Real Assets",
    state: "supportive",
    intensity: 0.62,
    methodology_note:
      "Brent, iron ore, and gold price dynamics on LatAm exporters and inflation hedges.",
    last_event: "Energy & metals resilient on supply discipline",
    observed_at: NOW_ISO,
    affected_asset_classes: ["Energy & Materials"],
    impact_channels: [
      {
        asset_class: "Energy & Materials",
        direction: "supportive",
        rationale: "Firm commodity prices sustain FCF and dividend capacity.",
      },
    ],
    confidence: "medium",
    available_actions: [],
  },
];

export const DEMO_NEWS_STORIES: NewsStory[] = [
  {
    story_id: "story:fed-rates",
    headline: "Fed officials signal rates may remain restrictive into early 2027",
    summary:
      "Higher-for-longer expectations may pressure long-duration sovereign bonds while supporting short-term USD liquidity carry.",
    category: "Central Banks",
    status: "developing",
    updated_at: NOW_ISO,
    source_count: 3,
    related_symbols: ["^TNX", "DX-Y.NYB", "^GSPC"],
    affected_asset_classes: ["US Treasury duration", "Growth equities", "USD"],
    articles: [
      {
        article_id: "a1",
        title: "Fed officials emphasize patience on further rate cuts",
        publisher: "Reuters",
        published_at: NOW_ISO,
        retrieved_at: NOW_ISO,
        url: "https://www.reuters.com",
      },
      {
        article_id: "a2",
        title: "Treasury yields edge higher after FOMC commentary",
        publisher: "Bloomberg",
        published_at: NOW_ISO,
        retrieved_at: NOW_ISO,
        url: "https://www.bloomberg.com",
      },
    ],
    available_actions: [
      {
        action_key: "news.view_impact",
        target_ref: { entity_type: "news-story", entity_id: "story:fed-rates" },
        reason_code: "CHECK_PORTFOLIOS",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "assistant.ask_with_context",
        target_ref: { entity_type: "news-story", entity_id: "story:fed-rates" },
        reason_code: "EXPLAIN",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    story_id: "story:brl-fx",
    headline: "USD/BRL holds above 6.05 ahead of fiscal and Copom commentary",
    summary:
      "FX volatility increases sensitivity for unhedged offshore sleeves and local inflation expectations.",
    category: "FX",
    status: "updated",
    updated_at: NOW_ISO,
    source_count: 2,
    related_symbols: ["BRL=X", "^BVSP", "ITUB4.SA"],
    affected_asset_classes: ["BRL Duration", "Offshore USD"],
    articles: [
      {
        article_id: "a3",
        title: "Real trades near 6.08 as global dollar strengthens",
        publisher: "Valor Econômico",
        published_at: NOW_ISO,
        retrieved_at: NOW_ISO,
        url: "https://valor.globo.com",
      },
    ],
    available_actions: [
      {
        action_key: "news.view_impact",
        target_ref: { entity_type: "news-story", entity_id: "story:brl-fx" },
        reason_code: "CHECK_FX",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
];

export const DEMO_EVENTS: EconomicEvent[] = [
  {
    event_id: "evt:us:fomc",
    title: "FOMC Policy Rate Decision",
    country: "US",
    region: "North America",
    category: "Central Banks",
    scheduled_at: new Date(Date.now() + 2 * 86400_000).toISOString(),
    timezone: "America/New_York",
    importance: "high",
    previous: 4.5,
    consensus: 4.5,
    actual: null,
    unit: "%",
    related_symbols: ["^TNX", "DX-Y.NYB"],
    related_drivers: ["drv:policy_rates", "drv:sovereign_yields"],
    available_actions: [
      {
        action_key: "briefing.prepare",
        target_ref: { entity_type: "economic-event", entity_id: "evt:us:fomc" },
        reason_code: "UPCOMING_EVENT",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "portfolio.view_affected",
        target_ref: { entity_type: "economic-event", entity_id: "evt:us:fomc" },
        reason_code: "CHECK_EXPOSURE",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    event_id: "evt:br:copom",
    title: "BCB Copom Selic Rate Decision",
    country: "BR",
    region: "Latin America",
    category: "Central Banks",
    scheduled_at: new Date(Date.now() + 4 * 86400_000).toISOString(),
    timezone: "America/Sao_Paulo",
    importance: "high",
    previous: 12.25,
    consensus: 12.75,
    actual: null,
    unit: "%",
    related_symbols: ["^BVSP", "BRL=X"],
    related_drivers: ["drv:policy_rates", "drv:usd_fx"],
    available_actions: [
      {
        action_key: "briefing.prepare",
        target_ref: { entity_type: "economic-event", entity_id: "evt:br:copom" },
        reason_code: "UPCOMING_EVENT",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
];

export const DEMO_REVIEWS: AdvisorReviewItem[] = [
  {
    review_id: "rev:001",
    client_id: "client:001",
    client_label: "Carteira Institucional Alpha",
    portfolio_id: "port:001",
    portfolio_label: "Alpha Multi-Asset BRL",
    reason: "Long-duration sovereign exposure above guideline band (+4.2% vs target).",
    priority: "high",
    priority_rationale: "Materiality + guideline drift + upcoming central bank rate decision.",
    related_exposure: "NTN-B 2035 / Sovereign Duration (34.2%)",
    detected_at: NOW_ISO,
    suggested_next_step: "Review duration exposure",
    status: "new",
    available_actions: [
      {
        action_key: "portfolio.open_review",
        target_ref: { entity_type: "portfolio", entity_id: "port:001" },
        reason_code: "REVIEW_REQUIRED",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "briefing.prepare",
        target_ref: { entity_type: "portfolio", entity_id: "port:001" },
        reason_code: "PREPARE_MEETING",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "workflow.create_review_task",
        target_ref: { entity_type: "review", entity_id: "rev:001" },
        reason_code: "FOLLOW_UP",
        availability: "available",
        confirmation_level: "explicit",
      },
    ],
  },
  {
    review_id: "rev:002",
    client_id: "client:002",
    client_label: "Family Office Horizonte",
    portfolio_id: "port:002",
    portfolio_label: "Horizonte Global USD/BRL",
    reason: "Unhedged USD concentration rose above 45% threshold following FX move.",
    priority: "high",
    priority_rationale: "FX concentration + quarterly IPS review window.",
    related_exposure: "US Equities & Treasury Bills (46.8% USD)",
    detected_at: NOW_ISO,
    suggested_next_step: "Check currency hedge",
    status: "in_review",
    available_actions: [
      {
        action_key: "portfolio.open_review",
        target_ref: { entity_type: "portfolio", entity_id: "port:002" },
        reason_code: "REVIEW_REQUIRED",
        availability: "available",
        confirmation_level: "none",
      },
      {
        action_key: "briefing.prepare",
        target_ref: { entity_type: "portfolio", entity_id: "port:002" },
        reason_code: "PREPARE_MEETING",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
  {
    review_id: "rev:003",
    client_id: "client:003",
    client_label: "Reserva Estratégica Beta",
    portfolio_id: "port:003",
    portfolio_label: "Beta Income & Credit",
    reason: "Upcoming corporate bond maturity in 14 days (liquidity reinvestment check).",
    priority: "medium",
    priority_rationale: "Scheduled liquidity milestone.",
    related_exposure: "High-Grade Corporate Credit (12.0%)",
    detected_at: NOW_ISO,
    suggested_next_step: "Prepare client meeting",
    status: "new",
    available_actions: [
      {
        action_key: "portfolio.open_review",
        target_ref: { entity_type: "portfolio", entity_id: "port:003" },
        reason_code: "REVIEW_REQUIRED",
        availability: "available",
        confirmation_level: "none",
      },
    ],
  },
];

export const DEMO_PORTFOLIOS: PortfolioSummary[] = [
  {
    portfolio_id: "port:001",
    client_label: "Carteira Institucional Alpha",
    portfolio_label: "Alpha Multi-Asset BRL",
    mandate: "Moderado · IPCA + 5%",
    base_currency: "BRL",
    total_value: 14850000,
    open_reviews: 1,
    as_of: NOW_ISO,
    allocations: [
      { dimension: "Asset Class", label: "Inflation-Linked Sovereign", weight_pct: 34.2 },
      { dimension: "Asset Class", label: "Local Equities (B3)", weight_pct: 24.8 },
      { dimension: "Asset Class", label: "Global Equities (USD)", weight_pct: 23.5 },
      { dimension: "Asset Class", label: "Cash & CDI Liquidity", weight_pct: 17.5 },
    ],
    holdings: [
      {
        instrument_id: "inst:BR:NTNB35",
        symbol: "NTN-B 2035",
        name: "Tesouro IPCA+ 2035",
        asset_class: "Fixed Income",
        quantity: 1200,
        price: 4232.5,
        market_value: 5079000,
        weight_pct: 34.2,
        currency: "BRL",
        as_of: NOW_ISO,
        source: "DEMO",
      },
      {
        instrument_id: "inst:BVMF:PETR4",
        symbol: "PETR4",
        name: "Petrobras PN",
        asset_class: "Equities",
        quantity: 42000,
        price: 38.45,
        market_value: 1614900,
        weight_pct: 10.9,
        currency: "BRL",
        as_of: NOW_ISO,
        source: "DEMO",
      },
      {
        instrument_id: "inst:BVMF:IVVB11",
        symbol: "IVVB11",
        name: "iShares S&P 500 FIC",
        asset_class: "Global Equities",
        quantity: 9200,
        price: 379.3,
        market_value: 3489560,
        weight_pct: 23.5,
        currency: "BRL",
        as_of: NOW_ISO,
        source: "DEMO",
      },
    ],
    top_exposures: ["Sovereign Duration (34.2%)", "USD FX (23.5%)", "Energy & Commodities (10.9%)"],
  },
  {
    portfolio_id: "port:002",
    client_label: "Family Office Horizonte",
    portfolio_label: "Horizonte Global USD/BRL",
    mandate: "Crescimento · Global Multi-Asset",
    base_currency: "USD",
    total_value: 6200000,
    open_reviews: 1,
    as_of: NOW_ISO,
    allocations: [
      { dimension: "Asset Class", label: "US Equities", weight_pct: 46.8 },
      { dimension: "Asset Class", label: "US Treasuries", weight_pct: 31.2 },
      { dimension: "Asset Class", label: "EM & LatAm", weight_pct: 14.0 },
      { dimension: "Asset Class", label: "USD Liquidity", weight_pct: 8.0 },
    ],
    holdings: [
      {
        instrument_id: "inst:NASDAQ:NVDA",
        symbol: "NVDA",
        name: "NVIDIA Corp.",
        asset_class: "US Equities",
        quantity: 4800,
        price: 138.6,
        market_value: 665280,
        weight_pct: 10.7,
        currency: "USD",
        as_of: NOW_ISO,
        source: "DEMO",
      },
      {
        instrument_id: "inst:NYSE:SPY",
        symbol: "SPY",
        name: "SPDR S&P 500 ETF",
        asset_class: "US Equities",
        quantity: 3730,
        price: 598.4,
        market_value: 2232032,
        weight_pct: 36.0,
        currency: "USD",
        as_of: NOW_ISO,
        source: "DEMO",
      },
    ],
    top_exposures: [
      "USD FX (78.0%)",
      "US Large-Cap Tech (24.5%)",
      "Short Treasury Duration (31.2%)",
    ],
  },
];

export const DEMO_OVERVIEW: MarketOverviewData = {
  regime: {
    regime: "mixed",
    rationale:
      "US equities firm while rising sovereign yields and stronger USD weigh on EM & long duration.",
    factors: [
      "Policy Rates / Central Banks",
      "Sovereign / Real Yields",
      "USD & FX",
      "Commodities / Energy",
    ],
    observed_at: NOW_ISO,
  },
  ticker_strip: DEMO_TICKER_STRIP,
  movers: DEMO_WATCHLIST.map((q) => ({
    instrument: q.instrument,
    price: q.price,
    currency: q.currency,
    change: q.change,
    change_percent: q.change_percent ?? 0,
    period: "1d",
    available_actions: q.available_actions,
  })),
  macro_drivers: DEMO_MACRO_DRIVERS,
  top_stories: DEMO_NEWS_STORIES,
  next_events: DEMO_EVENTS,
};

export function createDemoTimeSeries(
  symbol: string,
  basePrice = 100,
  rangeKey = "3mo"
): NormalizedTimeSeries {
  let seed = 0;
  for (let i = 0; i < symbol.length; i++) {
    seed = (seed * 31 + symbol.charCodeAt(i)) % 10007;
  }
  const count = rangeKey === "1y" ? 48 : rangeKey === "6mo" ? 36 : rangeKey === "1mo" ? 18 : 24;
  const freq = 0.32 + (seed % 7) * 0.08;
  const phase = (seed % 19) * 0.4;
  const driftSign = seed % 2 === 0 ? 1 : -0.6;
  const points = Array.from({ length: count }, (_, idx) => {
    const dt = new Date(Date.now() - (count - 1 - idx) * 86400_000).toISOString();
    const wave =
      Math.sin(idx * freq + phase) * (basePrice * 0.022) +
      Math.cos(idx * (freq * 0.55) + phase * 0.5) * (basePrice * 0.011) +
      idx * basePrice * 0.0014 * driftSign;
    const close = Number(Math.max(0.01, basePrice + wave).toFixed(2));
    const open = Number(
      Math.max(0.01, close - Math.cos(idx * 0.7 + phase) * basePrice * 0.007).toFixed(2)
    );
    const high = Number((Math.max(open, close) + basePrice * 0.006).toFixed(2));
    const low = Number(Math.max(0.01, Math.min(open, close) - basePrice * 0.006).toFixed(2));
    return { timestamp: dt, value: close, open, high, low, close };
  });
  return {
    instrument_id: `inst:DEMO:${symbol}`,
    symbol,
    series_type: "price",
    interval: "1d",
    range_key: rangeKey,
    currency: symbol.endsWith("4") || symbol.endsWith("3") ? "BRL" : "USD",
    unit: symbol.endsWith("4") || symbol.endsWith("3") ? "BRL" : "USD",
    points,
  };
}
