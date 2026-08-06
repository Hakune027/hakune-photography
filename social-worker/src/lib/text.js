

export function cleanText(value) {
  return String(value || "").replace(/\r\n?/g, "\n").trim();
}



export function flagEnabled(value, fallback = true) {
  const normalized = cleanText(value).toLowerCase();
  if (!normalized) return fallback;
  return !["0", "false", "off", "no"].includes(normalized);
}
