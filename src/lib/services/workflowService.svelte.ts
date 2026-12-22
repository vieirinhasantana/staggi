import { pluginsStore } from "$lib/services/pluginsState.svelte";
import { createDemoMeta, DEMO_OVERVIEW, DEMO_REVIEWS } from "$lib/services/demoWorkspaceData";
import type {
  AdvisorReviewItem,
  AdvisorTodayBrief,
  AnalysisRunState,
  AnalysisStepState,
  PortfolioImpactItem,
  QuickActionSuggestion,
  StaggiToolResponse,
} from "$lib/types";

function findMcpWithTool(toolName: string): string | null {
  for (const mcp of pluginsStore.mcps) {
    if (mcp.active && mcp.tools?.some((t) => t.name === toolName)) {
      return mcp.id;
    }
  }
  const fallback = pluginsStore.mcps.find(
    (m) => m.active && Boolean(m.endpoint) && !m.endpoint.startsWith("builtin://")
  );
  return fallback ? fallback.id : null;
}

function unwrapMcpPayload<T>(raw: unknown): StaggiToolResponse<T> | null {
  try {
    if (typeof raw === "string") {
      const parsed = JSON.parse(raw);
      if (parsed && "data" in parsed && "meta" in parsed) return parsed as StaggiToolResponse<T>;
    }
    if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      if ("data" in obj && "meta" in obj) return obj as unknown as StaggiToolResponse<T>;
      const target =
        obj.result && typeof obj.result === "object"
          ? (obj.result as Record<string, unknown>)
          : obj;
      if ("data" in target && "meta" in target) {
        return target as unknown as StaggiToolResponse<T>;
      }
      if (target.structuredContent && typeof target.structuredContent === "object") {
        const sc = target.structuredContent as Record<string, unknown>;
        if ("data" in sc && "meta" in sc) return sc as unknown as StaggiToolResponse<T>;
      }
      const content = target.content as Array<{ text?: string }> | undefined;
      if (Array.isArray(content) && content[0]?.text) {
        const parsed = JSON.parse(content[0].text);
        if (parsed && "data" in parsed && "meta" in parsed) return parsed as StaggiToolResponse<T>;
      }
    }
  } catch {
    return null;
  }
  return null;
}

const DEFAULT_STEP_KEYS = [
  "load_portfolio",
  "validate_data",
  "normalize_instruments",
  "calculate_exposures",
  "evaluate_risk_guidelines",
  "run_scenarios",
  "consolidate_findings",
  "prepare_review",
];

export class WorkflowService {
  private _reviews = $state<AdvisorReviewItem[]>([...DEMO_REVIEWS]);
  private _activeRuns = $state<Record<string, AnalysisRunState>>({});
  private _dismissedQuickActions = $state<Set<string>>(new Set());

  get reviews(): AdvisorReviewItem[] {
    return this._reviews;
  }

  get activeRuns(): Record<string, AnalysisRunState> {
    return this._activeRuns;
  }

  getQuickActions(): QuickActionSuggestion[] {
    const suggestions: QuickActionSuggestion[] = [];
    const highReviews = this._reviews.filter((r) => r.priority === "high" && r.status !== "completed" && r.status !== "dismissed");
    if (highReviews.length > 0) {
      const first = highReviews[0];
      const id = `qa:review:${first.portfolio_id}`;
      if (!this._dismissedQuickActions.has(id)) {
        suggestions.push({
          id,
          action_key: "portfolio.open_review",
          label: `Review ${highReviews.length} priority ${highReviews.length === 1 ? "portfolio" : "portfolios"}`,
          reason: first.reason,
          priority: 1,
          target_ref: { entity_type: "portfolio", entity_id: first.portfolio_id },
        });
      }
    }

    const evtId = "qa:briefing:evt:us:fomc";
    if (!this._dismissedQuickActions.has(evtId)) {
      suggestions.push({
        id: evtId,
        action_key: "briefing.prepare",
        label: "Prepare FOMC event briefing",
        reason: "High-impact central bank event in 2 days",
        priority: 2,
        target_ref: { entity_type: "economic-event", entity_id: "evt:us:fomc" },
      });
    }

    return suggestions.slice(0, 3);
  }

  dismissQuickAction(id: string): void {
    const next = new Set(this._dismissedQuickActions);
    next.add(id);
    this._dismissedQuickActions = next;
  }

