

export function normalizeThemeMode(value, fallback = "light") {
  return value === "dark" || value === "light" ? value : fallback;
}



export function siteShareDescription(site = {}) {
  const customDescription = String(site.shareDescription || "").trim();
  if (customDescription) return customDescription;
  const archiveName = String(site.archiveName || "HAKUNE ARCHIVE").trim();
  return `${archiveName}：记录光、城市与日常之间的摄影作品集。`;
}



export function setDocumentMeta(selector, attributes, content) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement("meta");
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}



export function resolveThemeTokens(theme = {}, mode = "light") {
  const light = {
    paper: theme.paper || "#f7f5f0",
    ink: theme.ink || "#252421",
    muted: theme.muted || "#77736d",
    accent: theme.accent || "#bb2d24",
    ambientOpacity: typeof theme.ambientOpacity === "number" ? theme.ambientOpacity : 0.5,
    motionSeconds: theme.motionSeconds || 60,
  };

  if (mode !== "dark") return light;

  return {
    paper: theme.darkPaper || "#121416",
    ink: theme.darkInk || "#ede7dd",
    muted: theme.darkMuted || "#a7a095",
    accent: theme.darkAccent || light.accent,
    ambientOpacity: typeof theme.darkAmbientOpacity === "number" ? theme.darkAmbientOpacity : Math.min(0.88, light.ambientOpacity + 0.08),
    motionSeconds: light.motionSeconds,
  };
}
