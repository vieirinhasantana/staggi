<script lang="ts">
  import type { FreshnessStatus } from "$lib/types";
  import { Clock, AlertTriangle, Radio } from "@lucide/svelte";

  interface Props {
    status?: FreshnessStatus;
    isDemo?: boolean;
    asOf?: string | null;
    providerName?: string | null;
    compact?: boolean;
  }

  let {
    status = "unknown",
    isDemo = false,
    asOf = null,
    providerName = null,
    compact = false,
  }: Props = $props();

  let badgeMeta = $derived.by(() => {
    if (isDemo) {
      return {
        label: "DEMO",
        cls: "bg-[#D6A35D]/15 text-[#D6A35D] border-[#D6A35D]/30",
        title: "Offline demonstration dataset — connect Staggi MCP for live data",
      };
    }
    switch (status) {
      case "fresh":
        return {
          label: "Live",
          cls: "bg-[#36B37E]/15 text-[#36B37E] border-[#36B37E]/30",
          title: "Real-time / fresh feed",
        };
      case "delayed":
        return {
          label: "Delayed",
          cls: "bg-[#7D9BE8]/15 text-[#7D9BE8] border-[#7D9BE8]/30",
          title: "Delayed market feed",
        };
      case "stale":
        return {
          label: "Stale",
          cls: "bg-[#E05D63]/15 text-[#E05D63] border-[#E05D63]/30",
          title: "Cached data past TTL",
        };
      default:
        return {
          label: "Unknown",
          cls: "bg-white/[0.06] text-[#A6A4B4] border-white/[0.1]",
          title: "Freshness not reported",
        };
    }
  });

  let formattedTime = $derived.by(() => {
    if (!asOf) return "";
    try {
      return new Date(asOf).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  });
</script>

<span
  class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-wide {badgeMeta.cls}"
  title={badgeMeta.title}
>
  {#if isDemo || status === "stale"}
    <AlertTriangle class="h-2.5 w-2.5" />
  {:else if status === "fresh"}
    <Radio class="h-2.5 w-2.5" />
  {:else}
    <Clock class="h-2.5 w-2.5" />
  {/if}
  <span>{badgeMeta.label}</span>
  {#if !compact && providerName}
    <span class="opacity-75">· {providerName}</span>
  {/if}
  {#if !compact && formattedTime}
    <span class="tabular-nums opacity-75">· {formattedTime}</span>
  {/if}
</span>
