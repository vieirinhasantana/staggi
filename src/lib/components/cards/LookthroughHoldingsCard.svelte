<script lang="ts">
  import type { ParsedLookthroughExposure } from "$lib/types";
  import { ShieldCheck, AlertTriangle, Layers } from "@lucide/svelte";

  interface Props {
    data: ParsedLookthroughExposure;
    source?: string;
  }

  let { data, source }: Props = $props();

  let maxIssuerPct = $derived(Math.max(15, ...data.issuers.map((i) => i.effectivePct || 0)));
</script>

<div
  class="w-full rounded-2xl border border-white/[0.1] bg-[#1d1d1d]/95 p-4 space-y-4 shadow-lg select-text"
>
  <!-- Header & Mandate Compliance Badge -->
  <div class="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.08] pb-3">
    <div class="space-y-0.5">
      <div class="flex items-center gap-2 text-sm font-bold text-zinc-100">
        <Layers class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{data.title}</span>
      </div>
      {#if data.clientName}
        <p class="text-xs text-zinc-400">
          Titular: <span class="text-zinc-200 font-medium">{data.clientName}</span>
          {#if data.riskProfile}
            • Perfil: <span class="text-zinc-200 font-medium">{data.riskProfile}</span>
          {/if}
          {#if data.weightedExpenseBps !== undefined}
            • Taxa Ponderada: <span class="text-amber-300 font-mono">
              {data.weightedExpenseBps.toFixed(0)} bps
            </span>
          {/if}
        </p>
      {/if}
    </div>

    <div
      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold {data.isCompliant
        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
        : 'bg-amber-500/15 border-amber-500/30 text-amber-300'}"
    >
      {#if data.isCompliant}
        <ShieldCheck class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      {:else}
        <AlertTriangle class="w-3.5 h-3.5 text-amber-400 shrink-0" />
      {/if}
      <span>{data.mandateStatusLabel}</span>
    </div>
  </div>

  <!-- Executive Verdict -->
  <p
    class="text-xs text-zinc-300 leading-relaxed bg-white/[0.03] border border-white/[0.06] rounded-xl p-3"
  >
    {data.verdict}
  </p>

  <!-- Apparent Custody vs Effective Look-Through Allocation -->
  {#if data.classes.length > 0}
    <div class="space-y-2">
      <div class="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
        Apparent Allocation (Custody) vs. Effective Allocation (Look-Through)
      </div>
      <div class="overflow-x-auto rounded-xl border border-white/[0.07]">
        <table class="w-full text-xs border-collapse">
          <thead>
            <tr class="bg-white/[0.05] text-zinc-300">
              <th class="p-2 text-left font-semibold">Asset Class</th>
              <th class="p-2 text-right font-semibold">Apparent Custody</th>
              <th class="p-2 text-right font-semibold text-emerald-300">
                Effective (Look-Through)
              </th>
              {#if data.classes.some((c) => c.targetPct !== undefined)}
                <th class="p-2 text-right font-semibold">Policy Target</th>
              {/if}
              <th class="p-2 text-center font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {#each data.classes as row (row.assetClass)}
              <tr class="border-t border-white/[0.05] hover:bg-white/[0.03]">
                <td class="p-2 font-medium text-zinc-100">{row.assetClass}</td>
                <td class="p-2 text-right font-mono text-zinc-400">{row.surfacePct.toFixed(1)}%</td>
                <td class="p-2 text-right font-mono font-bold text-emerald-300">
                  {row.effectivePct.toFixed(1)}%
                </td>
                {#if data.classes.some((c) => c.targetPct !== undefined)}
                  <td class="p-2 text-right font-mono text-zinc-400">
                    {row.targetPct !== undefined ? `${row.targetPct.toFixed(1)}%` : "—"}
                  </td>
                {/if}
                <td class="p-2 text-center">
                  {#if row.withinBand !== false}
                    <span
                      class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold"
                    >
                      Compliant
                    </span>
                  {:else}
                    <span
                      class="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold"
                    >
                      Breach
                    </span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  {/if}

  <!-- Double Exposure & Underlying Issuers Stacked Bars -->
  {#if data.issuers.length > 0}
    <div class="space-y-2">
      <div class="flex items-center justify-between text-[11px]">
        <span class="font-semibold uppercase tracking-wider text-zinc-400">
          Effective Issuer Exposure (Direct + Indirect via Funds/ETFs)
        </span>
        <div class="flex items-center gap-3 text-[10px] text-zinc-400">
          <span class="flex items-center gap-1">
            <span class="w-2 h-2 rounded-sm bg-sky-400 inline-block"></span> Direct
          </span>
          <span class="flex items-center gap-1">
            <span class="w-2 h-2 rounded-sm bg-violet-400 inline-block"></span> Via Funds/ETFs
          </span>
        </div>
      </div>

      <div class="space-y-2">
        {#each data.issuers as item (item.ticker)}
          <div class="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 space-y-1.5">
            <div class="flex items-center justify-between text-xs gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-mono font-bold text-zinc-100">{item.ticker}</span>
                <span class="text-zinc-400 truncate text-[11px]">{item.name}</span>
                {#if item.doubleExposure}
                  <span
                    class="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/35 text-amber-300 text-[9px] font-bold shrink-0"
                  >
                    DOUBLE EXPOSURE
                  </span>
                {/if}
              </div>
              <div class="font-mono text-xs shrink-0">
                <span class="text-sky-300">{item.directPct.toFixed(2)}%</span>
                <span class="text-zinc-500"> + </span>
                <span class="text-violet-300">{item.indirectPct.toFixed(2)}%</span>
                <span class="text-zinc-400"> = </span>
                <span class="font-bold text-zinc-100">{item.effectivePct.toFixed(2)}%</span>
              </div>
            </div>

            <div class="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden flex">
              <div
                class="h-full bg-sky-400 transition-all"
                style="width: {Math.min(100, (item.directPct / maxIssuerPct) * 100)}%"
              ></div>
              <div
                class="h-full bg-violet-400 transition-all"
                style="width: {Math.min(100, (item.indirectPct / maxIssuerPct) * 100)}%"
              ></div>
            </div>

            {#if item.sources}
              <div class="text-[10px] text-zinc-400 truncate">
                Fontes: {item.sources}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Alerts -->
  {#if data.alerts.length > 0}
    <div class="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1">
      {#each data.alerts as alert, idx (`${alert}-${idx}`)}
        <div class="flex items-start gap-2 text-xs text-amber-200">
          <AlertTriangle class="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
          <span>{alert}</span>
        </div>
      {/each}
    </div>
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
