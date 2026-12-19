import { createHash } from "node:crypto";
import { existsSync, promises as fs, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { publicMediaPlugin } from "./scripts/public-assets.mjs";
import { validateContentModel } from "./src/content-model.js";
import { cleanupRemovedStudioAudio, cleanupUnreferencedStudioPhotos, discardUnreferencedStudioUploads, saveStudioPhotoContent } from "./scripts/studio-assets.mjs";

const MAX_BODY_BYTES = 64 * 1024 * 1024;

function isLoopbackRequest(request) {
  const address = String(request.socket?.remoteAddress || "").toLowerCase();
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function jsonResponse(response, status, value) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(value));
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let settled = false;

    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    request.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        fail(new Error("上传内容超过 64 MB 限制"));
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (settled) return;
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        settled = true;
        resolve(parsed);
      } catch {
        fail(new Error("无法解析保存内容"));
      }
    });
    request.on("error", fail);
  });
}

async function writeFileAtomically(filePath, contents) {
  const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporaryPath, contents, "utf8");
  try {
    await fs.rename(temporaryPath, filePath);
  } finally {
    await fs.unlink(temporaryPath).catch(() => {});
  }
}

function decodeWebp(data) {
  const match = /^data:image\/webp;base64,([A-Za-z0-9+/=]+)$/.exec(data || "");
  if (!match) throw new Error("Studio 只接受处理后的 WebP 图片");
  return Buffer.from(match[1], "base64");
}

async function nextAvailablePhotoId(photoDirectory, thumbnailDirectory, requestedId) {
  let storedNumber = Number(requestedId);
  let storedId = requestedId;

  while (true) {
    const displayPath = path.join(photoDirectory, `${storedId}.webp`);
    const thumbnailPath = path.join(thumbnailDirectory, `${storedId}.webp`);
    const collision = await Promise.all(
      [displayPath, thumbnailPath].map((filePath) => fs.access(filePath).then(() => true).catch(() => false)),
    );
    if (!collision.some(Boolean)) return storedId;
    storedNumber += 1;
    storedId = String(storedNumber).padStart(Math.max(2, requestedId.length), "0");
  }
}

async function writePhotoPair(photoDirectory, thumbnailDirectory, storedId, display, thumbnail) {
  const displayPath = path.join(photoDirectory, `${storedId}.webp`);
  const thumbnailPath = path.join(thumbnailDirectory, `${storedId}.webp`);

  await fs.writeFile(displayPath, display, { flag: "wx" });
  try {
    await fs.writeFile(thumbnailPath, thumbnail, { flag: "wx" });
  } catch (error) {
    await fs.unlink(displayPath).catch(() => {});
    throw error;
  }
}

