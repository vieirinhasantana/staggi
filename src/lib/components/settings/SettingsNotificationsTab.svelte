<script lang="ts">
  import { onMount } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import {
    Bell,
    Save,
    ShieldAlert,
    Newspaper,
    Wallet,
    PieChart,
    Send,
  } from "@lucide/svelte";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { pluginsStore } from "$lib/services/pluginsState.svelte";
  import { findMcpWithTool } from "$lib/services/mcpBridge";
  import {
    sendDesktopNotification,
    sendTelegramNotification,
  } from "$lib/services/desktopNotificationService.svelte";

  const TELEGRAM_CONFIG_KEY = "staggi_telegram_alert_config";
  const TELEGRAM_TOKEN_SECRET_KEY = "staggi_telegram_bot_token";

  let enabled = $state(true);
  let minPriority = $state<"high" | "medium" | "low">("medium");
  let cashThreshold = $state<number>(15);
  let concThreshold = $state<number>(35);
  let vetoConflict = $state(true);
  let newsMatch = $state(true);

  let telegramEnabled = $state(false);
  let telegramBotToken = $state("");
  let telegramChatId = $state("");
  let testingTelegram = $state(false);

  let saving = $state(false);

  function unwrapToolJson(raw: unknown): any {
    if (!raw) return null;
    if (typeof raw === "string") {
      try { return JSON.parse(raw); } catch { return null; }
    }
    const obj = raw as Record<string, unknown>;
    if (obj.structuredContent && typeof obj.structuredContent === "object") {
      return obj.structuredContent;
    }
    const content = obj.content as Array<{ text?: string }> | undefined;
    if (Array.isArray(content) && content[0]?.text) {
      try { return JSON.parse(content[0].text); } catch { return null; }
    }
    return obj;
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
      }

      const savedTg = localStorage.getItem(TELEGRAM_CONFIG_KEY);
      if (savedTg) {
        const tg = JSON.parse(savedTg);
        telegramEnabled = Boolean(tg.enabled);
        telegramChatId = String(tg.chatId || "");
      }

      try {
        const secretToken = await invoke<string | null>("get_secret", {
          key: TELEGRAM_TOKEN_SECRET_KEY,
        });
        if (secretToken) telegramBotToken = secretToken;
      } catch {
        // Ignore when running outside Tauri secret store
      }

      const prefsMcp = findMcpWithTool("get_notification_preferences");
      if (prefsMcp) {
        const raw = await pluginsStore.callTool(prefsMcp, "get_notification_preferences", {});
        const parsed = unwrapToolJson(raw);
        if (parsed && typeof parsed.enabled === "boolean") {
          enabled = parsed.enabled;
          minPriority = parsed.min_priority || "medium";
          cashThreshold = Number(parsed.cash_idle_threshold_pct ?? 15);
          concThreshold = Number(parsed.concentration_threshold_pct ?? 35);
          vetoConflict = Boolean(parsed.notify_on_veto_conflict ?? true);
          newsMatch = Boolean(parsed.notify_on_news_match ?? true);
        }
      }
    } catch {
      // keep local fallback
    }
  }

  onMount(() => {
    loadAll();
  });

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
      localStorage.setItem(
        TELEGRAM_CONFIG_KEY,
        JSON.stringify({
          enabled: telegramEnabled,
          chatId: telegramChatId.trim(),
        })
      );

      try {
        if (telegramBotToken.trim()) {
          await invoke("store_secret", {
            key: TELEGRAM_TOKEN_SECRET_KEY,
            value: telegramBotToken.trim(),
          });
        } else {
          await invoke("delete_secret", { key: TELEGRAM_TOKEN_SECRET_KEY });
        }
      } catch {
        // Ignore secret store errors outside Tauri
      }

      const mcpId = findMcpWithTool("update_notification_preferences");
      if (mcpId) {
        await pluginsStore.callTool(mcpId, "update_notification_preferences", payload);
        toastStore.success("Rules Saved", "Alert thresholds and notification channels updated.");
      } else {
        toastStore.info("Saved Locally", "Connect Staggi MCP to sync rules to the scanner.");
      }
    } catch (err: any) {
      toastStore.error("Failed to save rules", String(err?.message || err));
    } finally {
      saving = false;
    }
  }

  async function handleTestTelegram() {
    if (!telegramBotToken.trim() || !telegramChatId.trim()) {
      toastStore.warning("Missing Credentials", "Enter both Telegram Bot Token and Chat ID first.");
      return;
    }
    testingTelegram = true;
    try {
      const res = await sendTelegramNotification(
        "[HIGH] Concentration Alert • STG00158341",
        "Felipe Souza: BREIT position reached 41.2% of portfolio (limit: 35%). Review rebalance in Staggi.",
        telegramBotToken.trim(),
        telegramChatId.trim()
      );
      if (res.sent) {
        toastStore.success("Telegram Sent", "Test alert delivered to your Telegram chat.");
      } else {
        toastStore.error("Telegram Failed", res.error || "Could not deliver test message.");
      }
    } finally {
      testingTelegram = false;
    }
  }
