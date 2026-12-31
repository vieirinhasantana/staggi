import type { t } from "$lib/i18n";

export const MCP_BADGE_META: Record<
  string,
  {
    labelKey: Parameters<typeof t>[0];
    badges: string[];
    linkLabel: string;
    linkUrl: string;
  }
> = {
  "mcp-financedatabase": {
    labelKey: "settings.mcps.coverage",
    badges: ["300k+ Assets", "Equities & ETFs", "Funds & Indices"],
    linkLabel: "FinanceDatabase Docs",
    linkUrl: "https://www.jeroenbouma.com/projects/financedatabase/mcp",
  },
  "mcp-equibles-etf": {
    labelKey: "settings.mcps.transparency",
    badges: ["Holdings", "Portfolio Weights", "Overlap Analysis"],
    linkLabel: "Equibles ETF API",
    linkUrl: "https://equibles.com/etf-holdings-api",
  },
  "mcp-bonds": {
    labelKey: "settings.mcps.metrics",
    badges: ["Modified Duration", "YTM", "Rating & Convexity"],
    linkLabel: "Bond MCP Server",
    linkUrl: "https://mcp.so/servers/bond-mcp-server",
  },
  "mcp-treasury-yields": {
    labelKey: "settings.mcps.usCurve",
    badges: ["1M to 30Y", "Spread 10Y-2Y", "Risk-Free Benchmark"],
    linkLabel: "Treasury Yields MCP",
    linkUrl: "https://treasury-yields-rates-today-mcp.lipmichal.workers.dev",
  },
  "mcp-tickerinside": {
    labelKey: "settings.mcps.smartMoney",
    badges: ["SEC Form 4", "Director Purchases", "Whale Tracking"],
    linkLabel: "TickerInside MCP",
    linkUrl: "https://mcpservers.org/pt-BR/servers/tickerinside-com-agent",
  },
};
