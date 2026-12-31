<script lang="ts">
  import type { AnalysisRunState } from "$lib/types";
  import {
    CheckCircle2,
    Circle,
    Loader2,
    AlertCircle,
    PauseCircle,
    XCircle,
    RotateCcw,
  } from "@lucide/svelte";

  interface Props {
    run: AnalysisRunState;
    onCancel?: (runId: string) => void;
    onRetry?: (runId: string) => void;
    onOpenResult?: (run: AnalysisRunState) => void;
  }

  let { run, onCancel, onRetry, onOpenResult }: Props = $props();

  const STEP_LABELS: Record<string, string> = {
    load_portfolio: "Loading portfolio positions & base currency",
    validate_data: "Validating data completeness & freshness",
    normalize_instruments: "Normalizing instruments and currencies",
    calculate_exposures: "Calculating allocation and factor exposures",
    evaluate_risk_guidelines: "Evaluating risk and investment guidelines",
    run_scenarios: "Running scenarios and stress tests",
    consolidate_findings: "Consolidating evidence and findings",
    prepare_review: "Preparing portfolio review",
  };

  function stepLabel(key: string): string {
    return STEP_LABELS[key] ?? key.replace(/_/g, " ");
  }

  let activeStepTitle = $derived.by(() => {
    const running = run.steps.find((s) => s.status === "running");
    if (running) return stepLabel(running.step_key);
    const last = run.steps[run.steps.length - 1];
    return last ? stepLabel(last.step_key) : "Working on it...";
  });
</script>

<div class="rounded-xl bg-white/[0.04] p-4">
  <div class="mb-3 flex items-center justify-between gap-2">
    <div>
      <div class="text-xs font-semibold text-[#F3F4F6]">
        {run.analysis_type === "live_execution"
          ? activeStepTitle
          : `Analyzing portfolio · ${run.subject_id}`}
      </div>
      <div class="text-[11px] text-[#A6A4B4] tabular-nums">
        {run.completed_steps} of {run.total_steps} steps completed
        {#if run.status === "completed"}
          · <span class="text-white">Completed</span>
        {:else if run.status === "failed"}
          · <span class="text-white/70">Failed</span>
        {:else if run.status === "waiting_for_input"}
          · <span class="text-white/80">Waiting for input</span>
        {:else if run.status === "cancelled"}
          · <span class="text-white/50">Cancelled</span>
        {/if}
      </div>
    </div>

    <div class="flex items-center gap-2">
      {#if run.status === "running" || run.status === "queued"}
        {#if onCancel}
          <button
            type="button"
            onclick={() => onCancel(run.run_id)}
            class="rounded-md border border-white/[0.1] px-2.5 py-1 text-[11px] text-[#A6A4B4] hover:bg-white/[0.06]"
          >
            Cancel
          </button>
        {/if}
      {:else if run.status === "failed" && onRetry}
        <button
          type="button"
          onclick={() => onRetry(run.run_id)}
          class="inline-flex items-center gap-1 rounded-md bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-white border border-white/[0.2] hover:bg-white/[0.15]"
        >
          <RotateCcw class="h-3 w-3" />
          Retry step
        </button>
      {:else if run.status === "completed" && onOpenResult}
        <button
          type="button"
          onclick={() => onOpenResult(run)}
          class="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0d0d0d] hover:bg-zinc-200"
        >
          Open analysis
        </button>
      {/if}
    </div>
  </div>

  <ul class="space-y-1.5">
    {#each run.steps as step (step.step_id)}
      <li class="flex items-start gap-2 text-xs">
        <span class="mt-0.5 shrink-0">
          {#if step.status === "completed"}
            <CheckCircle2 class="h-3.5 w-3.5 text-white" />
          {:else if step.status === "running"}
            <Loader2 class="h-3.5 w-3.5 animate-spin text-white/80" />
          {:else if step.status === "failed"}
            <AlertCircle class="h-3.5 w-3.5 text-white/70" />
          {:else if step.status === "waiting_for_input"}
            <PauseCircle class="h-3.5 w-3.5 text-white/70" />
          {:else if step.status === "cancelled" || step.status === "skipped"}
            <XCircle class="h-3.5 w-3.5 text-[#A6A4B4]/60" />
          {:else}
            <Circle class="h-3.5 w-3.5 text-[#A6A4B4]/40" />
          {/if}
        </span>

        <div class="min-w-0 flex-1">
          <div
            class={step.status === "completed"
              ? "text-[#F3F4F6]"
              : step.status === "running"
                ? "font-medium text-[#F3F4F6]"
                : "text-[#A6A4B4]"}
          >
            {stepLabel(step.step_key)}
          </div>
          {#if step.summary && step.status !== "pending"}
            <div class="text-[10px] text-[#A6A4B4]/80">{step.summary}</div>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
</div>