</script>

<div class="space-y-4">
  <!-- Master Toggle Card -->
  <div class="rounded-2xl border border-white/[0.1] bg-[#16161a] p-4 flex items-center justify-between gap-4">
    <div class="flex items-center gap-3">
      <div class="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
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
  <div class="rounded-2xl border border-white/[0.1] bg-[#16161a] p-4 space-y-4 {!enabled ? 'opacity-50 pointer-events-none' : ''}">
    <div class="space-y-2">
      <div class="text-xs font-semibold text-zinc-200">Minimum Alert Severity</div>
      <div class="grid grid-cols-3 gap-2">
        {#each [
          { id: "high", label: "High Only", sub: "Critical drift & vetoes" },
          { id: "medium", label: "Medium & High", sub: "Balanced (Recommended)" },
          { id: "low", label: "All Alerts", sub: "Every detected signal" },
        ] as opt (opt.id)}
          <button
            type="button"
            onclick={() => (minPriority = opt.id as "high" | "medium" | "low")}
            class="rounded-xl border p-2.5 text-left transition-all cursor-pointer {minPriority === opt.id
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
        <p class="text-[10px] text-zinc-500">Alert when cash exceeds {cashThreshold}% of portfolio.</p>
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
        <p class="text-[10px] text-zinc-500">Alert when a single position exceeds {concThreshold}%.</p>
      </div>
    </div>

    <div class="space-y-2 pt-1">
      <div class="text-xs font-semibold text-zinc-200">Trigger Conditions</div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label class="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#101013] p-3 cursor-pointer hover:border-white/[0.15]">
          <div class="flex items-center gap-2.5">
            <ShieldAlert class="w-4 h-4 text-rose-400 shrink-0" />
            <div>
              <div class="text-xs font-medium text-zinc-200">Veto & Restriction Conflicts</div>
              <div class="text-[10px] text-zinc-500">Trigger when a holding violates Second Brain vetoes.</div>
            </div>
          </div>
          <input type="checkbox" bind:checked={vetoConflict} class="accent-emerald-500 h-4 w-4 cursor-pointer" />
        </label>

        <label class="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#101013] p-3 cursor-pointer hover:border-white/[0.15]">
          <div class="flex items-center gap-2.5">
            <Newspaper class="w-4 h-4 text-violet-400 shrink-0" />
            <div>
              <div class="text-xs font-medium text-zinc-200">Market News Impact</div>
              <div class="text-[10px] text-zinc-500">Trigger when breaking news matches a client's top holding.</div>
            </div>
          </div>
          <input type="checkbox" bind:checked={newsMatch} class="accent-emerald-500 h-4 w-4 cursor-pointer" />
        </label>
      </div>
    </div>

    <!-- Telegram Integration -->
    <div class="rounded-xl border border-white/[0.08] bg-[#101013] p-3.5 space-y-3">
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <div class="h-8 w-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
            <Send class="w-4 h-4 text-sky-400" />
          </div>
          <div>
            <div class="text-xs font-semibold text-zinc-100">Telegram Alerts</div>
            <div class="text-[10px] text-zinc-400">
              Forward account alerts directly to your Telegram bot or group chat.
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={telegramEnabled}
          aria-label="Enable Telegram alerts"
          onclick={() => (telegramEnabled = !telegramEnabled)}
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

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 {!telegramEnabled ? 'opacity-50 pointer-events-none' : ''}">
        <div class="space-y-1">
          <label for="telegram-bot-token" class="text-[10px] text-zinc-400 uppercase">
            Bot Token
          </label>
          <input
            id="telegram-bot-token"
            type="password"
            bind:value={telegramBotToken}
            autocomplete="off"
            placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
            class="w-full rounded-xl bg-[#18181c] border border-white/[0.1] px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-sky-500/50"
          />
        </div>
        <div class="space-y-1">
          <label for="telegram-chat-id" class="text-[10px] text-zinc-400 uppercase">
            Chat ID
          </label>
          <input
            id="telegram-chat-id"
            type="text"
            bind:value={telegramChatId}
            autocomplete="off"
            placeholder="e.g. 987654321 or -1001234567890"
            class="w-full rounded-xl bg-[#18181c] border border-white/[0.1] px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-sky-500/50"
          />
        </div>
      </div>

      <div class="flex items-center justify-between gap-2 {!telegramEnabled ? 'opacity-50 pointer-events-none' : ''}">
        <span class="text-[10px] text-zinc-500">
          Bot Token is stored securely in your OS keychain; alerts dispatch automatically alongside desktop banners.
        </span>
        <button
          type="button"
          onclick={handleTestTelegram}
          disabled={testingTelegram}
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-200 text-[11px] font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50"
        >
          <Send class="w-3 h-3" />
          <span>{testingTelegram ? "Sending..." : "Test Telegram"}</span>
        </button>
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
            toastStore.warning("OS notification permission not granted. Check System Settings -> Notifications.");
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
