<script lang="ts">
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";

  interface Props {
    currentPage?: number;
    totalItems: number;
    pageSize?: number;
  }

  let {
    currentPage = $bindable(1),
    totalItems,
    pageSize = 6,
  }: Props = $props();

  let totalPages = $derived(Math.max(1, Math.ceil(totalItems / pageSize)));
  let startItem = $derived(totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1);
  let endItem = $derived(Math.min(totalItems, currentPage * pageSize));

  $effect(() => {
    if (currentPage > totalPages) {
      currentPage = totalPages;
    } else if (currentPage < 1) {
      currentPage = 1;
    }
  });
</script>

{#if totalItems > pageSize}
  <div class="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px] text-zinc-400">
    <span>Showing {startItem}–{endItem} of {totalItems}</span>
    <div class="flex items-center gap-1.5">
      <button
        type="button"
        disabled={currentPage <= 1}
        onclick={() => (currentPage = Math.max(1, currentPage - 1))}
        class="flex items-center gap-0.5 px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-200 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
      >
        <ChevronLeft class="w-3.5 h-3.5" />
        <span>Prev</span>
      </button>
      <span class="px-2 font-mono text-zinc-300">Page {currentPage} / {totalPages}</span>
      <button
        type="button"
        disabled={currentPage >= totalPages}
        onclick={() => (currentPage = Math.min(totalPages, currentPage + 1))}
        class="flex items-center gap-0.5 px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-200 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
      >
        <span>Next</span>
        <ChevronRight class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
{/if}
