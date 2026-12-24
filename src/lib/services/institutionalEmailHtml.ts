import { marked } from "marked";
import { sanitizeHtml } from "./markdownRenderer";
import type { ConversationLanguage } from "./languageDetect";

export interface InstitutionalEmailOptions {
  lang: ConversationLanguage;
  title: string;
  subtitle?: string;
  badgeText?: string;
  clientName?: string;
  greetingLine?: string;
  markdownBody: string;
  footerNote?: string;
}

function stripInternalBlocksForEmail(rawMarkdown: string): string {
  return (rawMarkdown || "")
    .replace(/```staggi-[a-z0-9_-]*[\s\S]*?```/gi, "")
    .replace(/```staggi-[a-z0-9_-]*[\s\S]*$/gi, "")
    .replace(/```json[\s\S]*?```/gi, "")
    .replace(/(?:\n|^)\s*(?:Fonte Auditada|Audited Source):\s*[^\n]+/gi, "")
    .replace(/^Consultando\s+o\s+mcp-[^\n]*\n?/gim, "")
    .replace(/^Acessando\s+o\s+servidor\s+mcp-[^\n]*\n?/gim, "")
    .replace(/\\(\$)/g, "$1")
    .trim();
}

/**
 * Builds an institutional Trade-Ideas-style HTML email document from Markdown
 * in the detected conversation language, suitable for rich clipboard paste
 * (Gmail / Apple Mail / Outlook) or HTML preview/dispatch.
 */
export function buildInstitutionalEmailHtml(opts: InstitutionalEmailOptions): string {
  const { lang, title, clientName } = opts;
  const cleanMd = stripInternalBlocksForEmail(opts.markdownBody);
  const renderedBody = sanitizeHtml(marked.parse(cleanMd, { breaks: true, gfm: true }) as string);

  const defaultSubtitle =
    opts.subtitle ||
    (lang === "pt"
      ? "Staggi Wealth Management • Assessoria de Investimentos"
      : lang === "es"
        ? "Staggi Wealth Management • Asesoría de Inversiones"
        : "Staggi Wealth Management • Investment Advisory");

  const defaultBadge =
    opts.badgeText ||
    (lang === "pt"
      ? "Proposta Estratégica"
      : lang === "es"
        ? "Propuesta Estratégica"
        : "Strategic Proposal");

  const greeting =
    opts.greetingLine ||
    (lang === "pt"
      ? `Prezado(a) <strong>${clientName || "Cliente"}</strong>,`
      : lang === "es"
        ? `Estimado/a <strong>${clientName || "Cliente"}</strong>,`
        : `Dear <strong>${clientName || "Client"}</strong>,`);

  const footerNote =
    opts.footerNote ||
    (lang === "pt"
      ? "Este material tem caráter consultivo e foi elaborado com base no perfil de suitability e objetivos do cliente."
      : lang === "es"
        ? "Este material tiene carácter consultivo y fue elaborado según el perfil de suitability y objetivos del cliente."
        : "This material is advisory in nature and prepared in alignment with the client's suitability profile and objectives.");

  const htmlLang = lang === "pt" ? "pt-BR" : lang === "es" ? "es-ES" : "en";

  return `<!DOCTYPE html>
<html lang="${htmlLang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #f4f6f9;
      color: #1e293b;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }
    .container {
      max-width: 660px;
      margin: 24px auto;
      background-color: #ffffff;
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
      border: 1px solid #e2e8f0;
    }
    .header {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      padding: 28px 36px;
      color: #ffffff;
      text-align: left;
    }
    .header .subtitle {
      margin: 0 0 6px 0;
      font-size: 11px;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-weight: 600;
    }
    .header h1 {
      margin: 0;
      font-size: 21px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #ffffff;
    }
    .content {
      padding: 32px 36px;
    }
    .status-badge {
      display: inline-block;
      padding: 5px 12px;
      border-radius: 20px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      background-color: #e0f2fe;
      color: #0369a1;
      margin-bottom: 18px;
    }
    .greeting {
      font-size: 14px;
      line-height: 1.6;
      color: #334155;
      margin: 0 0 18px 0;
    }
    .report-body {
      font-size: 14px;
      line-height: 1.65;
      color: #334155;
    }
    .report-body h1, .report-body h2, .report-body h3 {
      color: #0f172a;
      font-weight: 700;
      margin-top: 22px;
      margin-bottom: 10px;
    }
    .report-body h3 {
      font-size: 14px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 6px;
    }
    .report-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0;
      font-size: 12px;
      border: 1px solid #e2e8f0;
      background-color: #ffffff;
    }
    .report-body th {
      background-color: #0f172a;
      color: #ffffff;
      padding: 10px 12px;
      text-align: left;
      font-weight: 600;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .report-body td {
      padding: 9px 12px;
      border: 1px solid #e2e8f0;
      color: #334155;
      font-size: 12px;
      line-height: 1.4;
    }
    .report-body tr:nth-child(even) td {
      background-color: #f8fafc;
    }
    .report-body blockquote {
      border-left: 4px solid #0284c7;
      background-color: #f0f9ff;
      padding: 12px 16px;
      border-radius: 0 6px 6px 0;
      margin: 16px 0;
      font-size: 13px;
      color: #0369a1;
    }
    .report-body ul, .report-body ol {
      padding-left: 20px;
      margin: 12px 0;
    }
    .report-body li {
      margin-bottom: 6px;
    }
    .footer {
      background-color: #f1f5f9;
      padding: 20px 36px;
      font-size: 12px;
      color: #64748b;
      line-height: 1.5;
      border-top: 1px solid #e2e8f0;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="subtitle">${defaultSubtitle}</div>
      <h1>${title}</h1>
    </div>
    <div class="content">
      <div class="status-badge">${defaultBadge}</div>
      <p class="greeting">${greeting}</p>
      <div class="report-body">${renderedBody}</div>
    </div>
    <div class="footer">
      <strong>Staggi Wealth Advisory</strong><br>
      ${footerNote}
    </div>
  </div>
</body>
</html>`;
}

/**
 * Copies both rich HTML and plain-text representations to the system clipboard
 * so pasting into Gmail / Apple Mail / Outlook preserves full Trade Ideas styling.
 */
export async function copyRichEmailToClipboard(html: string, plainText: string): Promise<void> {
  if (typeof navigator === "undefined" || !navigator.clipboard) return;
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plainText], { type: "text/plain" }),
        }),
      ]);
      return;
    }
  } catch {
    // Fallback to plain text below
  }
  await navigator.clipboard.writeText(plainText).catch(() => {});
}
