import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { buildMedia, copyPublicFiles, mediaSources } from "../scripts/public-assets.mjs";
import { allowPrefetch, musicCovers, photoProps } from "../src/public/modules/shared/utils/media.js";

test("Studio, remote and non-library sources stay untouched", () => {
  for (const src of ["blob:preview", "https://example.org/a.webp", "/photos/studio/../a.webp"]) {
    assert.deepEqual(photoProps(src), { src });
    assert.equal(mediaSources({ photos: [{ src }] }).size, 0);
  }
  assert.equal(allowPrefetch({ saveData: true }), false);
  assert.equal(allowPrefetch({ effectiveType: "3g" }), false);
  assert.equal(allowPrefetch({ effectiveType: "4g" }), true);
});

test("production images keep exact originals, use width descriptors and change URLs on replacement", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "hakune-media-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ["content", "public/photos/studio/thumbs", "public/audio"]) {
    await mkdir(path.join(root, dir), { recursive: true });
  }
  const src = "/photos/studio/01.webp?v=old";
  const thumbSrc = "/photos/studio/thumbs/01.webp";
  const coverSrc = "/audio/song-cover.jpg";
  const content = { photos: [{ id: "01", src, thumbSrc }], musicTracks: [{ coverSrc }] };
  await writeFile(path.join(root, "content/site.json"), JSON.stringify(content));
  const original = await sharp({ create: {
    width: 1800, height: 1200, channels: 3, noise: { type: "gaussian", mean: 128, sigma: 40 },
  } }).webp({ quality: 95 }).toBuffer();
  const file = path.join(root, "public/photos/studio/01.webp");
  await writeFile(file, original);
  await sharp(original).resize(300).webp().toFile(path.join(root, "public", thumbSrc));
  await sharp(original).resize(900).jpeg().toFile(path.join(root, "public", coverSrc));
  const assets = new Map();
  const build = () => buildMedia(root, path.join(root, "cache"), asset => assets.set("/" + asset.fileName, asset.source));
  const manifest = await build();
  const thumbs = JSON.parse(assets.get("/photo-thumbnails.json"));
  assert.equal(thumbs["01"], manifest[thumbSrc].full);
  assert.ok(assets.has(thumbs["01"]));
  const dist = path.join(root, "dist");
  await copyPublicFiles(path.join(root, "public"), dist);
  await access(path.join(dist, coverSrc));
  await access(file);
  for (const url of [src, thumbSrc]) {
    await assert.rejects(access(path.join(dist, url.split("?")[0])), { code: "ENOENT" });
  }
  const full = photoProps(src, { fullSize: true }, manifest);
  assert.deepEqual(assets.get(full.src), original);
  assert.equal(full.srcSet, undefined);
  const props = photoProps(src, { loading: "lazy" }, manifest);
  assert.match(props.sizes, /^auto, /);
  const candidates = props.srcSet.split(", ");
  assert.equal(candidates.length, 3);
  for (const candidate of candidates) {
    const [url, width] = candidate.split(" ");
    const meta = await sharp(assets.get(url)).metadata();
    assert.equal(width, meta.width + "w");
  }
  const { coverUrl, labelUrl } = musicCovers(coverSrc, manifest);
  assert.equal((await sharp(assets.get(coverUrl)).metadata()).width, 192);
  assert.equal((await sharp(assets.get(labelUrl)).metadata()).width, 640);
  assert.deepEqual(await build(), manifest);
  await sharp(original).flop().webp().toFile(file);
  assert.notEqual((await build())[src].full, full.src);
});
