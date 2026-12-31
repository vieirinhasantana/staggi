/**
 * Formats Markdown (including tables, headings, quotes, and lists) into clean,
 * executive plain text suitable for Email (mailto) and WhatsApp, stripping
 * internal JSON/chart blocks and never cutting off mid-word.
 */
export function formatMarkdownForMessaging(rawMarkdown: string, maxChars?: number): string {
  if (!rawMarkdown) return "";

  let text = rawMarkdown;

  // 1. Strip internal Staggi widget blocks, raw JSON fences, and audit banners
  text = text.replace(/```staggi-[a-z0-9_-]*[\s\S]*?```/gi, "");
  text = text.replace(/```staggi-[a-z0-9_-]*[\s\S]*$/gi, "");
  text = text.replace(/```json[\s\S]*?```/gi, "");
  text = text.replace(/(?:\n|^)\s*(?:Fonte Auditada|Audited Source):\s*[^\n]+/gi, "");
  text = text.replace(/^Consultando\s+o\s+mcp-[^\n]*\n?/gim, "");
  text = text.replace(/^Acessando\s+o\s+servidor\s+mcp-[^\n]*\n?/gim, "");

  // 2. Convert Markdown tables into clean executive bullet lines
  const lines = text.split("\n");
  const outLines: string[] = [];
  let tableHeaders: string[] = [];
  let inTable = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const isTableRow =
      trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.split("|").length >= 3;

    if (isTableRow) {
      const cells = trimmed
        .split("|")
        .slice(1, -1)
        .map((c) => c.replace(/\*\*/g, "").replace(/`/g, "").trim());

      // Separator row (| --- | :---: |)
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) {
        continue;
      }

      if (!inTable) {
        inTable = true;
        tableHeaders = cells;
        continue;
      }

      if (cells.some((c) => c.length > 0)) {
        const primary = cells[0] || "";
        const details = cells
          .slice(1)
          .map((val, idx) => {
            if (!val) return "";
            const header = tableHeaders[idx + 1];
            return header ? `${header}: ${val}` : val;
          })
          .filter(Boolean)
          .join("  •  ");
        outLines.push(details ? `• ${primary} — ${details}` : `• ${primary}`);
      }
      continue;
    }

    if (inTable) {
      inTable = false;
      tableHeaders = [];
    }

    // 3. Clean headings, blockquotes, lists, links, and inline formatting
    if (/^#{1,3}\s+/.test(trimmed)) {
      const heading = trimmed
        .replace(/^#{1,3}\s+/, "")
        .replace(/\*\*/g, "")
        .trim();
      if (heading) {
        if (outLines.length > 0 && outLines[outLines.length - 1] !== "") {
          outLines.push("");
        }
        outLines.push(heading.toUpperCase());
      }
    } else if (/^>\s*/.test(trimmed)) {
      const quote = trimmed.replace(/^>\s*/, "").replace(/\*\*/g, "").trim();
      if (quote) outLines.push(`▸ ${quote}`);
    } else if (/^[-*]\s+/.test(trimmed)) {
      const item = trimmed.replace(/^[-*]\s+/, "").trim();
      outLines.push(`• ${item}`);
    } else if (/^---+$/.test(trimmed)) {
      outLines.push("");
    } else {
      outLines.push(lines[i]);
    }
  }

  let cleaned = outLines
    .join("\n")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\\+\$/g, "$")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Strip standalone bare JSON dump if the entire cleaned output is raw JSON
  if (
    (cleaned.startsWith("{") && cleaned.endsWith("}")) ||
    (cleaned.startsWith("[") && cleaned.endsWith("]"))
  ) {
    try {
      JSON.parse(cleaned);
      return "";
    } catch {
      // Keep non-JSON text
    }
  }

  if (maxChars && cleaned.length > maxChars) {
    const slice = cleaned.slice(0, maxChars);
    const lastNewline = slice.lastIndexOf("\n");
    const lastPeriod = slice.lastIndexOf(". ");
    const cutAt = Math.max(lastNewline, lastPeriod > 0 ? lastPeriod + 1 : -1);
    cleaned = (
      cutAt > maxChars * 0.5 ? slice.slice(0, cutAt) : slice.replace(/\s+\S*$/, "")
    ).trim();
  }

  return cleaned;
}
