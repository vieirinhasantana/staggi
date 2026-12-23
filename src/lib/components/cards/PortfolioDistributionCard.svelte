<script lang="ts">
  import type { ParsedPortfolioDistribution } from "$lib/types";
  import { renderMarkdown } from "$lib/services/formatMessage";
  import { exportReportAsPdf, sendClientEmail } from "$lib/services/pdfExportService";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { 
    PieChart, 
    Layers, 
    Table, 
    ShieldCheck, 
    Sparkles, 
    TrendingUp, 
    UserCheck, 
    Wallet,
    FileDown,
    Mail,
    Copy,
    Check,
    Target,
    Scale,
    ArrowUpRight,
    ArrowDownRight,
    Minus,
    ArrowRight,
    BarChart2
  } from "@lucide/svelte";

  interface Props {
    data: ParsedPortfolioDistribution;
    rawText: string;
    source?: string;
    onAskPrompt?: (prompt: string) => void;
  }

  let { data, rawText, source, onAskPrompt }: Props = $props();

  function buildItemActionPrompt(item: ParsedPortfolioDistribution["items"][number], isBuy: boolean): string {
    const clientCtx = data.clientName ? ` de ${data.clientName}` : "";
    const moveDesc = item.currentPercentageFormatted
      ? `de ${item.currentPercentageFormatted} para ${item.percentageFormatted} (${item.deltaFormatted})`
      : `${item.percentageFormatted} (${item.deltaFormatted || ""})`;
    if (isBuy) {
      return `Para o rebalanceamento${clientCtx}, quais ativos específicos devo COMPRAR em ${item.label} para ajustar ${moveDesc}? Liste ticker, valor sugerido e racional.`;
    }
    return `Para o rebalanceamento${clientCtx}, quais posições específicas devo VENDER/REDUZIR em ${item.label} para ajustar ${moveDesc}? Considere concentração, P&L e liquidez.`;
  }

  let activeTab = $state<"overview" | "tableOnly">("overview");
  let hoveredIndex = $state<number | null>(null);
  let isCopied = $state(false);

  const totalSum = $derived(
    data.items.reduce((acc, it) => acc + it.percentage, 0) || 100
  );

  const radius = 60;
  const circumference = 2 * Math.PI * radius; // ~376.9911

  // Calculate cumulative dash offsets for each slice
  const slices = $derived.by(() => {
    let currentOffset = 0;
    return data.items.map((item, idx) => {
      const sliceLength = (item.percentage / totalSum) * circumference;
      const offset = -currentOffset;
      currentOffset += sliceLength;
      return {
        ...item,
        index: idx,
        dashLength: Math.max(0, sliceLength - 2), // 2px gap between slices
        offset
      };
    });
  });

  const activeItem = $derived(
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < data.items.length
      ? data.items[hoveredIndex]
      : null
  );

  // Maximum percentage across current and target for scaling comparative bar charts
  const maxComparePct = $derived.by(() => {
    let max = 0;
    for (const it of data.items) {
      if (it.currentPercentage && it.currentPercentage > max) max = it.currentPercentage;
      if (it.targetPercentage && it.targetPercentage > max) max = it.targetPercentage;
      if (it.percentage > max) max = it.percentage;
    }
    return Math.max(max, 10);
  });

  function handleExportPdf() {
    const donutSvg = `
      <svg viewBox="0 0 180 180" width="180" height="180">
        <circle cx="90" cy="90" r="${radius}" fill="none" stroke="#f1f5f9" stroke-width="18" />
        ${slices.map(s => `
          <circle cx="90" cy="90" r="${radius}" fill="none" stroke="${s.color}" stroke-width="18"
            stroke-dasharray="${s.dashLength} ${circumference - s.dashLength}"
            stroke-dashoffset="${s.offset}" transform="rotate(-90 90 90)" />
        `).join('')}
      </svg>
    `;

    const metrics = [
      { label: "Total AUM", value: data.totalValue || "100%" },
      { label: "Allocated Classes", value: `${data.items.length} Categories` },
      { label: "Status", value: data.isRebalancing ? "Target Structure" : "Strategic Allocation" },
      { label: "Strategy", value: data.isRebalancing ? "Fiduciary Rebalance" : "Multi-Asset Fiduciary" }
    ];

    exportReportAsPdf({
      title: data.title,
      subtitle: data.isRebalancing 
        ? "Executive Report: Portfolio Rebalancing & Optimized Target Allocation"
        : "Portfolio Asset Allocation & Class Distribution Report",
      clientName: data.clientName,
      auditedSource: source || "Staggi Wealth Management",
      metrics,
      allocations: data.items.map(it => ({
        label: it.label,
        percentage: it.percentage,
        percentageFormatted: it.percentageFormatted,
        currentPercentage: it.currentPercentage,
        currentPercentageFormatted: it.currentPercentageFormatted,
        targetPercentage: it.targetPercentage,
        targetPercentageFormatted: it.targetPercentageFormatted,
        deltaPercentage: it.deltaPercentage,
        deltaFormatted: it.deltaFormatted,
        action: it.action,
        value: it.value,
        color: it.color
      })),
      totalValue: data.totalValue,
      isRebalancing: data.isRebalancing,
      chartSvg: donutSvg,
      rawMarkdown: rawText,
      verdict: data.isRebalancing
        ? "Rebalance formulated to realign the portfolio with Investment Policy Statement (IPS) guidelines and risk-return optimization."
        : "Portfolio structured in full compliance with strategic asset diversification guidelines."
    });
  }

  function handleSendEmail() {
    sendClientEmail({
      clientName: data.clientName,
      subject: data.isRebalancing 
        ? `Consolidated Target Structure (Post-Rebalance) • ${data.clientName || 'Wealth Advisory'}`
        : `Portfolio Allocation • ${data.clientName || 'Wealth Advisory'}`,
      metrics: [
        { label: "Total AUM", value: data.totalValue || "100%" },
        { label: "Target Allocations", value: data.items.map(i => `${i.label} (${i.percentageFormatted})`).join(", ") }
      ],
      summary: `Dear Client, please find below the ${data.isRebalancing ? 'proposed post-rebalance target structure' : 'updated portfolio distribution'} (${data.totalValue || '100%'}):\n\n` +
        data.items.map(i => {
          let line = `• ${i.label}: ${i.percentageFormatted}`;
          if (i.currentPercentageFormatted) {
            line += ` (Current: ${i.currentPercentageFormatted} ➔ Target: ${i.targetPercentageFormatted || i.percentageFormatted}`;
            if (i.deltaFormatted) line += `, Adjustment: ${i.deltaFormatted}`;
            if (i.action) line += ` - ${i.action}`;
            line += `)`;
          }
          if (i.value) line += ` [${i.value}]`;
          return line;
        }).join("\n")
    });
  }

  function handleCopySummary() {
    const summary = `${data.title}${data.clientName ? ` - ${data.clientName}` : ''}\nTotal: ${data.totalValue || '100%'}\n\n` +
      data.items.map(i => {
        let line = `• ${i.label}: ${i.percentageFormatted}`;
        if (i.currentPercentageFormatted) {
          line += ` (Current: ${i.currentPercentageFormatted} ➔ Target: ${i.targetPercentageFormatted || i.percentageFormatted}`;
          if (i.deltaFormatted) line += `, Adjustment: ${i.deltaFormatted}`;
          line += `)`;
        }
        if (i.value) line += ` [${i.value}]`;
        return line;
      }).join("\n");

    if (navigator.clipboard) {
      navigator.clipboard.writeText(summary);
      isCopied = true;
      toastStore.showToast("Portfolio summary copied!", "success");
      setTimeout(() => (isCopied = false), 2000);
    }
  }
