export function localeForLanguage(language) {
  return language === "ja" ? "ja-JP" : "zh-CN";
}

export function localizedName(item, language) {
  return language === "ja" ? item?.ja || item?.zh || "" : item?.zh || item?.ja || "";
}

export function formatLocalizedDate(value, language, options, fallback = "", preserveInvalid = false) {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return preserveInvalid ? String(value) : fallback;
  return new Intl.DateTimeFormat(localeForLanguage(language), options).format(date);
}
