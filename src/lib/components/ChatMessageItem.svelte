<script lang="ts">
  import type { ChatMessage } from "$lib/types";
  import {
    AssetQuoteCard,
    CorporateEventsCard,
    ValuationProjectionCard,
    AssetDividendsCard,
    AssetProfileCard,
    PortfolioDistributionCard,
    LookthroughHoldingsCard,
    EfficientFrontierCard,
    TradePerformanceCard,
    GenericTableChart,
  } from "./cards";
  import AnalysisProgressChecklist from "./workspace/AnalysisProgressChecklist.svelte";
  import TodayView from "./workspace/TodayView.svelte";
  import OverviewView from "./workspace/OverviewView.svelte";
  import MarketsView from "./workspace/MarketsView.svelte";
  import PortfoliosView from "./workspace/PortfoliosView.svelte";
  import ResearchView from "./workspace/ResearchView.svelte";
  import { marketWorkspaceService } from "$lib/services/marketWorkspaceService.svelte";
  import { workflowService } from "$lib/services/workflowService.svelte";
  import {
    buildFallbackCtas,
    extractStaggiActionsBlock,
    getAlternatingPhrases,
    type ContextualCta,
  } from "$lib/services/messageActions";
  import { resolveCommunicationLanguage } from "$lib/services/languageDetect";
  import { formatMarkdownForMessaging } from "$lib/services/plainTextEmailFormatter";
  import {
    buildInstitutionalEmailHtml,
    copyRichEmailToClipboard,
  } from "$lib/services/institutionalEmailHtml";
  import type {
    AvailableAction,
    DrawerContext,
    MarketOverviewData,
    StaggiDataMeta,
  } from "$lib/types";
  import {
    parseAssetQuote,
    parseCorporateEvents,
    parseValuationProjection,
    parseAssetDividends,
    parseAssetProfiles,
    parsePortfolioDistribution,
    parseLookthroughExposure,
    parseEfficientFrontier,
    parseTradePerformance,
    detectAuditedSource,
    renderMarkdown,
  } from "$lib/services/formatMessage";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { memoryStore } from "$lib/services/memoryState.svelte";
  import {
    ShieldCheck,
    FileDown,
    Copy,
    Check,
    Paperclip,
    User,
    Zap,
    ArrowUpRight,
    Loader2,
    Pencil,
    X,
    RotateCcw,
    ThumbsUp,
    ThumbsDown,
  } from "@lucide/svelte";
  import { t } from "$lib/i18n";

  interface Props {
    message: ChatMessage;
    onAskPrompt?: (prompt: string) => void;
    onExecuteAction?: (action: AvailableAction, label?: string) => void;
    onEditAndRerun?: (messageId: string, newText: string) => void;
    onFeedback?: (messageId: string, rating: "up" | "down" | null, reason?: string) => void;
  }

  let {
    message,
    onAskPrompt = () => {},
    onExecuteAction = () => {},
    onEditAndRerun,
    onFeedback,
  }: Props = $props();

  let isEditingUserMsg = $state(false);
  let editDraft = $state("");
  let showFeedbackPrompt = $state(false);
  let feedbackReasonDraft = $state("");

  let currentFeedback = $derived((message.metadata?.feedback as "up" | "down" | undefined) ?? null);

  function handleThumbUp() {
    if (!onFeedback) return;
    const next = currentFeedback === "up" ? null : "up";
    showFeedbackPrompt = false;
    onFeedback(message.id, next);
  }

  function handleThumbDown() {
    if (!onFeedback) return;
    if (currentFeedback === "down") {
      showFeedbackPrompt = false;
      onFeedback(message.id, null);
    } else {
      showFeedbackPrompt = true;
      feedbackReasonDraft = "";
      onFeedback(message.id, "down");
    }
  }

  function saveFeedbackRule(reasonText: string) {
    const clean = reasonText.trim();
    if (!clean) {
      showFeedbackPrompt = false;
      return;
    }
    memoryStore.addMemory({
      title: `Response feedback: ${clean.slice(0, 36)}`,
      content: `Avoid this in future responses: ${clean}`,
      category: "formatting",
      tags: ["feedback"],
      pinned: false,
      active: true,
      source: "user",
    });
    onFeedback?.(message.id, "down", clean);
    showFeedbackPrompt = false;
    feedbackReasonDraft = "";
    toastStore.success("Saved to Second Brain", "Future responses will apply this preference.");
  }

  function startEditUserMsg() {
    editDraft = message.text;
    isEditingUserMsg = true;
  }

  function submitEditUserMsg() {
    const trimmed = editDraft.trim();
    if (!trimmed || !onEditAndRerun) return;
    isEditingUserMsg = false;
    onEditAndRerun(message.id, trimmed);
  }

  let inlineOverview = $state<MarketOverviewData | null>(null);
  let inlineMeta = $state<StaggiDataMeta | null>(null);
  let inlineLoading = $state(false);

  $effect(() => {
    if (message.workspaceView && !inlineOverview) {
      inlineLoading = true;
      marketWorkspaceService.getOverview().then((res) => {
        inlineOverview = res.data;
        inlineMeta = res.meta;
        inlineLoading = false;
      });
    }
  });

  function handleInlineDrawerToPrompt(ctx: DrawerContext) {
    if (!ctx) return;
    if (ctx.kind === "asset")
      onAskPrompt(`Analyze ${ctx.symbol} with current price, trend, and key risks.`);
    else if (ctx.kind === "driver")
      onAskPrompt(
        `Explain the macro driver "${ctx.driver.name}" and how it affects client portfolios.`
      );
    else if (ctx.kind === "story")
      onAskPrompt(
        `Summarize the news story "${ctx.story.headline}" and which assets may be impacted.`
      );
    else if (ctx.kind === "review")
      onAskPrompt(`Review portfolio ${ctx.review.portfolio_label}: ${ctx.review.reason}`);
    else if (ctx.kind === "portfolio")
      onAskPrompt(
        `Analyze portfolio ${ctx.portfolio.portfolio_label} (${ctx.portfolio.client_label}).`
      );
    else if (ctx.kind === "briefing") onAskPrompt(`Prepare an executive briefing on: ${ctx.title}`);
  }

  let isCopied = $state(false);

  let parsedActionsState = $derived(extractStaggiActionsBlock(message.text || ""));
  let cleanDisplayText = $derived(parsedActionsState.stripped);

  let contextualCtas = $derived.by((): ContextualCta[] => {
    if (message.isLoading || message.isStreaming || cleanDisplayText.length < 40) {
      return [];
    }
    if (parsedActionsState.items.length > 0) {
      return parsedActionsState.items;
    }
    return buildFallbackCtas(cleanDisplayText);
  });

  // Dynamic status cycling (like ChatGPT / Claude)
  let displayStatus = $state("Thinking...");
  let isFading = $state(false);

  $effect(() => {
    if (!message.isLoading) return;

    const phrases = getAlternatingPhrases(message.text || "Thinking...");
    displayStatus = phrases[0] || message.text || "Thinking...";
    let index = 0;

    const timer = setInterval(() => {
      index = (index + 1) % phrases.length;
      isFading = true;
      setTimeout(() => {
        displayStatus = phrases[index];
        isFading = false;
      }, 150);
    }, 1500);

    return () => clearInterval(timer);
  });

  // High-performance lazy derivation: execute expensive regex parsers only when needed
  let isParsable = $derived(
    message.sender === "staggi" && !message.isLoading && !message.isStreaming
  );

  let auditedSource = $derived(
    isParsable ? (message.metadata?.source as string) || detectAuditedSource(message.text) : null
  );

  let assetProfiles = $derived(isParsable ? parseAssetProfiles(message.text) : []);

  let assetDividends = $derived(isParsable ? parseAssetDividends(message.text) : null);

  let valuationProjection = $derived(isParsable ? parseValuationProjection(message.text) : null);

  let assetQuote = $derived(isParsable ? parseAssetQuote(message.text) : null);

  let corporateEvents = $derived(isParsable ? parseCorporateEvents(message.text) : null);

  let portfolioDistribution = $derived(
    isParsable ? parsePortfolioDistribution(message.text) : null
  );

  let lookthroughExposure = $derived(isParsable ? parseLookthroughExposure(message.text) : null);

  let efficientFrontier = $derived(isParsable ? parseEfficientFrontier(message.text) : null);

  let tradePerformance = $derived(isParsable ? parseTradePerformance(message.text) : null);

  let strippedQuantMarkdown = $derived(
    isParsable
      ? cleanDisplayText
          .replace(/```staggi-(?:lookthrough|frontier|trade-perf)[\s\S]*?```/gi, "")
          .trim()
      : ""
  );

  const isReportRequested = $derived(
    message.metadata?.isPdfRequested === true ||
      /\[(?:download_pdf|export_pdf|pdf_ready)\]/i.test(message.text) ||
      /(?:click\s+below\s+to\s+download\s+pdf|clique\s+abaixo\s+para\s+baixar\s+o\s+pdf|pdf\s+report\s+ready\s+for\s+download)/i.test(
        message.text
      )
  );

  async function handleExportPdf() {
    const { exportReportAsPdf } = await import("$lib/services/pdfExportService");
    await exportReportAsPdf({
      title: portfolioDistribution
        ? portfolioDistribution.title
        : "Fiduciary Wealth & Analysis Report",
      subtitle: portfolioDistribution
        ? portfolioDistribution.isRebalancing
          ? "Executive Rebalancing Factsheet: Target Weights & Strategic Asset Allocation"
          : "Portfolio Asset Allocation & Class Distribution Report"
        : "Market Telemetry, Multi-Asset Intelligence & Executive Research",
      clientName: portfolioDistribution?.clientName,
      totalValue: portfolioDistribution?.totalValue,
      isRebalancing: portfolioDistribution?.isRebalancing,
      allocations: portfolioDistribution
        ? portfolioDistribution.items.map((it) => ({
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
          }))
        : undefined,
      auditedSource: auditedSource || "Staggi AI Fiduciary Advisory",
      rawMarkdown: message.text,
      verdict: "Fiduciary analysis compiled according to requested risk and telemetry parameters.",
    });
  }

  function handleCopyText() {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(cleanDisplayText || message.text);
      isCopied = true;
      toastStore.showToast("Copied to clipboard!", "success");
      setTimeout(() => (isCopied = false), 2000);
    }
  }

  function enhanceContactLinks(html: string): string {
    if (!html) return html;
    // Process only text segments outside HTML tags and existing <a> elements
    const parts = html.split(/(<a\b[^>]*>[\s\S]*?<\/a>|<[^>]+>)/gi);
    return parts
      .map((part) => {
        if (!part || part.startsWith("<")) return part;
        let updated = part.replace(
          /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g,
          '<a href="mailto:$1" data-contact-type="email" data-contact-value="$1" title="Open email client with pre-filled proposal" class="text-white underline decoration-white/35 hover:decoration-white underline-offset-2 cursor-pointer">$1</a>'
        );
        updated = updated.replace(
          /(\+?\d{1,3}[\s-]?\(?\d{2}\)?[\s-]?\d{4,5}[-\s]?\d{4})/g,
          (match) => {
            const digits = match.replace(/\D/g, "");
            if (digits.length < 10) return match;
            const waDigits =
              digits.length <= 11 && !digits.startsWith("55") ? `55${digits}` : digits;
            return `<a href="https://wa.me/${waDigits}" data-contact-type="whatsapp" data-contact-value="${waDigits}" title="Chat on WhatsApp" class="text-emerald-300 underline decoration-emerald-400/40 hover:decoration-emerald-300 underline-offset-2 cursor-pointer">${match}</a>`;
          }
        );
        return updated;
      })
      .join("");
  }

  async function openExternalUrl(url: string) {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  function formatCleanEmailBody(rawMarkdown: string): string {
    return formatMarkdownForMessaging(rawMarkdown, 1800);
  }

  function buildLocalizedEmailTemplate(
    lang: "pt" | "en" | "es",
    opts: { clientName?: string; accountCode?: string; opportunity?: string; summary: string }
  ): { subject: string; body: string } {
    const cleanName = opts.clientName ? opts.clientName.split("(")[0].trim() : "";
    const acct = opts.accountCode ? ` (${opts.accountCode.toUpperCase()})` : "";

    if (lang === "pt") {
      const subject = opts.clientName
        ? `Staggi Advisory — ${cleanName}${opts.opportunity ? `: ${opts.opportunity.slice(0, 50)}` : ""}`
        : `Staggi Advisory — Proposta de Portfólio${acct}`;
      const body = [
        `Prezado(a)${cleanName ? ` ${cleanName}` : ""},`,
        "",
        opts.opportunity
          ? `Durante a revisão da sua carteira, identificamos a seguinte oportunidade / ponto de atenção:\n• ${opts.opportunity}`
          : "Segue abaixo a proposta estruturada para a sua carteira:",
        "",
        opts.summary,
        "",
        "Fico à disposição para conversarmos e alinharmos os próximos passos.",
        "",
        "Atenciosamente,",
        "Staggi Wealth Advisory",
      ].join("\n");
      return { subject, body };
    }

    if (lang === "es") {
      const subject = opts.clientName
        ? `Staggi Advisory — ${cleanName}${opts.opportunity ? `: ${opts.opportunity.slice(0, 50)}` : ""}`
        : `Staggi Advisory — Propuesta de Portafolio${acct}`;
      const body = [
        `Estimado/a${cleanName ? ` ${cleanName}` : ""},`,
        "",
        opts.opportunity
          ? `Durante la revisión de su portafolio, identificamos la siguiente oportunidad:\n• ${opts.opportunity}`
          : "A continuación, compartimos la propuesta estructurada para su portafolio:",
        "",
        opts.summary,
        "",
        "Quedo a su disposición para revisar los próximos pasos.",
        "",
        "Atentamente,",
        "Staggi Wealth Advisory",
      ].join("\n");
      return { subject, body };
    }

    const subject = opts.clientName
      ? `Staggi Advisory — ${cleanName}${opts.opportunity ? `: ${opts.opportunity.slice(0, 50)}` : ""}`
      : `Staggi Advisory — Portfolio Proposal${acct}`;
    const body = [
      `Hello${cleanName ? ` ${cleanName}` : ""},`,
      "",
      opts.opportunity
        ? `During our portfolio review, we identified the following opportunity / action item:\n• ${opts.opportunity}`
        : "Please find the structured proposal for your portfolio below:",
      "",
      opts.summary,
      "",
      "Please let me know if you would like to review the next steps together.",
      "",
      "Best regards,",
      "Staggi Wealth Advisory",
    ].join("\n");
    return { subject, body };
  }

  async function handleCtaClick(cta: ContextualCta) {
    const combined = `${cta.label} ${cta.prompt}`;
    const isDirectMailtoLaunch =
      cta.kind === "action" && /\b(abrir.*e-?mail|open.*mail|mailto:)\b/i.test(combined);

    if (isDirectMailtoLaunch) {
      const emailMatch = cleanDisplayText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      const toEmail = emailMatch ? emailMatch[0] : "";
      const accountMatch =
        cleanDisplayText.match(/\bSTG\d{5,}\b/i) || cta.prompt.match(/\bSTG\d{5,}\b/i);
      const lang = resolveCommunicationLanguage({ contextText: cleanDisplayText });
      const { subject, body } = buildLocalizedEmailTemplate(lang, {
        accountCode: accountMatch?.[0],
        summary: formatCleanEmailBody(cleanDisplayText),
      });

      await openExternalUrl(
        `mailto:${toEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
      );
      return;
    }

    onAskPrompt(cta.prompt);
  }

  async function handleMarkdownClick(e: MouseEvent) {
    const target = (e.target as HTMLElement | null)?.closest(
      "a[data-contact-type]"
    ) as HTMLAnchorElement | null;
    if (!target) return;

    e.preventDefault();
    const contactType = target.getAttribute("data-contact-type");
    const contactValue = target.getAttribute("data-contact-value") || "";

    const rowEl = target.closest("tr, li, p");
    let clientLabel = "";
    let opportunityText = "";

    if (rowEl && rowEl.tagName === "TR") {
      const cells = Array.from(rowEl.querySelectorAll("td")).map((td) =>
        (td.textContent || "").replace(/\s+/g, " ").trim()
      );
      if (cells.length > 0) clientLabel = cells[0];
      // Pick the most descriptive opportunity/context cell (excluding the contact cell itself)
      const nonContactCells = cells
        .slice(1)
        .filter((c) => c && !c.includes("@") && !/\d{4,5}[-\s]\d{4}/.test(c));
      opportunityText = nonContactCells[nonContactCells.length - 1] || nonContactCells[0] || "";
    }

    const isTableRowClick = Boolean(rowEl && rowEl.tagName === "TR");
    const rowCells = isTableRowClick
      ? Array.from(rowEl!.querySelectorAll("td")).map((td) =>
          (td.textContent || "").replace(/\s+/g, " ").trim()
        )
      : [];
    const rowPreferredLang = rowCells.find((c) =>
      /^(pt|pt-br|en|en-us|es|portugu[eê]s|english|ingl[eê]s|espa[nñ]ol)$/i.test(c)
    );
    const rowPhone = rowCells.find((c) => /^\+\d{1,3}[\s\d-]+$/.test(c));
    const rowContext = formatMarkdownForMessaging(
      (rowEl?.textContent || "").replace(/\s+/g, " ").trim(),
      320
    );
    const summarySnippet = formatMarkdownForMessaging(cleanDisplayText, 700);

    const lang = resolveCommunicationLanguage({
      preferredLanguage: rowPreferredLang,
      contextText: isTableRowClick ? rowContext || cleanDisplayText : cleanDisplayText,
      phone:
        rowPhone ||
        (contactType === "whatsapp" ? `+${contactValue.replace(/\D/g, "")}` : undefined),
    });
    let url = "";
    if (contactType === "email") {
      const emailSummary = isTableRowClick
        ? rowContext
          ? `${lang === "pt" ? "Referência" : lang === "es" ? "Referencia" : "Reference"}: ${rowContext}`
          : ""
        : rowContext
          ? `${lang === "pt" ? "Referência" : lang === "es" ? "Referencia" : "Reference"}: ${rowContext}`
          : summarySnippet;
      const { subject, body } = buildLocalizedEmailTemplate(lang, {
        clientName: clientLabel || undefined,
        opportunity: opportunityText || undefined,
        summary: emailSummary,
      });
      const richHtml = buildInstitutionalEmailHtml({
        lang,
        title: subject,
        clientName: clientLabel ? clientLabel.split("(")[0].trim() : undefined,
        markdownBody: [
          opportunityText
            ? `### ${lang === "pt" ? "Oportunidade Identificada" : lang === "es" ? "Oportunidad Identificada" : "Identified Opportunity"}\n- ${opportunityText}`
            : "",
          emailSummary,
        ]
          .filter(Boolean)
          .join("\n\n"),
      });
      await copyRichEmailToClipboard(richHtml, body);
      url = `mailto:${contactValue}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    } else if (contactType === "whatsapp") {
      const firstName = clientLabel ? clientLabel.split("(")[0].trim().split(" ")[0] : "";
      const briefSummary = isTableRowClick ? "" : formatMarkdownForMessaging(cleanDisplayText, 240);
      const contextLine = opportunityText
        ? briefSummary && !briefSummary.includes(opportunityText)
          ? `${opportunityText}\n\n${briefSummary}`
          : opportunityText
        : rowContext || briefSummary;

      const waText =
        lang === "pt"
          ? [
              `Olá${firstName ? ` ${firstName}` : ""}! Tudo bem?`,
              contextLine
                ? `Estava revisando sua carteira e preparei um breve resumo:\n${contextLine}`
                : "Estava revisando sua carteira e gostaria de compartilhar uma breve atualização.",
              "Teria alguns minutos hoje para conversarmos?",
            ].join("\n\n")
          : lang === "es"
            ? [
                `¡Hola${firstName ? ` ${firstName}` : ""}! ¿Cómo estás?`,
                contextLine
                  ? `Estaba revisando su portafolio y preparé un breve resumen:\n${contextLine}`
                  : "Estaba revisando su portafolio y me gustaría compartir una breve actualización.",
                "¿Tendría unos minutos hoy para conversar?",
              ].join("\n\n")
            : [
                `Hi${firstName ? ` ${firstName}` : ""}! How are you?`,
                contextLine
                  ? `I was reviewing your portfolio and prepared a brief summary:\n${contextLine}`
                  : "I was reviewing your portfolio and wanted to share a brief update.",
                "Do you have a quick moment to talk today?",
              ].join("\n\n");
      url = `https://wa.me/${contactValue}?text=${encodeURIComponent(waText)}`;
    }

    if (!url) return;
    await openExternalUrl(url);
  }
