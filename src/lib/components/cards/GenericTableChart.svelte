<script lang="ts">
  import { BarChart3, Grid3x3, TrendingUp } from "@lucide/svelte";

  interface Props {
    rawMarkdown: string;
  }

  let { rawMarkdown }: Props = $props();

  interface SeriesMeta {
    colIdx: number;
    name: string;
    color: string;
    unit: "percent" | "currency" | "number";
  }

  interface ParsedTableData {
    headers: string[];
    dataRows: string[][];
    numericCols: number[];
  }

  const PALETTE = [
    "#30D158", // green
    "#0A84FF", // blue
    "#FF9F0A", // amber
    "#BF5AF2", // purple
    "#64D2FF", // cyan
  ];

  function parseNumeric(raw: string): number | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === "-" || trimmed === "—" || trimmed.toLowerCase() === "n/a") {
      return null;
    }
    // Reject dates, account IDs, tickers, or prose sentences containing incidental digits
    if (/\d{2}[/-]\d{2}(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2}/.test(trimmed)) return null;
    if (/^[A-Z]{2,}\d+/i.test(trimmed)) return null;

    // Strip currency prefixes, %, x, bps, and whitespace to inspect the numeric core
    let cleaned = trimmed
      .replace(/^(R\$|US\$|\$|€|£|BRL|USD|EUR)\s*/i, "")
      .replace(/\s*(%|bps|p\.p\.|pp|x|a\.a\.|a\.m\.)$/i, "")
      .trim();

    // Extract optional scale suffix (K, M, MM, Mi, B, Bi)
    let multiplier = 1;
    const suffixMatch = cleaned.match(/^([-+]?[\d.,\s]+?)\s*(bi|b|mm|mi|m|k)$/i);
    if (suffixMatch) {
      cleaned = suffixMatch[1].trim();
      const sfx = suffixMatch[2].toLowerCase();
      if (sfx === "k") multiplier = 1e3;
      else if (sfx === "m" || sfx === "mm" || sfx === "mi") multiplier = 1e6;
      else if (sfx === "b" || sfx === "bi") multiplier = 1e9;
    }

    // Must be purely a formatted number now (no extra prose words)
    cleaned = cleaned.replace(/\s+/g, "");
    if (!/^[-+]?\d[\d.,]*$/.test(cleaned)) return null;

    // Normalize BR (1.234,56) vs US (1,234.56) separators
    const lastComma = cleaned.lastIndexOf(",");
    const lastDot = cleaned.lastIndexOf(".");
    let normalized = cleaned;
    if (lastComma !== -1 && lastDot !== -1) {
      // Whichever appears last is the decimal separator
      if (lastComma > lastDot) {
        normalized = cleaned.replace(/\./g, "").replace(",", ".");
      } else {
        normalized = cleaned.replace(/,/g, "");
      }
    } else if (lastComma !== -1) {
      // Single or multiple commas: 3 digits after single comma with leading digits could be thousands, else decimal
      const parts = cleaned.split(",");
      if (
        parts.length > 2 ||
        (parts.length === 2 &&
          parts[1].length === 3 &&
          parts[0].replace(/^[-+]/, "").length >= 1 &&
          parts[0].replace(/^[-+]/, "") !== "0")
      ) {
        normalized = cleaned.replace(/,/g, "");
      } else {
        normalized = cleaned.replace(",", ".");
      }
    } else if (lastDot !== -1) {
      const parts = cleaned.split(".");
      if (parts.length > 2) {
        normalized = cleaned.replace(/\./g, "");
      }
    }

    const num = parseFloat(normalized) * multiplier;
    return Number.isFinite(num) ? num : null;
  }

  function detectCellUnit(raw: string): "percent" | "currency" | "multiple" | "number" {
    const s = (raw || "").trim();
    if (s.includes("%") || /\b(bps|p\.p\.|pp)\b/i.test(s)) return "percent";
    if (/R\$|\$|US\$|€|£|\b(BRL|USD|EUR)\b/i.test(s)) return "currency";
    if (/\dx$/i.test(s)) return "multiple";
    return "number";
  }

  function detectUnit(rows: string[][], colIdx: number): "percent" | "currency" | "number" {
    const sample = rows.map((r) => r[colIdx] || "").join(" ");
    if (sample.includes("%")) return "percent";
    if (/R\$|\$|US\$|€|£|BRL|USD|EUR/.test(sample)) return "currency";
    return "number";
  }

  const parsedTable = $derived.by<ParsedTableData | null>(() => {
    const lines = rawMarkdown
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("|") && l.endsWith("|"));
    if (lines.length < 3) return null;

    const headers = lines[0]
      .split("|")
      .map((h) => h.trim().replace(/\*\*/g, ""))
      .filter(Boolean);
    if (headers.length < 2) return null;

    // Key-value metric summary tables (Indicator | Value | Reading) mix incompatible units per row — keep as table only
    const h0 = (headers[0] || "").toLowerCase();
    if (
      /^(indicador|indicator|m[eé]trica|metric|par[aâ]metro|parameter|kpi|fator|factor|item)$/.test(
        h0
      )
    ) {
      return null;
    }

    const dataRows: string[][] = [];
    for (let i = 2; i < lines.length; i++) {
      const row = lines[i]
        .split("|")
        .map((c) => c.trim().replace(/\*\*/g, ""))
        .filter(Boolean);
      if (row.length >= 2 && !row.every((c) => c.includes("---"))) {
        dataRows.push(row);
      }
    }
    if (dataRows.length < 2) return null;

    const numericCols: number[] = [];
    for (let col = 1; col < headers.length; col++) {
      const colHeader = (headers[col] || "").toLowerCase();
      if (
        /(conta|account|data|date|prazo|vencimento|maturity|id|c[oó]digo|ticker)/.test(colHeader)
      ) {
        continue;
      }
      const parsedVals = dataRows
        .map((r) => ({ raw: r[col] || "", val: parseNumeric(r[col] || "") }))
        .filter((x) => x.val !== null);

      if (parsedVals.length < Math.ceil(dataRows.length * 0.6)) continue;

      // Ensure rows in the same column don't mix incompatible units (e.g. R$ + % + x)
      const rowUnits = new Set(parsedVals.map((x) => detectCellUnit(x.raw)));
      if (rowUnits.size > 1) continue;

      numericCols.push(col);
    }
    if (numericCols.length === 0) return null;

    return { headers, dataRows, numericCols: numericCols.slice(0, 4) };
  });

  const allSeries = $derived.by<SeriesMeta[]>(() => {
    if (!parsedTable) return [];
    return parsedTable.numericCols.map((colIdx, i) => ({
      colIdx,
      name: parsedTable.headers[colIdx] || `Series ${i + 1}`,
      color: PALETTE[i % PALETTE.length],
      unit: detectUnit(parsedTable.dataRows, colIdx),
    }));
  });

  // Determine whether columns represent different metrics (different units or >10x scale gap)
  const hasDifferentMetrics = $derived.by(() => {
    if (!parsedTable || allSeries.length <= 1) return false;
    const units = new Set(allSeries.map((s) => s.unit));
    if (units.size > 1) return true;

    const colMaxes = allSeries.map((s) => {
      let m = 0.001;
      for (const r of parsedTable.dataRows) {
        const v = Math.abs(parseNumeric(r[s.colIdx] || "") ?? 0);
        if (v > m) m = v;
      }
      return m;
    });
    const maxOfAll = Math.max(...colMaxes);
    const minOfAll = Math.min(...colMaxes);
    return maxOfAll / Math.max(minOfAll, 0.001) > 10;
  });

  let selectedColIdx = $state<number>(1);

  $effect(() => {
    if (parsedTable && parsedTable.numericCols.length > 0) {
      if (!parsedTable.numericCols.includes(selectedColIdx)) {
        selectedColIdx = parsedTable.numericCols[0];
      }
    }
  });

  // Active series: all together when same metric, or the selected tab when metrics differ
  const activeSeries = $derived.by<SeriesMeta[]>(() => {
    if (!hasDifferentMetrics) return allSeries;
    return allSeries.filter((s) => s.colIdx === selectedColIdx);
  });

  const isTimeSeries = $derived.by(() => {
    if (!parsedTable) return false;
    const col0Header = (parsedTable.headers[0] || "").toLowerCase();
    if (
      /(m[eê]s|ano|data|date|month|year|per[ií]odo|horizonte|trimestre|quarter|semana|dia)/.test(
        col0Header
      )
    ) {
      return true;
    }
    const timeRowMatches = parsedTable.dataRows.filter((r) =>
      /^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez|20\d{2}|m[eê]s\s*\d+|q[1-4]|\d+[ym]|\d{2}\/\d{2,4})/i.test(
        (r[0] || "").trim()
      )
    ).length;
    return timeRowMatches >= Math.max(2, Math.floor(parsedTable.dataRows.length * 0.5));
  });

  const isHeatmapMatrix = $derived.by(() => {
    if (!parsedTable || allSeries.length < 2 || hasDifferentMetrics || isTimeSeries) return false;
    const rowLabels = parsedTable.dataRows.map((r) => (r[0] || "").trim().toUpperCase());
    const colLabels = allSeries.map((s) => s.name.trim().toUpperCase());
    const overlap = rowLabels.filter((rl) => colLabels.includes(rl)).length;
    if (overlap >= 2) return true;

    const h0 = (parsedTable.headers[0] || "").toLowerCase();
    if (/(correl|matriz|matrix|confus|heatmap|calor|retorno\s*mensal|ano\s*x\s*m[eê]s)/.test(h0)) {
      return true;
    }
    return false;
  });

  const heatmapGrid = $derived.by(() => {
    if (!parsedTable || !isHeatmapMatrix) return null;
    const rows = parsedTable.dataRows.slice(0, 10);
    const cols = allSeries.slice(0, 8);

    const allVals: number[] = [];
    for (const r of rows) {
      for (const c of cols) {
        const v = parseNumeric(r[c.colIdx] || "");
        if (v !== null) allVals.push(v);
      }
    }
    if (allVals.length === 0) return null;

    const minVal = Math.min(...allVals);
    const maxVal = Math.max(...allVals);
    const isCorrelation =
      minVal >= -1.01 &&
      maxVal <= 1.01 &&
      (minVal < 0 ||
        rows.some(
          (r) => (r[0] || "").trim().toUpperCase() === (cols[0]?.name || "").trim().toUpperCase()
        ));

    function cellBg(val: number | null, isDiag: boolean): string {
      if (val === null) return "rgba(255,255,255,0.03)";
      if (isCorrelation) {
        if (isDiag && Math.abs(val - 1) < 0.02) return "rgba(255,255,255,0.10)";
        if (val >= 0.65) return `rgba(255, 69, 58, ${Math.min(0.45, 0.15 + val * 0.3).toFixed(2)})`;
        if (val >= 0.25) return `rgba(255, 159, 10, ${(0.12 + val * 0.22).toFixed(2)})`;
        if (val <= -0.15)
          return `rgba(10, 132, 255, ${Math.min(0.4, 0.14 + Math.abs(val) * 0.3).toFixed(2)})`;
        return "rgba(48, 209, 88, 0.14)";
      }
      if (val < 0) {
        const ratio = Math.min(1, Math.abs(val) / Math.max(Math.abs(minVal), 0.001));
        return `rgba(255, 69, 58, ${(0.12 + ratio * 0.35).toFixed(2)})`;
      }
      const ratio = Math.min(1, val / Math.max(maxVal, 0.001));
      return `rgba(48, 209, 88, ${(0.1 + ratio * 0.36).toFixed(2)})`;
    }

    const matrixRows = rows.map((r) => {
      const rowLabel = (r[0] || "").trim();
      return {
        rowLabel,
        cells: cols.map((c) => {
          const raw = r[c.colIdx] || "—";
          const val = parseNumeric(raw);
          const isDiag = rowLabel.toUpperCase() === c.name.trim().toUpperCase();
          return {
            colName: c.name,
            raw,
            val,
            bg: cellBg(val, isDiag),
          };
        }),
      };
    });

    return { cols, matrixRows, isCorrelation };
  });

  const lineChart = $derived.by(() => {
    if (!parsedTable || !isTimeSeries || activeSeries.length === 0) return null;
    const rows = parsedTable.dataRows.slice(0, 16);
    const width = 580;
    const height = 165;
    const padX = 44;
    const padY = 18;

    const allVals: number[] = [];
    for (const s of activeSeries) {
      for (const r of rows) {
        const v = parseNumeric(r[s.colIdx] || "");
        if (v !== null) allVals.push(v);
      }
    }
    if (allVals.length < 2) return null;

    const min = Math.min(...allVals);
    const max = Math.max(...allVals);
    const span = max - min || 1;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const n = rows.length;

    const lines = activeSeries.map((s) => {
      const pts = rows.map((r, idx) => {
        const val = parseNumeric(r[s.colIdx] || "") ?? min;
        const x = padX + (idx / (n - 1)) * innerW;
        const y = padY + innerH - ((val - min) / span) * innerH;
        return { x, y, label: r[0] || `${idx + 1}`, val };
      });
      const path = pts
        .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(" ");
      return { ...s, pts, path };
    });

    return { width, height, padX, padY, min, max, lines, labels: rows.map((r) => r[0] || "") };
  });

  const columnChart = $derived.by(() => {
    if (!parsedTable || isTimeSeries || activeSeries.length === 0) return null;
    const rows = parsedTable.dataRows.slice(0, 10);
    const width = 580;
    const height = 190;
    const padX = 52;
    const padTop = 24;
    const rotateLabels = rows.length > 5;
    const padBottom = rotateLabels ? 44 : 26;
    const innerW = width - padX * 2;
    const innerH = height - padTop - padBottom;

    const allVals: number[] = [];
    for (const s of activeSeries) {
      for (const r of rows) {
        const v = parseNumeric(r[s.colIdx] || "");
        if (v !== null) allVals.push(v);
      }
    }
    if (allVals.length === 0) return null;

    const minVal = Math.min(0, ...allVals);
    const maxVal = Math.max(0.001, ...allVals);
    const span = maxVal - minVal || 1;
    const zeroY = padTop + ((maxVal - 0) / span) * innerH;

    const groupW = innerW / rows.length;
    const barGap = 2;
    const usableGroupW = groupW * 0.72;
    const barW = Math.max(
      5,
      Math.min(26, (usableGroupW - barGap * (activeSeries.length - 1)) / activeSeries.length)
    );
    const totalBarsW = activeSeries.length * barW + (activeSeries.length - 1) * barGap;

    const groups = rows.map((r, rIdx) => {
      const groupCenter = padX + rIdx * groupW + groupW / 2;
      const startX = groupCenter - totalBarsW / 2;
      const bars = activeSeries.map((s, sIdx) => {
        const raw = r[s.colIdx] || "0";
        const val = parseNumeric(raw) ?? 0;
        const valY = padTop + ((maxVal - val) / span) * innerH;
        const y = Math.min(valY, zeroY);
        const h = Math.max(2, Math.abs(zeroY - valY));
        const x = startX + sIdx * (barW + barGap);
        return { x, y, w: barW, h, color: s.color, formatted: raw, val };
      });
      return {
        label: (r[0] || `${rIdx + 1}`).slice(0, rotateLabels ? 12 : 14),
        centerX: groupCenter,
        bars,
      };
    });

    return {
      width,
      height,
      padX,
      padTop,
      padBottom,
      innerH,
      zeroY,
      minVal,
      maxVal,
      groups,
      rotateLabels,
      groupW,
    };
  });
