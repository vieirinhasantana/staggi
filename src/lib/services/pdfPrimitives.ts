export interface MetricItem {
  label: string;
  value: string;
  badge?: string;
  isPositive?: boolean;
}

export interface AllocationItem {
  label: string;
  percentage: number;
  percentageFormatted: string;
  currentPercentage?: number;
  currentPercentageFormatted?: string;
  targetPercentage?: number;
  targetPercentageFormatted?: string;
  deltaPercentage?: number;
  deltaFormatted?: string;
  action?: string;
  value?: string;
  color?: string;
}

export interface ExecutiveReportOptions {
  title: string;
  subtitle?: string;
  ticker?: string;
  clientName?: string;
  auditedSource?: string;
  summary?: string;
  metrics?: MetricItem[];
  allocations?: AllocationItem[];
  totalValue?: string;
  isRebalancing?: boolean;
  chartSvg?: string;
  tableHtml?: string;
  rawMarkdown?: string;
  verdict?: string;
  regionAllocations?: Array<{ label: string; percentage: number }>;
  currencyAllocations?: Array<{ label: string; percentage: number; color?: string }>;
  monthlyReturns?: Array<{ name: string; months: number[]; ytd?: number }>;
  classPerformance?: Array<{ label: string; returnPct: number }>;
  assetPerformance?: Array<{ ticker: string; returnPct: number }>;
  memos?: Array<{ title: string; desc: string }>;
  footerText?: string;
}

export interface ClientEmailOptions {
  clientEmail?: string;
  clientName?: string;
  subject?: string;
  ticker?: string;
  metrics?: MetricItem[];
  summary?: string;
}

/**
 * Escapes characters for PDF WinAnsi / Latin1 string literals.
 */
function encodePdfString(str: string): string {
  let res = "";
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    const char = str[i];
    if (char === "\\") res += "\\\\";
    else if (char === "(") res += "\\(";
    else if (char === ")") res += "\\)";
    else if (char === "\n" || char === "\r") res += " ";
    else if (code >= 32 && code <= 126) res += char;
    else if (char === "•") res += "\\225";
    else if (char === "–") res += "\\226";
    else if (char === "—") res += "\\227";
    else if (char === "“") res += "\\223";
    else if (char === "”") res += "\\224";
    else if (char === "’" || char === "‘") res += "\\222";
    else if (char === "€") res += "\\200";
    else if (code >= 128 && code <= 255) {
      res += "\\" + code.toString(8).padStart(3, "0");
    } else {
      const norm = char.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      res += norm.charCodeAt(0) <= 126 ? norm : "?";
    }
  }
  return res;
}

