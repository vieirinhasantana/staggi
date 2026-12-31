import { check, type Update, type DownloadEvent } from "@tauri-apps/plugin-updater";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { toastStore } from "./toastService.svelte";
import { readStorageString, writeStorageString } from "$lib/utils/storage";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "downloaded"
  | "error";

const STORAGE_KEY_AUTO_CHECK = "staggi_updater_auto_check";
const STORAGE_KEY_LAST_CHECKED = "staggi_updater_last_checked";

class UpdaterService {
  status = $state<UpdateStatus>("idle");
  currentVersion = $state<string>("0.1.25");
  availableVersion = $state<string>("");
  releaseDate = $state<string>("");
  releaseNotes = $state<string>("");
  downloadProgress = $state<number>(0);
  downloadedBytes = $state<number>(0);
  totalBytes = $state<number>(0);
  errorMessage = $state<string>("");
  lastChecked = $state<string | null>(null);
  autoCheckEnabled = $state<boolean>(true);

  private activeUpdate: Update | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      this.loadConfig();
      this.initVersion();
    }
  }

  private loadConfig() {
    const savedAuto = readStorageString(STORAGE_KEY_AUTO_CHECK);
    if (savedAuto !== null) {
      this.autoCheckEnabled = savedAuto === "true";
    }
    this.lastChecked = readStorageString(STORAGE_KEY_LAST_CHECKED);
  }

  private async initVersion() {
    try {
      const v = await getVersion();
      if (v) this.currentVersion = v;
    } catch (err) {
      console.debug("[updater] Failed reading app version:", err);
    }
  }

  toggleAutoCheck(enabled?: boolean) {
    this.autoCheckEnabled = enabled ?? !this.autoCheckEnabled;
    writeStorageString(STORAGE_KEY_AUTO_CHECK, String(this.autoCheckEnabled));
  }

  async checkForUpdates(silent = false) {
    if (this.status === "checking" || this.status === "downloading") return;

    this.status = "checking";
    this.errorMessage = "";
    if (this.activeUpdate) {
      try {
        await this.activeUpdate.close();
      } catch (err) {
        console.debug("[updater] Failed closing previous update handle:", err);
      }
      this.activeUpdate = null;
    }

    try {
      const update = await check();
      const nowStr = new Date().toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      this.lastChecked = nowStr;
      writeStorageString(STORAGE_KEY_LAST_CHECKED, nowStr);

      if (update) {
        this.activeUpdate = update;
        this.availableVersion = update.version;
        this.currentVersion = update.currentVersion || this.currentVersion;
        this.releaseDate = update.date || "";
        this.releaseNotes = update.body || "";
        this.status = "available";
        toastStore.info(
          "Update Available",
          `Version v${update.version} is available on GitHub for download.`
        );
      } else {
        this.status = "up-to-date";
        if (!silent) {
          toastStore.success(
            "Staggi Up to Date",
            `You are already running the latest version (v${this.currentVersion}).`
          );
        }
      }
    } catch (err: any) {
      console.warn("[Updater] Update check failed:", err);
      const rawErr =
        typeof err === "string"
          ? err
          : err?.message || (err ? String(err) : "");
      this.errorMessage = rawErr.toLowerCase().includes("platform")
        ? "An update for your operating system is still being published. Please try again in a few minutes."
        : rawErr || "Unable to check for updates right now. Please verify your internet connection.";
      this.status = silent ? "idle" : "error";
      if (!silent) {
        toastStore.warning(
          "Update Check",
          this.errorMessage
        );
      }
    }
  }

  async startDownloadAndInstall() {
    if (!this.activeUpdate || this.status === "downloading") return;

    this.status = "downloading";
    this.downloadProgress = 0;
    this.downloadedBytes = 0;
    this.totalBytes = 0;
    this.errorMessage = "";

    try {
      let accumulated = 0;
      let total = 0;

      await this.activeUpdate.downloadAndInstall((event: DownloadEvent) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
          this.totalBytes = total;
        } else if (event.event === "Progress") {
          accumulated += event.data.chunkLength;
          this.downloadedBytes = accumulated;
          if (total > 0) {
            this.downloadProgress = Math.min(100, Math.round((accumulated / total) * 100));
          }
        } else if (event.event === "Finished") {
          this.downloadProgress = 100;
        }
      });

      this.status = "downloaded";
    } catch (err: any) {
      console.error("[Updater] Error downloading or installing update:", err);
      this.errorMessage =
        err?.message || "Failed to download the new version files.";
      this.status = "error";
    }
  }

  async relaunch() {
    try {
      await invoke("restart_app");
    } catch (err: any) {
      console.error("[Updater] Falha ao reiniciar aplicativo:", err);
      window.location.reload();
    }
  }

  dismiss() {
    this.status = "idle";
    this.errorMessage = "";
    if (this.activeUpdate) {
      this.activeUpdate.close().catch(() => {});
      this.activeUpdate = null;
    }
  }
}

export const updaterStore = new UpdaterService();
