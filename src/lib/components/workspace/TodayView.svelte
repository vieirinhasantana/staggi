<script lang="ts">
  import type { AdvisorTodayBrief, AvailableAction, StaggiDataMeta } from "$lib/types";
  import { workflowService } from "$lib/services/workflowService.svelte";
  import { ChevronRight, RefreshCw, Banknote, CalendarClock, Cake, Mail, MessageCircle, Loader2, CheckSquare, ShieldAlert } from "@lucide/svelte";

  interface Props {
    onExecuteAction: (action: AvailableAction, label?: string) => Promise<void> | void;
    onAskPrompt: (prompt: string) => void;
  }

  let { onExecuteAction, onAskPrompt }: Props = $props();

  let brief = $state<AdvisorTodayBrief | null>(null);
  let meta = $state<StaggiDataMeta | null>(null);
  let loading = $state(false);
  let loadError = $state<string | null>(null);
  let activeTab = $state<"priority" | "breaches" | "tasks" | "cash" | "care">("priority");

  async function loadToday() {
    loading = true;
    loadError = null;
    try {
      const res = await workflowService.getTodayBrief(5);
      brief = res.data;
      meta = res.meta;
    } catch (err) {
      brief = null;
      meta = null;
      loadError = err instanceof Error ? err.message : "Failed to load Today's Brief from Staggi MCP.";
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    loadToday();
  });

  async function openExternalUrl(url: string) {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  function sendBirthdayEmail(name: string, email: string, age?: number | null) {
    if (!email) return;
    const first = name.split(" ")[0];
    const subject = `Feliz Aniversário, ${first}! — Staggi Wealth Advisory`;
    const body = [
      `Olá ${first},`,
      "",
      `Desejamos a você um feliz aniversário${age ? ` pelos seus ${age} anos` : ""}, com muita saúde, conquistas e tranquilidade!`,
      "",
      "Conte sempre conosco para cuidar do seu patrimônio e dos seus próximos projetos.",
      "",
      "Um grande abraço,",
      "Staggi Wealth Advisory",
    ].join("\n");
    openExternalUrl(`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
  }

  function sendBirthdayWhatsApp(name: string, phone: string) {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) return;
    const waDigits = digits.length <= 11 && !digits.startsWith("55") ? `55${digits}` : digits;
    const first = name.split(" ")[0];
    const text = `Olá ${first}! Passando para desejar um feliz aniversário, muita saúde e sucesso! Grande abraço da equipe Staggi.`;
    openExternalUrl(`https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`);
  }

  const BENCHMARK_LABELS: Record<string, string> = {
    "^GSPC": "S&P 500",
    "^IXIC": "Nasdaq",
    "^VIX": "VIX",
    "CL=F": "WTI Oil",
    "BZ=F": "Brent Oil",
    "^BVSP": "IBOV",
    "BRL=X": "USD/BRL",
    "^TNX": "US 10Y",
    "GC=F": "Gold",
    "DX-Y.NYB": "DXY",
  };

  function formatBenchmarkLabel(symbol: string): string {
    return BENCHMARK_LABELS[symbol.toUpperCase()] ?? symbol;
  }

  function formatCompactNav(nav?: number | null, currency = "USD"): string {
    if (nav == null || nav <= 0) return "";
    const prefix = currency === "BRL" ? "R$ " : "$";
    if (nav >= 1_000_000) return `${prefix}${(nav / 1_000_000).toFixed(2)}M`;
    if (nav >= 1_000) return `${prefix}${(nav / 1_000).toFixed(0)}k`;
    return `${prefix}${nav.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  }
</script>

<div class="space-y-4 px-1 py-1">
  <!-- Header: Today + Market Regime + Refresh -->
  <div class="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-2.5">
    <div class="min-w-0">
      <div class="flex items-center gap-2">
        <span class="text-[13px] font-semibold text-white">Today's Brief</span>
        {#if brief}
          <span
            class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide {brief.market_regime === 'risk_on'
              ? 'bg-[#30D158]/15 text-[#30D158]'
              : brief.market_regime === 'risk_off'
                ? 'bg-[#FF453A]/15 text-[#FF453A]'
                : 'bg-[#FF9F0A]/15 text-[#FF9F0A]'}"
          >
            {brief.market_regime.replace("_", "-")}
          </span>
        {/if}
      </div>
      {#if brief}
        <p class="truncate text-[11px] text-white/55">{brief.market_rationale}</p>
        {#if brief.regime_playbook}
          <p class="mt-0.5 truncate text-[10.5px] text-white/75">
            <span class="font-medium text-white/90">Playbook:</span> {brief.regime_playbook}
          </p>
        {/if}
      {/if}
    </div>
    <button
      type="button"
      onclick={loadToday}
      disabled={loading}
      aria-label="Refresh today's brief"
      class="shrink-0 rounded-full p-1.5 text-white/45 hover:bg-white/[0.07] hover:text-white disabled:opacity-40 cursor-pointer"
    >
      <RefreshCw class="h-3.5 w-3.5 {loading ? 'animate-spin' : ''}" />
    </button>
  </div>

  {#if loading && !brief}
    <div class="rounded-2xl border border-white/[0.07] bg-[#121212]/90 px-4 py-3">
      <div class="flex items-center gap-2.5 text-xs text-zinc-300">
        <Loader2 class="h-3.5 w-3.5 animate-spin text-zinc-400 shrink-0" />
        <span class="font-medium tracking-wide">
          Loading Today's Brief, priority clients & market data...
        </span>
      </div>
    </div>
  {:else if loadError && !brief}
    <div class="flex items-center justify-between gap-3 rounded-2xl border border-[#FF453A]/25 bg-[#FF453A]/[0.07] px-4 py-3">
      <div class="min-w-0">
        <div class="text-xs font-semibold text-[#FF453A]">Unable to load live Today's Brief</div>
        <div class="mt-0.5 text-[11px] text-white/70">{loadError}</div>
      </div>
      <button
        type="button"
        onclick={loadToday}
        class="shrink-0 rounded-lg bg-white/[0.1] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-white/[0.18] cursor-pointer"
      >
        Retry
      </button>
    </div>
  {:else if brief}
    {@const totalIdleCash = (brief.idle_cash_clients ?? []).reduce((acc, c) => acc + c.cash_balance, 0)}
    {@const totalPayouts = (brief.upcoming_income ?? []).reduce((acc, i) => acc + i.estimated_amount, 0)}
    {@const careCount = (brief.upcoming_income?.length ?? 0) + (brief.upcoming_birthdays?.length ?? 0)}

    <!-- 1-Line Market Benchmarks -->
    <div class="flex items-center gap-3 overflow-x-auto border-b border-white/[0.06] pb-2.5 scrollbar-none">
      {#each brief.key_benchmarks as b}
        <button
          type="button"
          onclick={() => onAskPrompt(`Summarize today's move in ${formatBenchmarkLabel(b.symbol)} (${b.symbol}) and its portfolio impact.`)}
          class="flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-white/[0.05] cursor-pointer"
        >
          <span class="text-[11px] font-medium text-white/85">{formatBenchmarkLabel(b.symbol)}</span>
          <span class="tabular-nums text-[11px] text-white/55">{b.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
          {#if b.change_percent != null}
            <span class="rounded px-1.5 py-0.5 tabular-nums text-[10px] font-semibold {b.change_percent >= 0 ? 'bg-[#30D158]/15 text-[#30D158]' : 'bg-[#FF453A]/15 text-[#FF453A]'}">
              {b.change_percent >= 0 ? "+" : ""}{b.change_percent.toFixed(2)}%
            </span>
          {/if}
        </button>
      {/each}
    </div>

    <!-- 5 Interactive Summary Tabs -->
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-5">
      <button
        type="button"
        onclick={() => (activeTab = "priority")}
        class="rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer {activeTab === 'priority' ? 'border-white/30 bg-white/[0.08]' : 'border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05]'}"
      >
        <div class="text-[10px] text-white/45 uppercase tracking-wider">Priority</div>
        <div class="tabular-nums text-sm font-semibold text-white">{brief.priority_clients.length} clients</div>
      </button>
      <button
        type="button"
        onclick={() => (activeTab = "breaches")}
        class="rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer {activeTab === 'breaches' ? 'border-white/30 bg-white/[0.08]' : 'border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05]'}"
      >
        <div class="flex items-center gap-1.5 text-[10px] text-white/45 uppercase tracking-wider">
          <span>Breaches</span>
          {#if (brief.suitability_breaches?.length ?? 0) > 0}
            <span class="h-1.5 w-1.5 rounded-full bg-[#FF453A]"></span>
          {/if}
        </div>
        <div class="tabular-nums text-sm font-semibold {(brief.suitability_breaches?.length ?? 0) > 0 ? 'text-[#FF453A]' : 'text-white'}">
          {brief.suitability_breaches?.length ?? 0} alerts
        </div>
      </button>
      <button
        type="button"
        onclick={() => (activeTab = "tasks")}
        class="rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer {activeTab === 'tasks' ? 'border-white/30 bg-white/[0.08]' : 'border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05]'}"
      >
        <div class="text-[10px] text-white/45 uppercase tracking-wider">Tasks</div>
        <div class="tabular-nums text-sm font-semibold text-white">{brief.open_tasks?.length ?? 0} open</div>
      </button>
      <button
        type="button"
        onclick={() => (activeTab = "cash")}
        class="rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer {activeTab === 'cash' ? 'border-white/30 bg-white/[0.08]' : 'border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05]'}"
      >
        <div class="text-[10px] text-white/45 uppercase tracking-wider">Idle Cash</div>
        <div class="tabular-nums text-sm font-semibold text-amber-300">
          ${totalIdleCash.toLocaleString(undefined, { maximumFractionDigits: 0 })}
        </div>
      </button>
      <button
        type="button"
        onclick={() => (activeTab = "care")}
        class="rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer {activeTab === 'care' ? 'border-white/30 bg-white/[0.08]' : 'border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05]'}"
      >
        <div class="text-[10px] text-white/45 uppercase tracking-wider">Payouts</div>
        <div class="tabular-nums text-sm font-semibold text-[#30D158]">
          {totalPayouts > 0 ? `+$${totalPayouts.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : `${brief.upcoming_income?.length ?? 0} items`}
        </div>
      </button>
    </div>

    <!-- Focused Content Area -->
    {#if activeTab === "priority"}
      <div class="grid grid-cols-1 gap-5 md:grid-cols-12">
        <div class="md:col-span-7">
          <div class="mb-1.5 text-[11px] font-semibold text-white/50">Clients to Prioritize</div>
          {#if brief.priority_clients.length === 0}
            <p class="py-3 text-xs text-white/40">No urgent client alerts today.</p>
          {:else}
            <div class="divide-y divide-white/[0.06]">
              {#each brief.priority_clients as client (client.review_id)}
                <button
                  type="button"
                  onclick={() =>
                    onAskPrompt(
                      `Analyze ${client.portfolio_label} (${client.client_label}) regarding: ${client.reason}. Cross-check Second Brain, recommend concrete trade ideas or rebalance actions, and include client contact options.`
                    )
                  }
                  class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 -mx-2 text-left hover:bg-white/[0.05] active:scale-[0.99] transition-all duration-150 ease-out cursor-pointer"
                >
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="h-1.5 w-1.5 shrink-0 rounded-full {client.priority === 'high' ? 'bg-[#FF453A]' : 'bg-[#FF9F0A]'}"></span>
                      <span class="truncate text-[13px] font-medium text-white/95">{client.client_label}</span>
                      {#if client.account_number}
                        <span class="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-white/55">{client.account_number}</span>
                      {/if}
                      {#if client.nav}
                        <span class="shrink-0 tabular-nums text-[10px] font-medium text-white/60">NAV {formatCompactNav(client.nav, client.currency)}</span>
                      {/if}
                    </div>
                    <div class="truncate pl-3.5 text-[11px] text-white/50">{client.reason}</div>
                    {#if client.suggested_next_step}
                      <div class="truncate pl-3.5 text-[10px] text-white/70">Next: {client.suggested_next_step}</div>
                    {/if}
                  </div>
                  <ChevronRight class="h-4 w-4 shrink-0 text-white/30" />
                </button>
              {/each}
            </div>
          {/if}
          {#if (brief.upcoming_birthdays?.length ?? 0) > 0}
            <div class="mt-4 border-t border-white/[0.06] pt-3">
              <div class="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/55">
                <Cake class="h-3.5 w-3.5 text-pink-400" />
                <span>Client Care · Birthdays</span>
              </div>
              <div class="divide-y divide-white/[0.06]">
                {#each brief.upcoming_birthdays ?? [] as b (b.client_id)}
                  <div class="flex items-center justify-between gap-3 py-2">
                    <div class="min-w-0 space-y-0.5">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="text-xs font-medium text-white/95">{b.client_name}</span>
                        {#if b.account_number}
                          <span class="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-white/55">{b.account_number}</span>
                        {/if}
                        {#if b.nav}
                          <span class="tabular-nums text-[10px] text-white/60">NAV {formatCompactNav(b.nav, b.currency)}</span>
                        {/if}
                      </div>
                      <div class="text-[11px] text-white/55">
                        {b.days_until === 0 ? "Today!" : `In ${b.days_until}d`}
                        {b.age_turning ? ` · Turning ${b.age_turning}` : ""}
                      </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      {#if b.phone}
                        <button
                          type="button"
                          onclick={() => sendBirthdayWhatsApp(b.client_name, b.phone || "")}
                          title="Send birthday wishes on WhatsApp"
                          class="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                        >
                          <MessageCircle class="h-2.5 w-2.5" />
                          <span>WA</span>
                        </button>
                      {/if}
                      {#if b.email}
                        <button
                          type="button"
                          onclick={() => sendBirthdayEmail(b.client_name, b.email || "", b.age_turning)}
                          title="Send birthday email"
                          class="inline-flex items-center gap-1 rounded-full border border-white/25 px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-white/[0.08] cursor-pointer"
                        >
                          <Mail class="h-2.5 w-2.5" />
                          <span>Email</span>
                        </button>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            </div>
          {/if}
        </div>

        <div class="space-y-3 md:col-span-5">
          <div>
            <div class="mb-1.5 text-[11px] font-semibold text-white/50">Market Pulse</div>
            <div class="divide-y divide-white/[0.06]">
              {#each brief.top_headlines.slice(0, 3) as item (item.story_id)}
                <button
                  type="button"
                  onclick={() => onAskPrompt(`Explain the market and portfolio impact of: "${item.headline}"`)}
                  class="block w-full py-1.5 text-left hover:bg-white/[0.03] rounded px-1 -mx-1 cursor-pointer"
                >
                  <div class="line-clamp-1 text-xs font-medium text-white/90">{item.headline}</div>
                  <div class="text-[10px] text-white/45">{item.category} · {item.source_count} sources</div>
                </button>
              {/each}
            </div>
          </div>

          {#if brief.upcoming_events.length > 0}
            <div>
              <div class="mb-1 text-[11px] font-semibold text-white/50">Macro Calendar & Book Impact</div>
              <div class="divide-y divide-white/[0.06]">
                {#each brief.upcoming_events.slice(0, 3) as evt (evt.event_id)}
                  <button
                    type="button"
                    onclick={() =>
                      onAskPrompt(
                        `Prepare an executive macro playbook for ${evt.title} (${evt.country}) including consensus (${evt.consensus ?? 'N/A'}${evt.unit ?? ''}) and which clients in my book are most exposed.`
                      )
                    }
                    class="block w-full py-2 text-left hover:bg-white/[0.03] rounded px-1.5 -mx-1.5 cursor-pointer space-y-0.5"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="truncate text-xs font-medium text-white/90">{evt.country} · {evt.title}</span>
                      <span class="shrink-0 text-[10px] text-white/45">{new Date(evt.scheduled_at).toLocaleDateString()}</span>
                    </div>
                    {#if evt.consensus != null || (evt.affected_clients_count ?? 0) > 0}
                      <div class="flex flex-wrap items-center gap-2 text-[10px] text-white/55">
                        {#if evt.consensus != null}
                          <span>
                            Cons: <strong class="text-white/80">{evt.consensus}{evt.unit ?? ""}</strong>
                            {#if evt.forecast_min != null && evt.forecast_max != null}
                              ({evt.forecast_min}–{evt.forecast_max}{evt.unit ?? ""})
                            {/if}
                          </span>
                        {/if}
                        {#if (evt.affected_clients_count ?? 0) > 0}
                          <span class="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                            {evt.affected_clients_count} clients exposed
                          </span>
                        {/if}
                      </div>
                    {/if}
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      </div>
    {:else if activeTab === "breaches"}
      <div>
        <div class="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/55">
          <ShieldAlert class="h-3.5 w-3.5 text-[#FF453A]" />
          <span>Suitability & Mandate Breaches</span>
        </div>
        {#if (brief.suitability_breaches?.length ?? 0) === 0}
          <p class="py-3 text-xs text-white/40">All client portfolios are within suitability and concentration limits.</p>
        {:else}
          <div class="divide-y divide-white/[0.06]">
            {#each brief.suitability_breaches ?? [] as b (`${b.client_id}:${b.metric_label}`)}
              <div class="flex items-center justify-between gap-2 py-2">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="truncate text-xs font-medium text-white/95">{b.client_name}</span>
                    {#if b.account_number}
                      <span class="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-white/55">{b.account_number}</span>
                    {/if}
                    {#if b.nav}
                      <span class="tabular-nums text-[10px] font-medium text-white/60">NAV {formatCompactNav(b.nav, b.currency)}</span>
                    {/if}
                    <span class="rounded bg-white/[0.08] px-1.5 py-0.5 text-[9px] font-medium text-white/70">
                      {b.risk_profile}
                    </span>
                    <span class="rounded bg-[#FF453A]/15 px-1.5 py-0.5 tabular-nums text-[10px] font-semibold text-[#FF453A]">
                      {b.metric_label}: {b.current_pct.toFixed(1)}% / {b.limit_pct.toFixed(0)}% (+{b.excess_pct.toFixed(1)}%)
                    </span>
                  </div>
                  {#if b.suggested_action}
                    <div class="truncate text-[10px] text-white/50">{b.suggested_action}</div>
                  {/if}
                </div>
                <button
                  type="button"
                  onclick={() =>
                    onAskPrompt(
                      `Generate a rebalance proposal for ${b.client_name} (${b.account_number || b.client_id}) to fix ${b.breach_type} breach: ${b.metric_label} is at ${b.current_pct}% vs ${b.limit_pct}% limit (${b.risk_profile} profile). Respect Second Brain vetoes and include client contact options.`
                    )
                  }
                  class="shrink-0 rounded-full border border-white/25 px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  Rebalance
                </button>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {:else if activeTab === "tasks"}
      <div>
        <div class="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/50">
          <CheckSquare class="h-3.5 w-3.5 text-white/60" />
          <span>Action Checklist for Today</span>
        </div>
        {#if (brief.open_tasks?.length ?? 0) === 0}
          <p class="py-3 text-xs text-white/40">No open follow-up tasks for today.</p>
        {:else}
          <div class="divide-y divide-white/[0.06]">
            {#each brief.open_tasks ?? [] as task (task.task_id)}
              <button
                type="button"
                onclick={() =>
                  onAskPrompt(
                    `Help me complete this action item: "${task.title}". Check the client's Second Brain, portfolio, and draft the next message or proposal.`
                  )
                }
                class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 -mx-2 text-left hover:bg-white/[0.05] cursor-pointer"
              >
                <div class="min-w-0 flex items-center gap-2">
                  <span class="truncate text-xs text-white/90">{task.title}</span>
                  {#if task.account_number}
                    <span class="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-white/55">{task.account_number}</span>
                  {/if}
                  {#if task.nav}
                    <span class="shrink-0 tabular-nums text-[10px] text-white/60">NAV {formatCompactNav(task.nav, task.currency)}</span>
                  {/if}
                </div>
                <span class="shrink-0 rounded-full border border-white/25 px-2.5 py-0.5 text-[10px] font-medium text-white">
                  Act
                </span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {:else if activeTab === "cash"}
      <div>
        <div class="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/55">
          <Banknote class="h-3.5 w-3.5 text-amber-400" />
          <span>Clients with Idle Cash</span>
        </div>
        {#if (brief.idle_cash_clients?.length ?? 0) === 0}
          <p class="py-3 text-xs text-white/40">No idle cash alerts.</p>
        {:else}
          <div class="divide-y divide-white/[0.06]">
            {#each brief.idle_cash_clients ?? [] as c (c.client_id)}
              <div class="flex items-center justify-between gap-2 py-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate text-xs font-medium text-white/90">{c.client_name}</span>
                    {#if c.account_number}
                      <span class="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-white/55">{c.account_number}</span>
                    {/if}
                    {#if c.nav}
                      <span class="shrink-0 tabular-nums text-[10px] text-white/60">NAV {formatCompactNav(c.nav, c.currency)}</span>
                    {/if}
                  </div>
                  <div class="tabular-nums text-[10px] text-white/50">
                    ${c.cash_balance.toLocaleString(undefined, { maximumFractionDigits: 0 })} ({c.cash_pct}%)
                  </div>
                </div>
                <button
                  type="button"
                  onclick={() =>
                    onAskPrompt(
                      `Recommend tailored Trade Ideas to allocate idle cash ($${c.cash_balance.toLocaleString()}, ${c.cash_pct}%) for ${c.client_name} (${c.account_number || c.client_id}), respecting their Second Brain.`
                    )
                  }
                  class="shrink-0 rounded-full border border-white/25 px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  Allocate
                </button>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {:else}
      <div class="space-y-1.5">
        <div class="flex items-center gap-1.5 text-[11px] font-semibold text-white/55">
          <CalendarClock class="h-3.5 w-3.5 text-emerald-400" />
          <span>Dividends & Coupons</span>
        </div>
        {#if (brief.upcoming_income?.length ?? 0) === 0}
          <p class="py-2 text-xs text-white/40">No upcoming payouts.</p>
        {:else}
          <div class="divide-y divide-white/[0.06]">
            {#each (brief.upcoming_income ?? []).slice(0, 6) as inc, idx (`${inc.client_id}:${inc.ticker}:${idx}`)}
              <div class="flex items-center justify-between gap-3 py-2">
                <div class="min-w-0 space-y-0.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-xs font-medium text-white/95">{inc.client_name}</span>
                    {#if inc.account_number}
                      <span class="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-white/55">{inc.account_number}</span>
                    {/if}
                    {#if inc.nav}
                      <span class="tabular-nums text-[10px] text-white/60">NAV {formatCompactNav(inc.nav, inc.currency)}</span>
                    {/if}
                  </div>
                  <div class="tabular-nums text-[11px] text-white/55">
                    <span class="font-semibold text-emerald-300">{inc.ticker}</span> · {inc.event_type} · {inc.payment_date} · <span class="text-emerald-300">+${inc.estimated_amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onclick={() =>
                    onAskPrompt(
                      `${inc.client_name} (${inc.account_number || inc.client_id}) will receive $${inc.estimated_amount} from ${inc.ticker} (${inc.event_type}) on ${inc.payment_date}. Suggest how to reinvest it based on their Second Brain.`
                    )
                  }
                  class="shrink-0 rounded-full border border-white/25 px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  Reinvest
                </button>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  {/if}
</div>
