/**
 * SSR-safe, typed localStorage helpers with consistent error logging.
 */

function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch (err) {
    console.warn("[storage] localStorage unavailable:", err);
    return null;
  }
}

export function readStorageString(key: string, fallback: string | null = null): string | null {
  const storage = getBrowserStorage();
  if (!storage) return fallback;
  try {
    const val = storage.getItem(key);
    return val ?? fallback;
  } catch (err) {
    console.warn(`[storage] Failed reading key "${key}":`, err);
    return fallback;
  }
}

export function writeStorageString(key: string, value: string): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch (err) {
    console.warn(`[storage] Failed writing key "${key}":`, err);
  }
}

export function removeStorageKey(key: string): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch (err) {
    console.warn(`[storage] Failed removing key "${key}":`, err);
  }
}

export function readStorageJson<T>(key: string, fallback: T): T {
  const raw = readStorageString(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[storage] Failed parsing JSON for key "${key}":`, err);
    return fallback;
  }
}

export function writeStorageJson<T>(key: string, value: T): void {
  try {
    writeStorageString(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[storage] Failed serializing JSON for key "${key}":`, err);
  }
}
