import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, DotsSixVertical, MusicNotes, Trash, UploadSimple } from "@phosphor-icons/react";
import { uploadStudioAudio } from "../../api.js";
import { useStudioLanguage } from "../core/index.js";
import { Field } from "../forms/index.js";
import { PanelHeading, StudioCard } from "../layout/index.js";
import { extractAudioMetadata } from "./audio-metadata.js";

const audioTypes = { mp3: "audio/mpeg", flac: "audio/flac", wav: "audio/wav", m4a: "audio/mp4", mp4: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/opus", webm: "audio/webm" };

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function readDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let finished = false;
    const finish = (duration) => { if (finished) return; finished = true; window.clearTimeout(timer); URL.revokeObjectURL(url); audio.src = ""; resolve(Number.isFinite(duration) && duration > 0 ? duration : 0); };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    audio.src = url;
    const timer = window.setTimeout(() => finish(0), 3500);
  });
}

export function MusicPanel({ draft, mutate }) {
  const { ui } = useStudioLanguage();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dropTrackId, setDropTrackId] = useState(null);
  const [error, setError] = useState("");
  const input = useRef(null);
  const dragTrackId = useRef(null);
  const tracks = draft.musicTracks || [];

  const update = (id, key, value) => mutate((next) => {
    next.musicTracks ||= [];
    const item = next.musicTracks.find((track) => track.id === id);
    if (item) item[key] = value;
  });

  const remove = (id) => mutate((next) => {
    next.musicTracks = (next.musicTracks || []).filter((track) => track.id !== id);
  });

  const moveTrack = (sourceId, targetId) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const from = tracks.findIndex((track) => track.id === sourceId);
    const to = tracks.findIndex((track) => track.id === targetId);
    if (from < 0 || to < 0) return;
    mutate((next) => {
      const sourceIndex = (next.musicTracks || []).findIndex((track) => track.id === sourceId);
      const targetIndex = (next.musicTracks || []).findIndex((track) => track.id === targetId);
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;
      const [track] = next.musicTracks.splice(sourceIndex, 1);
      next.musicTracks.splice(targetIndex, 0, track);
    });
  };

  const endTrackDrag = () => { dragTrackId.current = null; setDropTrackId(null); };

  const addFiles = async (files) => {
    const accepted = [...files].filter((file) => audioTypes[file.name.split(".").pop()?.toLowerCase()] && file.size <= 25 * 1024 * 1024);
    if (!accepted.length) { setError(ui("请选择支持的音频文件（每首不超过 25 MB）。", "対応する音声ファイルを選択してください（1曲25 MB以下）。")); return; }
    setBusy(true); setError("");
    try {
      for (const file of accepted) {
        const metadata = await extractAudioMetadata(file);
        const cover = metadata.cover ? { type: metadata.cover.type || "image/jpeg", data: await dataUrl(metadata.cover) } : null;
        const data = await dataUrl(file);
        const id = crypto.randomUUID();
        const type = audioTypes[file.name.split(".").pop()?.toLowerCase()];
        const stored = await uploadStudioAudio({ id, type, data, cover });
        const duration = await readDuration(file);
        const track = { id, src: stored.src, coverSrc: stored.coverSrc || "", title: metadata.title || file.name.replace(/\.[^.]+$/, ""), artist: metadata.artist || "HAKUNE ARCHIVE", duration };
        mutate((next) => { next.musicTracks = [...(next.musicTracks || []), track]; });
      }
    } catch (uploadError) { setError(uploadError.message || ui("上传失败", "アップロードに失敗しました")); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };

  return (
    <div className="studio-panel-content">
      <PanelHeading
        title={ui("音乐盒", "音楽箱")}
        meta={`${tracks.length} ${ui("首", "曲")}`}
        action={
          <label className="studio-button studio-button--secondary">
            <UploadSimple size={15} />{busy ? ui("上传中…", "アップロード中…") : ui("上传音频", "音声をアップロード")}
            <input ref={input} type="file" accept="audio/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.opus,.webm" multiple hidden disabled={busy} onChange={(e) => void addFiles(e.target.files || [])} />
          </label>
        }
      />
      <StudioCard title={ui("曲目列表", "曲目一覧")}>
        {error && <p className="studio-inline-error" role="alert">{error}</p>}
        <div
          className={`studio-music-drop${dragging ? " is-dragging" : ""}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
          onDrop={(event) => { event.preventDefault(); setDragging(false); void addFiles(event.dataTransfer.files || []); }}
        >
          <UploadSimple size={16} />
          <span>{ui("拖入音频文件（单首 ≤ 25 MB），自动读取曲名与封面", "音声ファイルをドロップ（25 MB以下）")}</span>
        </div>
        {!tracks.length && (
          <div className="studio-empty-inline">
            <MusicNotes size={20} weight="light" />
            <span>{ui("还没有曲目", "曲目がありません")}</span>
          </div>
        )}
        <div className="studio-music-tracks" aria-label={ui("曲目排序", "曲目の並び順")}>
          {tracks.map((track, index) => (
            <div
              className={`studio-music-track${dropTrackId === track.id ? " is-drop-target" : ""}`}
              key={track.id}
              onDragOver={(event) => {
                if (!dragTrackId.current) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDropTrackId(dragTrackId.current === track.id ? null : track.id);
              }}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDropTrackId(null); }}
              onDrop={(event) => {
                if (!dragTrackId.current) return;
                event.preventDefault();
                moveTrack(dragTrackId.current, track.id);
                endTrackDrag();
              }}
            >
              <div className="studio-music-track-order">
                <span>{String(index + 1).padStart(2, "0")}</span>
                <button
                  type="button"
                  className="studio-music-drag-handle"
                  draggable={tracks.length > 1}
                  aria-label={`${ui("拖动排序", "ドラッグして並べ替え")}：${track.title || track.artist || index + 1}`}
                  title={ui("拖动排序", "ドラッグして並べ替え")}
                  onDragStart={(event) => {
                    dragTrackId.current = track.id;
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", track.id);
                  }}
                  onDragEnd={endTrackDrag}
                ><DotsSixVertical size={15} /></button>
              </div>
              {track.coverSrc ? <img className="studio-music-cover" src={track.coverSrc} alt="" draggable="false" /> : <div className="studio-music-cover-placeholder" aria-hidden="true" />}
              <div className="studio-music-track-fields">
                <div className="studio-form-grid">
                  <Field label={ui("曲目名称", "曲目名")} value={track.title || ""} onChange={(value) => update(track.id, "title", value)} />
                  <Field label={ui("演奏者 / 来源", "演奏者 / 出典")} value={track.artist || ""} onChange={(value) => update(track.id, "artist", value)} />
                </div>
                <audio controls preload="none" src={track.src} />
              </div>
              <div className="studio-music-track-actions">
                <button type="button" onClick={() => moveTrack(track.id, tracks[index - 1]?.id)} disabled={index === 0} aria-label={`${ui("上移曲目", "曲目を上へ移動")}：${track.title || track.artist || index + 1}`} title={ui("上移", "上へ移動")}><ArrowUp size={14} /></button>
                <button type="button" onClick={() => moveTrack(track.id, tracks[index + 1]?.id)} disabled={index === tracks.length - 1} aria-label={`${ui("下移曲目", "曲目を下へ移動")}：${track.title || track.artist || index + 1}`} title={ui("下移", "下へ移動")}><ArrowDown size={14} /></button>
                <button type="button" className="studio-music-remove" onClick={() => remove(track.id)} aria-label={ui("移除曲目", "曲目を削除")} title={ui("删除曲目", "曲目を削除")}><Trash size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      </StudioCard>
    </div>
  );
}
