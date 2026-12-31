<script lang="ts">
  import type {
    AssetDriverSummary,
    AvailableAction,
    DrawerContext,
    EconomicEvent,
    MarketOverviewData,
    MarketStrengthAndCotData,
    NormalizedQuote,
    NormalizedTimeSeries,
    StaggiDataMeta,
  } from "$lib/types";
  import { marketWorkspaceService } from "$lib/services/marketWorkspaceService.svelte";
  import Sparkline from "./Sparkline.svelte";
  import TimeSeriesChart from "./TimeSeriesChart.svelte";
  import CandlestickChart from "./CandlestickChart.svelte";
  import MacroCalendarPanel from "./MacroCalendarPanel.svelte";
  import StrengthAndCotPanel from "./StrengthAndCotPanel.svelte";
  import { Search, Loader2, Zap, Calendar, Flame, Users } from "@lucide/svelte";

  interface Props {
    overview: MarketOverviewData | null;
    meta: StaggiDataMeta | null;
    onOpenDrawer: (ctx: DrawerContext) => void;
    onExecuteAction: (action: AvailableAction, label?: string) => Promise<void> | void;
  }

  let { overview, onOpenDrawer, onExecuteAction }: Props = $props();

  let activeSubTab = $state<"chart" | "calendar" | "strength">("chart");
  let selectedSymbol = $state("");
  let selectedQuote = $state<NormalizedQuote | null>(null);
  let selectedSeries = $state<NormalizedTimeSeries | null>(null);
  let selectedDriver = $state<AssetDriverSummary | null>(null);
  let calendarEvents = $state<EconomicEvent[]>([]);
  let strengthAndCot = $state<MarketStrengthAndCotData | null>(null);
  let loadingMacroTabs = $state(false);
  let rangeKey = $state("3mo");
  let chartMode = $state<"line" | "candles">("line");
  let filterText = $state("");
  let loadingAsset = $state(false);

  let watchlist = $derived(
    overview?.ticker_strip && overview.ticker_strip.length > 0
      ? overview.ticker_strip
      : marketWorkspaceService.watchlist
  );
  let filteredWatchlist = $derived(
    watchlist.filter(
      (q) =>
        !filterText.trim() ||
        q.instrument.symbol.toLowerCase().includes(filterText.toLowerCase()) ||
        q.instrument.name.toLowerCase().includes(filterText.toLowerCase())
    )
  );

  let assetRequestSeq = 0;

  $effect(() => {
    if (!selectedSymbol && watchlist.length > 0) {
      selectedSymbol = watchlist[0].instrument.symbol;
    }
  });

  $effect(() => {
    if (selectedSymbol) {
      loadAsset(selectedSymbol, rangeKey);
    }
  });

  async function loadAsset(symbol: string, range: string) {
    const seq = ++assetRequestSeq;
    loadingAsset = true;
    try {
      const [qRes, sRes, dRes] = await Promise.all([
        marketWorkspaceService.getQuote(symbol),
        marketWorkspaceService.getTimeSeries(symbol, range, "1d"),
        marketWorkspaceService.getAssetDriver(symbol),
      ]);
      if (seq !== assetRequestSeq) return;
      if (qRes.data) selectedQuote = qRes.data;
      if (sRes.data) selectedSeries = sRes.data;
      selectedDriver = dRes.data ?? null;
    } finally {
      if (seq === assetRequestSeq) {
        loadingAsset = false;
      }
    }
  }

  async function loadMacroPanels() {
    if (calendarEvents.length > 0 && strengthAndCot) return;
    loadingMacroTabs = true;
    try {
      const [calRes, scRes] = await Promise.all([
        marketWorkspaceService.getEconomicCalendar(),
        marketWorkspaceService.getStrengthAndCot(),
      ]);
      calendarEvents = calRes.data ?? [];
      strengthAndCot = scRes.data ?? null;
    } finally {
      loadingMacroTabs = false;
    }
  }
</script>

<!-- Top Sub-Navigation (MRKT Intelligence Tabs) -->
<div
  class="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5"