</script>

<div
  class="group flex flex-col gap-1.5 {message.sender === 'user'
    ? 'items-end'
    : 'items-start'} animate-smooth-enter"
>
  <div class="flex items-center gap-1.5 px-2 text-[11px] text-zinc-400">
    {#if message.sender === "user"}
      <span class="flex items-center gap-1 text-zinc-300 font-medium">
        <User class="w-3 h-3 text-zinc-400" />
        {t("chat.user")}
      </span>
    {:else}
      <span class="flex items-center gap-1.5 text-white font-semibold">
        <img
          src="/favicon.png"
          alt="Staggi"
          class="w-3.5 h-3.5 rounded-full object-cover ring-1 ring-white/30"
        />
        {t("chat.assistant")}
      </span>
    {/if}
    <span>• {message.time}</span>
    {#if message.sender === "user" && onEditAndRerun && !isEditingUserMsg}
      <button
        type="button"
        onclick={startEditUserMsg}
        title="Edit message and rerun"
        class="opacity-0 group-hover:opacity-100 focus:opacity-100 ml-1 p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-all cursor-pointer"
      >
        <Pencil class="w-3 h-3" />
      </button>
    {:else if message.sender !== "user" && !message.isLoading && !message.isStreaming && message.text.trim().length > 0}
      <button
        type="button"
        onclick={handleCopyText}
        title={isCopied ? "Copied!" : "Copy response"}
        class="{isCopied
          ? 'opacity-100 text-emerald-400'
          : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-zinc-400 hover:text-white'} ml-1 p-1 rounded-md hover:bg-white/[0.08] transition-all cursor-pointer"
      >
        {#if isCopied}
          <Check class="w-3 h-3" />
        {:else}
          <Copy class="w-3 h-3" />
        {/if}
      </button>
      {#if onFeedback}
        <button
          type="button"
          onclick={handleThumbUp}
          title="Helpful response"
          class="{currentFeedback === 'up'
            ? 'opacity-100 text-emerald-400'
            : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-zinc-400 hover:text-white'} p-1 rounded-md hover:bg-white/[0.08] transition-all cursor-pointer"
        >
          <ThumbsUp class="w-3 h-3" />
        </button>
        <button
          type="button"
          onclick={handleThumbDown}
          title="Needs improvement"
          class="{currentFeedback === 'down'
            ? 'opacity-100 text-rose-400'
            : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-zinc-400 hover:text-white'} p-1 rounded-md hover:bg-white/[0.08] transition-all cursor-pointer"
        >
          <ThumbsDown class="w-3 h-3" />
        </button>
      {/if}
    {/if}
  </div>

  {#if showFeedbackPrompt && message.sender !== "user"}
    <div
      class="w-full flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#16161b] px-3 py-2 text-[11px]"
    >
      <span class="text-zinc-400 mr-1">Save preference to Second Brain:</span>
      {#each ["Too verbose", "Missing table", "Wrong numbers"] as quickReason}
        <button
          type="button"
          onclick={() => saveFeedbackRule(quickReason)}
          class="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-200 transition-colors cursor-pointer"
        >
          {quickReason}
        </button>
      {/each}
      <input
        type="text"
        bind:value={feedbackReasonDraft}
        placeholder="Or type custom rule..."
        onkeydown={(e) => {
          if (e.key === "Enter" && feedbackReasonDraft.trim())
            saveFeedbackRule(feedbackReasonDraft);
          else if (e.key === "Escape") showFeedbackPrompt = false;
        }}
        class="flex-1 min-w-[140px] bg-black/40 border border-white/[0.1] rounded-md px-2 py-0.5 text-[11px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
      />
      {#if feedbackReasonDraft.trim()}
        <button
          type="button"
          onclick={() => saveFeedbackRule(feedbackReasonDraft)}
          class="px-2 py-0.5 rounded-md bg-white text-black font-semibold hover:bg-zinc-200 cursor-pointer"
        >
          Save
        </button>
      {/if}
      <button
        type="button"
        onclick={() => (showFeedbackPrompt = false)}
        title="Close"
        class="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
      >
        <X class="w-3 h-3" />
      </button>
    </div>
  {/if}

  {#if message.sender === "user"}
    {#if isEditingUserMsg}
      <div
        class="w-full max-w-[85%] rounded-2xl rounded-tr-sm bg-[#18181d] border border-white/25 p-3 space-y-2 shadow-lg"
      >
        <textarea
          bind:value={editDraft}
          rows={3}
          onkeydown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submitEditUserMsg();
            } else if (e.key === "Escape") {
              isEditingUserMsg = false;
            }
          }}
          class="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-white/30 resize-y"
        ></textarea>
        <div class="flex items-center justify-end gap-2">
          <button
            type="button"
            onclick={() => (isEditingUserMsg = false)}
            class="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 text-xs cursor-pointer"
          >
            <X class="w-3 h-3" /> Cancel
          </button>
          <button
            type="button"
            onclick={submitEditUserMsg}
            disabled={!editDraft.trim()}
            class="flex items-center gap-1 px-3 py-1 rounded-lg bg-white text-black hover:bg-zinc-200 disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw class="w-3 h-3" /> Save & Rerun
          </button>
        </div>
      </div>
    {:else}
      <div
        class="max-w-[85%] rounded-2xl rounded-tr-sm bg-white/[0.08] border border-white/[0.12] shadow-[0_2px_10px_rgba(0,0,0,0.25),inset_0_1px_0_0_rgba(255,255,255,0.08)] text-zinc-100 px-4 py-2.5 text-sm backdrop-blur-xl leading-relaxed select-text space-y-2"
      >
        <div>{message.text}</div>
        {#if message.attachments && message.attachments.length > 0}
          <div class="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-white/[0.08]">
            {#each message.attachments as att (att.id)}
              <div
                class="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.1] text-[11px] text-zinc-300"
              >
                <Paperclip class="w-3 h-3 text-white shrink-0" />
                <span class="font-medium truncate max-w-[140px]">{att.name}</span>
                <span class="text-[9px] text-zinc-400 font-sans">({att.sizeFormatted})</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  {:else}
    {#if message.analysisRun && (message.isLoading || message.analysisRun.status !== "completed")}
      <div class="w-full">
        <AnalysisProgressChecklist
          run={message.analysisRun}
          onCancel={(id) => workflowService.cancelRun(id)}
          onRetry={(id) => workflowService.retryRunStep(id)}
        />
      </div>
    {/if}

    {#if message.workspaceView}
      <div
        class="w-full rounded-2xl border border-white/[0.08] bg-[#141414]/95 p-3.5 text-zinc-100 overflow-hidden animate-smooth-enter"
      >
        {#if message.workspaceView === "today"}
          <TodayView
            onExecuteAction={(a, l) => onExecuteAction(a, l)}
            onAskPrompt={(p) => onAskPrompt(p)}
          />
        {:else if message.workspaceView === "overview"}
          <OverviewView
            overview={inlineOverview}
            meta={inlineMeta}
            reviews={workflowService.reviews}
            loading={inlineLoading}
            onRefresh={() => {
              inlineLoading = true;
              marketWorkspaceService.getOverview().then((res) => {
                inlineOverview = res.data;
                inlineMeta = res.meta;
                inlineLoading = false;
              });
            }}
            onOpenDrawer={handleInlineDrawerToPrompt}
            onExecuteAction={(a, l) => onExecuteAction(a, l)}
          />
        {:else if message.workspaceView === "markets"}
          <MarketsView
            overview={inlineOverview}
            meta={inlineMeta}
            onOpenDrawer={handleInlineDrawerToPrompt}
            onExecuteAction={(a, l) => onExecuteAction(a, l)}
          />
        {:else if message.workspaceView === "portfolios"}
          <PortfoliosView
            reviews={workflowService.reviews}
            onOpenDrawer={handleInlineDrawerToPrompt}
            onExecuteAction={(a, l) => onExecuteAction(a, l)}
          />
        {:else if message.workspaceView === "research"}
          <ResearchView
            overview={inlineOverview}
            onOpenDrawer={handleInlineDrawerToPrompt}
            onExecuteAction={(a, l) => onExecuteAction(a, l)}
          />
        {/if}
      </div>
    {:else if message.isLoading}
      {#if !message.analysisRun}
        <div class="w-full rounded-2xl border border-white/[0.07] bg-[#121212]/90 px-4 py-3">
          <div
            class="flex items-center gap-2.5 text-xs text-zinc-300 whitespace-nowrap overflow-hidden"
          >
            <Loader2 class="w-3.5 h-3.5 animate-spin text-zinc-400 shrink-0" />
            <span
              class="font-medium tracking-wide text-zinc-300 transition-opacity duration-150 truncate {isFading
                ? 'opacity-20'
                : 'opacity-100'}"
            >
              {displayStatus}
            </span>
          </div>
        </div>
      {/if}
    {:else if lookthroughExposure || efficientFrontier || tradePerformance}
      <div class="space-y-3 w-full">
        {#if lookthroughExposure}
          <LookthroughHoldingsCard data={lookthroughExposure} source={auditedSource || undefined} />
        {/if}
        {#if efficientFrontier}
          <EfficientFrontierCard data={efficientFrontier} source={auditedSource || undefined} />
        {/if}
        {#if tradePerformance}
          <TradePerformanceCard data={tradePerformance} source={auditedSource || undefined} />
        {/if}
        {#if strippedQuantMarkdown.length > 15}
          <div
            class="w-full rounded-2xl border border-white/[0.08] bg-[#141414]/95 p-4 text-sm text-zinc-200 leading-relaxed space-y-2.5 select-text [&_table]:w-full [&_table]:my-3 [&_table]:border-collapse [&_th]:bg-white/[0.08] [&_th]:p-2 [&_th]:text-left [&_th]:text-xs [&_td]:p-2 [&_td]:text-xs [&_td]:border-b [&_td]:border-white/[0.04]"
          >
            {@html renderMarkdown(strippedQuantMarkdown)}
          </div>
        {/if}
      </div>
    {:else if assetProfiles.length > 0}
      <div class="space-y-4 w-full">
        {#each assetProfiles as profile (profile.identifier || profile.name)}
          <AssetProfileCard data={profile} />
        {/each}
      </div>
    {:else if assetDividends}
      <AssetDividendsCard data={assetDividends} />
    {:else if valuationProjection}
      <ValuationProjectionCard data={valuationProjection} />
    {:else if corporateEvents}
      <CorporateEventsCard eventsData={corporateEvents} />
    {:else if portfolioDistribution}
      <PortfolioDistributionCard
        data={portfolioDistribution}
        rawText={cleanDisplayText}
        source={auditedSource || undefined}
        {onAskPrompt}
      />
    {:else if assetQuote}
      <AssetQuoteCard quote={assetQuote} />
    {:else if message.text.trim().length > 0 || message.isStreaming}
      <div
        class="w-full max-w-full min-w-0 rounded-2xl border border-white/[0.07] bg-[#121212]/90 px-5 py-4 space-y-3 select-text overflow-hidden"
      >
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          onclick={handleMarkdownClick}
          class="text-[13.5px] text-zinc-200/95 leading-[1.65] font-normal space-y-2.5 break-words min-w-0 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_ul]:my-2.5 [&_li]:my-0.5 [&_li]:text-zinc-200/95 [&_strong]:text-white [&_strong]:font-semibold [&_h1]:text-[15px] [&_h1]:font-semibold [&_h1]:tracking-[-0.015em] [&_h1]:text-white [&_h1]:mt-4 [&_h1]:mb-1.5 [&_h1:first-child]:mt-0 [&_h2]:text-[13.5px] [&_h2]:font-semibold [&_h2]:tracking-[-0.01em] [&_h2]:text-white/95 [&_h2]:mt-3.5 [&_h2]:mb-1.5 [&_h2:first-child]:mt-0 [&_h3]:text-[11px] [&_h3]:font-semibold [&_h3]:uppercase [&_h3]:tracking-wider [&_h3]:text-zinc-400 [&_h3]:mt-3.5 [&_h3]:mb-1 [&_blockquote]:border-l-2 [&_blockquote]:border-white/30 [&_blockquote]:bg-white/[0.03] [&_blockquote]:rounded-r-xl [&_blockquote]:px-3.5 [&_blockquote]:py-2.5 [&_blockquote]:my-3 [&_blockquote]:text-[13px] [&_blockquote]:text-zinc-300 [&_hr]:border-white/[0.06] [&_hr]:my-4 [&_code]:bg-white/[0.08] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded-md [&_code]:font-mono [&_code]:text-[12px] [&_code]:text-zinc-100 [&_pre]:bg-[#0a0a0a] [&_pre]:border [&_pre]:border-white/[0.06] [&_pre]:p-3.5 [&_pre]:my-3 [&_pre]:rounded-xl [&_pre]:overflow-x-auto [&_pre]:text-[12px] [&_pre]:leading-relaxed [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:rounded-none [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1.5 [&_ol]:my-2.5 [&_ol>li]:my-0.5 [&_ol>li]:text-zinc-200/95 [&_ol>li]:leading-[1.6] [&_table]:w-full [&_table]:table-auto [&_table]:my-3 [&_table]:border-collapse [&_table]:tabular-nums [&_th]:py-1.5 [&_th]:px-2 [&_th]:text-left [&_th]:text-[10px] [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wider [&_th]:text-zinc-400 [&_th]:border-b [&_th]:border-white/[0.1] [&_th]:break-words [&_td]:py-1.5 [&_td]:px-2 [&_td]:text-[11.5px] [&_td]:text-zinc-200 [&_td]:border-b [&_td]:border-white/[0.05] [&_td]:break-words [&_tr:last-child_td]:border-b-0 [&_tr:hover]:bg-white/[0.025]"
        >
          {@html enhanceContactLinks(renderMarkdown(cleanDisplayText))}
          {#if message.isStreaming}
            <span
              class="inline-block w-1.5 h-3.5 bg-white ml-1 animate-pulse align-middle rounded-sm"
            ></span>
          {/if}
        </div>

        {#if !message.isLoading && !message.isStreaming}
          <GenericTableChart rawMarkdown={cleanDisplayText} />
        {/if}

        {#if auditedSource || isReportRequested}
          <div
            class="flex items-center justify-between pt-2 mt-1 border-t border-white/[0.04] text-[10px] text-zinc-400 gap-2 flex-nowrap"
          >
            {#if auditedSource}
              <div class="flex items-center gap-1.5 min-w-0 truncate">
                <ShieldCheck class="w-3.5 h-3.5 text-white shrink-0" />
                <span class="text-zinc-400 shrink-0">{t("common.auditedSource")}:</span>
                <span class="text-zinc-200 font-medium truncate">{auditedSource}</span>
              </div>
            {:else}
              <div></div>
            {/if}

            {#if isReportRequested}
              <div class="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                <button
                  type="button"
                  onclick={handleExportPdf}
                  title="Download PDF Report"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-transparent hover:bg-white/[0.08] text-white text-[10px] font-medium border border-white/30 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
                >
                  <FileDown class="w-3 h-3 shrink-0" />
                  <span class="whitespace-nowrap">Download PDF</span>
                </button>
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    {#if !message.workspaceView && contextualCtas.length > 0}
      <div class="flex items-center gap-1.5 flex-wrap pt-1">
        {#each contextualCtas as cta (cta.label)}
          <button
            type="button"
            onclick={() => handleCtaClick(cta)}
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-transparent hover:bg-white/[0.08] transition-all active:scale-[0.98] cursor-pointer text-[11px] font-medium {cta.kind ===
            'action'
              ? 'border border-white/30 text-white hover:border-white/50'
              : 'border border-white/12 text-zinc-300 hover:text-white hover:border-white/30'}"
          >
            {#if cta.kind === "action"}
              <Zap class="w-3 h-3 text-white/80 shrink-0" />
            {:else}
              <ArrowUpRight class="w-3 h-3 text-zinc-400 shrink-0" />
            {/if}
            <span>{cta.label}</span>
          </button>
        {/each}
      </div>
    {/if}
  {/if}
</div>
