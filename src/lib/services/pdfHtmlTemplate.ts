import { marked } from "marked";
import type { ExecutiveReportOptions } from "./pdfExportService";

/**
 * Generates an executive A4-optimized fiduciary report in HTML.
 */
export function generateExecutiveReportHtml(options: ExecutiveReportOptions): string {
  const dateStr = new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
  const timeStr = new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const cleanedRawMarkdown = options.rawMarkdown
    ? options.rawMarkdown
        .replace(/```staggi-(?:lookthrough|frontier|trade-perf)[\s\S]*?```/gi, "")
        .replace(/\\(\$)/g, "$1")
    : "";
  const parsedBody = cleanedRawMarkdown
    ? marked.parse(cleanedRawMarkdown)
    : options.summary
      ? marked.parse(options.summary)
      : "";

  const metricsHtml =
    options.metrics && options.metrics.length > 0
      ? `
      <div class="metrics-grid">
        ${options.metrics
          .map(
            (m) => `
          <div class="metric-card">
            <div class="metric-label">${m.label}</div>
            <div class="metric-value ${m.isPositive === true ? "positive" : m.isPositive === false ? "negative" : ""}">
              ${m.value}
            </div>
            ${m.badge ? `<div class="metric-badge">${m.badge}</div>` : ""}
          </div>
        `
          )
          .join("")}
      </div>
    `
      : "";

  const chartSection = options.chartSvg
    ? `
      <div class="section-card chart-section">
        <div class="section-header">Telemetry & Executive Chart</div>
        <div class="chart-wrapper">
          ${options.chartSvg}
        </div>
      </div>
    `
    : "";

  const verdictSection = options.verdict
    ? `
      <div class="verdict-banner">
        <strong>Fiduciary Verdict:</strong> ${options.verdict}
      </div>
    `
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${options.title} • Staggi Wealth Management</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 12mm 14mm 12mm 14mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: #ffffff;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11pt;
      line-height: 1.5;
    }
    .report-sheet {
      max-width: 800px;
      margin: 0 auto;
      padding: 10px 0;
    }
    .top-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .brand-title {
      font-size: 16pt;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .brand-title span {
      color: #059669;
    }
    .brand-subtitle {
      font-size: 8pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64748b;
      margin-top: 2px;
    }
    .header-meta {
      text-align: right;
      font-size: 8.5pt;
      color: #475569;
    }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 10px;
      margin-bottom: 16px;
    }
    .metric-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px;
    }
    .metric-label {
      font-size: 7.5pt;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748b;
    }
    .metric-value {
      font-size: 13pt;
      font-weight: 800;
      color: #0f172a;
    }
    .metric-value.positive { color: #059669; }
    .metric-value.negative { color: #dc2626; }
    .verdict-banner {
      background-color: #ecfdf5;
      border-left: 4px solid #059669;
      padding: 10px 14px;
      font-size: 9pt;
      color: #065f46;
      border-radius: 4px;
      margin-bottom: 16px;
    }
    .content-body {
      font-size: 9pt;
      line-height: 1.6;
      color: #334155;
    }
    .content-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
      font-size: 8.5pt;
    }
    .content-body th {
      background-color: #f1f5f9;
      font-weight: 700;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
    }
    .content-body td {
      border: 1px solid #e2e8f0;
      padding: 5px 8px;
      color: #334155;
    }
    .content-body tr:nth-child(even) {
      background-color: #f8fafc;
    }
    .footer-disclaimer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #cbd5e1;
      font-size: 7pt;
      color: #94a3b8;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
  </style>
</head>
<body>
  <div class="report-sheet">
    <div class="top-header">
      <div>
        <div class="brand-title">STAGGI<span>.</span></div>
        <div class="brand-subtitle">Global Fiduciary Wealth Management • Executive Factsheet</div>
      </div>
      <div class="header-meta">
        <div><strong>Date:</strong> ${dateStr} at ${timeStr}</div>
        ${options.clientName ? `<div><strong>Client:</strong> ${options.clientName}</div>` : ""}
        ${options.auditedSource ? `<div>${options.auditedSource}</div>` : "<div>Fiduciary Audit</div>"}
      </div>
    </div>

    <h1>${options.title}</h1>
    ${options.subtitle ? `<p style="color: #64748b; margin-top: -6px;">${options.subtitle}</p>` : ""}

    ${verdictSection}
    ${metricsHtml}
    ${chartSection}

    <div class="content-body">
      ${parsedBody}
      ${options.tableHtml || ""}
    </div>

    <div class="footer-disclaimer">
      <div style="max-width: 550px;">
        <strong>Notice:</strong> Document generated by Staggi Wealth Management. Past performance does not guarantee future results.
      </div>
      <div>
        <strong>Staggi Fiduciary Committee</strong>
      </div>
    </div>
  </div>
</body>
</html>`;
}
