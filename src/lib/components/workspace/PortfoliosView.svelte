<script lang="ts">
  import type {
    AdvisorReviewItem,
    AvailableAction,
    DrawerContext,
    PortfolioSummary,
  } from "$lib/types";
  import { marketWorkspaceService } from "$lib/services/marketWorkspaceService.svelte";
  import { workflowService } from "$lib/services/workflowService.svelte";
  import AnalysisProgressChecklist from "./AnalysisProgressChecklist.svelte";
  import { ChevronRight, Play } from "@lucide/svelte";

  interface Props {
    reviews: AdvisorReviewItem[];
    onOpenDrawer: (ctx: DrawerContext) => void;
    onExecuteAction: (action: AvailableAction, label?: string) => Promise<void> | void;
  }

  let { reviews, onOpenDrawer, onExecuteAction }: Props = $props();

  let portfolios = $state<PortfolioSummary[]>([]);
  let selectedId = $state<string>("");
  let activeRunId = $state<string | null>(null);

  let selectedPortfolio = $derived(
    portfolios.find((p) => p.portfolio_id === selectedId) ?? portfolios[0] ?? null
  );
  let activeRun = $derived(activeRunId ? (workflowService.activeRuns[activeRunId] ?? null) : null);

  $effect(() => {
    marketWorkspaceService.getPortfolios().then((res) => {
      portfolios = res.data;
      if (res.data.length > 0 && !res.data.some((p) => p.portfolio_id === selectedId)) {
        selectedId = res.data[0].portfolio_id;
      }
    });
  });

  async function runAnalysis(portfolioId: string) {
    const run = await workflowService.startPortfolioAnalysis(portfolioId, "portfolio_review");
    activeRunId = run.run_id;
  }
</script>

<div class="grid grid-cols-1 gap-6 px-1 py-1 md:grid-cols-12">
  <!-- Left: Portfolio Directory -->
  <div class="space-y-4 md:col-span-5">
    <div>
      <h2 class="mb-2 text-[12px] font-semibold text-white/50">Portfolios</h2>
      <div class="divide-y divide-white/[0.06]">
        {#each portfolios as p (p.portfolio_id)}
          <button
            type="button"
            onclick={() => (selectedId = p.portfolio_id)}
            class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-left transition-colors cursor-pointer {selectedId ===
            p.portfolio_id
              ? 'bg-white/[0.09]'
              : 'hover:bg-white/[0.04]'}"
          >
            <div class="min-w-0">
              <div class="truncate text-[13px] font-medium text-white/95">{p.portfolio_label}</div>
              <div class="truncate text-[11px] text-white/45">{p.client_label} · {p.mandate}</div>
            </div>
            {#if p.open_reviews > 0}
              <span
                class="h-2 w-2 shrink-0 rounded-full bg-[#FF453A]"
                title="{p.open_reviews} open review"
              ></span>
            {/if}
          </button>
        {/each}
      </div>
    </div>

    {#if reviews.length > 0}
      <div>
        <h2 class="mb-2 text-[12px] font-semibold text-white/50">Open Reviews</h2>
        <div class="divide-y divide-white/[0.06]">
          {#each reviews.slice(0, 3) as rev (rev.review_id)}
            <button
              type="button"
              onclick={() =>
                rev.available_actions[0]
                  ? onExecuteAction(rev.available_actions[0], rev.portfolio_label)
                  : onOpenDrawer({ kind: "review", review: rev })}
              class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left hover:bg-white/[0.04] cursor-pointer"
            >
              <div class="min-w-0">
                <div class="truncate text-xs font-medium text-white/90">{rev.portfolio_label}</div>
                <div class="truncate text-[11px] text-white/45">{rev.suggested_next_step}</div>
              </div>
              <ChevronRight class="h-3.5 w-3.5 shrink-0 text-white/30" />
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </div>

  <!-- Right: Selected Portfolio Detail -->
  <div class="space-y-4 md:col-span-7">
    {#if selectedPortfolio}
      <div class="flex items-start justify-between gap-3 border-b border-white/[0.06] pb-3">
        <div class="min-w-0">
          <h2 class="truncate text-base font-semibold text-white">
            {selectedPortfolio.portfolio_label}
          </h2>
          <p class="truncate text-xs text-white/50">
            {selectedPortfolio.client_label} · {selectedPortfolio.mandate}
          </p>
        </div>
        <button
          type="button"
          onclick={() => runAnalysis(selectedPortfolio.portfolio_id)}
          class="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.1] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.16] transition-colors cursor-pointer"
        >
          <Play class="h-3 w-3" />
          <span>Analyze</span>
        </button>
      </div>

      {#if activeRun}
        <AnalysisProgressChecklist
          run={activeRun}
          onCancel={(id) => workflowService.cancelRun(id)}
          onRetry={(id) => workflowService.retryRunStep(id)}
          onOpenResult={() => onOpenDrawer({ kind: "portfolio", portfolio: selectedPortfolio })}
        />
      {/if}

      {#if selectedPortfolio.allocations.length > 0}
        <div class="space-y-2">
          <div class="text-[12px] font-semibold text-white/50">Allocation</div>
          {#each selectedPortfolio.allocations as alloc (alloc.label)}
            <div class="space-y-1">
              <div class="flex justify-between text-xs">
                <span class="text-white/85">{alloc.label}</span>
                <span class="tabular-nums text-white/55">{alloc.weight_pct.toFixed(1)}%</span>
              </div>
              <div class="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  class="h-full rounded-full bg-white/80 transition-[width] duration-500 ease-out"
                  style="width: {Math.min(100, alloc.weight_pct)}%"
                ></div>
              </div>
            </div>
          {/each}
        </div>
      {/if}

      {#if selectedPortfolio.holdings.length > 0}
        <div>
          <div class="mb-2 text-[12px] font-semibold text-white/50">Top Positions</div>
          <div class="divide-y divide-white/[0.06]">
            {#each selectedPortfolio.holdings as h (h.symbol)}
              <div class="flex items-center justify-between py-2 text-xs">
                <div>
                  <div class="font-medium text-white/95">{h.symbol}</div>
                  <div class="text-[11px] text-white/45">{h.name}</div>
                </div>
                <div class="text-right tabular-nums">
                  <div class="font-medium text-white/90">{h.weight_pct.toFixed(1)}%</div>
                  <div class="text-[11px] text-white/45">{h.currency} {h.price.toFixed(2)}</div>
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    {/if}
  </div>
</div>
