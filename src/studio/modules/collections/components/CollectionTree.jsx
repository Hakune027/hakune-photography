import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, FolderOpen } from "@phosphor-icons/react";
import { chapterPhotoIds } from "../../../../content-model";
import { useStudioLanguage } from "../../core/index.js";
import { StatusPill } from "../../layout/index.js";

export function CollectionTree({ draft, activeCollectionId, activeExhibitId, view, selectCollection, setView, setSelectedExhibitId, mutate }) {
  const { language, ui } = useStudioLanguage();
  const dragCollectionId = useRef(null);
  const [dropCollectionId, setDropCollectionId] = useState(null);

  const moveCollection = (sourceId, targetId) => {
    const from = draft.collections.findIndex((item) => item.id === sourceId);
    const to = draft.collections.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    mutate((next) => {
      const sourceIndex = next.collections.findIndex((item) => item.id === sourceId);
      const targetIndex = next.collections.findIndex((item) => item.id === targetId);
      if (sourceIndex < 0 || targetIndex < 0) return;
      const [collection] = next.collections.splice(sourceIndex, 1);
      next.collections.splice(targetIndex, 0, collection);
    });
  };

  const endDrag = () => {
    dragCollectionId.current = null;
    setDropCollectionId(null);
  };

  return (
    <div className="studio-collection-tree" aria-label={ui("作品集排序", "作品集の並び順")}>
      {draft.collections.map((collection, index) => {
        const isActive = collection.id === activeCollectionId;
        const cover = draft.photos.find((photo) => photo.id === collection.coverPhotoId) || draft.photos[0];
        const title = (language === "ja" ? collection.titleJa : collection.titleZh || collection.titleJa).replace(/\n/g, " ");
        return (
          <section
            className={[isActive && "is-active", dropCollectionId === collection.id && "is-drop-target"].filter(Boolean).join(" ")}
            key={collection.id}
            onDragOver={(event) => {
              if (!dragCollectionId.current) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDropCollectionId(dragCollectionId.current === collection.id ? null : collection.id);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setDropCollectionId(null);
            }}
            onDrop={(event) => {
              if (!dragCollectionId.current) return;
              event.preventDefault();
              moveCollection(dragCollectionId.current, collection.id);
              endDrag();
            }}
          >
            <div className="studio-tree-collection-row">
              <button
                className="studio-tree-collection"
                type="button"
                onClick={() => selectCollection(collection.id)}
                draggable={draft.collections.length > 1}
                title={ui("拖动调整作品集顺序", "ドラッグして作品集の順序を変更")}
                onDragStart={(event) => {
                  dragCollectionId.current = collection.id;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", collection.id);
                }}
                onDragEnd={endDrag}
              >
                <img src={cover?.thumbSrc || cover?.src} alt="" draggable={false} />
                <span><b>{title}</b><small>{chapterPhotoIds(collection).length} {ui("张使用", "枚使用")} · {collection.exhibits.length} {ui("章", "章")}</small></span>
                <StatusPill status={collection.status} />
              </button>
              <div className="studio-tree-order-actions">
                <button type="button" onClick={() => moveCollection(collection.id, draft.collections[index - 1]?.id)} disabled={index === 0} aria-label={`${ui("上移作品集", "作品集を上へ移動")}：${title}`} title={ui("上移", "上へ移動")}><ArrowUp size={12} /></button>
                <button type="button" onClick={() => moveCollection(collection.id, draft.collections[index + 1]?.id)} disabled={index === draft.collections.length - 1} aria-label={`${ui("下移作品集", "作品集を下へ移動")}：${title}`} title={ui("下移", "下へ移動")}><ArrowDown size={12} /></button>
              </div>
            </div>
            {isActive && (
              <div className="studio-tree-children">
                <button className={view === "collection" ? "is-current" : ""} type="button" onClick={() => setView("collection")}><FolderOpen size={14} /> {ui("分类概览", "作品集概要")}</button>
                {collection.exhibits.map((exhibit, chapterIndex) => <button className={view === "chapter" && exhibit.id === activeExhibitId ? "is-current" : ""} type="button" onClick={() => { setSelectedExhibitId(exhibit.id); setView("chapter"); }} key={exhibit.id}><span>{String(chapterIndex + 1).padStart(2, "0")}</span>{language === "ja" ? exhibit.ja : exhibit.zh || exhibit.ja}<small>{exhibit.works.length}</small></button>)}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
