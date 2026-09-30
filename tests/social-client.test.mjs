import assert from "node:assert/strict";
import test from "node:test";
import { createSocialClient, getSocialVisitorId, normalizeSocialApiBase, socialRequest } from "../src/shared/services/social-client.js";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("social client binds API and authorization options once", async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse({ comments: [], counts: {} });
  };

  try {
    const client = createSocialClient({
      apiBase: "https://api.example.test/",
      adminToken: "admin-token",
      visitorId: "visitor-id-123456",
    });
    await client.getAdminComments({ status: "approved", query: "夜景", photoId: "01", limit: 20 });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.example.test/admin/comments?status=approved&limit=20&query=%E5%A4%9C%E6%99%AF&photoId=01");
    assert.equal(calls[0].init.method, "GET");
    assert.equal(calls[0].init.headers.Authorization, "Bearer admin-token");
    assert.equal(calls[0].init.headers["X-Hakune-Visitor"], "visitor-id-123456");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("social client preserves HTTP method, JSON body, and encoded identifiers", async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse({ ok: true });
  };

  try {
    const client = createSocialClient({ apiBase: "https://api.example.test", visitorId: "visitor-id-123456" });
    await client.submitPhotoComment("photo/01", { nickname: "访客", content: "很喜欢" });
    await client.setPhotoLiked("photo/01", false);

    assert.equal(calls[0].url, "https://api.example.test/photos/photo%2F01/comments");
    assert.equal(calls[0].init.method, "POST");
    assert.deepEqual(JSON.parse(calls[0].init.body), { nickname: "访客", content: "很喜欢" });
    assert.equal(calls[1].url, "https://api.example.test/photos/photo%2F01/like");
    assert.equal(calls[1].init.method, "DELETE");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("social request exposes API error status and details", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => jsonResponse({ error: "请求被拒绝", details: { field: "content" } }, 422);

  try {
    await assert.rejects(
      socialRequest("/test", { apiBase: "https://api.example.test", visitorId: "visitor-id-123456" }),
      (error) => error.message === "请求被拒绝" && error.status === 422 && error.details.field === "content",
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("social API base normalization removes trailing slashes", () => {
  assert.equal(normalizeSocialApiBase(" https://api.example.test/// "), "https://api.example.test");
});


test("visitor id fallback stays non-empty when Web Crypto is unavailable", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  try {
    const visitorId = getSocialVisitorId();
    assert.ok(visitorId.length >= 16);
    assert.notEqual(visitorId, "0".repeat(36));
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
    else delete globalThis.crypto;
  }
});
