<script lang="ts">
  import type { ActionKey, AvailableAction } from "$lib/types";
  import { getActionDefinition, splitCardActions } from "$lib/services/actionRegistry";
  import { MoreHorizontal, Loader2 } from "@lucide/svelte";

  interface Props {
    actions: AvailableAction[];
    onExecute: (action: AvailableAction) => Promise<void> | void;
    compact?: boolean;
  }

  let { actions = [], onExecute, compact = false }: Props = $props();

  let executingKey = $state<string | null>(null);
  let menuOpen = $state(false);

  let grouped = $derived(splitCardActions(actions));

  async function trigger(action: AvailableAction) {
    if (executingKey) return; // Prevent double-submit
    executingKey = `${action.action_key}:${action.target_ref.entity_id}`;
    menuOpen = false;
    try {
      await onExecute(action);
    } finally {
      executingKey = null;
    }
  }

  function labelFor(key: ActionKey | string): string {
    return getActionDefinition(key)?.label ?? key;
  }
</script>

{#if grouped.primary || grouped.secondary.length > 0}
  <div class="relative flex flex-wrap items-center gap-1.5">
    {#if grouped.primary}
      {@const p = grouped.primary}
      {@const busy = executingKey === `${p.action_key}:${p.target_ref.entity_id}`}
      <button
        type="button"
        disabled={busy}
        onclick={() => trigger(p)}
        class="inline-flex items-center gap-1.5 rounded-md bg-white/[0.12] px-2.5 py-1 text-[11px] font-medium text-white border border-white/[0.2] hover:bg-white/[0.2] transition-colors disabled:opacity-50"
      >
        {#if busy}<Loader2 class="h-3 w-3 animate-spin" />{/if}
        <span>{labelFor(p.action_key)}</span>
      </button>
    {/if}

    {#each grouped.secondary as sec}
      {@const busy = executingKey === `${sec.action_key}:${sec.target_ref.entity_id}`}
      <button
        type="button"
        disabled={busy}
        onclick={() => trigger(sec)}
        class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#A6A4B4] hover:bg-white/[0.06] hover:text-[#F3F4F6] transition-colors disabled:opacity-50"
      >
        {#if busy}<Loader2 class="h-3 w-3 animate-spin" />{/if}
        <span>{labelFor(sec.action_key)}</span>
      </button>
    {/each}

    {#if grouped.overflow.length > 0 || (compact && grouped.secondary.length > 0)}
      {#if grouped.overflow.length > 0}
        <button
          type="button"
          onclick={() => (menuOpen = !menuOpen)}
          aria-label="More actions"
          class="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#A6A4B4] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
        >
          <MoreHorizontal class="h-3.5 w-3.5" />
        </button>
      {/if}
    {/if}

    {#if menuOpen && grouped.overflow.length > 0}
      <div class="absolute right-0 bottom-8 z-30 min-w-[160px] rounded-lg border border-white/[0.1] bg-[#121212] p-1 shadow-xl">
        {#each grouped.overflow as item}
          <button
            type="button"
            onclick={() => trigger(item)}
            class="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-[11px] text-[#F3F4F6] hover:bg-white/[0.08]"
          >
            {labelFor(item.action_key)}
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/if}
