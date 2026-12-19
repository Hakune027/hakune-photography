import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import worker from "../social-worker/src/index.js";

class D1Statement {
  constructor(database, sql, bindings = []) {
    this.database = database;
    this.sql = sql;
    this.bindings = bindings;
  }

  bind(...bindings) {
    return new D1Statement(this.database, this.sql, bindings);
  }

  compiled() {
    const parameters = [];
    const sql = this.sql.replace(/\?(\d+)/g, (_, rawIndex) => {
      parameters.push(this.bindings[Number(rawIndex) - 1]);
      return "?";
    });
    return { sql, parameters };
  }

  first() {
    const { sql, parameters } = this.compiled();
    return this.database.prepare(sql).get(...parameters) || null;
  }

  all() {
    const { sql, parameters } = this.compiled();
    return { results: this.database.prepare(sql).all(...parameters) };
  }

  run() {
    const { sql, parameters } = this.compiled();
    const result = this.database.prepare(sql).run(...parameters);
    return { success: true, meta: { changes: Number(result.changes || 0) } };
  }
}

class D1DatabaseMock {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    this.database.exec(readFileSync(new URL("../social-worker/migrations/0001_init.sql", import.meta.url), "utf8"));
    this.database.exec(readFileSync(new URL("../social-worker/migrations/0002_email_notification_queue.sql", import.meta.url), "utf8"));
    this.database.exec(readFileSync(new URL("../social-worker/migrations/0003_notification_cancellation.sql", import.meta.url), "utf8"));
  }

  prepare(sql) {
    return new D1Statement(this.database, sql);
  }
}

function createEnvironment() {
  return {
    DB: new D1DatabaseMock(),
    VISITOR_SALT: "test-visitor-salt-that-is-long-enough",
    ADMIN_TOKEN: "test-admin-token-that-is-long-enough",
    ALLOWED_ORIGINS: "https://hknterminal.top",
    COMMENT_AUTO_APPROVE: "false",
  };
}

function request(path, init = {}) {
  return new Request(`https://api.hknterminal.top${path}`, {
    ...init,
    headers: {
      Origin: "https://hknterminal.top",
      "X-Hakune-Visitor": "12345678-1234-1234-1234-123456789012",
      ...(init.headers || {}),
    },
  });
}

async function payload(response) {
  return { status: response.status, body: await response.json() };
}

test("likes toggle once per visitor and summary returns the visitor state", async () => {
  const env = createEnvironment();

  let result = await payload(await worker.fetch(request("/photos/01/social"), env));
  assert.deepEqual(result, { status: 200, body: { photoId: "01", likeCount: 0, commentCount: 0, liked: false } });

  result = await payload(await worker.fetch(request("/photos/01/like", { method: "POST" }), env));
  assert.equal(result.status, 200);
  assert.equal(result.body.likeCount, 1);
  assert.equal(result.body.liked, true);

  result = await payload(await worker.fetch(request("/photos/01/like", { method: "POST" }), env));
  assert.equal(result.body.likeCount, 1);

  result = await payload(await worker.fetch(request("/photos/01/like", { method: "DELETE" }), env));
  assert.equal(result.body.likeCount, 0);
  assert.equal(result.body.liked, false);
});

test("comments remain pending until approved by the Studio admin API", async () => {
  const env = createEnvironment();

  let result = await payload(await worker.fetch(request("/photos/01/comments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname: "访客", content: "很喜欢这张照片。" }),
  }), env));
  assert.equal(result.status, 201);
  assert.equal(result.body.status, "pending");
  const commentId = result.body.id;

  result = await payload(await worker.fetch(request("/photos/01/comments"), env));
  assert.equal(result.body.commentCount, 0);
  assert.deepEqual(result.body.comments, []);

  result = await payload(await worker.fetch(request("/admin/comments?status=pending", {
    headers: { Authorization: "Bearer test-admin-token-that-is-long-enough" },
  }), env));
  assert.equal(result.status, 200);
  assert.equal(result.body.comments.length, 1);
  assert.equal(result.body.comments[0].id, commentId);

  result = await payload(await worker.fetch(request(`/admin/comments/${commentId}`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer test-admin-token-that-is-long-enough",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "approved" }),
  }), env));
  assert.equal(result.status, 200);
  assert.equal(result.body.status, "approved");

  result = await payload(await worker.fetch(request("/photos/01/comments"), env));
  assert.equal(result.body.commentCount, 1);
  assert.equal(result.body.comments[0].nickname, "访客");
});

