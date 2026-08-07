import { useEffect, useMemo, useRef, useState } from "react";
import { Check, MagnifyingGlass, X } from "@phosphor-icons/react";
import { studioPublicNumberLabel } from "../../../utils";
import { useStudioLanguage } from "../../core/index.js";

export function CoverPhotoPicker({ photos, value, publicNumberMap, onSelect, onClose }) {
  const { ui } = useStudioLanguage();
  const [query, setQuery] = useState("");
  const searchRef = useRef(null);
  const selectedRef = useRef(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visiblePhotos = useMemo(() => {
    if (!normalizedQuery) return photos;
    return photos.filter((photo) => {
      const publicNumber = studioPublicNumberLabel(publicNumberMap.get(photo.id));
      return [photo.id, publicNumber, photo.zh, photo.ja, photo.en, photo.src]
        .some((item) => String(item || "").toLocaleLowerCase().includes(normalizedQuery));
    });
  }, [normalizedQuery, photos, publicNumberMap]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    const frame = requestAnimationFrame(() => {
      searchRef.current?.focus({ preventScroll: true });
      selectedRef.current?.scrollIntoView({ block: "nearest" });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="studio-cover-picker" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="studio-cover-picker__dialog" role="dialog" aria-modal="true" aria-labelledby="studio-cover-picker-title">
        <header>
          <div><span>COVER PHOTO</span><h2 id="studio-cover-picker-title">{ui("选择封面照片", "カバー写真を選択")}</h2></div>
          <button type="button" onClick={onClose} aria-label={ui("关闭", "閉じる")}><X size={18} /></button>
        </header>
        <label className="studio-cover-picker__search">
          <MagnifyingGlass size={16} />
          <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={ui("搜索名称、公开编号或索引", "名前・公開番号・索引で検索")} />
          <span>{visiblePhotos.length} / {photos.length}</span>
        </label>
        <div className="studio-cover-picker__grid">
          {visiblePhotos.map((photo) => {
            const isSelected = photo.id === value;
            const publicNumber = studioPublicNumberLabel(publicNumberMap.get(photo.id));
            const title = photo.zh || photo.ja || photo.en || ui("未命名", "名称未設定");
            return (
              <button
                className={isSelected ? "is-selected" : ""}
                type="button"
                ref={isSelected ? selectedRef : undefined}
                aria-pressed={isSelected}
                onClick={() => { onSelect(photo.id); onClose(); }}
                key={photo.id}
              >
                <span className="studio-cover-picker__thumb">
                  <img src={photo.thumbSrc || photo.src} alt="" loading="lazy" />
                  <i>{ui("公开", "公開")} {publicNumber}</i>
                  {isSelected && <em><Check size={14} weight="bold" /></em>}
                </span>
                <span className="studio-cover-picker__copy"><b>{title}</b><small>{ui("索引", "索引")} {photo.id}</small></span>
              </button>
            );
          })}
          {!visiblePhotos.length && <div className="studio-cover-picker__empty"><MagnifyingGlass size={24} weight="thin" /><span>{ui("没有找到匹配的照片", "該当する写真がありません")}</span></div>}
        </div>
      </section>
    </div>
  );
}
