import { promises as fs } from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { validateContentModel } from "./src/content-model.js";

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

function referencedStudioAssetIds(content) {
  const displayIds = new Set();
  const thumbnailIds = new Set();

  for (const photo of content?.photos || []) {
    const displayMatch = /^\/photos\/studio\/(\d{2,5})\.webp(?:[?#].*)?$/.exec(String(photo?.src || ""));
    const thumbnailMatch = /^\/photos\/studio\/thumbs\/(\d{2,5})\.webp(?:[?#].*)?$/.exec(String(photo?.thumbSrc || ""));
    if (displayMatch) displayIds.add(displayMatch[1]);
    if (thumbnailMatch) thumbnailIds.add(thumbnailMatch[1]);
  }

  return { displayIds, thumbnailIds };
}

async function removeUnreferencedStudioAssets(directory, referencedIds) {
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }

  const removed = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const match = /^(\d{2,5})\.webp$/.exec(entry.name);
    if (!match || referencedIds.has(match[1])) continue;
    await fs.unlink(path.join(directory, entry.name));
    removed.push(entry.name);
  }
  return removed;
}

async function cleanupUnreferencedStudioPhotos(content, photoDirectory, thumbnailDirectory) {
  const { displayIds, thumbnailIds } = referencedStudioAssetIds(content);
  const [displayFiles, thumbnailFiles] = await Promise.all([
    removeUnreferencedStudioAssets(photoDirectory, displayIds),
    removeUnreferencedStudioAssets(thumbnailDirectory, thumbnailIds),
  ]);
  return { displayFiles, thumbnailFiles };
}

export async function discardUnreferencedStudioUploads(ids, content, photoDirectory, thumbnailDirectory) {
  const { displayIds, thumbnailIds } = referencedStudioAssetIds(content);
  const referencedIds = new Set([...displayIds, ...thumbnailIds]);
  const removedIds = [];
  const protectedIds = [];

  for (const id of ids) {
    if (referencedIds.has(id)) {
      protectedIds.push(id);
      continue;
    }

    await Promise.all([
      path.join(photoDirectory, `${id}.webp`),
      path.join(thumbnailDirectory, `${id}.webp`),
    ].map(async (filePath) => {
      try {
        await fs.unlink(filePath);
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }));
    removedIds.push(id);
  }

  return { removedIds, protectedIds };
}

function studioApi() {
  return {
    name: "hakune-local-studio",
    configureServer(server) {
      const root = server.config.root || process.cwd();
      const contentPath = path.resolve(root, "content", "site.json");
      const photoDirectory = path.resolve(root, "public", "photos", "studio");
      const thumbnailDirectory = path.join(photoDirectory, "thumbs");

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
            const content = await readJsonBody(request);
            const errors = validateContentModel(content);
            if (errors.length) return jsonResponse(response, 400, { error: "内容校验失败", details: errors });

            await fs.mkdir(path.dirname(contentPath), { recursive: true });
            await writeFileAtomically(contentPath, `${JSON.stringify(content, null, 2)}\n`);

            let cleanup = { displayFiles: [], thumbnailFiles: [] };
            let cleanupWarning = "";
            try {
              cleanup = await cleanupUnreferencedStudioPhotos(content, photoDirectory, thumbnailDirectory);
            } catch (cleanupError) {
              cleanupWarning = cleanupError?.message || "未能清理未使用的 Studio 图片";
              server.config.logger.warn(`[studio] 图片清理失败：${cleanupWarning}`);
            }

            return jsonResponse(response, 200, {
              ok: true,
              savedAt: new Date().toISOString(),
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

export default defineConfig({
  build: {
    outDir: "dist/client",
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
  plugins: [react(), studioApi()],
});
