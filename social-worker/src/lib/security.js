import { HttpError, json } from "./http.js";
import { cleanText } from "./text.js";

function visitorToken(request) {
  const token = cleanText(request.headers.get("X-Hakune-Visitor"));
  if (token.length < 16 || token.length > 96 || !/^[A-Za-z0-9._:-]+$/.test(token)) {
    throw new HttpError(400, "访客标识无效");
  }
  return token;
}



async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}



export async function identityHashes(request, env) {
  const visitor = visitorToken(request);
  const salt = String(env.VISITOR_SALT || "");
  if (!salt) throw new HttpError(503, "互动服务尚未完成密钥配置");
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  return {
    visitorHash: await sha256(`visitor:${salt}:${visitor}`),
    rateHash: await sha256(`rate:${salt}:${visitor}:${ip}`),
  };
}



export async function enforceRateLimit(db, rateKey, action, limit, windowSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / windowSeconds) * windowSeconds;
  await db.prepare(`
    INSERT INTO rate_limits (rate_key, action, window_start, count)
    VALUES (?1, ?2, ?3, 1)
    ON CONFLICT(rate_key, action, window_start)
    DO UPDATE SET count = count + 1
  `).bind(rateKey, action, windowStart).run();
  const row = await db.prepare(`
    SELECT count FROM rate_limits WHERE rate_key = ?1 AND action = ?2 AND window_start = ?3
  `).bind(rateKey, action, windowStart).first();
  if (Number(row?.count || 0) > limit) throw new HttpError(429, "操作过于频繁，请稍后再试");

  if (Math.random() < 0.02) {
    const before = windowStart - 86_400;
    await db.prepare("DELETE FROM rate_limits WHERE window_start < ?1").bind(before).run();
  }
}



export async function verifyTurnstile(request, env, token) {
  const secret = cleanText(env.TURNSTILE_SECRET_KEY);
  if (!secret) return;
  if (!token) throw new HttpError(400, "请完成人机验证");

  const form = new FormData();
  form.set("secret", secret);
  form.set("response", token);
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) form.set("remoteip", ip);

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  const result = await response.json();
  if (!result.success) throw new HttpError(400, "人机验证失败，请重试");

  const expectedHostnames = String(env.TURNSTILE_HOSTNAMES || "hknterminal.top,www.hknterminal.top")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const hostname = String(result.hostname || "").toLowerCase();
  const localHostname = hostname === "localhost" || hostname === "127.0.0.1";
  if (expectedHostnames.length && !expectedHostnames.includes(hostname) && !localHostname) {
    throw new HttpError(400, "人机验证来源不匹配");
  }
}



function bearerToken(request) {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") || "");
  return match?.[1] || "";
}



async function secureEqual(left, right) {
  if (!left || !right) return false;
  const [leftHash, rightHash] = await Promise.all([sha256(left), sha256(right)]);
  let mismatch = leftHash.length ^ rightHash.length;
  const length = Math.max(leftHash.length, rightHash.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= (leftHash.charCodeAt(index) || 0) ^ (rightHash.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}



export async function requireAdmin(request, env) {
  const configured = cleanText(env.ADMIN_TOKEN);
  if (!configured) throw new HttpError(503, "管理密钥尚未配置");
  if (!await secureEqual(bearerToken(request), configured)) throw new HttpError(401, "管理密钥不正确");
}
