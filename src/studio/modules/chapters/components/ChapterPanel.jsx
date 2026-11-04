import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CaretDown,
  Check,
  ImageSquare,
  Layout,
  MagnifyingGlass,
  Plus,
  Trash,
  X,
} from "@phosphor-icons/react";
import { getStudioExhibitType } from "../../../../exhibit-layout";
import { exhibitTypeDescriptions, exhibitTypes, relatedLayoutPresets } from "../../../config";
import { studioPublicNumberLabel, studioPublicNumberMap } from "../../../utils";
import { Field, SelectField } from "../../forms/index.js";
import { LanguageTabs, PanelHeading, StudioCard } from "../../layout/index.js";
import { useStudioLanguage } from "../../core/index.js";
import { RelatedLayoutPreview } from "./RelatedLayoutPreview.jsx";

export function ChapterPanel({ draft, selectedCollectionId, selectedExhibitId, setSelectedExhibitId, setSelectedPhotoId, setView, mutate }) {
  const { language: uiLanguage, ui } = useStudioLanguage();
  const [language, setLanguage] = useState("zh");
  const [availableQuery, setAvailableQuery] = useState("");
  const [showUnusedOnly, setShowUnusedOnly] = useState(true);
  const [dragPhotoIndex, setDragPhotoIndex] = useState(null);
  const [selectedRelatedPhotoIds, setSelectedRelatedPhotoIds] = useState([]);
  const [relatedGroupLayout, setRelatedGroupLayout] = useState("auto");
  const [relatedEditorOpen, setRelatedEditorOpen] = useState(false);
  const collection = draft.collections.find((item) => item.id === selectedCollectionId) || draft.collections[0];
  const exhibit = collection.exhibits.find((item) => item.id === selectedExhibitId) || collection.exhibits[0];

  useEffect(() => {
    if (!collection.exhibits.length) return;
    if (!collection.exhibits.some((item) => item.id === selectedExhibitId)) setSelectedExhibitId(collection.exhibits[0].id);
  }, [collection.id, collection.exhibits, selectedExhibitId, setSelectedExhibitId]);

  useEffect(() => {
    setSelectedRelatedPhotoIds([]);
    setRelatedGroupLayout("auto");
    setRelatedEditorOpen(false);
  }, [collection.id, exhibit?.id]);

  if (!exhibit) return <div className="studio-panel-content"><PanelHeading eyebrow="CHAPTER" title={ui("还没有章节", "章がありません")} description={ui("在当前分类中建立第一章，再开始编排照片。", "現在の作品集に最初の章を作成してから、写真の配置を始めてください。")} /><div className="studio-empty"><Layout size={34} weight="thin" /><p>{ui("当前分类没有章节。", "現在の作品集には章がありません。")}</p></div></div>;

  const exhibitIndex = collection.exhibits.findIndex((item) => item.id === exhibit.id);
  const updateExhibit = (key, value) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
    target[key] = value;
  });
  const languageFields = {
    ja: { title: "ja", note: "noteJa" },
    zh: { title: "zh", note: "noteZh" },
    en: { title: "en", note: "noteEn" },
  }[language];

  const publicNumberMap = useMemo(() => studioPublicNumberMap(draft), [draft.collections, draft.photos]);
  const availableUsageMap = useMemo(() => {
    const usageMap = new Map();
    const addUsage = (photoId, label) => {
      if (!photoId) return;
      const current = usageMap.get(photoId) || { count: 0, locations: [] };
      current.count += 1;
      current.locations.push(label);
      usageMap.set(photoId, current);
    };

    for (const item of draft.collections || []) {
      const collectionTitle = item.titleZh || item.titleJa || item.titleEn || item.id;
      if (item.coverPhotoId) addUsage(item.coverPhotoId, `${collectionTitle} / ${ui("封面", "カバー")}`);
      for (const chapter of item.exhibits || []) {
        if (item.id === collection.id && chapter.id === exhibit.id) continue;
        const chapterTitle = chapter.zh || chapter.ja || chapter.en || chapter.id;
        for (const photoId of new Set(chapter.works || [])) addUsage(photoId, `${collectionTitle} / ${chapterTitle}`);
      }
    }
    return usageMap;
  }, [draft.collections, collection.id, exhibit.id, uiLanguage]);

  const moveExhibit = (direction) => mutate((next) => {
    const list = next.collections.find((item) => item.id === collection.id).exhibits;
    const from = list.findIndex((item) => item.id === exhibit.id);
    const to = from + direction;
    if (to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
  });

  const addExhibit = () => {
    const id = `chapter-${Date.now()}`;
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id);
      target.exhibits.splice(exhibitIndex + 1, 0, { id, type: "auto", ja: "新しい章", zh: "新的章节", en: "NEW CHAPTER", works: [], mark: "square", noteJa: "", noteZh: "", noteEn: "" });
    });
    setSelectedExhibitId(id);
  };

  const removeExhibit = () => {
    if (!window.confirm(ui(`删除章节“${exhibit.ja}”？照片仍会保留在全局资料库，可继续用于其他章节。`, `章「${exhibit.ja}」を削除しますか？ 写真は共通ライブラリに残り、ほかの章でも引き続き使用できます。`))) return;
    const fallback = collection.exhibits[exhibitIndex + 1] || collection.exhibits[exhibitIndex - 1];
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id);
      target.exhibits = target.exhibits.filter((item) => item.id !== exhibit.id);
    });
    setSelectedExhibitId(fallback?.id || "");
  };

  const reorderPhotos = (nextWorks) => {
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
      target.works = nextWorks;
      for (const group of target.photoGroups || []) {
        group.photoIds.sort((left, right) => nextWorks.indexOf(left) - nextWorks.indexOf(right));
      }
    });
  };

  const movePhoto = (from, to) => {
    if (to < 0 || to >= exhibit.works.length || from === to) return;
    const nextWorks = [...exhibit.works];
    const [moved] = nextWorks.splice(from, 1);
    nextWorks.splice(to, 0, moved);
    reorderPhotos(nextWorks);
  };

  const availablePhotos = draft.photos
    .filter((photo) => !exhibit.works.includes(photo.id))
    .filter((photo) => !showUnusedOnly || !availableUsageMap.has(photo.id))
    .filter((photo) => {
      const query = availableQuery.trim().toLocaleLowerCase();
      return !query || [photo.id, photo.ja, photo.zh, photo.en, ...(photo.tags || [])].some((value) => String(value || "").toLocaleLowerCase().includes(query));
    });

  const addPhotoToChapter = (photoId) => mutate((next) => {
    const targetCollection = next.collections.find((item) => item.id === collection.id);
    const targetExhibit = targetCollection.exhibits.find((item) => item.id === exhibit.id);
    targetExhibit.works = [...new Set([...targetExhibit.works, photoId])];
  });

  const openPhotoEditor = (photoId) => {
    setSelectedPhotoId(photoId);
    setView("photos");
  };

  const removePhotoFromChapter = (photoIndex) => {
    const removedPhotoId = exhibit.works[photoIndex];
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
      target.works = target.works.filter((_, itemIndex) => itemIndex !== photoIndex);
    });
    setSelectedRelatedPhotoIds((current) => current.filter((photoId) => photoId !== removedPhotoId));
  };

  const relatedGroups = Array.isArray(exhibit.photoGroups) ? exhibit.photoGroups : [];
  const relatedPhotoGroupMap = new Map();
  relatedGroups.forEach((group, groupIndex) => {
    for (const photoId of group.photoIds || []) relatedPhotoGroupMap.set(photoId, groupIndex);
  });

  const toggleRelatedPhoto = (photoId) => {
    if (relatedPhotoGroupMap.has(photoId)) return;
    if (!selectedRelatedPhotoIds.includes(photoId)) setRelatedEditorOpen(true);
    setSelectedRelatedPhotoIds((current) => {
      if (current.includes(photoId)) return current.filter((item) => item !== photoId);
      if (current.length >= 6) {
        window.alert(ui("每个关联组最多包含 6 张照片。", "1つの関連セットには最大6枚まで追加できます。"));
        return current;
      }
      return [...current, photoId];
    });
  };

  const createRelatedGroup = () => {
    const orderedPhotoIds = exhibit.works.filter((photoId) => selectedRelatedPhotoIds.includes(photoId) && !relatedPhotoGroupMap.has(photoId));
    if (orderedPhotoIds.length < 2 || orderedPhotoIds.length > 6) return;
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
      const groups = Array.isArray(target.photoGroups) ? target.photoGroups : [];
      target.photoGroups = [...groups, {
        id: `related-${Date.now()}`,
        layout: relatedGroupLayout,
        photoIds: orderedPhotoIds,
      }];
    });
    setSelectedRelatedPhotoIds([]);
  };

  const updateRelatedGroupLayout = (groupId, layout) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
    const group = (target.photoGroups || []).find((item) => item.id === groupId);
    if (group) group.layout = layout;
  });

  const removeRelatedGroup = (groupId) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
    const remaining = (target.photoGroups || []).filter((item) => item.id !== groupId);
    if (remaining.length) target.photoGroups = remaining;
    else delete target.photoGroups;
  });

  const relatedLayoutPresetsForUi = relatedLayoutPresets[uiLanguage];
  const relatedLayoutOptions = relatedLayoutPresetsForUi.map(({ id, label }) => [id, label]);


  return (
    <div className="studio-panel-content studio-panel-content--chapter">
      <PanelHeading eyebrow={`CHAPTER ${String(exhibitIndex + 1).padStart(2, "0")}`} title={exhibit.ja} description={`${collection.titleJa.replace(/\n/g, " ")} · ${exhibit.works.length} ${ui("张照片", "枚の写真")}`} />


      <div className="studio-chapter-switcher">
        {collection.exhibits.map((item, index) => <button className={item.id === exhibit.id ? "is-active" : ""} type="button" onClick={() => setSelectedExhibitId(item.id)} key={item.id}><span>{String(index + 1).padStart(2, "0")}</span><b>{item.ja}</b><small>{item.works.length}</small></button>)}
        <button className="is-add" type="button" onClick={addExhibit}><Plus size={15} /> {ui("新建", "追加")}</button>
      </div>

      <div className="studio-page-grid studio-page-grid--chapter">
        <StudioCard eyebrow="STRUCTURE" title={ui("章节设置", "章の設定")} description={ui("编排策略与章节顺序。", "レイアウト方法と章の順序を設定します。")}>
          <div className="studio-form-grid studio-form-grid--single">
            <SelectField label={ui("编排方式", "レイアウト方式")} value={getStudioExhibitType(exhibit.type)} onChange={(value) => updateExhibit("type", value)}>{exhibitTypes[uiLanguage].map(([value, label]) => <option value={value} key={value}>{label}</option>)}</SelectField>
            <p className="studio-field-note">{exhibitTypeDescriptions[uiLanguage][getStudioExhibitType(exhibit.type)]}</p>
          </div>
          <div className="studio-inline-buttons"><button type="button" onClick={() => moveExhibit(-1)} disabled={exhibitIndex === 0}><ArrowUp size={14} /> {ui("上移章节", "章を上へ")}</button><button type="button" onClick={() => moveExhibit(1)} disabled={exhibitIndex === collection.exhibits.length - 1}><ArrowDown size={14} /> {ui("下移章节", "章を下へ")}</button><button className="is-danger" type="button" onClick={removeExhibit}><Trash size={14} /> {ui("删除", "削除")}</button></div>
        </StudioCard>

        <StudioCard eyebrow="COPY" title={ui("章节文字", "章のテキスト")} description={ui("一次编辑一种语言。", "一度に1つの言語を編集します。")} className="studio-card--wide">
          <LanguageTabs value={language} onChange={setLanguage} />
          <div className="studio-form-grid studio-form-grid--single studio-form-grid--comfortable">
            <Field label={ui("章节标题", "章タイトル")} value={exhibit[languageFields.title] || ""} onChange={(value) => updateExhibit(languageFields.title, value)} />
            <Field label={ui("补充说明", "補足説明")} value={exhibit[languageFields.note] || ""} onChange={(value) => updateExhibit(languageFields.note, value)} />
          </div>
        </StudioCard>
      </div>

      <StudioCard eyebrow="SEQUENCE" title={ui("当前照片顺序", "現在の写真順序")} description={ui("拖动卡片或用左右按钮调整原始顺序；倒序仅影响本章展示。", "ドラッグや左右ボタンで元の順序を調整します。逆順表示はこの章にのみ適用されます。")} action={<button type="button" aria-pressed={Boolean(exhibit.reverseDisplay)} disabled={exhibit.works.length < 2} onClick={() => updateExhibit("reverseDisplay", !exhibit.reverseDisplay)}>{exhibit.reverseDisplay ? ui("恢复正序显示", "通常順に戻す") : ui("倒序显示", "逆順に表示")}</button>} className="studio-card--full">
        <div className="studio-sequence-list">
          {exhibit.works.map((photoId, index) => {
            const photo = draft.photos.find((item) => item.id === photoId);
            return (
              <article
                className={`${selectedRelatedPhotoIds.includes(photoId) ? "is-related-selected" : ""}${relatedPhotoGroupMap.has(photoId) ? " is-related-grouped" : ""}`.trim()}
                draggable
                onDragStart={(event) => {
                  if (event.target.closest(".studio-sequence-group-toggle")) {
                    event.preventDefault();
                    return;
                  }
                  setDragPhotoIndex(index);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => { movePhoto(dragPhotoIndex, index); setDragPhotoIndex(null); }}
                key={`${photoId}-${index}`}
              >
                {relatedPhotoGroupMap.has(photoId) ? (
                  <span className="studio-sequence-group-state">{ui("组", "組")} {String(relatedPhotoGroupMap.get(photoId) + 1).padStart(2, "0")}</span>
                ) : (
                  <button
                    className="studio-sequence-group-toggle"
                    type="button"
                    aria-pressed={selectedRelatedPhotoIds.includes(photoId)}
                    onClick={() => toggleRelatedPhoto(photoId)}
                    title={selectedRelatedPhotoIds.includes(photoId) ? ui("取消关联组选择", "関連セットの選択を解除") : ui("选入关联影像组", "関連写真セットに選択")}
                  >
                    {selectedRelatedPhotoIds.includes(photoId) && <Check size={11} weight="bold" />}
                    <span>{selectedRelatedPhotoIds.includes(photoId) ? ui("已选", "選択中") : ui("选择", "選択")}</span>
                  </button>
                )}
                <button
                  className="studio-sequence-open"
                  type="button"
                  onClick={() => openPhotoEditor(photoId)}
                  aria-label={`${ui("编辑照片", "写真を編集")} ${photoId}：${photo?.zh || photo?.ja || photo?.en || ui("未命名", "無題")}`}
                  title={ui("打开照片信息编辑", "写真情報を編集")}
                >
                  <img src={photo?.thumbSrc || photo?.src} alt="" draggable="false" />
                  <span className="studio-sequence-copy">
                    <span className="studio-sequence-position">{ui("章内", "章内")} {String(index + 1).padStart(2, "0")}</span>
                    <b>{photo?.zh || photo?.ja || photo?.en || photoId}</b>
                    <small><span>{ui("索引", "索引")} {photoId}</span><em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photoId))}</em></small>
                  </span>
                </button>
                <div className="studio-sequence-actions">
                  <button type="button" onClick={() => movePhoto(index, index - 1)} disabled={index === 0} aria-label={ui("向左移动", "左へ移動")}><ArrowLeft size={14} /></button>
                  <button type="button" onClick={() => movePhoto(index, index + 1)} disabled={index === exhibit.works.length - 1} aria-label={ui("向右移动", "右へ移動")}><ArrowRight size={14} /></button>
                  <button className="is-remove" type="button" onClick={() => removePhotoFromChapter(index)} aria-label={`${ui("从当前章节移除照片", "現在の章から写真を外す")} ${photoId}`} title={ui("从当前章节移除", "現在の章から外す")}><Trash size={14} /></button>
                </div>
              </article>
            );
          })}
          {!exhibit.works.length && <div className="studio-empty-inline"><ImageSquare size={25} weight="thin" /><span>{ui("这一章还没有照片，从下方资料中添加。", "この章にはまだ写真がありません。下のライブラリから追加してください。")}</span></div>}
        </div>

        <section className="studio-related-editor" aria-label={ui("关联影像组编辑", "関連写真セット編集")}>
          <header className="studio-related-editor__heading">
            <div>
              <span>RELATED SETS</span>
              <h3>{ui("关联影像组", "関連写真セット")}</h3>
              <p>{ui("在上方选择 2–6 张尚未分组的照片，再建立一个整体编排。每张照片只能属于一个关联组。", "上で未グループの写真を2〜6枚選び、ひとつのまとまりとして配置します。各写真は1つのセットにのみ所属できます。")}</p>
            </div>
            <div className="studio-related-editor__heading-actions">
              <strong>{relatedGroups.length} {ui("组", "組")}{selectedRelatedPhotoIds.length > 0 ? ` · ${selectedRelatedPhotoIds.length} ${ui("张已选", "枚選択")}` : ""}</strong>
              <button
                className="studio-related-editor__toggle"
                type="button"
                aria-expanded={relatedEditorOpen}
                onClick={() => setRelatedEditorOpen((current) => !current)}
              >
                <span>{relatedEditorOpen ? ui("收起预设", "プリセットを閉じる") : ui("选择版式", "レイアウトを選択")}</span>
                <CaretDown size={13} />
              </button>
            </div>
          </header>

          <div className={`studio-related-editor__collapse${relatedEditorOpen ? " is-open" : ""}`}>
            <div className="studio-related-editor__collapse-inner">
              <div className="studio-related-editor__create">
                <div className="studio-related-editor__create-head">
                  <div className="studio-related-editor__selection">
                    <b>{selectedRelatedPhotoIds.length}</b>
                    <span>{ui("张已选择", "枚選択中")}</span>
                    {selectedRelatedPhotoIds.length > 0 && <button type="button" onClick={() => setSelectedRelatedPhotoIds([])}>{ui("清除", "クリア")}</button>}
                  </div>
                  <button className="studio-related-editor__create-button" type="button" onClick={createRelatedGroup} disabled={selectedRelatedPhotoIds.length < 2 || selectedRelatedPhotoIds.length > 6}>
                    <Plus size={14} /> {ui("建立关联组", "関連セットを作成")}
                  </button>
                </div>
                <div className="studio-related-preset-picker" role="radiogroup" aria-label={ui("组内版式", "セット内レイアウト")}>
                  {relatedLayoutPresetsForUi.map((preset) => (
                    <button
                      className={relatedGroupLayout === preset.id ? "is-active" : ""}
                      type="button"
                      role="radio"
                      aria-checked={relatedGroupLayout === preset.id}
                      onClick={() => setRelatedGroupLayout(preset.id)}
                      key={preset.id}
                    >
                      <RelatedLayoutPreview layout={preset.id} />
                      <span><b>{preset.label}</b><small>{preset.hint}</small></span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {relatedGroups.length > 0 ? (
            <div className="studio-related-groups">
              {relatedGroups.map((group, groupIndex) => (
                <article className="studio-related-group-card" key={group.id}>
                  <div className="studio-related-group-card__number"><span>{ui("组", "組")}</span><b>{String(groupIndex + 1).padStart(2, "0")}</b></div>
                  <div className="studio-related-group-card__photos">
                    {(group.photoIds || []).map((photoId) => {
                      const photo = draft.photos.find((item) => item.id === photoId);
                      return <img src={photo?.thumbSrc || photo?.src} alt="" title={photo?.zh || photo?.ja || photoId} key={photoId} />;
                    })}
                  </div>
                  <div className="studio-related-group-card__layout">
                    <RelatedLayoutPreview layout={group.layout || "auto"} />
                    <label>
                      <span>{ui("版式", "レイアウト")}</span>
                      <select value={group.layout || "auto"} onChange={(event) => updateRelatedGroupLayout(group.id, event.target.value)}>
                        {relatedLayoutOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                      </select>
                    </label>
                  </div>
                  <button className="studio-related-group-card__remove" type="button" onClick={() => removeRelatedGroup(group.id)}><X size={13} /> {ui("解除分组", "セット解除")}</button>
                </article>
              ))}
            </div>
          ) : (
            <div className="studio-related-editor__empty">{ui("当前章节还没有关联影像组。", "現在の章には関連写真セットがありません。")}</div>
          )}
        </section>
      </StudioCard>

      <StudioCard eyebrow="AVAILABLE" title={ui("全局照片资料库", "共通写真ライブラリ")} description={ui("每个章节都访问同一份照片资料库；照片无需归属任何分类即可直接加入。", "すべての章は同じ写真ライブラリを参照します。写真は特定の作品集に属していなくても追加できます。")} className="studio-card--full">
        <div className="studio-available-toolbar">
          <label className="photo-library-search studio-available-search"><MagnifyingGlass size={15} /><input value={availableQuery} onChange={(event) => setAvailableQuery(event.target.value)} placeholder={ui("搜索编号、标题或标签", "番号・タイトル・タグを検索")} /></label>
          <label className="studio-filter-switch">
            <input type="checkbox" checked={showUnusedOnly} onChange={(event) => setShowUnusedOnly(event.target.checked)} />
            <span className="studio-filter-switch__track" aria-hidden="true"><i /></span>
            <span className="studio-filter-switch__copy"><b>{ui("仅显示未使用", "未使用のみ表示")}</b><small>{showUnusedOnly ? ui("已开启", "オン") : ui("已关闭", "オフ")}</small></span>
          </label>
        </div>
        <div className="studio-available-grid">
          {availablePhotos.map((photo) => {
            const usage = availableUsageMap.get(photo.id);
            const usageTitle = usage?.locations.join("\n") || "";
            return (
              <button type="button" onClick={() => addPhotoToChapter(photo.id)} key={photo.id}>
                <div className="studio-available-thumb">
                  <img src={photo.thumbSrc || photo.src} alt="" />
                  {usage && <span className="studio-available-usage" title={usageTitle} aria-label={ui(`已在其他位置使用，共 ${usage.count} 处`, `ほかの場所で使用中、合計 ${usage.count}か所`)}>{ui("已使用", "使用中")}</span>}
                </div>
                <span className="studio-available-copy"><b>{ui("索引", "索引")} {photo.id} · {ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photo.id))}</b><small>{photo.zh || photo.ja || photo.en}</small></span>
                <Plus size={15} />
              </button>
            );
          })}
          {!availablePhotos.length && <div className="studio-empty-inline"><Check size={22} /><span>{availableQuery ? ui("没有匹配照片", "一致する写真がありません") : showUnusedOnly ? ui("没有未使用的可用照片", "未使用の写真がありません") : ui("资料库中的照片都已加入本章", "ライブラリの写真はすべてこの章に追加済みです")}</span></div>}
        </div>
      </StudioCard>
    </div>
  );
}
