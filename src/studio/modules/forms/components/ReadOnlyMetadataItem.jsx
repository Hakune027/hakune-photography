import { useStudioLanguage } from "../../core/index.js";

export function ReadOnlyMetadataItem({ label, value, wide = false }) {
  const { ui } = useStudioLanguage();
  const isMissing = !String(value || "").trim();
  return (
    <div className={`asset-metadata-item${wide ? " is-wide" : ""}${isMissing ? " is-missing" : ""}`}>
      <span>{label}</span>
      <strong>{String(value || "").trim() || ui("未读取", "未取得")}</strong>
    </div>
  );
}
