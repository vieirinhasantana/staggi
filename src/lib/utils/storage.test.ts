import { afterEach, describe, expect, it } from "vitest";
import {
  readStorageJson,
  readStorageString,
  removeStorageKey,
  writeStorageJson,
  writeStorageString,
} from "./storage";

function installMockWindowStorage() {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  (globalThis as Record<string, unknown>).window = {
    localStorage: mockLocalStorage,
  };
  return store;
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).window;
});

describe("storage helpers", () => {
  it("falls back safely when window is undefined (SSR)", () => {
    expect(readStorageString("missing", "def")).toBe("def");
    expect(readStorageJson("missing", { ok: true })).toEqual({ ok: true });
    expect(() => writeStorageString("k", "v")).not.toThrow();
    expect(() => removeStorageKey("k")).not.toThrow();
  });

  it("reads, writes, and removes strings and JSON objects", () => {
    const store = installMockWindowStorage();
    writeStorageString("flag", "true");
    expect(readStorageString("flag")).toBe("true");

    writeStorageJson("prefs", { theme: "dark", limit: 10 });
    expect(readStorageJson("prefs", { theme: "light", limit: 0 })).toEqual({
      theme: "dark",
      limit: 10,
    });

    store.set("broken", "{not-json");
    expect(readStorageJson("broken", { fallback: 1 })).toEqual({ fallback: 1 });

    removeStorageKey("flag");
    expect(readStorageString("flag")).toBeNull();
  });
});
