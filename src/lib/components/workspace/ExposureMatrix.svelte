<script lang="ts">
  export interface ExposureRow {
    label: string;
    dimension: string;
    measuredPct: number;
    inferredPct?: number;
  }

  interface Props {
    title?: string;
    rows: ExposureRow[];
  }

  let { title = "Factor & Currency Exposure", rows = [] }: Props = $props();
</script>

<div class="rounded-xl border border-white/[0.08] bg-[#141414] p-4 space-y-3">
  <div class="flex items-center justify-between">
    <h3 class="text-[13px] font-semibold text-[#F3F4F6]">{title}</h3>
    <span class="text-[10px] text-[#A6A4B4]">Measured vs Look-through</span>
  </div>

  {#if rows.length === 0}
    <div class="text-xs text-[#A6A4B4]">No exposure breakdown available.</div>
  {:else}
    <div class="space-y-2.5">
      {#each rows as row (`${row.dimension}-${row.label}`)}
        {@const total = row.measuredPct + (row.inferredPct ?? 0)}
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <span class="text-[#F3F4F6]">
              {row.label} <span class="text-[10px] text-[#A6A4B4]">({row.dimension})</span>
            </span>
            <span class="tabular-nums font-medium text-[#F3F4F6]">{total.toFixed(1)}%</span>
          </div>
          <div class="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              class="h-full bg-[#7D9BE8]"
              style="width: {Math.min(100, row.measuredPct)}%"
              title="Measured direct: {row.measuredPct.toFixed(1)}%"
            ></div>
            {#if row.inferredPct && row.inferredPct > 0}
              <div
                class="h-full bg-[#D6A35D]/80"
                style="width: {Math.min(100 - row.measuredPct, row.inferredPct)}%"
                title="Look-through / inferred: {row.inferredPct.toFixed(1)}%"
              ></div>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>
