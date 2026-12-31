<script lang="ts">
  import { Search, X } from "@lucide/svelte";

  export interface FilterOption {
    id: string;
    label: string;
  }

  interface Props {
    searchQuery?: string;
    placeholder?: string;
    filters?: FilterOption[];
    activeFilter?: string;
    onFilterChange?: () => void;
  }

  let {
    searchQuery = $bindable(""),
    placeholder = "Search...",
    filters = [],
    activeFilter = $bindable("all"),
    onFilterChange = () => {},
  }: Props = $props();
</script>

<div
  class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#16161a] px-3 py-2"
>
  <div class="relative flex-1 min-w-[180px]">
    <Search
      class="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
    />
    <input
      type="text"
      bind:value={searchQuery}
      oninput={() => onFilterChange()}
      {placeholder}
      class="w-full bg-[#0d0d10] border border-white/[0.08] rounded-lg pl-8 pr-7 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
    />
    {#if searchQuery}
      <button
        type="button"
        onclick={() => {
          searchQuery = "";
          onFilterChange();
        }}
        title="Clear search"
        class="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    {/if}
  </div>

  {#if filters.length > 0}
    <div class="flex items-center gap-1 flex-wrap">
      {#each filters as f (f.id)}
        <button
          type="button"
          onclick={() => {
            activeFilter = f.id;
            onFilterChange();
          }}
          class="px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer {activeFilter ===
          f.id
            ? 'bg-white text-black font-semibold'
            : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08]'}"
        >
          {f.label}
        </button>
      {/each}
    </div>
  {/if}
</div>
