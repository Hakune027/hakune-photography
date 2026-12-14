import { useMemo, useState } from "react";
import { CaretDown, Layout, Plus, Trash } from "@phosphor-icons/react";
import { normalizeCollectionEntryStyle, normalizeWashiInkMode } from "../../../../shared/layouts/collection-entry-style.js";
import { chapterPhotoIds } from "../../../../content-model";
import { latestPhotoDate } from "../../../../public/photo-utils";
import { createDefaultExhibit, studioPublicNumberLabel, studioPublicNumberMap } from "../../../utils";
import { CoverPhotoPicker } from "../../covers/index.js";
import { Field, SelectField } from "../../forms/index.js";
import { LanguageTabs, PanelHeading, StatusPill, StudioCard } from "../../layout/index.js";
import { useStudioLanguage } from "../../core/index.js";
import { CollectionInkBloomSettings } from "./CollectionInkBloomSettings.jsx";

export function CollectionPanel({ draft, selectedId, mutate, setView, setSelectedExhibitId }) {
  const { language: uiLanguage, ui } = useStudioLanguage();
  const [language, setLanguage] = useState("zh");
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [washiBackPickerOpen, setWashiBackPickerOpen] = useState(false);
  const collection = draft.collections.find((item) => item.id === selectedId) || draft.collections[0];
  const update = (key, value) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id);
    if (value === undefined) delete target[key];
    else target[key] = value;
  });
  const usedPhotoIds = chapterPhotoIds(collection);
  const cover = draft.photos.find((photo) => photo.id === collection.coverPhotoId) || draft.photos[0];
  const photoMap = useMemo(() => new Map(draft.photos.map((photo) => [photo.id, photo])), [draft.photos]);
  const autoWashiBack = useMemo(() => (
    (collection.photoIds || [])
      .map((photoId) => photoMap.get(photoId))
      .find((photo) => photo && photo.id !== cover?.id) || cover
  ), [collection.photoIds, cover, photoMap]);
  const manualWashiBack = collection.washiBackPhotoId ? photoMap.get(collection.washiBackPhotoId) : null;
  const washiBackPhoto = manualWashiBack || autoWashiBack;
  const updatedDate = useMemo(() => latestPhotoDate(collection, photoMap), [collection, photoMap]);
  const publicNumberMap = useMemo(() => studioPublicNumberMap(draft), [draft.collections, draft.photos]);
  const entryStyle = normalizeCollectionEntryStyle(collection.entryStyle);
  const displayTitle = (uiLanguage === "ja" ? collection.titleJa : collection.titleZh || collection.titleJa).replace(/\n/g, " ");

  const languageFields = {
    ja: { title: "titleJa", status: "statusLabelJa", intro: "introJa" },
    zh: { title: "titleZh", status: "statusLabelZh", intro: "introZh" },
    en: { title: "titleEn", status: "statusLabelEn" },
  }[language];

  const addExhibit = () => {
    const id = `chapter-${Date.now()}`;
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id);
      target.exhibits.push(createDefaultExhibit(id));
    });
    setSelectedExhibitId(id);
    setView("chapter");
  };

  const removeCollection = () => {
    if (draft.collections.length === 1 || !window.confirm(ui(`删除分类“${displayTitle}”？照片文件不会被删除。`, `作品集「${displayTitle}」を削除しますか？ 写真ファイルは削除されません。`))) return;
    mutate((next) => {
      const fallback = next.collections.find((item) => item.id !== collection.id);
      next.collections = next.collections.filter((item) => item.id !== collection.id);
      if (next.site.defaultCollectionId === collection.id) next.site.defaultCollectionId = fallback.id;
    });
  };

  return (
    <div className="studio-panel-content studio-panel-content--collection">
      <PanelHeading
        title={displayTitle}
        meta={`${usedPhotoIds.length} ${ui("张", "枚")} · ${collection.exhibits.length} ${ui("章", "章")}`}
        action={
          <div className="studio-heading-action-group">
            <StatusPill status={collection.status} />
            <button className="studio-button studio-button--secondary" type="button" onClick={addExhibit}>
              <Plus size={15} /> {ui("新建章节", "章を追加")}
            </button>
          </div>
        }
      />

      <div className="studio-collection-bar">
        <button className="studio-collection-cover-picker-btn" type="button" onClick={() => setCoverPickerOpen(true)}>
          <span className="studio-collection-cover-picker-btn__thumb">
            {cover && <img src={cover.thumbSrc || cover.src} alt="" />}
          </span>
          <span className="studio-collection-cover-picker-btn__info">
            <small>{ui("封面照片", "カバー写真")}</small>
            <b>{cover?.zh || cover?.ja || cover?.en || ui("未命名", "名称未設定")}</b>
            <em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(cover?.id))} · {ui("索引", "索引")} {cover?.id || "—"}</em>
          </span>
          <CaretDown size={15} />
        </button>

        <div className="studio-collection-quick-controls">
          <SelectField label={ui("公开状态", "公開状態")} value={collection.status} onChange={(value) => update("status", value)}>
            <option value="published">{ui("公开", "公開")}</option>
            <option value="draft">{ui("草稿", "下書き")}</option>
          </SelectField>
          <SelectField label={ui("入口样式", "入口スタイル")} value={entryStyle} onChange={(value) => update("entryStyle", value)}>
            <option value="editorial">{ui("标准画册", "標準レイアウト")}</option>
            <option value="ink-bloom">{ui("浮世 · 墨迹显影", "浮世・墨跡現像")}</option>
            <option value="washi-veil">{ui("雁皮 · 和纸叠影", "雁皮・和紙重ね")}</option>
          </SelectField>
          <SelectField label={ui("画面密度", "写真サイズと余白")} value={collection.density} onChange={(value) => update("density", value)}>
            <option value="air">{ui("余白 · 偏小", "余白 · 小さめ")}</option>
            <option value="standard">{ui("标准", "標準")}</option>
            <option value="record">{ui("记录 · 紧凑", "記録 · コンパクト")}</option>
          </SelectField>
        </div>
      </div>

      <div className="studio-stack">
        <div className="studio-page-grid studio-page-grid--collection">
          <StudioCard
            title={ui("分类文案", "作品集テキスト")}
            action={<LanguageTabs value={language} onChange={setLanguage} />}
            className="studio-card--wide"
          >
            <div className="studio-form-grid">
              <Field
                label={ui("分类名称", "作品集名")}
                value={collection[languageFields.title] || ""}
                onChange={(value) => update(languageFields.title, value)}
                hint={ui("换行可控制标题断行", "改行で折返し調整")}
              />
              <Field
                label={ui("档案状态", "アーカイブ状態")}
                value={collection[languageFields.status] || ""}
                onChange={(value) => update(languageFields.status, value)}
              />
              <div className="studio-form-span-2">
                {languageFields.intro ? (
                  <Field
                    label={ui("照片集介绍", "作品集紹介")}
                    value={collection[languageFields.intro] || ""}
                    onChange={(value) => update(languageFields.intro, value)}
                    multiline
                    rows={3}
                  />
                ) : (
                  <p className="studio-field-note">{ui("公开页面仅显示英文标题与状态。", "公開ページでは英語タイトルと状態のみ表示されます。")}</p>
                )}
              </div>
            </div>
          </StudioCard>

          <StudioCard title={ui("标识与眉题", "識別子・アイブロウ")}>
            <div className="studio-form-grid studio-form-grid--single">
              <Field label={ui("分类标识", "作品集識別子")} value={collection.focus || ""} onChange={(value) => update("focus", value)} placeholder="STREET / MEMORY" />
              <Field label={ui("章节眉题", "章のアイブロウ")} value={collection.eyebrow} onChange={(value) => update("eyebrow", value)} />
            </div>
          </StudioCard>
        </div>

        {entryStyle === "ink-bloom" && (
          <StudioCard title={ui("浮世墨迹显影", "浮世墨跡現像")}>
            <CollectionInkBloomSettings
              value={collection.entryInkBloom}
              collection={collection}
              updatedDate={updatedDate}
              photoSrc={cover?.src || cover?.thumbSrc || ""}
              photoAlt={cover?.zh || cover?.ja || cover?.en || ""}
              onChange={(value) => update("entryInkBloom", value)}
            />
          </StudioCard>
        )}

        {entryStyle === "washi-veil" && (
          <StudioCard
            title={ui("雁皮 · 和纸叠影", "雁皮・和紙重ね")}
            action={manualWashiBack ? (
              <button
                className="studio-button studio-button--ghost"
                type="button"
                onClick={() => update("washiBackPhotoId", undefined)}
              >
                {ui("恢复自动选片", "自動選択に戻す")}
              </button>
            ) : null}
          >
            <div className="studio-collection-bar">
              <button className="studio-collection-cover-picker-btn" type="button" onClick={() => setWashiBackPickerOpen(true)}>
                <span className="studio-collection-cover-picker-btn__thumb">
                  {washiBackPhoto && <img src={washiBackPhoto.thumbSrc || washiBackPhoto.src} alt="" />}
                </span>
                <span className="studio-collection-cover-picker-btn__info">
                  <small>{manualWashiBack ? ui("和纸底片 · 已手动指定", "和紙背景写真・手動指定") : ui("和纸底片 · 当前自动配对", "和紙背景写真・自動ペア")}</small>
                  <b>{washiBackPhoto?.zh || washiBackPhoto?.ja || washiBackPhoto?.en || ui("未命名", "名称未設定")}</b>
                  <em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(washiBackPhoto?.id))} · {ui("索引", "索引")} {washiBackPhoto?.id || "—"}</em>
                </span>
                <CaretDown size={15} />
              </button>
              <div className="studio-collection-quick-controls">
                <SelectField
                  label={ui("文字配色", "文字配色")}
                  value={normalizeWashiInkMode(collection.washiInkMode)}
                  onChange={(value) => update("washiInkMode", value === "auto" ? undefined : value)}
                >
                  <option value="auto">{ui("自动感应底片明暗", "背景写真の明暗に自動適応")}</option>
                  <option value="dark">{ui("浓墨 · 深色字", "濃墨・暗色文字")}</option>
                  <option value="light">{ui("白瓷 · 浅色字", "白磁・明色文字")}</option>
                </SelectField>
              </div>
            </div>
          </StudioCard>
        )}

        <StudioCard
          title={ui("章节", "章")}
          action={
            <button className="studio-button studio-button--ghost" type="button" onClick={addExhibit}>
              <Plus size={14} /> {ui("新建章节", "章を追加")}
            </button>
          }
        >
          <div className="studio-chapter-cards">
            {collection.exhibits.map((exhibit, index) => (
              <button type="button" onClick={() => { setSelectedExhibitId(exhibit.id); setView("chapter"); }} key={exhibit.id}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <b>{uiLanguage === "ja" ? exhibit.ja : exhibit.zh || exhibit.ja}</b>
                  {exhibit.en && <small>{exhibit.en}</small>}
                </div>
                <em>{exhibit.works.length} {ui("张", "枚")}</em>
              </button>
            ))}
            {!collection.exhibits.length && (
              <div className="studio-empty-inline">
                <Layout size={20} weight="light" />
                <span>{ui("还没有章节，点击右上角新建。", "章がありません。右上から作成してください。")}</span>
              </div>
            )}
          </div>
        </StudioCard>
      </div>

      <div className="studio-danger-row">
        <button type="button" onClick={removeCollection} disabled={draft.collections.length === 1}>
          <Trash size={14} /> {ui("删除这个分类", "この作品集を削除")}
        </button>
      </div>

      {coverPickerOpen && (
        <CoverPhotoPicker
          photos={draft.photos}
          value={collection.coverPhotoId}
          publicNumberMap={publicNumberMap}
          onSelect={(photoId) => update("coverPhotoId", photoId)}
          onClose={() => setCoverPickerOpen(false)}
        />
      )}

      {washiBackPickerOpen && (
        <CoverPhotoPicker
          title={ui("选择和纸底片照片", "和紙背景写真を選択")}
          photos={draft.photos}
          value={washiBackPhoto?.id || ""}
          publicNumberMap={publicNumberMap}
          onSelect={(photoId) => update("washiBackPhotoId", photoId)}
          onClose={() => setWashiBackPickerOpen(false)}
        />
      )}
    </div>
  );
}
