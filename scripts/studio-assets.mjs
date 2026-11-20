import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

// Keep uploaded versions separate until save, then publish under the record ID.
// Read every source before writing so shared assets and swaps remain safe.
export async function saveStudioPhotoContent(content, photoDirectory, thumbnailDirectory, writeContent) {
  const saved = structuredClone(content);
  const operations = [];
  for (const photo of saved.photos || []) {
    if (!/^\d{2,5}$/.test(photo.id || "")) continue;
    for (const [key, directory, prefix] of [
      ["src", photoDirectory, "/photos/studio/"],
      ["thumbSrc", thumbnailDirectory, "/photos/studio/thumbs/"],
    ]) {
      const match = /^([\d]{2,5})\.webp(?:[?#].*)?$/.exec(String(photo[key] || "").slice(prefix.length));
      if (!String(photo[key] || "").startsWith(prefix) || !match || match[1] === photo.id) continue;
      const data = await fs.readFile(path.join(directory, `${match[1]}.webp`));
      const target = path.join(directory, `${photo.id}.webp`);
      let previous;
      try { previous = await fs.readFile(target); }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      operations.push({ target, data, previous });
      // A stable filename needs a content version to bypass cached images.
      photo[key] = `${prefix}${photo.id}.webp?v=${createHash("sha256").update(data).digest("hex").slice(0, 16)}`;
    }
  }

  const written = [];
  try {
    for (const operation of operations) {
      written.push(operation);
      await fs.writeFile(operation.target, operation.data);
    }
    await writeContent(saved);
    return saved;
  } catch (error) {
    for (const { target, previous } of written.reverse()) {
      if (previous === undefined) await fs.unlink(target);
      else await fs.writeFile(target, previous);
    }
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

export async function cleanupUnreferencedStudioPhotos(content, photoDirectory, thumbnailDirectory) {
  const { displayIds, thumbnailIds } = referencedStudioAssetIds(content);
  const [displayFiles, thumbnailFiles] = await Promise.all([
    removeUnreferencedStudioAssets(photoDirectory, displayIds),
    removeUnreferencedStudioAssets(thumbnailDirectory, thumbnailIds),
  ]);
  return { displayFiles, thumbnailFiles };
}

function referencedAudioFiles(content) {
  const files = new Set();
  for (const track of content?.musicTracks || []) {
    for (const value of [track?.src, track?.coverSrc]) {
      const pathname = String(value || "").split(/[?#]/, 1)[0];
      const match = /^\/audio\/([^/\\]+)$/.exec(pathname);
      if (match && match[1] !== "." && match[1] !== "..") files.add(match[1]);
    }
  }
  return files;
}

// Only remove audio assets that were referenced by the previous saved content.
// This keeps unrelated files in public/audio and any original input files safe.
export async function cleanupRemovedStudioAudio(previousContent, content, audioDirectory) {
  const previousFiles = referencedAudioFiles(previousContent);
  const currentFiles = referencedAudioFiles(content);
  const removedFiles = [];

  for (const filename of previousFiles) {
    if (currentFiles.has(filename)) continue;
    try {
      await fs.unlink(path.join(audioDirectory, filename));
      removedFiles.push(filename);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }

  return { audioFiles: removedFiles };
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
