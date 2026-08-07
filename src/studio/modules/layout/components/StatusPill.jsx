import { useStudioLanguage } from "../../core/index.js";

export function StatusPill({ status }) {
  const { ui } = useStudioLanguage();
  return <span className={`studio-status-pill is-${status}`}>{status === "published" ? ui("公开", "公開") : ui("草稿", "下書き")}</span>;
}
