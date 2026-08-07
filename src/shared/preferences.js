export const PUBLIC_LANGUAGE_STORAGE_KEY = "hakune-language-v4";
export const PUBLIC_THEME_STORAGE_KEY = "hakune-theme-mode-v2";
export const STUDIO_LANGUAGE_STORAGE_KEY = "hakune-studio-ui-language";
export const STUDIO_THEME_STORAGE_KEY = "hakune-studio-theme-mode-v1";
export const SOCIAL_VISITOR_STORAGE_KEY = "hakune-social-visitor-v1";
export const SOCIAL_ADMIN_API_STORAGE_KEY = "hakune-social-admin-api";
export const SOCIAL_ADMIN_TOKEN_STORAGE_KEY = "hakune-social-admin-token";
export const COMMENT_NICKNAME_STORAGE_KEY = "hakune-comment-nickname-v1";

export function normalizeChoice(value, allowedValues, fallback) {
  return allowedValues.includes(value) ? value : fallback;
}

export function normalizeLanguage(value, fallback = "zh") {
  return normalizeChoice(value, ["zh", "ja"], fallback);
}

export function normalizeThemeMode(value, fallback = "light") {
  return normalizeChoice(value, ["light", "dark"], fallback);
}

export function documentLanguage(language) {
  return normalizeLanguage(language) === "ja" ? "ja" : "zh-CN";
}

function resolveStorage(storageName) {
  try {
    return globalThis.window?.[storageName] || null;
  } catch {
    return null;
  }
}

export function readStoredValue(key, fallback = "", storageName = "localStorage") {
  try {
    return resolveStorage(storageName)?.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function readStoredChoice(key, allowedValues, fallback, storageName = "localStorage") {
  return normalizeChoice(readStoredValue(key, fallback, storageName), allowedValues, fallback);
}

export function writeStoredValue(key, value, storageName = "localStorage") {
  try {
    const storage = resolveStorage(storageName);
    if (!storage) return false;
    storage.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStoredValue(key, storageName = "localStorage") {
  try {
    const storage = resolveStorage(storageName);
    if (!storage) return false;
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function readSessionValue(key, fallback = "") {
  return readStoredValue(key, fallback, "sessionStorage");
}

export function writeSessionValue(key, value) {
  return writeStoredValue(key, value, "sessionStorage");
}

export function removeSessionValue(key) {
  return removeStoredValue(key, "sessionStorage");
}
