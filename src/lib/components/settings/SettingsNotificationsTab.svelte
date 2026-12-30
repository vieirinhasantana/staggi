<script lang="ts">
  import { onMount } from "svelte";
  import {
    Bell,
    Save,
    Check,
    RefreshCw,
    ShieldAlert,
    Newspaper,
    Wallet,
    PieChart,
  } from "@lucide/svelte";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { pluginsStore } from "$lib/services/pluginsState.svelte";
  import { findMcpWithTool } from "$lib/services/mcpBridge";
  import ListFilterToolbar from "./ListFilterToolbar.svelte";
  import ListPaginationBar from "./ListPaginationBar.svelte";

  interface NotificationItem {
    id: string;
    client_label: string;
    account_number?: string;
    priority: "high" | "medium" | "low";
    action_type: string;
    title: string;
    message: string;
    created_at: string;
  }

  let enabled = $state(true);
  let minPriority = $state<"high" | "medium" | "low">("medium");
  let cashThreshold = $state<number>(15);
  let concThreshold = $state<number>(35);
  let vetoConflict = $state(true);
  let newsMatch = $state(true);

  let saving = $state(false);
  let loadingAlerts = $state(false);
  let unreadCount = $state(0);
  let alerts = $state<NotificationItem[]>([]);
  let alertSearch = $state("");
  let alertFilter = $state("all");
  let alertPage = $state(1);
  const ALERT_PAGE_SIZE = 6;

  let filteredAlerts = $derived.by(() => {
    const q = alertSearch.trim().toLowerCase();
    return alerts.filter((a) => {
      if (alertFilter !== "all" && a.priority !== alertFilter) return false;
      if (!q) return true;
      return (
        a.client_label.toLowerCase().includes(q) ||
        (a.account_number || "").toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        a.message.toLowerCase().includes(q)
      );
    });
  });

  let pagedAlerts = $derived(
    filteredAlerts.slice((alertPage - 1) * ALERT_PAGE_SIZE, alertPage * ALERT_PAGE_SIZE)
  );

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
    loadingAlerts = true;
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

      const listMcp = findMcpWithTool("list_pending_notifications");
      if (listMcp) {
        const rawList = await pluginsStore.callTool(listMcp, "list_pending_notifications", {
          unread_only: true,
          limit: 50,
        });
        const parsedList = unwrapToolJson(rawList);
        if (parsedList && Array.isArray(parsedList.notifications)) {
          alerts = parsedList.notifications;
          unreadCount = Number(parsedList.unread_count ?? alerts.length);
        }
      }
    } catch {
      // keep local fallback
    } finally {
      loadingAlerts = false;
    }
  }

  onMount(() => {
    loadAll();
  });

  async function saveRules() {
    saving = true;
    const payload = {
      enabled,
      min_priority: minPriority,
      cash_idle_threshold_pct: Number(cashThreshold),
      concentration_threshold_pct: Number(concThreshold),
      notify_on_veto_conflict: vetoConflict,
      notify_on_news_match: newsMatch,
    };
    try {
      localStorage.setItem("staggi_notif_prefs", JSON.stringify(payload));
      const mcpId = findMcpWithTool("update_notification_preferences");
      if (mcpId) {
        await pluginsStore.callTool(mcpId, "update_notification_preferences", payload);
        toastStore.success("Rules Saved", "Event-driven account alert thresholds updated.");
      } else {
        toastStore.info("Saved Locally", "Connect Staggi MCP to sync rules to the scanner.");
      }
    } catch (err: any) {
      toastStore.error("Failed to save rules", String(err?.message || err));
    } finally {
      saving = false;
    }
  }

  async function markRead(id: string) {
    alerts = alerts.filter((a) => a.id !== id);
    unreadCount = Math.max(0, unreadCount - 1);
    const mcpId = findMcpWithTool("mark_notification_read");
    if (mcpId) {
      try {
        await pluginsStore.callTool(mcpId, "mark_notification_read", { notification_id: id });
      } catch {
        // silent
      }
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
          <span class="flex items-center gap-1.5 text-zinc-200 font-medium">
            <Wallet class="w-3.5 h-3.5 text-sky-400" />
            Idle Cash Threshold
          </span>
          <span class="font-mono font-semibold text-sky-300">≥ {cashThreshold}%</span>
        </div>
        <input
          type="range"
          min="5"
          max="50"
          step="1"
          bind:value={cashThreshold}
          class="w-full accent-sky-400 cursor-pointer"
        />
        <p class="text-[10px] text-zinc-500">Alert when unallocated cash exceeds {cashThreshold}% of portfolio.</p>
      </div>

      <div class="rounded-xl border border-white/[0.08] bg-[#101013] p-3 space-y-2">
        <div class="flex items-center justify-between text-xs">
          <span class="flex items-center gap-1.5 text-zinc-200 font-medium">
            <PieChart class="w-3.5 h-3.5 text-violet-400" />
            Concentration Threshold
          </span>
          <span class="font-mono font-semibold text-violet-300">&gt; {concThreshold}%</span>
        </div>
        <input
          type="range"
          min="10"
          max="80"
          step="1"
          bind:value={concThreshold}
          class="w-full accent-violet-400 cursor-pointer"
        />
        <p class="text-[10px] text-zinc-500">Alert when a single position exceeds {concThreshold}% weight.</p>
      </div>
    </div>

    <div class="space-y-2 pt-1">
      <div class="text-xs font-semibold text-zinc-200">Event Triggers</div>
      <div class="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#101013]">
        <label class="flex items-center justify-between px-3.5 py-2.5 cursor-pointer">
          <div class="flex items-center gap-2.5">
            <ShieldAlert class="w-4 h-4 text-rose-400 shrink-0" />
            <div>
              <div class="text-xs font-medium text-zinc-200">Veto &amp; Suitability Conflicts</div>
              <div class="text-[10px] text-zinc-500">Trigger immediately when a holding violates client exclusions.</div>
            </div>
          </div>
          <input type="checkbox" bind:checked={vetoConflict} class="accent-emerald-500 h-4 w-4 cursor-pointer" />
        </label>

        <label class="flex items-center justify-between px-3.5 py-2.5 cursor-pointer">
          <div class="flex items-center gap-2.5">
            <Newspaper class="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <div class="text-xs font-medium text-zinc-200">Market News Impact</div>
              <div class="text-[10px] text-zinc-500">Trigger when breaking news matches a client's top holding.</div>
            </div>
          </div>
          <input type="checkbox" bind:checked={newsMatch} class="accent-emerald-500 h-4 w-4 cursor-pointer" />
        </label>
      </div>
    </div>

    <div class="flex justify-end pt-1">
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

  <!-- Recent Unread Account Alerts -->
  <div class="rounded-2xl border border-white/[0.1] bg-[#16161a] p-4 space-y-3">
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2">
        <span class="text-xs font-semibold text-zinc-200">Recent Account Alerts</span>
        {#if unreadCount > 0}
          <span class="px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/35 text-amber-300 text-[10px] font-semibold">
            {unreadCount} unread
          </span>
        {/if}
      </div>
      <button
        type="button"
        onclick={loadAll}
        disabled={loadingAlerts}
        class="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
      >
        <RefreshCw class="w-3 h-3 {loadingAlerts ? 'animate-spin' : ''}" />
        <span>Refresh</span>
      </button>
    </div>

    {#if alerts.length === 0}
      <p class="text-xs text-zinc-500 py-2">
        {loadingAlerts ? "Loading alerts..." : "No unread account alerts."}
      </p>
    {:else}
      <ListFilterToolbar
        bind:searchQuery={alertSearch}
        bind:activeFilter={alertFilter}
        placeholder="Search alerts by client, account, or reason..."
        filters={[
          { id: "all", label: "All" },
          { id: "high", label: "High" },
          { id: "medium", label: "Medium" },
          { id: "low", label: "Low" },
        ]}
        onFilterChange={() => (alertPage = 1)}
      />
      {#if pagedAlerts.length === 0}
        <p class="text-xs text-zinc-500 py-3 text-center">No alerts match your filter.</p>
      {:else}
        <div class="space-y-1.5">
          {#each pagedAlerts as alert (alert.id)}
            <div class="flex items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#101013] px-3 py-2 text-xs">
              <div class="min-w-0 space-y-0.5">
                <div class="flex items-center gap-2">
                  <span class="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase {alert.priority === 'high'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'}">
                    {alert.priority}
                  </span>
                  <span class="font-medium text-zinc-100 truncate">{alert.title}</span>
                </div>
                <p class="text-[11px] text-zinc-400 line-clamp-1">{alert.message}</p>
              </div>
              <button
                type="button"
                onclick={() => markRead(alert.id)}
                title="Mark as read"
                class="p-1 rounded-lg text-zinc-400 hover:text-emerald-400 hover:bg-white/[0.06] shrink-0 cursor-pointer"
              >
                <Check class="w-3.5 h-3.5" />
              </button>
            </div>
          {/each}
        </div>
        <ListPaginationBar bind:currentPage={alertPage} totalItems={filteredAlerts.length} pageSize={ALERT_PAGE_SIZE} />
      {/if}
    {/if}
  </div>
</div>
