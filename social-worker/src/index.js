import { flushInteractionEmailBatch, queueInteractionEmail } from "./email/interaction-digest.js";
import { corsHeaders, HttpError, json, parseJson, validateCorsOrigin, withCors } from "./lib/http.js";
import { enforceRateLimit, identityHashes, requireAdmin, verifyTurnstile } from "./lib/security.js";
import { cleanText } from "./lib/text.js";

const PHOTO_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;


const COMMENT_STATUSES = new Set(["pending", "approved", "hidden"]);



function validatePhotoId(value) {
  const photoId = cleanText(value);
  if (!PHOTO_ID_PATTERN.test(photoId)) throw new HttpError(400, "照片编号无效");
  return photoId;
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



async function setLike(request, env, context, photoId, liked) {
  const { visitorHash, rateHash } = await identityHashes(request, env);
  await enforceRateLimit(env.DB, rateHash, "like", 30, 60);
  const now = Math.floor(Date.now() / 1000);
  let newlyCreated = false;
  if (liked) {
    const result = await env.DB.prepare(`
      INSERT INTO likes (photo_id, visitor_hash, created_at)
      VALUES (?1, ?2, ?3)
      ON CONFLICT(photo_id, visitor_hash) DO NOTHING
    `).bind(photoId, visitorHash, now).run();
    newlyCreated = Number(result.meta?.changes || 0) > 0;
  } else {
    await env.DB.prepare("DELETE FROM likes WHERE photo_id = ?1 AND visitor_hash = ?2")
      .bind(photoId, visitorHash).run();
    await env.DB.prepare("DELETE FROM email_notification_events WHERE type = 'like' AND photo_id = ?1 AND source_id = ?2")
      .bind(photoId, visitorHash).run();
  }
  const countRow = await env.DB.prepare("SELECT COUNT(*) AS count FROM likes WHERE photo_id = ?1").bind(photoId).first();
  const likeCount = Number(countRow?.count || 0);
  if (liked && newlyCreated) {
    await queueInteractionEmail(env, {
      type: "like",
      photoId,
      likeCount,
      createdAt: now,
      sourceId: visitorHash,
    });
  }
  return json({ photoId, liked, likeCount });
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
  await env.DB.prepare("DELETE FROM email_notification_events WHERE type = 'comment' AND source_id = ?1")
    .bind(commentId).run();
  const countRow = await env.DB.prepare("SELECT COUNT(*) AS count FROM comments WHERE photo_id = ?1 AND status = 'approved'")
    .bind(photoId).first();
  return json({
    ok: true,
    id: commentId,
    photoId,
    commentCount: Number(countRow?.count || 0),
  });
}



async function createComment(request, env, context, photoId) {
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
  await queueInteractionEmail(env, {
    type: "comment",
    photoId,
    nickname,
    content,
    status,
    createdAt: now,
    sourceId: id,
  });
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
  await env.DB.prepare("DELETE FROM email_notification_events WHERE type = 'comment' AND source_id = ?1")
    .bind(commentId).run();
  return json({ ok: true, id: commentId });
}



async function route(request, env, context) {
  if (!env.DB) throw new HttpError(503, "D1 数据库尚未绑定");
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  if (request.method === "GET" && pathname === "/health") return json({ ok: true, service: "hakune-social" });

  let match = /^\/photos\/([^/]+)\/social$/.exec(pathname);
  if (match && request.method === "GET") return photoSummary(request, env, validatePhotoId(decodeURIComponent(match[1])));

  match = /^\/photos\/([^/]+)\/like$/.exec(pathname);
  if (match && request.method === "POST") return setLike(request, env, context, validatePhotoId(decodeURIComponent(match[1])), true);
  if (match && request.method === "DELETE") return setLike(request, env, context, validatePhotoId(decodeURIComponent(match[1])), false);

  match = /^\/photos\/([^/]+)\/comments$/.exec(pathname);
  if (match && request.method === "GET") return publicComments(request, env, validatePhotoId(decodeURIComponent(match[1])), url);
  if (match && request.method === "POST") return createComment(request, env, context, validatePhotoId(decodeURIComponent(match[1])));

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
  async fetch(request, env, context) {
    if (request.method === "OPTIONS") {
      if (!validateCorsOrigin(request, env)) return json({ error: "来源不被允许" }, 403);
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (!validateCorsOrigin(request, env)) return withCors(json({ error: "来源不被允许" }, 403), request, env);
    try {
      return withCors(await route(request, env, context), request, env);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : "互动服务发生错误";
      if (!(error instanceof HttpError)) console.error(error);
      return withCors(json({ error: message, details: error.details }, status), request, env);
    }
  },

  async scheduled(_controller, env) {
    await flushInteractionEmailBatch(env);
  },
};
