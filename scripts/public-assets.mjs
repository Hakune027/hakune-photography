import { createHash, randomUUID } from "node:crypto";
import { cp, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const digest = bytes => createHash("sha256").update(bytes).digest("hex").slice(0, 20);
const studioImage = /^\/photos\/studio\/(thumbs\/)?[\w-]+\.webp$/;

// Keep Studio's development files intact. Production emits these via publish().
export async function copyPublicFiles(publicDir, outDir) {
  await cp(publicDir, outDir, {
    recursive: true,
    filter: file => !studioImage.test("/" + path.relative(publicDir, file).split(path.sep).join("/")),
  });
}

// Never resolve arbitrary URLs from a Studio draft as filesystem paths.
export function mediaSources(content) {
  const sources = new Map();
  for (const photo of content.photos) {
    for (const src of [photo.src, photo.thumbSrc]) {
      const file = src?.split(/[?#]/)[0];
      if (studioImage.test(file)) {
        sources.set(src, file.includes("/thumbs/") ? "thumb" : "photo");
      }
    }
  }
  for (const { coverSrc } of content.musicTracks || []) {
    if (/^\/audio\/[\w-]+\.(jpe?g|png|gif|webp)$/i.test(coverSrc?.split(/[?#]/)[0])) {
      sources.set(coverSrc, "cover");
    }
  }
  return sources;
}

export async function buildMedia(root, cache, emit) {
  const { default: sharp } = await import("sharp");
  const content = JSON.parse(await readFile(path.join(root, "content/site.json"), "utf8"));
  const sources = mediaSources(content);
  const entries = [...sources];
  const emitted = new Set();
  await mkdir(cache, { recursive: true });

  function publish(bytes) {
    const fileName = "assets/media/image." + digest(bytes) + ".webp";
    if (!emitted.has(fileName)) {
      emit({ type: "asset", fileName, source: bytes });
      emitted.add(fileName);
    }
    return "/" + fileName;
  }

  async function processImage([src, kind]) {
    const original = await readFile(path.join(root, "public", src.split(/[?#]/)[0]));
    if (kind === "thumb") return [src, { full: publish(original) }];
    const image = sharp(original);
    const { width, height, pages, orientation } = await image.metadata();
    if (pages > 1 || orientation > 1) return [src, { full: kind === "photo" ? publish(original) : src }];
    const hash = digest(original);
    async function resize(edge, quality) {
      const file = path.join(cache, [hash, edge, quality, sharp.versions.sharp, "webp"].join("."));
      try {
        return await readFile(file);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      const bytes = await image.clone().resize(edge, edge, { fit: "inside", withoutEnlargement: true })
        .webp({ quality, effort: 3 }).toBuffer();
      // An interrupted build must never leave a partial WebP in the shared cache.
      const temporary = file + "." + randomUUID() + ".tmp";
      try {
        await writeFile(temporary, bytes);
        await rename(temporary, file);
      } finally {
        await unlink(temporary).catch(() => {});
      }
      return bytes;
    }
    if (kind === "cover") {
      const small = await resize(192, 84);
      const large = await resize(640, 88);
      return [src, {
        full: large.length < original.length ? publish(large) : src,
        small: small.length < original.length ? publish(small) : src,
      }];
    }
    const full = publish(original);
    const candidates = [];
    let limit = original.length;
    for (const edge of [1600, 960]) {
      if (edge >= Math.max(width, height)) continue;
      const bytes = await resize(edge, 88);
      if (bytes.length >= limit) continue;
      const info = await sharp(bytes).metadata();
      candidates.unshift(publish(bytes) + " " + info.width + "w");
      limit = bytes.length;
    }
    candidates.push(full + " " + width + "w");
    return [src, { full, srcSet: candidates.join(", ") }];
  }

  // Bound native memory use on small CI builders. Preserve deterministic entry order.
  const output = [];
  for (let i = 0; i < entries.length; i += 4) {
    output.push(...await Promise.all(entries.slice(i, i + 4).map(processImage)));
  }
  const manifest = Object.fromEntries(output);
  const thumbnails = content.photos
    .filter(photo => sources.get(photo.thumbSrc) === "thumb")
    .map(photo => [photo.id, manifest[photo.thumbSrc].full]);
  emit({ type: "asset", fileName: "photo-thumbnails.json", source: JSON.stringify(Object.fromEntries(thumbnails)) });
  return manifest;
}

export function publicMediaPlugin() {
  let config;
  let manifest;
  return {
    name: "hakune-public-media",
    apply: "build",
    config() { return { build: { copyPublicDir: false } }; },
    configResolved(value) { config = value; },
    async buildStart() {
      const cache = path.join(config.cacheDir, "media");
      manifest = await buildMedia(config.root, cache, asset => this.emitFile(asset));
    },
    resolveImportMeta(property) {
      if (property === "hakuneMedia") return JSON.stringify(manifest);
    },
    async writeBundle({ dir }) {
      if (dir && config.publicDir) await copyPublicFiles(config.publicDir, dir);
    },
  };
}
