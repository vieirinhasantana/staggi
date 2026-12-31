import { pluginsStore } from "$lib/services/pluginsState.svelte";
import {
  findMcpWithTool as findStaggiMcpId,
  unwrapMcpPayload as parseMcpJsonResponse,
} from "$lib/services/mcpBridge";
import type {
  AssetDriverSummary,
  EconomicEvent,
  MacroDriver,
  MarketOverviewData,
  MarketStrengthAndCotData,
  NewsStory,
  NormalizedQuote,
  NormalizedTimeSeries,
  PortfolioSummary,
  StaggiDataMeta,
  StaggiToolResponse,
} from "$lib/types";

function createUnavailableMeta(explanation: string): StaggiDataMeta {
  const nowIso = new Date().toISOString();
  return {
    schema_version: "1.0",
    request_id: `unavailable-${Date.now()}`,
    generated_at: nowIso,
    as_of: nowIso,
    completeness: "partial",
    freshness: {
      status: "unknown",
      explanation,
    },
    sources: [],
    warnings: [{ code: "MCP_UNAVAILABLE", message: explanation, severity: "warning" }],
    is_demo: false,
  };
}

export class MarketWorkspaceService {
  private _watchlist = $state<NormalizedQuote[]>([]);
  private _demoMode = $state(false);

  get watchlist(): NormalizedQuote[] {
    return this._watchlist;
  }

  get isDemoMode(): boolean {
    return this._demoMode;
  }

