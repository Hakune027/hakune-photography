export const DEFAULT_STUDIO_LANGUAGE = "zh";

export function normalizeStudioLanguage(language) {
  return language === "ja" ? "ja" : "zh";
}

export function studioText(language, zh, ja) {
  return normalizeStudioLanguage(language) === "ja" ? ja : zh;
}

export function createStudioTranslator(language) {
  const normalized = normalizeStudioLanguage(language);
  return (zh, ja) => normalized === "ja" ? ja : zh;
}
