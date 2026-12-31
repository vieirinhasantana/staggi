<script lang="ts">
  import type { MarketStrengthAndCotData } from "$lib/types";
  import { Loader2 } from "@lucide/svelte";

  interface Props {
    data: MarketStrengthAndCotData | null;
    loading?: boolean;
  }

  let { data, loading = false }: Props = $props();

  function heatCellClass(val: number): string {
    if (val >= 2.0) return "bg-emerald-500/25 text-emerald-300";
    if (val > 0.2) return "bg-emerald-500/12 text-emerald-300/90";
    if (val <= -2.0) return "bg-rose-500/25 text-rose-300";
    if (val < -0.2) return "bg-rose-500/12 text-rose-300/90";
    return "bg-white/[0.04] text-white/65";
  }
</script>

<div class="space-y-5 px-1 py-1">
  {#if loading && !data}
    <div class="flex items-center gap-2 py-6 text-xs text-white/60">
      <Loader2 class="h-3.5 w-3.5 animate-spin" />
      <span>Computing Relative Strength Heatmap & CFTC COT positioning...</span>
    </div>
  {:else if data}
    <!-- Relative Strength Heatmap -->
    <div>
      <div class="mb-2 flex items-center justify-between">
        <div class="text-[11px] font-semibold uppercase tracking-wider text-white/55">
          Relative Strength Heatmap
        </div>
        <div class="text-[10px] text-white/40">Composite score (1D · 1W · 1M)</div>
      </div>
      <div class="overflow-x-auto rounded-xl border border-white/[0.07]">
        <table class="w-full text-left text-xs">
          <thead class="bg-white/[0.03] text-[10px] uppercase text-white/45">
            <tr>
              <th class="px-3 py-2">Asset / Sector</th>
              <th class="px-2 py-2">Group</th>
              <th class="px-2 py-2 text-right">1D</th>
              <th class="px-2 py-2 text-right">1W</th>
              <th class="px-2 py-2 text-right">1M</th>
              <th class="px-3 py-2 text-right">Score</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/[0.05] tabular-nums">
            {#each data.strength_items as item (item.symbol)}
              <tr class="hover:bg-white/[0.03]">
                <td class="px-3 py-2 font-medium text-white/90">{item.label}</td>
                <td class="px-2 py-2 text-[10px] uppercase text-white/45">{item.group}</td>
                <td class="px-2 py-2 text-right">
                  <span
                    class="inline-block rounded px-1.5 py-0.5 text-[11px] font-medium {heatCellClass(
                      item.change_1d_pct
                    )}"
                  >
                    {item.change_1d_pct >= 0 ? "+" : ""}{item.change_1d_pct.toFixed(2)}%
                  </span>
                </td>
                <td class="px-2 py-2 text-right">
                  <span
                    class="inline-block rounded px-1.5 py-0.5 text-[11px] font-medium {heatCellClass(
                      item.change_1w_pct
                    )}"
                  >
                    {item.change_1w_pct >= 0 ? "+" : ""}{item.change_1w_pct.toFixed(2)}%
                  </span>
                </td>
                <td class="px-2 py-2 text-right">
                  <span
                    class="inline-block rounded px-1.5 py-0.5 text-[11px] font-medium {heatCellClass(
                      item.change_1m_pct
                    )}"
                  >
                    {item.change_1m_pct >= 0 ? "+" : ""}{item.change_1m_pct.toFixed(2)}%
                  </span>
                </td>
                <td
                  class="px-3 py-2 text-right font-semibold {item.strength_score >= 0
                    ? 'text-[#30D158]'
                    : 'text-[#FF453A]'}"
                >
                  {item.strength_score >= 0 ? "+" : ""}{item.strength_score.toFixed(2)}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>

    <!-- CFTC COT Institutional Positioning -->
    <div>
      <div class="mb-2 flex items-center justify-between">
        <div class="text-[11px] font-semibold uppercase tracking-wider text-white/55">
          CFTC COT Institutional Positioning
        </div>
        <div class="text-[10px] text-white/40">Non-Commercial (Managed Money) Net Contracts</div>
      </div>
      <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {#each data.cot_items as cot (cot.symbol)}
          <div class="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <div>
                <div class="text-xs font-semibold text-white/95">{cot.contract}</div>
                <div class="text-[10px] text-white/45">{cot.asset_class} · {cot.report_date}</div>
              </div>
              <span
                class="rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase {cot.crowding_signal ===
                'crowded_long'
                  ? 'bg-amber-500/15 text-amber-300'
                  : cot.crowding_signal === 'crowded_short'
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'bg-white/[0.06] text-white/60'}"
              >
                {cot.crowding_signal.replace("_", " ")}
              </span>
            </div>
            <div class="flex items-center justify-between text-[11px] tabular-nums">
              <span class="text-white/75">
                Net: <strong
                  class={cot.non_commercial_net >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}
                >
                  {cot.non_commercial_net.toLocaleString()}
                </strong>
              </span>
              <span class="text-white/55">
                % OI: {cot.net_pct_oi >= 0 ? "+" : ""}{cot.net_pct_oi.toFixed(1)}%
              </span>
              <span class="text-white/55">
                WoW: {cot.weekly_change_net >= 0 ? "+" : ""}{cot.weekly_change_net.toLocaleString()}
              </span>
            </div>
            <p class="text-[10.5px] text-white/55">{cot.rationale}</p>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