>
  <div class="inline-flex rounded-lg bg-white/[0.05] p-0.5">
    <button
      type="button"
      onclick={() => (activeSubTab = "chart")}
      class="rounded-md px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer {activeSubTab ===
      'chart'
        ? 'bg-white/[0.14] text-white'
        : 'text-white/55 hover:text-white'}"
    >
      Chart & Driver
    </button>
    <button
      type="button"
      onclick={() => {
        activeSubTab = "calendar";
        loadMacroPanels();
      }}
      class="inline-flex items-center gap-1 rounded-md px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer {activeSubTab ===
      'calendar'
        ? 'bg-white/[0.14] text-white'
        : 'text-white/55 hover:text-white'}"
    >
      <Calendar class="h-3 w-3" />
      <span>Macro Calendar</span>
    </button>
    <button
      type="button"
      onclick={() => {
        activeSubTab = "strength";
        loadMacroPanels();
      }}
      class="inline-flex items-center gap-1 rounded-md px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer {activeSubTab ===
      'strength'
        ? 'bg-white/[0.14] text-white'
        : 'text-white/55 hover:text-white'}"
    >
      <Flame class="h-3 w-3" />
      <span>Strength & COT</span>
    </button>
  </div>

  {#if overview?.regime}
    <div class="flex items-center gap-2 text-[11px]">
      <span
        class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase {overview.regime
          .regime === 'risk_on'
          ? 'bg-[#30D158]/15 text-[#30D158]'
          : overview.regime.regime === 'risk_off'
            ? 'bg-[#FF453A]/15 text-[#FF453A]'
            : 'bg-[#FF9F0A]/15 text-[#FF9F0A]'}"
      >
        {overview.regime.regime.replace("_", "-")}
      </span>
      <span class="hidden text-white/50 sm:inline">{overview.regime.rationale}</span>
    </div>
  {/if}
</div>

{#if activeSubTab === "chart"}
  <div class="grid grid-cols-1 gap-6 px-1 py-1 md:grid-cols-12">
    <!-- Left: Watchlist (Apple Stocks style) -->
    <div class="space-y-3 md:col-span-5">
      <div class="relative">
        <Search
          class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40"
        />
        <input
          type="text"
          bind:value={filterText}
          placeholder="Search watchlist..."
          class="w-full rounded-lg bg-white/[0.06] py-1.5 pl-8 pr-3 text-xs text-white placeholder-white/40 focus:bg-white/[0.09] focus:outline-none"
        />
      </div>

      <div class="divide-y divide-white/[0.06]">
        {#each filteredWatchlist as item (item.instrument.instrument_id)}
          <button
            type="button"
            onclick={() => (selectedSymbol = item.instrument.symbol)}
            class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-left transition-colors cursor-pointer {selectedSymbol ===
            item.instrument.symbol
              ? 'bg-white/[0.09]'
              : 'hover:bg-white/[0.04]'}"
          >
            <div class="min-w-0">
              <div class="text-[13px] font-semibold text-white/95">{item.instrument.symbol}</div>
              <div class="truncate text-[11px] text-white/45">{item.instrument.name}</div>
            </div>
            <Sparkline
              values={item.sparkline ?? []}
              positive={(item.change_percent ?? 0) >= 0}
              width={56}
              height={20}
            />
            <div class="text-right tabular-nums shrink-0">
              <div class="text-[12px] font-medium text-white/90">{item.price.toFixed(2)}</div>
              <span
                class="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold {(item.change_percent ??
                  0) >= 0
                  ? 'bg-[#30D158]/15 text-[#30D158]'
                  : 'bg-[#FF453A]/15 text-[#FF453A]'}"
              >
                {(item.change_percent ?? 0) >= 0 ? "+" : ""}{(item.change_percent ?? 0).toFixed(2)}%
              </span>
            </div>
          </button>
        {/each}
      </div>

      {#if overview?.movers?.length}
        <div class="pt-2">
          <div class="mb-1.5 text-[11px] font-semibold text-white/45">Top Movers</div>
          <div class="divide-y divide-white/[0.06]">
            {#each overview.movers.slice(0, 3) as mover (mover.instrument.symbol)}
              <button
                type="button"
                onclick={() => (selectedSymbol = mover.instrument.symbol)}
                class="flex w-full items-center justify-between py-2 text-left hover:bg-white/[0.03] rounded-md px-1 -mx-1 cursor-pointer"
              >
                <span class="text-xs font-medium text-white/90">{mover.instrument.symbol}</span>
                <span
                  class="tabular-nums text-xs font-semibold {mover.change_percent >= 0
                    ? 'text-[#30D158]'
                    : 'text-[#FF453A]'}"
                >
                  {mover.change_percent >= 0 ? "+" : ""}{mover.change_percent.toFixed(2)}%
                </span>
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>

    <!-- Right: Selected Asset Detail & Chart -->
    <div class="space-y-4 md:col-span-7">
      {#if selectedQuote}
        <div class="flex items-baseline justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div>
            <div class="text-base font-semibold text-white">{selectedQuote.instrument.symbol}</div>
            <div class="text-xs text-white/50">{selectedQuote.instrument.name}</div>
          </div>
          <div class="text-right tabular-nums">
            <div class="text-lg font-semibold text-white">
              {selectedQuote.currency}
              {selectedQuote.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
            <div
              class="text-xs font-medium {(selectedQuote.change_percent ?? 0) >= 0
                ? 'text-[#30D158]'
                : 'text-[#FF453A]'}"
            >
              {(selectedQuote.change_percent ?? 0) >= 0 ? "+" : ""}{(
                selectedQuote.change_percent ?? 0
              ).toFixed(2)}%
            </div>
          </div>
        </div>
      {/if}

      <div class="flex items-center justify-between gap-2">
        <div class="inline-flex rounded-lg bg-white/[0.05] p-0.5">
          {#each ["1mo", "3mo", "6mo", "1y"] as r (r)}
            <button
              type="button"
              onclick={() => (rangeKey = r)}
              class="rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer {rangeKey ===
              r
                ? 'bg-white/[0.14] text-white'
                : 'text-white/50 hover:text-white'}"
            >
              {r.toUpperCase()}
            </button>
          {/each}
        </div>

        <div class="inline-flex rounded-lg bg-white/[0.05] p-0.5">
          <button
            type="button"
            onclick={() => (chartMode = "line")}
            class="rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer {chartMode ===
            'line'
              ? 'bg-white/[0.14] text-white'
              : 'text-white/50'}"
          >
            Line
          </button>
          <button
            type="button"
            onclick={() => (chartMode = "candles")}
            class="rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer {chartMode ===
            'candles'
              ? 'bg-white/[0.14] text-white'
              : 'text-white/50'}"
          >
            Candles
          </button>
        </div>
      </div>

      <div class="relative">
        {#if loadingAsset}
          <div
            class="pointer-events-none absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-md bg-black/70 px-2 py-1 text-[10px] text-white/70"
          >
            <Loader2 class="h-3 w-3 animate-spin" />
            <span>Updating</span>
          </div>
        {/if}
        {#key `${selectedSymbol}:${rangeKey}:${chartMode}`}
          {#if chartMode === "candles"}
            <CandlestickChart series={selectedSeries} height={220} />
          {:else}
            <TimeSeriesChart series={selectedSeries} height={220} />
          {/if}
        {/key}
      </div>

      {#if selectedDriver}
        <div class="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 text-[11px] font-semibold text-white/85">
              <Zap class="h-3.5 w-3.5 text-amber-400" />
              <span>Why It Moved · {selectedDriver.driver_category}</span>
            </div>
            {#if selectedDriver.affected_clients_count > 0}
              <span
                class="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300"
              >
                <Users class="h-2.5 w-2.5" />
                {selectedDriver.affected_clients_count} clients (${selectedDriver.total_client_exposure.toLocaleString(
                  undefined,
                  { maximumFractionDigits: 0 }
                )})
              </span>
            {/if}
          </div>
          <div class="text-xs font-medium text-white/95">{selectedDriver.driver_headline}</div>
          <p class="text-[11px] leading-relaxed text-white/60">{selectedDriver.rationale}</p>
        </div>
      {/if}

      {#if selectedQuote}
        <div class="flex items-center justify-between pt-1">
          <button
            type="button"
            onclick={() =>
              onOpenDrawer({
                kind: "asset",
                symbol: selectedSymbol,
                quote: selectedQuote ?? undefined,
              })}
            class="text-xs text-white/60 hover:text-white cursor-pointer"
          >
            Full detail →
          </button>
          <button
            type="button"
            onclick={() =>
              onExecuteAction(
                {
                  action_key: "asset.analyze",
                  target_ref: { entity_type: "instrument", entity_id: selectedSymbol },
                  reason_code: "ANALYZE",
                  availability: "available",
                  confirmation_level: "none",
                },
                selectedSymbol
              )}
            class="rounded-lg bg-white/[0.1] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.16] transition-colors cursor-pointer"
          >
            Ask Staggi
          </button>
        </div>
      {/if}
    </div>
  </div>
{:else if activeSubTab === "calendar"}
  <MacroCalendarPanel events={calendarEvents} loading={loadingMacroTabs} {onExecuteAction} />
{:else}
  <StrengthAndCotPanel data={strengthAndCot} loading={loadingMacroTabs} />
{/if}