test("CORS and admin authorization reject untrusted requests", async () => {
  const env = createEnvironment();
  let response = await worker.fetch(new Request("https://api.hknterminal.top/health", {
    headers: { Origin: "https://example.com" },
  }), env);
  assert.equal(response.status, 403);

  response = await worker.fetch(request("/admin/comments?status=all", {
    headers: { Authorization: "Bearer wrong" },
  }), env);
  assert.equal(response.status, 401);
});

test("admin stats returns totals and a photo ranking", async () => {
  const env = createEnvironment();

  await worker.fetch(request("/photos/01/like", { method: "POST" }), env);
  await worker.fetch(new Request("https://api.hknterminal.top/photos/01/like", {
    method: "POST",
    headers: {
      Origin: "https://hknterminal.top",
      "X-Hakune-Visitor": "87654321-4321-4321-4321-210987654321",
    },
  }), env);
  await worker.fetch(new Request("https://api.hknterminal.top/photos/02/like", {
    method: "POST",
    headers: {
      Origin: "https://hknterminal.top",
      "X-Hakune-Visitor": "87654321-4321-4321-4321-210987654321",
    },
  }), env);

  const result = await payload(await worker.fetch(request("/admin/stats?limit=10", {
    headers: { Authorization: "Bearer test-admin-token-that-is-long-enough" },
  }), env));

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.totals, {
    likes: 3,
    likedPhotos: 2,
    likesLast7Days: 3,
  });
  assert.equal(result.body.topPhotos[0].photoId, "01");
  assert.equal(result.body.topPhotos[0].likeCount, 2);
  assert.equal(result.body.topPhotos[1].photoId, "02");
  assert.equal(result.body.topPhotos[1].likeCount, 1);
});

test("visitors can delete only comments created by the same browser identity", async () => {
  const env = createEnvironment();
  env.COMMENT_AUTO_APPROVE = "true";

  const ownerHeaders = {
    "Content-Type": "application/json",
    "X-Hakune-Visitor": "owner-visitor-123456789012345678901234",
  };
  const otherHeaders = {
    "X-Hakune-Visitor": "other-visitor-123456789012345678901234",
  };

  let result = await payload(await worker.fetch(request("/photos/01/comments", {
    method: "POST",
    headers: ownerHeaders,
    body: JSON.stringify({ nickname: "本人", content: "あとで削除できるコメント" }),
  }), env));
  assert.equal(result.status, 201);
  const commentId = result.body.id;

  result = await payload(await worker.fetch(request("/photos/01/comments", {
    headers: ownerHeaders,
  }), env));
  assert.equal(result.status, 200);
  assert.equal(result.body.comments[0].owned, true);

  result = await payload(await worker.fetch(request("/photos/01/comments", {
    headers: otherHeaders,
  }), env));
  assert.equal(result.status, 200);
  assert.equal(result.body.comments[0].owned, false);

  result = await payload(await worker.fetch(request(`/photos/01/comments/${commentId}`, {
    method: "DELETE",
    headers: otherHeaders,
  }), env));
  assert.equal(result.status, 404);

  result = await payload(await worker.fetch(request(`/photos/01/comments/${commentId}`, {
    method: "DELETE",
    headers: ownerHeaders,
  }), env));
  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.commentCount, 0);

  result = await payload(await worker.fetch(request("/photos/01/comments", {
    headers: ownerHeaders,
  }), env));
  assert.equal(result.body.commentCount, 0);
  assert.deepEqual(result.body.comments, []);
});

test("nickname is optional and blank submissions are published as anonymous", async () => {
  const env = createEnvironment();
  env.COMMENT_AUTO_APPROVE = "true";

  let result = await payload(await worker.fetch(request("/photos/01/comments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname: "", content: "匿名评论也可以正常发布。" }),
  }), env));
  assert.equal(result.status, 201);

  result = await payload(await worker.fetch(request("/photos/01/comments"), env));
  assert.equal(result.status, 200);
  assert.equal(result.body.comments[0].nickname, "匿名");
});

