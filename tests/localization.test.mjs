import assert from "node:assert/strict";
import test from "node:test";
import { formatLocalizedDate, localeForLanguage, localizedName } from "../src/shared/localization.js";

test("shared localization resolves names and locales consistently", () => {
  const item = { zh: "中文标题", ja: "日本語タイトル" };
  assert.equal(localizedName(item, "zh"), "中文标题");
  assert.equal(localizedName(item, "ja"), "日本語タイトル");
  assert.equal(localizedName({ zh: "后备标题" }, "ja"), "后备标题");
  assert.equal(localeForLanguage("zh"), "zh-CN");
  assert.equal(localeForLanguage("ja"), "ja-JP");
});

test("localized date formatting preserves each caller's invalid-value behavior", () => {
  assert.equal(formatLocalizedDate("", "zh", { year: "numeric" }, "—"), "—");
  assert.equal(formatLocalizedDate("not-a-date", "zh", { year: "numeric" }), "");
  assert.equal(formatLocalizedDate("not-a-date", "zh", { year: "numeric" }, "—", true), "not-a-date");
  assert.match(formatLocalizedDate("2026-08-06T12:00:00Z", "ja", { year: "numeric" }), /2026/);
});
