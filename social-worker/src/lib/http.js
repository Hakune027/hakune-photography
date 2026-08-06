

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};



export function json(value, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}



function normalizeOrigin(value) {
  try { return new URL(value).origin; } catch { return ""; }
}



function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "https://hknterminal.top,https://www.hknterminal.top")
    .split(",")
    .map((value) => normalizeOrigin(value.trim()))
    .filter(Boolean);
}



export function corsHeaders(request, env) {
  const origin = normalizeOrigin(request.headers.get("Origin") || "");
  const allowed = allowedOrigins(env);
  const localOrigin = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin);
  if (!origin || (!allowed.includes(origin) && !localOrigin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET,POST,DELETE,PATCH,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Hakune-Visitor",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}



export function withCors(response, request, env) {
  const headers = new Headers(response.headers);
  Object.entries(corsHeaders(request, env)).forEach(([key, value]) => headers.set(key, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}



export function validateCorsOrigin(request, env) {
  const origin = normalizeOrigin(request.headers.get("Origin") || "");
  if (!origin) return true;
  if (/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin)) return true;
  return allowedOrigins(env).includes(origin);
}



export async function parseJson(request, maximumBytes = 8_192) {
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > maximumBytes) throw new HttpError(413, "提交内容过大");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maximumBytes) throw new HttpError(413, "提交内容过大");
  try { return JSON.parse(text || "{}"); } catch { throw new HttpError(400, "请求内容不是有效 JSON"); }
}



export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
