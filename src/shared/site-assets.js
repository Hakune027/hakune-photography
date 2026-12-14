import defaultSiteIcon from "../assets/hakune-site-icon.png";

function iconMimeType(source) {
  const value = String(source || "").toLowerCase();
  if (value.startsWith("data:image/svg+xml") || value.endsWith(".svg")) return "image/svg+xml";
  if (value.startsWith("data:image/webp") || value.endsWith(".webp")) return "image/webp";
  if (value.startsWith("data:image/jpeg") || value.endsWith(".jpg") || value.endsWith(".jpeg")) return "image/jpeg";
  return "image/png";
}

export function resolveSiteIcon(source) {
  return String(source || "").trim() || defaultSiteIcon;
}

export function setDocumentFavicon(source) {
  if (typeof document === "undefined") return;
  const href = resolveSiteIcon(source);
  let icon = document.head.querySelector('link[data-hakune-site-icon="true"]');
  if (!icon) {
    icon = document.createElement("link");
    icon.rel = "icon";
    icon.dataset.hakuneSiteIcon = "true";
    document.head.appendChild(icon);
  }
  icon.type = iconMimeType(href);
  icon.href = href;

  let touchIcon = document.head.querySelector('link[data-hakune-touch-icon="true"]');
  if (!touchIcon) {
    touchIcon = document.createElement("link");
    touchIcon.rel = "apple-touch-icon";
    touchIcon.dataset.hakuneTouchIcon = "true";
    document.head.appendChild(touchIcon);
  }
  touchIcon.href = href;
}

export { defaultSiteIcon };
