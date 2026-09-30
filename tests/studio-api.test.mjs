import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { discardStudioUploads, loadStudioContent, saveStudioContent, uploadStudioPhoto } from "../src/studio/api.js";
import { cleanupUnreferencedStudioPhotos, discardUnreferencedStudioUploads } from "../scripts/studio-assets.mjs";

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
    await discardStudioUploads(["55", "56"]);

    assert.equal(calls[0].url, "/__studio/content");
    assert.equal(calls[0].init.method, "GET");
    assert.equal(calls[0].init.cache, "no-store");
    assert.equal(calls[1].init.method, "PUT");
    assert.deepEqual(JSON.parse(calls[1].init.body), { schemaVersion: 1 });
    assert.equal(calls[2].url, "/__studio/upload");
    assert.equal(calls[2].init.method, "POST");
    assert.equal(calls[2].init.headers["Content-Type"], "application/json");
    assert.equal(calls[3].url, "/__studio/uploads");
    assert.equal(calls[3].init.method, "DELETE");
    assert.deepEqual(JSON.parse(calls[3].init.body), { ids: ["55", "56"] });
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

test("discarding uploads removes only unsaved display and thumbnail files", async () => {
  const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), "hakune-studio-discard-"));
  const photoDirectory = path.join(temporaryRoot, "studio");
  const thumbnailDirectory = path.join(photoDirectory, "thumbs");
  await fs.mkdir(thumbnailDirectory, { recursive: true });

  try {
    await Promise.all([
      fs.writeFile(path.join(photoDirectory, "90.webp"), "saved-display"),
      fs.writeFile(path.join(thumbnailDirectory, "90.webp"), "saved-thumb"),
      fs.writeFile(path.join(photoDirectory, "91.webp"), "draft-display"),
      fs.writeFile(path.join(thumbnailDirectory, "91.webp"), "draft-thumb"),
    ]);

    const result = await discardUnreferencedStudioUploads(["90", "91"], {
      photos: [{ src: "/photos/studio/90.webp", thumbSrc: "/photos/studio/thumbs/90.webp" }],
    }, photoDirectory, thumbnailDirectory);

    assert.deepEqual(result, { removedIds: ["91"], protectedIds: ["90"] });
    await Promise.all([
      fs.access(path.join(photoDirectory, "90.webp")),
      fs.access(path.join(thumbnailDirectory, "90.webp")),
    ]);
    await assert.rejects(fs.access(path.join(photoDirectory, "91.webp")), { code: "ENOENT" });
    await assert.rejects(fs.access(path.join(thumbnailDirectory, "91.webp")), { code: "ENOENT" });
  } finally {
    await fs.rm(temporaryRoot, { recursive: true, force: true });
  }
});


test("saving content removes only unreferenced Studio WebP assets", async () => {
  const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), "hakune-studio-cleanup-"));
  const photoDirectory = path.join(temporaryRoot, "studio");
  const thumbnailDirectory = path.join(photoDirectory, "thumbs");
  await fs.mkdir(thumbnailDirectory, { recursive: true });

  try {
    await Promise.all([
      fs.writeFile(path.join(photoDirectory, "90.webp"), "saved-display"),
      fs.writeFile(path.join(thumbnailDirectory, "90.webp"), "saved-thumb"),
      fs.writeFile(path.join(photoDirectory, "91.webp"), "orphan-display"),
      fs.writeFile(path.join(thumbnailDirectory, "92.webp"), "orphan-thumb"),
      fs.writeFile(path.join(photoDirectory, "keep.txt"), "not-a-studio-webp"),
    ]);

    const result = await cleanupUnreferencedStudioPhotos({
      photos: [{ src: "/photos/studio/90.webp", thumbSrc: "/photos/studio/thumbs/90.webp" }],
    }, photoDirectory, thumbnailDirectory);

    assert.deepEqual(result, { displayFiles: ["91.webp"], thumbnailFiles: ["92.webp"] });
    await Promise.all([
      fs.access(path.join(photoDirectory, "90.webp")),
      fs.access(path.join(thumbnailDirectory, "90.webp")),
      fs.access(path.join(photoDirectory, "keep.txt")),
    ]);
    await assert.rejects(fs.access(path.join(photoDirectory, "91.webp")), { code: "ENOENT" });
    await assert.rejects(fs.access(path.join(thumbnailDirectory, "92.webp")), { code: "ENOENT" });
  } finally {
    await fs.rm(temporaryRoot, { recursive: true, force: true });
  }
});
