import { invoke } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { pluginsStore } from "$lib/services/pluginsState.svelte";
import { findMcpWithTool } from "$lib/services/mcpBridge";
import { readStorageJson, writeStorageJson } from "$lib/utils/storage";

const SEEN_STORAGE_KEY = "staggi_os_notified_alert_ids";
const TELEGRAM_CONFIG_KEY = "staggi_telegram_alert_config";
const TELEGRAM_TOKEN_SECRET_KEY = "staggi_telegram_bot_token";
const MAX_STORED_IDS = 500;
const POLL_INTERVAL_MS = 60_000;

export async function sendTelegramNotification(
  title: string,
  body: string,
  overrideToken?: string,
  overrideChatId?: string
): Promise<{ sent: boolean; error?: string }> {
  try {
    let enabled = false;
    let chatId = (overrideChatId || "").trim();
    if (!chatId) {
      const cfg = readStorageJson<{ enabled?: boolean; chatId?: string } | null>(
        TELEGRAM_CONFIG_KEY,
        null
      );
      if (cfg) {
        enabled = Boolean(cfg.enabled);
        chatId = String(cfg.chatId || "").trim();
      }
    } else {
      enabled = true;
    }

    if (!enabled || !chatId) return { sent: false };

    let botToken = (overrideToken || "").trim();
    if (!botToken) {
      botToken =
        (await invoke<string | null>("get_secret", { key: TELEGRAM_TOKEN_SECRET_KEY })) || "";
    }
    if (!botToken.trim()) return { sent: false, error: "Telegram Bot Token not configured." };

    await invoke("send_telegram_alert", {
      botToken: botToken.trim(),
      chatId,
      title,
      body,
    });
    return { sent: true };
  } catch (err: unknown) {
    return { sent: false, error: err instanceof Error ? err.message : String(err) };
  }
}

interface PendingAlertItem {
  id: string;
  client_label?: string;
  account_number?: string;
  priority?: "high" | "medium" | "low";
  title?: string;
  message?: string;
  created_at?: string;
}

function unwrapToolJson(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  const obj = raw as Record<string, unknown>;
  if (obj.structuredContent && typeof obj.structuredContent === "object") {
    return obj.structuredContent as Record<string, unknown>;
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
  const arr = readStorageJson<unknown[]>(SEEN_STORAGE_KEY, []);
  return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
}

function saveSeenIds(ids: Set<string>) {
  writeStorageJson(SEEN_STORAGE_KEY, Array.from(ids).slice(-MAX_STORED_IDS));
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
  // On macOS (especially unbundled `tauri dev`), `osascript` reliably delivers banners to Notification Center
  try {
    const handled = await invoke<boolean>("send_os_notification", { title, body });
    if (handled) return true;
  } catch {
    // Fall through to Tauri plugin / Web Notification API
  }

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
        await sendTelegramNotification(title, body);
      }

      if (unseen.length > 3) {
        const summaryTitle = `Staggi Alerts (+${unseen.length - 3} more)`;
        const summaryBody = `${unseen.length} total account action alerts were detected by the scanner.`;
        await sendDesktopNotification(summaryTitle, summaryBody);
        await sendTelegramNotification(summaryTitle, summaryBody);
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
