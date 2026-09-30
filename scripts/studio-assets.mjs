import { promises as fs } from "node:fs";
import path from "node:path";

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

export async function cleanupUnreferencedStudioPhotos(content, photoDirectory, thumbnailDirectory) {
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
