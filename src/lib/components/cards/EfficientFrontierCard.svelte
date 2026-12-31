<script lang="ts">
  import type { ParsedEfficientFrontier, FrontierPlotPoint } from "$lib/types";
  import { Target, ShieldCheck } from "@lucide/svelte";

  interface Props {
    data: ParsedEfficientFrontier;
    source?: string;
  }

  let { data, source }: Props = $props();

  const W = 560;
  const H = 230;
  const PAD_L = 48;
  const PAD_R = 24;
  const PAD_T = 20;
  const PAD_B = 34;

  let allPoints = $derived.by(() => {
    const pts: FrontierPlotPoint[] = [
      ...data.frontierCurve,
      ...data.individualAssets,
      data.minVariancePortfolio,
      data.maxSharpePortfolio,
    ];
    if (data.currentPortfolio) pts.push(data.currentPortfolio);
    return pts;
  });

  let xBounds = $derived.by(() => {
    const vols = allPoints.map((p) => p.volatilityPct);
    const minV = Math.max(0, Math.min(...vols) * 0.85);
    const maxV = Math.max(...vols, minV + 2) * 1.1;
    return { min: minV, max: maxV };
  });

  let yBounds = $derived.by(() => {
    const rets = allPoints.map((p) => p.expectedReturnPct);
    const minR = Math.min(...rets) * 0.85;
    const maxR = Math.max(...rets, minR + 2) * 1.12;
    return { min: minR, max: maxR };
  });

  function sx(vol: number): number {
    const span = Math.max(xBounds.max - xBounds.min, 0.01);
    return PAD_L + ((vol - xBounds.min) / span) * (W - PAD_L - PAD_R);
  }

  function sy(ret: number): number {
    const span = Math.max(yBounds.max - yBounds.min, 0.01);
    return H - PAD_B - ((ret - yBounds.min) / span) * (H - PAD_T - PAD_B);
  }

  let curvePath = $derived(
    data.frontierCurve
      .map(
        (pt, i) =>
          `${i === 0 ? "M" : "L"} ${sx(pt.volatilityPct).toFixed(1)} ${sy(pt.expectedReturnPct).toFixed(1)}`
      )
      .join(" ")
  );
</script>

<div
  class="w-full rounded-2xl border border-white/[0.1] bg-[#1d1d1d]/95 p-4 space-y-4 shadow-lg select-text"