</script>

<div class="w-full rounded-2xl border border-white/[0.12] bg-[#212121]/95 backdrop-blur-2xl shadow-xl p-3.5 space-y-2.5 select-text">
  <!-- Card Header -->
  <div class="flex items-center justify-between pb-2 border-b border-white/[0.08] flex-wrap gap-2">
    <div class="flex items-center gap-2.5 min-w-0">
      <div class="h-8 w-8 rounded-xl shrink-0 {data.isRebalancing ? 'bg-amber-500/15 border border-amber-500/30 text-amber-400' : 'bg-emerald-500/15 border border-emerald-500/25 text-emerald-400'} flex items-center justify-center">
        {#if data.isRebalancing}
          <Target class="w-4 h-4" />
        {:else}
          <PieChart class="w-4 h-4" />
        {/if}
      </div>
      <div class="min-w-0">
        <div class="text-sm font-semibold text-zinc-100 truncate">{data.title}</div>
        <div class="text-[11px] text-zinc-400 truncate">
          {#if data.clientName}<span class="text-zinc-200 font-medium">{data.clientName}</span> · {/if}
          {#if data.totalValue}<span class="text-emerald-300 font-medium">{data.totalValue}</span> · {/if}
          <span>{data.items.length} {data.items.length === 1 ? "posição" : "posições"}</span>
        </div>
      </div>
    </div>

    <!-- Clean 2-Tab Switcher -->
    <div class="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#141414] border border-white/[0.06] text-[11px]">
      <button
        type="button"
        onclick={() => (activeTab = "overview")}
        class="flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all cursor-pointer {activeTab === 'overview'
          ? 'bg-white/[0.12] text-white font-semibold'
          : 'text-zinc-400 hover:text-zinc-200'}"
      >
        <Layers class="w-3 h-3" />
        <span>Resumo</span>
      </button>

      <button
        type="button"
        onclick={() => (activeTab = "tableOnly")}
        class="flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all cursor-pointer {activeTab === 'tableOnly'
          ? 'bg-white/[0.12] text-white font-semibold'
          : 'text-zinc-400 hover:text-zinc-200'}"
      >
        <Table class="w-3 h-3" />
        <span>Tabela</span>
      </button>
    </div>
  </div>

  <!-- Overview View (Single Compact Side-by-Side View, Zero Scroll) -->
  {#if activeTab === "overview"}
    <div class="p-3 rounded-2xl bg-[#181818]/90 border border-white/[0.08] space-y-2.5">
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
        <!-- Compact Donut Chart SVG -->
        <div class="sm:col-span-4 flex flex-col items-center justify-center relative">
          <div class="relative w-32 h-32 flex items-center justify-center">
            <svg viewBox="0 0 180 180" class="w-full h-full">
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke="rgba(255, 255, 255, 0.05)"
                stroke-width="18"
              />

              {#each slices as slice}
                {@const isHovered = hoveredIndex === slice.index}
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  stroke-width={isHovered ? 22 : 18}
                  stroke-dasharray="{slice.dashLength} {circumference - slice.dashLength}"
                  stroke-dashoffset={slice.offset}
                  transform="rotate(-90 90 90)"
                  class="transition-all duration-200 cursor-pointer {isHovered ? 'opacity-100' : hoveredIndex !== null ? 'opacity-35' : 'opacity-90'}"
                  onmouseenter={() => (hoveredIndex = slice.index)}
                  onmouseleave={() => (hoveredIndex = null)}
                  role="graphics-symbol"
                  aria-label="{slice.label}: {slice.percentageFormatted}"
                />
              {/each}
            </svg>

            <!-- Center Donut Content -->
            <div class="absolute inset-6 flex flex-col items-center justify-center text-center pointer-events-none leading-tight gap-0.5">
              {#if activeItem}
                <span class="text-[9px] text-zinc-400 font-medium truncate max-w-[74px]">
                  {activeItem.label}
                </span>
                <span class="text-sm font-bold tabular-nums" style="color: {activeItem.color}">
                  {activeItem.percentageFormatted}
                </span>
              {:else}
                <span class="text-[9px] text-zinc-400 uppercase tracking-wider font-medium">
                  {data.isRebalancing ? "Alvo" : "Total"}
                </span>
                <span class="text-xs font-bold text-zinc-100 truncate max-w-[78px] tabular-nums">
                  {data.totalValue || "100%"}
                </span>
              {/if}
            </div>
          </div>
        </div>

        <!-- Compact 1-Line Scannable List -->
        <div class="sm:col-span-8 divide-y divide-white/[0.06]">
          {#each data.items as item, idx}
            {@const isHovered = hoveredIndex === idx}
            {@const isPositive = item.deltaPercentage && item.deltaPercentage > 0}
            {@const isNegative = item.deltaPercentage && item.deltaPercentage < 0}
            <div
              class="py-1.5 px-2 -mx-1 rounded-md transition-colors cursor-pointer {isHovered ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'}"
              onmouseenter={() => (hoveredIndex = idx)}
              onmouseleave={() => (hoveredIndex = null)}
              role="button"
              tabindex="0"
            >
              <div class="flex items-center justify-between gap-2 text-[11.5px]">
                <div class="flex items-center gap-1.5 min-w-0 flex-1">
                  <span class="h-2 w-2 rounded-full shrink-0" style="background-color: {item.color}"></span>
                  <span class="font-medium text-zinc-100 truncate">{item.label}</span>
                </div>

                <div class="flex items-center gap-2 shrink-0 tabular-nums">
                  {#if item.currentPercentageFormatted && item.targetPercentageFormatted}
                    <span class="text-[10.5px] text-zinc-500">
                      <span class="line-through">{item.currentPercentageFormatted}</span>
                      <span class="mx-0.5">→</span>
                      <span class="font-semibold text-zinc-100">{item.percentageFormatted}</span>
                    </span>
                  {:else}
                    <span class="font-semibold text-zinc-100">{item.percentageFormatted}</span>
                  {/if}

                  {#if item.deltaFormatted}
                    <span class="min-w-[82px] text-right text-[10px] font-semibold {isPositive
                      ? 'text-emerald-400'
                      : isNegative
                      ? 'text-rose-400'
                      : 'text-zinc-400'}">
                      {isPositive ? `Comprar ${item.deltaFormatted}` : isNegative ? `Vender ${item.deltaFormatted}` : "Manter"}
                    </span>
                  {/if}
                </div>
              </div>
            </div>
          {/each}
        </div>
      </div>

      {#if data.isRebalancing && onAskPrompt}
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
          <span class="text-[10.5px] text-zinc-400">Próximo passo:</span>
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onclick={() =>
                onAskPrompt(
                  `Gere a cesta exata de ordens (COMPRA e VENDA) para executar o rebalanceamento${data.clientName ? ` de ${data.clientName}` : ""}, com ticker, quantidade, valor financeiro e impacto líquido em caixa.`
                )
              }
              class="inline-flex items-center gap-1 rounded-lg bg-white/[0.12] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-white/[0.2] transition-colors cursor-pointer"
            >
              <span>Gerar Cesta de Ordens →</span>
            </button>
            <button
              type="button"
              onclick={() =>
                onAskPrompt(
                  `Simule o impacto pré-trade no risco, volatilidade e enquadramento de suitability após este rebalanceamento${data.clientName ? ` de ${data.clientName}` : ""}.`
                )
              }
              class="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[10.5px] font-medium text-zinc-200 hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <span>Simular Risco</span>
            </button>
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <!-- Tabular Detailed Markdown Section -->
  {#if activeTab === "tableOnly"}
    <div class="space-y-2 pt-1">
      <div class="w-full text-sm text-zinc-200 leading-relaxed font-normal space-y-2.5 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_ul]:my-2 [&_li]:my-0.5 [&_li]:text-zinc-200 [&_strong]:text-zinc-100 [&_strong]:font-semibold [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-xs [&_h1]:font-bold [&_h2]:font-bold [&_code]:bg-white/[0.08] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:font-mono [&_code]:text-xs [&_pre]:bg-[#181818] [&_pre]:p-3 [&_pre]:rounded-xl [&_pre]:overflow-x-auto [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1.5 [&_ol]:my-2 [&_ol>li]:my-0.5 [&_ol>li]:text-zinc-200 [&_ol>li]:leading-relaxed [&_table]:w-full [&_table]:my-3.5 [&_table]:border-collapse [&_table]:rounded-xl [&_table]:overflow-hidden [&_th]:bg-white/[0.08] [&_th]:p-2.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-zinc-200 [&_th]:border-b [&_th]:border-white/[0.1] [&_td]:p-2.5 [&_td]:text-xs [&_td]:text-zinc-300 [&_td]:border-b [&_td]:border-white/[0.04] [&_tr:hover]:bg-white/[0.03]">
        {@html renderMarkdown(rawText)}
      </div>
    </div>
  {/if}

  <!-- Card Footer -->
  <div class="flex items-center justify-between pt-2.5 border-t border-white/[0.06] text-[10px] text-zinc-400 flex-wrap gap-2">
    <div class="flex items-center gap-1.5">
      <ShieldCheck class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      <span class="text-zinc-400">Audited Source:</span>
      <span class="text-zinc-200 font-medium">{source || (data.isRebalancing ? "Fiduciary Optimization" : "Asset Allocation")}</span>
    </div>

    <div class="flex items-center gap-2">
      <span class="text-zinc-500">{data.isRebalancing ? "Consolidated Target Structure" : "Dynamic Asset Allocation"}</span>
      <button
        type="button"
        onclick={handleCopySummary}
        title="Copy portfolio text summary"
        class="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-200 text-[10px] transition-colors cursor-pointer"
      >
        {#if isCopied}
          <Check class="w-3 h-3 text-emerald-400" />
          <span class="text-emerald-300">Copied</span>
        {:else}
          <Copy class="w-3 h-3" />
          <span>Copy</span>
        {/if}
      </button>
    </div>
  </div>
</div>
