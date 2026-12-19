// The build plugin supplies the manifest. Studio and local drafts use source URLs.
const media = import.meta.hakuneMedia ?? {};

export function fullImage(src) {
  return media[src]?.full || src;
}

export function musicCovers(src, manifest = media) {
  const entry = manifest[src];
  return { coverUrl: entry?.small || src || null, labelUrl: entry?.full || src || null };
}

export function photoProps(src, { fullSize, loading, sizes } = {}, manifest = media) {
  const entry = manifest[src];
  if (!entry) return { src };
  if (fullSize || !entry.srcSet) return { src: entry.full };
  const layout = sizes || "(max-width: 760px) 100vw, 72vw";
  return { sizes: loading === "lazy" ? "auto, " + layout : layout, srcSet: entry.srcSet, src: entry.full };
}

export function allowPrefetch(connection = globalThis.navigator?.connection) {
  return !connection?.saveData && !["slow-2g", "2g", "3g"].includes(connection?.effectiveType);
}

export function warmPhoto(src, priority = "low") {
  if (!src || (priority === "low" && !allowPrefetch())) return;
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = priority;
  image.src = fullImage(src);
  return image;
}
