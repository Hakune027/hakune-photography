import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ImageSquare, MagnifyingGlass, Trash, UploadSimple, X } from "@phosphor-icons/react";
import { chapterPhotoIds } from "../../../../content-model";
import { inputDate, prepareStudioPhotoFile, readPhotoMetadataFromFile } from "../../../lib/media/index.js";
import { uploadStudioPhoto } from "../../../api.js";
import { photoReplacementPatch } from "../photo-replacement.js";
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
      `删除${label}？

这些照片会从资料库、所有分类和章节中移除。章节本身会保留。保存后，Studio 导入时生成且不再被使用的 WebP 与缩略图也会自动清理；你电脑上的原始照片不会删除。`,
      `${label}を削除しますか？

写真はライブラリ、すべての作品集と章から取り除かれます。章自体は残ります。保存後、Studio が生成した未使用の WebP とサムネイルも自動的に削除されます。PC 上の元画像は削除されません。`,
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
        for (const key of ["date", "capturedAt", "camera", "focal35", "focal", "aperture", "shutter", "iso", "dimensions", "shape", "latitude", "longitude"]) {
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
    ja: ["ja", "descriptionJa", "locationJa", ui("日文标题", "日本語タイトル"), ui("日文描述", "日本語説明"), ui("日文地点名称", "日本語の撮影場所")],
    zh: ["zh", "descriptionZh", "locationZh", ui("中文标题", "中国語タイトル"), ui("中文描述", "中国語説明"), ui("中文地点名称", "中国語の撮影場所")],
    en: ["en", "descriptionEn", "locationEn", ui("英文标题", "英語タイトル"), ui("英文描述", "英語説明"), ui("英文地点名称", "英語の撮影場所")],
  }[editLanguage];


  return (
    <div className="studio-panel-content studio-photo-panel">
      <PanelHeading
        eyebrow="PHOTO LIBRARY"
        title={ui("照片资料库", "写真ライブラリ")}
        description={ui("统一浏览和编辑全部照片。资料库不属于任何分类，每个章节都可以直接使用这里的任意照片。", "すべての写真を一元的に閲覧・編集します。ライブラリは特定の作品集に属さず、どの章からでも使用できます。")}
        action={
          <div className="photo-library-actions">
            <label className={`studio-button studio-button--secondary ${uploading ? "is-disabled" : ""}`}>
              <UploadSimple size={17} /> {uploading ? ui("正在处理…", "処理中…") : ui("导入照片", "写真を読み込む")}
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={uploading} onChange={(event) => { const selectedFiles = [...event.target.files]; event.target.value = ""; void uploadFiles(selectedFiles); }} />
            </label>
          </div>
        }
      />

      <section className="asset-library" onDragOver={(event) => { event.preventDefault(); setDragActive(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragActive(false); }} onDrop={(event) => { event.preventDefault(); setDragActive(false); uploadFiles([...event.dataTransfer.files]); }}>
        <header className="asset-commandbar">
          <div className="asset-library-heading">
            <span>ALL PHOTOS</span>
            <strong>{ui("全部照片", "すべての写真")}</strong>
            <b>{draft.photos.length}</b>
          </div>

          <div className="asset-commandbar__tools">
            <label className="asset-search"><MagnifyingGlass size={16} /><input value={libraryQuery} onChange={(event) => setLibraryQuery(event.target.value)} placeholder={ui("搜索索引、公开编号、标题、描述、标签…", "索引・公開番号・タイトル・説明・タグを検索…")} />{libraryQuery && <button type="button" onClick={() => setLibraryQuery("")} aria-label={ui("清空搜索", "検索をクリア")}><X size={13} /></button>}</label>
            <select className="asset-sort" value={sortMode} onChange={(event) => setSortMode(event.target.value)} aria-label={ui("照片排序", "写真の並び順")}>
              <option value="newest">{ui("拍摄时间 · 新到旧", "撮影日時 · 新しい順")}</option>
              <option value="oldest">{ui("拍摄时间 · 旧到新", "撮影日時 · 古い順")}</option>
              <option value="import-newest">{ui("导入时间 · 新到旧", "読み込み日時 · 新しい順")}</option>
              <option value="import-oldest">{ui("导入时间 · 旧到新", "読み込み日時 · 古い順")}</option>
              <option value="public-number">{ui("公开编号顺序", "公開番号順")}</option>
              <option value="id">{ui("内部索引顺序", "内部索引順")}</option>
              <option value="title">{ui("标题顺序", "タイトル順")}</option>
            </select>
            <div className="asset-density" role="group" aria-label={ui("网格密度", "グリッド密度")}>
              <button type="button" aria-pressed={gridDensity === "comfortable"} onClick={() => setGridDensity("comfortable")}>{ui("大图", "大")}</button>
              <button type="button" aria-pressed={gridDensity === "compact"} onClick={() => setGridDensity("compact")}>{ui("紧凑", "コンパクト")}</button>
            </div>
          </div>
        </header>

        <div className="asset-summarybar">
          <div><span>{ui("照片总数", "写真総数")}</span><b>{draft.photos.length}</b></div>
          <p>{visiblePhotos.length} {ui("张结果", "件")} {selectedPhotoIds.length ? ui(` · 已选 ${selectedPhotoIds.length} 张`, ` · ${selectedPhotoIds.length}枚選択`) : ""}</p>
          <button type="button" onClick={toggleVisibleSelection} disabled={!visiblePhotos.length}>{allVisibleSelected ? ui("取消全选", "全選択を解除") : ui("全选结果", "結果をすべて選択")}</button>
        </div>

        <div className={`asset-workspace ${dragActive ? "is-dragging" : ""}`}>
          <section className="asset-browser">
            {dragActive && <div className="asset-drop-overlay"><UploadSimple size={30} weight="thin" /><strong>{ui("松开以导入照片", "ドロップして写真を読み込む")}</strong><span>{ui("照片会加入资料库，并可在任意章节中使用", "写真はライブラリに追加され、どの章でも使用できます")}</span></div>}
            <div className={`asset-grid is-${gridDensity}`}>
              {visiblePhotos.map((photo) => {
                const isSelected = selectedPhotoIds.includes(photo.id);
                return (
                  <article className={`asset-card ${photo.id === selected?.id ? "is-active" : ""} ${isSelected ? "is-selected" : ""}`} key={photo.id}>
                    <button className="asset-card__select" type="button" aria-pressed={isSelected} aria-label={`${isSelected ? ui("取消选择", "選択解除") : ui("选择", "選択")} ${ui("照片", "写真")} ${photo.id}`} onClick={() => togglePhotoSelection(photo.id)}>
                      {isSelected && <Check size={13} weight="bold" />}
                    </button>
                    <button className="asset-card__open" type="button" onClick={() => { setSelectedPhotoId(photo.id); setInspectorTab("content"); }} aria-label={`${ui("查看照片", "写真を表示")} ${photo.id}：${photo.zh || photo.ja || photo.en}`}>
                      <span className="asset-card__image"><img src={photo.thumbSrc || photo.src} alt="" /></span>
                    </button>
                    <div className="asset-card__meta">
                      <div className="asset-card__numbers">
                        <b>{ui("索引", "索引")} {photo.id}</b>
                        <em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photo.id))}</em>
                        <time>{photo.date || "—"}</time>
                      </div>
                      <strong>{photo.zh || photo.ja || photo.en || ui(`照片 ${photo.id}`, `写真 ${photo.id}`)}</strong>
                    </div>
                  </article>
                );
              })}
            </div>
            {!visiblePhotos.length && <div className="asset-empty"><ImageSquare size={32} weight="thin" /><strong>{libraryQuery ? ui("没有匹配的照片", "一致する写真がありません") : ui("资料库还没有照片", "ライブラリに写真がありません")}</strong><span>{libraryQuery ? ui("尝试修改搜索关键词。", "検索語を変更してください。") : ui("可以拖入图片，或点击右上角导入照片。", "画像をドロップするか、右上から写真を読み込めます。")}</span></div>}
          </section>

          <aside className="asset-inspector">
            {selected ? (
              <>
                <header className="asset-inspector__preview">
                  <img src={selected.src} alt={selected.alt || selected.ja} />
                  <div className="asset-inspector__navigation">
                    <button type="button" onClick={() => selectAdjacentPhoto(-1)} disabled={visiblePhotos.length < 2} aria-label={ui("上一张照片", "前の写真")}><ArrowLeft size={15} /></button>
                    <div className="asset-inspector__numbering">
                      <span>{ui("索引", "索引")} {selected.id}</span>
                      <b>{ui("公开", "公開")} {studioPublicNumberLabel(selectedPublicNumber)}</b>
                      {selectedVisibleIndex >= 0 && <small>{selectedVisibleIndex + 1} / {visiblePhotos.length}</small>}
                    </div>
                    <button type="button" onClick={() => selectAdjacentPhoto(1)} disabled={visiblePhotos.length < 2} aria-label={ui("下一张照片", "次の写真")}><ArrowRight size={15} /></button>
                  </div>
                </header>

                <div className="asset-inspector__heading">
                  <div><span>SELECTED PHOTO</span><h2>{selected.zh || selected.ja || selected.en || ui(`照片 ${selected.id}`, `写真 ${selected.id}`)}</h2></div>
                  <div className="asset-inspector__heading-meta">
                    <div className="asset-inspector__number-badges" aria-label={ui("照片编号", "写真番号")}>
                      <span>{ui("索引", "索引")} <b>{selected.id}</b></span>
                      <span>{ui("公开", "公開")} <b>{studioPublicNumberLabel(selectedPublicNumber)}</b></span>
                    </div>
                  </div>
                </div>

                <div className="asset-inspector__tabs" role="tablist" aria-label={ui("照片详情", "写真詳細")}>
                  {[["content", ui("内容", "内容")], ["metadata", ui("信息", "情報")]].map(([id, label]) => <button type="button" role="tab" aria-selected={inspectorTab === id} onClick={() => setInspectorTab(id)} key={id}>{label}</button>)}
                </div>

                <div className="asset-inspector__body">
                  <div className="asset-metadata-refresh">
                    <div><strong>{ui("替换照片文件", "写真ファイルを置き換える")}</strong><p>{ui("保留编号、文案和全部引用，更新图片与拍摄信息。支持撤销，保存后生效。", "番号・テキスト・すべての参照を保持し、画像と撮影情報を更新します。元に戻すことができ、保存後に反映されます。")}</p></div>
                    <label className={`studio-button studio-button--secondary ${uploading || metadataReading ? "is-disabled" : ""}`}>
                      <UploadSimple size={17} /> {replacingPhotoId === selected.id ? ui("正在替换…", "置き換え中…") : ui("替换照片", "写真を置き換える")}
                      <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading || metadataReading} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void replaceSelectedPhoto(file); }} />
                    </label>
                  </div>
                  {inspectorTab === "content" && (
                    <section className="asset-inspector-panel">
                      <LanguageTabs value={editLanguage} onChange={setEditLanguage} />
                      <div className="asset-field-stack">
                        <Field label={languageField[3]} value={selected[languageField[0]] || ""} onChange={(value) => updatePhoto(languageField[0], value)} />
                        <Field label={languageField[4]} value={selected[languageField[1]] || ""} onChange={(value) => updatePhoto(languageField[1], value)} multiline hint={ui("可以留空；公开页面不会显示空描述。", "空欄にできます。公開ページでは空の説明は表示されません。")} />
                        <section className="asset-location-editor">
                          <div className="asset-location-editor__heading">
                            <span>PHOTO LOCATION</span>
                            <strong>{ui("灯箱地图位置", "ライトボックスの地図位置")}</strong>
                            <p>{ui("JPEG 中带有 GPS 时会自动读取，也可以手动填写。经纬度完整时，公开灯箱会显示地图。", "JPEGにGPSが含まれる場合は自動取得します。手入力も可能です。緯度・経度が揃うと公開ライトボックスに地図を表示します。")}</p>
                          </div>
                          <Field label={languageField[5]} value={selected[languageField[2]] || ""} onChange={(value) => updatePhoto(languageField[2], value)} hint={ui("例如：东京 · 浅草", "例：東京・浅草")} />
                          <div className="asset-location-editor__coordinates">
                            <Field label={ui("纬度", "緯度")} type="number" value={selected.latitude ?? ""} onChange={(value) => updatePhoto("latitude", value)} hint="-90 ～ 90" />
                            <Field label={ui("经度", "経度")} type="number" value={selected.longitude ?? ""} onChange={(value) => updatePhoto("longitude", value)} hint="-180 ～ 180" />
                          </div>
                        </section>
                        <Field label={ui("替代文字", "代替テキスト")} value={selected.alt || ""} onChange={(value) => updatePhoto("alt", value)} multiline hint={ui("用于无障碍阅读和图片无法加载时的说明。", "アクセシビリティと画像が表示できない場合の説明に使用します。")} />
                        <Field label={ui("标签", "タグ")} value={(selected.tags || []).join("，")} onChange={(value) => updatePhoto("tags", value.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean))} hint={ui("使用逗号分隔，仅用于资料库搜索。", "カンマ区切り。ライブラリ検索にのみ使用します。")} />
                      </div>
                      <div className="asset-quick-chapter">
                        <div><span>CHAPTER ACTION</span><strong>{ui("加入任意作品集的章节", "任意の作品集の章へ追加")}</strong></div>
                        <label className="asset-target-select"><span>{ui("目标章节", "追加先の章")}</span><select value={targetChapterKey} onChange={(event) => setTargetChapterKey(event.target.value)} disabled={!chapterKeys.length}><option value="">{chapterKeys.length ? ui("选择章节", "章を選択") : ui("还没有可用章节", "利用可能な章がありません")}</option>{draft.collections.map((collection) => collection.exhibits.length ? <optgroup label={collection.titleJa.replace(/\n/g, " ")} key={collection.id}>{collection.exhibits.map((exhibit) => <option value={chapterKey(collection.id, exhibit.id)} key={exhibit.id}>{exhibit.ja} · {exhibit.works.length} {ui("张", "枚")}</option>)}</optgroup> : null)}</select></label>
                        <div className="asset-placement-actions">
                          <button type="button" onClick={() => placePhotoIds([selected.id])} disabled={!targetChapterKey}>{ui("加入章节", "章に追加")}</button>
                        </div>
                      </div>
                    </section>
                  )}


                  {inspectorTab === "metadata" && (
                    <section className="asset-inspector-panel asset-inspector-panel--metadata">
                      <div className="asset-readonly-notice">
                        <span>READ ONLY</span>
                        <div><strong>{ui("照片文件信息", "写真ファイル情報")}</strong><p>{ui("这些数据来自图片文件或导入时记录，只用于查看，不能在编辑器中修改。", "画像ファイルまたは読み込み時に記録された情報です。閲覧専用で、エディターからは変更できません。")}</p></div>
                      </div>

                      <div className="asset-metadata-refresh">
                        <div><strong>{ui("已有照片显示“未读取”？", "既存写真が「未取得」と表示されますか？")}</strong><p>{ui("旧版本导入时没有保存 EXIF。重新选择这张照片的原始 JPEG，即可补回参数，不会替换当前图片。", "旧バージョンではEXIFが保存されていません。元のJPEGを選び直すと、現在の画像を置き換えずに情報を補完できます。")}</p></div>
                        <label className={`studio-button studio-button--secondary ${metadataReading ? "is-disabled" : ""}`}>
                          {metadataReading ? ui("正在读取…", "読み取り中…") : ui("从原图读取信息", "元画像から情報を取得")}
                          <input type="file" accept="image/jpeg" hidden disabled={metadataReading || uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) refreshSelectedMetadata(file); event.target.value = ""; }} />
                        </label>
                      </div>

                      <div className="asset-metadata-grid">
                        <ReadOnlyMetadataItem label={ui("内部索引", "内部索引")} value={selected.id} />
                        <ReadOnlyMetadataItem label={ui("公开序号", "公開番号")} value={studioPublicNumberLabel(selectedPublicNumber)} />
                        <ReadOnlyMetadataItem label={ui("拍摄日期", "撮影日")} value={selected.date} />
                        <ReadOnlyMetadataItem label={ui("照片比例", "写真比率")} value={selected.shape === "wide" ? ui("宽幅", "ワイド") : selected.shape === "landscape" ? ui("横幅", "横") : selected.shape === "square" ? ui("近方形", "正方形に近い") : selected.shape === "portrait" ? ui("竖幅", "縦") : selected.shape} />
                        <ReadOnlyMetadataItem label={ui("拍摄时间", "撮影日時")} value={selected.capturedAt} wide />
                        <ReadOnlyMetadataItem label={ui("相机记录", "カメラ記録")} value={selected.camera} wide />
                        <ReadOnlyMetadataItem label={ui("等效焦距", "35mm換算焦点距離")} value={selected.focal35} />
                        <ReadOnlyMetadataItem label={ui("实际焦距", "実焦点距離")} value={selected.focal} />
                        <ReadOnlyMetadataItem label={ui("光圈", "絞り")} value={selected.aperture} />
                        <ReadOnlyMetadataItem label={ui("快门", "シャッター")} value={selected.shutter} />
                        <ReadOnlyMetadataItem label="ISO" value={selected.iso} />
                        <ReadOnlyMetadataItem label={ui("原始尺寸", "元サイズ")} value={selected.dimensions} />
                        <ReadOnlyMetadataItem label={ui("GPS 纬度", "GPS 緯度")} value={selected.latitude} />
                        <ReadOnlyMetadataItem label={ui("GPS 经度", "GPS 経度")} value={selected.longitude} />
                      </div>

                      <section className="asset-delete-zone is-deletable">
                        <div><span>DELETE RECORD</span><strong>{ui("从编辑器删除照片", "エディターから写真を削除")}</strong><p>{ui("会从资料库、全部作品集和章节中移除。保存后，未再被引用的 Studio WebP 与缩略图会自动清理；电脑上的原始照片不受影响。", "ライブラリ、すべての作品集と章から削除します。保存後、参照されなくなった Studio WebP とサムネイルは自動的に削除され、PC 上の元画像には影響しません。")}</p></div>
                        <button type="button" onClick={deletePhoto}><Trash size={15} /> {ui("删除", "削除")}</button>
                      </section>
                    </section>
                  )}
                </div>
              </>
            ) : (
              <div className="asset-inspector-empty"><ImageSquare size={30} weight="thin" /><strong>{ui("选择一张照片", "写真を選択")}</strong><span>{ui("标题、描述和拍摄信息会显示在这里。", "タイトル、説明、撮影情報がここに表示されます。")}</span></div>
            )}
          </aside>
        </div>

        {selectedPhotoIds.length > 0 && (
          <div className="asset-batch-dock" role="region" aria-label={ui("批量处理照片", "写真を一括処理")}>
            <div className="asset-batch-dock__count"><strong>{selectedPhotoIds.length}</strong><span>{ui("张已选", "枚選択")}</span></div>
            <label><span>{ui("目标章节", "追加先の章")}</span><select value={targetChapterKey} onChange={(event) => setTargetChapterKey(event.target.value)} disabled={!chapterKeys.length}><option value="">{ui("选择章节", "章を選択")}</option>{draft.collections.map((collection) => collection.exhibits.length ? <optgroup label={collection.titleJa.replace(/\n/g, " ")} key={collection.id}>{collection.exhibits.map((exhibit) => <option value={chapterKey(collection.id, exhibit.id)} key={exhibit.id}>{exhibit.ja} · {exhibit.works.length} {ui("张", "枚")}</option>)}</optgroup> : null)}</select></label>
            <button type="button" onClick={() => { placePhotoIds(selectedPhotoIds); setSelectedPhotoIds([]); }} disabled={!targetChapterKey}>{ui("加入章节", "章に追加")}</button>
            <button className="is-danger" type="button" onClick={() => deletePhotoIds(selectedPhotoIds)}><Trash size={14} /> {ui("批量删除", "一括削除")}</button>
            <button className="asset-batch-dock__clear" type="button" onClick={() => setSelectedPhotoIds([])} aria-label={ui("取消选择", "選択解除")}><X size={16} /></button>
          </div>
        )}
      </section>
    </div>
  );
}
