<script lang="ts">
  import type {
    AvailableAction,
    DrawerContext,
    MarketOverviewData,
    StaggiDataMeta,
  } from "$lib/types";
  import { marketWorkspaceService } from "$lib/services/marketWorkspaceService.svelte";
  import { workflowService } from "$lib/services/workflowService.svelte";
  import TodayView from "./workspace/TodayView.svelte";
  import OverviewView from "./workspace/OverviewView.svelte";
  import MarketsView from "./workspace/MarketsView.svelte";
  import PortfoliosView from "./workspace/PortfoliosView.svelte";
  import ResearchView from "./workspace/ResearchView.svelte";

  interface Props {
    workspaceView: "today" | "overview" | "markets" | "portfolios" | "research";
    inlineOverview: MarketOverviewData | null;
    inlineMeta: StaggiDataMeta | null;
    inlineLoading: boolean;
    onUpdateOverview: (
      data: MarketOverviewData | null,
      meta: StaggiDataMeta | null,
      loading: boolean
    ) => void;
    onExecuteAction: (action: AvailableAction, label?: string) => Promise<void> | void;
    onAskPrompt: (prompt: string) => void;
    onOpenDrawer: (ctx: DrawerContext) => void;
  }

  let {
    workspaceView,
    inlineOverview,
    inlineMeta,
    inlineLoading,
    onUpdateOverview,
    onExecuteAction,
    onAskPrompt,
    onOpenDrawer,
  }: Props = $props();
</script>

<div
  class="w-full rounded-2xl border border-white/[0.08] bg-[#141414]/95 p-3.5 text-zinc-100 overflow-hidden animate-smooth-enter"
>
  {#if workspaceView === "today"}
    <TodayView {onExecuteAction} {onAskPrompt} />
  {:else if workspaceView === "overview"}
    <OverviewView
      overview={inlineOverview}
      meta={inlineMeta}
      reviews={workflowService.reviews}
      loading={inlineLoading}
      onRefresh={() => {
        onUpdateOverview(inlineOverview, inlineMeta, true);
        marketWorkspaceService.getOverview().then((res) => {
          onUpdateOverview(res.data, res.meta, false);
        });
      }}
      {onOpenDrawer}
      {onExecuteAction}
    />
  {:else if workspaceView === "markets"}
    <MarketsView overview={inlineOverview} meta={inlineMeta} {onOpenDrawer} {onExecuteAction} />
  {:else if workspaceView === "portfolios"}
    <PortfoliosView reviews={workflowService.reviews} {onOpenDrawer} {onExecuteAction} />
  {:else if workspaceView === "research"}
    <ResearchView overview={inlineOverview} {onOpenDrawer} {onExecuteAction} />
  {/if}
</div>
