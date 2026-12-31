import { marked } from "marked";
import { toastStore } from "./toastService.svelte";
import { resolveCommunicationLanguage } from "./languageDetect";
import { formatMarkdownForMessaging } from "./plainTextEmailFormatter";
import { buildInstitutionalEmailHtml, copyRichEmailToClipboard } from "./institutionalEmailHtml";
import { parsePortfolioDistribution } from "./parsers/portfolioDistributionParser";
import { parseLookthroughExposure } from "./parsers/lookthroughParser";
import { parseEfficientFrontier } from "./parsers/efficientFrontierParser";
import { parseTradePerformance } from "./parsers/tradePerformanceParser";
import { generateExecutiveReportHtml } from "./pdfHtmlTemplate";

export { generateExecutiveReportHtml };

import {
  DEFAULT_PALETTE,
  InstitutionalPdfBuilder,
  hexToRgb,
  parseTableRows,
  type AllocationItem,
  type ClientEmailOptions,
  type ExecutiveReportOptions,
  type MetricItem,
} from "./pdfPrimitives";
export type { AllocationItem, ClientEmailOptions, ExecutiveReportOptions, MetricItem };

export function generateVectorPdf(options: ExecutiveReportOptions): Uint8Array {
  const pdf = new InstitutionalPdfBuilder();

  const lang = resolveCommunicationLanguage({
    contextText: `${options.title || ""} ${options.subtitle || ""} ${options.summary || ""} ${options.rawMarkdown || ""}`,
  });
  const locale = lang === "pt" ? "pt-BR" : lang === "es" ? "es-ES" : "en-US";
  const t = {
    pt: {
      dateLabel: "DATA",
      clientLabel: "CLIENTE",
      sourceLabel: "FONTE",
      totalAum: "PATRIMÔNIO",
      allocTitle: "COMPOSIÇÃO DA CARTEIRA",
      regionTitle: "DISTRIBUIÇÃO POR REGIÃO",
      currencyTitle: "DISTRIBUIÇÃO POR MOEDA",
      monthlyTitle: "RENTABILIDADE MENSAL",
      classPerfTitle: "PERFORMANCE POR CLASSE DE ATIVO",
      assetPerfTitle: "PERFORMANCE DOS ATIVOS",
      lookthroughTitle: "EXPOSIÇÃO LOOK-THROUGH & ENQUADRAMENTO",
      frontierTitle: "FRONTEIRA EFICIENTE DE MARKOWITZ",
      tradePerfTitle: "ATRIBUIÇÃO DE PERFORMANCE & PROVENTOS",
      tableTitle: "TABELA DE ALOCAÇÃO & MOVIMENTAÇÃO",
      narrativeTitle: "ANÁLISE EXECUTIVA",
      memoTitle: "DIRETRIZES & OBSERVAÇÕES",
      verdictPrefix: "Diretriz",
      colAsset: "ATIVO / CLASSE",
      colCurrent: "ATUAL",
      colTarget: "ALVO",
      colDelta: "DELTA",
      colValue: "VALOR",
      colAction: "AÇÃO",
      totalRow: "TOTAL CONSOLIDADO",
      pageOf: (a: number, b: number) => `Página ${a} de ${b}`,
      months: ["SÉRIE", "JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ", "YTD"],
    },
    es: {
      dateLabel: "FECHA",
      clientLabel: "CLIENTE",
      sourceLabel: "FUENTE",
      totalAum: "PATRIMONIO",
      allocTitle: "COMPOSICIÓN DEL PORTAFOLIO",
      regionTitle: "DISTRIBUCIÓN POR REGIÓN",
      currencyTitle: "DISTRIBUCIÓN POR MONEDA",
      monthlyTitle: "RENTABILIDAD MENSUAL",
      classPerfTitle: "RENDIMIENTO POR CLASE",
      assetPerfTitle: "RENDIMIENTO POR ACTIVO",
      lookthroughTitle: "EXPOSICIÓN LOOK-THROUGH & CUMPLIMIENTO",
      frontierTitle: "FRONTERA EFICIENTE DE MARKOWITZ",
      tradePerfTitle: "ATRIBUCIÓN DE RENDIMIENTO & DIVIDENDOS",
      tableTitle: "TABLA DE ASIGNACIÓN",
      narrativeTitle: "ANÁLISIS EJECUTIVO",
      memoTitle: "DIRECTRICES & OBSERVACIONES",
      verdictPrefix: "Directriz",
      colAsset: "ACTIVO / CLASE",
      colCurrent: "ACTUAL",
      colTarget: "OBJETIVO",
      colDelta: "DELTA",
      colValue: "VALOR",
      colAction: "ACCIÓN",
      totalRow: "TOTAL CONSOLIDADO",
      pageOf: (a: number, b: number) => `Página ${a} de ${b}`,
      months: ["SERIE", "ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC", "YTD"],
    },
    en: {
      dateLabel: "DATE",
      clientLabel: "CLIENT",
      sourceLabel: "SOURCE",
      totalAum: "TOTAL AUM",
      allocTitle: "PORTFOLIO ASSET ALLOCATION",
      regionTitle: "ALLOCATION BY REGION",
      currencyTitle: "ALLOCATION BY CURRENCY",
      monthlyTitle: "MONTHLY RETURNS",
      classPerfTitle: "PERFORMANCE BY ASSET CLASS",
      assetPerfTitle: "INDIVIDUAL ASSET PERFORMANCE",
      lookthroughTitle: "LOOK-THROUGH EXPOSURE & COMPLIANCE",
      frontierTitle: "MARKOWITZ EFFICIENT FRONTIER",
      tradePerfTitle: "TRADE & DIVIDEND PERFORMANCE ATTRIBUTION",
      tableTitle: "ASSET ALLOCATION & MOVEMENT TABLE",
      narrativeTitle: "EXECUTIVE ANALYSIS",
      memoTitle: "GUIDELINES & NOTES",
      verdictPrefix: "Verdict",
      colAsset: "ASSET CLASS / INSTRUMENT",
      colCurrent: "CURRENT",
      colTarget: "TARGET",
      colDelta: "DELTA",
      colValue: "VALUE",
      colAction: "ACTION",
      totalRow: "CONSOLIDATED TOTAL",
      pageOf: (a: number, b: number) => `Page ${a} of ${b}`,
      months: ["SERIES", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC", "YTD"],
    },
  }[lang];

  const dateStr = new Date().toLocaleDateString(locale, {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
  const timeStr = new Date().toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });

  const pageW = 841.89;
  const pageH = 595.28;
  const contentWidth = pdf.getUsableWidth();
  const startX = 36;

  // Parse structured data from rawMarkdown when present (never fabricate missing data)
  const parsedAlloc = options.rawMarkdown ? parsePortfolioDistribution(options.rawMarkdown) : null;
  let allocations: AllocationItem[] = options.allocations || [];
  if (allocations.length === 0 && parsedAlloc) {
    allocations = parsedAlloc.items.map(it => ({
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
      color: it.color,
    }));
  }

  const totalValue = options.totalValue || parsedAlloc?.totalValue;
  const clientName = options.clientName || parsedAlloc?.clientName;
  const isRebalancing = options.isRebalancing ?? parsedAlloc?.isRebalancing ?? false;

  const ltData = options.rawMarkdown ? parseLookthroughExposure(options.rawMarkdown) : null;
  const efData = options.rawMarkdown ? parseEfficientFrontier(options.rawMarkdown) : null;
  const tpData = options.rawMarkdown ? parseTradePerformance(options.rawMarkdown) : null;

  const drawContinuationHeader = (sectionTitle: string) => {
    pdf.drawRect(0, pageH - 42, pageW, 42, [0.027, 0.051, 0.118]);
    pdf.drawRect(0, pageH - 3, pageW, 3, [0.020, 0.720, 0.500]);
    pdf.drawText("STAGGI", startX, pageH - 24, { font: "/F2", size: 11, colorRgb: [1, 1, 1] });
    pdf.drawText(".", startX + 43, pageH - 24, { font: "/F2", size: 11, colorRgb: [0.02, 0.75, 0.5] });
    if (sectionTitle) {
      pdf.drawText(`• ${sectionTitle.slice(0, 72)}`, startX + 60, pageH - 24, {
        font: "/F1",
        size: 8.5,
        colorRgb: [0.65, 0.72, 0.82],
      });
    }
    pdf.drawText(`${t.dateLabel}: ${dateStr}`, pageW - startX - 115, pageH - 24, {
      font: "/F2",
      size: 7.5,
      colorRgb: [0.85, 0.9, 0.95],
    });
    pdf.setY(pageH - 58);
  };

  // =========================================================================
  // PAGE 1 HEADER BANNER
  // =========================================================================
  const headerHeight = 70;
  const headerY = pageH - headerHeight;
  pdf.drawRect(0, headerY, pageW, headerHeight, [0.027, 0.051, 0.118]);
  pdf.drawRect(0, pageH - 3.5, pageW, 3.5, [0.020, 0.720, 0.500]);

  pdf.drawText("STAGGI", startX, headerY + 40, { font: "/F2", size: 20, colorRgb: [1, 1, 1] });
  pdf.drawText(".", startX + 78, headerY + 40, { font: "/F2", size: 20, colorRgb: [0.020, 0.750, 0.500] });
  if (options.auditedSource) {
    pdf.drawText(options.auditedSource.toUpperCase().slice(0, 70), startX, headerY + 20, {
      font: "/F2",
      size: 7.5,
      colorRgb: [0.65, 0.72, 0.82],
    });
  }

  // Metadata Box (only populated with real provided values)
  const metaBoxW = 225;
  const metaBoxX = pageW - startX - metaBoxW;
  pdf.drawRect(metaBoxX, headerY + 10, metaBoxW, 50, [0.06, 0.1, 0.2], [0.15, 0.22, 0.35], 0.5);
  pdf.drawText(`${t.dateLabel}: ${dateStr} ${timeStr}`, metaBoxX + 10, headerY + 44, {
    font: "/F2",
    size: 7.5,
    colorRgb: [0.85, 0.9, 0.98],
  });
  if (clientName) {
    pdf.drawText(`${t.clientLabel}: ${clientName.slice(0, 30)}`, metaBoxX + 10, headerY + 30, {
      font: "/F2",
      size: 7.5,
      colorRgb: [1, 1, 1],
    });
  }
  if (options.ticker) {
    pdf.drawText(`TICKER: ${options.ticker.slice(0, 28)}`, metaBoxX + 10, headerY + 17, {
      font: "/F1",
      size: 7,
      colorRgb: [0.4, 0.8, 0.65],
    });
  } else if (totalValue) {
    pdf.drawText(`${t.totalAum}: ${totalValue.slice(0, 26)}`, metaBoxX + 10, headerY + 17, {
      font: "/F1",
      size: 7,
      colorRgb: [0.4, 0.8, 0.65],
    });
  }

  let y = headerY - 22;

  // Document Title & Subtitle
  pdf.drawText(options.title || "Staggi Report", startX, y, {
    font: "/F2",
    size: 15,
    colorRgb: [0.04, 0.08, 0.16],
  });
  y -= 14;

  if (options.subtitle) {
    pdf.drawText(options.subtitle, startX, y, {
      font: "/F1",
      size: 9,
      colorRgb: [0.35, 0.45, 0.55],
    });
    y -= 12;
  }

  pdf.drawLine(startX, y, startX + contentWidth, y, [0.85, 0.88, 0.92], 0.75);
  y -= 14;
  pdf.setY(y);

  // =========================================================================
  // KPI METRICS STRIP (only if real metrics are provided)
  // =========================================================================
  const kpiMetrics: MetricItem[] = options.metrics && options.metrics.length > 0 ? options.metrics.slice(0, 6) : [];
  if (kpiMetrics.length > 0) {
    const kpiCols = Math.min(kpiMetrics.length, 6);
    const kpiGap = 8;
    const kpiWidth = (contentWidth - kpiGap * (kpiCols - 1)) / kpiCols;
    const kpiHeight = 40;
    pdf.ensureSpace(kpiHeight + 12, () => drawContinuationHeader(options.title));
    y = pdf.getY();

    for (let c = 0; c < kpiCols; c++) {
      const m = kpiMetrics[c];
      const kx = startX + c * (kpiWidth + kpiGap);
      const ky = y - kpiHeight;

      pdf.drawRect(kx, ky, kpiWidth, kpiHeight, [0.975, 0.985, 0.995], [0.82, 0.86, 0.92], 0.5);
      pdf.drawRect(kx, ky + kpiHeight - 2, kpiWidth, 2, [0.02, 0.59, 0.41]);
      pdf.drawText(m.label.toUpperCase().slice(0, 22), kx + 7, ky + kpiHeight - 11, {
        font: "/F2",
        size: 6,
        colorRgb: [0.42, 0.48, 0.58],
      });

      const valColor: [number, number, number] =
        m.isPositive === true
          ? [0.02, 0.59, 0.41]
          : m.isPositive === false
          ? [0.86, 0.15, 0.15]
          : [0.05, 0.08, 0.16];

      pdf.drawText(m.value.slice(0, 20), kx + 7, ky + kpiHeight - 25, {
        font: "/F2",
        size: 9.5,
        colorRgb: valColor,
      });

      if (m.badge) {
        pdf.drawText(m.badge.slice(0, 22), kx + 7, ky + 5, {
          font: "/F1",
          size: 5.8,
          colorRgb: [0.5, 0.58, 0.68],
        });
      }
    }
    y -= kpiHeight + 12;
    pdf.setY(y);
  }

  // =========================================================================
  // VERDICT BANNER (only if explicitly provided)
  // =========================================================================
  const verdictText = options.verdict || ltData?.verdict;
  if (verdictText) {
    const verdictLines = pdf.wrapText(`${t.verdictPrefix}: ${verdictText}`, contentWidth - 28, 8);
    const vBoxH = verdictLines.length * 11 + 12;
    pdf.ensureSpace(vBoxH + 12, () => drawContinuationHeader(options.title));
    y = pdf.getY();

    pdf.drawRect(startX, y - vBoxH, contentWidth, vBoxH, [0.94, 0.985, 0.96], [0.75, 0.9, 0.82], 0.5);
    pdf.drawRect(startX, y - vBoxH, 4, vBoxH, [0.02, 0.59, 0.41]);

    let vy = y - 12;
    for (let i = 0; i < verdictLines.length; i++) {
      pdf.drawText(verdictLines[i], startX + 12, vy, {
        font: i === 0 ? "/F2" : "/F1",
        size: 8,
        colorRgb: [0.02, 0.38, 0.26],
      });
      vy -= 11;
    }
    y -= vBoxH + 14;
    pdf.setY(y);
  }

  // =========================================================================
  // STRATEGIC ASSET ALLOCATION (Ribbon + Donut + Legend) — only if allocations exist
  // =========================================================================
  if (allocations.length > 0) {
    const legendRows = Math.ceil(allocations.length / 2);
    const donutH = Math.max(104, legendRows * 16 + 24);
    pdf.ensureSpace(donutH + 48, () => drawContinuationHeader(t.allocTitle));
    y = pdf.getY();

    pdf.drawText(t.allocTitle, startX, y, { font: "/F2", size: 9, colorRgb: [0.05, 0.08, 0.16] });
    y -= 8;
    pdf.drawLine(startX, y, startX + contentWidth, y, [0.82, 0.86, 0.92], 0.75);
    y -= 12;

    // 0% - 100% Horizontal Allocation Ribbon
    const ribbonH = 12;
    const totalAllocSum = allocations.reduce((acc, it) => acc + (it.percentage || 0), 0) || 100;
    let currRibbonX = startX;
    for (let i = 0; i < allocations.length; i++) {
      const it = allocations[i];
      const sliceW = ((it.percentage || 0) / totalAllocSum) * contentWidth;
      if (sliceW < 0.5) continue;
      const rgb = it.color ? hexToRgb(it.color) : DEFAULT_PALETTE[i % DEFAULT_PALETTE.length];
      pdf.drawRect(currRibbonX, y - ribbonH, sliceW, ribbonH, rgb, [0.95, 0.97, 1], 0.25);
      currRibbonX += sliceW;
    }
    y -= ribbonH + 10;

    // Donut Chart + Legend
    const donutBoxY = y - donutH;
    pdf.drawRect(startX, donutBoxY, contentWidth, donutH, [0.985, 0.99, 1], [0.85, 0.89, 0.94], 0.5);
    pdf.drawDonutChart(
      startX + 74,
      donutBoxY + donutH / 2,
      42,
      25,
      allocations,
      t.totalAum,
      totalValue || "100%"
    );

    const legX1 = startX + 185;
    const legX2 = startX + 475;
    for (let i = 0; i < allocations.length; i++) {
      const it = allocations[i];
      const col = i < legendRows ? 0 : 1;
      const row = i < legendRows ? i : i - legendRows;
      const lx = col === 0 ? legX1 : legX2;
      const ly = donutBoxY + donutH - 18 - row * 16;

      const rgb = it.color ? hexToRgb(it.color) : DEFAULT_PALETTE[i % DEFAULT_PALETTE.length];
      pdf.drawRect(lx, ly, 8, 8, rgb, [0.8, 0.85, 0.9], 0.25);

      const cleanLabel = it.label.length > 32 ? it.label.slice(0, 31) + ".." : it.label;
      pdf.drawText(cleanLabel, lx + 14, ly + 1, { font: "/F1", size: 7.5, colorRgb: [0.15, 0.2, 0.28] });

      const pctStr = it.targetPercentageFormatted || it.percentageFormatted;
      pdf.drawText(pctStr, lx + 205, ly + 1, { font: "/F2", size: 8, colorRgb: [0.05, 0.08, 0.16] });
    }
    y = donutBoxY - 14;
    pdf.setY(y);
  }

  // =========================================================================
  // ALLOCATION & MOVEMENT TABLE — only if allocations exist
  // =========================================================================
  if (allocations.length > 0) {
    const colW = [240, 88, 88, 95, 130, 128.89];
    const thH = 18;
    const rowH = 17;

    const drawTableHeader = () => {
      let curY = pdf.getY();
      pdf.drawText(t.tableTitle, startX, curY, { font: "/F2", size: 9, colorRgb: [0.04, 0.08, 0.16] });
      curY -= 8;
      pdf.drawLine(startX, curY, startX + contentWidth, curY, [0.85, 0.88, 0.92], 0.75);
      curY -= 12;

      pdf.drawRect(startX, curY - thH, contentWidth, thH, [0.05, 0.09, 0.18]);
      const headers = [t.colAsset, t.colCurrent, t.colTarget, t.colDelta, t.colValue, t.colAction];
      let cx = startX;
      for (let c = 0; c < headers.length; c++) {
        pdf.drawText(headers[c], cx + 6, curY - 12, { font: "/F2", size: 6.5, colorRgb: [0.92, 0.95, 1] });
        cx += colW[c];
      }
      pdf.setY(curY - thH);
    };

    pdf.ensureSpace(thH + rowH * 2 + 24, () => drawContinuationHeader(t.tableTitle));
    drawTableHeader();

    for (let r = 0; r < allocations.length; r++) {
      pdf.ensureSpace(rowH + 8, () => {
        drawContinuationHeader(t.tableTitle);
        drawTableHeader();
      });
      y = pdf.getY();
      const it = allocations[r];
      const ry = y - rowH;
      const bg: [number, number, number] = r % 2 === 0 ? [0.985, 0.99, 1] : [1, 1, 1];
      pdf.drawRect(startX, ry, contentWidth, rowH, bg, [0.88, 0.9, 0.94], 0.25);

      let cx = startX;
      const rgb = it.color ? hexToRgb(it.color) : DEFAULT_PALETTE[r % DEFAULT_PALETTE.length];
      pdf.drawRect(cx + 6, ry + 4, 6, 6, rgb);
      pdf.drawText(it.label.slice(0, 38), cx + 16, ry + 5, { font: "/F2", size: 7, colorRgb: [0.08, 0.12, 0.22] });
      cx += colW[0];

      pdf.drawText(
        it.currentPercentageFormatted || (it.currentPercentage !== undefined ? `${it.currentPercentage.toFixed(1)}%` : "—"),
        cx + 6,
        ry + 5,
        { font: "/F1", size: 7, colorRgb: [0.35, 0.42, 0.52] }
      );
      cx += colW[1];

      pdf.drawText(it.targetPercentageFormatted || it.percentageFormatted, cx + 6, ry + 5, {
        font: "/F2",
        size: 7,
        colorRgb: [0.05, 0.08, 0.16],
      });
      cx += colW[2];

      const isPos = it.deltaPercentage !== undefined && it.deltaPercentage > 0;
      const isNeg = it.deltaPercentage !== undefined && it.deltaPercentage < 0;
      const dColor: [number, number, number] = isPos ? [0.02, 0.59, 0.41] : isNeg ? [0.86, 0.15, 0.15] : [0.4, 0.45, 0.55];
      pdf.drawText(it.deltaFormatted || "—", cx + 6, ry + 5, { font: "/F2", size: 7, colorRgb: dColor });
      cx += colW[3];

      pdf.drawText(it.value || "—", cx + 6, ry + 5, { font: "/F1", size: 7, colorRgb: [0.2, 0.28, 0.38] });
      cx += colW[4];

      const act = it.action || (isPos ? "+" : isNeg ? "-" : "—");
      if (it.action || isRebalancing) {
        const actColor: [number, number, number] = isPos ? [0.02, 0.59, 0.41] : isNeg ? [0.86, 0.15, 0.15] : [0.3, 0.35, 0.45];
        const actBg: [number, number, number] = isPos ? [0.92, 0.98, 0.94] : isNeg ? [0.99, 0.93, 0.93] : [0.94, 0.95, 0.97];
        pdf.drawRect(cx + 4, ry + 2.5, 64, 12, actBg, actColor, 0.3);
        pdf.drawText(act.toUpperCase().slice(0, 12), cx + 8, ry + 5.5, { font: "/F2", size: 6, colorRgb: actColor });
      } else {
        pdf.drawText("—", cx + 6, ry + 5, { font: "/F1", size: 7, colorRgb: [0.4, 0.45, 0.55] });
      }

      pdf.setY(ry);
    }

    pdf.ensureSpace(rowH + 14, () => drawContinuationHeader(t.tableTitle));
    y = pdf.getY();
    pdf.drawRect(startX, y - rowH, contentWidth, rowH, [0.92, 0.94, 0.98], [0.75, 0.8, 0.88], 0.5);
    pdf.drawText(t.totalRow, startX + 6, y - 12, { font: "/F2", size: 7.5, colorRgb: [0.05, 0.08, 0.18] });
    pdf.drawText("100.0%", startX + colW[0] + colW[1] + 6, y - 12, { font: "/F2", size: 7.5, colorRgb: [0.02, 0.59, 0.41] });
    if (totalValue) {
      pdf.drawText(totalValue, startX + colW[0] + colW[1] + colW[2] + colW[3] + 6, y - 12, {
        font: "/F2",
        size: 7.5,
        colorRgb: [0.05, 0.08, 0.18],
      });
    }
    pdf.setY(y - rowH - 16);
  }

  // =========================================================================
  // OPTIONAL REGION & CURRENCY ALLOCATIONS (only when real data exists)
  // =========================================================================
  const regionItems: Array<{ label: string; pct: number }> = [];
  const currencyItems: AllocationItem[] = [];

  if (options.regionAllocations && options.regionAllocations.length > 0) {
    options.regionAllocations.forEach(r => {
      if (r.percentage > 0) regionItems.push({ label: r.label, pct: r.percentage });
    });
  }
  if (options.currencyAllocations && options.currencyAllocations.length > 0) {
    options.currencyAllocations.forEach(c => {
      if (c.percentage > 0) {
        currencyItems.push({
          label: c.label,
          percentage: c.percentage,
          percentageFormatted: `${c.percentage.toFixed(1)}%`,
          color: c.color,
        });
      }
    });
  }

  if ((regionItems.length === 0 || currencyItems.length === 0) && options.rawMarkdown) {
    const regMatch = options.rawMarkdown.match(/```staggi-lookthrough\s*([\s\S]*?)```/i);
    if (regMatch) {
      try {
        const ltJson = JSON.parse(regMatch[1].trim());
        if (regionItems.length === 0) {
          const geo = ltJson.effective_allocation_by_geography || ltJson.geography_weights || {};
          for (const [k, v] of Object.entries(geo)) {
            const num = Number(v);
            if (num > 0) regionItems.push({ label: k, pct: num });
          }
        }
        if (currencyItems.length === 0) {
          const cur = ltJson.effective_allocation_by_currency || ltJson.currency_weights || {};
          for (const [k, v] of Object.entries(cur)) {
            const num = Number(v);
            if (num > 0) {
              currencyItems.push({
                label: k,
                percentage: num,
                percentageFormatted: `${num.toFixed(1)}%`,
              });
            }
          }
        }
      } catch {
        // ignore invalid json
      }
    }
  }

  if (regionItems.length > 0 || currencyItems.length > 0) {
    const blockH = 122;
    pdf.ensureSpace(blockH + 16, () => drawContinuationHeader(t.regionTitle));
    y = pdf.getY();
    const blockY = y - blockH;
    const halfW = (contentWidth - 18) / 2;
    const both = regionItems.length > 0 && currencyItems.length > 0;

    if (regionItems.length > 0) {
      const boxW = both ? halfW : contentWidth;
      pdf.drawRect(startX, blockY, boxW, blockH, [0.985, 0.99, 1], [0.85, 0.88, 0.92], 0.5);
      pdf.drawText(t.regionTitle, startX + 10, y - 14, { font: "/F2", size: 8, colorRgb: [0.05, 0.09, 0.18] });
      pdf.drawLine(startX + 10, y - 19, startX + boxW - 10, y - 19, [0.88, 0.9, 0.94], 0.5);

      const maxRegPct = Math.max(10, ...regionItems.map(r => r.pct));
      regionItems.slice(0, 5).forEach((reg, idx) => {
        const ry = y - 34 - idx * 17;
        const barMax = boxW - 175;
        const barW = Math.max(4, (reg.pct / maxRegPct) * barMax);
        const rgb = DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
        pdf.drawText(reg.label.slice(0, 24), startX + 10, ry, { font: "/F1", size: 7.2, colorRgb: [0.15, 0.2, 0.28] });
        pdf.drawRect(startX + 125, ry - 1, barMax, 7, [0.93, 0.95, 0.97]);
        pdf.drawRect(startX + 125, ry - 1, barW, 7, rgb);
        pdf.drawText(`${reg.pct.toFixed(1)}%`, startX + 130 + barMax, ry, { font: "/F2", size: 7.2, colorRgb: [0.05, 0.09, 0.18] });
      });
    }

    if (currencyItems.length > 0) {
      const rx = both ? startX + halfW + 18 : startX;
      const boxW = both ? halfW : contentWidth;
      pdf.drawRect(rx, blockY, boxW, blockH, [0.985, 0.99, 1], [0.85, 0.88, 0.92], 0.5);
      pdf.drawText(t.currencyTitle, rx + 10, y - 14, { font: "/F2", size: 8, colorRgb: [0.05, 0.09, 0.18] });
      pdf.drawLine(rx + 10, y - 19, rx + boxW - 10, y - 19, [0.88, 0.9, 0.94], 0.5);

      pdf.drawDonutChart(rx + 68, blockY + 48, 36, 17, currencyItems, "FX", "100%");
      currencyItems.slice(0, 4).forEach((ci, idx) => {
        const cy = y - 40 - idx * 19;
        const rgb = ci.color ? hexToRgb(ci.color) : DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
        pdf.drawRect(rx + 130, cy, 8, 8, rgb);
        pdf.drawText(ci.label.slice(0, 24), rx + 144, cy + 1, { font: "/F1", size: 7.5, colorRgb: [0.15, 0.2, 0.28] });
        pdf.drawText(ci.percentageFormatted, rx + boxW - 44, cy + 1, { font: "/F2", size: 8, colorRgb: [0.05, 0.09, 0.18] });
      });
    }

    pdf.setY(blockY - 14);
  }

  // =========================================================================
  // OPTIONAL MONTHLY RETURNS TABLE (only when real monthlyReturns provided)
  // =========================================================================
  if (options.monthlyReturns && options.monthlyReturns.length > 0) {
    const neededH = 32 + options.monthlyReturns.length * 17;
    pdf.ensureSpace(neededH, () => drawContinuationHeader(t.monthlyTitle));
    y = pdf.getY();

    pdf.drawText(t.monthlyTitle, startX, y, { font: "/F2", size: 8.5, colorRgb: [0.04, 0.08, 0.16] });
    y -= 8;

    const mColW = [96, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 97.89];
    const mHeaderH = 16;
    pdf.drawRect(startX, y - mHeaderH, contentWidth, mHeaderH, [0.05, 0.09, 0.18]);
    let mx = startX;
    for (let c = 0; c < t.months.length; c++) {
      pdf.drawText(t.months[c], mx + 5, y - 11, { font: "/F2", size: 6.5, colorRgb: [1, 1, 1] });
      mx += mColW[c];
    }
    y -= mHeaderH;

    for (const row of options.monthlyReturns) {
      const rH = 17;
      pdf.drawRect(startX, y - rH, contentWidth, rH, [1, 1, 1], [0.88, 0.9, 0.94], 0.3);
      let rx = startX;
      pdf.drawText(row.name.slice(0, 18), rx + 5, y - 11, { font: "/F2", size: 6.8, colorRgb: [0.08, 0.12, 0.22] });
      rx += mColW[0];

      for (let i = 0; i < 12; i++) {
        const val = row.months[i];
        if (val !== undefined && Number.isFinite(val)) {
          const cellBg: [number, number, number] = val >= 0 ? [0.92, 0.98, 0.95] : [0.99, 0.93, 0.93];
          const cellFg: [number, number, number] = val >= 0 ? [0.02, 0.52, 0.36] : [0.78, 0.15, 0.15];
          pdf.drawRect(rx + 1, y - rH + 1, mColW[i + 1] - 2, rH - 2, cellBg);
          pdf.drawText(`${val >= 0 ? "+" : ""}${val.toFixed(1)}%`, rx + 6, y - 11, { font: "/F2", size: 6.5, colorRgb: cellFg });
        } else {
          pdf.drawText("—", rx + 14, y - 11, { font: "/F1", size: 6.5, colorRgb: [0.5, 0.55, 0.62] });
        }
        rx += mColW[i + 1];
      }

      const ytd =
        row.ytd !== undefined
          ? row.ytd
          : (row.months.reduce((acc, r) => acc * (1 + (Number.isFinite(r) ? r : 0) / 100), 1) - 1) * 100;
      pdf.drawRect(rx + 1, y - rH + 1, mColW[13] - 2, rH - 2, [0.06, 0.11, 0.22]);
      pdf.drawText(`${ytd >= 0 ? "+" : ""}${ytd.toFixed(2)}%`, rx + 12, y - 11, { font: "/F2", size: 7, colorRgb: [0.3, 0.92, 0.72] });
      y -= rH;
    }
    pdf.setY(y - 14);
  }

  // =========================================================================
  // OPTIONAL PERFORMANCE BARS (only when real classPerformance / assetPerformance / parsed returns exist)
  // =========================================================================
  const classPerf = options.classPerformance || [];
  const assetPerf: Array<{ ticker: string; returnPct: number }> = options.assetPerformance
    ? [...options.assetPerformance]
    : [];

  if (assetPerf.length === 0) {
    if (efData && efData.individualAssets.length > 0) {
      efData.individualAssets.slice(0, 6).forEach(a => assetPerf.push({ ticker: a.label, returnPct: a.expectedReturnPct }));
    } else if (tpData && tpData.rows.length > 0) {
      tpData.rows.slice(0, 6).forEach(r => {
        const n = parseFloat(r.totalReturnPct.replace("%", "").replace(",", ".").replace("+", ""));
        if (Number.isFinite(n)) assetPerf.push({ ticker: r.ticker, returnPct: n });
      });
    }
  }

  if (classPerf.length > 0 || assetPerf.length > 0) {
    const perfH = 140;
    pdf.ensureSpace(perfH + 16, () => drawContinuationHeader(t.assetPerfTitle));
    y = pdf.getY();
    const perfY = y - perfH;
    const halfW = (contentWidth - 18) / 2;
    const both = classPerf.length > 0 && assetPerf.length > 0;

    if (classPerf.length > 0) {
      const boxW = both ? halfW : contentWidth;
      pdf.drawRect(startX, perfY, boxW, perfH, [0.985, 0.99, 1], [0.85, 0.88, 0.92], 0.5);
      pdf.drawText(t.classPerfTitle, startX + 10, y - 14, { font: "/F2", size: 8, colorRgb: [0.05, 0.09, 0.18] });
      pdf.drawLine(startX + 10, y - 19, startX + boxW - 10, y - 19, [0.88, 0.9, 0.94], 0.5);

      const maxClsRet = Math.max(10, ...classPerf.map(c => Math.abs(c.returnPct)));
      classPerf.slice(0, 5).forEach((cp, idx) => {
        const cy = y - 36 - idx * 20;
        const barMax = boxW - 175;
        const barW = Math.max(4, (Math.abs(cp.returnPct) / maxClsRet) * barMax);
        const colRgb: [number, number, number] = cp.returnPct >= 0 ? [0.02, 0.62, 0.44] : [0.84, 0.18, 0.18];
        pdf.drawText(cp.label.slice(0, 22), startX + 10, cy, { font: "/F2", size: 7.2, colorRgb: [0.12, 0.17, 0.26] });
        pdf.drawRect(startX + 125, cy - 1, barMax, 8, [0.93, 0.95, 0.97]);
        pdf.drawRect(startX + 125, cy - 1, barW, 8, colRgb);
        pdf.drawText(`${cp.returnPct >= 0 ? "+" : ""}${cp.returnPct.toFixed(1)}%`, startX + 130 + barMax, cy, {
          font: "/F2",
          size: 7.2,
          colorRgb: colRgb,
        });
      });
    }

    if (assetPerf.length > 0) {
      const rx = both ? startX + halfW + 18 : startX;
      const boxW = both ? halfW : contentWidth;
      pdf.drawRect(rx, perfY, boxW, perfH, [0.985, 0.99, 1], [0.85, 0.88, 0.92], 0.5);
      pdf.drawText(t.assetPerfTitle, rx + 10, y - 14, { font: "/F2", size: 8, colorRgb: [0.05, 0.09, 0.18] });
      pdf.drawLine(rx + 10, y - 19, rx + boxW - 10, y - 19, [0.88, 0.9, 0.94], 0.5);

      const maxAssetRet = Math.max(10, ...assetPerf.map(a => Math.abs(a.returnPct)));
      assetPerf.slice(0, 6).forEach((ap, idx) => {
        const ay = y - 35 - idx * 17;
        const barMax = boxW - 140;
        const barW = Math.max(4, (Math.abs(ap.returnPct) / maxAssetRet) * barMax);
        const colRgb: [number, number, number] = ap.returnPct >= 0 ? [0.055, 0.647, 0.914] : [0.84, 0.18, 0.18];
        pdf.drawText(ap.ticker.slice(0, 14), rx + 10, ay, { font: "/F2", size: 7.5, colorRgb: [0.08, 0.12, 0.22] });
        pdf.drawRect(rx + 84, ay - 1, barMax, 7, [0.93, 0.95, 0.97]);
        pdf.drawRect(rx + 84, ay - 1, barW, 7, colRgb);
        pdf.drawText(`${ap.returnPct >= 0 ? "+" : ""}${ap.returnPct.toFixed(1)}%`, rx + 89 + barMax, ay, {
          font: "/F2",
          size: 7.2,
          colorRgb: colRgb,
        });
      });
    }

    pdf.setY(perfY - 14);
  }

  // =========================================================================
  // QUANT ANALYTICS SECTIONS (only when staggi-lookthrough / staggi-frontier / staggi-trade-perf exist)
  // =========================================================================
  if (ltData && ltData.issuers.length > 0) {
    const issList = ltData.issuers.slice(0, 8);
    pdf.ensureSpace(50 + issList.length * 15, () => drawContinuationHeader(t.lookthroughTitle));
    y = pdf.getY();

    pdf.drawText(t.lookthroughTitle, startX, y, { font: "/F2", size: 9, colorRgb: [0.04, 0.08, 0.16] });
    y -= 14;

    const badgeFill: [number, number, number] = ltData.isCompliant ? [0.92, 0.98, 0.95] : [0.99, 0.95, 0.90];
    const badgeStroke: [number, number, number] = ltData.isCompliant ? [0.02, 0.59, 0.41] : [0.85, 0.47, 0.02];
    pdf.drawRect(startX, y - 18, contentWidth, 18, badgeFill, badgeStroke, 0.5);
    pdf.drawText(ltData.mandateStatusLabel.slice(0, 110), startX + 8, y - 12, { font: "/F2", size: 7.5, colorRgb: badgeStroke });
    y -= 26;

    const maxIss = Math.max(10, ...issList.map(i => i.effectivePct));
    for (const iss of issList) {
      const barWMax = 310;
      const dW = (iss.directPct / maxIss) * barWMax;
      const iW = (iss.indirectPct / maxIss) * barWMax;
      pdf.drawText(`${iss.ticker} (${iss.name.slice(0, 20)})`, startX, y - 8, { font: "/F2", size: 7.5, colorRgb: [0.08, 0.12, 0.22] });
      pdf.drawRect(startX + 190, y - 10, barWMax, 8, [0.94, 0.95, 0.97]);
      if (dW > 0.5) pdf.drawRect(startX + 190, y - 10, dW, 8, [0.055, 0.647, 0.914]);
      if (iW > 0.5) pdf.drawRect(startX + 190 + dW, y - 10, iW, 8, [0.545, 0.361, 0.965]);
      pdf.drawText(
        `Dir: ${iss.directPct.toFixed(1)}% + Ind: ${iss.indirectPct.toFixed(1)}% = ${iss.effectivePct.toFixed(1)}%${iss.doubleExposure ? " [OVERLAP]" : ""}`,
        startX + 512,
        y - 8,
        { font: "/F2", size: 7, colorRgb: iss.doubleExposure ? [0.82, 0.38, 0.02] : [0.15, 0.2, 0.3] }
      );
      y -= 15;
    }
    pdf.setY(y - 12);
  }

  if (efData && efData.frontierCurve.length >= 2) {
    const chartH = 115;
    pdf.ensureSpace(chartH + 34, () => drawContinuationHeader(t.frontierTitle));
    y = pdf.getY();

    pdf.drawText(t.frontierTitle, startX, y, { font: "/F2", size: 9, colorRgb: [0.04, 0.08, 0.16] });
    y -= 10;

    const boxY = y - chartH;
    pdf.drawRect(startX, boxY, contentWidth, chartH, [0.985, 0.99, 1], [0.85, 0.88, 0.92], 0.5);
    const pts = [...efData.frontierCurve, efData.minVariancePortfolio, efData.maxSharpePortfolio];
    if (efData.currentPortfolio) pts.push(efData.currentPortfolio);
    const minV = Math.max(0, Math.min(...pts.map(p => p.volatilityPct)) * 0.85);
    const maxV = Math.max(...pts.map(p => p.volatilityPct), minV + 2) * 1.1;
    const minR = Math.min(...pts.map(p => p.expectedReturnPct)) * 0.85;
    const maxR = Math.max(...pts.map(p => p.expectedReturnPct), minR + 2) * 1.12;
    const px = (v: number) => startX + 42 + ((v - minV) / Math.max(maxV - minV, 0.01)) * (contentWidth - 84);
    const py = (r: number) => boxY + 22 + ((r - minR) / Math.max(maxR - minR, 0.01)) * (chartH - 36);

    for (let i = 1; i < efData.frontierCurve.length; i++) {
      const p0 = efData.frontierCurve[i - 1];
      const p1 = efData.frontierCurve[i];
      pdf.drawLine(px(p0.volatilityPct), py(p0.expectedReturnPct), px(p1.volatilityPct), py(p1.expectedReturnPct), [0.02, 0.65, 0.45], 1.6);
    }
    pdf.drawRect(px(efData.minVariancePortfolio.volatilityPct) - 3, py(efData.minVariancePortfolio.expectedReturnPct) - 3, 6, 6, [0.055, 0.647, 0.914]);
    pdf.drawRect(px(efData.maxSharpePortfolio.volatilityPct) - 3.5, py(efData.maxSharpePortfolio.expectedReturnPct) - 3.5, 7, 7, [0.02, 0.65, 0.45]);
    if (efData.currentPortfolio) {
      pdf.drawRect(px(efData.currentPortfolio.volatilityPct) - 3, py(efData.currentPortfolio.expectedReturnPct) - 3, 6, 6, [0.96, 0.62, 0.04]);
    }
    pdf.drawText(
      `Min Vol: ${efData.minVariancePortfolio.expectedReturnPct.toFixed(1)}% / Vol ${efData.minVariancePortfolio.volatilityPct.toFixed(1)}%  |  Max Sharpe: ${efData.maxSharpePortfolio.expectedReturnPct.toFixed(1)}% / Vol ${efData.maxSharpePortfolio.volatilityPct.toFixed(1)}%`,
      startX + 12,
      boxY + 6,
      { font: "/F2", size: 7, colorRgb: [0.15, 0.22, 0.32] }
    );
    pdf.setY(boxY - 14);
  }

  if (tpData) {
    pdf.ensureSpace(64, () => drawContinuationHeader(t.tradePerfTitle));
    y = pdf.getY();

    pdf.drawText(t.tradePerfTitle, startX, y, { font: "/F2", size: 9, colorRgb: [0.04, 0.08, 0.16] });
    y -= 10;

    const kpis = [
      { k: "TOTAL RETURN", v: `${tpData.netTotalGain} (${tpData.netTotalReturnPct})` },
      { k: "REALIZED / OPEN P&L", v: `${tpData.realizedPnl} / ${tpData.unrealizedPnl}` },
      { k: "DIVIDENDS / YoC", v: `${tpData.dividendsTotal} (${tpData.yocPct})` },
      { k: "ANNUALIZED XIRR", v: tpData.xirrPct },
    ];
    const boxW = (contentWidth - 18) / 4;
    kpis.forEach((kp, idx) => {
      const bx = startX + idx * (boxW + 6);
      pdf.drawRect(bx, y - 34, boxW, 34, [0.975, 0.985, 0.995], [0.84, 0.88, 0.93], 0.5);
      pdf.drawText(kp.k, bx + 8, y - 12, { font: "/F2", size: 6.5, colorRgb: [0.4, 0.46, 0.56] });
      pdf.drawText(kp.v.slice(0, 28), bx + 8, y - 26, { font: "/F2", size: 8, colorRgb: [0.05, 0.1, 0.2] });
    });
    pdf.setY(y - 46);
  }

  // =========================================================================
  // MARKDOWN TABLES (when no structured allocations table was already drawn)
  // =========================================================================
  const cleanSourceText = (options.rawMarkdown || options.summary || "")
    .replace(/```staggi-(?:lookthrough|frontier|trade-perf|actions)[\s\S]*?```/gi, "")
    .replace(/```json\s*\[\s*\{[\s\S]*?"label"[\s\S]*?"prompt"[\s\S]*?\}\s*\]\s*```/gi, "");

  const tableRows = parseTableRows(cleanSourceText);
  if (allocations.length === 0 && tableRows.length > 1) {
    const numCols = tableRows[0].length;
    const colW = contentWidth / numCols;
    const rowH = 17;

    pdf.ensureSpace(rowH * 2 + 12, () => drawContinuationHeader(options.title));
    y = pdf.getY();

    pdf.drawRect(startX, y - rowH, contentWidth, rowH, [0.05, 0.09, 0.18]);
    for (let c = 0; c < numCols; c++) {
      pdf.drawText((tableRows[0][c] || "").slice(0, Math.floor(colW / 4.5)), startX + c * colW + 6, y - 12, {
        font: "/F2",
        size: 7,
        colorRgb: [0.92, 0.95, 1],
      });
    }
    pdf.setY(y - rowH);

    for (let r = 1; r < tableRows.length; r++) {
      pdf.ensureSpace(rowH + 6, () => drawContinuationHeader(options.title));
      y = pdf.getY();
      pdf.drawRect(startX, y - rowH, contentWidth, rowH, r % 2 === 0 ? [0.98, 0.99, 1] : [1, 1, 1], [0.88, 0.9, 0.94], 0.3);
      for (let c = 0; c < numCols; c++) {
        pdf.drawText((tableRows[r][c] || "").slice(0, Math.floor(colW / 4.2)), startX + c * colW + 6, y - 12, {
          font: "/F1",
          size: 7,
          colorRgb: [0.15, 0.2, 0.3],
        });
      }
      pdf.setY(y - rowH);
    }
    pdf.setY(pdf.getY() - 14);
  }

  // =========================================================================
  // REAL NARRATIVE CONTENT FROM MARKDOWN / SUMMARY
  // =========================================================================
  const narrativeLines = cleanSourceText
    .replace(/```[\s\S]*?```/g, "")
    .split("\n")
    .map(l => l.trim())
    .filter(l => l.length > 0 && !(l.startsWith("|") && l.endsWith("|")));

  if (narrativeLines.length > 0) {
    pdf.ensureSpace(34, () => drawContinuationHeader(t.narrativeTitle));
    y = pdf.getY();
    pdf.drawText(t.narrativeTitle, startX, y, { font: "/F2", size: 9, colorRgb: [0.04, 0.08, 0.16] });
    y -= 8;
    pdf.drawLine(startX, y, startX + contentWidth, y, [0.85, 0.88, 0.92], 0.75);
    pdf.setY(y - 12);

    for (const rawLine of narrativeLines) {
      const headingMatch = rawLine.match(/^(#{1,4})\s+(.*)$/);
      if (headingMatch) {
        const headingText = headingMatch[2].replace(/[*_`]/g, "").trim();
        pdf.ensureSpace(22, () => drawContinuationHeader(t.narrativeTitle));
        y = pdf.getY();
        pdf.drawText(headingText, startX, y, { font: "/F2", size: 8.5, colorRgb: [0.05, 0.1, 0.2] });
        pdf.setY(y - 13);
        continue;
      }

      const isBullet = /^[-*•]\s+/.test(rawLine);
      const cleanLine = rawLine.replace(/^[-*•]\s+/, "").replace(/[*_`]/g, "").trim();
      if (!cleanLine) continue;

      const textToWrap = isBullet ? `• ${cleanLine}` : cleanLine;
      const wrapped = pdf.wrapText(textToWrap, contentWidth - (isBullet ? 12 : 0), 8);
      for (const wLine of wrapped) {
        pdf.ensureSpace(14, () => drawContinuationHeader(t.narrativeTitle));
        y = pdf.getY();
        pdf.drawText(wLine, startX + (isBullet ? 8 : 0), y, { font: "/F1", size: 8, colorRgb: [0.18, 0.24, 0.34] });
        pdf.setY(y - 11);
      }
      pdf.setY(pdf.getY() - 3);
    }
  }

  // =========================================================================
  // OPTIONAL MEMOS (only if explicitly provided in options.memos)
  // =========================================================================
  if (options.memos && options.memos.length > 0) {
    pdf.ensureSpace(44, () => drawContinuationHeader(t.memoTitle));
    y = pdf.getY();
    pdf.drawText(t.memoTitle, startX, y, { font: "/F2", size: 9, colorRgb: [0.04, 0.08, 0.16] });
    y -= 8;
    pdf.drawLine(startX, y, startX + contentWidth, y, [0.85, 0.88, 0.92], 0.75);
    pdf.setY(y - 12);

    for (const memo of options.memos) {
      const wrapped = pdf.wrapText(memo.desc, contentWidth - 16, 7.5);
      const blockH = wrapped.length * 9.5 + 16;
      pdf.ensureSpace(blockH + 6, () => drawContinuationHeader(t.memoTitle));
      y = pdf.getY();
      pdf.drawRect(startX, y - blockH + 6, 3, blockH - 6, [0.02, 0.59, 0.41]);
      pdf.drawText(memo.title, startX + 10, y - 6, { font: "/F2", size: 8, colorRgb: [0.06, 0.1, 0.18] });
      let my = y - 17;
      for (const line of wrapped) {
        pdf.drawText(line, startX + 10, my, { font: "/F1", size: 7.5, colorRgb: [0.35, 0.42, 0.52] });
        my -= 9.5;
      }
      pdf.setY(y - blockH - 6);
    }
  }

  const footerLabel = options.footerText || options.auditedSource || "Staggi Wealth Intelligence";
  return pdf.build(footerLabel, t.pageOf);
}

/**
 * Exports the executive report as an institutional multinational-grade vector PDF.
 */
export async function exportReportAsPdf(options: ExecutiveReportOptions): Promise<void> {
  try {
    toastStore.showToast("Generating institutional fiduciary PDF...", "info");

    const pdfBytes = generateVectorPdf(options);
    const cleanTitle = (options.ticker || options.title || "Fiduciary_Report")
      .replace(/[^a-zA-Z0-9_-]/g, "_");
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `Staggi_${cleanTitle}_${dateStr}.pdf`;

    let saved = false;

    // 1. Native Tauri Save & Open (macOS Preview / Windows Viewer)
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const savedPath = await invoke<string>("save_and_open_pdf_report", {
        filename,
        bytes: Array.from(pdfBytes),
      });

      if (savedPath) {
        saved = true;
        toastStore.showToast("Fiduciary PDF report saved to Downloads and opened in viewer!", "success");
        return;
      }
    } catch (tauriErr) {
      console.warn("[PDFExport] Native Tauri invoke unavailable, falling back to browser download:", tauriErr);
    }

    // 2. Fallback for Web Browser
    if (!saved) {
      const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      toastStore.showToast("Fiduciary PDF report downloaded successfully!", "success");
    }
  } catch (err) {
    console.error("[PDFExport] Error:", err);
    toastStore.showToast("Error generating PDF report", "error");
  }
}

/**
 * Downloads a standalone executive HTML report file.
 */
export async function downloadExecutiveReportHtml(options: ExecutiveReportOptions): Promise<void> {
  try {
    const html = generateExecutiveReportHtml(options);
    const cleanTitle = (options.ticker || options.title || "Report")
      .replace(/[^a-zA-Z0-9_-]/g, "_");
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `Staggi_${cleanTitle}_${dateStr}.html`;

    let saved = false;

    // 1. Native Tauri Save & Open
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const savedPath = await invoke<string>("save_and_open_html_report", {
        filename,
        htmlContent: html,
      });

      if (savedPath) {
        saved = true;
        toastStore.showToast("HTML report saved to Downloads and opened!", "success");
        return;
      }
    } catch (tauriErr) {
      console.warn("[HTMLExport] Native Tauri invoke fallback:", tauriErr);
    }

    // 2. Fallback for browser
    if (!saved) {
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toastStore.showToast("Executive report downloaded successfully!", "success");
    }
  } catch (err) {
    console.error("[DownloadReport] Error:", err);
    toastStore.showToast("Error downloading report", "error");
  }
}

/**
 * Prepares and opens client email via native mailto / opener.
 */
export async function sendClientEmail(options: ClientEmailOptions): Promise<void> {
  const lang = resolveCommunicationLanguage({ contextText: `${options.subject || ""} ${options.summary || ""}` });
  const clientName =
    options.clientName || (lang === "pt" ? "Cliente" : lang === "es" ? "Cliente" : "Client");
  const title = options.ticker
    ? `${lang === "pt" ? "Análise Executiva" : lang === "es" ? "Análisis Ejecutivo" : "Executive Analysis"} • ${options.ticker}`
    : options.subject ||
      (lang === "pt"
        ? "Relatório Fiduciário de Portfólio"
        : lang === "es"
          ? "Informe Fiduciario de Portafolio"
          : "Fiduciary Wealth Advisory Report");

  const locale = lang === "pt" ? "pt-BR" : lang === "es" ? "es-ES" : "en-US";
  const dateStr = new Date().toLocaleDateString(locale, { month: "short", day: "2-digit", year: "numeric" });

  let metricsText = "";
  if (options.metrics && options.metrics.length > 0) {
    const metricsHeader =
      lang === "pt" ? "INDICADORES-CHAVE:" : lang === "es" ? "INDICADORES CLAVE:" : "KEY INDICATORS:";
    metricsText = `\n${metricsHeader}\n` + options.metrics.map(m => `• ${m.label}: ${m.value}`).join("\n") + "\n";
  }

  const fullSummary = options.summary ? formatMarkdownForMessaging(options.summary) : "";
  const mailtoSummary = options.summary ? formatMarkdownForMessaging(options.summary, 1650) : "";

  const buildBody = (summaryContent: string) => {
    if (lang === "pt") {
      return [
        `Prezado(a) ${clientName},`,
        "",
        `Segue abaixo a análise executiva referente a ${options.ticker || "sua carteira"}:${metricsText}`,
        summaryContent,
        "",
        `Relatório gerado via Staggi Wealth Intelligence em ${dateStr}.`,
        "Permanecemos à disposição para alinhar os próximos passos.",
        "",
        "Atenciosamente,",
        "Staggi Wealth Advisory",
      ]
        .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
        .join("\n");
    }
    if (lang === "es") {
      return [
        `Estimado/a ${clientName},`,
        "",
        `A continuación, compartimos el análisis ejecutivo sobre ${options.ticker || "su portafolio"}:${metricsText}`,
        summaryContent,
        "",
        `Informe generado vía Staggi Wealth Intelligence el ${dateStr}.`,
        "Quedamos a su disposición para revisar los próximos pasos.",
        "",
        "Atentamente,",
        "Staggi Wealth Advisory",
      ]
        .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
        .join("\n");
    }
    return [
      `Dear ${clientName},`,
      "",
      `Please find below the executive summary regarding ${options.ticker || "your portfolio"}:${metricsText}`,
      summaryContent,
      "",
      `Generated via Staggi Wealth Intelligence on ${dateStr}.`,
      "We remain at your disposal for any clarifications or portfolio adjustments.",
      "",
      "Sincerely,",
      "Staggi Wealth Advisory",
    ]
      .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
      .join("\n");
  };

  const fullEmailBody = buildBody(fullSummary);
  const mailtoEmailBody = buildBody(mailtoSummary);

  const htmlEmail = buildInstitutionalEmailHtml({
    lang,
    title,
    clientName,
    markdownBody: `${metricsText ? `${metricsText}\n` : ""}${options.summary || ""}`,
  });

  const subject = `[Staggi Wealth] ${title}`;
  const recipient = options.clientEmail || "";
  const mailtoUrl = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(mailtoEmailBody)}`;

  await copyRichEmailToClipboard(htmlEmail, fullEmailBody);

  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(mailtoUrl);
    toastStore.showToast("Email client opened — HTML template copied (Cmd+V / Ctrl+V)", "success");
  } catch {
    window.open(mailtoUrl, "_blank");
    toastStore.showToast("Institutional HTML email copied to clipboard!", "success");
  }
}
