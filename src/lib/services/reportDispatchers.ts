import { toastStore } from "./toastService.svelte";
import { resolveCommunicationLanguage } from "./languageDetect";
import { formatMarkdownForMessaging } from "./plainTextEmailFormatter";
import { buildInstitutionalEmailHtml, copyRichEmailToClipboard } from "./institutionalEmailHtml";
import { generateExecutiveReportHtml } from "./pdfHtmlTemplate";
import { generateVectorPdf } from "./pdfExportService";
import type { ClientEmailOptions, ExecutiveReportOptions } from "./pdfPrimitives";

export async function exportReportAsPdf(options: ExecutiveReportOptions): Promise<void> {
  try {
    toastStore.showToast("Generating institutional fiduciary PDF...", "info");

    const pdfBytes = generateVectorPdf(options);
    const cleanTitle = (options.ticker || options.title || "Fiduciary_Report").replace(
      /[^a-zA-Z0-9_-]/g,
      "_"
    );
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
        toastStore.showToast(
          "Fiduciary PDF report saved to Downloads and opened in viewer!",
          "success"
        );
        return;
      }
    } catch (tauriErr) {
      console.warn(
        "[PDFExport] Native Tauri invoke unavailable, falling back to browser download:",
        tauriErr
      );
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
    const cleanTitle = (options.ticker || options.title || "Report").replace(
      /[^a-zA-Z0-9_-]/g,
      "_"
    );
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
  const lang = resolveCommunicationLanguage({
    contextText: `${options.subject || ""} ${options.summary || ""}`,
  });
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
  const dateStr = new Date().toLocaleDateString(locale, {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });

  let metricsText = "";
  if (options.metrics && options.metrics.length > 0) {
    const metricsHeader =
      lang === "pt"
        ? "INDICADORES-CHAVE:"
        : lang === "es"
          ? "INDICADORES CLAVE:"
          : "KEY INDICATORS:";
    metricsText =
      `\n${metricsHeader}\n` +
      options.metrics.map((m) => `• ${m.label}: ${m.value}`).join("\n") +
      "\n";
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
