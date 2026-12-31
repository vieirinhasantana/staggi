<script lang="ts">
  export interface ScenarioItem {
    name: string;
    shock: string;
    impactPct: number;
    currency?: string;
    assumptions: string[];
  }

  interface Props {
    title?: string;
    scenarios: ScenarioItem[];
    limitations?: string[];
  }

  let {
    title = "Scenario & Stress Comparison",
    scenarios = [],
    limitations = [
      "Deterministic shock model; second-order convexity and liquidity slippage excluded.",
    ],
  }: Props = $props();
</script>

<div class="rounded-xl border border-white/[0.08] bg-[#141414] p-4 space-y-3">
  <h3 class="text-[13px] font-semibold text-[#F3F4F6]">{title}</h3>

  {#if scenarios.length === 0}
    <div class="text-xs text-[#A6A4B4]">No scenarios calculated.</div>
  {:else}
    <div class="overflow-x-auto rounded-lg border border-white/[0.08]">
      <table class="w-full text-left text-xs">
        <thead class="bg-[#0d0d0d] text-[10px] uppercase tracking-wider text-zinc-400">
          <tr>
            <th class="px-3 py-2">Scenario</th>
            <th class="px-3 py-2">Shock</th>
            <th class="px-3 py-2 text-right">Est. Impact</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-white/[0.06]">
          {#each scenarios as sc (sc.name)}
            <tr>
              <td class="px-3 py-2">
                <div class="font-medium text-[#F3F4F6]">{sc.name}</div>
                <div class="text-[10px] text-[#A6A4B4]">{sc.assumptions.join(" · ")}</div>
              </td>
              <td class="px-3 py-2 text-[#A6A4B4]">{sc.shock}</td>
              <td
                class="px-3 py-2 text-right tabular-nums font-semibold {sc.impactPct >= 0
                  ? 'text-[#36B37E]'
                  : 'text-[#E05D63]'}"
              >
                {sc.impactPct >= 0 ? "+" : ""}{sc.impactPct.toFixed(2)}%
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="text-[10px] text-[#D6A35D]">{limitations.join(" ")}</p>
  {/if}
</div>
