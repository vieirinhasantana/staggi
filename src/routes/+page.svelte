<script lang="ts">
  import SpotlightBar from "$lib/components/SpotlightBar.svelte";
  import ChatMessageItem from "$lib/components/ChatMessageItem.svelte";
  import { marketWorkspaceService } from "$lib/services/marketWorkspaceService.svelte";
  import { workflowService } from "$lib/services/workflowService.svelte";
  import { pluginsStore } from "$lib/services/pluginsState.svelte";
  import { createIdempotencyKey, getActionDefinition } from "$lib/services/actionRegistry";
  import { toastStore } from "$lib/services/toastService.svelte";
  import type { AdvisorReviewItem, AvailableAction, WorkspaceDestination } from "$lib/types";
  import { queryGemini, type ChatHistoryTurn } from "$lib/services/geminiService";
  import {
    loadAllSessions,
    getActiveSessionId,
    setActiveSessionId,
    createNewSession,
    persistSessionMessages,
    deleteChatSession,
    clearAllSessions,
  } from "$lib/services/chatSessionService";
  import type { ChatMessage, ChatSession, AttachedFile } from "$lib/types";
  import { buildPromptWithAttachments } from "$lib/services/fileAttachmentService";
  import { tasksStore, type ScheduledTask } from "$lib/services/tasksState.svelte";
  import { updaterStore } from "$lib/services/updaterService.svelte";
  import { desktopNotificationWatcher } from "$lib/services/desktopNotificationService.svelte";
  import { renderMarkdown } from "$lib/services/formatMessage";
  import { t } from "$lib/i18n";
  import { onMount } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { listen } from "@tauri-apps/api/event";
  import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
  import { startThresholdWindowDrag } from "$lib/utils/windowDrag";
  import {
    Plus,
    History,
    ChevronDown,
    Check,
    ChevronsUp,
    Pencil,
    X,
    Clock,
    Copy,
    Send,
    RefreshCw,
  } from "@lucide/svelte";

  let pendingConfirmAction = $state<{ action: AvailableAction; label: string } | null>(null);
  let spotlightFocusSeq = $state(0);
  let reviews = $derived<AdvisorReviewItem[]>(workflowService.reviews);

  async function executeAction(action: AvailableAction, contextLabel?: string) {
    const def = getActionDefinition(action.action_key);
    if (!def) return;

    if (def.confirmation_level === "explicit" || action.confirmation_level === "explicit") {
      pendingConfirmAction = { action, label: contextLabel ?? action.target_ref.entity_id };
      return;
    }

    await runConfirmedAction(action, contextLabel ?? "", "");
  }

  async function runConfirmedAction(action: AvailableAction, contextLabel: string, note: string) {
    const key = action.action_key;
    const id = action.target_ref.entity_id;

    switch (key) {
      case "asset.open": {
        const sym = id.split(":").pop() || contextLabel || id;
        await handleSend(`Show current quote, recent history, and summary for ${sym}.`);
        break;
      }
      case "asset.analyze":
      case "assistant.ask_with_context": {
        const prompt =
          key === "asset.analyze"
            ? `Analyze the asset ${contextLabel || id} focusing on fundamentals, macro drivers, and risks.`
            : `Explain the context and impact of ${contextLabel || id} for client portfolios.`;
        await handleSend(prompt);
        break;
      }
      case "asset.compare": {
        await handleSend("/markets");
        break;
      }
      case "watchlist.add_instrument": {
        const sym = id.split(":").pop() || contextLabel || id;
        const qRes = await marketWorkspaceService.getQuote(sym);
        if (qRes.data) {
          const added = marketWorkspaceService.addToWatchlistLocal(qRes.data);
          toastStore.success(
            added ? "Added to watchlist" : "Already in watchlist",
            `${sym} is tracked in your Market Watchlist.`
          );
        }
        break;
      }
      case "portfolio.open_review": {
        const rev = reviews.find((r) => r.portfolio_id === id || r.review_id === id);
        if (rev) {
          await handleSend(
            `Analyze ${rev.portfolio_label} (${rev.client_label}) regarding: ${rev.reason}. Cross-check Second Brain, recommend concrete trade ideas or rebalance actions, and include client contact options.`
          );
        } else {
          await handleSend(
            `Analyze portfolio ${contextLabel || id}: cross-check positions, Second Brain, and recommend concrete next actions.`
          );
        }
        break;
      }
      case "news.view_impact":
      case "portfolio.view_affected": {
        const impacts = await workflowService.analyzeEventImpact(id);
        const first = impacts[0];
        if (first) {
          toastStore.info(
            "Portfolio Impact",
            `${first.portfolio_label}: ${first.impact_type.toUpperCase()} exposure (${first.exposure_percent ?? 0}% ${first.base_currency}).`
          );
        }
        await handleSend("/portfolios");
        break;
      }
      case "briefing.prepare": {
        await handleSend(`Prepare an executive briefing on: ${contextLabel || id}`);
        break;
      }
      case "workflow.create_review_task": {
        const idem = createIdempotencyKey("workflow.create_review_task", action.target_ref);
        const ok = await workflowService.createReviewTask(
          note || `Follow up: ${contextLabel || id}`,
          action.target_ref.entity_type,
          id,
          idem
        );
        if (ok) {
          toastStore.success("Review task created", `Follow-up linked to ${contextLabel || id}.`);
        } else {
          toastStore.error("Task creation failed", "Could not persist review task.");
        }
        break;
      }
      case "workflow.update_review_status": {
        workflowService.updateReviewStatusLocal(id, "completed");
        toastStore.success("Marked reviewed", `${contextLabel || id} updated.`);
        break;
      }
      default:
        toastStore.info("Action", `${key} executed for ${contextLabel || id}.`);
    }
  }

  let sessions = $state<ChatSession[]>([]);
  let currentSessionId = $state<string>("");
  let messages = $state<ChatMessage[]>([]);
  let showHistoryDrawer = $state(false);

  let chatScrollArea = $state<HTMLDivElement | null>(null);
  let isSettingsOpen = $state(false);
  let settingsInitialTab = $state<"ai" | "gemini" | "mcps" | "skills" | "tasks">("ai");
  let isGenerating = $state(false);
  let activeAbortController = $state<AbortController | null>(null);
  let stopRequested = $state(false);

  interface QueuedMessage {
    id: string;
    text: string;
    attachments?: AttachedFile[];
  }
  let messageQueue = $state<QueuedMessage[]>([]);
  let showQueuePopover = $state(false);
  let draftSeq = 0;
  let spotlightDraft = $state<{ text: string; attachments?: AttachedFile[]; seq: number } | null>(
    null
  );

  function handleStopExecution() {
    if (activeAbortController) {
      activeAbortController.abort();
    }
    toastStore.info(
      "Execution stopped",
      messageQueue.length > 0
        ? "Stopped current run. Advancing to next queued message."
        : "Current run stopped."
    );
  }

  function moveQueueItemToFront(index: number) {
    if (index <= 0 || index >= messageQueue.length) return;
    const next = [...messageQueue];
    const [item] = next.splice(index, 1);
    next.unshift(item);
    messageQueue = next;
  }

  function removeQueueItem(id: string) {
    messageQueue = messageQueue.filter((q) => q.id !== id);
    if (messageQueue.length === 0) {
      showQueuePopover = false;
    }
  }

  function editQueuedItemInSpotlight(item: QueuedMessage) {
    removeQueueItem(item.id);
    showQueuePopover = false;
    draftSeq += 1;
    spotlightDraft = {
      text: item.text,
      attachments: item.attachments,
      seq: draftSeq,
    };
  }

  function handleMessageFeedback(messageId: string, rating: "up" | "down" | null, reason?: string) {
    messages = messages.map((m) => {
      if (m.id !== messageId) return m;
      const nextMeta = { ...(m.metadata || {}) };
      if (rating) {
        nextMeta.feedback = rating;
        if (reason) nextMeta.feedbackReason = reason;
      } else {
        delete nextMeta.feedback;
        delete nextMeta.feedbackReason;
      }
      return { ...m, metadata: nextMeta };
    });
    if (currentSessionId) {
      sessions = persistSessionMessages(currentSessionId, messages);
    }
  }

  async function handleEditAndRerun(messageId: string, newText: string) {
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;
    const originalAttachments = messages[idx].attachments;

    if (isGenerating && activeAbortController) {
      stopRequested = true;
      activeAbortController.abort();
    }

    // Truncate that user message and all newer responses above it (messages is newest-first)
    messages = messages.slice(idx + 1);
    sessions = persistSessionMessages(currentSessionId, messages);
    await executePrompt(newText, originalAttachments);
  }

  let currentSession = $derived(sessions.find((s) => s.id === currentSessionId) || null);

  let currentSessionTitle = $derived(currentSession?.title || t("chat.activeSession"));

  function scrollToTop() {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (chatScrollArea) {
          chatScrollArea.scrollTo({
            top: 0,
            behavior: "smooth",
          });
        }
      });
    });
  }

  async function handleSend(userPrompt: string, attachments?: AttachedFile[]) {
    const trimmed = userPrompt.trim();
    if (!trimmed && (!attachments || attachments.length === 0)) return;

    if (isGenerating) {
      messageQueue = [
        ...messageQueue,
        {
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text: trimmed || `Analysis of ${attachments?.map((a) => a.name).join(", ")}`,
          attachments: attachments && attachments.length > 0 ? attachments : undefined,
        },
      ];
      return;
    }

    await executePrompt(userPrompt, attachments);
  }

  async function executePrompt(userPrompt: string, attachments?: AttachedFile[]) {
    const trimmed = userPrompt.trim();
    if (!trimmed && (!attachments || attachments.length === 0)) return;

    if (!currentSessionId) {
      const newSession = createNewSession();
      currentSessionId = newSession.id;
    }

    const displayText =
      trimmed ||
      (attachments && attachments.length > 0
        ? `Analysis of ${attachments.map((a) => a.name).join(", ")}`
        : "");

    const userMessage: ChatMessage = {
      id: String(Date.now()),
      sender: "user",
      text: displayText,
      time: new Date().toLocaleTimeString().slice(0, 5),
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
    };

    // Instant inline workspace views triggered via /overview, /markets, /portfolios, /research
    const slashCmd = trimmed.toLowerCase();
    const viewMap: Record<string, WorkspaceDestination> = {
      "/today": "today",
      "/overview": "overview",
      "/markets": "markets",
      "/portfolios": "portfolios",
      "/research": "research",
    };
    if (slashCmd in viewMap && (!attachments || attachments.length === 0)) {
      const view = viewMap[slashCmd];
      if (!pluginsStore.hasStaggiMcp) {
        const blockedMsg: ChatMessage = {
          id: String(Date.now() + 1),
          sender: "staggi",
          text: `Instant View **/${view}** is unavailable because the **Staggi MCP** server is not connected. Enable and connect it in **Settings → MCPs** to use view commands.`,
          time: new Date().toLocaleTimeString().slice(0, 5),
        };
        messages = [blockedMsg, userMessage, ...messages];
        sessions = persistSessionMessages(currentSessionId, messages, displayText);
        scrollToTop();
        return;
      }
      const viewMsg: ChatMessage = {
        id: String(Date.now() + 1),
        sender: "staggi",
        text: "",
        time: new Date().toLocaleTimeString().slice(0, 5),
        workspaceView: view,
      };
      messages = [viewMsg, userMessage, ...messages];
      sessions = persistSessionMessages(currentSessionId, messages, displayText);
      scrollToTop();
      return;
    }

    const pendingBotId = String(Date.now() + 1);
    const slashMatch = trimmed.match(/^\/([a-zA-Z0-9_-]+)/);
    const initialStatus = slashMatch ? `Running /${slashMatch[1]}...` : "Thinking...";

    const realProgressSteps: string[] = [];
    const buildLiveRun = (steps: string[]) => ({
      run_id: `live:${pendingBotId}`,
      analysis_type: "live_execution",
      subject_id: "Staggi Execution",
      status: "running" as const,
      completed_steps: Math.max(0, steps.length - 1),
      total_steps: steps.length,
      progress_percent:
        steps.length > 1 ? Math.round(((steps.length - 1) / steps.length) * 100) : 0,
      steps: steps.map((label, idx) => ({
        step_id: `step:${idx + 1}`,
        step_key: label,
        order: idx + 1,
        status: (idx < steps.length - 1 ? "completed" : "running") as "completed" | "running",
        updated_at: new Date().toISOString(),
        retryable: false,
      })),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const pendingBotMessage: ChatMessage = {
      id: pendingBotId,
      sender: "staggi",
      text: initialStatus,
      time: new Date().toLocaleTimeString().slice(0, 5),
      isLoading: true,
    };

    messages = [pendingBotMessage, userMessage, ...messages];
    sessions = persistSessionMessages(currentSessionId, messages, displayText);
    scrollToTop();

    isGenerating = true;
    stopRequested = false;
    const controller = new AbortController();
    activeAbortController = controller;
    try {
      const historyTurns: ChatHistoryTurn[] = messages
        .filter((m) => !m.isLoading && m.id !== pendingBotId && m.text.trim().length > 0)
        .slice(0, 10)
        .reverse()
        .map((m) => ({
          role: m.sender === "user" ? ("user" as const) : ("model" as const),
          text: m.text,
        }));

      const onProgress = (statusText: string) => {
        if (controller.signal.aborted) return;
        const cleanStatus = statusText.trim();
        const isGeneric = /^(consulting data sources|thinking|planning|connecting)/i.test(
          cleanStatus
        );
        if (
          cleanStatus &&
          !isGeneric &&
          realProgressSteps[realProgressSteps.length - 1] !== cleanStatus
        ) {
          realProgressSteps.push(cleanStatus);
        }
        messages = messages.map((m) =>
          m.id === pendingBotId
            ? {
                ...m,
                text: isGeneric && realProgressSteps.length === 0 ? "Thinking..." : cleanStatus,
                ...(realProgressSteps.length >= 2
                  ? { analysisRun: buildLiveRun(realProgressSteps) }
                  : {}),
              }
            : m
        );
      };

      const finalPromptToAi =
        attachments && attachments.length > 0
          ? buildPromptWithAttachments(trimmed, attachments)
          : trimmed;

      const isPdfExplicitlyRequested =
        /(?:\b(?:pdf|download\s+pdf|baixar\s+pdf|gerar\s+pdf|exportar\s+pdf|export\s+pdf|salvar\s+pdf|save\s+pdf)\b)|(?:(?:\b(?:download|baixar|gerar|exportar|export|salvar|save)\b).{0,20}\b(?:pdf|relat[oó]rio|report)\b)/i.test(
          trimmed
        );

      const geminiResult = await queryGemini(
        finalPromptToAi,
        historyTurns,
        onProgress,
        undefined,
        controller.signal
      );
      const fullText = geminiResult.text || "";

      const finalBotMessage: ChatMessage = {
        id: pendingBotId,
        sender: "staggi",
        text: fullText,
        time: new Date().toLocaleTimeString().slice(0, 5),
        type: "text",
        isLoading: false,
        isStreaming: false,
        metadata: {
          ...(geminiResult.source ? { source: geminiResult.source } : {}),
          ...(typeof geminiResult.tokensUsed === "number"
            ? { tokensUsed: geminiResult.tokensUsed }
            : {}),
          ...(typeof geminiResult.toolCount === "number"
            ? { toolCount: geminiResult.toolCount }
            : {}),
          isPdfRequested: isPdfExplicitlyRequested,
        },
      };

      messages = messages.map((m) => (m.id === pendingBotId ? finalBotMessage : m));
      sessions = persistSessionMessages(currentSessionId, messages);
      scrollToTop();
    } catch (err: unknown) {
      const wasAborted =
        (err instanceof Error && err.name === "AbortError") || controller.signal.aborted;
      const errorMsg: ChatMessage = {
        id: pendingBotId,
        sender: "staggi",
        text: wasAborted
          ? "Execution stopped by user."
          : `Error processing message: ${err instanceof Error ? err.message : String(err)}`,
        time: new Date().toLocaleTimeString().slice(0, 5),
        type: "text",
        isLoading: false,
      };
      messages = messages.map((m) => (m.id === pendingBotId ? errorMsg : m));
      sessions = persistSessionMessages(currentSessionId, messages);
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      isGenerating = false;
      if (!stopRequested && messageQueue.length > 0) {
        const [nextItem, ...rest] = messageQueue;
        messageQueue = rest;
        queueMicrotask(() => {
          executePrompt(nextItem.text, nextItem.attachments);
        });
      }
    }
  }

  function handleNewChat() {
    const newSession = createNewSession("New Conversation");
    currentSessionId = newSession.id;
    messages = [];
    sessions = loadAllSessions();
    showHistoryDrawer = false;
  }

  function handleSelectSession(session: ChatSession) {
    currentSessionId = session.id;
    setActiveSessionId(session.id);
    messages = session.messages || [];
    showHistoryDrawer = false;
    scrollToTop();
  }

  function handleOpenSettings(tab?: "ai" | "gemini" | "mcps" | "skills" | "tasks") {
    if (tab) {
      settingsInitialTab = tab;
    }
    isSettingsOpen = true;
  }

  let copySuccess = $state(false);

  function handleCopyResult(text: string) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      copySuccess = true;
      setTimeout(() => (copySuccess = false), 2000);
    });
  }

  function handleInjectTaskResultIntoChat(task: ScheduledTask) {
    if (!task.lastResult) return;
    if (!currentSessionId) {
      const newSession = createNewSession(`Task: ${task.name}`);
      currentSessionId = newSession.id;
    }
    const promptMsg: ChatMessage = {
      id: String(Date.now()),
      sender: "user",
      text: `[Execution Result: ${task.name}]`,
      time: new Date().toLocaleTimeString().slice(0, 5),
    };
    const resultMsg: ChatMessage = {
      id: String(Date.now() + 1),
      sender: "staggi",
      text: task.lastResult,
      time: new Date().toLocaleTimeString().slice(0, 5),
      type: "text",
      isLoading: false,
    };
    messages = [resultMsg, promptMsg, ...messages];
    sessions = persistSessionMessages(currentSessionId, messages);
    scrollToTop();
    tasksStore.closeTaskResult();
    tasksStore.dismissAlert();
  }

  onMount(() => {
    if (localStorage.getItem("staggi_screen_privacy") === "true") {
      invoke("set_content_protected", { protected: true }).catch(() => {});
    }

    tasksStore.startScheduler();
    desktopNotificationWatcher.start();

    if (updaterStore.autoCheckEnabled) {
      updaterStore.checkForUpdates(true);
    }

    let unlistenUpdates: (() => void) | null = null;
    listen("trigger-check-updates", async () => {
      await updaterStore.checkForUpdates(false);
      if (updaterStore.status === "available") {
        await updaterStore.startDownloadAndInstall();
      }
    })
      .then((unlisten) => {
        unlistenUpdates = unlisten;
      })
      .catch(() => {});

    let unlistenSpotlight: (() => void) | null = null;
    listen("open-spotlight", () => {
      spotlightFocusSeq += 1;
    })
      .then((unlisten) => {
        unlistenSpotlight = unlisten;
      })
      .catch(() => {});

    const savedSessions = loadAllSessions();
    sessions = savedSessions;

    const activeId = getActiveSessionId();
    if (activeId) {
      const found = savedSessions.find((s) => s.id === activeId);
      if (found) {
        currentSessionId = found.id;
        messages = found.messages || [];
      } else if (savedSessions.length > 0) {
        currentSessionId = savedSessions[0].id;
        messages = savedSessions[0].messages || [];
      }
    } else if (savedSessions.length > 0) {
      currentSessionId = savedSessions[0].id;
      messages = savedSessions[0].messages || [];
    }

    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        spotlightFocusSeq += 1;
        return;
      }
      if (e.ctrlKey && e.code === "Space") {
        e.preventDefault();
        spotlightFocusSeq += 1;
        return;
      }
      if (e.key === "Escape") {
        if (isSettingsOpen) {
          isSettingsOpen = false;
          return;
        }
        if (showHistoryDrawer) {
          showHistoryDrawer = false;
          return;
        }
        e.preventDefault();
        invoke("hide_window").catch(() => {});
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      desktopNotificationWatcher.stop();
      if (unlistenUpdates) unlistenUpdates();
      if (unlistenSpotlight) unlistenSpotlight();
    };
  });
  let spotlightWrapEl = $state<HTMLDivElement | null>(null);
  let isSlashMenuOpen = $state(false);
  const isMacOs =
    typeof navigator !== "undefined" &&
    /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

  $effect(() => {
    const expanded = isSettingsOpen || messages.length > 0 || showHistoryDrawer;
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    const baseH = Math.max(108, Math.min(260, spotlightWrapEl?.offsetHeight || 110));
    const targetH = expanded ? 600 : isSlashMenuOpen ? Math.max(baseH + 280, 380) : baseH;
    getCurrentWindow()
      .setSize(new LogicalSize(800, targetH))
      .catch(() => {});
  });
