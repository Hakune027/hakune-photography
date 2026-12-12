import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, CaretDown, CaretRight, DotsSixVertical, MusicNotes, Plus, Trash, UploadSimple } from "@phosphor-icons/react";
import { uploadStudioAudio } from "../../api.js";
import { reorderById } from "../../utils";
import { useStudioLanguage } from "../core/index.js";
import { Field, SelectField } from "../forms/index.js";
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

function syncCollectionsOrder(next) {
  const collections = next.musicCollections || [];
  const tracks = next.musicTracks || [];
  if (!collections.length) return;
  const colMap = new Map(collections.map((col) => [col.id, col]));
  const activeCols = [];
  const seen = new Set();
  for (const track of tracks) {
    if (track.collectionId && colMap.has(track.collectionId) && !seen.has(track.collectionId)) {
      seen.add(track.collectionId);
      activeCols.push(colMap.get(track.collectionId));
    }
  }
  const emptyCols = collections.filter((col) => !seen.has(col.id));
  next.musicCollections = [...emptyCols, ...activeCols];
}

export function MusicPanel({ draft, mutate }) {
  const { ui } = useStudioLanguage();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dropTopKey, setDropTopKey] = useState(null);
  const [dropChildTrackId, setDropChildTrackId] = useState(null);
  const [collapsedIds, setCollapsedIds] = useState(() => new Set());
  const [error, setError] = useState("");
  const input = useRef(null);
  const dragTopKey = useRef(null);
  const dragChildRef = useRef(null);

  const tracks = draft.musicTracks || [];
  const collections = draft.musicCollections || [];
  const collectionMap = new Map(collections.map((col) => [col.id, col]));
  const tracksByCollection = new Map();
  for (const track of tracks) {
    if (track.collectionId && collectionMap.has(track.collectionId)) {
      if (!tracksByCollection.has(track.collectionId)) tracksByCollection.set(track.collectionId, []);
      tracksByCollection.get(track.collectionId).push(track);
    }
  }

  const emptyCollections = collections
    .filter((col) => !(tracksByCollection.get(col.id)?.length > 0))
    .map((col) => ({ key: `col:${col.id}`, kind: "collection", collection: col, tracks: [], isEmpty: true }));
  const emptyKeySet = new Set(emptyCollections.map((item) => item.key));

  const seenCollections = new Set();
  const activeTopItems = [];
  for (const track of tracks) {
    if (track.collectionId && collectionMap.has(track.collectionId)) {
      if (seenCollections.has(track.collectionId)) continue;
      seenCollections.add(track.collectionId);
      activeTopItems.push({
        key: `col:${track.collectionId}`,
        kind: "collection",
        collection: collectionMap.get(track.collectionId),
        tracks: tracksByCollection.get(track.collectionId) || [],
        isEmpty: false,
      });
    } else {
      activeTopItems.push({
        key: `track:${track.id}`,
        kind: "track",
        track,
        isEmpty: false,
      });
    }
  }

  const topItems = [...emptyCollections, ...activeTopItems];

  const update = (id, key, value) => mutate((next) => {
    next.musicTracks ||= [];
    const currentIdx = next.musicTracks.findIndex((track) => track.id === id);
    if (currentIdx < 0) return;
    const item = next.musicTracks[currentIdx];

    if (key === "collectionId") {
      const prevColId = item.collectionId || "";
      if (prevColId === (value || "")) return;
      const [moved] = next.musicTracks.splice(currentIdx, 1);
      if (value) {
        moved.collectionId = value;
        let lastTargetIdx = -1;
        for (let i = 0; i < next.musicTracks.length; i++) {
          if (next.musicTracks[i].collectionId === value) lastTargetIdx = i;
        }
        if (lastTargetIdx >= 0) next.musicTracks.splice(lastTargetIdx + 1, 0, moved);
        else next.musicTracks.splice(Math.min(currentIdx, next.musicTracks.length), 0, moved);
      } else {
        delete moved.collectionId;
        for (const col of next.musicCollections || []) {
          if (col.coverTrackId === id) delete col.coverTrackId;
        }
        let lastPrevColIdx = -1;
        if (prevColId) {
          for (let i = 0; i < next.musicTracks.length; i++) {
            if (next.musicTracks[i].collectionId === prevColId) lastPrevColIdx = i;
          }
        }
        if (lastPrevColIdx >= 0) next.musicTracks.splice(lastPrevColIdx + 1, 0, moved);
        else next.musicTracks.splice(Math.min(currentIdx, next.musicTracks.length), 0, moved);
      }
      syncCollectionsOrder(next);
      return;
    }

    item[key] = value;
  });

  const remove = (id) => mutate((next) => {
    next.musicTracks = (next.musicTracks || []).filter((track) => track.id !== id);
    for (const col of next.musicCollections || []) {
      if (col.coverTrackId === id) delete col.coverTrackId;
    }
  });

  const addCollection = () => {
    const id = crypto.randomUUID();
    mutate((next) => {
      next.musicCollections ||= [];
      next.musicCollections.unshift({ id, title: "", subtitle: "" });
    });
  };

  const updateCollection = (id, key, value) => mutate((next) => {
    next.musicCollections ||= [];
    const col = next.musicCollections.find((item) => item.id === id);
    if (!col) return;
    if (value === "" && (key === "coverTrackId" || key === "subtitle")) delete col[key];
    else col[key] = value;
  });

  const removeCollection = (id) => {
    mutate((next) => {
      next.musicCollections = (next.musicCollections || []).filter((item) => item.id !== id);
      for (const track of next.musicTracks || []) {
        if (track.collectionId === id) delete track.collectionId;
      }
    });
    setCollapsedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const toggleCollapse = (id) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const moveTopItem = (sourceKey, targetKey) => {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return;
    const sourceIsEmpty = emptyKeySet.has(sourceKey);
    const targetIsEmpty = emptyKeySet.has(targetKey);
    if (sourceIsEmpty !== targetIsEmpty) return;

    if (sourceIsEmpty) {
      const sourceId = sourceKey.slice(4);
      const targetId = targetKey.slice(4);
      mutate((next) => {
        reorderById(next.musicCollections || [], sourceId, targetId);
      });
      return;
    }

    const from = activeTopItems.findIndex((item) => item.key === sourceKey);
    const to = activeTopItems.findIndex((item) => item.key === targetKey);
    if (from < 0 || to < 0) return;

    const reorderedActive = [...activeTopItems];
    const [movedItem] = reorderedActive.splice(from, 1);
    reorderedActive.splice(to, 0, movedItem);

    const nextTrackOrder = [];
    for (const item of reorderedActive) {
      if (item.kind === "collection") nextTrackOrder.push(...item.tracks);
      else nextTrackOrder.push(item.track);
    }

    mutate((next) => {
      const trackById = new Map((next.musicTracks || []).map((track) => [track.id, track]));
      next.musicTracks = nextTrackOrder.map((track) => trackById.get(track.id)).filter(Boolean);
      syncCollectionsOrder(next);
    });
  };

  const moveChildTrack = (collectionId, sourceId, targetId) => {
    if (!collectionId || !sourceId || !targetId || sourceId === targetId) return;
    const siblingIds = new Set((tracksByCollection.get(collectionId) || []).map((track) => track.id));
    if (!siblingIds.has(sourceId) || !siblingIds.has(targetId)) return;
    mutate((next) => {
      reorderById(next.musicTracks || [], sourceId, targetId);
    });
  };

  const endTopDrag = () => { dragTopKey.current = null; setDropTopKey(null); };
  const endChildDrag = () => { dragChildRef.current = null; setDropChildTrackId(null); };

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
        const track = {
          id,
          src: stored.src,
          coverSrc: stored.coverSrc || "",
          title: metadata.title || file.name.replace(/\.[^.]+$/, ""),
          artist: metadata.artist || "HAKUNE ARCHIVE",
          duration,
        };
        mutate((next) => { next.musicTracks = [...(next.musicTracks || []), track]; });
      }
    } catch (uploadError) { setError(uploadError.message || ui("上传失败", "アップロードに失敗しました")); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };

  const renderTrackItem = (track, index, siblings, { collectionId = null, topKey = null, topPrevKey = null, topNextKey = null, topCanDrag = false } = {}) => {
    const isChild = Boolean(collectionId);
    const isDropTarget = isChild ? dropChildTrackId === track.id : dropTopKey === topKey;
    const prevId = isChild ? siblings[index - 1]?.id : topPrevKey;
    const nextId = isChild ? siblings[index + 1]?.id : topNextKey;
    const canDrag = isChild ? siblings.length > 1 : topCanDrag;

    return (
      <div
        className={`studio-music-track${isChild ? " is-child-track" : ""}${isDropTarget ? " is-drop-target" : ""}`}
        key={track.id}
        onDragOver={(event) => {
          if (isChild) {
            if (!dragChildRef.current || dragChildRef.current.collectionId !== collectionId) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = "move";
            setDropChildTrackId(dragChildRef.current.trackId === track.id ? null : track.id);
            return;
          }
          if (!dragTopKey.current || emptyKeySet.has(dragTopKey.current)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDropTopKey(dragTopKey.current === topKey ? null : topKey);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            if (isChild) setDropChildTrackId(null);
            else setDropTopKey(null);
          }
        }}
        onDrop={(event) => {
          if (isChild) {
            if (!dragChildRef.current || dragChildRef.current.collectionId !== collectionId) return;
            event.preventDefault();
            event.stopPropagation();
            moveChildTrack(collectionId, dragChildRef.current.trackId, track.id);
            endChildDrag();
            return;
          }
          if (!dragTopKey.current || emptyKeySet.has(dragTopKey.current)) return;
          event.preventDefault();
          moveTopItem(dragTopKey.current, topKey);
          endTopDrag();
        }}
      >
        <div className="studio-music-track-order">
          <span>{String(index + 1).padStart(2, "0")}</span>
          <button
            type="button"
            className="studio-music-drag-handle"
            draggable={canDrag}
            aria-label={`${ui("拖动排序", "ドラッグして並べ替え")}：${track.title || track.artist || index + 1}`}
            title={ui("拖动排序", "ドラッグして並べ替え")}
            onDragStart={(event) => {
              if (isChild) {
                event.stopPropagation();
                dragTopKey.current = null;
                dragChildRef.current = { collectionId, trackId: track.id };
              } else {
                dragChildRef.current = null;
                dragTopKey.current = topKey;
              }
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", track.id);
            }}
            onDragEnd={isChild ? endChildDrag : endTopDrag}
          ><DotsSixVertical size={15} /></button>
        </div>
        {track.coverSrc ? <img className="studio-music-cover" src={track.coverSrc} alt="" draggable="false" /> : <div className="studio-music-cover-placeholder" aria-hidden="true" />}
        <div className="studio-music-track-fields">
          <div className="studio-form-grid studio-music-track-form">
            <Field label={ui("曲目名称", "曲目名")} value={track.title || ""} onChange={(value) => update(track.id, "title", value)} />
            <Field label={ui("演奏者 / 来源", "演奏者 / 出典")} value={track.artist || ""} onChange={(value) => update(track.id, "artist", value)} />
            <SelectField label={ui("所属合集", "所属コレクション")} value={track.collectionId || ""} onChange={(value) => update(track.id, "collectionId", value)}>
              <option value="">{ui("未归类（单曲）", "未分類（シングル）")}</option>
              {collections.map((col, colIndex) => (
                <option key={col.id} value={col.id}>{col.title || `${ui("未命名合集", "無題コレクション")} ${colIndex + 1}`}</option>
              ))}
            </SelectField>
          </div>
          <audio controls preload="none" src={track.src} />
        </div>
        <div className="studio-music-track-actions">
          <button
            type="button"
            onClick={() => (isChild ? moveChildTrack(collectionId, track.id, prevId) : moveTopItem(topKey, prevId))}
            disabled={!prevId}
            aria-label={`${ui("上移曲目", "曲目を上へ移動")}：${track.title || track.artist || index + 1}`}
            title={ui("上移", "上へ移動")}
          ><ArrowUp size={14} /></button>
          <button
            type="button"
            onClick={() => (isChild ? moveChildTrack(collectionId, track.id, nextId) : moveTopItem(topKey, nextId))}
            disabled={!nextId}
            aria-label={`${ui("下移曲目", "曲目を下へ移動")}：${track.title || track.artist || index + 1}`}
            title={ui("下移", "下へ移動")}
          ><ArrowDown size={14} /></button>
          <button type="button" className="studio-music-remove" onClick={() => remove(track.id)} aria-label={ui("移除曲目", "曲目を削除")} title={ui("删除曲目", "曲目を削除")}><Trash size={15} /></button>
        </div>
      </div>
    );
  };

  return (
    <div className="studio-panel-content">
      <PanelHeading
        title={ui("音乐盒", "音楽箱")}
        meta={collections.length
          ? `${collections.length} ${ui("个合集", "コレクション")} · ${tracks.length} ${ui("首", "曲")}`
          : `${tracks.length} ${ui("首", "曲")}`}
        action={
          <label className="studio-button studio-button--secondary">
            <UploadSimple size={15} />{busy ? ui("上传中…", "アップロード中…") : ui("上传音频", "音声をアップロード")}
            <input ref={input} type="file" accept="audio/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.opus,.webm" multiple hidden disabled={busy} onChange={(e) => void addFiles(e.target.files || [])} />
          </label>
        }
      />
      <StudioCard
        title={ui("曲目列表", "曲目一覧")}
        action={
          <button type="button" className="studio-button studio-button--secondary" onClick={addCollection}>
            <Plus size={14} />{ui("新建合集", "コレクションを追加")}
          </button>
        }
      >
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
        {!topItems.length && (
          <div className="studio-empty-inline">
            <MusicNotes size={20} weight="light" />
            <span>{ui("还没有曲目", "曲目がありません")}</span>
          </div>
        )}
        <div className="studio-music-tracks" aria-label={ui("曲目排序", "曲目の並び順")}>
          {topItems.map((item, topIndex) => {
            const segment = item.isEmpty ? emptyCollections : activeTopItems;
            const segIdx = segment.findIndex((entry) => entry.key === item.key);
            const prevKey = segment[segIdx - 1]?.key || null;
            const nextKey = segment[segIdx + 1]?.key || null;
            const canDragSegment = segment.length > 1;

            if (item.kind === "track") {
              return renderTrackItem(item.track, topIndex, [], {
                topKey: item.key,
                topPrevKey: prevKey,
                topNextKey: nextKey,
                topCanDrag: canDragSegment,
              });
            }

            const col = item.collection;
            const colTracks = item.tracks;
            const coverOptions = colTracks.filter((track) => track.coverSrc);
            const activeCoverTrack = coverOptions.find((track) => track.id === col.coverTrackId) || coverOptions[0];
            const collapsed = collapsedIds.has(col.id);

            return (
              <div
                className={`studio-music-collection-group${dropTopKey === item.key ? " is-drop-target" : ""}${colTracks.length === 0 ? " is-empty-collection" : ""}`}
                key={item.key}
                onDragOver={(event) => {
                  if (!dragTopKey.current) return;
                  if (emptyKeySet.has(dragTopKey.current) !== item.isEmpty) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDropTopKey(dragTopKey.current === item.key ? null : item.key);
                }}
                onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDropTopKey(null); }}
                onDrop={(event) => {
                  if (!dragTopKey.current) return;
                  if (emptyKeySet.has(dragTopKey.current) !== item.isEmpty) return;
                  event.preventDefault();
                  moveTopItem(dragTopKey.current, item.key);
                  endTopDrag();
                }}
              >
                <div className="studio-music-collection-head">
                  <div className="studio-music-track-order">
                    <span>{String(topIndex + 1).padStart(2, "0")}</span>
                    <button
                      type="button"
                      className="studio-music-drag-handle"
                      draggable={canDragSegment}
                      aria-label={`${ui("拖动排序", "ドラッグして並べ替え")}：${col.title || topIndex + 1}`}
                      title={ui("拖动排序", "ドラッグして並べ替え")}
                      onDragStart={(event) => {
                        dragChildRef.current = null;
                        dragTopKey.current = item.key;
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", item.key);
                      }}
                      onDragEnd={endTopDrag}
                    ><DotsSixVertical size={15} /></button>
                  </div>
                  <div className="studio-music-collection-cover-wrap" aria-hidden="true">
                    {activeCoverTrack?.coverSrc
                      ? <img className="studio-music-collection-cover" src={activeCoverTrack.coverSrc} alt="" draggable="false" />
                      : <div className="studio-music-collection-cover-placeholder" />}
                  </div>
                  <div className="studio-music-collection-fields">
                    <div className="studio-form-grid studio-music-collection-form">
                      <Field label={ui("合集名称", "コレクション名")} value={col.title || ""} onChange={(value) => updateCollection(col.id, "title", value)} />
                      <Field label={ui("副标题 / 出处", "サブタイトル / 出典")} value={col.subtitle || ""} onChange={(value) => updateCollection(col.id, "subtitle", value)} />
                      <SelectField label={ui("合集封面", "カバー曲")} value={col.coverTrackId || ""} onChange={(value) => updateCollection(col.id, "coverTrackId", value)}>
                        <option value="">{ui("自动（首支有封面曲目）", "自動（最初のカバー付き曲）")}</option>
                        {coverOptions.map((track) => (
                          <option key={track.id} value={track.id}>{track.title || track.artist || track.id}</option>
                        ))}
                      </SelectField>
                    </div>
                    <div className="studio-music-collection-bar">
                      <button
                        type="button"
                        className="studio-music-collection-toggle"
                        aria-expanded={!collapsed}
                        onClick={() => toggleCollapse(col.id)}
                      >
                        {collapsed ? <CaretRight size={13} /> : <CaretDown size={13} />}
                        <span>{ui("合集曲目", "収録曲")} · {colTracks.length} {ui("首", "曲")}</span>
                      </button>
                      {colTracks.length === 0 && (
                        <span className="studio-music-collection-hint">{ui("请在下方曲目的「所属合集」中指派曲目", "下の曲目の「所属コレクション」から追加してください")}</span>
                      )}
                    </div>
                  </div>
                  <div className="studio-music-track-actions">
                    <button
                      type="button"
                      onClick={() => moveTopItem(item.key, prevKey)}
                      disabled={!prevKey}
                      aria-label={`${ui("上移合集", "コレクションを上へ移動")}：${col.title || topIndex + 1}`}
                      title={ui("上移", "上へ移動")}
                    ><ArrowUp size={14} /></button>
                    <button
                      type="button"
                      onClick={() => moveTopItem(item.key, nextKey)}
                      disabled={!nextKey}
                      aria-label={`${ui("下移合集", "コレクションを下へ移動")}：${col.title || topIndex + 1}`}
                      title={ui("下移", "下へ移動")}
                    ><ArrowDown size={14} /></button>
                    <button
                      type="button"
                      className="studio-music-remove"
                      onClick={() => removeCollection(col.id)}
                      aria-label={ui("删除合集", "コレクションを削除")}
                      title={ui("删除合集（保留曲目）", "コレクションを削除（曲は残す）")}
                    ><Trash size={15} /></button>
                  </div>
                </div>
                {!collapsed && (
                  <div className="studio-music-collection-children">
                    {colTracks.length === 0 ? (
                      <div className="studio-music-collection-empty">
                        <span>{ui("暂未收录曲目，将任一曲目的「所属合集」设为本合集即可归入此处", "まだ曲目がありません。曲目の「所属コレクション」からこのコレクションを選択できます")}</span>
                      </div>
                    ) : (
                      colTracks.map((childTrack, childIndex) => renderTrackItem(childTrack, childIndex, colTracks, { collectionId: col.id }))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </StudioCard>
    </div>
  );
}
