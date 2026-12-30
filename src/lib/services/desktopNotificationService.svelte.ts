import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { pluginsStore } from "$lib/services/pluginsState.svelte";
import { findMcpWithTool } from "$lib/services/mcpBridge";

const SEEN_STORAGE_KEY = "staggi_os_notified_alert_ids";
const MAX_STORED_IDS = 500;
const POLL_INTERVAL_MS = 60_000;

interface PendingAlertItem {
  id: string;
  client_label?: string;
  account_number?: string;
  priority?: "high" | "medium" | "low";
  title?: string;
  message?: string;
  created_at?: string;
}

function unwrapToolJson(raw: unknown): any {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const obj = raw as Record<string, unknown>;
  if (obj.structuredContent && typeof obj.structuredContent === "object") {
    return obj.structuredContent;
  }
  const content = obj.content as Array<{ text?: string }> | undefined;
  if (Array.isArray(content) && content[0]?.text) {
    try {
      return JSON.parse(content[0].text);
    } catch {
      return null;
    }
  }
  return obj;
}

function loadSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenIds(ids: Set<string>) {
  try {
    const arr = Array.from(ids).slice(-MAX_STORED_IDS);
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota errors
  }
}

async function ensureOsPermission(): Promise<boolean> {
  try {
    let granted = await isPermissionGranted();
    if (!granted) {
      const permission = await requestPermission();
      granted = permission === "granted";
    }
    return granted;
  } catch {
    // Fallback to Web Notification API when running outside Tauri runtime
    if (typeof Notification !== "undefined") {
      if (Notification.permission === "granted") return true;
      if (Notification.permission !== "denied") {
        const res = await Notification.requestPermission();
        return res === "granted";
      }
    }
    return false;
  }
}

export async function sendDesktopNotification(title: string, body: string): Promise<boolean> {
  const granted = await ensureOsPermission();
  if (!granted) return false;

  try {
    await sendNotification({ title, body });
    return true;
  } catch {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body });
      return true;
    }
    return false;
  }
}

class DesktopNotificationWatcher {
  private timer: ReturnType<typeof setInterval> | null = null;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private isPolling = false;
  private seenIds = loadSeenIds();

  start() {
    if (this.timer) return;
    // Initial check shortly after startup so MCP connections are ready
    this.startupTimer = setTimeout(() => {
      void this.checkPendingAlerts();
    }, 5_000);
    this.timer = setInterval(() => {
      void this.checkPendingAlerts();
    }, POLL_INTERVAL_MS);
  }

  stop() {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  markSeen(id: string) {
    this.seenIds.add(id);
    saveSeenIds(this.seenIds);
  }

  async checkPendingAlerts(): Promise<void> {
    if (this.isPolling) return;
    const listMcp = findMcpWithTool("list_pending_notifications");
    if (!listMcp) return;

    this.isPolling = true;
    try {
      const raw = await pluginsStore.callTool(listMcp, "list_pending_notifications", {
        limit: 20,
        unread_only: true,
      });
      const parsed = unwrapToolJson(raw);
      const items: PendingAlertItem[] = Array.isArray(parsed?.notifications)
        ? parsed.notifications
        : [];

      const unseen = items.filter((item) => item.id && !this.seenIds.has(item.id));
      if (unseen.length === 0) return;

      // Send up to 3 individual OS notifications; summarize if more arrived at once
      const individual = unseen.slice(0, 3);
      for (const item of individual) {
        const priorityTag =
          item.priority === "high" ? "[HIGH] " : item.priority === "medium" ? "[MEDIUM] " : "";
        const title = `${priorityTag}${item.title || "Account Action Alert"}`;
        const accountSuffix = item.account_number ? ` (${item.account_number})` : "";
        const prefix = item.client_label ? `${item.client_label}${accountSuffix}: ` : "";
        const body = `${prefix}${item.message || "Review recommended in Staggi."}`;
        await sendDesktopNotification(title, body);
      }

      if (unseen.length > 3) {
        await sendDesktopNotification(
          `Staggi Alerts (+${unseen.length - 3} more)`,
          `${unseen.length} total account action alerts are waiting in Settings -> Alerts.`
        );
      }

      for (const item of unseen) {
        this.seenIds.add(item.id);
      }
      saveSeenIds(this.seenIds);
    } catch {
      // Silent background poll failure
    } finally {
      this.isPolling = false;
    }
  }
}

export const desktopNotificationWatcher = new DesktopNotificationWatcher();
