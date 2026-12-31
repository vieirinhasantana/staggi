<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { listen } from "@tauri-apps/api/event";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import {
    CheckCircle2,
    AlertCircle,
    Mail,
    Send,
    Eye,
    FileText,
    Copy,
    Check,
    X,
  } from "@lucide/svelte";
  import { tasksStore } from "$lib/services/tasksState.svelte";
  import { automationEmailStore } from "$lib/services/automationEmailService.svelte";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { renderMarkdown } from "$lib/services/formatMessage";
  import { formatRelativeTime } from "$lib/utils/formatters";
  import { t } from "$lib/i18n";
  import type { ScheduledTask } from "$lib/types";

  let activeTaskId = $state<string>("");
  let viewMode = $state<"email" | "markdown">("email");
  let isSendingEmail = $state(false);
  let hasCopied = $state(false);

  onMount(() => {
    const paramId = page.url.searchParams.get("taskId");
    const storedId =
      typeof localStorage !== "undefined" ? localStorage.getItem("staggi_viewing_task_id") : null;
    activeTaskId = paramId || storedId || "";

    let unlisten: (() => void) | null = null;
    listen<string>("automation-result-task", (event) => {
      if (event.payload) {
        activeTaskId = event.payload;
      }
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleCloseWindow();
      }
    };
    window.addEventListener("keydown", handleKey);

    return () => {
      window.removeEventListener("keydown", handleKey);
      if (unlisten) unlisten();
    };
  });

  let task = $derived<ScheduledTask | null>(
    tasksStore.tasks.find((item) => item.id === activeTaskId) ||
      tasksStore.tasks.find((item) => Boolean(item.lastResult)) ||
      null
  );

  let emailRecipient = $derived(
    task?.emailRecipient || automationEmailStore.config.defaultRecipient || "advisory@staggi.com.br"
  );

  let emailHtmlPreview = $derived.by(() => {
    if (!task) return "";
    return automationEmailStore.generateHtml(
      task,
      task.lastResult || "No result recorded.",
      emailRecipient
    );
  });

  async function handleSendEmail() {
    if (!task || !task.lastResult) {
      toastStore.warning("No Result", "This routine has no output to send yet.");
      return;
    }

    isSendingEmail = true;
    try {
      const res = await automationEmailStore.dispatchAutomationEmail(task, task.lastResult, {
        overrideRecipient: emailRecipient,
      });

      if (res.success) {
        toastStore.success(
          "Report Sent",
          `Formatted email (${res.status === "sent" ? "via MCP" : "simulated mode"}) sent to ${res.recipient}.`
        );
      } else {
        toastStore.error("Send Failed", res.error || "Could not send the email.");
      }
    } catch (e: unknown) {
      toastStore.error(
        "Send Error",
        e instanceof Error ? e.message : "Unexpected failure while sending email."
      );
    } finally {
      isSendingEmail = false;
    }
  }

  function handleCopyContent() {
    if (!task?.lastResult) return;
    navigator.clipboard.writeText(task.lastResult);
    hasCopied = true;
    toastStore.info("Copied", "Report content copied to clipboard.");
    setTimeout(() => {
      hasCopied = false;
    }, 2000);
  }

  async function handleCloseWindow() {
    try {
      await getCurrentWindow().close();
    } catch {
      window.close();
    }
  }
</script>

