import assert from "node:assert/strict";
import test from "node:test";
import {
  PUBLIC_THEME_HINT_SEEN_STORAGE_KEY,
  documentLanguage,
  normalizeChoice,
  normalizeLanguage,
  normalizeReadingProgress,
  normalizeThemeMode,
  readReadingProgress,
  readSessionValue,
  readStoredChoice,
  readStoredValue,
  removeSessionValue,
  removeStoredValue,
  writeSessionValue,
  writeReadingProgress,
  writeStoredValue,
} from "../src/shared/preferences.js";

class MemoryStorage {
  constructor(entries = []) {
    this.values = new Map(entries);
  }

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }

  removeItem(key) {
    this.values.delete(key);
  }
}

test("preference normalizers keep only supported values", () => {
  assert.equal(normalizeChoice("ja", ["zh", "ja"], "zh"), "ja");
  assert.equal(normalizeChoice("en", ["zh", "ja"], "zh"), "zh");
  assert.equal(normalizeLanguage("ja"), "ja");
  assert.equal(normalizeLanguage("en"), "zh");
  assert.equal(normalizeThemeMode("dark"), "dark");
  assert.equal(normalizeThemeMode("glass"), "glass");
  assert.equal(normalizeThemeMode("system"), "light");
  assert.equal(documentLanguage("ja"), "ja");
  assert.equal(documentLanguage("zh"), "zh-CN");
});

test("storage helpers read, validate, and write without leaking storage errors", () => {
  const localStorage = new MemoryStorage([["language", "ja"], ["invalid", "en"]]);
  const sessionStorage = new MemoryStorage();
  const previousWindow = globalThis.window;
  globalThis.window = { localStorage, sessionStorage };

  try {
    assert.equal(readStoredValue("language", "zh"), "ja");
    assert.equal(readStoredValue("missing", "zh"), "zh");
    assert.equal(readStoredChoice("language", ["zh", "ja"], "zh"), "ja");
    assert.equal(readStoredChoice("invalid", ["zh", "ja"], "zh"), "zh");
    assert.equal(writeStoredValue("theme", "dark"), true);
    assert.equal(readStoredValue("theme"), "dark");
    assert.equal(removeStoredValue("theme"), true);
    assert.equal(readStoredValue("theme", "light"), "light");
    assert.equal(writeStoredValue(PUBLIC_THEME_HINT_SEEN_STORAGE_KEY, "1"), true);
    assert.equal(readStoredValue(PUBLIC_THEME_HINT_SEEN_STORAGE_KEY, ""), "1");
    assert.equal(writeSessionValue("token", "secret"), true);
    assert.equal(readSessionValue("token"), "secret");
    assert.equal(removeSessionValue("token"), true);
    assert.equal(readSessionValue("token", "missing"), "missing");
  } finally {
    globalThis.window = previousWindow;
  }
});

test("storage helpers fall back when storage is unavailable", () => {
  const previousWindow = globalThis.window;
  globalThis.window = {
    get localStorage() {
      throw new Error("blocked");
    },
  };

  try {
    assert.equal(readStoredValue("missing", "fallback"), "fallback");
    assert.equal(writeStoredValue("key", "value"), false);
    assert.equal(removeStoredValue("key"), false);
  } finally {
    globalThis.window = previousWindow;
  }
});

test("reading progress is normalized and persisted as structured local state", () => {
  const localStorage = new MemoryStorage();
  const previousWindow = globalThis.window;
  globalThis.window = { localStorage };

  try {
    assert.deepEqual(normalizeReadingProgress({
      photoId: " 52 ",
      collectionId: " light-city-distance ",
      exhibitId: " chapter-3 ",
      mode: "browse",
      viewedAt: 123,
    }), {
      photoId: "52",
      collectionId: "light-city-distance",
      exhibitId: "chapter-3",
      mode: "browse",
      viewedAt: 123,
    });
    assert.equal(normalizeReadingProgress("not-json"), null);
    assert.equal(normalizeReadingProgress({ photoId: "52" }), null);
    assert.equal(writeReadingProgress({ photoId: "52", collectionId: "light-city-distance", viewedAt: 456 }), true);
    assert.deepEqual(readReadingProgress(), {
      photoId: "52",
      collectionId: "light-city-distance",
      exhibitId: "",
      mode: "lightbox",
      viewedAt: 456,
    });
  } finally {
    globalThis.window = previousWindow;
  }
});