</script>

{#if parsedTable && allSeries.length > 0}
  <div
    class="w-full rounded-xl border border-white/[0.08] bg-[#161616]/95 p-3.5 space-y-2.5 select-text"
  >
    <!-- Header: Title + Metric Tabs (only when metrics differ) OR Color Legend (when comparing same metric) -->
    <div
      class="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-white/[0.06]"
    >
      <div class="flex items-center gap-2">
        <div
          class="h-6 w-6 rounded-lg bg-white/[0.08] flex items-center justify-center text-white/85"
        >
          {#if isHeatmapMatrix}
            <Grid3x3 class="w-3.5 h-3.5" />
          {:else if isTimeSeries}
            <TrendingUp class="w-3.5 h-3.5" />
          {:else}
            <BarChart3 class="w-3.5 h-3.5" />
          {/if}
        </div>
        <span class="text-xs font-semibold text-zinc-200">
          {isHeatmapMatrix
            ? `${parsedTable.headers[0] || "Matrix"} · Heatmap`
            : hasDifferentMetrics
              ? activeSeries[0]?.name || "Metric"
              : `${parsedTable.headers[0]} · Comparison`}
        </span>
      </div>

      {#if isHeatmapMatrix && heatmapGrid}
        <div class="flex items-center gap-2 text-[10px] text-zinc-400">
          <span class="inline-flex items-center gap-1">
            <span class="h-2 w-2 rounded-sm bg-[#30D158]/60"></span>{heatmapGrid.isCorrelation
              ? "Low"
              : "Positive"}
          </span>
          {#if heatmapGrid.isCorrelation}
            <span class="inline-flex items-center gap-1">
              <span class="h-2 w-2 rounded-sm bg-[#0A84FF]/60"></span>Hedge (-)
            </span>
          {/if}
          <span class="inline-flex items-center gap-1">
            <span class="h-2 w-2 rounded-sm bg-[#FF453A]/60"></span>{heatmapGrid.isCorrelation
              ? "High"
              : "Negative"}
          </span>
        </div>
      {:else if hasDifferentMetrics}
        <div class="flex items-center gap-1 flex-wrap text-[11px]">
          {#each allSeries as s (s.colIdx)}
            <button
              type="button"
              onclick={() => (selectedColIdx = s.colIdx)}
              class="px-2 py-0.5 rounded-md transition-all cursor-pointer {selectedColIdx ===
              s.colIdx
                ? 'bg-white/[0.14] text-white font-semibold'
                : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200'}"
            >
              {s.name}
            </button>
          {/each}
        </div>
      {/if}
    </div>

    {#if !isHeatmapMatrix && !hasDifferentMetrics && activeSeries.length > 1}
      <div class="flex items-center gap-x-4 gap-y-1.5 flex-wrap text-[11px] px-0.5">
        {#each activeSeries as s (s.colIdx)}
          <span class="inline-flex items-center gap-1.5 text-zinc-300 max-w-[220px]">
            <span class="h-2 w-2 rounded-full shrink-0" style="background-color: {s.color};"></span>
            <span class="truncate">{s.name}</span>
          </span>
        {/each}
      </div>
    {/if}

    {#if isHeatmapMatrix && heatmapGrid}
      <!-- Heatmap / Matrix Grid -->
      <div class="w-full overflow-x-auto">
        <div
          class="grid gap-1 text-[11px] min-w-[320px]"
          style="grid-template-columns: minmax(76px, 1.2fr) repeat({heatmapGrid.cols
            .length}, minmax(44px, 1fr));"
        >
          <div class="px-1.5 py-1 text-[10px] font-medium text-zinc-500 uppercase truncate">
            {parsedTable.headers[0]}
          </div>
          {#each heatmapGrid.cols as col (col.name)}
            <div class="px-1 py-1 text-center text-[10px] font-semibold text-zinc-300 truncate">
              {col.name}
            </div>
          {/each}

          {#each heatmapGrid.matrixRows as mr (mr.rowLabel)}
            <div
              class="px-1.5 py-1.5 text-[10.5px] font-medium text-zinc-200 truncate flex items-center"
            >
              {mr.rowLabel}
            </div>
            {#each mr.cells as cell (cell.colName)}
              <div
                title="{mr.rowLabel} × {cell.colName}: {cell.raw}"
                class="rounded-md px-1 py-1.5 text-center tabular-nums text-[10.5px] font-semibold text-zinc-100 border border-white/[0.06]"
                style="background-color: {cell.bg};"
              >
                {cell.raw}
              </div>
            {/each}
          {/each}
        </div>
      </div>
    {:else if isTimeSeries && lineChart}
      <!-- Multi-Series Line Chart (aspect-preserving, zero overflow) -->
      <svg
        viewBox="0 0 {lineChart.width} {lineChart.height}"
        class="w-full h-auto max-h-52"
        role="img"
        aria-label="Line chart"
      >
        {#each [0, 0.5, 1] as frac (frac)}
          {@const y = lineChart.padY + (lineChart.height - lineChart.padY * 2) * frac}
          {@const labelVal = lineChart.max - (lineChart.max - lineChart.min) * frac}
          <line
            x1={lineChart.padX}
            y1={y}
            x2={lineChart.width - lineChart.padX}
            y2={y}
            stroke="rgba(255,255,255,0.06)"
            stroke-dasharray="3,3"
          />
          <text
            x={lineChart.padX - 6}
            y={y + 3}
            text-anchor="end"
            fill="#a1a1aa"
            font-size="9.5"
            class="tabular-nums"
          >
            {labelVal.toFixed(1)}
          </text>
        {/each}

        {#each lineChart.lines as line, lIdx (`${line.color}-${lIdx}`)}
          <path
            d={line.path}
            fill="none"
            stroke={line.color}
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          {#each line.pts as p, pIdx (`${p.label}-${pIdx}`)}
            <circle cx={p.x} cy={p.y} r="3" fill={line.color} stroke="#161616" stroke-width="1.5" />
          {/each}
        {/each}

        {#if lineChart.lines[0]}
          {#each lineChart.lines[0].pts as p, idx (`${p.label}-${idx}`)}
            {#if lineChart.labels.length <= 8 || idx === 0 || idx === lineChart.labels.length - 1 || idx % Math.ceil(lineChart.labels.length / 6) === 0}
              <text
                x={p.x}
                y={lineChart.height - 4}
                text-anchor="middle"
                fill="#71717a"
                font-size="9"
              >
                {p.label.slice(0, 10)}
              </text>
            {/if}
          {/each}
        {/if}
      </svg>
    {:else if columnChart}
      <!-- Compact Vertical Grouped Column Chart (aspect-preserving, zero overflow) -->
      <svg
        viewBox="0 0 {columnChart.width} {columnChart.height}"
        class="w-full h-auto max-h-56"
        role="img"
        aria-label="Column comparison chart"
      >
        {#each [0, 0.5, 1] as frac (frac)}
          {@const y = columnChart.padTop + columnChart.innerH * frac}
          {@const labelVal = columnChart.maxVal - (columnChart.maxVal - columnChart.minVal) * frac}
          <line
            x1={columnChart.padX}
            y1={y}
            x2={columnChart.width - columnChart.padX}
            y2={y}
            stroke="rgba(255,255,255,0.06)"
            stroke-dasharray="3,3"
          />
          <text
            x={columnChart.padX - 6}
            y={y + 3}
            text-anchor="end"
            fill="#a1a1aa"
            font-size="9.5"
            class="tabular-nums"
          >
            {labelVal.toFixed(1)}
          </text>
        {/each}

        {#if columnChart.minVal < 0}
          <line
            x1={columnChart.padX}
            y1={columnChart.zeroY}
            x2={columnChart.width - columnChart.padX}
            y2={columnChart.zeroY}
            stroke="rgba(255,255,255,0.18)"
          />
        {/if}

        {#each columnChart.groups as g, gIdx (`${g.label}-${gIdx}`)}
          {#each g.bars as b, bIdx (`${b.x}-${bIdx}`)}
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="2.5" fill={b.color} opacity="0.9">
              <title>{g.label}: {b.formatted}</title>
            </rect>
            {#if activeSeries.length === 1 && columnChart.groups.length <= 6}
              <text
                x={b.x + b.w / 2}
                y={Math.max(12, b.y - 5)}
                text-anchor="middle"
                fill="#d4d4d8"
                font-size="8.5"
                class="tabular-nums"
              >
                {b.formatted.slice(0, 12)}
              </text>
            {/if}
          {/each}
          {#if columnChart.rotateLabels}
            <text
              x={g.centerX}
              y={columnChart.height - columnChart.padBottom + 14}
              text-anchor="end"
              transform="rotate(-24 {g.centerX} {columnChart.height - columnChart.padBottom + 14})"
              fill="#a1a1aa"
              font-size="8.5"
            >
              {g.label}
            </text>
          {:else}
            <text
              x={g.centerX}
              y={columnChart.height - 8}
              text-anchor="middle"
              fill="#a1a1aa"
              font-size="9"
            >
              {g.label}
            </text>
          {/if}
        {/each}
      </svg>
    {/if}
  </div>
{/if}