<div class="w-screen h-screen bg-[#0d0d0d] text-zinc-100 flex flex-col overflow-hidden select-none">
  {#if !task}
    <div class="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
      <FileText class="w-10 h-10 text-zinc-600" />
      <h1 class="text-sm font-semibold text-zinc-200">No automation result found</h1>
      <p class="text-xs text-zinc-500 max-w-sm">
        Run an automation task first to inspect its report and email template preview here.
      </p>
      <button
        type="button"
        onclick={handleCloseWindow}
        class="px-4 py-1.5 rounded-xl bg-transparent border border-white/25 text-white text-xs hover:bg-white/[0.08] cursor-pointer transition-colors"
      >
        Close
      </button>
    </div>
  {:else}
    <!-- Header -->
    <div
      class="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#080808] shrink-0"
    >
      <div class="flex items-center gap-3 min-w-0">
        <div
          class="h-9 w-9 rounded-xl {task.lastStatus === 'error'
            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'} flex items-center justify-center shrink-0"
        >
          {#if task.lastStatus === "error"}
            <AlertCircle class="w-4 h-4" />
          {:else}
            <CheckCircle2 class="w-4 h-4" />
          {/if}
        </div>
        <div class="min-w-0">
          <h4 class="text-sm font-semibold text-zinc-100 flex items-center gap-2 flex-wrap">
            <span class="truncate">
              {t("settings.tasks.resultModalTitle", { name: task.name })}
            </span>
            <span
              class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 flex items-center gap-1 font-mono shrink-0"
            >
              <Mail class="w-2.5 h-2.5" /> Auto-Send Active
            </span>
          </h4>
          <span class="text-[11px] text-zinc-400">
            {t("settings.tasks.executedAt", { time: formatRelativeTime(task.lastRun) })}
            {#if task.lastEmailStatus}
              • Auto-send: <span class="text-emerald-400 font-semibold uppercase text-[10px]">
                {task.lastEmailStatus}
              </span>
            {/if}
          </span>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <div
          class="flex items-center rounded-xl bg-[#141414] border border-white/[0.1] p-0.5 text-xs"
        >
          <button
            type="button"
            onclick={() => (viewMode = "email")}
            class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer {viewMode ===
            'email'
              ? 'bg-white/[0.12] text-white font-semibold'
              : 'text-zinc-400 hover:text-zinc-200'}"
          >
            <Eye class="w-3.5 h-3.5" />
            <span>Email Template</span>
          </button>
          <button
            type="button"
            onclick={() => (viewMode = "markdown")}
            class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer {viewMode ===
            'markdown'
              ? 'bg-white/[0.12] text-white font-semibold'
              : 'text-zinc-400 hover:text-zinc-200'}"
          >
            <FileText class="w-3.5 h-3.5" />
            <span>Report</span>
          </button>
        </div>

        <button
          type="button"
          onclick={handleCloseWindow}
          aria-label="Close window"
          class="h-8 w-8 rounded-xl hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
    </div>

    <!-- Body -->
    <div class="flex-1 overflow-hidden p-5">
      {#if viewMode === "email"}
        <div
          class="w-full h-full overflow-hidden rounded-2xl border border-white/[0.1] bg-white shadow-xl"
        >
          <iframe
            title="Email Template Preview"
            srcdoc={emailHtmlPreview}
            class="w-full h-full border-none"
          ></iframe>
        </div>
      {:else}
        <div
          class="w-full h-full overflow-y-auto rounded-2xl bg-[#121212] border border-white/[0.08] p-6 text-sm text-zinc-200 leading-relaxed font-normal select-text space-y-2.5 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-2 [&_li]:my-1 [&_strong]:text-zinc-100 [&_strong]:font-semibold [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-xs [&_h1]:font-bold [&_h2]:font-bold [&_code]:bg-white/[0.08] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:font-mono [&_code]:text-xs [&_pre]:bg-[#080808] [&_pre]:p-3 [&_pre]:rounded-xl [&_pre]:overflow-x-auto"
        >
          {@html renderMarkdown(task.lastResult || t("settings.tasks.noResultRecorded"))}
        </div>
      {/if}
    </div>

    <!-- Footer -->
    <div
      class="flex items-center justify-between px-6 py-3.5 border-t border-white/[0.08] bg-[#080808] text-xs shrink-0"
    >
      <div class="flex items-center gap-3 text-zinc-400">
        <span>
          {t("common.totalExecutions", { count: task.executionCount })}
        </span>
        <span class="text-zinc-600">•</span>
        <span class="flex items-center gap-1.5 text-zinc-300 font-mono text-[11px]">
          <Mail class="w-3.5 h-3.5 text-emerald-400" />
          <span>
            Automatically sent to: <strong class="text-white font-semibold">
              {emailRecipient}
            </strong>
          </span>
        </span>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          onclick={handleCopyContent}
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-transparent border border-white/25 hover:bg-white/[0.08] text-white transition-colors cursor-pointer"
        >
          {#if hasCopied}
            <Check class="w-3.5 h-3.5 text-emerald-400" />
            <span>Copied</span>
          {:else}
            <Copy class="w-3.5 h-3.5" />
            <span>Copy</span>
          {/if}
        </button>

        <button
          type="button"
          onclick={handleSendEmail}
          disabled={isSendingEmail || !task.lastResult}
          class="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-transparent hover:bg-white/[0.08] border border-sky-500/40 text-sky-300 font-semibold transition-all cursor-pointer disabled:opacity-40"
          title="Email is automatically sent on every run. Use this button to manually resend if needed."
        >
          <Send class="w-3.5 h-3.5 text-sky-400" />
          <span>{isSendingEmail ? "Resending..." : "Resend Email"}</span>
        </button>

        <button
          type="button"
          onclick={handleCloseWindow}
          class="px-4 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 cursor-pointer transition-colors"
        >
          {t("common.close")}
        </button>
      </div>
    </div>
  {/if}
</div>