function studioApi() {
  return {
    name: "hakune-local-studio",
    configureServer(server) {
      const root = server.config.root || process.cwd();
      const contentPath = path.resolve(root, "content", "site.json");
      const photoDirectory = path.resolve(root, "public", "photos", "studio");
      const thumbnailDirectory = path.join(photoDirectory, "thumbs");
      const audioDirectory = path.resolve(root, "public", "audio");

      server.middlewares.use(async (request, response, next) => {
        const pathname = new URL(request.url || "/", "http://studio.local").pathname;
        if (!pathname.startsWith("/__studio/")) return next();
        if (!isLoopbackRequest(request)) return jsonResponse(response, 403, { error: "Studio 仅允许从本机访问" });

        try {
          if (pathname === "/__studio/content" && request.method === "GET") {
            const content = await fs.readFile(contentPath, "utf8");
            response.statusCode = 200;
            response.setHeader("Content-Type", "application/json; charset=utf-8");
            response.setHeader("Cache-Control", "no-store");
            response.end(content);
            return;
          }

          if (pathname === "/__studio/content" && request.method === "PUT") {
            let content = await readJsonBody(request);
            const errors = validateContentModel(content);
            if (errors.length) return jsonResponse(response, 400, { error: "内容校验失败", details: errors });

            const previousContent = JSON.parse(await fs.readFile(contentPath, "utf8"));
            await fs.mkdir(path.dirname(contentPath), { recursive: true });
            content.site.updatedAt = new Date().toISOString();
            content = await saveStudioPhotoContent(content, photoDirectory, thumbnailDirectory,
              (saved) => writeFileAtomically(contentPath, `${JSON.stringify(saved, null, 2)}\n`));

            let cleanup = { displayFiles: [], thumbnailFiles: [] };
            let cleanupWarning = "";
            try {
              cleanup = await cleanupUnreferencedStudioPhotos(content, photoDirectory, thumbnailDirectory);
            } catch (cleanupError) {
              cleanupWarning = cleanupError?.message || "未能清理未使用的 Studio 图片";
              server.config.logger.warn(`[studio] 图片清理失败：${cleanupWarning}`);
            }
            try {
              Object.assign(cleanup, await cleanupRemovedStudioAudio(previousContent, content, audioDirectory));
            } catch (cleanupError) {
              const warning = cleanupError?.message || "未能清理已删除曲目的音频文件";
              cleanupWarning = [cleanupWarning, warning].filter(Boolean).join("；");
              server.config.logger.warn(`[studio] 音频清理失败：${warning}`);
            }

            return jsonResponse(response, 200, {
              ok: true,
              content,
              savedAt: content.site.updatedAt,
              cleanup,
              cleanupWarning,
            });
          }

          if (pathname === "/__studio/upload" && request.method === "POST") {
            const body = await readJsonBody(request);
            if (!/^\d{2,5}$/.test(body.id || "")) return jsonResponse(response, 400, { error: "照片编号格式不正确" });

            const display = decodeWebp(body.display);
            const thumbnail = decodeWebp(body.thumbnail);
            await fs.mkdir(thumbnailDirectory, { recursive: true });

            const storedId = await nextAvailablePhotoId(photoDirectory, thumbnailDirectory, body.id);
            await writePhotoPair(photoDirectory, thumbnailDirectory, storedId, display, thumbnail);
            return jsonResponse(response, 201, {
              id: storedId,
              src: `/photos/studio/${storedId}.webp`,
              thumbSrc: `/photos/studio/thumbs/${storedId}.webp`,
            });
          }

          if (pathname === "/__studio/audio" && request.method === "POST") {
            const body = await readJsonBody(request);
            const extensions = { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/aac": "aac", "audio/flac": "flac", "audio/x-flac": "flac", "audio/opus": "opus", "audio/webm": "webm" };
            if (!/^[\w-]{8,80}$/.test(body.id || "") || !extensions[body.type]) return jsonResponse(response, 400, { error: "音频格式或编号不正确" });
            const data = Buffer.from(String(body.data || ""), "base64");
            if (!data.length || data.length > 25 * 1024 * 1024) return jsonResponse(response, 400, { error: "音频文件为空或超过 25 MB" });
            let cover = null;
            if (body.cover?.data && ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(body.cover.type)) {
              cover = Buffer.from(String(body.cover.data), "base64");
              if (cover.length > 8 * 1024 * 1024) return jsonResponse(response, 400, { error: "内嵌封面超过 8 MB" });
            }
            await fs.mkdir(audioDirectory, { recursive: true });
            const filename = `${body.id}.${extensions[body.type]}`;
            await fs.writeFile(path.join(audioDirectory, filename), data, { flag: "wx" });
            let coverSrc = "";
            if (cover) {
              const imageExtension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" })[body.cover.type];
              const coverName = `${body.id}-cover.${imageExtension}`;
              await fs.writeFile(path.join(audioDirectory, coverName), cover, { flag: "wx" });
              coverSrc = `/audio/${coverName}`;
            }
            return jsonResponse(response, 201, { src: `/audio/${filename}`, coverSrc });
          }

          if (pathname === "/__studio/uploads" && request.method === "DELETE") {
            const body = await readJsonBody(request);
            if (!Array.isArray(body.ids) || body.ids.length > 1000) {
              return jsonResponse(response, 400, { error: "待取消的照片编号格式不正确" });
            }

            const ids = [...new Set(body.ids)];
            if (!ids.every((id) => typeof id === "string" && /^\d{2,5}$/.test(id))) {
              return jsonResponse(response, 400, { error: "待取消的照片编号格式不正确" });
            }

            const savedContent = JSON.parse(await fs.readFile(contentPath, "utf8"));
            const cleanup = await discardUnreferencedStudioUploads(ids, savedContent, photoDirectory, thumbnailDirectory);
            return jsonResponse(response, 200, { ok: true, ...cleanup });
          }

          return jsonResponse(response, 404, { error: "未知的 Studio 操作" });
        } catch (error) {
          return jsonResponse(response, 500, { error: error.message || "Studio 操作失败" });
        }
      });
    },
  };
}

function optimizeFontsourceCss() {
  return {
    name: "hakune-optimize-fontsource-css",
    enforce: "pre",
    transform(code, id) {
      const cleanId = id.split("?")[0];
      if (!cleanId.endsWith(".css") || !cleanId.includes("@fontsource")) return null;
      const cssDir = path.dirname(cleanId);
      let changed = false;

      const transformed = code.replace(/@font-face\s*\{[^}]*\}/g, (block) => {
        const srcMatch = /src:\s*([^;]+);/.exec(block);
        if (!srcMatch) return block;

        const entries = srcMatch[1].split(",").map((part) => part.trim()).filter(Boolean);
        const existing = entries.filter((entry) => {
          const urlMatch = /url\(\s*['"]?(\.\/[^'")\s]+)['"]?\s*\)/.exec(entry);
          if (!urlMatch) return true;
          return existsSync(path.resolve(cssDir, urlMatch[1]));
        });

        if (!existing.length) {
          changed = true;
          return "";
        }

        const hasWoff2 = existing.some((entry) => /format\(['"]?woff2['"]?\)/i.test(entry) || /\.woff2\b/i.test(entry));
        const filtered = hasWoff2
          ? existing.filter((entry) => !(/format\(['"]?woff['"]?\)/i.test(entry) && !/format\(['"]?woff2['"]?\)/i.test(entry)))
          : existing;
        const nextSrc = `src: ${(filtered.length ? filtered : existing).join(", ")};`;
        if (nextSrc !== srcMatch[0]) {
          changed = true;
          return block.replace(srcMatch[0], nextSrc);
        }
        return block;
      });

      return changed ? { code: transformed, map: null } : null;
    },
  };
}

export default defineConfig(({ command }) => ({
  define: {
    "import.meta.env.SITE_BUILT_AT": JSON.stringify(command === "build"
      ? Date.now()
      : statSync(new URL("./content/site.json", import.meta.url)).mtimeMs),
    "import.meta.env.MUSIC_BOX_TEMPLATE_HASH": JSON.stringify(
      createHash("sha256")
        .update(readFileSync(new URL("./public/music-box.html", import.meta.url)))
        .digest("hex")
        .slice(0, 10),
    ),
  },
  build: {
    outDir: "dist/client",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith("/modules/shared/utils/media.js")) return "media";
          if (id.includes("node_modules/react/") || id.includes("node_modules/react-dom/") || id.includes("node_modules/scheduler/")) {
            return "react-vendor";
          }
          return undefined;
        },
      },
    },
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [publicMediaPlugin(), optimizeFontsourceCss(), react(), studioApi()],
}));
