import {
  InstitutionalPdfBuilder,
  parseTableRows,
  type ExecutiveReportOptions,
} from "./pdfPrimitives";

export interface PdfSectionLabels {
  monthlyTitle: string;
  narrativeTitle: string;
  memoTitle: string;
  months: string[];
}

export function renderMonthlyReturnsSection(
  pdf: InstitutionalPdfBuilder,
  monthlyReturns: NonNullable<ExecutiveReportOptions["monthlyReturns"]>,
  startX: number,
  contentWidth: number,
  labels: PdfSectionLabels,
  drawContinuationHeader: (sectionName: string) => void
): void {
  if (monthlyReturns.length === 0) return;

  const neededH = 32 + monthlyReturns.length * 17;
  pdf.ensureSpace(neededH, () => drawContinuationHeader(labels.monthlyTitle));
  let y = pdf.getY();

  pdf.drawText(labels.monthlyTitle, startX, y, {
    font: "/F2",
    size: 8.5,
    colorRgb: [0.04, 0.08, 0.16],
  });
  y -= 8;

  const mColW = [96, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 97.89];
  const mHeaderH = 16;
  pdf.drawRect(startX, y - mHeaderH, contentWidth, mHeaderH, [0.05, 0.09, 0.18]);
  let mx = startX;
  for (let c = 0; c < labels.months.length; c++) {
    pdf.drawText(labels.months[c], mx + 5, y - 11, { font: "/F2", size: 6.5, colorRgb: [1, 1, 1] });
    mx += mColW[c];
  }
  y -= mHeaderH;

  for (const row of monthlyReturns) {
    const rH = 17;
    pdf.drawRect(startX, y - rH, contentWidth, rH, [1, 1, 1], [0.88, 0.9, 0.94], 0.3);
    let rx = startX;
    pdf.drawText(row.name.slice(0, 18), rx + 5, y - 11, {
      font: "/F2",
      size: 6.8,
      colorRgb: [0.08, 0.12, 0.22],
    });
    rx += mColW[0];

    for (let i = 0; i < 12; i++) {
      const val = row.months[i];
      if (val !== undefined && Number.isFinite(val)) {
        const cellBg: [number, number, number] = val >= 0 ? [0.92, 0.98, 0.95] : [0.99, 0.93, 0.93];
        const cellFg: [number, number, number] = val >= 0 ? [0.02, 0.52, 0.36] : [0.78, 0.15, 0.15];
        pdf.drawRect(rx + 1, y - rH + 1, mColW[i + 1] - 2, rH - 2, cellBg);
        pdf.drawText(`${val >= 0 ? "+" : ""}${val.toFixed(1)}%`, rx + 6, y - 11, {
          font: "/F2",
          size: 6.5,
          colorRgb: cellFg,
        });
      } else {
        pdf.drawText("—", rx + 14, y - 11, {
          font: "/F1",
          size: 6.5,
          colorRgb: [0.5, 0.55, 0.62],
        });
      }
      rx += mColW[i + 1];
    }

    const ytd =
      row.ytd !== undefined
        ? row.ytd
        : (row.months.reduce((acc, r) => acc * (1 + (Number.isFinite(r) ? r : 0) / 100), 1) - 1) *
          100;
    pdf.drawRect(rx + 1, y - rH + 1, mColW[13] - 2, rH - 2, [0.06, 0.11, 0.22]);
    pdf.drawText(`${ytd >= 0 ? "+" : ""}${ytd.toFixed(2)}%`, rx + 12, y - 11, {
      font: "/F2",
      size: 7,
      colorRgb: [0.3, 0.92, 0.72],
    });
    y -= rH;
  }
  pdf.setY(y - 14);
}

