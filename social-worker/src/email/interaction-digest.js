import { cleanText, flagEnabled } from "../lib/text.js";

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
  const siteUrl = cleanText(env.SITE_PUBLIC_URL) || "https://www.hknterminal.top";
  return {
    apiKey,
    from,
    to,
    siteUrl,
    likesEnabled: flagEnabled(env.EMAIL_NOTIFY_LIKES, true),
    commentsEnabled: flagEnabled(env.EMAIL_NOTIFY_COMMENTS, true),
    quietSeconds: boundedInteger(env.EMAIL_NOTIFY_BATCH_WINDOW_SECONDS, 300, 0, 3_600),
    maxWaitSeconds: boundedInteger(env.EMAIL_NOTIFY_BATCH_MAX_WAIT_SECONDS, 900, 0, 86_400),
    maxEvents: boundedInteger(env.EMAIL_NOTIFY_BATCH_MAX_EVENTS, 500, 1, 2_000),
    commentPreviewLimit: boundedInteger(env.EMAIL_NOTIFY_COMMENT_PREVIEW_LIMIT, 40, 1, 200),
    thumbnailBaseUrl: cleanText(env.EMAIL_NOTIFY_THUMBNAIL_BASE_URL),
  };
}

async function loadThumbnails(config) {
  if (config.thumbnailBaseUrl) return;
  try {
    const response = await fetch(new URL("/photo-thumbnails.json", config.siteUrl), {
      signal: AbortSignal.timeout(4000),
    });
    if (response.ok) config.thumbnails = await response.json();
  } catch {
    // Notifications should still arrive when the public site is unavailable.
  }
}

function photoThumbnailHtml(config, photoId, size) {
  const file = config.thumbnails?.[photoId];
  let url;
  if (config.thumbnailBaseUrl) {
    url = config.thumbnailBaseUrl.replace(/\/?$/, "/") + encodeURIComponent(photoId) + ".webp";
  } else if (typeof file === "string" && /^\/assets\/media\/image\.[a-f0-9]{20}\.webp$/.test(file)) {
    url = new URL(file, config.siteUrl).href;
  }
  const safeId = escapeHtml(photoId);
  if (!url) return `照片 ${safeId}`;
  const src = escapeHtml(url);
  return `<a href="${src}" style="text-decoration:none;"><img src="${src}" width="${size}" height="${size}" alt="照片 ${safeId}" style="display:block;width:${size}px;height:${size}px;object-fit:cover;background:#e9e6df;border:0;" /></a>`;
}

function interactionNotificationEnabled(config, interactionType) {
  if (!config) return false;
  if (interactionType === "like") return config.likesEnabled;
  if (interactionType === "comment") return config.commentsEnabled;
  return false;
}



export async function queueInteractionEmail(env, interaction) {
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

  await loadThumbnails(config);
  const summary = notificationSummary(events);
  const subject = notificationSubject(summary);
  const siteUrl = escapeHtml(config.siteUrl);
  const startTime = formatNotificationTime(env, summary.firstCreatedAt);
  const endTime = formatNotificationTime(env, summary.lastCreatedAt);
  const rangeText = summary.firstCreatedAt === summary.lastCreatedAt
    ? startTime
    : `${startTime} ～ ${endTime}`;

  const likeRowsHtml = summary.likeGroups.map((group) => {
    return `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border-bottom:1px solid #e7e3db;">
        <tr>
          <td width="98" valign="middle" style="width:98px;padding:12px 12px 12px 0;">
            ${photoThumbnailHtml(config, group.photoId, 86)}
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
    return `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;margin-top:12px;border-collapse:collapse;background:#f3f1ec;border-left:2px solid #9d2a22;">
        <tr>
          <td width="110" valign="top" style="width:110px;padding:14px 0 14px 14px;">
            ${photoThumbnailHtml(config, comment.photo_id, 92)}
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



export async function flushInteractionEmailBatch(env) {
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
