<script lang="ts">
  import type { AvailableAction, EconomicEvent } from "$lib/types";
  import { Loader2 } from "@lucide/svelte";

  interface Props {
    events: EconomicEvent[];
    loading?: boolean;
    onExecuteAction: (action: AvailableAction, label?: string) => Promise<void> | void;
  }

  let { events, loading = false, onExecuteAction }: Props = $props();
</script>

<div class="space-y-3 px-1 py-1">
  {#if loading && events.length === 0}
    <div class="flex items-center gap-2 py-6 text-xs text-white/60">
      <Loader2 class="h-3.5 w-3.5 animate-spin" />
      <span>Loading institutional macro calendar & book sensitivity...</span>
    </div>
  {:else}
    {#each events as evt (evt.event_id)}
      <div class="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 space-y-2.5">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-2">
              <span
                class="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-semibold text-white/80"
              >
                {evt.country}
              </span>
              <span class="text-xs font-semibold text-white">{evt.title}</span>
              <span
                class="rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase {evt.importance ===
                'high'
                  ? 'bg-[#FF453A]/15 text-[#FF453A]'
                  : 'bg-white/[0.06] text-white/60'}"
              >
                {evt.importance}
              </span>
            </div>
            <div class="mt-0.5 text-[11px] text-white/45">
              {new Date(evt.scheduled_at).toLocaleString()} ({evt.timezone}) · {evt.category}
            </div>
          </div>
          <div class="flex items-center gap-3 text-[11px] tabular-nums">
            {#if evt.previous != null}
              <div>
                <span class="text-white/45">Prev:</span>
                <span class="text-white/85">{evt.previous}{evt.unit ?? ""}</span>
              </div>
            {/if}
            {#if evt.consensus != null}
              <div>
                <span class="text-white/45">Cons:</span>
                <span class="font-semibold text-white">{evt.consensus}{evt.unit ?? ""}</span>
              </div>
            {/if}
            {#if evt.forecast_min != null && evt.forecast_max != null}
              <div>
                <span class="text-white/45">Range:</span>
                <span class="text-white/75">
                  {evt.forecast_min}–{evt.forecast_max}{evt.unit ?? ""}
                </span>
              </div>
            {/if}
          </div>
        </div>

        {#if evt.playbook_hawkish || evt.playbook_dovish}
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px]">
            {#if evt.playbook_hawkish}
              <div class="rounded-lg bg-[#FF453A]/[0.07] border border-[#FF453A]/20 px-2.5 py-1.5">
                <span class="font-semibold text-[#FF453A]">Hawkish / Above:</span>
                <span class="text-white/75"> {evt.playbook_hawkish}</span>
              </div>
            {/if}
            {#if evt.playbook_dovish}
              <div class="rounded-lg bg-[#30D158]/[0.07] border border-[#30D158]/20 px-2.5 py-1.5">
                <span class="font-semibold text-[#30D158]">Dovish / Below:</span>
                <span class="text-white/75"> {evt.playbook_dovish}</span>
              </div>
            {/if}
          </div>
        {/if}

        {#if evt.affected_clients && evt.affected_clients.length > 0}
          <div class="border-t border-white/[0.06] pt-2">
            <div class="mb-1 text-[10px] font-semibold uppercase tracking-wider text-white/45">
              Book Exposure (Top by NAV)
            </div>
            <div class="flex flex-wrap gap-1.5">
              {#each evt.affected_clients as c (c.client_id)}
                <button
                  type="button"
                  onclick={() =>
                    onExecuteAction(
                      {
                        action_key: "assistant.ask_with_context",
                        target_ref: { entity_type: "client", entity_id: c.client_id },
                        reason_code: "MACRO_EVENT_IMPACT",
                        availability: "available",
                        confirmation_level: "none",
                      },
                      c.suggested_prompt
                    )}
                  class="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-left text-[10.5px] text-white/85 hover:bg-white/[0.09] cursor-pointer"
                >
                  <span class="font-medium">{c.client_name}</span>
                  {#if c.account_number}<span class="text-white/45">
                      ({c.account_number})
                    </span>{/if}
                  <span class="text-white/55"> · {c.exposure_reason}</span>
                </button>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    {/each}
  {/if}
</div>
