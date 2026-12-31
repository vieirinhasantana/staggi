<script lang="ts">
  import { fly } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { Zap, Server } from "@lucide/svelte";
  import type { SkillDefinition } from "$lib/services/pluginsState.svelte";

  interface Props {
    skills: SkillDefinition[];
    selectedIndex: number;
    instantViewSlugs: Set<string>;
    getSkillSlug: (skill: SkillDefinition) => string;
    getMcpAccessBadge: (mcpDep?: string) => {
      label: string;
      connected: boolean;
      isLocal: boolean;
    };
    onSelect: (skill: SkillDefinition) => void;
    onHoverIndex: (idx: number) => void;
  }

  let {
    skills,
    selectedIndex,
    instantViewSlugs,
    getSkillSlug,
    getMcpAccessBadge,
    onSelect,
    onHoverIndex,
  }: Props = $props();
</script>

<div
  transition:fly={{ y: -6, duration: 160, easing: cubicOut }}
  class="absolute left-3 right-3 top-[102%] z-50 rounded-2xl border border-white/[0.14] bg-[#121212]/98 p-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.85)] backdrop-blur-2xl space-y-1.5 text-xs select-none"
>
  <div
    class="flex items-center justify-between px-2 py-1 border-b border-white/[0.08] text-[11px] text-zinc-400"
  >
    <span class="flex items-center gap-1.5 text-white font-semibold">
      <Zap class="w-3.5 h-3.5 text-white" />
      Commands & Skills ({skills.length})
    </span>
    <span class="text-[10px] text-zinc-500 font-sans"> ↑↓ Navigate • ↵ or Tab to select </span>
  </div>

  <div class="max-h-64 overflow-y-auto space-y-1 p-1">
    {#each skills as skill, idx (skill.id ?? `${skill.name}-${idx}`)}
      {@const slug = getSkillSlug(skill)}
      {@const isInstant = instantViewSlugs.has(slug.toLowerCase())}
      {@const mcpBadge = getMcpAccessBadge(skill.mcpDependency)}
      <div
        role="button"
        tabindex="0"
        onclick={() => onSelect(skill)}
        onmouseenter={() => onHoverIndex(idx)}
        onkeydown={(e) => {
          if (e.key === "Enter" || e.key === " ") onSelect(skill);
        }}
        class="flex items-start justify-between p-2.5 rounded-xl transition-all cursor-pointer {selectedIndex ===
        idx
          ? 'bg-white/[0.06] border border-white/40 text-white shadow-sm'
          : 'hover:bg-white/[0.05] border border-transparent text-zinc-300'}"
      >
        <div class="space-y-1 min-w-0 flex-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span
              class="px-2 py-0.5 rounded-md text-[11px] font-bold {selectedIndex === idx
                ? 'bg-white text-[#0d0d0d] shadow-sm'
                : 'bg-transparent border border-white/25 text-white'}"
            >
              /{slug}
            </span>
            <span class="font-semibold text-xs text-zinc-100 truncate">{skill.name}</span>
            <span
              class="text-[9px] px-1.5 py-0.5 rounded border {isInstant
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-violet-500/10 text-violet-300 border-violet-500/30'}"
            >
              {isInstant ? "Instant View" : "AI Skill"}
            </span>
          </div>
          <p class="text-[11px] text-zinc-400 font-sans leading-snug line-clamp-2 pl-0.5">
            {skill.description}
          </p>
          <div class="flex items-center gap-1.5 pl-0.5 pt-0.5 text-[10px]">
            <span
              class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border {mcpBadge.isLocal
                ? 'bg-white/[0.03] text-zinc-400 border-white/[0.08]'
                : mcpBadge.connected
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/25'}"
              title={mcpBadge.isLocal
                ? "Runs locally without external MCP"
                : mcpBadge.connected
                  ? "Required MCP is active"
                  : "Required MCP is inactive or not connected"}
            >
              <Server class="w-2.5 h-2.5 shrink-0" />
              <span>{mcpBadge.label}</span>
              {#if !mcpBadge.isLocal}
                <span class="text-[9px] opacity-80">
                  • {mcpBadge.connected ? "Active" : "Offline"}
                </span>
              {/if}
            </span>
          </div>
        </div>
        {#if selectedIndex === idx}
          <span class="text-[10px] text-white/70 font-sans self-center pl-2 shrink-0">
            ↵ Select
          </span>
        {/if}
      </div>
    {/each}
  </div>
</div>
