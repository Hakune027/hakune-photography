import { ArrowClockwise } from "@phosphor-icons/react";

export function LoadingScreen({ error, onRetry, ui }) {
  return (
    <main className="studio-loading">
      <span>HAKUNE STUDIO</span>
      {error
        ? <><h1>{ui("无法读取内容", "コンテンツを読み込めません")}</h1><p>{error}</p><button type="button" onClick={onRetry}><ArrowClockwise size={17} /> {ui("重试", "再試行")}</button></>
        : <><div className="studio-loading__line" /><p>{ui("正在整理摄影档案…", "写真アーカイブを準備しています…")}</p></>}
    </main>
  );
}