export function renderMarkdownAndMemoSections(
  pdf: InstitutionalPdfBuilder,
  options: ExecutiveReportOptions,
  hasStructuredAllocations: boolean,
  startX: number,
  contentWidth: number,
  labels: Pick<PdfSectionLabels, "narrativeTitle" | "memoTitle">,
  drawContinuationHeader: (sectionName: string) => void
): void {
  const cleanSourceText = (options.rawMarkdown || options.summary || "")
    .replace(/```staggi-(?:lookthrough|frontier|trade-perf|actions)[\s\S]*?```/gi, "")
    .replace(/```json\s*\[\s*\{[\s\S]*?"label"[\s\S]*?"prompt"[\s\S]*?\}\s*\]\s*```/gi, "");

  let y: number;
  const tableRows = parseTableRows(cleanSourceText);
  if (!hasStructuredAllocations && tableRows.length > 1) {
    const numCols = tableRows[0].length;
    const colW = contentWidth / numCols;
    const rowH = 17;

    pdf.ensureSpace(rowH * 2 + 12, () => drawContinuationHeader(options.title));
    y = pdf.getY();

    pdf.drawRect(startX, y - rowH, contentWidth, rowH, [0.05, 0.09, 0.18]);
    for (let c = 0; c < numCols; c++) {
      pdf.drawText(
        (tableRows[0][c] || "").slice(0, Math.floor(colW / 4.5)),
        startX + c * colW + 6,
        y - 12,
        { font: "/F2", size: 7, colorRgb: [0.92, 0.95, 1] }
      );
    }
    pdf.setY(y - rowH);

    for (let r = 1; r < tableRows.length; r++) {
      pdf.ensureSpace(rowH + 6, () => drawContinuationHeader(options.title));
      y = pdf.getY();
      pdf.drawRect(
        startX,
        y - rowH,
        contentWidth,
        rowH,
        r % 2 === 0 ? [0.98, 0.99, 1] : [1, 1, 1],
        [0.88, 0.9, 0.94],
        0.3
      );
      for (let c = 0; c < numCols; c++) {
        pdf.drawText(
          (tableRows[r][c] || "").slice(0, Math.floor(colW / 4.2)),
          startX + c * colW + 6,
          y - 12,
          { font: "/F1", size: 7, colorRgb: [0.15, 0.2, 0.3] }
        );
      }
      pdf.setY(y - rowH);
    }
    pdf.setY(pdf.getY() - 14);
  }

  const narrativeLines = cleanSourceText
    .replace(/```[\s\S]*?```/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !(l.startsWith("|") && l.endsWith("|")));

  if (narrativeLines.length > 0) {
    pdf.ensureSpace(34, () => drawContinuationHeader(labels.narrativeTitle));
    y = pdf.getY();
    pdf.drawText(labels.narrativeTitle, startX, y, {
      font: "/F2",
      size: 9,
      colorRgb: [0.04, 0.08, 0.16],
    });
    y -= 8;
    pdf.drawLine(startX, y, startX + contentWidth, y, [0.85, 0.88, 0.92], 0.75);
    pdf.setY(y - 12);

    for (const rawLine of narrativeLines) {
      const headingMatch = rawLine.match(/^(#{1,4})\s+(.*)$/);
      if (headingMatch) {
        const headingText = headingMatch[2].replace(/[*_`]/g, "").trim();
        pdf.ensureSpace(22, () => drawContinuationHeader(labels.narrativeTitle));
        y = pdf.getY();
        pdf.drawText(headingText, startX, y, {
          font: "/F2",
          size: 8.5,
          colorRgb: [0.05, 0.1, 0.2],
        });
        pdf.setY(y - 13);
        continue;
      }

      const isBullet = /^[-*•]\s+/.test(rawLine);
      const cleanLine = rawLine
        .replace(/^[-*•]\s+/, "")
        .replace(/[*_`]/g, "")
        .trim();
      if (!cleanLine) continue;

      const textToWrap = isBullet ? `• ${cleanLine}` : cleanLine;
      const wrapped = pdf.wrapText(textToWrap, contentWidth - (isBullet ? 12 : 0), 8);
      for (const wLine of wrapped) {
        pdf.ensureSpace(14, () => drawContinuationHeader(labels.narrativeTitle));
        y = pdf.getY();
        pdf.drawText(wLine, startX + (isBullet ? 8 : 0), y, {
          font: "/F1",
          size: 8,
          colorRgb: [0.18, 0.24, 0.34],
        });
        pdf.setY(y - 11);
      }
      pdf.setY(pdf.getY() - 3);
    }
  }

  if (options.memos && options.memos.length > 0) {
    pdf.ensureSpace(44, () => drawContinuationHeader(labels.memoTitle));
    y = pdf.getY();
    pdf.drawText(labels.memoTitle, startX, y, {
      font: "/F2",
      size: 9,
      colorRgb: [0.04, 0.08, 0.16],
    });
    y -= 8;
    pdf.drawLine(startX, y, startX + contentWidth, y, [0.85, 0.88, 0.92], 0.75);
    pdf.setY(y - 12);

    for (const memo of options.memos) {
      const wrapped = pdf.wrapText(memo.desc, contentWidth - 16, 7.5);
      const blockH = wrapped.length * 9.5 + 16;
      pdf.ensureSpace(blockH + 6, () => drawContinuationHeader(labels.memoTitle));
      y = pdf.getY();
      pdf.drawRect(startX, y - blockH + 6, 3, blockH - 6, [0.02, 0.59, 0.41]);
      pdf.drawText(memo.title, startX + 10, y - 6, {
        font: "/F2",
        size: 8,
        colorRgb: [0.06, 0.1, 0.18],
      });
      let my = y - 17;
      for (const line of wrapped) {
        pdf.drawText(line, startX + 10, my, {
          font: "/F1",
          size: 7.5,
          colorRgb: [0.35, 0.42, 0.52],
        });
        my -= 9.5;
      }
      pdf.setY(y - blockH - 6);
    }
  }
}
