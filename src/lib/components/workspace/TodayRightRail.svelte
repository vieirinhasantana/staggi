<script lang="ts">
  import type { AdvisorTodayBrief } from "$lib/types";
  import {
    CheckSquare,
    TrendingUp,
    Calendar,
    CalendarClock,
    Banknote,
    ExternalLink,
  } from "@lucide/svelte";

  type TodayTab = "all" | "priority" | "breaches" | "tasks" | "cash" | "care";

  interface Props {
    brief: AdvisorTodayBrief;
    activeTab: TodayTab;
    onSetTab: (tab: TodayTab) => void;
    onAskPrompt: (prompt: string) => void;
    onOpenExternal: (url: string) => Promise<void> | void;
  }

  let { brief, activeTab, onSetTab, onAskPrompt, onOpenExternal }: Props = $props();
</script>

<!-- Right Column: Open Tasks + Market Pulse + Macro Calendar + Upcoming Payouts -->
<div class="space-y-3 md:col-span-5">
  {#if activeTab === "all" && (brief.open_tasks?.length ?? 0) > 0}
    <div class="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <div class="mb-1.5 flex items-center justify-between">
        <span
          class="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/60"
        >
          <CheckSquare class="h-3.5 w-3.5 text-sky-400" />
          <span>Open Tasks</span>
        </span>
        <button
          type="button"
          onclick={() => onSetTab("tasks")}
          class="text-[10px] text-white/55 hover:text-white cursor-pointer"
        >
          View all ({brief.open_tasks?.length})
        </button>
      </div>
      <div class="divide-y divide-white/[0.06]">
        {#each (brief.open_tasks ?? []).slice(0, 4) as task (task.task_id)}
          <button
            type="button"
            onclick={() =>
              onAskPrompt(
                `Help me complete this action item: "${task.title}". Check the client's Second Brain, portfolio, and draft the next message or proposal.`
              )}
            class="flex w-full items-center justify-between gap-2 py-1.5 text-left hover:bg-white/[0.04] rounded px-1 -mx-1 cursor-pointer"
          >
            <span class="text-xs text-white/90 line-clamp-1">{task.title}</span>
            <span
              class="shrink-0 rounded-full border border-white/20 px-2 py-0.5 text-[9.5px] font-medium text-white/80"
            >
              Act
            </span>
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <div class="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
    <div class="mb-1.5 flex items-center justify-between gap-2">
      <span
        class="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/60"
      >
        <TrendingUp class="h-3.5 w-3.5 text-emerald-400" />
        <span>Market Pulse</span>
      </span>
      <button
        type="button"
        onclick={() => onAskPrompt("/news")}
        class="text-[10px] text-emerald-300/80 hover:text-emerald-200 cursor-pointer"
      >
        /news →
      </button>
    </div>
    {#if brief.top_headlines.length === 0}
      <p class="py-1 text-xs text-white/40">No recent headlines available.</p>
    {:else}
      <div class="divide-y divide-white/[0.06]">
        {#each brief.top_headlines.slice(0, 4) as item (item.story_id)}
          <div class="flex items-start justify-between gap-2 py-1.5">
            <button
              type="button"
              onclick={() =>
                onAskPrompt(`Explain the market and portfolio impact of: "${item.headline}"`)}
              class="min-w-0 flex-1 text-left hover:bg-white/[0.04] rounded px-1 -mx-1 cursor-pointer"
            >
              <div class="line-clamp-2 text-[11.5px] leading-snug font-medium text-white/90">
                {item.headline}
              </div>
              <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-white/45">
                <span>{item.publisher || item.category} · {item.source_count} sources</span>
                {#if (item.affected_clients_count ?? 0) > 0}
                  <span
                    class="rounded bg-emerald-500/15 px-1.5 py-0.2 text-emerald-300 font-medium"
                  >
                    {item.affected_clients_count} clients exposed
                  </span>
                {/if}
              </div>
            </button>
            {#if item.url}
              <button
                type="button"
                onclick={() => onOpenExternal(item.url || "")}
                title="Open full article"
                class="mt-0.5 shrink-0 rounded-md border border-white/15 p-1 text-white/60 hover:bg-white/[0.08] hover:text-white cursor-pointer"
              >
                <ExternalLink class="h-3 w-3" />
              </button>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>

  {#if brief.upcoming_events.length > 0}
    <div class="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <div
        class="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/60"
      >
        <Calendar class="h-3.5 w-3.5 text-violet-400" />
        <span>Macro Calendar &amp; Book Impact</span>
      </div>
      <div class="divide-y divide-white/[0.06]">
        {#each brief.upcoming_events.slice(0, 4) as evt (evt.event_id)}
          <button
            type="button"
            onclick={() =>
              onAskPrompt(
                `Prepare an executive macro playbook for ${evt.title} (${evt.country}) including consensus (${evt.consensus ?? "N/A"}${evt.unit ?? ""}) and which clients in my book are most exposed.`
              )}
            class="block w-full py-1.5 text-left hover:bg-white/[0.04] rounded px-1 -mx-1 cursor-pointer space-y-0.5"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="truncate text-[11.5px] font-medium text-white/90">
                {evt.country} · {evt.title}
              </span>
              <span class="shrink-0 text-[10px] text-white/45">
                {new Date(evt.scheduled_at).toLocaleDateString()}
              </span>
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

  {#if activeTab === "all" && (brief.upcoming_income?.length ?? 0) > 0}
    <div class="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <div class="mb-1.5 flex items-center justify-between">
        <span
          class="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300"
        >
          <CalendarClock class="h-3.5 w-3.5" />
          <span>Upcoming Payouts</span>
        </span>
        <button
          type="button"
          onclick={() => onSetTab("care")}
          class="text-[10px] text-white/55 hover:text-white cursor-pointer"
        >
          View all
        </button>
      </div>
      <div class="divide-y divide-white/[0.06]">
        {#each (brief.upcoming_income ?? []).slice(0, 3) as inc, idx (`${inc.client_id}:${inc.ticker}:${idx}`)}
          <div class="flex items-center justify-between gap-2 py-1.5">
            <div class="min-w-0">
              <div class="truncate text-xs font-medium text-white/90">{inc.client_name}</div>
              <div class="tabular-nums text-[10.5px] text-emerald-300/90">
                {inc.ticker} · +${inc.estimated_amount.toLocaleString(undefined, {
                  maximumFractionDigits: 2,
                })} ({inc.payment_date})
              </div>
            </div>
            <button
              type="button"
              onclick={() =>
                onAskPrompt(
                  `${inc.client_name} (${inc.account_number || inc.client_id}) will receive $${inc.estimated_amount} from ${inc.ticker} (${inc.event_type}) on ${inc.payment_date}. Suggest how to reinvest it based on their Second Brain.`
                )}
              class="shrink-0 rounded-full border border-white/20 px-2 py-0.5 text-[9.5px] font-medium text-white hover:bg-white/[0.08] cursor-pointer"
            >
              Reinvest
            </button>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
