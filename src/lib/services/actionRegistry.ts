import type { ActionKey, AvailableAction, TargetRef } from "$lib/types";

export interface ActionDefinition {
  action_key: ActionKey;
  label: string;
  category: "navigation" | "read" | "compute" | "personal" | "workflow" | "preparation" | "ai";
  confirmation_level: "none" | "preview" | "explicit";
  mcp_tool?: string;
  reversible?: boolean;
}

/**
 * Local allowlisted CTA registry (Section 8.6).
 * Backend may return semantic `available_actions`, but the Frontend only executes
 * keys present in this local allowlist — never arbitrary tool names or code.
 */
export const ACTION_REGISTRY: Record<ActionKey, ActionDefinition> = {
  "asset.open": {
    action_key: "asset.open",
    label: "Open asset",
    category: "navigation",
    confirmation_level: "none",
  },
  "asset.analyze": {
    action_key: "asset.analyze",
    label: "Analyze",
    category: "compute",
    confirmation_level: "none",
    mcp_tool: "market_get_quote",
  },
  "asset.compare": {
    action_key: "asset.compare",
    label: "Compare",
    category: "compute",
    confirmation_level: "none",
  },
  "watchlist.add_instrument": {
    action_key: "watchlist.add_instrument",
    label: "Add to watchlist",
    category: "personal",
    confirmation_level: "none",
    mcp_tool: "watchlist_add_instrument",
    reversible: true,
  },
  "news.view_impact": {
    action_key: "news.view_impact",
    label: "View impact",
    category: "read",
    confirmation_level: "none",
    mcp_tool: "portfolio_analyze_event_impact",
  },
  "briefing.prepare": {
    action_key: "briefing.prepare",
    label: "Prepare briefing",
    category: "preparation",
    confirmation_level: "none",
    mcp_tool: "briefing_prepare",
  },
  "portfolio.open_review": {
    action_key: "portfolio.open_review",
    label: "Open review",
    category: "navigation",
    confirmation_level: "none",
  },
  "portfolio.view_affected": {
    action_key: "portfolio.view_affected",
    label: "View affected portfolios",
    category: "read",
    confirmation_level: "none",
    mcp_tool: "portfolio_analyze_event_impact",
  },
  "portfolio.compare": {
    action_key: "portfolio.compare",
    label: "Compare",
    category: "compute",
    confirmation_level: "none",
    mcp_tool: "portfolio_compare",
  },
  "scenario.run": {
    action_key: "scenario.run",
    label: "Run scenario",
    category: "compute",
    confirmation_level: "preview",
  },
  "analysis.save": {
    action_key: "analysis.save",
    label: "Save analysis",
    category: "personal",
    confirmation_level: "none",
    mcp_tool: "analysis_save",
  },
  "workflow.create_review_task": {
    action_key: "workflow.create_review_task",
    label: "Create follow-up",
    category: "workflow",
    confirmation_level: "explicit",
    mcp_tool: "workflow_create_review_task",
  },
  "workflow.assign_review": {
    action_key: "workflow.assign_review",
    label: "Assign",
    category: "workflow",
    confirmation_level: "explicit",
    mcp_tool: "workflow_assign_review",
  },
  "workflow.update_review_status": {
    action_key: "workflow.update_review_status",
    label: "Mark reviewed",
    category: "workflow",
    confirmation_level: "preview",
    mcp_tool: "workflow_update_review_status",
    reversible: true,
  },
  "assistant.ask_with_context": {
    action_key: "assistant.ask_with_context",
    label: "Ask Staggi",
    category: "ai",
    confirmation_level: "none",
  },
};

export function getActionDefinition(actionKey: string): ActionDefinition | null {
  if (Object.prototype.hasOwnProperty.call(ACTION_REGISTRY, actionKey)) {
    return ACTION_REGISTRY[actionKey as ActionKey];
  }
  return null;
}

export function createIdempotencyKey(actionKey: ActionKey, target: TargetRef): string {
  return `${actionKey}:${target.entity_type}:${target.entity_id}:${Date.now()}`;
}

export function splitCardActions(actions: AvailableAction[]): {
  primary: AvailableAction | null;
  secondary: AvailableAction[];
  overflow: AvailableAction[];
} {
  const allowed = actions.filter(
    (a) => a.availability === "available" && getActionDefinition(a.action_key) !== null
  );
  return {
    primary: allowed[0] ?? null,
    secondary: allowed.slice(1, 3),
    overflow: allowed.slice(3),
  };
}
