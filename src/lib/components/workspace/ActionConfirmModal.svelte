<script lang="ts">
  import type { AvailableAction } from "$lib/types";
  import { getActionDefinition } from "$lib/services/actionRegistry";
  import { ShieldCheck } from "@lucide/svelte";
  import { fade, scale } from "svelte/transition";
  import { cubicOut } from "svelte/easing";

  interface Props {
    action: AvailableAction | null;
    contextLabel?: string;
    onConfirm: (action: AvailableAction, note: string) => Promise<void> | void;
    onCancel: () => void;
  }

  let { action, contextLabel = "", onConfirm, onCancel }: Props = $props();
  let note = $state("");
  let submitting = $state(false);

  let def = $derived(action ? getActionDefinition(action.action_key) : null);

  async function handleConfirm() {
    if (!action || submitting) return;
    submitting = true;
    try {
      await onConfirm(action, note);
      note = "";
    } finally {
      submitting = false;
    }
  }
</script>

{#if action}
  <div
    transition:fade={{ duration: 140 }}
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
  >
    <div
      transition:scale={{ start: 0.96, duration: 180, easing: cubicOut }}
      class="w-full max-w-md rounded-xl border border-white/[0.1] bg-[#121212] p-5 shadow-2xl"
    >
      <div class="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-100">
        <ShieldCheck class="h-4 w-4 text-zinc-300" />
        <span>Confirm {def?.label ?? action.action_key}</span>
      </div>

      <p class="mb-3 text-xs text-zinc-400">
        Target: <span class="font-medium text-zinc-100">
          {contextLabel || action.target_ref.entity_id}
        </span>
      </p>

      <label class="mb-4 block text-xs text-zinc-400">
        <span>Advisor note / rationale (optional)</span>
        <input
          type="text"
          bind:value={note}
          placeholder="e.g., Follow up on duration exposure before Copom"
          class="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#171717] px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-white/30 focus:outline-none"
        />
      </label>

      <div class="flex justify-end gap-2">
        <button
          type="button"
          onclick={onCancel}
          class="rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs font-medium text-zinc-400 hover:bg-white/[0.06]"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={submitting}
          onclick={handleConfirm}
          class="rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-[#171717] hover:bg-zinc-200 disabled:opacity-50"
        >
          {submitting ? "Executing..." : "Confirm"}
        </button>
      </div>
    </div>
  </div>
{/if}
