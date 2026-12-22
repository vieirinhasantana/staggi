<script lang="ts">
  import { slide } from "svelte/transition";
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
    TradePerformanceCard
  } from "./cards";
  import AnalysisProgressChecklist from "./workspace/AnalysisProgressChecklist.svelte";
  import TodayView from "./workspace/TodayView.svelte";
  import OverviewView from "./workspace/OverviewView.svelte";
  import MarketsView from "./workspace/MarketsView.svelte";
  import PortfoliosView from "./workspace/PortfoliosView.svelte";
  import ResearchView from "./workspace/ResearchView.svelte";
  import { marketWorkspaceService } from "$lib/services/marketWorkspaceService.svelte";
  import { workflowService } from "$lib/services/workflowService.svelte";
  import type { AvailableAction, DrawerContext, MarketOverviewData, StaggiDataMeta } from "$lib/types";
  import { 
    parseAssetQuote, 
    parseCorporateEvents, 
    parseValuationProjection, 
    parseAssetDividends, 
    parseAssetProfile,
    parseAssetProfiles,
    parsePortfolioDistribution,
    parseLookthroughExposure,
    parseEfficientFrontier,
    parseTradePerformance,
    detectAuditedSource,
    renderMarkdown 
  } from "$lib/services/formatMessage";
  import { exportReportAsPdf, sendClientEmail } from "$lib/services/pdfExportService";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { 
    Bot, 
    Sparkles, 
    ShieldCheck, 
    Brain, 
    FileDown, 
    Mail, 
    Copy, 
    Check, 
    Paperclip,
    User,
    Zap,
    ArrowUpRight,
    Loader2
  } from "@lucide/svelte";
  import { t } from "$lib/i18n";

  interface Props {
    message: ChatMessage;
    onAskPrompt?: (prompt: string) => void;
    onExecuteAction?: (action: AvailableAction, label?: string) => void;
  }

  let { message, onAskPrompt = () => {}, onExecuteAction = () => {} }: Props = $props();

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
    if (ctx.kind === "asset") onAskPrompt(`Analyze ${ctx.symbol} with current price, trend, and key risks.`);
    else if (ctx.kind === "driver") onAskPrompt(`Explain the macro driver "${ctx.driver.name}" and how it affects client portfolios.`);
    else if (ctx.kind === "story") onAskPrompt(`Summarize the news story "${ctx.story.headline}" and which assets may be impacted.`);
    else if (ctx.kind === "review") onAskPrompt(`Review portfolio ${ctx.review.portfolio_label}: ${ctx.review.reason}`);
    else if (ctx.kind === "portfolio") onAskPrompt(`Analyze portfolio ${ctx.portfolio.portfolio_label} (${ctx.portfolio.client_label}).`);
    else if (ctx.kind === "briefing") onAskPrompt(`Prepare an executive briefing on: ${ctx.title}`);
  }

  let isCopied = $state(false);

  interface ContextualCta {
    label: string;
    kind: "action" | "question";
    prompt: string;
  }

  function extractStaggiActionsBlock(raw: string): { items: ContextualCta[]; stripped: string } {
    const fencedMatch = raw.match(/```(?:staggi-actions|json)?\s*(\[\s*\{[\s\S]*?"label"[\s\S]*?"prompt"[\s\S]*?\}\s*\])\s*```/i);
    if (fencedMatch && fencedMatch[1]) {
      try {
        const parsed = JSON.parse(fencedMatch[1].trim());
        if (Array.isArray(parsed)) {
          const items = parsed
            .filter((x) => x && typeof x.label === "string" && typeof x.prompt === "string")
            .slice(0, 3)
            .map((x) => ({
              label: x.label.trim(),
              kind: (x.kind === "question" ? "question" : "action") as "action" | "question",
              prompt: x.prompt.trim(),
            }));
          return {
            items,
            stripped: raw.replace(fencedMatch[0], "").trim(),
          };
        }
      } catch {
        // fall through
      }
    }

    const bareMatch = raw.match(/(\[\s*\{[\s\S]*?"label"[\s\S]*?"prompt"[\s\S]*?\}\s*\])\s*$/);
    if (bareMatch && bareMatch[1]) {
      try {
        const parsed = JSON.parse(bareMatch[1].trim());
        if (Array.isArray(parsed)) {
          const items = parsed
            .filter((x) => x && typeof x.label === "string" && typeof x.prompt === "string")
            .slice(0, 3)
            .map((x) => ({
              label: x.label.trim(),
              kind: (x.kind === "question" ? "question" : "action") as "action" | "question",
              prompt: x.prompt.trim(),
            }));
          return {
            items,
            stripped: raw.slice(0, bareMatch.index).trim(),
          };
        }
      } catch {
        // fall through
      }
    }

    return {
      items: [],
      stripped: raw
        .replace(/```staggi-actions[\s\S]*?```/gi, "")
        .replace(/```staggi-actions[\s\S]*$/gi, "")
        .trim(),
    };
  }

  let parsedActionsState = $derived(extractStaggiActionsBlock(message.text || ""));
  let cleanDisplayText = $derived(parsedActionsState.stripped);

  let contextualCtas = $derived.by((): ContextualCta[] => {
    if (message.isLoading || message.isStreaming || cleanDisplayText.length < 40) {
      return [];
    }
    if (parsedActionsState.items.length > 0) {
      return parsedActionsState.items;
    }

    const lower = cleanDisplayText.toLowerCase();
    if (/\b(overweight|desenquadrad[oa]|acima do perfil|excesso de exposi[cç][aã]o|concentra[cç][aã]o|sair de|reduzir)\b/.test(lower)) {
      return [
        {
          label: "Rotate Overweight -> Trade Ideas",
          kind: "action",
          prompt: "Recommend specific Trade Ideas aligned with this client's Second Brain and suitability to replace the overweight asset class.",
        },
        {
          label: "Propose Basket to Client",
          kind: "action",
          prompt: "Prepare and propose a rotation trade basket to move the client back within suitability bands.",
        },
        {
          label: "What is the tax impact?",
          kind: "question",
          prompt: "What would be the tax and fee impact of rotating out of this overweight position?",
        },
      ];
    }
    if (/\b(portfolio|carteira|rebalance|rebalanceamento|aloca[cç][aã]o|allocation|look-?through|enquadramento)\b/.test(lower)) {
      return [
        {
          label: "Generate Trade Ideas",
          kind: "action",
          prompt: "Generate concrete Trade Ideas aligned with this client's Second Brain and suitability based on this portfolio analysis.",
        },
        {
          label: "Simulate Rebalance",
          kind: "action",
          prompt: "Simulate a concrete rebalance proposal with target weights and trade deltas based on this analysis.",
        },
        {
          label: "Draft Proposal Email",
          kind: "action",
          prompt: "Draft a concise, client-ready portfolio rebalance proposal email based on this analysis.",
        },
      ];
    }
    if (/\b(second brain|reuni[aã]o|meeting|prefer[eê]ncias|suitability|cliente|client)\b/.test(lower)) {
      return [
        {
          label: "Tailored Trade Ideas",
          kind: "action",
          prompt: "Recommend top trade ideas tailored to this client's Second Brain, avoiding any prior vetoes.",
        },
        {
          label: "Prepare Briefing",
          kind: "action",
          prompt: "Prepare a concise 1-minute executive briefing for the next contact with this client.",
        },
        {
          label: "Open Portfolios",
          kind: "action",
          prompt: "/portfolios",
        },
      ];
    }
    if (/\b(ticker|cota[cç][aã]o|price|valuation|p\/l|dividend|dy|yield|etf|fundo|a[cç][aã]o|stock)\b/.test(lower)) {
      return [
        {
          label: "Quant & Risk Metrics",
          kind: "action",
          prompt: "Compute standalone quantitative risk/return metrics and stress scenarios for this asset.",
        },
        {
          label: "Compare Peers",
          kind: "question",
          prompt: "Compare this asset against 2–3 peer alternatives with risk-adjusted metrics.",
        },
        {
          label: "Which clients fit this?",
          kind: "question",
          prompt: "Which clients fit this investment based on their Second Brain and portfolio allocation?",
        },
      ];
    }
    return [
      {
        label: "Turn into Client Summary",
        kind: "action",
        prompt: "Turn this analysis into a concise, client-ready executive summary.",
      },
      {
        label: "What are the main risks?",
        kind: "question",
        prompt: "What are the main downside risks and caveats I should watch here?",
      },
      {
        label: "What should I ask next?",
        kind: "question",
        prompt: "Suggest 3 deeper follow-up angles worth investigating based on this.",
      },
    ];
  });

  // Dynamic status cycling (like ChatGPT / Claude)
  let displayStatus = $state("Thinking...");
  let isFading = $state(false);

  function getAlternatingPhrases(currentText: string): string[] {
    const lower = currentText.toLowerCase();
    if (lower.startsWith("running /")) {
      return [
        "Researching client & context...",
        "Gathering portfolio & Second Brain data...",
        "Cross-checking positions & metrics...",
        "Consolidating response..."
      ];
    }
    if (lower.includes("portfolio") || lower.includes("position")) {
      return [
        currentText,
        "Reading portfolio positions...",
        "Evaluating asset distribution...",
        "Consolidating position balances...",
        "Analyzing allocations..."
      ];
    }
    if (lower.includes("rebalance") || lower.includes("balance") || lower.includes("structur")) {
      return [
        currentText,
        "Balancing portfolio structure...",
        "Calculating target weights...",
        "Evaluating delta adjustments...",
        "Formulating allocation strategy..."
      ];
    }
    if (lower.includes("quote") || lower.includes("price") || lower.includes("market") || lower.includes("telemetry")) {
      return [
        currentText,
        "Fetching market telemetry...",
        "Querying latest price quotes...",
        "Verifying financial multiples...",
        "Auditing market data..."
      ];
    }
    if (lower.includes("filing") || lower.includes("sec") || lower.includes("report") || lower.includes("dividend")) {
      return [
        currentText,
        "Searching regulatory disclosures...",
        "Auditing dividend history...",
        "Extracting financial facts..."
      ];
    }
    if (lower.includes("synthesiz") || lower.includes("finaliz") || lower.includes("respons")) {
      return [
        currentText,
        "Synthesizing response...",
        "Formatting executive insights...",
        "Structuring fiduciary reply..."
      ];
    }
    return [
      currentText,
      "Consulting data sources...",
      "Analyzing parameters...",
      "Formulating insights...",
      "Thinking..."
    ];
  }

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
  let isParsable = $derived(message.sender === "staggi" && !message.isLoading && !message.isStreaming);

  let auditedSource = $derived(
    isParsable
      ? ((message.metadata?.source as string) || detectAuditedSource(message.text))
      : null
  );

  let assetProfiles = $derived(
    isParsable ? parseAssetProfiles(message.text) : []
  );

  let assetDividends = $derived(
    isParsable ? parseAssetDividends(message.text) : null
  );

  let valuationProjection = $derived(
    isParsable ? parseValuationProjection(message.text) : null
  );

  let assetQuote = $derived(
    isParsable ? parseAssetQuote(message.text) : null
  );

  let corporateEvents = $derived(
    isParsable ? parseCorporateEvents(message.text) : null
  );

  let portfolioDistribution = $derived(
    isParsable ? parsePortfolioDistribution(message.text) : null
  );

  let lookthroughExposure = $derived(
    isParsable ? parseLookthroughExposure(message.text) : null
  );

  let efficientFrontier = $derived(
    isParsable ? parseEfficientFrontier(message.text) : null
  );

  let tradePerformance = $derived(
    isParsable ? parseTradePerformance(message.text) : null
  );

  let strippedQuantMarkdown = $derived(
    isParsable
      ? message.text
          .replace(/```staggi-(?:lookthrough|frontier|trade-perf)[\s\S]*?```/gi, "")
          .trim()
      : ""
  );

  const isReportRequested = $derived(
    message.metadata?.isPdfRequested === true ||
    /\[(?:download_pdf|export_pdf|pdf_ready)\]/i.test(message.text) ||
    /(?:click\s+below\s+to\s+download\s+pdf|clique\s+abaixo\s+para\s+baixar\s+o\s+pdf|pdf\s+report\s+ready\s+for\s+download)/i.test(message.text)
  );

  function handleExportPdf() {
    exportReportAsPdf({
      title: portfolioDistribution ? portfolioDistribution.title : "Fiduciary Wealth & Analysis Report",
      subtitle: portfolioDistribution
        ? (portfolioDistribution.isRebalancing
          ? "Executive Rebalancing Factsheet: Target Weights & Strategic Asset Allocation"
          : "Portfolio Asset Allocation & Class Distribution Report")
        : "Market Telemetry, Multi-Asset Intelligence & Executive Research",
      clientName: portfolioDistribution?.clientName,
      totalValue: portfolioDistribution?.totalValue,
      isRebalancing: portfolioDistribution?.isRebalancing,
      allocations: portfolioDistribution ? portfolioDistribution.items.map(it => ({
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
      })) : undefined,
      auditedSource: auditedSource || "Staggi AI Fiduciary Advisory",
      rawMarkdown: message.text,
      verdict: "Fiduciary analysis compiled according to requested risk and telemetry parameters."
    });
  }

  function handleSendEmail() {
    sendClientEmail({
      subject: "Executive Advisory Report • Staggi Wealth",
      summary: message.text
    });
  }

  function handleCopyText() {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(message.text);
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
            const waDigits = digits.length <= 11 && !digits.startsWith("55") ? `55${digits}` : digits;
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
    return rawMarkdown
      .replace(/^#{1,3}\s+/gm, "")
      .replace(/\*\*/g, "")
      .replace(/^>\s*/gm, "")
      .replace(/\|/g, "  ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 1400);
  }

  async function handleCtaClick(cta: ContextualCta) {
    const combined = `${cta.label} ${cta.prompt}`;
    if (cta.kind === "action" && /\b(e-?mail|disparar.*e-?mail|draft.*email|enviar.*e-?mail)\b/i.test(combined)) {
      const emailMatch = cleanDisplayText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      const toEmail = emailMatch ? emailMatch[0] : "";
      const accountMatch = cleanDisplayText.match(/\bSTG\d{5,}\b/i) || cta.prompt.match(/\bSTG\d{5,}\b/i);
      const subject = accountMatch
        ? `Staggi Advisory — Proposta de Carteira (${accountMatch[0].toUpperCase()})`
        : "Staggi Advisory — Proposta de Alocação & Rebalanceamento";
      const body = [
        "Olá,",
        "",
        "Segue a proposta estruturada para sua carteira:",
        "",
        formatCleanEmailBody(cleanDisplayText),
        "",
        "Fico à disposição para alinharmos os próximos passos.",
        "",
        "Atenciosamente,",
        "Staggi Wealth Advisory",
      ].join("\n");

      await openExternalUrl(`mailto:${toEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
      return;
    }

    onAskPrompt(cta.prompt);
  }

  async function handleMarkdownClick(e: MouseEvent) {
    const target = (e.target as HTMLElement | null)?.closest("a[data-contact-type]") as HTMLAnchorElement | null;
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
      const nonContactCells = cells.slice(1).filter(
        (c) => c && !c.includes("@") && !/\d{4,5}[-\s]\d{4}/.test(c)
      );
      opportunityText = nonContactCells[nonContactCells.length - 1] || nonContactCells[0] || "";
    }

    const rowContext = (rowEl?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 260);
    const summarySnippet = cleanDisplayText
      .replace(/^#+\s+/gm, "")
      .replace(/\|/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 500);

    let url = "";
    if (contactType === "email") {
      const subject = clientLabel
        ? `Staggi Advisory — ${clientLabel}${opportunityText ? `: ${opportunityText.slice(0, 50)}` : ""}`
        : "Staggi Advisory — Portfolio Review & Recommendation";
      const body = [
        `Olá${clientLabel ? ` ${clientLabel.split("(")[0].trim()}` : ""},`,
        "",
        opportunityText
          ? `Durante a revisão da sua carteira, identificamos o seguinte ponto de atenção/oportunidade:\n• ${opportunityText}`
          : "Durante a revisão da sua carteira, gostaria de alinhar os próximos passos da sua alocação:",
        "",
        rowContext ? `Referência: ${rowContext}` : summarySnippet,
        "",
        "Podemos conversar rapidamente para avaliar os ajustes recomendados?",
        "",
        "Atenciosamente,",
        "Staggi Wealth Advisory",
      ]
        .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
        .join("\n");
      url = `mailto:${contactValue}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    } else if (contactType === "whatsapp") {
      const firstName = clientLabel ? clientLabel.split("(")[0].trim().split(" ")[0] : "";
      const waText = [
        `Olá${firstName ? ` ${firstName}` : ""}! Tudo bem?`,
        opportunityText
          ? `Estava revisando sua carteira e notei este ponto: ${opportunityText}.`
          : rowContext
            ? `Estava revisando sua carteira (${rowContext.slice(0, 120)}).`
            : "Estava revisando sua carteira.",
        "Podemos falar rapidamente hoje?",
      ].join(" ");
      url = `https://wa.me/${contactValue}?text=${encodeURIComponent(waText)}`;
    }

    if (!url) return;
    await openExternalUrl(url);
  }
</script>

<div class="flex flex-col gap-1.5 {message.sender === 'user' ? 'items-end' : 'items-start'} animate-smooth-enter">
  <div class="flex items-center gap-1.5 px-2 text-[11px] text-zinc-400">
    {#if message.sender === 'user'}
      <span class="flex items-center gap-1 text-zinc-300 font-medium">
        <User class="w-3 h-3 text-zinc-400" /> {t("chat.user")}
      </span>
    {:else}
      <span class="flex items-center gap-1.5 text-white font-semibold">
        <img src="/favicon.png" alt="Staggi" class="w-3.5 h-3.5 rounded-full object-cover ring-1 ring-white/30" /> {t("chat.assistant")}
      </span>
    {/if}
    <span>• {message.time}</span>
  </div>

  {#if message.sender === 'user'}
    <div class="max-w-[85%] rounded-2xl rounded-tr-sm bg-white/[0.08] border border-white/[0.12] shadow-[0_2px_10px_rgba(0,0,0,0.25),inset_0_1px_0_0_rgba(255,255,255,0.08)] text-zinc-100 px-4 py-2.5 text-sm backdrop-blur-xl leading-relaxed select-text space-y-2">
      <div>{message.text}</div>
      {#if message.attachments && message.attachments.length > 0}
        <div class="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-white/[0.08]">
          {#each message.attachments as att (att.id)}
            <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.1] text-[11px] text-zinc-300">
              <Paperclip class="w-3 h-3 text-white shrink-0" />
              <span class="font-medium truncate max-w-[140px]">{att.name}</span>
              <span class="text-[9px] text-zinc-400 font-sans">({att.sizeFormatted})</span>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    {#if message.analysisRun && (message.isLoading || message.analysisRun.status !== "completed")}
      <div class="w-full" transition:slide={{ duration: 220 }}>
        <AnalysisProgressChecklist
          run={message.analysisRun}
          onCancel={(id) => workflowService.cancelRun(id)}
          onRetry={(id) => workflowService.retryRunStep(id)}
        />
      </div>
    {/if}

    {#if message.workspaceView}
      <div class="w-full rounded-2xl border border-white/[0.08] bg-[#141414]/95 p-3.5 text-zinc-100 overflow-hidden animate-smooth-enter">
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
          <div class="flex items-center gap-2.5 text-xs text-zinc-300 whitespace-nowrap overflow-hidden">
            <Loader2 class="w-3.5 h-3.5 animate-spin text-zinc-400 shrink-0" />
            <span
              class="font-medium tracking-wide text-zinc-300 transition-opacity duration-150 truncate {isFading ? 'opacity-20' : 'opacity-100'}"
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
          <div class="w-full rounded-2xl border border-white/[0.08] bg-[#141414]/95 p-4 text-sm text-zinc-200 leading-relaxed space-y-2.5 select-text [&_table]:w-full [&_table]:my-3 [&_table]:border-collapse [&_th]:bg-white/[0.08] [&_th]:p-2 [&_th]:text-left [&_th]:text-xs [&_td]:p-2 [&_td]:text-xs [&_td]:border-b [&_td]:border-white/[0.04]">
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
      <PortfolioDistributionCard data={portfolioDistribution} rawText={message.text} source={auditedSource || undefined} />

    {:else if assetQuote}
      <AssetQuoteCard quote={assetQuote} />

    {:else if message.text.trim().length > 0 || message.isStreaming}
      <div class="w-full max-w-full min-w-0 rounded-2xl border border-white/[0.07] bg-[#121212]/90 px-5 py-4 space-y-3 select-text overflow-hidden">
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          onclick={handleMarkdownClick}
          class="text-[13.5px] text-zinc-200/95 leading-[1.65] font-normal space-y-2.5 break-words min-w-0 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_ul]:my-2.5 [&_li]:my-0.5 [&_li]:text-zinc-200/95 [&_strong]:text-white [&_strong]:font-semibold [&_h1]:text-[15px] [&_h1]:font-semibold [&_h1]:tracking-[-0.015em] [&_h1]:text-white [&_h1]:mt-4 [&_h1]:mb-1.5 [&_h1:first-child]:mt-0 [&_h2]:text-[13.5px] [&_h2]:font-semibold [&_h2]:tracking-[-0.01em] [&_h2]:text-white/95 [&_h2]:mt-3.5 [&_h2]:mb-1.5 [&_h2:first-child]:mt-0 [&_h3]:text-[11px] [&_h3]:font-semibold [&_h3]:uppercase [&_h3]:tracking-wider [&_h3]:text-zinc-400 [&_h3]:mt-3.5 [&_h3]:mb-1 [&_blockquote]:border-l-2 [&_blockquote]:border-white/30 [&_blockquote]:bg-white/[0.03] [&_blockquote]:rounded-r-xl [&_blockquote]:px-3.5 [&_blockquote]:py-2.5 [&_blockquote]:my-3 [&_blockquote]:text-[13px] [&_blockquote]:text-zinc-300 [&_hr]:border-white/[0.06] [&_hr]:my-4 [&_code]:bg-white/[0.08] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded-md [&_code]:font-mono [&_code]:text-[12px] [&_code]:text-zinc-100 [&_pre]:bg-[#0a0a0a] [&_pre]:border [&_pre]:border-white/[0.06] [&_pre]:p-3.5 [&_pre]:rounded-xl [&_pre]:overflow-x-auto [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1.5 [&_ol]:my-2.5 [&_ol>li]:my-0.5 [&_ol>li]:text-zinc-200/95 [&_ol>li]:leading-[1.6] [&_table]:block [&_table]:w-full [&_table]:overflow-x-auto [&_table]:my-3 [&_table]:border-collapse [&_table]:tabular-nums [&_th]:py-1.5 [&_th]:px-2 [&_th]:text-left [&_th]:text-[10.5px] [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wider [&_th]:text-zinc-400 [&_th]:border-b [&_th]:border-white/[0.1] [&_th]:whitespace-nowrap [&_td]:py-1.5 [&_td]:px-2 [&_td]:text-[12px] [&_td]:text-zinc-200 [&_td]:border-b [&_td]:border-white/[0.05] [&_tr:last-child_td]:border-b-0 [&_tr:hover]:bg-white/[0.025]"
        >
          {@html enhanceContactLinks(renderMarkdown(cleanDisplayText))}
          {#if message.isStreaming}
            <span class="inline-block w-1.5 h-3.5 bg-white ml-1 animate-pulse align-middle rounded-sm"></span>
          {/if}
        </div>

        {#if auditedSource || (!message.isLoading && !message.isStreaming && message.text.length > 20)}
          <div class="flex items-center justify-between pt-2 mt-1 border-t border-white/[0.04] text-[10px] text-zinc-400 gap-2 flex-nowrap">
            {#if auditedSource}
              <div class="flex items-center gap-1.5 min-w-0 truncate">
                <ShieldCheck class="w-3.5 h-3.5 text-white shrink-0" />
                <span class="text-zinc-400 shrink-0">{t("common.auditedSource")}:</span>
                <span class="text-zinc-200 font-medium truncate">{auditedSource}</span>
              </div>
            {:else if message.text.trim().length > 0 || message.isStreaming}
              <div></div>
            {/if}

            <div class="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
              {#if isReportRequested}
                <button
                  type="button"
                  onclick={handleExportPdf}
                  title="Download PDF Report"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-transparent hover:bg-white/[0.08] text-white text-[10px] font-medium border border-white/30 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
                >
                  <FileDown class="w-3 h-3 shrink-0" />
                  <span class="whitespace-nowrap">Download PDF</span>
                </button>
              {/if}

              <button
                type="button"
                onclick={handleCopyText}
                title="Copy message response"
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.03] hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer text-[10px] whitespace-nowrap shrink-0"
              >
                {#if isCopied}
                  <Check class="w-3 h-3 text-white shrink-0" />
                  <span class="text-white text-[10px] whitespace-nowrap">Copied</span>
                {:else if message.text.trim().length > 0 || message.isStreaming}
                  <Copy class="w-3 h-3 shrink-0" />
                  <span class="text-[10px] whitespace-nowrap">Copy</span>
                {/if}
              </button>
            </div>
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
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-transparent hover:bg-white/[0.08] transition-all active:scale-[0.98] cursor-pointer text-[11px] font-medium {cta.kind === 'action'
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
