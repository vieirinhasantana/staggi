<script lang="ts">
  import type {
    AvailableAction,
    DrawerContext,
    EconomicEvent,
    MacroDriver,
    MarketOverviewData,
    NewsStory,
  } from "$lib/types";
  import { ChevronRight } from "@lucide/svelte";

  interface Props {
    overview: MarketOverviewData | null;
    onOpenDrawer: (ctx: DrawerContext) => void;
    onExecuteAction: (action: AvailableAction, label?: string) => Promise<void> | void;
  }

  let { overview, onOpenDrawer, onExecuteAction }: Props = $props();

  let selectedCategory = $state<string>("All");
  let categories = $derived.by(() => {
    const cats = new Set<string>(["All"]);
    for (const s of overview?.top_stories ?? []) cats.add(s.category);
    return Array.from(cats);
  });

  let filteredStories = $derived<NewsStory[]>(
    (overview?.top_stories ?? []).filter(
      (s) => selectedCategory === "All" || s.category === selectedCategory
    )
  );
  let drivers = $derived<MacroDriver[]>(overview?.macro_drivers ?? []);
  let events = $derived<EconomicEvent[]>(overview?.next_events ?? []);
</script>

<div class="space-y-4 px-1 py-1">
  <div class="inline-flex flex-wrap rounded-lg bg-white/[0.05] p-0.5">
    {#each categories as cat (cat)}
      <button
        type="button"
        onclick={() => (selectedCategory = cat)}
        class="rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer {selectedCategory ===
        cat
          ? 'bg-white/[0.14] text-white'
          : 'text-white/55 hover:text-white'}"
      >
        {cat}
      </button>
    {/each}
  </div>

  <div class="grid grid-cols-1 gap-6 md:grid-cols-12">
    <div class="md:col-span-7">
      <h2 class="mb-2 text-[12px] font-semibold text-white/50">News Stories</h2>
      <div class="divide-y divide-white/[0.06]">
        {#each filteredStories as story (story.story_id)}
          <button
            type="button"
            onclick={() => onOpenDrawer({ kind: "story", story })}
            class="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 -mx-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div class="min-w-0">
              <div class="text-[13px] font-medium text-white/95 line-clamp-1">{story.headline}</div>
              <div class="text-[11px] text-white/45">
                {story.category} · {story.source_count} sources
              </div>
            </div>
            <ChevronRight class="h-4 w-4 shrink-0 text-white/30" />
          </button>
        {/each}
      </div>
    </div>

    <div class="space-y-5 md:col-span-5">
      <div>
        <h2 class="mb-2 text-[12px] font-semibold text-white/50">Macro Drivers</h2>
        <div class="divide-y divide-white/[0.06]">
          {#each drivers.slice(0, 5) as drv (drv.driver_id)}
            <button
              type="button"
              onclick={() => onOpenDrawer({ kind: "driver", driver: drv })}
              class="flex w-full items-center justify-between py-2 text-left hover:bg-white/[0.03] rounded-md px-1 -mx-1 cursor-pointer"
            >
              <span class="truncate text-xs text-white/90">{drv.name}</span>
              <span class="shrink-0 text-[10px] capitalize text-white/55">{drv.state}</span>
            </button>
          {/each}
        </div>
      </div>

      <div>
        <h2 class="mb-2 text-[12px] font-semibold text-white/50">Economic Calendar</h2>
        <div class="divide-y divide-white/[0.06]">
          {#each events as evt (evt.event_id)}
            <div class="flex items-center justify-between gap-2 py-2">
              <div class="min-w-0">
                <div class="truncate text-xs font-medium text-white/90">
                  {evt.country} · {evt.title}
                </div>
                <div class="text-[10px] text-white/45">
                  {new Date(evt.scheduled_at).toLocaleDateString()}
                </div>
              </div>
              {#if evt.available_actions[0]}
                <button
                  type="button"
                  onclick={() => onExecuteAction(evt.available_actions[0], evt.title)}
                  class="shrink-0 text-[11px] text-white/80 hover:underline cursor-pointer"
                >
                  Briefing
                </button>
              {/if}
            </div>
          {/each}
        </div>
      </div>
    </div>
  </div>
</div>
