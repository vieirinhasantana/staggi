import { pluginsStore } from "$lib/services/pluginsState.svelte";
import {
  createDemoMeta,
  createDemoTimeSeries,
  DEMO_EVENTS,
  DEMO_MACRO_DRIVERS,
  DEMO_NEWS_STORIES,
  DEMO_OVERVIEW,
  DEMO_PORTFOLIOS,
  DEMO_WATCHLIST,
} from "$lib/services/demoWorkspaceData";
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
  StaggiToolResponse,
} from "$lib/types";

/**
 * Finds the active Staggi MCP server (if connected) by checking registered tools.
 */
function findStaggiMcpId(requiredTool: string): string | null {
  const active = pluginsStore.mcps.filter((m) => m.active);
  for (const mcp of active) {
    if (mcp.tools?.some((t) => t.name === requiredTool)) {
      return mcp.id;
    }
  }
  const fallback = active.find(
    (m) => Boolean(m.endpoint) && !m.endpoint.startsWith("builtin://")
  );
  return fallback ? fallback.id : null;
}

function parseMcpJsonResponse<T>(raw: unknown): StaggiToolResponse<T> | null {
  try {
    if (typeof raw === "string") {
      const parsed = JSON.parse(raw);
      if (parsed && "data" in parsed && "meta" in parsed) return parsed as StaggiToolResponse<T>;
    }
    if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      if ("data" in obj && "meta" in obj) {
        return obj as unknown as StaggiToolResponse<T>;
      }
      const target =
        obj.result && typeof obj.result === "object"
          ? (obj.result as Record<string, unknown>)
          : obj;
      if ("data" in target && "meta" in target) {
        return target as unknown as StaggiToolResponse<T>;
      }
      if (target.structuredContent && typeof target.structuredContent === "object") {
        const sc = target.structuredContent as Record<string, unknown>;
        if ("data" in sc && "meta" in sc) return sc as unknown as StaggiToolResponse<T>;
      }
      // FastMCP standard result envelope: { content: [{ type: "text", text: "..." }] }
      const content = target.content as Array<{ text?: string }> | undefined;
      if (Array.isArray(content) && content[0]?.text) {
        const parsed = JSON.parse(content[0].text);
        if (parsed && "data" in parsed && "meta" in parsed) {
          return parsed as StaggiToolResponse<T>;
        }
      }
      if (obj.structuredContent && typeof obj.structuredContent === "object") {
        const sc = obj.structuredContent as Record<string, unknown>;
        if ("data" in sc && "meta" in sc) {
          return sc as unknown as StaggiToolResponse<T>;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export class MarketWorkspaceService {
  private _watchlist = $state<NormalizedQuote[]>([...DEMO_WATCHLIST]);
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
              if (!merged.some((m) => m.instrument.symbol.toUpperCase() === q.instrument.symbol.toUpperCase())) {
                merged.push(q);
              }
            }
            this._watchlist = merged;
          }
          return parsed;
        }
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP market_get_overview failed, falling back to DEMO:", err);
      }
    }
    this._demoMode = true;
    return {
      data: DEMO_OVERVIEW,
      meta: createDemoMeta("DEMO mode active — connect Staggi MCP Server for live market overview."),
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
              { action_key: "asset.open", target_ref: { entity_type: "instrument", entity_id: symbol }, reason_code: "INSPECT", availability: "available", confirmation_level: "none" },
              { action_key: "asset.analyze", target_ref: { entity_type: "instrument", entity_id: symbol }, reason_code: "ANALYZE", availability: "available", confirmation_level: "none" },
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
              freshness: { status: "delayed", explanation: "Yahoo Finance delayed quote via Tauri bridge." },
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

    const demoMatch = [...DEMO_WATCHLIST, ...DEMO_OVERVIEW.ticker_strip].find(
      (q) => q.instrument.symbol.toLowerCase() === symbol.toLowerCase()
    );
    return {
      data: demoMatch ?? null,
      meta: createDemoMeta(),
    };
  }

  async getTimeSeries(symbol: string, rangeKey = "3mo", interval = "1d"): Promise<StaggiToolResponse<NormalizedTimeSeries | null>> {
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
    const base = DEMO_WATCHLIST.find((q) => q.instrument.symbol === symbol)?.price ?? 100;
    return {
      data: createDemoTimeSeries(symbol, base, rangeKey),
      meta: createDemoMeta(),
    };
  }

  async getNewsFeed(query = "global markets economy", category?: string): Promise<StaggiToolResponse<NewsStory[]>> {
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
    const filtered = category
      ? DEMO_NEWS_STORIES.filter((s) => s.category.toLowerCase() === category.toLowerCase())
      : DEMO_NEWS_STORIES;
    return { data: filtered, meta: createDemoMeta() };
  }

  async getEconomicCalendar(region?: string, importance?: string): Promise<StaggiToolResponse<EconomicEvent[]>> {
    const mcpId = findStaggiMcpId("calendar_get_events");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "calendar_get_events", { region, importance });
        const parsed = parseMcpJsonResponse<EconomicEvent[]>(raw);
        if (parsed?.data) return parsed;
      } catch (err) {
        console.warn("[MarketWorkspaceService] MCP calendar_get_events failed:", err);
      }
    }
    return { data: DEMO_EVENTS, meta: createDemoMeta() };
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
    return { data: DEMO_MACRO_DRIVERS, meta: createDemoMeta() };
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
    return { data: null, meta: createDemoMeta() };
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
    return { data: null, meta: createDemoMeta() };
  }

  async getPortfolios(): Promise<StaggiToolResponse<PortfolioSummary[]>> {
    const mcpId = findStaggiMcpId("list_clients");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "list_clients", { limit: 15 });
        const content = (raw as Record<string, unknown>)?.content as Array<{ text?: string }> | undefined;
        const parsed = content?.[0]?.text ? JSON.parse(content[0].text) : raw;
        const clients = Array.isArray(parsed) ? parsed : (parsed?.clients as Array<Record<string, unknown>> | undefined);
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
        console.warn("[MarketWorkspaceService] MCP list_clients failed, falling back to DEMO:", err);
      }
    }
    return { data: DEMO_PORTFOLIOS, meta: createDemoMeta() };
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
