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

function flagEnabled(value, fallback = true) {
  const normalized = cleanText(value).toLowerCase();
  if (!normalized) return fallback;
  return !["0", "false", "off", "no"].includes(normalized);
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function emailRecipients(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatNotificationTime(env, unixSeconds) {
  const timeZone = cleanText(env.EMAIL_NOTIFY_TIME_ZONE) || "Asia/Tokyo";
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(unixSeconds * 1000));
  } catch {
    return new Date(unixSeconds * 1000).toISOString();
  }
}

function boundedInteger(value, fallback, minimum, maximum) {
  const parsed = Number.parseInt(cleanText(value), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(minimum, Math.min(maximum, parsed));
}

function notificationConfig(env) {
  const apiKey = cleanText(env.RESEND_API_KEY);
  const from = cleanText(env.EMAIL_NOTIFY_FROM);
  const to = emailRecipients(env.EMAIL_NOTIFY_TO);
  if (!apiKey || !from || !to.length) return null;
  return {
    apiKey,
    from,
    to,
    siteUrl: cleanText(env.SITE_PUBLIC_URL) || "https://hknterminal.top",
    likesEnabled: flagEnabled(env.EMAIL_NOTIFY_LIKES, true),
    commentsEnabled: flagEnabled(env.EMAIL_NOTIFY_COMMENTS, true),
    quietSeconds: boundedInteger(env.EMAIL_NOTIFY_BATCH_WINDOW_SECONDS, 300, 0, 3_600),
    maxWaitSeconds: boundedInteger(env.EMAIL_NOTIFY_BATCH_MAX_WAIT_SECONDS, 900, 0, 86_400),
    maxEvents: boundedInteger(env.EMAIL_NOTIFY_BATCH_MAX_EVENTS, 500, 1, 2_000),
    commentPreviewLimit: boundedInteger(env.EMAIL_NOTIFY_COMMENT_PREVIEW_LIMIT, 40, 1, 200),
    thumbnailBaseUrl: cleanText(env.EMAIL_NOTIFY_THUMBNAIL_BASE_URL)
      || `${(cleanText(env.SITE_PUBLIC_URL) || "https://hknterminal.top").replace(/\/$/, "")}/photos/studio/thumbs/`,
  };
}

function photoThumbnailUrl(config, photoId) {
  const base = String(config.thumbnailBaseUrl || "").replace(/\/?$/, "/");
  try {
    return new URL(`${encodeURIComponent(String(photoId || ""))}.webp`, base).toString();
  } catch {
    return `${base}${encodeURIComponent(String(photoId || ""))}.webp`;
  }
}

function photoThumbnailHtml(config, photoId, size = 86) {
  const url = escapeHtml(photoThumbnailUrl(config, photoId));
  const safeId = escapeHtml(photoId);
  return `<img src="${url}" width="${size}" height="${size}" alt="照片 ${safeId}" style="display:block;width:${size}px;height:${size}px;object-fit:cover;background:#e9e6df;border:0;" />`;
}

function interactionNotificationEnabled(config, interactionType) {
  if (!config) return false;
  if (interactionType === "like") return config.likesEnabled;
  if (interactionType === "comment") return config.commentsEnabled;
  return false;
}

async function queueInteractionEmail(env, interaction) {
  const config = notificationConfig(env);
  if (!interactionNotificationEnabled(config, interaction.type)) return;

  try {
    await env.DB.prepare(`
      INSERT INTO email_notification_events (
        type,
        photo_id,
        nickname,
        content,
        comment_status,
        like_count,
        created_at,
        source_id
      )
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
    `).bind(
      interaction.type,
      interaction.photoId,
      interaction.nickname || null,
      interaction.content || null,
      interaction.status || null,
      interaction.likeCount == null ? null : Number(interaction.likeCount),
      interaction.createdAt,
      interaction.sourceId || null,
    ).run();
  } catch (error) {
    // 邮件通知不能影响点赞或评论本身；未迁移数据库时也只记录错误。
    console.error("互动邮件入队失败", error);
  }
}

function notificationSummary(events) {
  const likes = events.filter((event) => event.type === "like");
  const comments = events.filter((event) => event.type === "comment");
  const likeGroups = new Map();

  for (const event of likes) {
    const current = likeGroups.get(event.photo_id) || {
      photoId: event.photo_id,
      added: 0,
      latestTotal: 0,
      lastCreatedAt: 0,
    };
    current.added += 1;
    current.latestTotal = Number(event.like_count || current.latestTotal || 0);
    current.lastCreatedAt = Math.max(current.lastCreatedAt, Number(event.created_at || 0));
    likeGroups.set(event.photo_id, current);
  }

  return {
    likeCount: likes.length,
    commentCount: comments.length,
    likeGroups: Array.from(likeGroups.values()).sort(
      (left, right) => right.lastCreatedAt - left.lastCreatedAt || left.photoId.localeCompare(right.photoId),
    ),
    comments,
    firstCreatedAt: Math.min(...events.map((event) => Number(event.created_at || 0))),
    lastCreatedAt: Math.max(...events.map((event) => Number(event.created_at || 0))),
  };
}

function notificationSubject(summary) {
  const total = summary.likeCount + summary.commentCount;
  if (total === 1 && summary.likeCount === 1) {
    return `HAKUNE ARCHIVE｜新点赞｜${summary.likeGroups[0]?.photoId || ""}`;
  }
  if (total === 1 && summary.commentCount === 1) {
    return `HAKUNE ARCHIVE｜新评论｜${summary.comments[0]?.photo_id || ""}`;
  }

  const parts = [];
  if (summary.likeCount) parts.push(`${summary.likeCount} 个点赞`);
  if (summary.commentCount) parts.push(`${summary.commentCount} 条评论`);
  return `HAKUNE ARCHIVE｜互动汇总｜${parts.join(" · ")}`;
}

async function sendInteractionDigestEmail(env, events, batchKey) {
  const config = notificationConfig(env);
  if (!config || !events.length) return;

  const summary = notificationSummary(events);
  const subject = notificationSubject(summary);
  const siteUrl = escapeHtml(config.siteUrl);
  const startTime = formatNotificationTime(env, summary.firstCreatedAt);
  const endTime = formatNotificationTime(env, summary.lastCreatedAt);
  const rangeText = summary.firstCreatedAt === summary.lastCreatedAt
    ? startTime
    : `${startTime} ～ ${endTime}`;

  const likeRowsHtml = summary.likeGroups.map((group) => {
    const thumbnailUrl = escapeHtml(photoThumbnailUrl(config, group.photoId));
    return `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border-bottom:1px solid #e7e3db;">
        <tr>
          <td width="98" valign="middle" style="width:98px;padding:12px 12px 12px 0;">
            <a href="${thumbnailUrl}" style="text-decoration:none;">${photoThumbnailHtml(config, group.photoId, 86)}</a>
          </td>
          <td valign="middle" style="padding:12px 8px 12px 0;">
            <div style="font-size:14px;line-height:1.6;">照片 ${escapeHtml(group.photoId)}</div>
            <div style="margin-top:3px;color:#77736b;font-size:12px;">收到新的点赞</div>
          </td>
          <td valign="middle" align="right" style="padding:12px 0;white-space:nowrap;">
            <strong style="font-size:14px;">+${group.added} · 当前 ${group.latestTotal}</strong>
          </td>
        </tr>
      </table>`;
  }).join("");

  const likeRowsText = summary.likeGroups.map(
    (group) => `照片 ${group.photoId}：新增 ${group.added} 个，当前共 ${group.latestTotal} 个点赞`,
  ).join("\n");

  const visibleComments = summary.comments.slice(0, config.commentPreviewLimit);
  const hiddenCommentCount = Math.max(0, summary.comments.length - visibleComments.length);
  const commentRowsHtml = visibleComments.map((comment) => {
    const statusText = comment.comment_status === "approved" ? "已自动公开" : "等待审核";
    const thumbnailUrl = escapeHtml(photoThumbnailUrl(config, comment.photo_id));
    return `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;margin-top:12px;border-collapse:collapse;background:#f3f1ec;border-left:2px solid #9d2a22;">
        <tr>
          <td width="110" valign="top" style="width:110px;padding:14px 0 14px 14px;">
            <a href="${thumbnailUrl}" style="text-decoration:none;">${photoThumbnailHtml(config, comment.photo_id, 92)}</a>
          </td>
          <td valign="top" style="padding:14px 16px;">
            <div style="margin-bottom:8px;color:#77736b;font-size:12px;line-height:1.6;">
              照片 ${escapeHtml(comment.photo_id)} · ${escapeHtml(comment.nickname || "匿名")} · ${statusText}
            </div>
            <div style="margin-bottom:5px;color:#8f211b;font-size:11px;letter-spacing:.12em;">评论内容</div>
            <div style="font-size:14px;line-height:1.8;word-break:break-word;">${escapeHtml(comment.content || "").replace(/\n/g, "<br>")}</div>
          </td>
        </tr>
      </table>`;
  }).join("");

  const commentRowsText = visibleComments.map((comment) => {
    const statusText = comment.comment_status === "approved" ? "已自动公开" : "等待审核";
    return `照片 ${comment.photo_id}｜${comment.nickname || "匿名"}｜${statusText}\n${comment.content || ""}`;
  }).join("\n\n");

  const hiddenCommentsHtml = hiddenCommentCount
    ? `<p style="margin:14px 0 0;color:#77736b;">另有 ${hiddenCommentCount} 条评论未在邮件中展开，请进入网站查看。</p>`
    : "";
  const hiddenCommentsText = hiddenCommentCount
    ? `\n另有 ${hiddenCommentCount} 条评论未在邮件中展开，请进入网站查看。`
    : "";

  const heading = summary.likeCount && summary.commentCount
    ? "收到一批新的互动"
    : summary.likeCount
      ? `收到 ${summary.likeCount} 个新点赞`
      : `收到 ${summary.commentCount} 条新评论`;

  const sectionsHtml = [
    summary.likeCount ? `
      <section style="margin-top:22px;padding-top:18px;border-top:1px solid #d9d6cf;">
        <h2 style="margin:0 0 8px;font-size:15px;font-weight:600;">点赞 · ${summary.likeCount}</h2>
        ${likeRowsHtml}
      </section>` : "",
    summary.commentCount ? `
      <section style="margin-top:22px;padding-top:18px;border-top:1px solid #d9d6cf;">
        <h2 style="margin:0;font-size:15px;font-weight:600;">评论 · ${summary.commentCount}</h2>
        ${commentRowsHtml}
        ${hiddenCommentsHtml}
      </section>` : "",
  ].join("");

  const sectionsText = [
    summary.likeCount ? `点赞（${summary.likeCount}）\n${likeRowsText}` : "",
    summary.commentCount ? `评论（${summary.commentCount}）\n${commentRowsText}${hiddenCommentsText}` : "",
  ].filter(Boolean).join("\n\n");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `hakune_digest_${batchKey}`.slice(0, 256),
    },
    body: JSON.stringify({
      from: config.from,
      to: config.to,
      subject,
      html: `<!doctype html>
        <html lang="zh-CN">
          <body style="margin:0;padding:28px;background:#eceae5;color:#24231f;font-family:Arial,'Noto Sans SC',sans-serif;">
            <main style="max-width:620px;margin:0 auto;padding:28px;background:#fffdf8;border:1px solid #d9d6cf;">
              <div style="font-size:11px;letter-spacing:.22em;color:#8a857c;">HAKUNE ARCHIVE</div>
              <h1 style="margin:14px 0 0;font-size:22px;font-weight:500;">${heading}</h1>
              <p style="margin:8px 0 0;color:#77736b;">${escapeHtml(rangeText)}</p>
              ${sectionsHtml}
              <a href="${siteUrl}" style="display:inline-block;margin-top:22px;color:#8f211b;text-decoration:none;">打开网站 →</a>
            </main>
          </body>
        </html>`,
      text: `HAKUNE ARCHIVE\n${heading}\n${rangeText}\n\n${sectionsText}\n\n网站：${config.siteUrl}`,
    }),
  });

  if (!response.ok) {
    const responseText = await response.text().catch(() => "");
    throw new Error(`邮件通知发送失败（${response.status}）：${responseText.slice(0, 300)}`);
  }
}

