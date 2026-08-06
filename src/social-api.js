const DEFAULT_SOCIAL_API_BASE = "https://api.hknterminal.top";
const VISITOR_STORAGE_KEY = "hakune-social-visitor-v1";

export const SOCIAL_API_BASE = String(import.meta.env.VITE_SOCIAL_API_BASE || DEFAULT_SOCIAL_API_BASE).replace(/\/+$/, "");
export const TURNSTILE_SITE_KEY = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || "").trim();

function randomVisitorId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(18);
  globalThis.crypto?.getRandomValues?.(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("") || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function getSocialVisitorId() {
  try {
    const existing = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && existing.length >= 16 && existing.length <= 96) return existing;
    const created = randomVisitorId();
    window.localStorage.setItem(VISITOR_STORAGE_KEY, created);
    return created;
  } catch {
    return randomVisitorId();
  }
}

function normalizeApiBase(apiBase = SOCIAL_API_BASE) {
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
  const headers = {
    Accept: "application/json",
    "X-Hakune-Visitor": visitorId,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (adminToken) headers.Authorization = `Bearer ${adminToken}`;

  const response = await fetch(`${normalizeApiBase(apiBase)}${path}`, {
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

export function getPhotoSocial(photoId, options = {}) {
  return socialRequest(`/photos/${encodeURIComponent(photoId)}/social`, options);
}

export function setPhotoLiked(photoId, liked, options = {}) {
  return socialRequest(`/photos/${encodeURIComponent(photoId)}/like`, {
    ...options,
    method: liked ? "POST" : "DELETE",
  });
}

export function getPhotoComments(photoId, options = {}) {
  return socialRequest(`/photos/${encodeURIComponent(photoId)}/comments`, options);
}

export function submitPhotoComment(photoId, body, options = {}) {
  return socialRequest(`/photos/${encodeURIComponent(photoId)}/comments`, {
    ...options,
    method: "POST",
    body,
  });
}

export function deleteOwnPhotoComment(photoId, commentId, options = {}) {
  return socialRequest(`/photos/${encodeURIComponent(photoId)}/comments/${encodeURIComponent(commentId)}`, {
    ...options,
    method: "DELETE",
  });
}


export function getAdminSocialStats({ limit = 12 } = {}, options = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  return socialRequest(`/admin/stats?${params}`, options);
}

export function getAdminComments({ status = "pending", query = "", photoId = "", limit = 80 } = {}, options = {}) {
  const params = new URLSearchParams({ status, limit: String(limit) });
  if (query.trim()) params.set("query", query.trim());
  if (photoId) params.set("photoId", photoId);
  return socialRequest(`/admin/comments?${params}`, options);
}

export function updateAdminComment(commentId, status, options = {}) {
  return socialRequest(`/admin/comments/${encodeURIComponent(commentId)}`, {
    ...options,
    method: "PATCH",
    body: { status },
  });
}

export function deleteAdminComment(commentId, options = {}) {
  return socialRequest(`/admin/comments/${encodeURIComponent(commentId)}`, {
    ...options,
    method: "DELETE",
  });
}
