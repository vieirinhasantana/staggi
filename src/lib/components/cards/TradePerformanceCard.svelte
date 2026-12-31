<script lang="ts">
  import type { ParsedTradePerformance } from "$lib/types";
  import { TrendingUp, Coins, ShieldCheck } from "@lucide/svelte";

  interface Props {
    data: ParsedTradePerformance;
    source?: string;
  }

  let { data, source }: Props = $props();
</script>

<div
  class="w-full rounded-2xl border border-white/[0.1] bg-[#1d1d1d]/95 p-4 space-y-4 shadow-lg select-text"
>
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
    <div class="flex items-center gap-2 text-sm font-bold text-zinc-100">
      <TrendingUp class="w-4 h-4 text-emerald-400 shrink-0" />
      <span>{data.title}</span>
    </div>
    <div
      class="px-2.5 py-1 rounded-lg border font-mono text-xs font-bold {data.isPositive
        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
        : 'bg-rose-500/15 border-rose-500/30 text-rose-300'}"
    >
      Total Return: {data.netTotalGain} ({data.netTotalReturnPct})
    </div>
  </div>

  <!-- KPI Strip -->
  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
    <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] p-2.5">
      <div class="text-[10px] text-zinc-400 uppercase">Realized + Unrealized P&L</div>
      <div class="text-xs font-mono font-bold text-zinc-100 mt-0.5">{data.realizedPnl}</div>
      <div class="text-[10px] font-mono text-zinc-400">Unrealized: {data.unrealizedPnl}</div>
    </div>

    <div class="rounded-xl bg-emerald-500/[0.08] border border-emerald-500/20 p-2.5">
      <div class="flex items-center gap-1 text-[10px] text-emerald-300 uppercase">
        <Coins class="w-3 h-3" /> Dividends / Payouts
      </div>
      <div class="text-xs font-mono font-bold text-emerald-300 mt-0.5">{data.dividendsTotal}</div>
      <div class="text-[10px] font-mono text-emerald-400/80">YoC: {data.yocPct}</div>
    </div>

    <div class="rounded-xl bg-sky-500/[0.08] border border-sky-500/20 p-2.5">
      <div class="text-[10px] text-sky-300 uppercase">Annualized IRR (XIRR)</div>
      <div class="text-sm font-mono font-bold text-sky-300 mt-0.5">{data.xirrPct}</div>
      <div class="text-[10px] text-zinc-400">Time-weighted</div>
    </div>

    <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] p-2.5">
      <div class="text-[10px] text-zinc-400 uppercase">Allocated Capital</div>
      <div class="text-xs font-mono font-bold text-zinc-100 mt-0.5">{data.investedTotal}</div>
      {#if data.feeDrag}
        <div class="text-[10px] font-mono text-amber-300/90">Est. Fee Drag: {data.feeDrag}</div>
      {/if}
    </div>
  </div>

  {#if data.rows.length > 0}
    <div class="overflow-x-auto rounded-xl border border-white/[0.07]">
      <table class="w-full text-xs border-collapse">
        <thead>
          <tr class="bg-white/[0.05] text-zinc-300">
            <th class="p-2 text-left font-semibold">Asset</th>
            <th class="p-2 text-right font-semibold">Invested</th>
            <th class="p-2 text-right font-semibold">Realized</th>
            <th class="p-2 text-right font-semibold">Unrealized</th>
            <th class="p-2 text-right font-semibold text-emerald-300">Dividends</th>
            <th class="p-2 text-right font-semibold">YoC</th>
            <th class="p-2 text-right font-semibold text-sky-300">XIRR (p.a.)</th>
          </tr>
        </thead>
        <tbody>
          {#each data.rows as row (row.ticker)}
            <tr class="border-t border-white/[0.05] hover:bg-white/[0.03]">
              <td class="p-2 font-mono font-bold text-zinc-100">{row.ticker}</td>
              <td class="p-2 text-right font-mono text-zinc-300">{row.invested}</td>
              <td class="p-2 text-right font-mono text-zinc-300">{row.realizedGain}</td>
              <td class="p-2 text-right font-mono text-zinc-300">{row.unrealizedGain}</td>
              <td class="p-2 text-right font-mono font-semibold text-emerald-300">
                {row.dividends}
              </td>
              <td class="p-2 text-right font-mono text-amber-300">{row.yocPct}</td>
              <td class="p-2 text-right font-mono font-bold text-sky-300">{row.xirrPct}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  {#if data.summary}
    <p class="text-xs text-zinc-300 leading-relaxed">{data.summary}</p>
  {/if}

  {#if source}
    <div
      class="flex items-center gap-1.5 pt-2 border-t border-white/[0.05] text-[10px] text-zinc-400"
    >
      <ShieldCheck class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      <span>Fonte Auditada: <strong class="text-zinc-200">{source}</strong></span>
    </div>
  {/if}
</div>