</script>

<main
  role="presentation"
  onmousedown={(e) => {
    if (e.target === e.currentTarget) startThresholdWindowDrag(e);
  }}
  class="relative w-full h-screen flex flex-col items-stretch justify-start rounded-[24px] border border-white/[0.16] {isMacOs
    ? 'bg-[#0e0e11]/35'
    : 'bg-[#101014]/[0.96]'} shadow-[inset_0_1px_0_0_rgba(255,255,255,0.14)] p-0 m-0 overflow-hidden select-none"
>
  {#if isSettingsOpen}
    {#await import("$lib/components/SettingsModal.svelte") then { default: SettingsModal }}
      <SettingsModal
        open={isSettingsOpen}
        initialTab={settingsInitialTab}
        onClose={() => (isSettingsOpen = false)}
      />
    {/await}
  {:else}
    <div bind:this={spotlightWrapEl} class="w-full shrink-0 relative z-30">
      <SpotlightBar
        onSend={handleSend}
        onStop={handleStopExecution}
        onOpenSettings={handleOpenSettings}
        {isGenerating}
        focusSeq={spotlightFocusSeq}
        draftRequest={spotlightDraft}
        onSlashMenuChange={(open) => (isSlashMenuOpen = open)}
      />
    </div>

    {#if messages.length > 0 || showHistoryDrawer}
      <div
        class="w-full flex-1 flex flex-col border-t border-white/[0.08] bg-[#0a0a0d]/25 overflow-hidden relative z-10"
      >
        <div
          role="presentation"
          onmousedown={startThresholdWindowDrag}
          class="w-full flex items-center justify-between px-4 py-2.5 bg-[#080808]/80 border-b border-white/[0.06] text-[11px] shrink-0 cursor-grab active:cursor-grabbing"
        >
          <button
            type="button"
            onclick={() => (showHistoryDrawer = !showHistoryDrawer)}
            title="Open conversation history panel"
            class="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-200 transition-colors cursor-pointer"
          >
            <History class="w-3.5 h-3.5 text-white/80" />
            <span class="font-medium max-w-[260px] truncate">{currentSessionTitle}</span>
            <span class="text-[10px] px-1.5 py-0.2 rounded border border-white/25 text-white">
              {sessions.length}
            </span>
            <ChevronDown
              class="w-3 h-3 text-zinc-400 transition-transform {showHistoryDrawer
                ? 'rotate-180'
                : ''}"
            />
          </button>

          <button
            type="button"
            onclick={handleNewChat}
            title="Start new conversation while keeping history saved"
            class="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-transparent hover:bg-white/[0.08] border border-white/30 text-white font-semibold transition-all cursor-pointer text-[11px]"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>{t("chat.newChat")}</span>
          </button>
        </div>

        {#if messageQueue.length > 0}
          <div class="relative shrink-0 border-b border-white/[0.06] bg-[#0b0b0e] px-4 py-1.5">
            <div class="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onclick={() => (showQueuePopover = !showQueuePopover)}
                class="flex items-center gap-2 min-w-0 flex-1 text-left text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                <span
                  class="px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-200 font-medium text-[10px] shrink-0"
                >
                  {messageQueue.length} queued
                </span>
                <span class="truncate text-zinc-400">Next: {messageQueue[0].text}</span>
                <ChevronDown
                  class="w-3 h-3 text-zinc-500 shrink-0 transition-transform {showQueuePopover
                    ? 'rotate-180'
                    : ''}"
                />
              </button>
              <div class="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onclick={() => editQueuedItemInSpotlight(messageQueue[0])}
                  title="Edit in Spotlight"
                  class="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  <Pencil class="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onclick={() => removeQueueItem(messageQueue[0].id)}
                  title="Remove next queued message"
                  class="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-white/[0.08] cursor-pointer"
                >
                  <X class="w-3 h-3" />
                </button>
              </div>
            </div>

            {#if showQueuePopover}
              <div
                class="absolute left-3 right-3 top-full mt-1 z-30 rounded-xl border border-white/[0.12] bg-[#141418]/98 p-2 shadow-2xl backdrop-blur-xl space-y-1 max-h-56 overflow-y-auto"
              >
                <div
                  class="flex items-center justify-between px-1.5 pb-1 border-b border-white/[0.06] text-[10px] text-zinc-500"
                >
                  <span class="uppercase tracking-wider font-medium">
                    Execution Queue ({messageQueue.length})
                  </span>
                  <button
                    type="button"
                    onclick={() => {
                      messageQueue = [];
                      showQueuePopover = false;
                    }}
                    class="hover:text-rose-300 cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>
                {#each messageQueue as qItem, idx (qItem.id)}
                  <div
                    class="group flex items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-white/[0.05]"
                  >
                    <span class="text-[10px] font-mono text-zinc-500 shrink-0">{idx + 1}.</span>
                    <span class="flex-1 min-w-0 truncate text-zinc-200">{qItem.text}</span>
                    <div class="flex items-center gap-0.5 shrink-0">
                      {#if idx > 0}
                        <button
                          type="button"
                          onclick={() => moveQueueItemToFront(idx)}
                          title="Move to front (next)"
                          class="p-1 rounded text-zinc-400 hover:text-emerald-300 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <ChevronsUp class="w-3 h-3" />
                        </button>
                      {/if}
                      <button
                        type="button"
                        onclick={() => editQueuedItemInSpotlight(qItem)}
                        title="Edit in Spotlight"
                        class="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Pencil class="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onclick={() => removeQueueItem(qItem.id)}
                        title="Remove"
                        class="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <X class="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/if}

        {#if showHistoryDrawer}
          {#await import("$lib/components/ChatHistoryDrawer.svelte") then { default: ChatHistoryDrawer }}
            <ChatHistoryDrawer
              open={showHistoryDrawer}
              {sessions}
              {currentSessionId}
              onSelectSession={handleSelectSession}
              onNewChat={handleNewChat}
              onDeleteSession={(id) => {
                sessions = deleteChatSession(id);
                if (id === currentSessionId) {
                  if (sessions.length > 0) {
                    currentSessionId = sessions[0].id;
                    setActiveSessionId(sessions[0].id);
                    messages = sessions[0].messages || [];
                  } else {
                    const newSession = createNewSession("New Conversation");
                    currentSessionId = newSession.id;
                    messages = [];
                    sessions = loadAllSessions();
                  }
                }
              }}
              onClearAllSessions={() => {
                sessions = clearAllSessions();
                handleNewChat();
              }}
              onClose={() => (showHistoryDrawer = false)}
            />
          {/await}
        {/if}

        <div
          bind:this={chatScrollArea}
          class="w-full flex-1 overflow-y-auto p-4 space-y-3.5 [overflow-anchor:none]"
        >
          {#each messages as msg (msg.id)}
            <ChatMessageItem
              message={msg}
              onAskPrompt={(prompt) => handleSend(prompt)}
              onExecuteAction={executeAction}
              onEditAndRerun={handleEditAndRerun}
              onFeedback={handleMessageFeedback}
            />
          {/each}
        </div>
      </div>
    {/if}
  {/if}

  {#if pendingConfirmAction}
    {#await import("$lib/components/workspace/ActionConfirmModal.svelte") then { default: ActionConfirmModal }}
      <ActionConfirmModal
        action={pendingConfirmAction?.action ?? null}
        contextLabel={pendingConfirmAction?.label ?? ""}
        onCancel={() => (pendingConfirmAction = null)}
        onConfirm={async (act, note) => {
          const lbl = pendingConfirmAction?.label ?? "";
          pendingConfirmAction = null;
          await runConfirmedAction(act, lbl, note);
        }}
      />
    {/await}
  {/if}

  {#if tasksStore.viewingTaskResult}
    <div
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
    >
      <div
        class="w-full max-w-[660px] rounded-2xl border border-white/20 bg-[#121212] shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-5 space-y-4 max-h-[84vh] flex flex-col"
      >
        <div class="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <div class="flex items-center gap-2.5">
            <div
              class="h-9 w-9 rounded-xl bg-transparent flex items-center justify-center text-white border border-white/25"
            >
              <Clock class="w-4 h-4" />
            </div>
            <div>
              <h4 class="font-semibold text-zinc-100 text-sm">
                {tasksStore.viewingTaskResult.name}
              </h4>
              <span class="text-[11px] text-zinc-400">
                Executed at {tasksStore.viewingTaskResult.lastRun
                  ? new Date(tasksStore.viewingTaskResult.lastRun).toLocaleString("en-US")
                  : t("settings.tasks.never")} • Interval: {tasksStore.viewingTaskResult
                  .intervalMinutes} min
              </span>
            </div>
          </div>
          <button
            type="button"
            onclick={() => tasksStore.closeTaskResult()}
            aria-label={t("common.close")}
            class="h-8 w-8 rounded-xl hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div
          class="flex-1 overflow-y-auto pr-1 text-sm text-zinc-200 leading-relaxed select-text space-y-2.5 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-2 [&_li]:my-1 [&_strong]:text-zinc-100 [&_strong]:font-semibold [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-xs [&_h1]:font-bold [&_h2]:font-bold [&_code]:bg-white/[0.08] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:font-mono [&_code]:text-xs [&_pre]:bg-[#141414] [&_pre]:p-3 [&_pre]:rounded-xl [&_pre]:overflow-x-auto"
        >
          {@html renderMarkdown(
            tasksStore.viewingTaskResult.lastResult || t("settings.tasks.noResultRecorded")
          )}
        </div>

        <div class="flex items-center justify-between pt-3 border-t border-white/[0.08] text-xs">
          <div class="flex items-center gap-2">
            <button
              type="button"
              onclick={() => handleInjectTaskResultIntoChat(tasksStore.viewingTaskResult!)}
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-transparent hover:bg-white/[0.08] text-white border border-white/30 cursor-pointer transition-colors"
              title="Insert this analysis into active chat"
            >
              <Send class="w-3.5 h-3.5" />
              <span>{t("common.insertIntoChat")}</span>
            </button>

            <button
              type="button"
              onclick={() => handleCopyResult(tasksStore.viewingTaskResult?.lastResult || "")}
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300 border border-white/[0.06] cursor-pointer transition-colors"
            >
              {#if copySuccess}
                <Check class="w-3.5 h-3.5 text-white" />
                <span class="text-white">{t("common.copied")}</span>
              {:else}
                <Copy class="w-3.5 h-3.5" />
                <span>{t("common.copy")}</span>
              {/if}
            </button>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              onclick={() => tasksStore.runTaskNow(tasksStore.viewingTaskResult!.id)}
              disabled={tasksStore.viewingTaskResult.lastStatus === "running"}
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-transparent hover:bg-white/[0.08] text-white border border-white/30 cursor-pointer disabled:opacity-40"
            >
              <RefreshCw
                class="w-3 h-3 {tasksStore.viewingTaskResult.lastStatus === 'running'
                  ? 'animate-spin text-white'
                  : ''}"
              />
              <span>
                {tasksStore.viewingTaskResult.lastStatus === "running"
                  ? t("common.running")
                  : t("common.reRun")}
              </span>
            </button>

            <button
              type="button"
              onclick={() => tasksStore.closeTaskResult()}
              class="px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 cursor-pointer transition-colors"
            >
              {t("common.close")}
            </button>
          </div>
        </div>
      </div>
    </div>
  {/if}
</main>
