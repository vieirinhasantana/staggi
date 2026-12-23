import { pluginsStore } from "$lib/services/pluginsState.svelte";
import type { StaggiToolResponse } from "$lib/types";

/**
 * Finds the active MCP server that exposes `toolName`, falling back to the
 * first active non-builtin remote MCP endpoint.
 */
export function findMcpWithTool(toolName: string): string | null {
  const active = pluginsStore.mcps.filter((m) => m.active);
  for (const mcp of active) {
    if (mcp.tools?.some((t) => t.name === toolName)) {
      return mcp.id;
    }
  }
  const fallback = active.find(
    (m) => Boolean(m.endpoint) && !m.endpoint.startsWith("builtin://")
  );
  return fallback ? fallback.id : null;
}

/**
 * Unwraps a FastMCP / JSON-RPC tool response envelope into `StaggiToolResponse<T>`.
 */
export function unwrapMcpPayload<T>(raw: unknown): StaggiToolResponse<T> | null {
  try {
    if (typeof raw === "string") {
      const parsed = JSON.parse(raw);
      if (parsed && "data" in parsed && "meta" in parsed) {
        return parsed as StaggiToolResponse<T>;
      }
    }
    if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      if ("data" in obj && "meta" in obj) {
        return obj as unknown as StaggiToolResponse<T>;
      }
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
        if (parsed && "data" in parsed && "meta" in parsed) {
          return parsed as StaggiToolResponse<T>;
        }
      }
      if (obj.structuredContent && typeof obj.structuredContent === "object") {
        const sc = obj.structuredContent as Record<string, unknown>;
        if ("data" in sc && "meta" in sc) {
          return sc as unknown as StaggiToolResponse<T>;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}