>
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
    <div class="flex items-center gap-2 text-sm font-bold text-zinc-100">
      <Target class="w-4 h-4 text-emerald-400 shrink-0" />
      <span>{data.title}</span>
    </div>
    {#if data.useLookthrough}
      <span
        class="px-2.5 py-0.5 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-300 text-[10px] font-semibold"
      >
        Look-Through Adjusted Covariance
      </span>
    {/if}
  </div>

  <!-- SVG Efficient Frontier Plot -->
  <div class="rounded-xl bg-[#151515] border border-white/[0.07] p-3">
    <svg viewBox="0 0 {W} {H}" class="w-full h-auto overflow-visible">
      <!-- Grid lines -->
      {#each [0.25, 0.5, 0.75] as frac (frac)}
        <line
          x1={PAD_L}
          x2={W - PAD_R}
          y1={PAD_T + frac * (H - PAD_T - PAD_B)}
          y2={PAD_T + frac * (H - PAD_T - PAD_B)}
          stroke="rgba(255,255,255,0.06)"
          stroke-dasharray="3,3"
        />
      {/each}

      <!-- Axes -->
      <line
        x1={PAD_L}
        x2={W - PAD_R}
        y1={H - PAD_B}
        y2={H - PAD_B}
        stroke="rgba(255,255,255,0.2)"
      />
      <line x1={PAD_L} x2={PAD_L} y1={PAD_T} y2={H - PAD_B} stroke="rgba(255,255,255,0.2)" />

      <text x={(W + PAD_L) / 2} y={H - 6} text-anchor="middle" fill="#a1a1aa" font-size="10">
        Volatilidade Anualizada (Risco %)
      </text>
      <text
        x="13"
        y={(H - PAD_B + PAD_T) / 2}
        text-anchor="middle"
        fill="#a1a1aa"
        font-size="10"
        transform="rotate(-90 13 {(H - PAD_B + PAD_T) / 2})"
      >
        Retorno Esperado (% a.a.)
      </text>

      <!-- Frontier Curve -->
      <path d={curvePath} fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" />

      <!-- Individual Assets -->
      {#each data.individualAssets as asset (asset.label)}
        <circle
          cx={sx(asset.volatilityPct)}
          cy={sy(asset.expectedReturnPct)}
          r="4"
          fill="#71717a"
          stroke="#27272a"
          stroke-width="1"
        />
        <text
          x={sx(asset.volatilityPct) + 6}
          y={sy(asset.expectedReturnPct) + 3}
          fill="#d4d4d8"
          font-size="9.5"
          font-family="monospace"
        >
          {asset.label}
        </text>
      {/each}

      <!-- Current Portfolio -->
      {#if data.currentPortfolio}
        <circle
          cx={sx(data.currentPortfolio.volatilityPct)}
          cy={sy(data.currentPortfolio.expectedReturnPct)}
          r="6"
          fill="#f59e0b"
          stroke="#ffffff"
          stroke-width="1.5"
        />
      {/if}

      <!-- Min Variance Portfolio -->
      <circle
        cx={sx(data.minVariancePortfolio.volatilityPct)}
        cy={sy(data.minVariancePortfolio.expectedReturnPct)}
        r="6"
        fill="#38bdf8"
        stroke="#ffffff"
        stroke-width="1.5"
      />

      <!-- Max Sharpe Portfolio -->
      <circle
        cx={sx(data.maxSharpePortfolio.volatilityPct)}
        cy={sy(data.maxSharpePortfolio.expectedReturnPct)}
        r="6.5"
        fill="#10b981"
        stroke="#ffffff"
        stroke-width="1.5"
      />
    </svg>

    <div
      class="flex flex-wrap items-center justify-center gap-4 pt-2 border-t border-white/[0.06] text-[11px] text-zinc-300"
    >
      {#if data.currentPortfolio}
        <span class="flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block"></span>
          Current ({data.currentPortfolio.expectedReturnPct.toFixed(1)}% / Vol {data.currentPortfolio.volatilityPct.toFixed(
            1
          )}%)
        </span>
      {/if}
      <span class="flex items-center gap-1.5">
        <span class="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block"></span>
        Min Variance ({data.minVariancePortfolio.expectedReturnPct.toFixed(1)}% / Vol {data.minVariancePortfolio.volatilityPct.toFixed(
          1
        )}%)
      </span>
      <span class="flex items-center gap-1.5">
        <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block"></span>
        Max Sharpe ({data.maxSharpePortfolio.expectedReturnPct.toFixed(1)}% / Vol {data.maxSharpePortfolio.volatilityPct.toFixed(
          1
        )}%)
      </span>
    </div>
  </div>

  {#if data.summary}
    <p class="text-xs text-zinc-300 leading-relaxed">{data.summary}</p>
  {/if}

  {#if data.weightsTable.length > 0}
    <div class="overflow-x-auto rounded-xl border border-white/[0.07]">
      <table class="w-full text-xs border-collapse">
        <thead>
          <tr class="bg-white/[0.05] text-zinc-300">
            <th class="p-2 text-left font-semibold">Asset</th>
            <th class="p-2 text-right font-semibold">Current Weight</th>
            <th class="p-2 text-right font-semibold text-sky-300">Min Variance</th>
            <th class="p-2 text-right font-semibold text-emerald-300">Max Sharpe</th>
            <th class="p-2 text-right font-semibold">Delta (Δ)</th>
          </tr>
        </thead>
        <tbody>
          {#each data.weightsTable as row (row.ticker)}
            <tr class="border-t border-white/[0.05] hover:bg-white/[0.03]">
              <td class="p-2 font-mono font-bold text-zinc-100">{row.ticker}</td>
              <td class="p-2 text-right font-mono text-zinc-300">{row.currentPct.toFixed(1)}%</td>
              <td class="p-2 text-right font-mono text-sky-300">{row.minVarPct.toFixed(1)}%</td>
              <td class="p-2 text-right font-mono font-bold text-emerald-300">
                {row.maxSharpePct.toFixed(1)}%
              </td>
              <td
                class="p-2 text-right font-mono {row.deltaPct > 0.2
                  ? 'text-emerald-400'
                  : row.deltaPct < -0.2
                    ? 'text-rose-400'
                    : 'text-zinc-400'}"
              >
                {row.deltaPct > 0 ? "+" : ""}{row.deltaPct.toFixed(1)}%
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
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