async function claimNextNotificationBatch(env, config, now) {
  const retryRow = await env.DB.prepare(`
    SELECT batch_key
    FROM email_notification_events
    WHERE batch_key IS NOT NULL
    ORDER BY id ASC
    LIMIT 1
  `).first();
  if (retryRow?.batch_key) return retryRow.batch_key;

  const candidate = await env.DB.prepare(`
    SELECT
      MIN(id) AS first_id,
      MAX(id) AS last_id,
      MIN(created_at) AS oldest_at,
      MAX(created_at) AS newest_at,
      COUNT(*) AS event_count
    FROM (
      SELECT id, created_at
      FROM email_notification_events
      WHERE batch_key IS NULL
      ORDER BY id ASC
      LIMIT ?1
    )
  `).bind(config.maxEvents).first();

  const eventCount = Number(candidate?.event_count || 0);
  if (!eventCount) return "";

  const quietSeconds = Math.max(0, config.quietSeconds);
  const maxWaitSeconds = Math.max(quietSeconds, config.maxWaitSeconds);
  const newestAt = Number(candidate.newest_at || 0);
  const oldestAt = Number(candidate.oldest_at || 0);
  const quietWindowElapsed = newestAt <= now - quietSeconds;
  const maximumWaitElapsed = oldestAt <= now - maxWaitSeconds;
  if (!quietWindowElapsed && !maximumWaitElapsed) return "";

  const batchKey = `${Number(candidate.first_id)}_${Number(candidate.last_id)}`;
  await env.DB.prepare(`
    UPDATE email_notification_events
    SET batch_key = ?1
    WHERE batch_key IS NULL AND id >= ?2 AND id <= ?3
  `).bind(batchKey, Number(candidate.first_id), Number(candidate.last_id)).run();

  return batchKey;
}

