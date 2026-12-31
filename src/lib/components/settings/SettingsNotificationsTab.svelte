<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import {
    Bell,
    Save,
    ShieldAlert,
    Newspaper,
    Wallet,
    PieChart,
    Send,
    Link2,
    Unlink,
    Copy,
    Check,
    ExternalLink,
  } from "@lucide/svelte";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { pluginsStore } from "$lib/services/pluginsState.svelte";
  import { findMcpWithTool } from "$lib/services/mcpBridge";
  import { sendDesktopNotification } from "$lib/services/desktopNotificationService.svelte";

  interface PairedTelegramChat {
    chat_id: string;
    username?: string;
    first_name?: string;
    paired_at?: string;
  }

  let enabled = $state(true);
  let minPriority = $state<"high" | "medium" | "low">("medium");
  let cashThreshold = $state<number>(15);
  let concThreshold = $state<number>(35);
  let vetoConflict = $state(true);
  let newsMatch = $state(true);

  let telegramEnabled = $state(false);
  let telegramConfiguredOnServer = $state(true);
  let telegramBotUsername = $state("");
  let pairedChats = $state<PairedTelegramChat[]>([]);
  let pairingDeepLink = $state("");
  let pairingInProgress = $state(false);
  let copiedDeepLink = $state(false);
  let testingTelegram = $state(false);

  let saving = $state(false);
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  function stopPairingPoll() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function unwrapToolJson(raw: unknown): Record<string, unknown> | null {
    if (!raw) return null;
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    const outer = raw as Record<string, unknown>;
    const obj =
      outer.result && typeof outer.result === "object"
        ? (outer.result as Record<string, unknown>)
        : outer;
    if (obj.structuredContent && typeof obj.structuredContent === "object") {
      return obj.structuredContent as Record<string, unknown>;
    }
    const content = obj.content as Array<{ text?: string }> | undefined;
    if (Array.isArray(content) && content[0]?.text) {
      try {
        return JSON.parse(content[0].text);
      } catch {
        return null;
      }
    }
    return obj;
  }

  async function refreshTelegramStatus() {
    const statusMcp = findMcpWithTool("get_telegram_pairing_status");
    if (!statusMcp) return;
    try {
      const raw = await pluginsStore.callTool(statusMcp, "get_telegram_pairing_status", {});
      const parsed = unwrapToolJson(raw);
      if (parsed && typeof parsed === "object") {
        telegramConfiguredOnServer = Boolean(parsed.configured);
        telegramBotUsername = String(parsed.bot_username || "");
        pairedChats = Array.isArray(parsed.paired_chats) ? parsed.paired_chats : [];
        if (pairedChats.length > 0 && pairingInProgress) {
          pairingInProgress = false;
          pairingDeepLink = "";
          telegramEnabled = true;
          stopPairingPoll();
          void persistTelegramChannel(true);
          toastStore.success(
            "Telegram Connected",
            "Your Telegram account is now paired with Staggi."
          );
        }
      }
    } catch {
      // ignore transient poll errors
    }
  }

  async function loadAll() {
    try {
      const saved = localStorage.getItem("staggi_notif_prefs");
      if (saved) {
        const p = JSON.parse(saved);
        enabled = p.enabled ?? true;
        minPriority = p.min_priority ?? "medium";
        cashThreshold = Number(p.cash_idle_threshold_pct ?? 15);
        concThreshold = Number(p.concentration_threshold_pct ?? 35);
        vetoConflict = p.notify_on_veto_conflict ?? true;
        newsMatch = p.notify_on_news_match ?? true;
        telegramEnabled = Array.isArray(p.notify_channels)
          ? p.notify_channels.includes("telegram")
          : false;
      }

      const prefsMcp = findMcpWithTool("get_notification_preferences");
      if (prefsMcp) {
        const raw = await pluginsStore.callTool(prefsMcp, "get_notification_preferences", {});
        const parsed = unwrapToolJson(raw);
        if (parsed && typeof parsed.enabled === "boolean") {
          enabled = parsed.enabled;
          minPriority =
            parsed.min_priority === "low" ||
            parsed.min_priority === "medium" ||
            parsed.min_priority === "high"
              ? parsed.min_priority
              : "medium";
          cashThreshold = Number(parsed.cash_idle_threshold_pct ?? 15);
          concThreshold = Number(parsed.concentration_threshold_pct ?? 35);
          vetoConflict = Boolean(parsed.notify_on_veto_conflict ?? true);
          newsMatch = Boolean(parsed.notify_on_news_match ?? true);
          if (Array.isArray(parsed.notify_channels)) {
            telegramEnabled = parsed.notify_channels.includes("telegram");
          }
        }
      }

      await refreshTelegramStatus();
    } catch {
      // keep local fallback
    }
  }

  onMount(() => {
    void loadAll();
  });

  onDestroy(() => {
    stopPairingPoll();
  });

  async function persistTelegramChannel(nextEnabled: boolean) {
    const channels = nextEnabled ? ["desktop", "telegram"] : ["desktop"];
    const payload = {
      enabled,
      min_priority: minPriority,
      cash_idle_threshold_pct: Number(cashThreshold),
      concentration_threshold_pct: Number(concThreshold),
      notify_on_veto_conflict: vetoConflict,
      notify_on_news_match: newsMatch,
      notify_channels: channels,
    };
    try {
      localStorage.setItem("staggi_notif_prefs", JSON.stringify(payload));
      const mcpId = findMcpWithTool("update_notification_preferences");
      if (mcpId) {
        await pluginsStore.callTool(mcpId, "update_notification_preferences", payload);
      }
    } catch {
      // ignore transient sync errors
    }
  }

  async function saveRules() {
    saving = true;
    const channels = telegramEnabled ? ["desktop", "telegram"] : ["desktop"];
    const payload = {
      enabled,
      min_priority: minPriority,
      cash_idle_threshold_pct: Number(cashThreshold),
      concentration_threshold_pct: Number(concThreshold),
      notify_on_veto_conflict: vetoConflict,
      notify_on_news_match: newsMatch,
      notify_channels: channels,
    };
    try {
      localStorage.setItem("staggi_notif_prefs", JSON.stringify(payload));
      const mcpId = findMcpWithTool("update_notification_preferences");
      if (mcpId) {
        await pluginsStore.callTool(mcpId, "update_notification_preferences", payload);
        toastStore.success("Rules Saved", "Alert thresholds and notification channels updated.");
      } else {
        toastStore.info("Saved Locally", "Connect Staggi MCP to sync rules to the scanner.");
      }
    } catch (err: unknown) {
      toastStore.error("Failed to save rules", err instanceof Error ? err.message : String(err));
    } finally {
      saving = false;
    }
  }

  async function handleConnectTelegram() {
    const mcpId = findMcpWithTool("create_telegram_pairing_link");
    if (!mcpId) {
      toastStore.warning("MCP Not Connected", "Connect Staggi MCP first to pair Telegram.");
      return;
    }

    pairingInProgress = true;
    try {
      const raw = await pluginsStore.callTool(mcpId, "create_telegram_pairing_link", {
        advisor_label: "Advisor",
      });
      const parsed = unwrapToolJson(raw);
      if (!parsed?.configured || !parsed?.deep_link) {
        pairingInProgress = false;
        toastStore.error(
          "Bot Not Configured",
          String(parsed?.error || "Official Staggi Telegram Bot is not configured on the server.")
        );
        return;
      }

      pairingDeepLink = String(parsed.deep_link);
      telegramBotUsername = String(parsed.bot_username || telegramBotUsername);

      try {
        await openUrl(pairingDeepLink);
      } catch {
        window.open(pairingDeepLink, "_blank", "noopener,noreferrer");
      }

      stopPairingPoll();
      let attempts = 0;
      pollTimer = setInterval(() => {
        attempts += 1;
        void refreshTelegramStatus();
        if (attempts >= 20) {
          stopPairingPoll();
          pairingInProgress = false;
        }
      }, 3000);
    } catch (err: unknown) {
      pairingInProgress = false;
      toastStore.error("Pairing Failed", err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDisconnectTelegram(chatId: string) {
    const mcpId = findMcpWithTool("disconnect_telegram_chat");
    if (!mcpId) return;
    try {
      await pluginsStore.callTool(mcpId, "disconnect_telegram_chat", { chat_id: chatId });
      pairedChats = pairedChats.filter((c) => c.chat_id !== chatId);
      if (pairedChats.length === 0) {
        telegramEnabled = false;
      }
      toastStore.info("Telegram Disconnected", "Chat unlinked from Staggi alerts.");
    } catch (err: unknown) {
      toastStore.error("Disconnect Failed", err instanceof Error ? err.message : String(err));
    }
  }

  async function handleTestTelegram() {
    const mcpId = findMcpWithTool("send_telegram_test_alert");
    if (!mcpId) {
      toastStore.warning("MCP Not Connected", "Connect Staggi MCP first.");
      return;
    }
    testingTelegram = true;
    try {
      const raw = await pluginsStore.callTool(mcpId, "send_telegram_test_alert", {});
      const parsed = unwrapToolJson(raw);
      const sentCount = Number(parsed?.sent ?? 0);
      if (sentCount > 0) {
        toastStore.success("Telegram Sent", `Test alert delivered to ${sentCount} paired chat(s).`);
      } else {
        toastStore.error(
          "Telegram Failed",
          String(parsed?.error || "No paired Telegram chats found.")
        );
      }
    } finally {
      testingTelegram = false;
    }
  }
</script>

<div class="space-y-4">
  <!-- Master Toggle Card -->
  <div
    class="rounded-2xl border border-white/[0.1] bg-[#16161a] p-4 flex items-center justify-between gap-4"
  >
    <div class="flex items-center gap-3">
      <div
        class="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0"
      >
        <Bell class="w-5 h-5 text-amber-400" />
      </div>
      <div>
        <h4 class="text-sm font-semibold text-zinc-100">Account Action Alerts</h4>
        <p class="text-xs text-zinc-400">
          Choose when the event-driven scanner should notify you about accounts needing action.
        </p>
      </div>
    </div>

    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label="Enable account action alerts"
      onclick={() => (enabled = !enabled)}
      class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 {enabled
        ? 'bg-emerald-500'
        : 'bg-zinc-700'}"
    >
      <span
        class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 {enabled
          ? 'translate-x-5'
          : 'translate-x-0'}"
      ></span>
    </button>
  </div>

  <!-- Sensitivity & Thresholds -->
  <div
    class="rounded-2xl border border-white/[0.1] bg-[#16161a] p-4 space-y-4 {!enabled
      ? 'opacity-50 pointer-events-none'
      : ''}"
  >
    <div class="space-y-2">
      <div class="text-xs font-semibold text-zinc-200">Minimum Alert Severity</div>
      <div class="grid grid-cols-3 gap-2">
        {#each [{ id: "high", label: "High Only", sub: "Critical drift & vetoes" }, { id: "medium", label: "Medium & High", sub: "Balanced (Recommended)" }, { id: "low", label: "All Alerts", sub: "Every detected signal" }] as opt (opt.id)}
          <button
            type="button"
            onclick={() => (minPriority = opt.id as "high" | "medium" | "low")}
            class="rounded-xl border p-2.5 text-left transition-all cursor-pointer {minPriority ===
            opt.id
              ? 'bg-amber-500/15 border-amber-500/45 text-amber-100'
              : 'bg-[#101013] border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:border-white/[0.15]'}"
          >
            <div class="text-xs font-semibold">{opt.label}</div>
            <div class="text-[10px] opacity-75 mt-0.5">{opt.sub}</div>
          </button>
        {/each}
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
      <div class="rounded-xl border border-white/[0.08] bg-[#101013] p-3 space-y-2">
        <div class="flex items-center justify-between text-xs">
          <span class="flex items-center gap-1.5 font-medium text-zinc-200">
            <Wallet class="w-3.5 h-3.5 text-emerald-400" />
            Idle Cash Threshold
          </span>
          <span class="font-mono text-emerald-300 font-semibold">{cashThreshold}%</span>
        </div>
        <input
          type="range"
          min="5"
          max="50"
          step="1"
          bind:value={cashThreshold}
          class="w-full accent-emerald-500 cursor-pointer"
        />
        <p class="text-[10px] text-zinc-500">
          Alert when cash exceeds {cashThreshold}% of portfolio.
        </p>
      </div>

      <div class="rounded-xl border border-white/[0.08] bg-[#101013] p-3 space-y-2">
        <div class="flex items-center justify-between text-xs">
          <span class="flex items-center gap-1.5 font-medium text-zinc-200">
            <PieChart class="w-3.5 h-3.5 text-sky-400" />
            Concentration Threshold
          </span>
          <span class="font-mono text-sky-300 font-semibold">{concThreshold}%</span>
        </div>
        <input
          type="range"
          min="15"
          max="80"
          step="1"
          bind:value={concThreshold}
          class="w-full accent-sky-500 cursor-pointer"
        />
        <p class="text-[10px] text-zinc-500">
          Alert when a single position exceeds {concThreshold}%.
        </p>
      </div>
    </div>

    <div class="space-y-2 pt-1">
      <div class="text-xs font-semibold text-zinc-200">Trigger Conditions</div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label
          class="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#101013] p-3 cursor-pointer hover:border-white/[0.15]"
        >
          <div class="flex items-center gap-2.5">
            <ShieldAlert class="w-4 h-4 text-rose-400 shrink-0" />
            <div>
              <div class="text-xs font-medium text-zinc-200">Veto & Restriction Conflicts</div>
              <div class="text-[10px] text-zinc-500">
                Trigger when a holding violates Second Brain vetoes.
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            bind:checked={vetoConflict}
            class="accent-emerald-500 h-4 w-4 cursor-pointer"
          />
        </label>

        <label
          class="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#101013] p-3 cursor-pointer hover:border-white/[0.15]"
        >
          <div class="flex items-center gap-2.5">
            <Newspaper class="w-4 h-4 text-violet-400 shrink-0" />
            <div>
              <div class="text-xs font-medium text-zinc-200">Market News Impact</div>
              <div class="text-[10px] text-zinc-500">
                Trigger when breaking news matches a client's top holding.
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            bind:checked={newsMatch}
            class="accent-emerald-500 h-4 w-4 cursor-pointer"
          />
        </label>
      </div>
    </div>

    <!-- 1-Click Official Staggi Telegram Pairing -->
    <div class="rounded-xl border border-white/[0.08] bg-[#101013] p-3.5 space-y-3">
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <div
            class="h-8 w-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0"
          >
            <Send class="w-4 h-4 text-sky-400" />
          </div>
          <div>
            <div class="flex items-center gap-2">
              <span class="text-xs font-semibold text-zinc-100">
                Telegram Alerts & Instant Views
              </span>
              {#if pairedChats.length > 0}
                <span
                  class="px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[9px] font-semibold"
                >
                  Connected
                </span>
              {/if}
            </div>
            <div class="text-[10px] text-zinc-400">
              Receive 24/7 alerts and run /today, /markets, /portfolios, /client directly on mobile.
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={telegramEnabled}
          aria-label="Enable Telegram alerts"
          onclick={() => {
            telegramEnabled = !telegramEnabled;
            void persistTelegramChannel(telegramEnabled);
          }}
          class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 {telegramEnabled
            ? 'bg-sky-500'
            : 'bg-zinc-700'}"
        >
          <span
            class="pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 {telegramEnabled
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>

      {#if !telegramConfiguredOnServer}
        <div
          class="rounded-lg bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-200"
        >
          Official Staggi Telegram Bot is not configured on the MCP server yet (set <code
            class="font-mono"
          >
            TELEGRAM_BOT_TOKEN
          </code> on the server).
        </div>
      {/if}

      {#if pairedChats.length > 0}
        <div class="space-y-1.5">
          {#each pairedChats as chat (chat.chat_id)}
            <div
              class="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#16161a] px-3 py-2 text-xs"
            >
              <div class="min-w-0">
                <span class="font-medium text-zinc-100">
                  {chat.first_name || chat.username || "Paired Telegram"}
                </span>
                {#if chat.username}
                  <span class="text-zinc-400 ml-1">@{chat.username}</span>
                {/if}
                <span class="text-[10px] text-zinc-500 ml-2 font-mono">ID: {chat.chat_id}</span>
              </div>
              <button
                type="button"
                onclick={() => handleDisconnectTelegram(chat.chat_id)}
                class="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Unlink class="w-3 h-3" />
                <span>Disconnect</span>
              </button>
            </div>
          {/each}
        </div>
      {/if}

      {#if pairingDeepLink}
        <div class="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 space-y-2">
          <div class="flex items-center justify-between text-[11px] text-sky-200">
            <span>
              {pairingInProgress
                ? "Waiting for you to tap Start in Telegram..."
                : "Open this link in Telegram and tap Start:"}
            </span>
            <button
              type="button"
              onclick={async () => {
                await navigator.clipboard.writeText(pairingDeepLink);
                copiedDeepLink = true;
                setTimeout(() => (copiedDeepLink = false), 1500);
              }}
              class="flex items-center gap-1 text-[10px] text-sky-300 hover:text-white cursor-pointer"
            >
              {#if copiedDeepLink}
                <Check class="w-3 h-3 text-emerald-400" />
                <span>Copied</span>
              {:else}
                <Copy class="w-3 h-3" />
                <span>Copy Link</span>
              {/if}
            </button>
          </div>
          <a
            href={pairingDeepLink}
            target="_blank"
            rel="noopener noreferrer"
            class="flex items-center gap-1.5 text-[11px] font-mono text-sky-300 hover:underline truncate"
          >
            <ExternalLink class="w-3 h-3 shrink-0" />
            <span class="truncate">{pairingDeepLink}</span>
          </a>
        </div>
      {/if}

      <div class="flex items-center justify-between gap-2 pt-0.5">
        <span class="text-[10px] text-zinc-500">
          {#if telegramBotUsername}
            Bot: <span class="text-zinc-300 font-mono">@{telegramBotUsername}</span> • Whitelisted automatically
            on Start.
          {:else}
            1-click pairing links your Telegram account automatically with no manual tokens.
          {/if}
        </span>
        <div class="flex items-center gap-2 shrink-0">
          {#if pairedChats.length > 0}
            <button
              type="button"
              onclick={handleTestTelegram}
              disabled={testingTelegram}
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-200 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send class="w-3 h-3" />
              <span>{testingTelegram ? "Sending..." : "Test Telegram"}</span>
            </button>
          {/if}
          <button
            type="button"
            onclick={handleConnectTelegram}
            class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-black text-[11px] font-semibold transition-colors cursor-pointer"
          >
            <Link2 class="w-3 h-3" />
            <span>{pairedChats.length > 0 ? "Pair Another Chat" : "Connect Telegram"}</span>
          </button>
        </div>
      </div>
    </div>

    <div class="flex items-center justify-end gap-2 pt-1">
      <button
        type="button"
        onclick={async () => {
          const ok = await sendDesktopNotification(
            "[HIGH] Concentration Alert • STG00158341",
            "Felipe Souza: BREIT position reached 41.2% of portfolio (limit: 35%). Review rebalance in Staggi."
          );
          if (ok) {
            toastStore.success("Test notification sent to OS Notification Center.");
          } else {
            toastStore.warning(
              "OS notification permission not granted. Check System Settings -> Notifications."
            );
          }
        }}
        class="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-200 font-medium text-xs transition-colors cursor-pointer"
      >
        <Bell class="w-3.5 h-3.5 text-rose-400" />
        <span>Test OS Notification</span>
      </button>
      <button
        type="button"
        onclick={saveRules}
        disabled={saving}
        class="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-black font-semibold text-xs hover:bg-zinc-200 disabled:opacity-50 transition-colors cursor-pointer"
      >
        <Save class="w-3.5 h-3.5" />
        <span>{saving ? "Saving..." : "Save Rules"}</span>
      </button>
    </div>
  </div>
</div>
