<script lang="ts">
  import type {
    AdvisorReviewItem,
    AvailableAction,
    DrawerContext,
    MarketOverviewData,
    StaggiDataMeta,
  } from "$lib/types";
  import { RefreshCw, ChevronRight } from "@lucide/svelte";

  interface Props {
    overview: MarketOverviewData | null;
    meta: StaggiDataMeta | null;
    reviews: AdvisorReviewItem[];
    loading: boolean;
    onRefresh: () => void;
    onOpenDrawer: (ctx: DrawerContext) => void;
    onExecuteAction: (action: AvailableAction, label?: string) => Promise<void> | void;
  }

  let { overview, meta, reviews, loading, onRefresh, onOpenDrawer, onExecuteAction }: Props =
    $props();

  let topReviews = $derived(reviews.filter((r) => r.status !== "completed").slice(0, 3));
  let topDrivers = $derived((overview?.macro_drivers ?? []).slice(0, 5));
  let topStories = $derived((overview?.top_stories ?? []).slice(0, 3));
</script>

<div class="space-y-5 px-1 py-1">
  <!-- Apple Stocks-style Market Strip -->
  <div class="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
    <div class="flex items-center gap-4 overflow-x-auto scrollbar-none">
      {#each (overview?.ticker_strip ?? []).slice(0, 5) as item (item.instrument.symbol)}
        <button
          type="button"
          onclick={() =>
            onOpenDrawer({ kind: "asset", symbol: item.instrument.symbol, quote: item })}
          class="flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          <div class="text-left">
            <div class="text-[11px] font-semibold text-white/90">{item.instrument.symbol}</div>
            <div class="tabular-nums text-[11px] text-white/55">
              {item.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
          </div>
          {#if item.change_percent != null}
            <span
              class="rounded-md px-1.5 py-0.5 tabular-nums text-[10px] font-semibold {item.change_percent >=
              0
                ? 'bg-[#30D158]/15 text-[#30D158]'
                : 'bg-[#FF453A]/15 text-[#FF453A]'}"
            >
              {item.change_percent >= 0 ? "+" : ""}{item.change_percent.toFixed(2)}%
            </span>
          {/if}
        </button>
      {/each}
    </div>

    <button
      type="button"
      onclick={onRefresh}
      disabled={loading}
      title={meta?.is_demo ? "DEMO mode · Refresh" : "Refresh"}
      class="shrink-0 rounded-full p-1.5 text-white/45 hover:bg-white/[0.07] hover:text-white disabled:opacity-40 cursor-pointer"
    >
      <RefreshCw class="h-3.5 w-3.5 {loading ? 'animate-spin' : ''}" />
    </button>
  </div>

  <!-- Calm Two-Column Apple List Layout (no nested boxes) -->
  <div class="grid grid-cols-1 gap-6 md:grid-cols-12">
    <div class="space-y-5 md:col-span-7">
      <!-- Advisor Priorities -->
      <section>
        <h2 class="mb-2 text-[12px] font-semibold text-white/50">Priorities</h2>
        <div class="divide-y divide-white/[0.06]">
          {#each topReviews as rev (rev.review_id)}
            <button
              type="button"
              onclick={() =>
                rev.available_actions[0]
                  ? onExecuteAction(rev.available_actions[0], rev.portfolio_label)
                  : onOpenDrawer({ kind: "review", review: rev })}
              class="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-white/[0.05] active:scale-[0.99] rounded-lg px-2 -mx-2 transition-all duration-150 ease-out cursor-pointer"
            >
              <div class="min-w-0">
                <div class="text-[13px] font-medium text-white/95 truncate">
                  {rev.portfolio_label}
                </div>
                <div class="text-[12px] text-white/50 truncate">{rev.reason}</div>
              </div>
              <ChevronRight class="h-4 w-4 shrink-0 text-white/30" />
            </button>
          {/each}
        </div>
      </section>

      <!-- News -->
      <section>
        <h2 class="mb-2 text-[12px] font-semibold text-white/50">Market News</h2>
        <div class="divide-y divide-white/[0.06]">
          {#each topStories as story (story.story_id)}
            <button
              type="button"
              onclick={() => onOpenDrawer({ kind: "story", story })}
              class="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-white/[0.05] active:scale-[0.99] rounded-lg px-2 -mx-2 transition-all duration-150 ease-out cursor-pointer"
            >
              <div class="min-w-0">
                <div class="text-[13px] font-medium text-white/95 line-clamp-1">
                  {story.headline}
                </div>
                <div class="text-[11px] text-white/45">
                  {story.category} · {story.source_count} sources
                </div>
              </div>
              <ChevronRight class="h-4 w-4 shrink-0 text-white/30" />
            </button>
          {/each}
        </div>
      </section>
    </div>

    <!-- Right Column: Macro Pulse -->
    <div class="md:col-span-5">
      <h2 class="mb-2 text-[12px] font-semibold text-white/50">Macro Drivers</h2>
      <div class="divide-y divide-white/[0.06]">
        {#each topDrivers as drv (drv.driver_id)}
          <button
            type="button"
            onclick={() => onOpenDrawer({ kind: "driver", driver: drv })}
            class="flex w-full items-center justify-between gap-2 py-2.5 text-left hover:bg-white/[0.03] rounded-lg px-2 -mx-2 transition-colors cursor-pointer"
          >
            <span class="text-[13px] text-white/90 truncate">{drv.name}</span>
            <span
              class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize {drv.state ===
              'supportive'
                ? 'bg-[#30D158]/15 text-[#30D158]'
                : drv.state === 'adverse'
                  ? 'bg-[#FF453A]/15 text-[#FF453A]'
                  : 'bg-white/[0.08] text-white/75'}"
            >
              {drv.state}
            </span>
          </button>
        {/each}
      </div>
    </div>
  </div>
</div>
