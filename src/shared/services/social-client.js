import {
  SOCIAL_VISITOR_STORAGE_KEY,
  readStoredValue,
  writeStoredValue,
} from "../preferences.js";

const DEFAULT_SOCIAL_API_BASE = "https://api.hknterminal.top";
const runtimeEnvironment = import.meta.env || {};

export const SOCIAL_API_BASE = normalizeSocialApiBase(runtimeEnvironment.VITE_SOCIAL_API_BASE || DEFAULT_SOCIAL_API_BASE);
export const TURNSTILE_SITE_KEY = String(runtimeEnvironment.VITE_TURNSTILE_SITE_KEY || "").trim();

function randomVisitorId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(18);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function getSocialVisitorId() {
  const existing = readStoredValue(SOCIAL_VISITOR_STORAGE_KEY, "");
  if (existing && existing.length >= 16 && existing.length <= 96) return existing;

  const created = randomVisitorId();
  writeStoredValue(SOCIAL_VISITOR_STORAGE_KEY, created);
  return created;
}

export function normalizeSocialApiBase(apiBase = SOCIAL_API_BASE) {
  return String(apiBase || DEFAULT_SOCIAL_API_BASE).trim().replace(/\/+$/, "");
}

export async function socialRequest(path, {
  method = "GET",
  body,
  signal,
  apiBase = SOCIAL_API_BASE,
  adminToken = "",
  visitorId = getSocialVisitorId(),
} = {}) {
  const headers = { Accept: "application/json" };
  if (visitorId) headers["X-Hakune-Visitor"] = visitorId;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (adminToken) headers.Authorization = `Bearer ${adminToken}`;

  const response = await fetch(`${normalizeSocialApiBase(apiBase)}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: "no-store",
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const error = new Error(payload?.error || `互动服务请求失败（${response.status}）`);
    error.status = response.status;
    error.details = payload?.details;
    throw error;
  }

  return payload;
}

export function createSocialClient(defaultOptions = {}) {
  const request = (path, options = {}) => socialRequest(path, { ...defaultOptions, ...options });

  return Object.freeze({
    getPhotoSocial(photoId, options = {}) {
      return request(`/photos/${encodeURIComponent(photoId)}/social`, options);
    },
    setPhotoLiked(photoId, liked, options = {}) {
      return request(`/photos/${encodeURIComponent(photoId)}/like`, {
        ...options,
        method: liked ? "POST" : "DELETE",
      });
    },
    getPhotoComments(photoId, options = {}) {
      return request(`/photos/${encodeURIComponent(photoId)}/comments`, options);
    },
    submitPhotoComment(photoId, body, options = {}) {
      return request(`/photos/${encodeURIComponent(photoId)}/comments`, {
        ...options,
        method: "POST",
        body,
      });
    },
    deleteOwnPhotoComment(photoId, commentId, options = {}) {
      return request(`/photos/${encodeURIComponent(photoId)}/comments/${encodeURIComponent(commentId)}`, {
        ...options,
        method: "DELETE",
      });
    },
    getAdminSocialStats({ limit = 12 } = {}, options = {}) {
      const params = new URLSearchParams({ limit: String(limit) });
      return request(`/admin/stats?${params}`, options);
    },
    getAdminComments({ status = "pending", query = "", photoId = "", limit = 80 } = {}, options = {}) {
      const params = new URLSearchParams({ status, limit: String(limit) });
      if (query.trim()) params.set("query", query.trim());
      if (photoId) params.set("photoId", photoId);
      return request(`/admin/comments?${params}`, options);
    },
    updateAdminComment(commentId, status, options = {}) {
      return request(`/admin/comments/${encodeURIComponent(commentId)}`, {
        ...options,
        method: "PATCH",
        body: { status },
      });
    },
    deleteAdminComment(commentId, options = {}) {
      return request(`/admin/comments/${encodeURIComponent(commentId)}`, {
        ...options,
        method: "DELETE",
      });
    },
  });
}

export const socialClient = createSocialClient();

export const getPhotoSocial = (...arguments_) => socialClient.getPhotoSocial(...arguments_);
export const setPhotoLiked = (...arguments_) => socialClient.setPhotoLiked(...arguments_);
export const getPhotoComments = (...arguments_) => socialClient.getPhotoComments(...arguments_);
export const submitPhotoComment = (...arguments_) => socialClient.submitPhotoComment(...arguments_);
export const deleteOwnPhotoComment = (...arguments_) => socialClient.deleteOwnPhotoComment(...arguments_);
export const getAdminSocialStats = (...arguments_) => socialClient.getAdminSocialStats(...arguments_);
export const getAdminComments = (...arguments_) => socialClient.getAdminComments(...arguments_);
export const updateAdminComment = (...arguments_) => socialClient.updateAdminComment(...arguments_);
export const deleteAdminComment = (...arguments_) => socialClient.deleteAdminComment(...arguments_);