  async getReviewQueue(): Promise<StaggiToolResponse<AdvisorReviewItem[]>> {
    const mcpId = findMcpWithTool("portfolio_get_review_queue");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "portfolio_get_review_queue", {});
        const parsed = unwrapMcpPayload<AdvisorReviewItem[]>(raw);
        if (parsed?.data) {
          this._reviews = parsed.data;
          return parsed;
        }
      } catch (err) {
        console.warn("[WorkflowService] MCP portfolio_get_review_queue failed:", err);
      }
    }
    return { data: this._reviews, meta: createDemoMeta() };
  }

  async startPortfolioAnalysis(
    portfolioId: string,
    analysisType: "portfolio_review" | "event_impact" | "risk_review" = "portfolio_review"
  ): Promise<AnalysisRunState> {
    const mcpId = findMcpWithTool("workflow_start_portfolio_analysis");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "workflow_start_portfolio_analysis", {
          portfolio_id: portfolioId,
          analysis_type: analysisType,
          idempotency_key: `ui:${portfolioId}:${Date.now()}`,
        });
        const parsed = unwrapMcpPayload<AnalysisRunState>(raw);
        if (parsed?.data) {
          this._activeRuns = { ...this._activeRuns, [parsed.data.run_id]: parsed.data };
          return parsed.data;
        }
      } catch (err) {
        console.warn("[WorkflowService] MCP workflow_start_portfolio_analysis failed:", err);
      }
    }

    // Explicit offline DEMO progression (never claims live backend execution)
    const now = new Date().toISOString();
    const runId = `demo-run-${Date.now()}`;
    const steps: AnalysisStepState[] = DEFAULT_STEP_KEYS.map((key, idx) => ({
      step_id: `${runId}:step:${idx + 1}`,
      step_key: key,
      status: idx === 0 ? "running" : "pending",
      order: idx + 1,
      updated_at: now,
      retryable: true,
    }));

    const run: AnalysisRunState = {
      run_id: runId,
      analysis_type: analysisType,
      subject_id: portfolioId,
      status: "running",
      completed_steps: 0,
      total_steps: steps.length,
      progress_percent: 0,
      steps,
      created_at: now,
      updated_at: now,
    };
    this._activeRuns = { ...this._activeRuns, [runId]: run };

    // Step-by-step deterministic demo progression
    for (let i = 0; i < steps.length; i++) {
      await new Promise((r) => setTimeout(r, 240));
      const current = this._activeRuns[runId];
      if (!current || current.status === "cancelled") break;

      const updatedSteps = current.steps.map((s, idx) => {
        if (idx < i) return s;
        if (idx === i) {
          return {
            ...s,
            status: "completed" as const,
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            summary: `DEMO: ${s.step_key.replace(/_/g, " ")} verified.`,
          };
        }
        if (idx === i + 1) {
          return { ...s, status: "running" as const, started_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        }
        return s;
      });
      const completed = i + 1;
      const isDone = completed === steps.length;
      this._activeRuns = {
        ...this._activeRuns,
        [runId]: {
          ...current,
          steps: updatedSteps,
          completed_steps: completed,
          progress_percent: Math.round((completed / steps.length) * 100),
          status: isDone ? "completed" : "running",
          completed_at: isDone ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
          result_ref: isDone ? `demo-analysis:${runId}` : null,
        },
      };
    }

    return this._activeRuns[runId];
  }

  async cancelRun(runId: string): Promise<void> {
    const mcpId = findMcpWithTool("workflow_cancel_run");
    if (mcpId && !runId.startsWith("demo-run-")) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "workflow_cancel_run", { run_id: runId });
        const parsed = unwrapMcpPayload<AnalysisRunState>(raw);
        if (parsed?.data) {
          this._activeRuns = { ...this._activeRuns, [runId]: parsed.data };
          return;
        }
      } catch (err) {
        console.warn("[WorkflowService] cancelRun MCP error:", err);
      }
    }
    const existing = this._activeRuns[runId];
    if (!existing) return;
    this._activeRuns = {
      ...this._activeRuns,
      [runId]: {
        ...existing,
        status: "cancelled",
        updated_at: new Date().toISOString(),
        steps: existing.steps.map((s) =>
          s.status === "pending" || s.status === "running" ? { ...s, status: "cancelled" } : s
        ),
      },
    };
  }

  async retryRunStep(runId: string): Promise<void> {
    const mcpId = findMcpWithTool("workflow_retry_run_step");
    if (mcpId && !runId.startsWith("demo-run-")) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "workflow_retry_run_step", { run_id: runId });
        const parsed = unwrapMcpPayload<AnalysisRunState>(raw);
        if (parsed?.data) {
          this._activeRuns = { ...this._activeRuns, [runId]: parsed.data };
        }
      } catch (err) {
        console.warn("[WorkflowService] retryRunStep MCP error:", err);
      }
    }
  }

  async analyzeEventImpact(eventId: string): Promise<PortfolioImpactItem[]> {
    const mcpId = findMcpWithTool("portfolio_analyze_event_impact");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "portfolio_analyze_event_impact", { event_id: eventId });
        const parsed = unwrapMcpPayload<PortfolioImpactItem[]>(raw);
        if (parsed?.data) return parsed.data;
      } catch (err) {
        console.warn("[WorkflowService] analyzeEventImpact error:", err);
      }
    }
    return [
      {
        portfolio_id: "port:001",
        portfolio_label: "Alpha Multi-Asset BRL",
        impact_type: "direct",
        exposure_percent: 34.2,
        base_currency: "BRL",
        affected_instruments: ["NTN-B 2035", "IVVB11"],
        methodology: "DEMO deterministic factor & holding weight mapping.",
        assumptions: ["Latest snapshot used"],
        limitations: ["DEMO mode — connect Staggi MCP for live client positions."],
        available_actions: [
          { action_key: "portfolio.open_review", target_ref: { entity_type: "portfolio", entity_id: "port:001" }, reason_code: "IMPACT", availability: "available", confirmation_level: "none" },
        ],
      },
    ];
  }

  async createReviewTask(title: string, entityType: string, entityId: string, idempotencyKey: string): Promise<boolean> {
    const mcpId = findMcpWithTool("workflow_create_review_task");
    if (mcpId) {
      try {
        await pluginsStore.callTool(mcpId, "workflow_create_review_task", {
          title,
          entity_type: entityType,
          entity_id: entityId,
          idempotency_key: idempotencyKey,
        });
        return true;
      } catch (err) {
        console.warn("[WorkflowService] createReviewTask error:", err);
        return false;
      }
    }
    return true;
  }

  updateReviewStatusLocal(reviewId: string, status: AdvisorReviewItem["status"]): void {
    this._reviews = this._reviews.map((r) => (r.review_id === reviewId ? { ...r, status } : r));
  }

  async getTodayBrief(limitClients = 5): Promise<StaggiToolResponse<AdvisorTodayBrief>> {
    const mcpId = findMcpWithTool("advisor_get_today_brief");
    if (mcpId) {
      try {
        const raw = await pluginsStore.callTool(mcpId, "advisor_get_today_brief", {
          limit_clients: limitClients,
        });
        const parsed = unwrapMcpPayload<AdvisorTodayBrief>(raw);
        if (parsed?.data) return parsed;
      } catch (err) {
        console.warn("[WorkflowService] MCP advisor_get_today_brief failed:", err);
      }
    }

    const brief: AdvisorTodayBrief = {
      as_of: new Date().toISOString(),
      market_regime: DEMO_OVERVIEW.regime.regime,
      market_rationale: DEMO_OVERVIEW.regime.rationale,
      key_benchmarks: DEMO_OVERVIEW.ticker_strip.slice(0, 9).map((q) => ({
        symbol: q.instrument.symbol,
        price: q.price,
        currency: q.currency,
        change_percent: q.change_percent,
      })),
      priority_clients: this._reviews.slice(0, limitClients),
      top_headlines: DEMO_OVERVIEW.top_stories.slice(0, 3).map((s) => ({
        story_id: s.story_id,
        headline: s.headline,
        category: s.category,
        source_count: s.source_count,
      })),
      upcoming_events: DEMO_OVERVIEW.next_events.slice(0, 3).map((e) => ({
        event_id: e.event_id,
        title: e.title,
        country: e.country,
        scheduled_at: e.scheduled_at,
        importance: e.importance,
      })),
    };
    return { data: brief, meta: createDemoMeta() };
  }
}

export const workflowService = new WorkflowService();
