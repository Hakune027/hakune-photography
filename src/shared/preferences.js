export const PUBLIC_LANGUAGE_STORAGE_KEY = "hakune-language-v4";
export const PUBLIC_THEME_STORAGE_KEY = "hakune-theme-mode-v2";
export const PUBLIC_SOUND_STORAGE_KEY = "hakune-interaction-sound-v1";
export const PUBLIC_CLICK_EFFECT_STORAGE_KEY = "hakune-click-effect-v1";
export const PUBLIC_CURSOR_TRAIL_STORAGE_KEY = "hakune-cursor-trail-v1";
export const PUBLIC_SEASON_EFFECT_STORAGE_KEY = "hakune-season-effect-v1";
export const PUBLIC_SEASON_EFFECT_LAST_CUSTOM_KEY = "hakune-season-effect-custom-v1";
export const PUBLIC_READING_PROGRESS_STORAGE_KEY = "hakune-reading-progress-v1";
export const PUBLIC_MUSIC_LAST_TRACK_STORAGE_KEY = "hakune-music-last-track-v2";
export const PUBLIC_MUSIC_NOISE_STORAGE_KEY = "hakune-music-noise-v1";
export const PUBLIC_MUSIC_LEGACY_TRACK_STORAGE_KEY = "hakune-music-last-track";
export const PUBLIC_MOBILE_NOTICE_DISMISSED_STORAGE_KEY = "hakune-mobile-notice-dismissed-v1";
export const PUBLIC_THEME_HINT_SEEN_STORAGE_KEY = "hakune-theme-hint-seen-v1";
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

export const PUBLIC_THEME_MODES = ["light", "dark", "glass"];

export function resolveBaseThemeMode(mode) {
  return mode === "light" ? "light" : "dark";
}

export function normalizeThemeMode(value, fallback = "light") {
  return normalizeChoice(value, PUBLIC_THEME_MODES, fallback);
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

export function normalizeReadingProgress(value) {
  let parsed = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }

  if (!parsed || typeof parsed !== "object") return null;
  const photoId = String(parsed.photoId || "").trim();
  const collectionId = String(parsed.collectionId || "").trim();
  const exhibitId = String(parsed.exhibitId || "").trim();
  const mode = parsed.mode === "browse" ? "browse" : "lightbox";
  const viewedAt = Number(parsed.viewedAt);
  if (!photoId || !collectionId) return null;

  return {
    photoId,
    collectionId,
    exhibitId,
    mode,
    viewedAt: Number.isFinite(viewedAt) && viewedAt > 0 ? viewedAt : 0,
  };
}

export function readReadingProgress() {
  return normalizeReadingProgress(readStoredValue(PUBLIC_READING_PROGRESS_STORAGE_KEY, ""));
}

export function writeReadingProgress(progress) {
  const normalized = normalizeReadingProgress(progress);
  if (!normalized) return false;
  return writeStoredValue(PUBLIC_READING_PROGRESS_STORAGE_KEY, JSON.stringify(normalized));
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