async function removeCancelledNotificationEvents(env, events) {
  const active = [];
  for (const event of events) {
    if (!event.source_id) {
      active.push(event);
      continue;
    }
    const exists = event.type === "like"
      ? await env.DB.prepare("SELECT 1 AS present FROM likes WHERE photo_id = ?1 AND visitor_hash = ?2")
          .bind(event.photo_id, event.source_id).first()
      : await env.DB.prepare("SELECT 1 AS present FROM comments WHERE id = ?1 AND photo_id = ?2")
          .bind(event.source_id, event.photo_id).first();
    if (exists) {
      active.push(event);
    } else {
      await env.DB.prepare("DELETE FROM email_notification_events WHERE id = ?1").bind(event.id).run();
    }
  }
  return active;
}

async function flushInteractionEmailBatch(env) {
  const config = notificationConfig(env);
  if (!config) return;

  if (!config.likesEnabled) {
    await env.DB.prepare("DELETE FROM email_notification_events WHERE type = 'like'").run();
  }
  if (!config.commentsEnabled) {
    await env.DB.prepare("DELETE FROM email_notification_events WHERE type = 'comment'").run();
  }
  if (!config.likesEnabled && !config.commentsEnabled) return;

  const now = Math.floor(Date.now() / 1000);
  let batchKey = "";
  try {
    batchKey = await claimNextNotificationBatch(env, config, now);
  } catch (error) {
    // 允许先部署代码再执行迁移，互动接口仍可继续使用。
    console.error("读取互动邮件队列失败", error);
    return;
  }
  if (!batchKey) return;

  const result = await env.DB.prepare(`
    SELECT
      id,
      type,
      photo_id,
      nickname,
      content,
      comment_status,
      like_count,
      created_at,
      source_id
    FROM email_notification_events
    WHERE batch_key = ?1
    ORDER BY id ASC
  `).bind(batchKey).all();
  const events = await removeCancelledNotificationEvents(env, result.results || []);
  if (!events.length) {
    await env.DB.prepare("DELETE FROM email_notification_events WHERE batch_key = ?1").bind(batchKey).run();
    return;
  }

  try {
    await sendInteractionDigestEmail(env, events, batchKey);
    await env.DB.prepare("DELETE FROM email_notification_events WHERE batch_key = ?1")
      .bind(batchKey).run();
  } catch (error) {
    // 保留同一批次与同一幂等键，下次 Cron 会安全重试。
    console.error("互动汇总邮件发送失败", error);
  }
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
