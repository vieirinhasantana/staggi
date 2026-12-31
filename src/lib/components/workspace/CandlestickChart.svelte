<script lang="ts">
  import type { NormalizedTimeSeries } from "$lib/types";

  interface Props {
    series: NormalizedTimeSeries | null;
    height?: number;
  }

  let { series, height = 220 }: Props = $props();
  const width = 640;
  const padX = 44;
  const padY = 16;

  let candles = $derived.by(() => {
    const pts = (series?.points ?? []).filter(
      (p) => p.open != null && p.high != null && p.low != null && p.close != null
    );
    if (pts.length === 0) return null;

    const highs = pts.map((p) => p.high as number);
    const lows = pts.map((p) => p.low as number);
    const min = Math.min(...lows);
    const max = Math.max(...highs);
    const span = max - min || 1;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const slotW = innerW / pts.length;
    const bodyW = Math.max(3, Math.min(10, slotW * 0.6));

    const items = pts.map((p, i) => {
      const o = p.open as number;
      const h = p.high as number;
      const l = p.low as number;
      const c = p.close as number;
      const x = padX + i * slotW + slotW / 2;
      const yH = padY + innerH - ((h - min) / span) * innerH;
      const yL = padY + innerH - ((l - min) / span) * innerH;
      const yO = padY + innerH - ((o - min) / span) * innerH;
      const yC = padY + innerH - ((c - min) / span) * innerH;
      const isUp = c >= o;
      return {
        x,
        yH,
        yL,
        top: Math.min(yO, yC),
        bodyH: Math.max(1.5, Math.abs(yC - yO)),
        bodyW,
        isUp,
      };
    });

    return { min, max, items };
  });
</script>

{#if candles && series}
  <div class="rounded-xl bg-white/[0.03] p-3">
    <div class="mb-2 flex items-center justify-between text-[11px] text-white/50">
      <span class="font-medium text-white/90">{series.symbol} · OHLC</span>
      <span class="tabular-nums">
        {series.currency ?? ""}
        {candles.min.toFixed(2)} – {candles.max.toFixed(2)}
      </span>
    </div>
    <svg
      viewBox="0 0 {width} {height}"
      class="h-48 w-full overflow-visible"
      role="img"
      aria-label="{series.symbol} candlestick chart"
    >
      {#each candles.items as c, idx (idx)}
        <line
          x1={c.x}
          y1={c.yH}
          x2={c.x}
          y2={c.yL}
          stroke={c.isUp ? "#30D158" : "#FF453A"}
          stroke-width="1.2"
        />
        <rect
          x={c.x - c.bodyW / 2}
          y={c.top}
          width={c.bodyW}
          height={c.bodyH}
          rx="1"
          fill={c.isUp ? "#30D158" : "#FF453A"}
        />
      {/each}
    </svg>
  </div>
{:else}
  <div
    class="flex h-32 items-center justify-center rounded-lg border border-white/[0.08] bg-[#181818] text-xs text-zinc-400"
  >
    OHLCV data unavailable for candlestick rendering.
  </div>
{/if}