  async getOverview(): Promise<StaggiToolResponse<MarketOverviewData>> {
    const mcpId = findStaggiMcpId("market_get_overview");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "market_get_overview", {});
        const parsed = parseMcpJsonResponse<MarketOverviewData>(raw);
        if (parsed?.data) {
          this._demoMode = false;
          if (Array.isArray(parsed.data.ticker_strip) && parsed.data.ticker_strip.length > 0) {
            const liveBySymbol = new Map(
              parsed.data.ticker_strip.map((q) => [q.instrument.symbol.toUpperCase(), q])
            );
            const merged = this._watchlist.map(
              (w) => liveBySymbol.get(w.instrument.symbol.toUpperCase()) ?? w
            );
            for (const q of parsed.data.ticker_strip) {
              if (
                !merged.some(
                  (m) => m.instrument.symbol.toUpperCase() === q.instrument.symbol.toUpperCase()
                )
              ) {
                merged.push(q);
              }
            }
            this._watchlist = merged;
          }
          return parsed;
        }
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP market_get_overview failed:", err);
      }
    }
    this._demoMode = false;
    return {
      data: {
        regime: {
          regime: "unavailable",
          rationale: "Connect Staggi MCP Server to load live market overview.",
          factors: [],
          observed_at: new Date().toISOString(),
        },
        ticker_strip: [],
        movers: [],
        macro_drivers: [],
        top_stories: [],
        next_events: [],
      },
      meta: createUnavailableMeta("Connect Staggi MCP Server to load live market overview."),
    };
  }

  async getQuote(symbol: string): Promise<StaggiToolResponse<NormalizedQuote | null>> {
    const mcpId = findStaggiMcpId("market_get_quote");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "market_get_quote", { symbol });
        const parsed = parseMcpJsonResponse<NormalizedQuote | null>(raw);
        if (parsed) return parsed;
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP market_get_quote failed:", err);
      }
    }

    // Fallback to builtin Yahoo Finance MCP if active
    const yahooMcp = pluginsStore.mcps.find((m) => m.active && m.id === "mcp-yahoo");
    if (yahooMcp) {
      try {
        const raw = await pluginsStore.callTool("mcp-yahoo", "get_stock_quote", { symbol });
        if (raw && typeof raw === "object" && "price" in raw) {
          const q = raw as Record<string, unknown>;
          const nowIso = new Date().toISOString();
          const quote: NormalizedQuote = {
            instrument: {
              instrument_id: `inst:YAHOO:${symbol.toUpperCase()}`,
              symbol: String(q.symbol ?? symbol.toUpperCase()),
              name: String(q.shortName ?? q.longName ?? symbol.toUpperCase()),
              asset_type: "equity",
              currency: String(q.currency ?? "BRL"),
            },
            price: Number(q.price ?? 0),
            currency: String(q.currency ?? "BRL"),
            change: q.change != null ? Number(q.change) : null,
            change_percent: q.changePercent != null ? Number(q.changePercent) : null,
            market_state: "regular",
            observed_at: nowIso,
            available_actions: [
              {
                action_key: "asset.open",
                target_ref: { entity_type: "instrument", entity_id: symbol },
                reason_code: "INSPECT",
                availability: "available",
                confirmation_level: "none",
              },
              {
                action_key: "asset.analyze",
                target_ref: { entity_type: "instrument", entity_id: symbol },
                reason_code: "ANALYZE",
                availability: "available",
                confirmation_level: "none",
              },
            ],
          };
          return {
            data: quote,
            meta: {
              schema_version: "1.0",
              request_id: `yahoo-${Date.now()}`,
              generated_at: nowIso,
              as_of: nowIso,
              completeness: "complete",
              freshness: {
                status: "delayed",
                explanation: "Yahoo Finance delayed quote via Tauri bridge.",
              },
              sources: [
                {
                  source_id: "yahoo:quote",
                  provider_id: "yahoo_finance",
                  provider_name: "Yahoo Finance",
                  source_type: "market-data",
                  retrieved_at: nowIso,
                  is_delayed: true,
                },
              ],
              warnings: [],
            },
          };
        }
      } catch (err) {
        console.warn("[MarketWorkspaceService] Builtin Yahoo quote failed:", err);
      }
    }

    return {
      data: null,
      meta: createUnavailableMeta(`Quote unavailable for ${symbol}.`),
    };
  }

  async getTimeSeries(
    symbol: string,
    rangeKey = "3mo",
    interval = "1d"
  ): Promise<StaggiToolResponse<NormalizedTimeSeries | null>> {
    const mcpId = findStaggiMcpId("market_get_timeseries");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "market_get_timeseries", {
          symbol,
          range_key: rangeKey,
          interval,
        });
        const parsed = parseMcpJsonResponse<NormalizedTimeSeries | null>(raw);
        if (parsed?.data) return parsed;
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP market_get_timeseries failed:", err);
      }
    }
    return {
      data: null,
      meta: createUnavailableMeta(`Time series unavailable for ${symbol}.`),
    };
  }

  async getNewsFeed(
    query = "global markets economy",
    category?: string
  ): Promise<StaggiToolResponse<NewsStory[]>> {
    const mcpId = findStaggiMcpId("news_get_feed");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "news_get_feed", { query, category });
        const parsed = parseMcpJsonResponse<NewsStory[]>(raw);
        if (parsed?.data) return parsed;
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP news_get_feed failed:", err);
      }
    }
    return {
      data: [],
      meta: createUnavailableMeta("News feed unavailable — connect Staggi MCP Server."),
    };
  }

  async getEconomicCalendar(
    region?: string,
    importance?: string
  ): Promise<StaggiToolResponse<EconomicEvent[]>> {
    const mcpId = findStaggiMcpId("calendar_get_events");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "calendar_get_events", {
          region,
          importance,
        });
        const parsed = parseMcpJsonResponse<EconomicEvent[]>(raw);
        if (parsed?.data) return parsed;
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP calendar_get_events failed:", err);
      }
    }
    return {
      data: [],
      meta: createUnavailableMeta("Economic calendar unavailable — connect Staggi MCP Server."),
    };
  }

  async getMacroDrivers(): Promise<StaggiToolResponse<MacroDriver[]>> {
    const mcpId = findStaggiMcpId("market_get_macro_snapshot");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "market_get_macro_snapshot", {});
        const parsed = parseMcpJsonResponse<MacroDriver[]>(raw);
        if (parsed?.data) return parsed;
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP market_get_macro_snapshot failed:", err);
      }
    }
    return {
      data: [],
      meta: createUnavailableMeta("Macro drivers unavailable — connect Staggi MCP Server."),
    };
  }

  async getAssetDriver(symbol: string): Promise<StaggiToolResponse<AssetDriverSummary | null>> {
    const mcpId = findStaggiMcpId("market_get_asset_driver");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "market_get_asset_driver", { symbol });
        const parsed = parseMcpJsonResponse<AssetDriverSummary>(raw);
        if (parsed?.data) return parsed;
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP market_get_asset_driver failed:", err);
      }
    }
    return { data: null, meta: createUnavailableMeta(`Asset driver unavailable for ${symbol}.`) };
  }

  async getStrengthAndCot(): Promise<StaggiToolResponse<MarketStrengthAndCotData | null>> {
    const mcpId = findStaggiMcpId("market_get_strength_and_cot");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "market_get_strength_and_cot", {});
        const parsed = parseMcpJsonResponse<MarketStrengthAndCotData>(raw);
        if (parsed?.data) return parsed;
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP market_get_strength_and_cot failed:", err);
      }
    }
    return {
      data: null,
      meta: createUnavailableMeta("Market strength & COT unavailable — connect Staggi MCP Server."),
    };
  }

  async getPortfolios(): Promise<StaggiToolResponse<PortfolioSummary[]>> {
    const mcpId = findStaggiMcpId("list_clients");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "list_clients", { limit: 15 });
        const content = (raw as Record<string, unknown>)?.content as
          Array<{ text?: string }> | undefined;
        const parsed = content?.[0]?.text ? JSON.parse(content[0].text) : raw;
        const clients = Array.isArray(parsed)
          ? parsed
          : (parsed?.clients as Array<Record<string, unknown>> | undefined);
        if (Array.isArray(clients) && clients.length > 0) {
          const nowIso = new Date().toISOString();
          const mapped: PortfolioSummary[] = clients.map((c) => ({
            portfolio_id: String(c.id ?? c.account_number ?? ""),
            client_label: String(c.name ?? "Client"),
            portfolio_label: `${c.name ?? "Client"} (${c.account_number ?? "Main"})`,
            mandate: String(c.risk_profile ?? "Advisory"),
            base_currency: String(c.currency ?? "BRL"),
            total_value: c.aum != null ? Number(c.aum) : null,
            open_reviews: 0,
            as_of: nowIso,
            allocations: [],
            holdings: [],
            top_exposures: [String(c.investment_horizon ?? "Multi-Asset")],
          }));
          return {
            data: mapped,
            meta: {
              schema_version: "1.0",
              request_id: `mcp-portfolios-${Date.now()}`,
              generated_at: nowIso,
              as_of: nowIso,
              completeness: "partial",
              freshness: { status: "fresh", explanation: "Live client directory from Staggi MCP." },
              sources: [
                {
                  source_id: "staggi:clients",
                  provider_id: "staggi_mcp",
                  provider_name: "Staggi Portfolio MCP",
                  source_type: "internal",
                  retrieved_at: nowIso,
                },
              ],
              warnings: [],
              is_demo: false,
            },
          };
        }
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP list_clients failed:", err);
      }
    }
    return {
      data: [],
      meta: createUnavailableMeta("Portfolios unavailable — connect Staggi MCP Server."),
    };
  }

  addToWatchlistLocal(quote: NormalizedQuote): boolean {
    if (this._watchlist.some((w) => w.instrument.symbol === quote.instrument.symbol)) {
      return false;
    }
    this._watchlist = [quote, ...this._watchlist];
    return true;
  }

  removeFromWatchlistLocal(symbol: string): void {
    this._watchlist = this._watchlist.filter((w) => w.instrument.symbol !== symbol);
  }
}

export const marketWorkspaceService = new MarketWorkspaceService();