export function hexToRgb(hex: string): [number, number, number] {
  let clean = hex.replace("#", "").trim();
  if (clean.length === 3)
    clean = clean
      .split("")
      .map((c) => c + c)
      .join("");
  const num = parseInt(clean, 16);
  if (isNaN(num)) return [0.1, 0.5, 0.4];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

export const DEFAULT_PALETTE: [number, number, number][] = [
  [0.063, 0.725, 0.506], // emerald
  [0.055, 0.647, 0.914], // sky
  [0.545, 0.361, 0.965], // violet
  [0.961, 0.62, 0.043], // amber
  [0.078, 0.722, 0.651], // teal
  [0.925, 0.282, 0.6], // pink
  [0.388, 0.4, 0.945], // indigo
  [0.976, 0.451, 0.086], // orange
  [0.024, 0.714, 0.831], // cyan
  [0.659, 0.333, 0.969], // purple
  [0.518, 0.8, 0.086], // lime
  [0.231, 0.51, 0.965], // blue
];

/**
 * Multinational Institutional PDF Document Builder (PDF-1.4 standard).
 */
export class InstitutionalPdfBuilder {
  private pages: string[][] = [[]];
  private currentPage = 0;
  private width = 841.89;
  private height = 595.28;
  private marginLeft = 36;
  private marginRight = 36;
  private contentWidth = 841.89 - 72;
  private currentY: number;

  constructor() {
    this.currentY = this.height - 36;
  }

  private cmd(c: string) {
    this.pages[this.currentPage].push(c);
  }

  public getUsableWidth(): number {
    return this.contentWidth;
  }

  public getY(): number {
    return this.currentY;
  }

  public setY(y: number): void {
    this.currentY = y;
  }

  public ensureSpace(neededHeight: number, onNewPage?: () => void): void {
    if (this.currentY - neededHeight < 55) {
      this.newPage();
      if (onNewPage) {
        onNewPage();
      }
    }
  }

  public newPage(): void {
    this.pages.push([]);
    this.currentPage++;
    this.currentY = this.height - 45;
  }

  public drawRect(
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number],
    lineWidth: number = 0.5
  ): void {
    let s = "q\n";
    if (lineWidth) s += `${lineWidth.toFixed(2)} w\n`;
    if (fillRgb)
      s += `${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg\n`;
    if (strokeRgb)
      s += `${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG\n`;
    s += `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re\n`;
    if (fillRgb && strokeRgb) s += "B\n";
    else if (fillRgb) s += "f\n";
    else if (strokeRgb) s += "S\n";
    s += "Q";
    this.cmd(s);
  }

  public drawLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    strokeRgb: [number, number, number] = [0.8, 0.85, 0.9],
    lineWidth: number = 0.5
  ): void {
    let s = "q\n";
    s += `${lineWidth.toFixed(2)} w\n`;
    s += `${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG\n`;
    s += `${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S\nQ`;
    this.cmd(s);
  }

  public drawText(
    text: string,
    x: number,
    y: number,
    options: {
      font?: "/F1" | "/F2"; // F1 = Helvetica, F2 = Helvetica-Bold
      size?: number;
      colorRgb?: [number, number, number];
    } = {}
  ): void {
    const font = options.font || "/F1";
    const size = options.size || 10;
    const color = options.colorRgb || [0.1, 0.15, 0.2];
    const encoded = encodePdfString(text);

    let s = "BT\n";
    s += `${font} ${size.toFixed(1)} Tf\n`;
    s += `${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} rg\n`;
    s += `${x.toFixed(2)} ${y.toFixed(2)} Td\n`;
    s += `(${encoded}) Tj\nET`;
    this.cmd(s);
  }

  public wrapText(text: string, maxWidth: number, fontSize: number): string[] {
    const avgCharWidth = fontSize * 0.52;
    const maxCharsPerLine = Math.floor(maxWidth / avgCharWidth);
    if (text.length <= maxCharsPerLine) return [text];

    const words = text.split(" ");
    const lines: string[] = [];
    let curLine = "";

    for (const w of words) {
      const test = curLine ? curLine + " " + w : w;
      if (test.length * avgCharWidth > maxWidth) {
        if (curLine) lines.push(curLine);
        curLine = w;
      } else {
        curLine = test;
      }
    }
    if (curLine) lines.push(curLine);
    return lines;
  }

  /**
   * Draws a vector Donut Chart with smooth polygonal slice curves and center AUM label.
   */
  public drawDonutChart(
    cx: number,
    cy: number,
    rOuter: number,
    rInner: number,
    items: AllocationItem[],
    centerLabel1: string = "TOTAL AUM",
    centerLabel2: string = "100%"
  ): void {
    const total = items.reduce((acc, it) => acc + (it.percentage || 0), 0) || 100;
    let currentAngle = -Math.PI / 2; // start at 12 o'clock

    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const slicePct = (item.percentage || 0) / total;
      if (slicePct <= 0.001) continue;

      const sliceAngle = slicePct * 2 * Math.PI;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sliceAngle;
      currentAngle = endAngle;

      const rgb = item.color ? hexToRgb(item.color) : DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
      const steps = Math.max(4, Math.ceil(Math.abs(endAngle - startAngle) / (Math.PI / 16)));
      const outerPoints: { x: number; y: number }[] = [];
      const innerPoints: { x: number; y: number }[] = [];

      for (let s = 0; s <= steps; s++) {
        const a = startAngle + (endAngle - startAngle) * (s / steps);
        outerPoints.push({
          x: cx + rOuter * Math.cos(a),
          y: cy + rOuter * Math.sin(a),
        });
        innerPoints.push({
          x: cx + rInner * Math.cos(a),
          y: cy + rInner * Math.sin(a),
        });
      }

      let cmd = "q\n";
      cmd += `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg\n`;
      cmd += `${outerPoints[0].x.toFixed(2)} ${outerPoints[0].y.toFixed(2)} m\n`;
      for (let i = 1; i < outerPoints.length; i++) {
        cmd += `${outerPoints[i].x.toFixed(2)} ${outerPoints[i].y.toFixed(2)} l\n`;
      }
      for (let i = innerPoints.length - 1; i >= 0; i--) {
        cmd += `${innerPoints[i].x.toFixed(2)} ${innerPoints[i].y.toFixed(2)} l\n`;
      }
      cmd += "h f\nQ";
      this.cmd(cmd);
    }

    // Outer and Inner Subtle Stroke Ring
    this.drawCircleStroke(cx, cy, rOuter, [0.8, 0.85, 0.9], 0.5);
    this.drawCircleStroke(cx, cy, rInner, [0.8, 0.85, 0.9], 0.5);

    // Center Core Labels
    this.drawText(centerLabel1, cx - 28, cy + 4, {
      font: "/F2",
      size: 6.5,
      colorRgb: [0.4, 0.48, 0.58],
    });
    const valText = centerLabel2.length > 12 ? centerLabel2.slice(0, 12) : centerLabel2;
    this.drawText(valText, cx - 28, cy - 8, {
      font: "/F2",
      size: 9.5,
      colorRgb: [0.06, 0.1, 0.18],
    });
  }

  private drawCircleStroke(
    cx: number,
    cy: number,
    r: number,
    strokeRgb: [number, number, number],
    width: number
  ): void {
    const k = 0.55228475 * r;
    let s = "q\n";
    s += `${width.toFixed(2)} w\n`;
    s += `${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG\n`;
    s += `${(cx + r).toFixed(2)} ${cy.toFixed(2)} m\n`;
    s += `${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c\n`;
    s += `${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c\n`;
    s += `${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c\n`;
    s += `${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c\n`;
    s += "S\nQ";
    this.cmd(s);
  }

  public build(
    footerText?: string,
    pageFormat?: (page: number, total: number) => string
  ): Uint8Array {
    const totalPages = this.pages.length;

    // Add institutional footer to every page
    for (let p = 0; p < totalPages; p++) {
      const footerY = 22;
      const separatorY = 32;
      const lineCmd = `q\n0.75 w\n0.8 0.85 0.9 RG\n${this.marginLeft} ${separatorY} m ${this.width - this.marginRight} ${separatorY} l S\nQ`;
      this.pages[p].push(lineCmd);

      const disc = footerText || "STAGGI WEALTH INTELLIGENCE";
      const discEncoded = encodePdfString(disc);
      this.pages[p].push(
        `BT\n/F2 6.5 Tf\n0.45 0.52 0.62 rg\n${this.marginLeft} ${footerY} Td\n(${discEncoded}) Tj\nET`
      );

      const pageText = pageFormat
        ? pageFormat(p + 1, totalPages)
        : `Page ${p + 1} of ${totalPages}`;
      const pageEncoded = encodePdfString(pageText);
      const pageX = this.width - this.marginRight - 72;
      this.pages[p].push(
        `BT\n/F2 7 Tf\n0.35 0.42 0.52 rg\n${pageX} ${footerY} Td\n(${pageEncoded}) Tj\nET`
      );
    }

    const font1Id = 4;
    const font2Id = 5;
    const pageObjIds: { pageId: number; contentId: number; commands: string[] }[] = [];
    let nextId = 6;

    for (let p = 0; p < totalPages; p++) {
      const pageId = nextId++;
      const contentId = nextId++;
      pageObjIds.push({ pageId, contentId, commands: this.pages[p] });
    }

    const catObj = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj";
    const pagesObj = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((p) => `${p.pageId} 0 R`).join(" ")}] /Count ${totalPages} >>\nendobj`;
    const f1Obj = `${font1Id} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj`;
    const f2Obj = `${font2Id} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj`;

    const allObjects: { id: number; str: string }[] = [
      { id: 1, str: catObj },
      { id: 2, str: pagesObj },
      { id: font1Id, str: f1Obj },
      { id: font2Id, str: f2Obj },
    ];

    for (const p of pageObjIds) {
      const streamContent = p.commands.join("\n");
      const streamLen = streamContent.length;
      const contentObj = `${p.contentId} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamContent}\nendstream\nendobj`;
      const pageObj = `${p.pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Contents ${p.contentId} 0 R /Resources << /Font << /F1 ${font1Id} 0 R /F2 ${font2Id} 0 R >> >> >>\nendobj`;
      allObjects.push({ id: p.pageId, str: pageObj });
      allObjects.push({ id: p.contentId, str: contentObj });
    }

    allObjects.sort((a, b) => a.id - b.id);

    let output = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    const offsets: number[] = [];
    const maxId = allObjects[allObjects.length - 1].id;

    for (let i = 1; i <= maxId; i++) {
      const found = allObjects.find((o) => o.id === i);
      if (found) {
        offsets[i] = output.length;
        output += found.str + "\n";
      }
    }

    const startXref = output.length;
    output += `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= maxId; i++) {
      const off = offsets[i] || 0;
      output += String(off).padStart(10, "0") + " 00000 n \n";
    }

    output += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;

    const bytes = new Uint8Array(output.length);
    for (let i = 0; i < output.length; i++) {
      bytes[i] = output.charCodeAt(i) & 0xff;
    }
    return bytes;
  }
}

/**
 * Parses table rows from markdown text.
 */
export function parseTableRows(text: string): string[][] {
  const lines = text.split("\n");
  const rows: string[][] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) continue;
    if (/^\|[\s:-|-]+\|$/.test(trimmed)) continue;

    const cells = trimmed
      .slice(1, -1)
      .split("|")
      .map((c) => c.trim().replace(/[*_`]/g, ""));
    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  return rows;
}

/**
 * Generates a multinational asset manager-grade fiduciary PDF report.
 */