test("short bursts of likes and comments are merged into one digest email", async () => {
  const env = createEnvironment();
  env.COMMENT_AUTO_APPROVE = "true";
  env.RESEND_API_KEY = "re_test_key";
  env.EMAIL_NOTIFY_TO = "owner@example.com";
  env.EMAIL_NOTIFY_FROM = "HAKUNE ARCHIVE <notify@updates.hknterminal.top>";
  env.EMAIL_NOTIFY_TIME_ZONE = "Asia/Tokyo";
  env.EMAIL_NOTIFY_BATCH_WINDOW_SECONDS = "0";
  env.EMAIL_NOTIFY_BATCH_MAX_WAIT_SECONDS = "0";

  const emailRequests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    if (String(input) === "https://www.hknterminal.top/photo-thumbnails.json") {
      return Response.json({ "09": "/assets/media/image.0123456789abcdef0123.webp" });
    }
    if (String(input) === "https://api.resend.com/emails") {
      emailRequests.push({
        body: JSON.parse(init.body),
        headers: new Headers(init.headers),
      });
      return new Response(JSON.stringify({ id: `email-${emailRequests.length}` }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return originalFetch(input, init);
  };

  try {
    let result = await payload(await worker.fetch(request("/photos/09/like", { method: "POST" }), env));
    assert.equal(result.status, 200);
    assert.equal(result.body.likeCount, 1);

    result = await payload(await worker.fetch(request("/photos/09/like", { method: "POST" }), env));
    assert.equal(result.status, 200);
    assert.equal(result.body.likeCount, 1);

    result = await payload(await worker.fetch(new Request("https://api.hknterminal.top/photos/09/like", {
      method: "POST",
      headers: {
        Origin: "https://hknterminal.top",
        "X-Hakune-Visitor": "87654321-4321-4321-4321-210987654321",
      },
    }), env));
    assert.equal(result.status, 200);
    assert.equal(result.body.likeCount, 2);

    result = await payload(await worker.fetch(request("/photos/09/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: "访客", content: "邮件通知测试评论。" }),
    }), env));
    assert.equal(result.status, 201);

    assert.equal(emailRequests.length, 0);

    await worker.scheduled({ cron: "* * * * *" }, env, { waitUntil() {} });

    assert.equal(emailRequests.length, 1);
    assert.match(emailRequests[0].body.subject, /互动汇总/);
    assert.match(emailRequests[0].body.subject, /2 个点赞/);
    assert.match(emailRequests[0].body.subject, /1 条评论/);
    assert.match(emailRequests[0].body.text, /邮件通知测试评论/);
    assert.match(emailRequests[0].body.text, /新增 2 个/);
    assert.match(emailRequests[0].body.html, /评论内容/);
    assert.match(emailRequests[0].body.html, /邮件通知测试评论/);
    assert.match(emailRequests[0].body.html, /https:\/\/www\.hknterminal\.top\/assets\/media\/image\.0123456789abcdef0123\.webp/);
    assert.match(emailRequests[0].body.html, /alt="照片 09"/);
    assert.match(emailRequests[0].headers.get("Idempotency-Key"), /^hakune_digest_/);

    await worker.scheduled({ cron: "* * * * *" }, env, { waitUntil() {} });
    assert.equal(emailRequests.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("cancelled likes and deleted comments are removed from the pending email queue", async () => {
  const env = createEnvironment();
  env.RESEND_API_KEY = "re_test";
  env.EMAIL_NOTIFY_FROM = "Test <test@example.com>";
  env.EMAIL_NOTIFY_TO = "owner@example.com";
  env.COMMENT_AUTO_APPROVE = "true";

  await worker.fetch(request("/photos/09/like", { method: "POST" }), env);
  let queued = env.DB.database.prepare("SELECT COUNT(*) AS count FROM email_notification_events WHERE type = 'like'").get();
  assert.equal(queued.count, 1);
  await worker.fetch(request("/photos/09/like", { method: "DELETE" }), env);
  queued = env.DB.database.prepare("SELECT COUNT(*) AS count FROM email_notification_events WHERE type = 'like'").get();
  assert.equal(queued.count, 0);

  const created = await payload(await worker.fetch(request("/photos/09/comments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname: "访客", content: "稍后删除这条评论" }),
  }), env));
  queued = env.DB.database.prepare("SELECT COUNT(*) AS count FROM email_notification_events WHERE type = 'comment'").get();
  assert.equal(queued.count, 1);
  await worker.fetch(request(`/photos/09/comments/${created.body.id}`, { method: "DELETE" }), env);
  queued = env.DB.database.prepare("SELECT COUNT(*) AS count FROM email_notification_events WHERE type = 'comment'").get();
  assert.equal(queued.count, 0);
});
