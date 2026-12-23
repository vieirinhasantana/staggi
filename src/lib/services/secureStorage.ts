import { invoke } from "@tauri-apps/api/core";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function saveSecret(key: string, value: string): Promise<void> {
  if (typeof window === "undefined") return;
  if (!isTauriRuntime()) {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    return;
  }
  try {
    await invoke("store_secret", { key, value });
    // Ensure plaintext secret is removed from WebView localStorage
    localStorage.removeItem(key);
  } catch (e) {
    console.warn(`[SecureStorage] Keyring store failed for ${key}, falling back:`, e);
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  }
}

export async function loadAndMigrateSecrets(keys: string[]): Promise<Record<string, string>> {
  if (typeof window === "undefined") return {};
  if (!isTauriRuntime()) {
    const out: Record<string, string> = {};
    for (const k of keys) {
      const v = localStorage.getItem(k);
      if (v) out[k] = v;
    }
    return out;
  }

  let fromKeyring: Record<string, string> = {};
  try {
    fromKeyring = await invoke<Record<string, string>>("get_secrets_batch", { keys });
  } catch (e) {
    console.warn("[SecureStorage] Keyring batch read failed:", e);
  }

  const toMigrate: Record<string, string> = {};
  for (const k of keys) {
    const legacy = localStorage.getItem(k);
    if (legacy && !fromKeyring[k]) {
      toMigrate[k] = legacy;
      fromKeyring[k] = legacy;
    }
  }

  if (Object.keys(toMigrate).length > 0) {
    try {
      await invoke("store_secrets_batch", { entries: toMigrate });
      for (const k of Object.keys(toMigrate)) {
        localStorage.removeItem(k);
      }
    } catch (e) {
      console.warn("[SecureStorage] Keyring migration failed:", e);
    }
  }

  return fromKeyring;
}
