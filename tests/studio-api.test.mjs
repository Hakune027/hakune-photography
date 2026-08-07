import assert from "node:assert/strict";
import test from "node:test";
import { loadStudioContent, saveStudioContent, uploadStudioPhoto } from "../src/studio/api.js";

function jsonResponse(payload, status = 200, statusText = "") {
  return new Response(JSON.stringify(payload), {
    status,
    statusText,
    headers: { "Content-Type": "application/json" },
  });
}

test("Studio API centralizes content load, save, and photo upload requests", async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (url === "/__studio/upload") return jsonResponse({ id: "55", src: "/55.webp", thumbSrc: "/thumbs/55.webp" });
    return jsonResponse({ schemaVersion: 1 });
  };

  try {
    await loadStudioContent({ cache: "no-store" });
    await saveStudioContent({ schemaVersion: 1 });
    await uploadStudioPhoto({ id: "55", display: "data:image/webp;base64,a", thumbnail: "data:image/webp;base64,b" });

    assert.equal(calls[0].url, "/__studio/content");
    assert.equal(calls[0].init.method, "GET");
    assert.equal(calls[0].init.cache, "no-store");
    assert.equal(calls[1].init.method, "PUT");
    assert.deepEqual(JSON.parse(calls[1].init.body), { schemaVersion: 1 });
    assert.equal(calls[2].url, "/__studio/upload");
    assert.equal(calls[2].init.method, "POST");
    assert.equal(calls[2].init.headers["Content-Type"], "application/json");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Studio API keeps server error text for existing UI messages", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("保存数据格式错误", { status: 400 });

  try {
    await assert.rejects(saveStudioContent({}), (error) => error.message === "保存数据格式错误" && error.status === 400);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
