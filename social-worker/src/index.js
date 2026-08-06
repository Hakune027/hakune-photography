const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const PHOTO_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const COMMENT_STATUSES = new Set(["pending", "approved", "hidden"]);

function json(value, status = 200, extraHeaders = {}) {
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

function corsHeaders(request, env) {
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

function withCors(response, request, env) {
  const headers = new Headers(response.headers);
  Object.entries(corsHeaders(request, env)).forEach(([key, value]) => headers.set(key, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function validateCorsOrigin(request, env) {
  const origin = normalizeOrigin(request.headers.get("Origin") || "");
  if (!origin) return true;
  if (/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin)) return true;
  return allowedOrigins(env).includes(origin);
}

async function parseJson(request, maximumBytes = 8_192) {
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > maximumBytes) throw new HttpError(413, "提交内容过大");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maximumBytes) throw new HttpError(413, "提交内容过大");
  try { return JSON.parse(text || "{}"); } catch { throw new HttpError(400, "请求内容不是有效 JSON"); }
}

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function cleanText(value) {
  return String(value || "").replace(/\r\n?/g, "\n").trim();
}

function validatePhotoId(value) {
  const photoId = cleanText(value);
  if (!PHOTO_ID_PATTERN.test(photoId)) throw new HttpError(400, "照片编号无效");
  return photoId;
}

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

async function identityHashes(request, env) {
  const visitor = visitorToken(request);
  const salt = String(env.VISITOR_SALT || "");
  if (!salt) throw new HttpError(503, "互动服务尚未完成密钥配置");
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  return {
    visitorHash: await sha256(`visitor:${salt}:${visitor}`),
    rateHash: await sha256(`rate:${salt}:${visitor}:${ip}`),
  };
}

async function enforceRateLimit(db, rateKey, action, limit, windowSeconds) {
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

async function verifyTurnstile(request, env, token) {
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

async function requireAdmin(request, env) {
  const configured = cleanText(env.ADMIN_TOKEN);
  if (!configured) throw new HttpError(503, "管理密钥尚未配置");
  if (!await secureEqual(bearerToken(request), configured)) throw new HttpError(401, "管理密钥不正确");
}

async function photoSummary(request, env, photoId) {
  const { visitorHash } = await identityHashes(request, env);
  const [likeRow, commentRow, likedRow] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS count FROM likes WHERE photo_id = ?1").bind(photoId).first(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM comments WHERE photo_id = ?1 AND status = 'approved'").bind(photoId).first(),
    env.DB.prepare("SELECT 1 AS liked FROM likes WHERE photo_id = ?1 AND visitor_hash = ?2").bind(photoId, visitorHash).first(),
  ]);
  return json({
    photoId,
    likeCount: Number(likeRow?.count || 0),
    commentCount: Number(commentRow?.count || 0),
    liked: Boolean(likedRow),
  });
}

async function setLike(request, env, photoId, liked) {
  const { visitorHash, rateHash } = await identityHashes(request, env);
  await enforceRateLimit(env.DB, rateHash, "like", 30, 60);
  const now = Math.floor(Date.now() / 1000);
  if (liked) {
    await env.DB.prepare(`
      INSERT INTO likes (photo_id, visitor_hash, created_at)
      VALUES (?1, ?2, ?3)
      ON CONFLICT(photo_id, visitor_hash) DO NOTHING
    `).bind(photoId, visitorHash, now).run();
  } else {
    await env.DB.prepare("DELETE FROM likes WHERE photo_id = ?1 AND visitor_hash = ?2")
      .bind(photoId, visitorHash).run();
  }
  const countRow = await env.DB.prepare("SELECT COUNT(*) AS count FROM likes WHERE photo_id = ?1").bind(photoId).first();
  return json({ photoId, liked, likeCount: Number(countRow?.count || 0) });
}

async function publicComments(request, env, photoId, url) {
  const { visitorHash } = await identityHashes(request, env);
  const requestedLimit = Number(url.searchParams.get("limit") || 40);
  const limit = Math.max(1, Math.min(80, Number.isFinite(requestedLimit) ? requestedLimit : 40));
  const result = await env.DB.prepare(`
    SELECT id, nickname, content, visitor_hash, created_at
    FROM comments
    WHERE photo_id = ?1 AND status = 'approved'
    ORDER BY created_at DESC, id DESC
    LIMIT ?2
  `).bind(photoId, limit).all();
  const countRow = await env.DB.prepare("SELECT COUNT(*) AS count FROM comments WHERE photo_id = ?1 AND status = 'approved'").bind(photoId).first();
  return json({
    photoId,
    commentCount: Number(countRow?.count || 0),
    comments: (result.results || []).map((row) => ({
      id: row.id,
      nickname: row.nickname,
      content: row.content,
      createdAt: new Date(Number(row.created_at) * 1000).toISOString(),
      owned: row.visitor_hash === visitorHash,
    })),
  });
}

async function deleteOwnComment(request, env, photoId, commentId) {
  const { visitorHash, rateHash } = await identityHashes(request, env);
  await enforceRateLimit(env.DB, rateHash, "comment-delete", 20, 60);
  const result = await env.DB.prepare(`
    DELETE FROM comments
    WHERE id = ?1 AND photo_id = ?2 AND visitor_hash = ?3
  `).bind(commentId, photoId, visitorHash).run();
  if (!result.meta?.changes) throw new HttpError(404, "评论不存在或不属于当前访客");
  const countRow = await env.DB.prepare("SELECT COUNT(*) AS count FROM comments WHERE photo_id = ?1 AND status = 'approved'")
    .bind(photoId).first();
  return json({
    ok: true,
    id: commentId,
    photoId,
    commentCount: Number(countRow?.count || 0),
  });
}

async function createComment(request, env, photoId) {
  const { visitorHash, rateHash } = await identityHashes(request, env);
  await enforceRateLimit(env.DB, rateHash, "comment", 4, 600);
  const body = await parseJson(request);
  const requestedNickname = cleanText(body.nickname);
  const nickname = requestedNickname || "匿名";
  const content = cleanText(body.content);
  if (Array.from(requestedNickname).length > 24) throw new HttpError(400, "昵称最多 24 个字符");
  const contentLength = Array.from(content).length;
  if (contentLength < 2 || contentLength > 500) throw new HttpError(400, "评论需要 2～500 个字符");
  await verifyTurnstile(request, env, cleanText(body.turnstileToken));

  const now = Math.floor(Date.now() / 1000);
  const status = String(env.COMMENT_AUTO_APPROVE || "").toLowerCase() === "true" ? "approved" : "pending";
  const id = crypto.randomUUID();
  await env.DB.prepare(`
    INSERT INTO comments (id, photo_id, nickname, content, status, visitor_hash, created_at, updated_at)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
  `).bind(id, photoId, nickname, content, status, visitorHash, now).run();
  return json({ id, photoId, status, createdAt: new Date(now * 1000).toISOString() }, 201);
}


async function adminStats(request, env, url) {
  await requireAdmin(request, env);
  const requestedLimit = Number(url.searchParams.get("limit") || 12);
  const limit = Math.max(1, Math.min(50, Number.isFinite(requestedLimit) ? requestedLimit : 12));
  const sevenDaysAgo = Math.floor(Date.now() / 1000) - 7 * 86_400;

  const [totalsRow, topRows] = await Promise.all([
    env.DB.prepare(`
      SELECT
        COUNT(*) AS total_likes,
        COUNT(DISTINCT photo_id) AS liked_photos,
        SUM(CASE WHEN created_at >= ?1 THEN 1 ELSE 0 END) AS likes_last_7_days
      FROM likes
    `).bind(sevenDaysAgo).first(),
    env.DB.prepare(`
      SELECT
        photo_id,
        COUNT(*) AS like_count,
        MAX(created_at) AS last_liked_at
      FROM likes
      GROUP BY photo_id
      ORDER BY like_count DESC, last_liked_at DESC, photo_id ASC
      LIMIT ?1
    `).bind(limit).all(),
  ]);

  return json({
    totals: {
      likes: Number(totalsRow?.total_likes || 0),
      likedPhotos: Number(totalsRow?.liked_photos || 0),
      likesLast7Days: Number(totalsRow?.likes_last_7_days || 0),
    },
    topPhotos: (topRows.results || []).map((row) => ({
      photoId: row.photo_id,
      likeCount: Number(row.like_count || 0),
      lastLikedAt: row.last_liked_at ? new Date(Number(row.last_liked_at) * 1000).toISOString() : null,
    })),
  });
}

async function adminComments(request, env, url) {
  await requireAdmin(request, env);
  const status = cleanText(url.searchParams.get("status") || "pending");
  if (status !== "all" && !COMMENT_STATUSES.has(status)) throw new HttpError(400, "评论状态无效");
  const query = cleanText(url.searchParams.get("query") || "").slice(0, 120);
  const photoId = cleanText(url.searchParams.get("photoId") || "");
  const requestedLimit = Number(url.searchParams.get("limit") || 80);
  const limit = Math.max(1, Math.min(200, Number.isFinite(requestedLimit) ? requestedLimit : 80));

  const conditions = [];
  const bindings = [];
  if (status !== "all") {
    conditions.push(`status = ?${bindings.length + 1}`);
    bindings.push(status);
  }
  if (photoId) {
    conditions.push(`photo_id = ?${bindings.length + 1}`);
    bindings.push(photoId);
  }
  if (query) {
    conditions.push(`(nickname LIKE ?${bindings.length + 1} OR content LIKE ?${bindings.length + 1} OR photo_id LIKE ?${bindings.length + 1})`);
    bindings.push(`%${query}%`);
  }
  bindings.push(limit);
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = await env.DB.prepare(`
    SELECT id, photo_id, nickname, content, status, created_at, updated_at
    FROM comments
    ${where}
    ORDER BY created_at DESC, id DESC
    LIMIT ?${bindings.length}
  `).bind(...bindings).all();
  const countRows = await env.DB.prepare(`
    SELECT status, COUNT(*) AS count FROM comments GROUP BY status
  `).all();
  const counts = { pending: 0, approved: 0, hidden: 0, all: 0 };
  for (const row of countRows.results || []) {
    counts[row.status] = Number(row.count || 0);
    counts.all += Number(row.count || 0);
  }

  return json({
    counts,
    comments: (rows.results || []).map((row) => ({
      id: row.id,
      photoId: row.photo_id,
      nickname: row.nickname,
      content: row.content,
      status: row.status,
      createdAt: new Date(Number(row.created_at) * 1000).toISOString(),
      updatedAt: new Date(Number(row.updated_at) * 1000).toISOString(),
    })),
  });
}

async function updateComment(request, env, commentId) {
  await requireAdmin(request, env);
  const body = await parseJson(request, 1_024);
  const status = cleanText(body.status);
  if (!COMMENT_STATUSES.has(status)) throw new HttpError(400, "评论状态无效");
  const now = Math.floor(Date.now() / 1000);
  const result = await env.DB.prepare("UPDATE comments SET status = ?1, updated_at = ?2 WHERE id = ?3")
    .bind(status, now, commentId).run();
  if (!result.meta?.changes) throw new HttpError(404, "评论不存在");
  return json({ id: commentId, status });
}

async function deleteComment(request, env, commentId) {
  await requireAdmin(request, env);
  const result = await env.DB.prepare("DELETE FROM comments WHERE id = ?1").bind(commentId).run();
  if (!result.meta?.changes) throw new HttpError(404, "评论不存在");
  return json({ ok: true, id: commentId });
}

async function route(request, env) {
  if (!env.DB) throw new HttpError(503, "D1 数据库尚未绑定");
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  if (request.method === "GET" && pathname === "/health") return json({ ok: true, service: "hakune-social" });

  let match = /^\/photos\/([^/]+)\/social$/.exec(pathname);
  if (match && request.method === "GET") return photoSummary(request, env, validatePhotoId(decodeURIComponent(match[1])));

  match = /^\/photos\/([^/]+)\/like$/.exec(pathname);
  if (match && request.method === "POST") return setLike(request, env, validatePhotoId(decodeURIComponent(match[1])), true);
  if (match && request.method === "DELETE") return setLike(request, env, validatePhotoId(decodeURIComponent(match[1])), false);

  match = /^\/photos\/([^/]+)\/comments$/.exec(pathname);
  if (match && request.method === "GET") return publicComments(request, env, validatePhotoId(decodeURIComponent(match[1])), url);
  if (match && request.method === "POST") return createComment(request, env, validatePhotoId(decodeURIComponent(match[1])));

  match = /^\/photos\/([^/]+)\/comments\/([^/]+)$/.exec(pathname);
  if (match && request.method === "DELETE") {
    return deleteOwnComment(
      request,
      env,
      validatePhotoId(decodeURIComponent(match[1])),
      decodeURIComponent(match[2]),
    );
  }

  if (pathname === "/admin/stats" && request.method === "GET") return adminStats(request, env, url);
  if (pathname === "/admin/comments" && request.method === "GET") return adminComments(request, env, url);

  match = /^\/admin\/comments\/([^/]+)$/.exec(pathname);
  if (match && request.method === "PATCH") return updateComment(request, env, decodeURIComponent(match[1]));
  if (match && request.method === "DELETE") return deleteComment(request, env, decodeURIComponent(match[1]));

  throw new HttpError(404, "接口不存在");
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      if (!validateCorsOrigin(request, env)) return json({ error: "来源不被允许" }, 403);
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (!validateCorsOrigin(request, env)) return withCors(json({ error: "来源不被允许" }, 403), request, env);
    try {
      return withCors(await route(request, env), request, env);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : "互动服务发生错误";
      if (!(error instanceof HttpError)) console.error(error);
      return withCors(json({ error: message, details: error.details }, status), request, env);
    }
  },
};
