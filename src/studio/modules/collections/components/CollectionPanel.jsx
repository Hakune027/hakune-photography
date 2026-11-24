import { useMemo, useState } from "react";
import { CaretDown, Layout, Plus, Trash } from "@phosphor-icons/react";
import { normalizeCollectionEntryStyle } from "../../../../collection-entry-style.js";
import { chapterPhotoIds } from "../../../../content-model";
import { latestPhotoDate } from "../../../../public/photo-utils";
import { studioPublicNumberLabel, studioPublicNumberMap } from "../../../utils";
import { CoverPhotoPicker } from "../../covers/index.js";
import { Field, SelectField } from "../../forms/index.js";
import { LanguageTabs, PanelHeading, StatusPill, StudioCard } from "../../layout/index.js";
import { useStudioLanguage } from "../../core/index.js";
import { CollectionInkBloomSettings } from "./CollectionInkBloomSettings.jsx";

export function CollectionPanel({ draft, selectedId, mutate, setView, setSelectedExhibitId }) {
  const { ui } = useStudioLanguage();
  const [language, setLanguage] = useState("zh");
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const collection = draft.collections.find((item) => item.id === selectedId) || draft.collections[0];
  const update = (key, value) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id);
    target[key] = value;
  });
  const usedPhotoIds = chapterPhotoIds(collection);
  const placements = collection.exhibits.reduce((total, exhibit) => total + exhibit.works.length, 0);
  const cover = draft.photos.find((photo) => photo.id === collection.coverPhotoId) || draft.photos[0];
  const photoMap = useMemo(() => new Map(draft.photos.map((photo) => [photo.id, photo])), [draft.photos]);
  const updatedDate = useMemo(() => latestPhotoDate(collection, photoMap), [collection, photoMap]);
  const publicNumberMap = useMemo(() => studioPublicNumberMap(draft), [draft.collections, draft.photos]);
  const entryStyle = normalizeCollectionEntryStyle(collection.entryStyle);

  const languageFields = {
    ja: { title: "titleJa", status: "statusLabelJa", intro: "introJa" },
    zh: { title: "titleZh", status: "statusLabelZh", intro: "introZh" },
    en: { title: "titleEn", status: "statusLabelEn" },
  }[language];

  const addExhibit = () => {
    const id = `chapter-${Date.now()}`;
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id);
      target.exhibits.push({ id, type: "auto", ja: "新しい章", zh: "新的章节", en: "NEW CHAPTER", works: [], mark: "square", noteJa: "", noteZh: "", noteEn: "" });
    });
    setSelectedExhibitId(id);
    setView("chapter");
  };

  const removeCollection = () => {
    if (draft.collections.length === 1 || !window.confirm(ui(`删除分类“${collection.titleJa}”？照片文件不会被删除。`, `作品集「${collection.titleJa}」を削除しますか？ 写真ファイルは削除されません。`))) return;
    mutate((next) => {
      const fallback = next.collections.find((item) => item.id !== collection.id);
      next.collections = next.collections.filter((item) => item.id !== collection.id);
      if (next.site.defaultCollectionId === collection.id) next.site.defaultCollectionId = fallback.id;
    });
  };


  return (
    <div className="studio-panel-content">
      <PanelHeading eyebrow="COLLECTION" title={collection.titleJa.replace(/\n/g, " ")} description={ui("分类只负责页面信息和章节结构；所有章节都从同一个全局照片资料库取图。", "作品集ではページ情報と章構成を管理します。すべての章は共通の写真ライブラリから写真を使用します。")} action={<StatusPill status={collection.status} />} />

      <div className="studio-collection-hero">
        <div className="studio-collection-cover">
          <img src={cover?.src || cover?.thumbSrc} alt="" />
          <div className="studio-collection-cover__control">
            <span>{ui("封面照片", "カバー写真")}</span>
            <button className="studio-collection-cover__button" type="button" onClick={() => setCoverPickerOpen(true)}>
              <span><b>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(cover?.id))} · {ui("索引", "索引")} {cover?.id || "—"}</b><small>{cover?.zh || cover?.ja || cover?.en || ui("未命名", "名称未設定")}</small></span>
              <CaretDown size={14} />
            </button>
          </div>
        </div>
        <div className="studio-collection-summary"><span>COLLECTION</span><h2>{collection.titleJa.replace(/\n/g, " ")}</h2><p>{collection.titleEn}</p><dl><div><dt>USED PHOTOS</dt><dd>{usedPhotoIds.length}</dd></div><div><dt>CHAPTERS</dt><dd>{collection.exhibits.length}</dd></div><div><dt>PLACEMENTS</dt><dd>{placements}</dd></div></dl></div>
      </div>

      <div className="studio-page-grid studio-page-grid--collection">
        <StudioCard eyebrow="PUBLISH" title={ui("发布与版式", "公開とレイアウト")} description={ui("这里只保留会直接影响公开页面的设置。", "公開ページに直接影響する設定だけをまとめています。")}>
          <div className="studio-form-grid studio-form-grid--single">
            <SelectField label={ui("公开状态", "公開状態")} value={collection.status} onChange={(value) => update("status", value)}><option value="published">{ui("公开", "公開")}</option><option value="draft">{ui("草稿", "下書き")}</option></SelectField>
            <SelectField label={ui("主页入口样式", "ホーム入口スタイル")} value={entryStyle} onChange={(value) => update("entryStyle", value)}><option value="editorial">{ui("标准画册 · 推荐", "標準レイアウト · 推奨")}</option><option value="ink-bloom">{ui("浮世 · 墨迹显影", "浮世・墨跡現像")}</option></SelectField>
            <SelectField label={ui("照片尺寸与留白", "写真サイズと余白")} value={collection.density} onChange={(value) => update("density", value)}><option value="air">{ui("余白 · 图片更小", "余白 · 写真を小さく")}</option><option value="standard">{ui("标准 · 推荐", "標準 · 推奨")}</option><option value="record">{ui("记录 · 更紧凑", "記録 · より密に")}</option></SelectField>
            <Field label={ui("分类标识", "作品集識別子")} value={collection.focus || ""} onChange={(value) => update("focus", value)} hint={ui("例如 STREET / MEMORY", "例：STREET / MEMORY")} />
            <Field label={ui("章节眉题", "章のアイブロウ")} value={collection.eyebrow} onChange={(value) => update("eyebrow", value)} />
          </div>
        </StudioCard>

        <StudioCard eyebrow="COPY" title={ui("分类文字", "作品集テキスト")} description={ui("一次只编辑一种语言。", "一度に1つの言語を編集します。")} className="studio-card--wide">
          <LanguageTabs value={language} onChange={setLanguage} />
          <div className="studio-form-grid studio-form-grid--single studio-form-grid--comfortable">
            <Field label={ui("分类名称", "作品集名")} value={collection[languageFields.title] || ""} onChange={(value) => update(languageFields.title, value)} hint={ui("换行可控制公开页面标题断行", "改行で公開ページのタイトル折返しを調整できます")} />
            <Field label={ui("档案状态", "アーカイブ状態")} value={collection[languageFields.status] || ""} onChange={(value) => update(languageFields.status, value)} />
            {languageFields.intro ? <Field label={ui("照片集介绍", "作品集紹介")} value={collection[languageFields.intro] || ""} onChange={(value) => update(languageFields.intro, value)} multiline /> : <p className="studio-field-note">{ui("当前公开页面没有单独的英文介绍字段；英文标题与状态会继续显示。", "現在の公開ページには英語紹介の専用欄がありません。英語タイトルと状態は引き続き表示されます。")}</p>}
          </div>
        </StudioCard>

        {entryStyle === "ink-bloom" && (
          <StudioCard eyebrow="ENTRY STYLE" title={ui("画集入口 · 浮世墨迹显影", "作品集入口 · 浮世墨跡現像")} description={ui("画集名称、英文标题与更新信息映射为左侧浮水印，照片集介绍映射为右侧墨迹诗句，不再在下方重复显示。", "作品集名・英語タイトル・更新情報は左側の透かし、作品集紹介は右側の墨跡詩句に反映され、下部に重複表示されません。")} className="studio-card--full-span">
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

        <StudioCard eyebrow="CHAPTERS" title={ui("章节", "章")} description={ui("点击某一章后进入独立编排界面。", "章を選ぶと専用の編集画面に移動します。")} className="studio-card--full-span" action={<button className="studio-button studio-button--secondary" type="button" onClick={addExhibit}><Plus size={16} /> {ui("新建章节", "章を追加")}</button>}>
          <div className="studio-chapter-cards">
            {collection.exhibits.map((exhibit, index) => (
              <button type="button" onClick={() => { setSelectedExhibitId(exhibit.id); setView("chapter"); }} key={exhibit.id}>
                <span>{String(index + 1).padStart(2, "0")}</span><div><b>{exhibit.ja}</b><small>{exhibit.en}</small></div><em>{exhibit.works.length} {ui("张", "枚")}</em>
              </button>
            ))}
            {!collection.exhibits.length && <div className="studio-empty-inline"><Layout size={24} weight="thin" /><span>{ui("还没有章节，先建立第一章。", "章がありません。最初の章を作成してください。")}</span></div>}
          </div>
        </StudioCard>
      </div>

      <div className="studio-danger-row"><button type="button" onClick={removeCollection} disabled={draft.collections.length === 1}><Trash size={15} /> {ui("删除这个分类", "この作品集を削除")}</button></div>
      {coverPickerOpen && <CoverPhotoPicker photos={draft.photos} value={collection.coverPhotoId} publicNumberMap={publicNumberMap} onSelect={(photoId) => update("coverPhotoId", photoId)} onClose={() => setCoverPickerOpen(false)} />}
    </div>
  );
}
