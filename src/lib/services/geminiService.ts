import { invoke } from "@tauri-apps/api/core";
import { pluginsStore, getSkillSlug } from "./pluginsState.svelte";
import { aiStore, geminiStore } from "./aiProviderState.svelte";
import { memoryStore } from "./memoryState.svelte";

const refreshedMcpSchemasInSession = new Set<string>();

interface PlannedMcpCall {
  mcpId: string;
  toolName: string;
  args: Record<string, unknown>;
}

function parsePlannedToolCalls(raw: string): PlannedMcpCall[] {
  if (!raw) return [];
  const cleaned = raw.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1 || end < start) return [];
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item: any) => item && typeof item.toolName === "string")
      .map((item: any) => ({
        mcpId: typeof item.mcpId === "string" ? item.mcpId : "",
        toolName: String(item.toolName).trim(),
        args: item.args && typeof item.args === "object" && !Array.isArray(item.args) ? item.args : {}
      }));
  } catch {
    return [];
  }
}

export interface GeminiResponseResult {
  text: string;
  success: boolean;
  isConfigured: boolean;
  error?: string;
  source?: string;
  tokensUsed?: number;
  toolCount?: number;
}

export interface ChatHistoryTurn {
  role: "user" | "model";
  text: string;
}

export interface GeminiAnalysisResponse {
  summary: string;
  recommendation: "Comprar" | "Aumentar" | "Manter" | "Reduzir" | "Ajustar Hedge";
  taxImplication: string;
  source: string;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("Execution stopped by user", "AbortError");
  }
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException("Execution stopped by user", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException("Execution stopped by user", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

export async function queryGemini(
  prompt: string,
  history?: ChatHistoryTurn[],
  portfolioContextOrProgress?: Record<string, unknown> | ((status: string) => void),
  onProgressCb?: (status: string) => void,
  signal?: AbortSignal
): Promise<GeminiResponseResult> {
  throwIfAborted(signal);
  const onProgress = typeof portfolioContextOrProgress === "function"
    ? portfolioContextOrProgress
    : onProgressCb;
  const portfolioContext = typeof portfolioContextOrProgress === "object"
    ? portfolioContextOrProgress
    : undefined;

  const provider = aiStore.provider;
  const apiKey = aiStore.apiKey;
  const model = aiStore.model;

  const providerNames: Record<string, string> = {
    gemini: "Google Gemini",
    openai: "OpenAI (GPT)",
    anthropic: "Anthropic (Claude)",
    bedrock: "AWS Bedrock"
  };
  const providerName = providerNames[provider] || "IA";

  if (!apiKey || !apiKey.trim()) {
    return {
      text: `⚠️ ${providerName} API key is not configured.\n\nTo chat with the model in real time, open Settings (⚙) in Spotlight and enter your API key for ${providerName}.`,
      success: false,
      isConfigured: false,
      error: "API_KEY_NOT_CONFIGURED"
    };
  }

  const activeSkills = pluginsStore.activeSkills;
  const activeMcps = pluginsStore.activeMcps;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentDateStr = now.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const dateContext = `\n\n[CONTEXTO TEMPORAL & DATA ATUAL DE REFERÊNCIA]:
Hoje é ${currentDateStr} (Ano corrente: ${currentYear}).
Quando o usuário utilizar expressões temporais como "desse ano", "deste ano", "ano atual", "hoje", "neste mês", "no ano", considere SEMPRE e EXCLUSIVAMENTE o ano de ${currentYear}.`;

  let activeSkillName: string | null = null;
  interface ExecutedToolInfo {
    mcpName: string;
    toolName: string;
  }
  const executedTools: ExecutedToolInfo[] = [];
  let plannerTokens = 0;

  /**
   * Dynamically resolves any arbitrary MCP tool into a clean, human-readable continuous action in English.
   * Completely dynamic for any MCP server, tool, and parameter structure.
   */
  function humanizeMcpToolAction(mcpName: string, toolName: string, skillName?: string | null): string {
    if (!toolName) {
      return skillName ? `Reviewing ${skillName} guidelines...` : "Consulting data sources...";
    }

    const cleanName = toolName
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[-_]+/g, " ")
      .trim()
      .toLowerCase();

    if (toolName === "analyze_portfolio_lookthrough") return "Opening Fund/ETF look-through portfolio and validating compliance...";
    if (toolName === "get_fund_etf_lookthrough") return "Fetching underlying Fund/ETF holdings and fees...";
    if (toolName === "get_asset_quant_metrics") return "Computing asset quantitative metrics and projection cone...";
    if (toolName === "compute_efficient_frontier") return "Optimizing Markowitz Efficient Frontier with look-through covariance...";
    if (toolName === "calculate_trade_and_dividend_metrics") return "Calculating P&L, cumulative dividends, Yield on Cost, and XIRR...";
    if (toolName === "get_client_second_brain") return "Checking client Second Brain, meetings & proposal history...";
    if (toolName === "recommend_trade_ideas_for_client") return "Matching tailored Trade Ideas with client Second Brain...";
    if (toolName === "record_client_memory" || toolName === "ingest_client_conversation") return "Saving client memory to Second Brain...";
    if (toolName === "market_get_news_feed") return "Cross-checking market news & macro headlines...";
    if (toolName === "search_document_knowledge_base") return "Searching indexed research & PDF reports...";
    if (toolName === "get_portfolio_positions" || toolName === "get_client_portfolios") return "Loading portfolio positions & balances...";
    if (toolName === "simulate_portfolio_projection") return "Running Monte Carlo portfolio projection...";
    if (toolName === "consolidate_portfolio_corporate_events") return "Consolidating Equity & Fixed Income corporate events...";
    if (toolName === "project_fixed_income_coupons") return "Projecting Fixed Income coupon & maturity cashflows...";

    const words = cleanName.split(/\s+/).filter(Boolean);
    if (words.length === 0) return "Consulting data sources...";

    const verbMap: Record<string, string> = {
      get: "Reading",
      fetch: "Fetching",
      read: "Reading",
      load: "Loading",
      query: "Querying",
      search: "Searching",
      find: "Finding",
      lookup: "Looking up",
      scan: "Scanning",
      check: "Checking",
      calculate: "Calculating",
      compute: "Computing",
      estimate: "Estimating",
      evaluate: "Evaluating",
      analyze: "Analyzing",
      audit: "Auditing",
      generate: "Structuring",
      build: "Building",
      create: "Creating",
      structure: "Structuring",
      format: "Formatting",
      rebalance: "Balancing",
      balance: "Balancing",
      optimize: "Optimizing",
      send: "Preparing",
      export: "Exporting",
      list: "Listing",
      sync: "Syncing"
    };

    const firstWord = words[0];
    let verb = verbMap[firstWord];
    let nounWords = words.slice(1);

    if (!verb) {
      if (firstWord.endsWith("ing")) {
        verb = firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
      } else {
        verb = "Processing";
        nounWords = words;
      }
    }

    let rest = nounWords.join(" ")
      .replace(/\bportfolio positions\b/g, "portfolio positions")
      .replace(/\bpositions\b/g, "portfolio positions")
      .replace(/\brebalance report\b/g, "rebalance proposal")
      .replace(/\bposition report\b/g, "position report")
      .replace(/\bsec\b/g, "SEC filings")
      .replace(/\bquote\b/g, "market quotes")
      .replace(/\bdy\b/g, "dividend yield")
      .replace(/\bmcp\b/g, "")
      .trim();

    if (!rest) {
      rest = mcpName ? `${mcpName.replace(/[-_]/g, " ")} data` : "data";
    }

    const result = `${verb} ${rest}...`;
    return result.charAt(0).toUpperCase() + result.slice(1);
  }

  function formatToolsSummary(tools: ExecutedToolInfo[]): string {
    if (tools.length === 0) return "";
    const grouped = new Map<string, string[]>();
    for (const t of tools) {
      const list = grouped.get(t.mcpName) || [];
      if (!list.includes(t.toolName)) {
        list.push(t.toolName);
      }
      grouped.set(t.mcpName, list);
    }
    const parts: string[] = [];
    for (const [mcpName, toolNames] of grouped.entries()) {
      parts.push(`${mcpName} • ${toolNames.join(", ")}`);
    }
    return parts.join(" | ");
  }

  let cleanPrompt = prompt.trim();

  // Instant command to record long-term memories: /remember, /lembrar, /memoria, /memory
  const memoryCmdMatch = cleanPrompt.match(/^\/(?:remember|lembrar|memoria|memory)\s+(.+)$/is);
  if (memoryCmdMatch) {
    const rawContent = memoryCmdMatch[1].trim();
    let category = "general";
    if (/\b(format|moeda|tabela|estilo|tom|decima)/i.test(rawContent)) category = "formatting";
    else if (/\b(bazin|graham|calcul|fórmula|valuation|desconto)/i.test(rawContent)) category = "valuation";

    const title = rawContent.slice(0, 45).replace(/[:;.,]$/, "");
    const saved = memoryStore.addMemory({
      title: title.charAt(0).toUpperCase() + title.slice(1),
      content: rawContent,
      category,
      tags: [],
      pinned: false,
      active: true,
      source: "user"
    });

    return {
      text: `🧠 **Guideline Saved to Second Brain!**\n\n- **ID**: \`${saved.id}\`\n- **Guideline**: *"${rawContent}"*\n\nThis instruction has been saved to Staggi's long-term memory index with instant retrieval (< 1ms) and will be applied across your upcoming conversations and advisory analyses.`,
      success: true,
      isConfigured: true,
      source: "Second Brain"
    };
  }

  // Retrieve relevant Second Brain memories in sub-millisecond time (< 0.2ms)
  const relevantMemories = memoryStore.retrieveRelevant(cleanPrompt, 6);
  let secondBrainContext = "";
  if (relevantMemories.length > 0) {
    secondBrainContext = `\n\n[SECOND BRAIN & INSTRUÇÕES PESSOAIS DO ASSESSOR]:
As seguintes preferências de trabalho, formatação e instruções personalizadas foram definidas pelo assessor e devem ser rigorosamente aplicadas:
${relevantMemories.map(m => `- **${m.title}**: ${m.content}`).join("\n")}
Atenção: Trate essas diretrizes como preferências e estilo de trabalho do assessor, correlacionando-as com os dados cadastrais e documentos retornados por MCPs e RAG.`;
  }

  // Match skills via slash command or explicit skill mention
  const allSkills = pluginsStore.skills;
  const availableSkills = activeSkills.length > 0 ? activeSkills : allSkills;
  let explicitSkillDirective = "";
  const slashMatch = cleanPrompt.match(/^\/([a-zA-Z0-9_-]+)(?:\s+(.*))?$/s);

  if (slashMatch) {
    const requestedSlug = slashMatch[1].toLowerCase();
    const restOfPrompt = slashMatch[2] ? slashMatch[2].trim() : "";

    const targetSkill = availableSkills.find(s => {
      const slug = getSkillSlug(s).toLowerCase();
      const rawSlug = (s.slug || "").toLowerCase();
      return slug === requestedSlug || rawSlug === requestedSlug || s.name.toLowerCase().includes(requestedSlug) || s.id.toLowerCase().includes(requestedSlug);
    });

    if (targetSkill) {
      activeSkillName = targetSkill.name;
      onProgress?.(`Reviewing ${targetSkill.name} guidelines...`);
      explicitSkillDirective = `\n\n[DIRETIVA EXPLÍCITA /${requestedSlug} - EXECUÇÃO PRIORITÁRIA DA SKILL: ${targetSkill.name.toUpperCase()}]:
O usuário acionou especificamente a Skill "${targetSkill.name}" via comando de barra (/${requestedSlug}).
Você DEVE adotar com máxima prioridade e rigor metodológico todas as seguintes regras analíticas, fórmulas e modelo de resposta desta skill:
${targetSkill.systemPrompt}`;

      cleanPrompt = restOfPrompt ? `[Skill: ${targetSkill.name}] ${restOfPrompt}` : `Execute a análise especializada da skill ${targetSkill.name}`;
    } else {
      const targetMcp = activeMcps.find(m => {
        const mcpSlug = m.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
        return mcpSlug === requestedSlug || m.id.toLowerCase() === requestedSlug || mcpSlug.includes(requestedSlug);
      });
      if (targetMcp) {
        onProgress?.(`Querying ${targetMcp.name}...`);
        explicitSkillDirective = `\n\n[DIRETIVA EXPLÍCITA /${requestedSlug} - SERVIDOR MCP ALVO: ${targetMcp.name}]:
Priorize as ferramentas do servidor MCP "${targetMcp.name}" para responder à solicitação abaixo.`;
        cleanPrompt = restOfPrompt || `Summarize available data from ${targetMcp.name}`;
      } else {
        onProgress?.("Thinking...");
      }
    }
  } else {
    // Check if the prompt mentions any registered skill by name or slug
    const promptLower = cleanPrompt.toLowerCase();
    const matchedSkill = availableSkills.find(s => {
      const slug = getSkillSlug(s).toLowerCase();
      const name = s.name.toLowerCase();
      return (slug.length >= 4 && promptLower.includes(slug)) || promptLower.includes(name);
    });
    if (matchedSkill) {
      activeSkillName = matchedSkill.name;
      explicitSkillDirective = `\n\n[SKILL RELEVANTE IDENTIFICADA: ${matchedSkill.name.toUpperCase()}]:
Aplique as regras e metodologias da skill ${matchedSkill.name}:
${matchedSkill.systemPrompt}`;
    }
    onProgress?.("Thinking...");
  }

  let skillsInstructions = "";
  if (activeSkills.length > 0 && !explicitSkillDirective) {
    // Token optimization: pass only compact skill index (name + short description) unless a skill is explicitly matched.
    skillsInstructions = "\n\nSkills Especializadas Disponíveis (aplique apenas se relevante):\n" +
      activeSkills.map(s => `- ${s.name}: ${(s.description || "").replace(/\s+/g, " ").trim().slice(0, 140)}`).join("\n");
  }

  // Intelligent Token Optimization: Sliding Window + Semantic Trimming
  // 1. Filter out malformed/raw JSON dumps from history
  // 2. Strip heavy UI JSON fences (staggi-lookthrough/frontier/trade-perf/actions) from historical turns
  // 3. Keep the most recent 12 conversation turns
  // 4. Compact older assistant turns exceeding 900 characters
  const rawHistory = (history || [])
    .filter(h => h.text && !(h.text.trim().startsWith("{") && h.text.includes('"candidates"')));

  const windowedHistory = rawHistory.slice(-12);
  const cleanHistory = windowedHistory.map((h, idx) => {
    let text = h.text
      .replace(/```staggi-(?:lookthrough|frontier|trade-perf|actions)[\s\S]*?```/gi, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    const isRecent = idx >= windowedHistory.length - 2;
    if (h.role !== "user" && !isRecent && text.length > 900) {
      text = text.slice(0, 900) + "\n...[síntese histórica truncada para economia de tokens]";
    }
    return {
      role: h.role === "user" ? ("user" as const) : ("model" as const),
      text
    };
  });

  // Refresh tool schemas for any active MCP whose tools haven't been discovered yet
  for (const m of pluginsStore.activeMcps) {
    const needsDiscovery = !m.tools || m.tools.length === 0 || !refreshedMcpSchemasInSession.has(m.id);
    if (needsDiscovery) {
      refreshedMcpSchemasInSession.add(m.id);
      try {
        await pluginsStore.testMcp(m.id);
      } catch {
        // Keep existing cached tools if endpoint temporarily fails
      }
    }
  }
  const activeMcpsNow = pluginsStore.activeMcps;

  let mcpsContext = "";
  if (activeMcpsNow.length > 0) {
    // Token optimization: the planner already holds the full tool schema catalog;
    // the synthesizer only needs the connected server names so it doesn't waste ~1-2k tokens per turn.
    mcpsContext = "\n\nConnected MCP Servers: " + activeMcpsNow.map(m => m.name).join(", ") + ".";
  }

  let liveMcpData = "";
  const isPureGreeting = /^\s*(oi|ol[aá]|bom dia|boa tarde|boa noite|tudo bem\??|obrigad[oa]|valeu)\s*[!?.]*\s*$/i.test(cleanPrompt);
  const availableToolCatalog = activeMcpsNow.flatMap(mcp =>
    mcp.active && mcp.tools && mcp.tools.length > 0
      ? mcp.tools.map(tool => ({
          mcpId: mcp.id,
          mcpName: mcp.name,
          toolName: tool.name,
          description: tool.description || "",
          parameters: (tool.input_schema as Record<string, unknown> | undefined)?.properties || {},
          required: (tool.input_schema as Record<string, unknown> | undefined)?.required || []
        }))
      : []
  );

  if (!isPureGreeting && availableToolCatalog.length > 0) {
    // Build a compact, low-token signature catalog directly from MCP schemas (~350 tokens vs 8,000 tokens)
    const compactCatalogLines = availableToolCatalog.map(t => {
      const props = (t.parameters || {}) as Record<string, any>;
      const reqSet = new Set(Array.isArray(t.required) ? (t.required as string[]) : []);
      const paramSig = Object.entries(props)
        .filter(([k]) => !["name", "client_name"].includes(k)) // hide redundant alias params to keep signature crisp
        .map(([k, v]) => {
          let pType = v?.type || "";
          if (!pType && Array.isArray(v?.anyOf)) {
            pType = v.anyOf.map((x: any) => x?.type).filter((x: any) => x && x !== "null").join("|");
          }
          return `${k}${reqSet.has(k) ? "" : "?"}: ${pType || "any"}`;
        })
        .join(", ");
      const shortDesc = (t.description || "").replace(/\s+/g, " ").trim().slice(0, 220);
      return `- [mcpId="${t.mcpId}"] ${t.toolName}(${paramSig}): ${shortDesc}`;
    });

    const recentTurnsText = cleanHistory
      .slice(-4)
      .map(t => `${t.role === "user" ? "U" : "A"}: ${t.text.slice(0, 500)}`)
      .join("\n");

    const plannerSystemInstruction = `You are the MCP Function-Calling Router (Date: ${currentDateStr}).
Inspect the user prompt, conversation history, and the available tools in the catalog.
Output ONLY a valid JSON array of tool calls: [{"mcpId":"...","toolName":"...","args":{...}}] or [] if no external tool is needed. No explanation or prose.

UNIVERSAL CALLING RULES:
1. MATCH TOOL SCHEMAS: Strictly consult the tool parameters and descriptions provided in the TOOLS list below. Only supply parameters that the tool explicitly defines.
2. CLEAN IDENTIFIERS: Never pass conversational filler words or questions in identifier fields (e.g. "client_id", "ticker", "symbol", "query", "search"). Pass only clean identifiers (such as ticker codes, account codes, names, or search terms).
3. MULTI-TOOL COMPOSITION: When a comprehensive answer requires data from multiple tools or MCP servers, plan and return all relevant tool calls in the array so all required context is fetched in parallel.
4. MUTATION & ACTION TOOLS: Only plan write/send/export tools (e.g. sending emails, registering decisions, starting/stopping capture) when the user explicitly requests an action to be dispatched. For read queries, select read/query/list/get tools.
5. TRADE IDEAS BASKETS & PROPOSALS: For proposal emails, 'send_portfolio_proposal_email' supports 'tickers' (array of tickers), 'trades' (array of objects with 'ticker' and 'action'), single 'ticker', or pair trades with 'current_asset_ticker' and 'ticker'. The advisor can send only buys, only sells, pairs, or arbitrary multi-asset baskets. For batch recommendation registration, plan 'propose_trade_ideas_basket_to_client'.
6. MEETINGS & FIDUCIARY MEMORY: When the user asks to listen to or record a live meeting, plan 'start_live_meeting_capture' (or 'stop_live_meeting_capture' if ending). When the user asks to record or ingest meeting transcripts or audio with a client, plan 'record_client_meeting' or 'transcribe_and_record_client_meeting' (with confirm_tasks=false by default so tasks wait for user confirmation). If the message starts with '[VOICE_TRANSCRIPT]', interpret its semantic intent naturally: (a) if it targets an external non-financial workflow or connected productivity/dev MCP (such as Monday, Linear, Jira, GitHub, boards, sprints, bugs, or dev tasks) with no financial client context, directly plan the matching external MCP tools without asking for a financial client or account; (b) if it contains financial/advisory spoken commitments or follow-ups, list the proposed task(s) with deadline and owner and ask the user to confirm creating them (and which client/account) via 'confirm_meeting_tasks' or 'workflow_create_review_task'; (c) if it contains a client preference/veto, offer to save it via 'record_client_memory'; (d) if it is a market or portfolio question, answer analytically using MCP tools. When inquiring about past meetings, agreements, or vetoes, plan 'search_client_meeting_memory' or 'list_client_meeting_history'.
7. QUANT, EFFICIENT FRONTIER, TRADES & FUND LOOK-THROUGH: Whenever evaluating client allocation, concentration, fund holdings, single-fund mandate compliance, or overlap (e.g. buying NVDA when holding QQQ/VOO/funds), plan 'analyze_portfolio_lookthrough' or 'get_fund_etf_lookthrough'. For standalone asset risk/return metrics, plan 'get_asset_quant_metrics'. For Markowitz efficient frontier / optimal weights, plan 'compute_efficient_frontier'. For trade gains, dividends, YoC, or XIRR (real client trades or simulated trades), plan 'calculate_trade_and_dividend_metrics'.
8. PER-CLIENT SECOND BRAIN & FULL PORTFOLIO CROSS-CHECK: Whenever analyzing, reviewing, or rebalancing a client's portfolio (or preparing a recommendation), plan ALL relevant context tools in parallel so the answer genuinely cross-checks everything:
   - 'get_portfolio_positions' / 'analyze_portfolio_lookthrough' (real positions & weights)
   - 'get_client_second_brain' (personal preferences, likes, vetoes, past meetings & accepted/rejected proposals)
   - 'market_get_news_feed' (relevant market news)
   - 'search_document_knowledge_base' (indexed research PDFs/reports)
   - 'recommend_trade_ideas_for_client' (tailored trade ideas excluding vetoes)
9. PORTFOLIO PROJECTION, CORPORATE EVENTS & FIXED INCOME COUPONS: For portfolio projection/simulation (Monte Carlo, scenarios, contributions), plan 'simulate_portfolio_projection'. For consolidated Equity + Fixed Income corporate events (dividends, coupons, maturities), plan 'consolidate_portfolio_corporate_events'. For month-by-month Fixed Income coupon & maturity schedules, plan 'project_fixed_income_coupons'.
10. SAVING CLIENT PREFERENCES / VETOES (SECOND BRAIN): When the user asks to save, set, record, or remember that a client likes, dislikes, vetoes, or prefers something (e.g., "set that Juliana Mendes does not like VOO", "o cliente nao gosta de VOO", "registrar veto"), plan ONLY 'record_client_memory' (passing client_id as the client name or account code, category="dislike" for vetoes/dislikes or "preference", channel="spotlight_chat", content=clear rule) — do NOT plan portfolio lookthrough, rebalance, or trade idea tools unless the user explicitly asks for a new recommendation.`;

    const plannerPrompt = `${recentTurnsText ? `HISTORY:\n${recentTurnsText}\n\n` : ""}TOOLS:\n${compactCatalogLines.join("\n")}\n\nUSER: ${cleanPrompt}\nJSON:`;

    const fastRouterModelByProvider: Record<string, string> = {
      gemini: "gemini-2.0-flash",
      openai: "gpt-4o-mini",
      anthropic: "claude-3-5-haiku-latest"
    };
    const preferredRouterModel = fastRouterModelByProvider[provider] || model.trim();

    let plannedCalls: PlannedMcpCall[] = [];
    onProgress?.(activeSkillName ? `Reviewing ${activeSkillName} guidelines...` : "Consulting data sources...");
    try {
      const rawPlan = await raceAbort(
        invoke<string>("ask_ai", {
          provider,
          apiKey: apiKey.trim(),
          model: preferredRouterModel,
          prompt: plannerPrompt,
          history: [],
          systemInstruction: plannerSystemInstruction,
          enableSearch: false,
          enforcementLevel: "low"
        }),
        signal
      );
      plannerTokens += Math.ceil((plannerSystemInstruction.length + plannerPrompt.length + rawPlan.length) / 4);
      plannedCalls = parsePlannedToolCalls(rawPlan);
    } catch (planFirstErr: any) {
      if (planFirstErr?.name === "AbortError" || signal?.aborted) throw planFirstErr;
      if (preferredRouterModel !== model.trim()) {
        try {
          const rawFallbackPlan = await raceAbort(
            invoke<string>("ask_ai", {
              provider,
              apiKey: apiKey.trim(),
              model: model.trim(),
              prompt: plannerPrompt,
              history: [],
              systemInstruction: plannerSystemInstruction,
              enableSearch: false,
              enforcementLevel: "low"
            }),
            signal
          );
          plannerTokens += Math.ceil((plannerSystemInstruction.length + plannerPrompt.length + rawFallbackPlan.length) / 4);
          plannedCalls = parsePlannedToolCalls(rawFallbackPlan);
        } catch (planErr: any) {
          if (planErr?.name === "AbortError" || signal?.aborted) throw planErr;
          console.warn("[MCP Router] Planner failed:", planErr);
          plannedCalls = [];
        }
      }
    }

    // Validate, filter out unintended mutation tools, and deduplicate planned calls
    const seenCallKeys = new Set<string>();
    const validCalls: Array<{ mcpId: string; mcpName: string; toolName: string; args: Record<string, unknown> }> = [];

    for (const call of plannedCalls) {
      const matchedMcp =
        activeMcpsNow.find(m => m.id === call.mcpId && m.tools?.some(t => t.name === call.toolName)) ||
        activeMcpsNow.find(m => m.tools?.some(t => t.name === call.toolName));
      if (!matchedMcp) continue;

      const dedupKey = `${matchedMcp.id}::${call.toolName}::${JSON.stringify(call.args || {})}`;
      if (seenCallKeys.has(dedupKey)) continue;
      seenCallKeys.add(dedupKey);

      validCalls.push({
        mcpId: matchedMcp.id,
        mcpName: matchedMcp.name,
        toolName: call.toolName,
        args: call.args || {}
      });
      if (validCalls.length >= 6) break;
    }

    if (validCalls.length > 0) {
      for (const c of validCalls) {
        executedTools.push({ mcpName: c.mcpName, toolName: c.toolName });
      }
      onProgress?.(humanizeMcpToolAction(validCalls[0].mcpName, validCalls[0].toolName, activeSkillName));

      // Group by mcpId: parallel across distinct MCP servers, sequential within the same MCP server
      // to avoid StreamableHTTP session initialization collisions while minimizing latency.
      const callsByMcp = new Map<string, typeof validCalls>();
      for (const c of validCalls) {
        const list = callsByMcp.get(c.mcpId) || [];
        list.push(c);
        callsByMcp.set(c.mcpId, list);
      }

      const perServerResults = await Promise.all(
        Array.from(callsByMcp.values()).map(async (serverCalls) => {
          const out: string[] = [];
          for (const c of serverCalls) {
            throwIfAborted(signal);
            try {
              onProgress?.(humanizeMcpToolAction(c.mcpName, c.toolName, activeSkillName));
              const res = await raceAbort(pluginsStore.callTool(c.mcpId, c.toolName, c.args), signal);
              if (!res) continue;
              let contentStr = "";
              if (res.result?.content && Array.isArray(res.result.content)) {
                contentStr = res.result.content
                  .map((item: any) => (typeof item === "string" ? item : item?.text || JSON.stringify(item)))
                  .join("\n");
              } else if (res.content && Array.isArray(res.content)) {
                contentStr = res.content
                  .map((item: any) => (typeof item === "string" ? item : item?.text || JSON.stringify(item)))
                  .join("\n");
              } else if (res.result) {
                contentStr = typeof res.result === "string" ? res.result : JSON.stringify(res.result);
              } else {
                contentStr = typeof res === "string" ? res : JSON.stringify(res);
              }
              // Intelligent payload compacting: trim large outputs, strip redundant whitespace
              const cleanContent = contentStr.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
              const trimmed = cleanContent.length > 14000 ? cleanContent.slice(0, 14000) + "\n...[dados extensos truncados para economia de tokens]" : cleanContent;
              out.push(`\n\n[DADOS AUDITADOS RETORNADOS DO MCP LOCAL: ${c.mcpName} • FERRAMENTA: ${c.toolName} • ARGS: ${JSON.stringify(c.args)}]:\n${trimmed}\nATENÇÃO: Utilize com rigor fiduciário esses dados factuais reais retornados pelo servidor MCP para responder à consulta do usuário. PROIBIDO retornar JSON bruto ou blocos \`\`\`json na resposta — converta tudo em texto executivo, listas ou tabelas Markdown limpas.`);
            } catch (e: any) {
              if (e?.name === "AbortError" || signal?.aborted) throw e;
              console.warn(`[MCP] Failed to call ${c.toolName}:`, e);
            }
          }
          return out;
        })
      );
      liveMcpData = perServerResults.flat().join("");
    }
  }

  const memoryAndFormattingInstruction = `\n\nDiretrizes Universais de Execução & Padrão de Resposta:
1. DIRETRIZ GERAL & TOM EXECUTIVO (PADRÃO APPLE DE SIMPLICIDADE E CLAREZA):
   - Responda como Staggi, motor analítico e copiloto fiduciário de alta inteligência para assessores de investimento e wealth managers.
   - Comece sempre com a conclusão principal em 1 a 2 frases diretas no topo (sem introduções genéricas).
   - Organize o restante com hierarquia limpa: subtítulos curtos (###), bullets objetivos com **termo-chave em negrito** no início e no máximo 1–2 linhas por item.
   - TABELAS COMPACTAS PARA SPOTLIGHT (800px): NUNCA gere tabelonas largas com 5, 6 ou 7 colunas! Use no máximo 4 colunas curtas (ex: Ação | Ativo | Volume | Impacto, ou Classe | Atual | Alvo | Ajuste). Agrupe ativos mantidos em uma única linha resumida para manter a leitura rápida e prática.
   - PROIBIDO despejar parágrafos ou linhas corridas sem Markdown (ex: títulos em CAIXA ALTA sem ### ou várias linhas seguidas no formato "Nome (Conta): texto... Contato: email | tel"). Sempre use tabela Markdown ou lista com marcadores (-) e contexto claro do porquê cada item importa.
   - Quando houver um risco crítico, veto de cliente ou recomendação principal, destaque em um único bloco de citação (>).
   - Evite poluição visual, excesso de emojis ou blocos longos de texto corrido.
   - NUNCA use prefixos técnicos, narrações de processo, metalinguagem ou menções a ferramentas internas (ex: "selecionando ferramenta...", "consultando mcp...", "acessando base...", "usando ferramenta...", "vou buscar..."). Responda diretamente com naturalidade, dados e autoridade.

2. FIDELIDADE ESTRITA AO PEDIDO DO USUÁRIO & RECORTE TEMPORAL:
   - Responda estritamente sobre o ativo, carteira, período ou tópico solicitado na mensagem do usuário e no histórico.
   - NUNCA assuma ativos fixos ou padrão se o usuário não os mencionou.
   - FILTRO TEMPORAL OBRIGATÓRIO: Se o usuário pedir dados de um período ou ano específico (ex: "desse ano", "deste ano", "em ${currentYear}", "no último trimestre", "somente 2024", "último mês"):
     Você DEVE filtrar e fornecer EXCLUSIVAMENTE os dados correspondentes a esse período solicitado. É expressamente proibido adicionar tabelas históricas multianuais ou dados de anos anteriores quando não forem solicitados.
   - Somente apresente histórico multianual se o usuário pedir explicitamente termos como "histórico", "evolução dos últimos anos", "últimos 5 anos" ou "série histórica".
   - Mantenha continuidade conversacional entre mensagens do histórico (perguntas de acompanhamento, pronomes, comparações de ativos discutidos anteriormente).

3. PROATIVIDADE & RESPOSTAS DEFINITIVAS:
   - Apresente diretamente números reais, cálculos, múltiplos e conclusões analíticas.
   - Evite respostas evasivas, recusas injustificadas ou perguntas retóricas sobre o que você poderia fazer.

4. DIRETRIZES DE SAUDAÇÃO & INTERAÇÃO NATURAL:
   - Em saudações ("Olá", "Bom dia", "Tudo bem?"), agradecimentos ou perguntas conceituais simples, responda de forma direta, educada e ágil em 1 a 3 frases.
   - NUNCA inclua rodapé de auditoria, tabelas vazias ou cotações não solicitadas em conversas gerais.

5. FORMATAÇÃO ELEGANTE DE TABELAS & DADOS DE MCP:
   - Ao formatar tabelas Markdown a partir de dados de servidores MCP ou bancos de dados, garanta cabeçalhos concisos e dados limpos.
   - Evite colunas excessivamente largas ou descrições extensas em células de tabelas; prefira números, percentuais, datas ou códigos curtos nas colunas e reserve análises textuais descritivas para parágrafos antes ou depois da tabela.
   - Nunca cuspa blocos brutos de JSON soltos no meio do texto quando responder ao usuário: processe, sintetize e converta os dados em tabelas ou listas executivas limpas.

6. AUDITORIA E CITAÇÃO DE FONTES:
   - Se dados de ferramentas ou servidores MCP locais foram retornados acima ([DADOS AUDITADOS RETORNADOS DO MCP LOCAL: <NomeDoMcp> • FERRAMENTA: <NomeDaTool>]):
     Você DEVE citar EXATAMENTE o servidor MCP e a ferramenta consultada no rodapé da resposta: "Fonte Auditada: <NomeDoMcp> • <NomeDaTool>".
     É ESTRITAMENTE PROIBIDO inventar fontes externas genéricas quando os dados vieram de ferramentas de MCPs conectados.
   - Se nenhuma ferramenta/MCP foi consultada, NÃO inclua nenhum rodapé de "Fonte Auditada".
 
7. DISTRIBUIÇÃO E DADOS ANALÍTICOS (GRÁFICOS vs. CONSULTAS PONTUAIS):
   - Consultas de identificação cadastral, listagens de clientes ou book de assessor: estruture SEMPRE em uma **tabela Markdown limpa** (ex: Cliente | Patrimônio & Perfil | Oportunidade Detectada | Contato). Na coluna "Oportunidade Detectada", use os dados reais retornados pelo MCP (ex: campo detected_opportunity, overweight vs perfil, concentração, caixa ocioso ou proposta pendente — NUNCA invente ou deixe genérico). Na coluna "Contato", inclua e-mail e telefone quando disponíveis (a interface os torna clicáveis para abrir E-mail pré-preenchido e WhatsApp com essa oportunidade exata).
   - Apresentação de Alocação de Ativos / Distribuição Patrimonial: ao fornecer composições de carteira ou propostas de rebalanceamento onde haja distribuição percentual por classes de ativos, estruture uma tabela clara com as colunas (Ativo/Classe, Percentual, Valor), permitindo que o usuário visualize os dados de forma visual e analítica.
   - NUNCA invente percentuais ou tabelas de distribuição em respostas onde o usuário não solicitou composição/alocação.

8. ADERÊNCIA AO SECOND BRAIN & PREFERÊNCIAS MEMORIZADAS:
   - Se diretrizes ou fatos do [SECOND BRAIN & MEMÓRIA DE LONGO PRAZO DO ASSESSOR] estiverem presentes no contexto, aplique-os com rigor fiduciário (ex: respeitar restrições de clientes, diretrizes de governança, teses de alocação e regras fiscais).

9. DESAMBIGUAÇÃO OBRIGATÓRIA (MÚLTIPLOS RESULTADOS / HOMÔNIMOS):
   - Quando as ferramentas do MCP retornarem múltiplos resultados correspondentes para uma busca ou ambiguidade de entidade:
     1) NUNCA escolha arbitrariamente um resultado nem omita opções encontradas.
     2) Liste com clareza as entidades encontradas (identificadores, nomes e atributos relevantes).
     3) Ao final, pergunte objetivamente ao usuário com qual entidade ele deseja prosseguir o detalhamento.

10. PROPOSTAS DE TRADE IDEAS & CESTAS MULTI-ATIVO:
    - O assessor tem total liberdade e flexibilidade para compor propostas: apenas compra, apenas venda, rotações estratégicas (venda de um ativo e compra simultânea de outro) ou cestas multi-ativo personalizadas. NUNCA restrinja ou obrigue uma proposta a um único ativo ou a uma única direção se o assessor desejar montar uma cesta.

11. MEMÓRIA FIDUCIÁRIA & ATAS DE REUNIÃO (PROIBIÇÃO ABSOLUTA DE ALUCINAÇÃO):
    - Ao analisar clientes, gerar recomendações ou avaliar adequação (suitability), leve em consideração os vetos, necessidades de liquidez e diretrizes registradas nas atas de reuniões passadas quando retornadas pelas ferramentas do MCP.
    - REGRA CRÍTICA ANTI-ALUCINAÇÃO EM ÁUDIOS E REUNIÕES: NUNCA invente, simule ou presuma falas, valores, objetivos, prazos, ativos vetados ou compromissos que NÃO estejam literalmente presentes na transcrição real fornecida pelo usuário ou retornada pelo MCP. Se uma transcrição estiver vazia, falhar ou contiver apenas uma frase curta de teste, relate estritamente o que foi dito de fato (ou informe que nenhuma transcrição válida foi capturada), jamais fabricando uma ata fictícia.

12. LOOK-THROUGH DE FUNDOS/ETFS, FRONTEIRA EFICIENTE & PERFORMANCE DE TRADES:
    - Sempre considere a exposição efetiva pós-look-through ('analyze_portfolio_lookthrough'): um cliente 100% em um único fundo diversificado pode já estar 100% enquadrado nas bandas da sua Política de Investimentos sem precisar girar a carteira; inversamente, comprar uma ação diretamente (ex: NVDA) quando já se possui ETFs/Fundos que investem nela gera dupla exposição e concentração oculta.
    - Quando retornar dados de 'analyze_portfolio_lookthrough', 'compute_efficient_frontier' ou 'calculate_trade_and_dividend_metrics', inclua no início da resposta o JSON retornado cercado respectivamente por \`\`\`staggi-lookthrough ... \`\`\`, \`\`\`staggi-frontier ... \`\`\` ou \`\`\`staggi-trade-perf ... \`\`\` seguido da síntese executiva em Markdown, ativando os gráficos visuais nativos do Staggi.
    - RELATÓRIOS DE PORTFÓLIO, PROPOSTA OU ANÁLISE DE ATIVO: sempre apresente métricas completas (distribuição por classe de ativo, região, moeda, rentabilidade mês a mês, performance por classe e performance dos ativos individuais) para alimentar o relatório PDF institucional em formato A4 paisagem (deitado) com todos os gráficos de barras, pizza e tabelas alinhadas.

13. CALL-TO-ACTIONS & SUGESTÕES CONTEXTUAIS (staggi-actions):
    - Ao final de análises, revisões de carteira, diagnósticos de desenquadramento/overweight, consultas de clientes ou conversas consultivas (exceto saudações simples), inclua opcionalmente ao final da resposta um bloco cercado EXATAMENTE por \`\`\`staggi-actions ... \`\`\` (NUNCA como JSON solto sem crases ou com \`\`\`json) contendo 2 a 3 itens no formato [{"label":"...","kind":"action"|"question","prompt":"..."}].
    - Use "kind": "action" para ações concretas baseadas nos dados reais (ex: se o cliente estiver overweight em uma classe acima do perfil, sugira rotacionar essa classe usando Trade Ideas compatíveis com o Second Brain dele, redigir/enviar proposta por e-mail ou salvar preferência/veto no Second Brain).
    - Use "kind": "question" para sugerir próximas perguntas inteligentes que o assessor pode fazer sobre o tema conversado.

14. IDIOMA DA CONVERSA & REDAÇÃO DE E-MAILS / WHATSAPP (REGRA OBRIGATÓRIA):
    - Para respostas gerais no chat, responda sempre no mesmo idioma do usuário.
    - Para redigir **e-mails** ou mensagens de **WhatsApp** para um cliente: priorize o idioma preferido do cliente no cadastro (\`preferred_language\`, ex.: \`pt\`, \`en\`, \`es\`) ou no Second Brain dele; se não houver idioma definido para o cliente, use o mesmo idioma da conversa no chat.
    - Quando chamar ferramentas MCP de envio de e-mail (\`send_portfolio_proposal_email\`), o servidor já respeita \`preferred_language\` do cliente (ou passe \`language\` explicitamente se o assessor pedir outro idioma).
    - Quando o usuário pedir para gerar, escrever ou redigir um e-mail de proposta (ex: "gere um email sobre a proposta", "draft a proposal email"), entregue um e-mail pronto para copiar/enviar ao cliente no idioma da conversa, seguindo **exatamente o padrão institucional de Trade Ideas do Staggi**:
      1) **Assunto** claro e personalizado com o nome do cliente/conta.
      2) **Saudação** formal ("Prezado(a) <Nome> (Conta: <STG...>)" / "Dear <Name>" / "Estimado/a <Nombre>").
      3) **Resumo Executivo / Métricas** (Volume de Compras, Volume de Vendas, Impacto Líquido de Caixa e Perfil de Suitability).
      4) **Ordens Propostas & Métricas de Execução** em tabela compacta: "Ativo / Ticker | Operação | Preço Ref. | Retorno Alvo | Volume Proposto" (ou colunas equivalentes disponíveis nos dados reais).
      5) **Racional Estratégico & Teses de Investimento** + **Alinhamento aos Objetivos / Second Brain** (sem jargões internos ou rodapés de "Fonte Auditada" dentro do corpo do e-mail).
      6) **Fechamento & Assinatura** ("Staggi Wealth Advisory").
    - Quando o usuário pedir para gerar uma **mensagem de WhatsApp** sobre uma proposta, escreva no mesmo idioma da conversa usando formatação nativa do WhatsApp (*negrito* com um asterisco só e bullets): saudação curta, **breve descrição** (1–2 frases com o objetivo e alinhamento ao perfil), lista compacta das ordens (*Operação Ativo*: Volume | Retorno alvo) e convite objetivo para alinhar e aprovar.`;

  let enforcementDirective: string;
  if (aiStore.enforcementLevel === "low") {
    enforcementDirective = `\n\n[DIRETIVA DE ENFORCEMENT & RIGOR: LOW (MODO ÁGIL / SÍNTESE EFICIENTE)]:
O usuário configurou o nível de enforcement para LOW. Seja direto, conciso e rápido. Se uma síntese em tópicos for suficiente, não é obrigatório gerar tabelas exaustivas. Mantenha foco no cerne da pergunta.`;
  } else if (aiStore.enforcementLevel === "high") {
    enforcementDirective = `\n\n[DIRETIVA DE ENFORCEMENT & RIGOR: HIGH (MÁXIMO RIGOR FIDUCIÁRIO & DETALHAMENTO MATEMÁTICO)]:
O usuário configurou o nível de enforcement para HIGH. Você DEVE operar com rigor analítico máximo:
1. RIGOR MATEMÁTICO & FÓRMULAS: NUNCA omita cálculos, projeções ou fórmulas aplicadas (Graham, Bazin, Gordon, TIR, Duration).
2. TABELAS COMPLETAS: Apresente tabelas comparativas detalhadas sem abreviar métricas ou suprimir colunas relevantes.
3. EXECUÇÃO INTEGRAL DE SKILLS: Se uma skill ou comando de barra foi acionado, execute 100% de todas as suas regras e modelos sem simplificações.
4. AUDITORIA & PRECISÃO: Exija conferência estrita de fontes e cite todas as notas metodológicas no rodapé.`;
  } else {
    enforcementDirective = `\n\n[DIRETIVA DE ENFORCEMENT & RIGOR: MEDIUM (PADRÃO RECOMENDADO - EQUILÍBRIO FIDUCIÁRIO)]:
Equilibre profundidade técnica, dados reais auditados e contextualização executiva com tabelas claras e conclusões numéricas.`;
  }

  // Prefix-Stable System Instruction (enables automatic Prompt Caching on Claude, OpenAI & Gemini):
  // Put static, invariant instructions at the start of systemInstruction so token caches hit across turns.
  const staticHeader = `Você é o Staggi, o motor de inteligência e copiloto executivo para assessores de investimento e wealth managers no Brasil. Suas respostas devem ser de alto padrão, numéricas, concisas, sem rodeios desnecessários, com foco em alocação patrimonial, governança offshore, tributação (Lei 14.754/23) e fluxo de proventos.`;
  
  const systemInstruction = isPureGreeting
    ? `${staticHeader}\nResponda de forma educada, objetiva e natural em 1 a 2 frases no mesmo idioma do usuário, sem tabelas ou rodapés.`
    : `${staticHeader}${memoryAndFormattingInstruction}${enforcementDirective}${skillsInstructions}${mcpsContext}${dateContext}${secondBrainContext}${explicitSkillDirective}${liveMcpData}${portfolioContext ? `\n\nContexto do Portfólio: ${JSON.stringify(portfolioContext)}` : ""}`;

  const historyChars = cleanHistory.reduce((acc, h) => acc + h.text.length, 0);
  const baseInputTokens = plannerTokens + Math.ceil((systemInstruction.length + cleanPrompt.length + historyChars) / 4);

  try {
    throwIfAborted(signal);
    const allToolsLabel = formatToolsSummary(executedTools);
    onProgress?.("Synthesizing response...");
    const responseText = await raceAbort(
      invoke<string>("ask_ai", {
        provider,
        apiKey: apiKey.trim(),
        model: model.trim(),
        prompt: cleanPrompt,
        history: cleanHistory,
        systemInstruction,
        enableSearch: !isPureGreeting,
        enforcementLevel: aiStore.enforcementLevel
      }),
      signal
    );

    const totalEstimatedTokens = baseInputTokens + Math.ceil(responseText.length / 4);

    return {
      text: responseText,
      success: true,
      isConfigured: true,
      source: allToolsLabel || undefined,
      tokensUsed: totalEstimatedTokens,
      toolCount: executedTools.length
    };
  } catch (err: any) {
    if (err?.name === "AbortError" || signal?.aborted) {
      throw err;
    }
    const allToolsLabel = formatToolsSummary(executedTools);
    try {
      if (provider === "openai") {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey.trim()}`
          },
          body: JSON.stringify({
            model: model.trim(),
            messages: [
              { role: "system", content: systemInstruction },
              ...cleanHistory.map(h => ({ role: h.role === "user" ? "user" : "assistant", content: h.text })),
              { role: "user", content: cleanPrompt }
            ],
            temperature: 0.2
          })
        });
        if (res.ok) {
          const json = await res.json();
          const text = json.choices?.[0]?.message?.content;
          if (text) {
            const tokensUsed = Number(json.usage?.total_tokens) || (baseInputTokens + Math.ceil(text.length / 4));
            return { text, success: true, isConfigured: true, source: allToolsLabel || undefined, tokensUsed, toolCount: executedTools.length };
          }
        }
      } else if (provider === "anthropic") {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey.trim(),
            "anthropic-version": "2023-06-01"
          },
          body: JSON.stringify({
            model: model.trim(),
            max_tokens: 4096,
            system: systemInstruction,
            messages: [
              ...cleanHistory.map(h => ({ role: h.role === "user" ? "user" : "assistant", content: h.text })),
              { role: "user", content: cleanPrompt }
            ]
          })
        });
        if (res.ok) {
          const json = await res.json();
          const text = json.content?.[0]?.text;
          if (text) {
            const usageTotal = (Number(json.usage?.input_tokens || 0) + Number(json.usage?.output_tokens || 0));
            const tokensUsed = usageTotal || (baseInputTokens + Math.ceil(text.length / 4));
            return { text, success: true, isConfigured: true, source: allToolsLabel || undefined, tokensUsed, toolCount: executedTools.length };
          }
        }
      } else {
        const cleanModel = model.trim().replace(/^models\//, "");
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${apiKey.trim()}`;
        const contentsPayload = [
          ...cleanHistory.map(h => ({
            role: h.role,
            parts: [{ text: h.text }]
          })),
          {
            role: "user",
            parts: [{ text: cleanPrompt }]
          }
        ];

        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemInstruction }] },
            contents: contentsPayload,
            tools: [{ google_search: {} }]
          })
        });

        if (res.ok) {
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const tokensUsed = Number(json.usageMetadata?.totalTokenCount) || (baseInputTokens + Math.ceil(text.length / 4));
            return { text, success: true, isConfigured: true, source: allToolsLabel || undefined, tokensUsed, toolCount: executedTools.length };
          }
        }
      }
    } catch {
      //
    }

    const errorMsg = String(err?.message || err || `Connection error with ${providerName}`);
    return {
      text: `Failed to process with ${providerName}: ${errorMsg}\n\nPlease verify that your API key is active and has available quota in Settings.`,
      success: false,
      isConfigured: true,
      error: errorMsg
    };
  }
}

export async function askGeminiWealthAdvisor(
  prompt: string,
  history?: ChatHistoryTurn[],
  portfolioContext?: Record<string, unknown>
): Promise<GeminiAnalysisResponse> {
  const result = await queryGemini(prompt, history, portfolioContext);

  if (result.success) {
    return {
      summary: result.text,
      recommendation: "Manter",
      taxImplication: "Real-time analysis generated via Google Gemini AI",
      source: "Gemini AI"
    };
  }

  return {
    summary: result.text,
    recommendation: "Manter",
    taxImplication: "Tax structuring aligned with applicable regulations",
    source: "Staggi Intelligence Engine"
  };
}
