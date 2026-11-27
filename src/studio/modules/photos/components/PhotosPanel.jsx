import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ImageSquare, MagnifyingGlass, Trash, UploadSimple, X } from "@phosphor-icons/react";
import { chapterPhotoIds } from "../../../../content-model";
import { inputDate, prepareStudioPhotoFile, readPhotoMetadataFromFile } from "../../../lib/media/index.js";
import { uploadStudioPhoto } from "../../../api.js";
import { PHOTO_METADATA_KEYS, photoReplacementPatch } from "../photo-replacement.js";
import {
  chapterKey,
  photoMatchesLibraryQuery,
  parseChapterKey,
  parsePhotoDate,
  studioPublicNumberLabel,
  studioPublicNumberMap,
} from "../../../utils";
import { Field, ReadOnlyMetadataItem } from "../../forms/index.js";
import { LanguageTabs, PanelHeading } from "../../layout/index.js";
import { useStudioLanguage } from "../../core/index.js";

export function PhotosPanel({ draft, selectedPhotoId, setSelectedPhotoId, mutate, onPhotoUploaded, onUploadStateChange }) {
  const { ui } = useStudioLanguage();
  const [uploading, setUploading] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [selectedPhotoIds, setSelectedPhotoIds] = useState([]);
  const [targetChapterKey, setTargetChapterKey] = useState("");
  const [sortMode, setSortMode] = useState("import-newest");
  const [gridDensity, setGridDensity] = useState("comfortable");
  const [inspectorTab, setInspectorTab] = useState("content");
  const [editLanguage, setEditLanguage] = useState("zh");
  const [dragActive, setDragActive] = useState(false);
  const [metadataReading, setMetadataReading] = useState(false);
  const [replacingPhotoId, setReplacingPhotoId] = useState(null);

  const selected = draft.photos.find((photo) => photo.id === selectedPhotoId) || draft.photos[0] || null;
  const publicNumberMap = useMemo(() => studioPublicNumberMap(draft), [draft.collections, draft.photos]);
  const selectedPublicNumber = selected ? publicNumberMap.get(selected.id) : "";
  const chapterKeys = useMemo(() => draft.collections.flatMap((collection) =>
    collection.exhibits.map((exhibit) => chapterKey(collection.id, exhibit.id))), [draft.collections]);

  useEffect(() => {
    if (chapterKeys.includes(targetChapterKey)) return;
    setTargetChapterKey(chapterKeys[0] || "");
  }, [chapterKeys, targetChapterKey]);

  const visiblePhotos = useMemo(() => {
    const importOrder = new Map(draft.photos.map((photo, index) => [photo.id, index]));
    const importTime = (photo) => {
      const timestamp = Date.parse(photo.importedAt || photo.createdAt || "");
      return Number.isFinite(timestamp) ? timestamp : importOrder.get(photo.id) ?? 0;
    };
    const filtered = draft.photos.filter((photo) => photoMatchesLibraryQuery(
      photo,
      publicNumberMap.get(photo.id),
      libraryQuery,
    ));

    return [...filtered].sort((left, right) => {
      if (sortMode === "oldest") return parsePhotoDate(left.date) - parsePhotoDate(right.date) || String(left.id).localeCompare(String(right.id), undefined, { numeric: true });
      if (sortMode === "import-newest") return importTime(right) - importTime(left) || String(right.id).localeCompare(String(left.id), undefined, { numeric: true });
      if (sortMode === "import-oldest") return importTime(left) - importTime(right) || String(left.id).localeCompare(String(right.id), undefined, { numeric: true });
      if (sortMode === "id") return String(left.id).localeCompare(String(right.id), undefined, { numeric: true });
      if (sortMode === "public-number") {
        const leftPublicNumber = Number.parseInt(publicNumberMap.get(left.id) || "", 10);
        const rightPublicNumber = Number.parseInt(publicNumberMap.get(right.id) || "", 10);
        const leftHasPublicNumber = Number.isFinite(leftPublicNumber);
        const rightHasPublicNumber = Number.isFinite(rightPublicNumber);
        if (leftHasPublicNumber && rightHasPublicNumber) return leftPublicNumber - rightPublicNumber;
        if (leftHasPublicNumber) return -1;
        if (rightHasPublicNumber) return 1;
        return importTime(right) - importTime(left) || String(right.id).localeCompare(String(left.id), undefined, { numeric: true });
      }
      if (sortMode === "title") return String(left.zh || left.ja || left.en || left.id).localeCompare(String(right.zh || right.ja || right.en || right.id), "zh-CN");
      return parsePhotoDate(right.date) - parsePhotoDate(left.date) || String(right.id).localeCompare(String(left.id), undefined, { numeric: true });
    });
  }, [draft.photos, libraryQuery, publicNumberMap, sortMode]);

  const selectedVisibleIndex = selected ? visiblePhotos.findIndex((photo) => photo.id === selected.id) : -1;
  const allVisibleSelected = visiblePhotos.length > 0 && visiblePhotos.every((photo) => selectedPhotoIds.includes(photo.id));

  const togglePhotoSelection = (photoId) => setSelectedPhotoIds((current) => current.includes(photoId)
    ? current.filter((id) => id !== photoId)
    : [...current, photoId]);

  const toggleVisibleSelection = () => setSelectedPhotoIds((current) => {
    const visibleIds = visiblePhotos.map((photo) => photo.id);
    if (visibleIds.every((photoId) => current.includes(photoId))) return current.filter((photoId) => !visibleIds.includes(photoId));
    return [...new Set([...current, ...visibleIds])];
  });

  const selectAdjacentPhoto = (direction) => {
    if (!visiblePhotos.length) return;
    const currentIndex = selectedVisibleIndex >= 0 ? selectedVisibleIndex : 0;
    const nextIndex = (currentIndex + direction + visiblePhotos.length) % visiblePhotos.length;
    setSelectedPhotoId(visiblePhotos[nextIndex].id);
  };

  const updatePhoto = (key, value) => {
    if (!selected) return;
    mutate((next) => {
      const photo = next.photos.find((item) => item.id === selected.id);
      if (photo) photo[key] = value;
    });
  };

  const placePhotoIds = (photoIds) => {
    if (!targetChapterKey || !photoIds.length) return;
    const target = parseChapterKey(targetChapterKey);
    mutate((next) => {
      const collection = next.collections.find((item) => item.id === target.collectionId);
      const exhibit = collection?.exhibits.find((item) => item.id === target.exhibitId);
      if (exhibit) exhibit.works = [...new Set([...exhibit.works, ...photoIds])];
    });
  };

  const deletePhotoIds = (photoIds) => {
    const uniqueIds = [...new Set(photoIds)].filter((photoId) => draft.photos.some((photo) => photo.id === photoId));
    if (!uniqueIds.length) return;
    const photoTitle = draft.photos.find((photo) => photo.id === uniqueIds[0])?.ja
      || draft.photos.find((photo) => photo.id === uniqueIds[0])?.zh
      || draft.photos.find((photo) => photo.id === uniqueIds[0])?.en
      || ui("未命名", "無題");
    const label = uniqueIds.length === 1
      ? ui(`照片 ${uniqueIds[0]}“${photoTitle}”`, `写真 ${uniqueIds[0]}「${photoTitle}」`)
      : ui(`${uniqueIds.length} 张照片`, `${uniqueIds.length}枚の写真`);
    if (!window.confirm(ui(
      `删除${label}？\n\n照片会从资料库和所有章节中移除。保存后自动清理未使用的 WebP 文件，原图不受影响。`,
      `${label}を削除しますか？\n\nライブラリとすべての章から削除されます。保存後、未使用の WebP ファイルは自動削除されます。`,
    ))) return;

    const deleted = new Set(uniqueIds);
    const fallbackPhoto = visiblePhotos.find((photo) => !deleted.has(photo.id)) || draft.photos.find((photo) => !deleted.has(photo.id));
    mutate((next) => {
      next.photos = next.photos.filter((photo) => !deleted.has(photo.id));
      const fallbackGlobalId = next.photos[0]?.id || "";
      for (const target of next.collections) {
        target.photoIds = target.photoIds.filter((photoId) => !deleted.has(photoId));
        for (const exhibit of target.exhibits) exhibit.works = exhibit.works.filter((photoId) => !deleted.has(photoId));
        if (deleted.has(target.coverPhotoId)) target.coverPhotoId = chapterPhotoIds(target)[0] || fallbackGlobalId;
        if (deleted.has(target.washiBackPhotoId)) delete target.washiBackPhotoId;
      }
    });
    setSelectedPhotoIds([]);
    setSelectedPhotoId(fallbackPhoto?.id || "");
  };

  const deletePhoto = () => {
    if (selected) deletePhotoIds([selected.id]);
  };

  const refreshSelectedMetadata = async (file) => {
    if (!selected || !file || uploading || metadataReading) return;
    setMetadataReading(true);
    try {
      const metadata = await readPhotoMetadataFromFile(file);
      mutate((next) => {
        const photo = next.photos.find((item) => item.id === selected.id);
        if (!photo) return;
        for (const key of ["date", ...PHOTO_METADATA_KEYS]) {
          if (metadata[key] !== "" && metadata[key] !== null && metadata[key] !== undefined) photo[key] = metadata[key];
        }
      });
    } catch (error) {
      window.alert(ui(`读取照片信息失败：${error.message}`, `写真情報の読み取りに失敗しました：${error.message}`));
    } finally {
      setMetadataReading(false);
    }
  };

  const replaceSelectedPhoto = async (file) => {
    if (!selected || !file || uploading || metadataReading) return;
    const photoId = selected.id;
    setReplacingPhotoId(photoId);
    setUploading(true);
    onUploadStateChange?.(true);
    try {
      const prepared = await prepareStudioPhotoFile(file);
      const assetId = String(Math.max(0, ...draft.photos.map((photo) => Number(photo.id)).filter(Number.isFinite)) + 1).padStart(2, "0");
      const stored = await uploadStudioPhoto({ id: assetId, display: prepared.display.data, thumbnail: prepared.thumbnail.data });
      onPhotoUploaded?.(stored.id);
      const patch = photoReplacementPatch(file, prepared, stored);
      mutate((next) => {
        const photo = next.photos.find((item) => item.id === photoId);
        if (photo) Object.assign(photo, patch);
      });
    } catch (error) {
      window.alert(ui(`替换照片失败：${error.message}`, `写真の置き換えに失敗しました：${error.message}`));
    } finally {
      setReplacingPhotoId(null);
      setUploading(false);
      onUploadStateChange?.(false);
    }
  };

  const uploadFiles = async (files) => {
    const imageFiles = files.filter((file) => file.type.startsWith("image/"));
    if (!imageFiles.length || uploading) return;
    setUploading(true);
    onUploadStateChange?.(true);

    const additions = [];
    const failures = [];
    let nextNumber = Math.max(0, ...draft.photos.map((photo) => Number(photo.id)).filter(Number.isFinite)) + 1;

    try {
      for (const file of imageFiles) {
        const id = String(nextNumber++).padStart(2, "0");
        try {
          const prepared = await prepareStudioPhotoFile(file);
          const fileMetadata = prepared.metadata;
          const stored = await uploadStudioPhoto({ id, display: prepared.display.data, thumbnail: prepared.thumbnail.data });
          onPhotoUploaded?.(stored.id);
          const date = fileMetadata.date || inputDate(file.lastModified);
          additions.push({
            id: stored.id,
            src: stored.src,
            thumbSrc: stored.thumbSrc,
            ja: file.name.replace(/\.[^.]+$/, ""),
            zh: file.name.replace(/\.[^.]+$/, ""),
            en: "",
            descriptionJa: "",
            descriptionZh: "",
            descriptionEn: "",
            date,
            shape: fileMetadata.shape,
            alt: "",
            capturedAt: fileMetadata.capturedAt,
            camera: fileMetadata.camera,
            focal35: fileMetadata.focal35,
            focal: fileMetadata.focal,
            aperture: fileMetadata.aperture,
            shutter: fileMetadata.shutter,
            iso: fileMetadata.iso,
            dimensions: fileMetadata.dimensions,
            latitude: fileMetadata.latitude,
            longitude: fileMetadata.longitude,
            locationZh: "",
            locationJa: "",
            locationEn: "",
            tags: [],
            importedAt: new Date().toISOString(),
          });
        } catch (error) {
          failures.push({ file: file.name, message: error instanceof Error ? error.message : String(error) });
        }
      }

      if (additions.length) {
        mutate((next) => {
          next.photos.push(...additions);
        });
        setSelectedPhotoId(additions[0].id);
        setSelectedPhotoIds(additions.map((photo) => photo.id));
      }

      if (failures.length) {
        const details = failures.slice(0, 4).map(({ file, message }) => `${file}: ${message}`).join("\n");
        const remaining = failures.length > 4 ? `\n… +${failures.length - 4}` : "";
        window.alert(ui(
          `${additions.length} 张照片导入成功，${failures.length} 张失败。\n${details}${remaining}`,
          `${additions.length}枚を読み込み、${failures.length}枚に失敗しました。\n${details}${remaining}`,
        ));
      }
    } finally {
      setUploading(false);
      onUploadStateChange?.(false);
      setDragActive(false);
    }
  };

  const languageField = {
    ja: ["ja", "descriptionJa", "locationJa", ui("日文标题", "日本語タイトル"), ui("日文描述", "日本語説明"), ui("拍摄地点（日文）", "撮影場所（日本語）")],
    zh: ["zh", "descriptionZh", "locationZh", ui("中文标题", "中国語タイトル"), ui("中文描述", "中国語説明"), ui("拍摄地点（中文）", "撮影場所（中国語）")],
    en: ["en", "descriptionEn", "locationEn", ui("英文标题", "英語タイトル"), ui("英文描述", "英語説明"), ui("拍摄地点（英文）", "撮影場所（英語）")],
  }[editLanguage];

  const metaCount = libraryQuery
    ? `${visiblePhotos.length} / ${draft.photos.length} ${ui("张", "枚")}`
    : `${draft.photos.length} ${ui("张", "枚")}`;

  return (
    <div className="studio-panel-content studio-photo-panel">
      <PanelHeading
        title={ui("照片资料库", "写真ライブラリ")}
        meta={metaCount}
        action={
          <label className={`studio-button studio-button--secondary ${uploading ? "is-disabled" : ""}`}>
            <UploadSimple size={15} /> {uploading ? ui("处理中…", "処理中…") : ui("导入照片", "写真を読み込む")}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={uploading} onChange={(event) => { const selectedFiles = [...event.target.files]; event.target.value = ""; void uploadFiles(selectedFiles); }} />
          </label>
        }
      />

      <section
        className="asset-library"
        onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragActive(false); }}
        onDrop={(event) => { event.preventDefault(); setDragActive(false); uploadFiles([...event.dataTransfer.files]); }}
      >
        <header className="asset-commandbar">
          <label className="asset-search">
            <MagnifyingGlass size={15} />
            <input value={libraryQuery} onChange={(event) => setLibraryQuery(event.target.value)} placeholder={ui("搜索编号、标题、描述或标签…", "番号・タイトル・説明・タグを検索…")} />
            {libraryQuery && <button type="button" onClick={() => setLibraryQuery("")} aria-label={ui("清空搜索", "検索をクリア")}><X size={13} /></button>}
          </label>

          <div className="asset-commandbar__tools">
            <select className="asset-sort" value={sortMode} onChange={(event) => setSortMode(event.target.value)} aria-label={ui("照片排序", "写真の並び順")}>
              <option value="newest">{ui("拍摄时间 · 新到旧", "撮影日時 · 新しい順")}</option>
              <option value="oldest">{ui("拍摄时间 · 旧到新", "撮影日時 · 古い順")}</option>
              <option value="import-newest">{ui("导入时间 · 新到旧", "読み込み日時 · 新しい順")}</option>
              <option value="import-oldest">{ui("导入时间 · 旧到新", "読み込み日時 · 古い順")}</option>
              <option value="public-number">{ui("公开编号", "公開番号順")}</option>
              <option value="id">{ui("内部索引", "内部索引順")}</option>
              <option value="title">{ui("标题", "タイトル順")}</option>
            </select>
            <div className="asset-density" role="group" aria-label={ui("网格密度", "グリッド密度")}>
              <button type="button" aria-pressed={gridDensity === "comfortable"} onClick={() => setGridDensity("comfortable")}>{ui("大图", "大")}</button>
              <button type="button" aria-pressed={gridDensity === "compact"} onClick={() => setGridDensity("compact")}>{ui("紧凑", "小")}</button>
            </div>
            <button className="studio-button studio-button--ghost" type="button" onClick={toggleVisibleSelection} disabled={!visiblePhotos.length}>
              {allVisibleSelected ? ui("取消全选", "解除") : ui("全选", "全選択")}
            </button>
          </div>
        </header>

        <div className={`asset-workspace ${dragActive ? "is-dragging" : ""}`}>
          <section className="asset-browser">
            {dragActive && (
              <div className="asset-drop-overlay">
                <UploadSimple size={28} weight="light" />
                <strong>{ui("松开以导入照片", "ドロップして写真を読み込む")}</strong>
              </div>
            )}
            <div className={`asset-grid is-${gridDensity}`}>
              {visiblePhotos.map((photo) => {
                const isSelected = selectedPhotoIds.includes(photo.id);
                return (
                  <article className={`asset-card ${photo.id === selected?.id ? "is-active" : ""} ${isSelected ? "is-selected" : ""}`} key={photo.id}>
                    <button className="asset-card__select" type="button" aria-pressed={isSelected} aria-label={`${isSelected ? ui("取消选择", "選択解除") : ui("选择", "選択")} ${ui("照片", "写真")} ${photo.id}`} onClick={() => togglePhotoSelection(photo.id)}>
                      {isSelected && <Check size={12} weight="bold" />}
                    </button>
                    <button className="asset-card__open" type="button" onClick={() => { setSelectedPhotoId(photo.id); setInspectorTab("content"); }} aria-label={`${ui("查看照片", "写真を表示")} ${photo.id}：${photo.zh || photo.ja || photo.en}`}>
                      <span className="asset-card__image"><img src={photo.thumbSrc || photo.src} alt="" /></span>
                    </button>
                    <div className="asset-card__meta">
                      <div className="asset-card__numbers">
                        <b>#{photo.id}</b>
                        <em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photo.id))}</em>
                        <time>{photo.date || "—"}</time>
                      </div>
                      <strong>{photo.zh || photo.ja || photo.en || ui(`照片 ${photo.id}`, `写真 ${photo.id}`)}</strong>
                    </div>
                  </article>
                );
              })}
            </div>
            {!visiblePhotos.length && (
              <div className="asset-empty">
                <ImageSquare size={28} weight="light" />
                <strong>{libraryQuery ? ui("没有匹配的照片", "一致する写真がありません") : ui("资料库还没有照片", "写真がありません")}</strong>
                <span>{libraryQuery ? ui("尝试更换搜索关键词", "検索語を変更してください") : ui("拖入图片或点击右上角导入", "画像をドロップするか右上から読み込み")}</span>
              </div>
            )}
          </section>

          <aside className="asset-inspector">
            {selected ? (
              <>
                <header className="asset-inspector__preview">
                  <img src={selected.src} alt={selected.alt || selected.ja} />
                  <div className="asset-inspector__navigation">
                    <button type="button" onClick={() => selectAdjacentPhoto(-1)} disabled={visiblePhotos.length < 2} aria-label={ui("上一张照片", "前の写真")}><ArrowLeft size={14} /></button>
                    <div className="asset-inspector__numbering">
                      <span>#{selected.id}</span>
                      <b>{ui("公开", "公開")} {studioPublicNumberLabel(selectedPublicNumber)}</b>
                      {selectedVisibleIndex >= 0 && <small>{selectedVisibleIndex + 1}/{visiblePhotos.length}</small>}
                    </div>
                    <button type="button" onClick={() => selectAdjacentPhoto(1)} disabled={visiblePhotos.length < 2} aria-label={ui("下一张照片", "次の写真")}><ArrowRight size={14} /></button>
                  </div>
                </header>

                <div className="asset-inspector__bar">
                  <div className="asset-inspector__tabs" role="tablist" aria-label={ui("照片详情", "写真詳細")}>
                    {[["content", ui("编辑", "編集")], ["metadata", ui("信息", "情報")]].map(([id, label]) => (
                      <button type="button" role="tab" aria-selected={inspectorTab === id} onClick={() => setInspectorTab(id)} key={id}>{label}</button>
                    ))}
                  </div>
                  <div className="asset-inspector__quick-actions">
                    <label className={`studio-button studio-button--ghost ${uploading || metadataReading ? "is-disabled" : ""}`} title={ui("保留编号和文案，替换图片文件", "番号とテキストを保持して画像を置換")}>
                      <UploadSimple size={14} /> {replacingPhotoId === selected.id ? ui("替换中…", "置換中…") : ui("替换", "置換")}
                      <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading || metadataReading} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void replaceSelectedPhoto(file); }} />
                    </label>
                    <button className="studio-button studio-button--ghost is-danger" type="button" onClick={deletePhoto} title={ui("删除照片", "写真を削除")} aria-label={ui("删除照片", "写真を削除")}>
                      <Trash size={14} />
                    </button>
                  </div>
                </div>

                <div className="asset-inspector__body">
                  {inspectorTab === "content" && (
                    <section className="asset-inspector-panel">
                      <LanguageTabs value={editLanguage} onChange={setEditLanguage} />
                      <div className="asset-field-stack">
                        <Field label={languageField[3]} value={selected[languageField[0]] || ""} onChange={(value) => updatePhoto(languageField[0], value)} />
                        <Field label={languageField[4]} value={selected[languageField[1]] || ""} onChange={(value) => updatePhoto(languageField[1], value)} multiline rows={3} />
                        <div className="asset-location-editor">
                          <Field label={languageField[5]} value={selected[languageField[2]] || ""} onChange={(value) => updatePhoto(languageField[2], value)} placeholder={ui("例：东京 · 浅草", "例：東京・浅草")} />
                          <div className="asset-location-editor__coordinates">
                            <Field label={ui("纬度", "緯度")} type="number" value={selected.latitude ?? ""} onChange={(value) => updatePhoto("latitude", value)} placeholder="-90 ~ 90" />
                            <Field label={ui("经度", "経度")} type="number" value={selected.longitude ?? ""} onChange={(value) => updatePhoto("longitude", value)} placeholder="-180 ~ 180" />
                          </div>
                        </div>
                        <Field label={ui("替代文字", "代替テキスト")} value={selected.alt || ""} onChange={(value) => updatePhoto("alt", value)} placeholder={ui("无障碍与加载失败说明", "アクセシビリティ用")} />
                        <Field label={ui("标签", "タグ")} value={(selected.tags || []).join("，")} onChange={(value) => updatePhoto("tags", value.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean))} placeholder={ui("逗号分隔，用于搜索", "カンマ区切り")} />
                      </div>
                      <div className="asset-quick-chapter">
                        <select value={targetChapterKey} onChange={(event) => setTargetChapterKey(event.target.value)} disabled={!chapterKeys.length} aria-label={ui("目标章节", "追加先の章")}>
                          <option value="">{chapterKeys.length ? ui("选择目标章节…", "追加先の章を選択…") : ui("暂无章节", "章がありません")}</option>
                          {draft.collections.map((collection) => collection.exhibits.length ? (
                            <optgroup label={collection.titleZh?.replace(/\n/g, " ") || collection.titleJa.replace(/\n/g, " ")} key={collection.id}>
                              {collection.exhibits.map((exhibit) => <option value={chapterKey(collection.id, exhibit.id)} key={exhibit.id}>{exhibit.zh || exhibit.ja} · {exhibit.works.length}</option>)}
                            </optgroup>
                          ) : null)}
                        </select>
                        <button className="studio-button studio-button--secondary" type="button" onClick={() => placePhotoIds([selected.id])} disabled={!targetChapterKey}>
                          {ui("加入章节", "章に追加")}
                        </button>
                      </div>
                    </section>
                  )}

                  {inspectorTab === "metadata" && (
                    <section className="asset-inspector-panel asset-inspector-panel--metadata">
                      <div className="asset-metadata-grid">
                        <ReadOnlyMetadataItem label={ui("内部索引", "内部索引")} value={selected.id} />
                        <ReadOnlyMetadataItem label={ui("公开序号", "公開番号")} value={studioPublicNumberLabel(selectedPublicNumber)} />
                        <ReadOnlyMetadataItem label={ui("拍摄日期", "撮影日")} value={selected.date} />
                        <ReadOnlyMetadataItem label={ui("照片比例", "写真比率")} value={selected.shape === "wide" ? ui("宽幅", "ワイド") : selected.shape === "landscape" ? ui("横幅", "横") : selected.shape === "square" ? ui("近方形", "正方形に近い") : selected.shape === "portrait" ? ui("竖幅", "縦") : selected.shape} />
                        <ReadOnlyMetadataItem label={ui("拍摄时间", "撮影日時")} value={selected.capturedAt} wide />
                        <ReadOnlyMetadataItem label={ui("相机", "カメラ")} value={selected.camera} wide />
                        <ReadOnlyMetadataItem label={ui("等效焦距", "35mm換算")} value={selected.focal35} />
                        <ReadOnlyMetadataItem label={ui("实际焦距", "実焦点距離")} value={selected.focal} />
                        <ReadOnlyMetadataItem label={ui("光圈", "絞り")} value={selected.aperture} />
                        <ReadOnlyMetadataItem label={ui("快门", "シャッター")} value={selected.shutter} />
                        <ReadOnlyMetadataItem label="ISO" value={selected.iso} />
                        <ReadOnlyMetadataItem label={ui("原始尺寸", "元サイズ")} value={selected.dimensions} />
                        <ReadOnlyMetadataItem label={ui("纬度", "緯度")} value={selected.latitude} />
                        <ReadOnlyMetadataItem label={ui("经度", "経度")} value={selected.longitude} />
                      </div>

                      <div className="asset-metadata-actions">
                        <label className={`studio-button studio-button--ghost ${metadataReading ? "is-disabled" : ""}`}>
                          {metadataReading ? ui("读取中…", "読み取り中…") : ui("从原图补读 EXIF", "元画像からEXIF取得")}
                          <input type="file" accept="image/jpeg" hidden disabled={metadataReading || uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) refreshSelectedMetadata(file); event.target.value = ""; }} />
                        </label>
                      </div>
                    </section>
                  )}
                </div>
              </>
            ) : (
              <div className="asset-inspector-empty">
                <ImageSquare size={26} weight="light" />
                <strong>{ui("选择一张照片", "写真を選択")}</strong>
              </div>
            )}
          </aside>
        </div>

        {selectedPhotoIds.length > 0 && (
          <div className="asset-batch-dock" role="region" aria-label={ui("批量处理照片", "写真を一括処理")}>
            <div className="asset-batch-dock__count"><strong>{selectedPhotoIds.length}</strong><span>{ui("张已选", "枚選択")}</span></div>
            <select value={targetChapterKey} onChange={(event) => setTargetChapterKey(event.target.value)} disabled={!chapterKeys.length} aria-label={ui("目标章节", "追加先の章")}>
              <option value="">{ui("选择目标章节", "章を選択")}</option>
              {draft.collections.map((collection) => collection.exhibits.length ? (
                <optgroup label={collection.titleZh?.replace(/\n/g, " ") || collection.titleJa.replace(/\n/g, " ")} key={collection.id}>
                  {collection.exhibits.map((exhibit) => <option value={chapterKey(collection.id, exhibit.id)} key={exhibit.id}>{exhibit.zh || exhibit.ja} · {exhibit.works.length}</option>)}
                </optgroup>
              ) : null)}
            </select>
            <button type="button" onClick={() => { placePhotoIds(selectedPhotoIds); setSelectedPhotoIds([]); }} disabled={!targetChapterKey}>{ui("加入章节", "章に追加")}</button>
            <button className="is-danger" type="button" onClick={() => deletePhotoIds(selectedPhotoIds)}><Trash size={14} /> {ui("删除", "削除")}</button>
            <button className="asset-batch-dock__clear" type="button" onClick={() => setSelectedPhotoIds([])} aria-label={ui("取消选择", "選択解除")}><X size={15} /></button>
          </div>
        )}
      </section>
    </div>
  );
}
