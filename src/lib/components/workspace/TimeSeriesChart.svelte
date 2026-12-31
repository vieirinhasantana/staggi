<script lang="ts">
  import type { NormalizedTimeSeries } from "$lib/types";

  interface Props {
    series: NormalizedTimeSeries | null;
    height?: number;
  }

  let { series, height = 200 }: Props = $props();
  let hoverIdx = $state<number | null>(null);

  $effect(() => {
    void series;
    hoverIdx = null;
  });

  const width = 640;
  const padX = 44;
  const padY = 18;

  let stats = $derived.by(() => {
    const pts = series?.points ?? [];
    if (pts.length < 2) return null;
    const vals = pts.map((p) => p.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const coords = pts.map((p, idx) => {
      const x = padX + (idx / (pts.length - 1)) * innerW;
      const y = padY + innerH - ((p.value - min) / span) * innerH;
      return { x, y, point: p };
    });
    const linePath = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(height - padY).toFixed(1)} L${coords[0].x.toFixed(1)},${(height - padY).toFixed(1)} Z`;
    const isUp = vals[vals.length - 1] >= vals[0];
    return { min, max, coords, linePath, areaPath, isUp };
  });

  let activeCoord = $derived.by(() => {
    if (!stats || hoverIdx === null) return null;
    return stats.coords[hoverIdx] ?? null;
  });
</script>

{#if stats && series}
  <div class="relative w-full select-none rounded-xl bg-white/[0.03] p-3">
    <div class="mb-2 flex items-center justify-between text-[11px] text-white/50">
      <span class="font-medium text-white/90">
        {series.symbol} · {series.range_key.toUpperCase()}
      </span>
      <span class="tabular-nums">
        {#if activeCoord}
          {new Date(activeCoord.point.timestamp).toLocaleDateString()} ·
          <strong class="text-white">
            {series.currency ?? ""}
            {activeCoord.point.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </strong>
        {:else}
          {series.currency ?? ""} {stats.min.toFixed(2)} – {stats.max.toFixed(2)}
        {/if}
      </span>
    </div>

    <svg
      viewBox="0 0 {width} {height}"
      class="h-48 w-full overflow-visible"
      onmouseleave={() => (hoverIdx = null)}
      role="img"
      aria-label="{series.symbol} historical price chart"
    >
      <defs>
        <linearGradient id="staggiChartGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color={stats.isUp ? "#30D158" : "#FF453A"} stop-opacity="0.18" />
          <stop offset="100%" stop-color={stats.isUp ? "#30D158" : "#FF453A"} stop-opacity="0" />
        </linearGradient>
      </defs>

      <!-- Horizontal grid lines -->
      {#each [0, 0.5, 1] as frac (frac)}
        {@const y = padY + (height - padY * 2) * frac}
        {@const labelVal = stats.max - (stats.max - stats.min) * frac}
        <line
          x1={padX}
          y1={y}
          x2={width - padX}
          y2={y}
          stroke="rgba(255,255,255,0.06)"
          stroke-dasharray="3,3"
        />
        <text
          x={padX - 6}
          y={y + 3}
          text-anchor="end"
          fill="#a1a1aa"
          font-size="10"
          class="tabular-nums"
        >
          {labelVal.toFixed(2)}
        </text>
      {/each}

      <path d={stats.areaPath} fill="url(#staggiChartGrad)" />
      <path
        d={stats.linePath}
        fill="none"
        stroke={stats.isUp ? "#30D158" : "#FF453A"}
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />

      {#if activeCoord}
        <line
          x1={activeCoord.x}
          y1={padY}
          x2={activeCoord.x}
          y2={height - padY}
          stroke="rgba(255,255,255,0.22)"
          stroke-dasharray="2,2"
        />
        <circle
          cx={activeCoord.x}
          cy={activeCoord.y}
          r="4"
          fill={stats.isUp ? "#30D158" : "#FF453A"}
          stroke="#0d0d0d"
          stroke-width="2"
        />
      {/if}

      <!-- Invisible hit targets for hover inspection -->
      {#each stats.coords as coord, idx (idx)}
        <rect
          role="presentation"
          x={coord.x - width / stats.coords.length / 2}
          y={0}
          width={width / stats.coords.length}
          {height}
          fill="transparent"
          onmouseenter={() => (hoverIdx = idx)}
        />
      {/each}
    </svg>
  </div>
{:else}
  <div
    class="flex h-36 items-center justify-center rounded-lg border border-white/[0.08] bg-[#181818] text-xs text-zinc-400"
  >
    Insufficient historical data to render chart.
  </div>
{/if}
