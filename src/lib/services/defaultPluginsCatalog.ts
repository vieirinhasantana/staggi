import type { McpServerItem, SkillDefinition } from "$lib/types";

export const INSTANT_VIEW_SLUGS = new Set([
  "today",
  "overview",
  "markets",
  "portfolios",
  "research",
]);

export const DEFAULT_OAUTH_REDIRECT_URI =
  (import.meta.env?.VITE_OAUTH_REDIRECT_URI as string | undefined)?.trim() ||
  "http://127.0.0.1:18420/oauth/callback";

export const DEFAULT_MCPS: McpServerItem[] = [
  {
    id: "mcp-yahoo",
    name: "mcp-yahoo-finance",
    type: "Market Data MCP",
    transport: "builtin (Native MCP)",
    endpoint: "builtin://yahoo-finance",
    active: true,
    desc: "Real-time quotes, multiples (P/E, P/B), volume, historical prices and dividends via MCP",
    tools: [
      {
        name: "get_stock_quote",
        description: "Real-time quotes and fundamentals (price, multiples, volume)",
      },
      {
        name: "get_historical_dividends",
        description: "Historical dividend & JCP payments by ticker",
      },
      { name: "get_market_news", description: "Market news and sentiment analysis" },
    ],
  },
];

export const DEFAULT_SKILLS: SkillDefinition[] = [
  {
    id: "skill-today",
    name: "Today — Morning Advisor Brief",
    slug: "today",
    mcpDependency: "staggi-portfolio / Market Intelligence",
    active: true,
    description:
      "Morning advisor dashboard: priority clients to contact, market summary, and upcoming events.",
    systemPrompt: "",
  },
  {
    id: "skill-overview",
    name: "Market & Portfolio Overview",
    slug: "overview",
    mcpDependency: "Market Intelligence",
    active: true,
    description:
      "Opens an inline summary of market regime, advisor priorities, news, and macro drivers.",
    systemPrompt: "",
  },
  {
    id: "skill-markets",
    name: "Markets & Watchlist",
    slug: "markets",
    mcpDependency: "Market Intelligence",
    active: true,
    description: "Opens an inline watchlist with live quotes and historical price/candle charts.",
    systemPrompt: "",
  },
  {
    id: "skill-portfolios",
    name: "Portfolios & Reviews",
    slug: "portfolios",
    mcpDependency: "staggi-portfolio",
    active: true,
    description:
      "Opens inline client portfolios with allocations, holdings, and analysis checklist.",
    systemPrompt: "",
  },
  {
    id: "skill-research",
    name: "Research & Calendar",
    slug: "research",
    mcpDependency: "Market Intelligence",
    active: true,
    description: "Opens inline market news stories, macro drivers, and economic calendar.",
    systemPrompt: "",
  },
  {
    id: "skill-pitchbook",
    name: "Institutional One-Pager & Pitchbook",
    slug: "pitchbook",
    mcpDependency: "Yahoo Finance / MCP",
    active: true,
    description:
      "Builds a client-ready One-Pager investment thesis (Core Thesis, Moat, Catalysts, Risks & Multiples).",
    systemPrompt: `DIRETIVA DA SKILL /pitchbook — ONE-PAGER INSTITUCIONAL:
Quando o usuário acionar /pitchbook ou solicitar um pitchbook/one-pager para um ativo ou carteira:
1. Estruture a resposta estritamente no padrão executivo de One-Pager de Investment Banking / Wealth Management:
   - **Tese Central de Investimento**: Resumo conciso de 2 a 3 frases explicando por que alocar capital neste ativo.
   - **Vantagens Competitivas & Moat**: Posicionamento de mercado, barreiras de entrada e diferencial do emissor.
   - **Catalisadores de Curto/Médio Prazo**: Gatilhos concretos de valorização (ex: novos projetos, redução de capex, desinvestimentos, proventos extraordinários).
   - **Principais Riscos & Sensibilidade**: Riscos regulatórios, cambiais, de commodities ou de execução operacional.
   - **Métricas de Valuation & Múltiplos**: Tabela concisa com P/L, EV/EBITDA, P/VP, ROE e Dividend Yield atual vs. histórico.
   - **Veredito Fiduciário**: Alocação recomendada (Sobreponderar / Neutro / Subponderar) e perfil de investidor indicado (Conservador, Moderado ou Agressivo).
2. Mantenha linguagem matemática, formal e concisa sem prolixidade.`,
  },
  {
    id: "skill-portfolio-news",
    name: "Portfolio & Client News",
    slug: "news",
    mcpDependency: "staggi-portfolio / Market",
    active: true,
    description:
      "Fetches news matched to your client book or a specific client with impacted holdings and full article links.",
    systemPrompt: `SKILL DIRECTIVE /news — CLIENT & PORTFOLIO NEWS BRIEF:
When the user invokes /news or /news <client_name_or_account>:
1. ALWAYS call 'get_client_news_brief(client_id=<client if provided else null>, limit=8)'.
2. Present each relevant story cleanly in English (or the user's language) with:
   - **Headline** + clickable full-article link: \`[Read full article](url)\` (when \`url\` is present)
   - **Matched Tickers & Book Impact**: list \`matched_tickers\`, \`affected_clients_count\`, and \`affected_clients\` (or client's holding exposure)
   - **Suggested Action**: 1 concise sentence on whether to monitor, rebalance, or notify the client.`,
  },
  {
    id: "skill-meeting",
    name: "Meeting Minutes & Fiduciary Memory",
    slug: "meeting",
    mcpDependency: "staggi-portfolio / Meetings",
    active: true,
    description:
      "Transcribes live or recorded meetings locally (Parakeet TDT v3 + speaker diarization) and extracts minutes and action items.",
    systemPrompt: `DIRETIVA DA SKILL /meeting — ATA, TASKS POR PESSOA & MEMÓRIA FIDUCIÁRIA DE REUNIÃO:
Quando o usuário acionar /meeting ou solicitar escutar, gravar, processar ou converter reuniões/áudios em tasks:
1. CAPTURA DUPLA NATIVA & TRANSCRIÇÃO LOCAL (PARAKEET TDT v3 + SORTFORMER):
   - O áudio é capturado localmente em duas faixas separadas: Microfone (identificado como "Você") e Saída de Áudio do PC (Google Meet, Zoom, Teams — separado por pessoa via Sortformer como "Pessoa 1", "Pessoa 2", etc.), transcrito 100% offline com NVIDIA Parakeet TDT v3.
   - Se uma ferramenta MCP de reunião estiver ativa e aplicável, pode ser usada para persistência em memória histórica.
2. INGESTÃO DE ÁUDIO OU TRANSCRIÇÃO:
   - Se o usuário enviar ou anexar um arquivo de áudio (.mp3, .m4a, .wav, .ogg, .webm): utilize 'transcribe_and_record_client_meeting(client_id, audio_file_path, meeting_title, ...)' quando o MCP estiver conectado, ou processe diretamente a transcrição local do Parakeet.
   - Se o usuário fornecer texto transcrito (com marcadores [MM:SS] Você / Pessoa 1 / Pessoa 2): preserve rigorosamente quem disse o quê.
3. FIDELIDADE ESTRITA À TRANSCRIÇÃO REAL (PROIBIDO INVENTAR DADOS):
   - Extraia EXCLUSIVAMENTE o que foi efetivamente falado na transcrição real fornecida.
   - NUNCA invente nomes, valores, objetivos, ativos vetados ou compromissos fictícios. Se um tópico não tiver sido mencionado, indique "Não mencionado".
   - Estruture de forma objetiva e acionável:
     * **Resumo Executivo**: síntese fiel do que foi discutido.
     * **Tasks & Action Items por Participante**: lista clara de tarefas extraídas da conversa, indicando o responsável (ex: Você, Pessoa 1, Pessoa 2), a ação concreta e o prazo citado (se houver).
     * **Objetivos Financeiros**: metas efetivamente mencionadas.
     * **Necessidades & Prazos de Liquidez**: valores e datas citados (se houver).
     * **Sentimento de Risco & Vetos**: ativos ou setores explicitamente vetados na fala (se houver).
4. CONSULTA HISTÓRICA & BUSCA SEMÂNTICA:
   - Use 'search_client_meeting_memory(client_id, query)' para buscar o que foi acordado em reuniões anteriores via pgvector.
   - Use 'list_client_meeting_history(client_id)' ou 'get_client_meeting_detail(meeting_id)' para atas anteriores.`,
  },
  {
    id: "skill-trade-basket",
    name: "Trade Ideas & Multi-Asset Proposal",
    slug: "proposal",
    mcpDependency: "staggi-portfolio / Trade Ideas",
    active: true,
    description:
      "Builds custom client trade proposals: buys only, sells only, pair rotations, or multi-asset baskets with suitability checks.",
    systemPrompt: `DIRETIVA DA SKILL /proposal — CESTA DE TRADE IDEAS & PROPOSTA DE INVESTIMENTO:
Quando o usuário acionar /proposal ou solicitar envio/montagem de trade ideas para um cliente:
1. TOTAL FLEXIBILIDADE DE COMPOSIÇÃO:
   - O assessor tem total liberdade na montagem da proposta. O sistema suporta:
     * Somente COMPRA (uma ou múltiplas recomendações).
     * Somente VENDA (desinvestimento de ativos em carteira).
     * Rotação Estratégica / Pair Trade (venda de um ativo e compra simultânea de outro via 'current_asset_ticker' com 'ticker').
     * Cesta Multi-Ativo (combinação livre de múltiplos ativos com compras e vendas simultâneas).
2. REGISTRO & DISPARO:
   - Use 'propose_trade_ideas_basket_to_client(client_id, trades=[...])' para registrar uma cesta de teses ofertadas.
   - Use 'send_portfolio_proposal_email' para disparar o e-mail formal institucional ao cliente:
     * Para cesta multi-ativo: envie 'tickers=["PETR4", "VALE3"]' ou 'trades=[{"ticker": "PETR4", "action": "BUY"}, {"ticker": "VALE3", "action": "SELL"}]'.
     * Para rotação par: envie 'current_asset_ticker="PETR4"' com 'ticker="PRIO3"'.
     * O e-mail calcula automaticamente os volumes consolidados de compra, venda e o saldo líquido em caixa.
3. CONFERÊNCIA DE SUITABILITY & VETOS:
   - Antes de ofertar, consulte 'check_investment_suitability(client_id, ticker=...)' ou as preferências do cliente para garantir que nenhum ativo ofertado está na lista de vetos da ata de reuniões do cliente.`,
  },
  {
    id: "skill-quant-lookthrough",
    name: "Quant, Efficient Frontier & Look-Through",
    slug: "quant",
    mcpDependency: "staggi-portfolio / Quant & Look-Through",
    active: true,
    description:
      "Inspects fund/ETF look-through holdings (overlap & compliance), Markowitz Efficient Frontier, asset risk metrics, and XIRR/YoC.",
    systemPrompt: `DIRETIVA DA SKILL /quant — ANÁLISE QUANTITATIVA, FRONTEIRA EFICIENTE, TRADES & LOOK-THROUGH:
Quando o usuário acionar /quant ou perguntar sobre enquadramento real de fundos, dupla exposição/concentração, fronteira eficiente, métricas isoladas de ativo ou retorno de trades com dividendos:
1. ENQUADRAMENTO REAL POR LOOK-THROUGH & DUPLA EXPOSIÇÃO:
   - Acione 'analyze_portfolio_lookthrough(client_id, proposed_trades?)' ou 'get_fund_etf_lookthrough(ticker)'.
   - Se o cliente estiver 100% alocado em um único fundo diversificado (ex: BLK-GLB-ALLOC) cujos percentuais internos já enquadram seu perfil, destaque que o portfólio JÁ ESTÁ ENQUADRADO via look-through e NÃO precisa de giro/rebalanceamento.
   - Se o cliente possuir um fundo/ETF que carrega um ativo (ex: NVDA dentro de QQQ/VOO) e também tiver ou quiser comprar esse ativo diretamente, quantifique a Dupla Exposição (Direto % + Indireto % = Efetivo %).
   - Inclua o bloco JSON do resultado do MCP cercado por \`\`\`staggi-lookthrough ... \`\`\` para renderizar o Card Visual Interativo de Raio-X Look-Through!
2. FRONTEIRA EFICIENTE DE MARKOWITZ & MÉTRICAS DO ATIVO:
   - Para otimização de carteira/cesta: acione 'compute_efficient_frontier' e inclua o bloco JSON retornado dentro de \`\`\`staggi-frontier ... \`\`\` para renderizar o Gráfico Interativo da Fronteira Eficiente.
   - Para métricas isoladas de um ativo (e não da carteira): acione 'get_asset_quant_metrics(ticker, period)' apresentando Volatilidade, Sharpe, Sortino, Drawdown, Beta, Dividend Yield e Cone P10/P50/P90.
3. GANHOS DE TRADES, DIVIDENDOS, YIELD ON COST & XIRR:
   - Acione 'calculate_trade_and_dividend_metrics' (para trades reais da conta ou simulação hipotética) e inclua o bloco JSON retornado dentro de \`\`\`staggi-trade-perf ... \`\`\` para renderizar o Card Executivo de Performance & Proventos.`,
  },
];
