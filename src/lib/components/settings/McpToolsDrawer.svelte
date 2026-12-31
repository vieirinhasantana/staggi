<script lang="ts">
  import { Wrench, Play } from "@lucide/svelte";
  import { pluginsStore } from "$lib/services/pluginsState.svelte";
  import { toastStore } from "$lib/services/toastService.svelte";
  import type { McpServerItem } from "$lib/types";

  interface Props {
    mcp: McpServerItem;
  }

  let { mcp }: Props = $props();

  let executingToolName = $state<string | null>(null);
  let toolExecutionResult = $state<{
    toolName: string;
    resultText: string;
  } | null>(null);

  const TEST_TOOL_ARGS: Record<string, Record<string, unknown>> = {
    send_automation_report_email: {
      automation_name: "Automation Diagnostic Test",
      summary: "Scan executed via connection test in the settings panel.",
      details: "Routine executed successfully. Operational parameters and templates validated.",
      recipient_email: "advisory@staggi.com.br",
      status: "SUCCESS",
    },
    send_portfolio_proposal_email: {
      client_id: "STG-10001-4",
      tickers: ["PETR4", "VALE3"],
    },
    propose_trade_ideas_basket_to_client: {
      client_id: "STG-10001-4",
      trades: [
        { ticker: "PETR4", action: "BUY" },
        { ticker: "VALE3", action: "SELL" },
      ],
    },
    start_live_meeting_capture: {
      client_id: "STG-10001-4",
      meeting_title: "Semi-Annual Alignment Meeting",
      mode: "HYBRID",
    },
    search_client_meeting_memory: {
      client_id: "STG-10001-4",
      query: "liquidity and investment restrictions",
    },
    list_client_meeting_history: { client_id: "STG-10001-4" },
    analyze_portfolio_lookthrough: { client_id: "STG00000001" },
    get_fund_etf_lookthrough: { ticker: "BLK-GLB-ALLOC" },
    get_asset_quant_metrics: { ticker: "NVDA", period: "1y" },
    compute_efficient_frontier: {
      tickers: ["VOO", "QQQ", "TLT", "GLD"],
      use_lookthrough: true,
    },
    calculate_trade_and_dividend_metrics: {
      ticker: "QQQ",
      buy_date: "2025-06-01",
      quantity: 50,
    },
  };

  async function handleExecuteTool(mcpId: string, toolName: string) {
    executingToolName = toolName;
    toolExecutionResult = null;
    try {
      const args: Record<string, unknown> =
        TEST_TOOL_ARGS[toolName] ??
        (toolName === "get_stock_quote" ||
        toolName.includes("quote") ||
        toolName.includes("price")
          ? { symbol: "PETR4.SA" }
          : {});

      const res = await pluginsStore.callTool(mcpId, toolName, args);
      const raw = res?.result?.content || res?.result || res;
      const text = typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
      toolExecutionResult = { toolName, resultText: text };
      toastStore.success("Tool Executed", `${toolName} responded successfully.`);
    } catch (e: unknown) {
      toastStore.error("Execution Error", String(e || "Failed to execute tool"));
    } finally {
      executingToolName = null;
    }
  }
</script>

{#if mcp.tools && mcp.tools.length > 0}
  <div
    class="mt-2 p-3 rounded-xl bg-[#262626]/95 border border-purple-500/35 space-y-2 animate-fade-in text-xs"
  >
    <div class="flex items-center justify-between pb-1.5 border-b border-white/[0.08]">
      <span class="font-semibold text-purple-300 flex items-center gap-1.5">
        <Wrench class="w-3.5 h-3.5 text-purple-400" />
        Available Tools ({mcp.tools.length})
      </span>
      <span class="text-[10px] text-zinc-400 font-sans">MCP Protocol Active</span>
    </div>
    <div class="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
      {#each mcp.tools as tool (tool.name)}
        <div class="p-2.5 rounded-lg bg-[#1e1e1e] border border-white/[0.06] space-y-1">
          <div class="flex items-center justify-between">
            <span class="font-bold text-emerald-400">{tool.name}</span>
            <button
              type="button"
              onclick={() => handleExecuteTool(mcp.id, tool.name)}
              disabled={executingToolName === tool.name}
              class="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[10px] cursor-pointer transition-colors disabled:opacity-40"
            >
              <Play
                class="w-2.5 h-2.5 {executingToolName === tool.name ? 'animate-spin' : ''}"
              />
              <span>{executingToolName === tool.name ? "Running..." : "Test"}</span>
            </button>
          </div>
          {#if tool.description}
            <p class="text-[11px] text-zinc-300 font-sans whitespace-pre-line leading-relaxed">
              {tool.description}
            </p>
          {/if}
          {#if toolExecutionResult && toolExecutionResult.toolName === tool.name}
            <div
              class="mt-2 p-2.5 rounded bg-black/50 border border-emerald-500/40 text-[10px] text-zinc-200 space-y-1 animate-fade-in"
            >
              <div
                class="flex items-center justify-between text-emerald-300 font-semibold border-b border-white/[0.08] pb-1"
              >
                <span>Result ({tool.name}):</span>
                <button
                  type="button"
                  onclick={() => (toolExecutionResult = null)}
                  class="text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <pre
                class="max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed text-zinc-300 custom-scrollbar"
              >{toolExecutionResult.resultText}</pre>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  </div>
{/if}
