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
import { getStudioExhibitType } from "../../../../shared/layouts/exhibit-layout";
import {
  EXHIBIT_WEATHER_LABELS,
  EXHIBIT_WEATHER_MODES,
  normalizeExhibitWeather,
} from "../../../../shared/seasonal-atmosphere-settings.js";
import { exhibitTypeDescriptions, exhibitTypes, relatedLayoutPresets } from "../../../config";
import { createDefaultExhibit, studioPublicNumberLabel, studioPublicNumberMap } from "../../../utils";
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
    setSelectedRelatedPhotoIds([]);
    setRelatedGroupLayout("auto");
    setRelatedEditorOpen(false);
  }, [collection.id, exhibit?.id]);

  const addExhibit = () => {
    const id = `chapter-${Date.now()}`;
    const insertIndex = exhibit ? collection.exhibits.findIndex((item) => item.id === exhibit.id) + 1 : 0;
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id);
      target.exhibits.splice(insertIndex, 0, createDefaultExhibit(id));
    });
    setSelectedExhibitId(id);
  };

  if (!exhibit) {
    return (
      <div className="studio-panel-content">
        <PanelHeading
          title={ui("还没有章节", "章がありません")}
          action={<button className="studio-button studio-button--secondary" type="button" onClick={addExhibit}><Plus size={15} /> {ui("新建章节", "章を追加")}</button>}
        />
        <div className="studio-empty">
          <Layout size={28} weight="light" />
          <p>{ui("当前分类没有章节，请先新建第一章。", "現在の作品集には章がありません。")}</p>
        </div>
      </div>
    );
  }

  const exhibitIndex = collection.exhibits.findIndex((item) => item.id === exhibit.id);
  const displayTitle = uiLanguage === "ja" ? exhibit.ja : exhibit.zh || exhibit.ja;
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

  const removeExhibit = () => {
    if (!window.confirm(ui(`删除章节“${displayTitle}”？照片仍会保留在资料库中。`, `章「${displayTitle}」を削除しますか？ 写真はライブラリに残ります。`))) return;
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
      <PanelHeading
        title={displayTitle}
        meta={`${String(exhibitIndex + 1).padStart(2, "0")} / ${String(collection.exhibits.length).padStart(2, "0")} · ${exhibit.works.length} ${ui("张", "枚")}`}
        action={
          <div className="studio-heading-action-group">
            <button className="studio-button studio-button--ghost" type="button" onClick={() => moveExhibit(-1)} disabled={exhibitIndex === 0} title={ui("上移章节", "章を上へ")} aria-label={ui("上移章节", "章を上へ")}>
              <ArrowUp size={14} />
            </button>
            <button className="studio-button studio-button--ghost" type="button" onClick={() => moveExhibit(1)} disabled={exhibitIndex === collection.exhibits.length - 1} title={ui("下移章节", "章を下へ")} aria-label={ui("下移章节", "章を下へ")}>
              <ArrowDown size={14} />
            </button>
            <button className="studio-button studio-button--ghost is-danger" type="button" onClick={removeExhibit} title={ui("删除章节", "章を削除")} aria-label={ui("删除章节", "章を削除")}>
              <Trash size={14} />
            </button>
          </div>
        }
      />

      <div className="studio-chapter-switcher">
        {collection.exhibits.map((item, index) => (
          <button className={item.id === exhibit.id ? "is-active" : ""} type="button" onClick={() => setSelectedExhibitId(item.id)} key={item.id}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <b>{uiLanguage === "ja" ? item.ja : item.zh || item.ja}</b>
            <small>{item.works.length}</small>
          </button>
        ))}
        <button className="is-add" type="button" onClick={addExhibit}>
          <Plus size={14} /> {ui("新建", "追加")}
        </button>
      </div>

      <div className="studio-stack">
        <StudioCard
          title={ui("章节信息与编排", "章の情報・レイアウト")}
          action={<LanguageTabs value={language} onChange={setLanguage} />}
        >
          <div className="studio-chapter-meta-grid">
            <Field label={ui("章节标题", "章タイトル")} value={exhibit[languageFields.title] || ""} onChange={(value) => updateExhibit(languageFields.title, value)} />
            <Field label={ui("补充说明", "補足説明")} value={exhibit[languageFields.note] || ""} onChange={(value) => updateExhibit(languageFields.note, value)} />
            <div>
              <SelectField label={ui("编排方式", "レイアウト方式")} value={getStudioExhibitType(exhibit.type)} onChange={(value) => updateExhibit("type", value)}>
                {exhibitTypes[uiLanguage].map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </SelectField>
              <p className="studio-field-note">{exhibitTypeDescriptions[uiLanguage][getStudioExhibitType(exhibit.type)]}</p>
            </div>
            <div>
              <SelectField
                label={ui("章节特殊天气", "章別の特殊天候")}
                value={normalizeExhibitWeather(exhibit.weatherEffect)}
                onChange={(value) => mutate((next) => {
                  const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
                  if (!value || value === "inherit") delete target.weatherEffect;
                  else target.weatherEffect = value;
                })}
              >
                {EXHIBIT_WEATHER_MODES.map((mode) => (
                  <option value={mode} key={mode}>
                    {uiLanguage === "ja" ? EXHIBIT_WEATHER_LABELS[mode].ja : EXHIBIT_WEATHER_LABELS[mode].zh}
                  </option>
                ))}
              </SelectField>
              <p className="studio-field-note">{ui("访客选择「节气」模式并浏览到该章节时生效", "「節気」モードでこの章を閲覧中に適用されます")}</p>
            </div>
          </div>
        </StudioCard>

        <StudioCard
          title={ui("照片顺序", "写真順序")}
          action={
            <button
              className={`studio-button studio-button--ghost ${exhibit.reverseDisplay ? "is-active" : ""}`}
              type="button"
              aria-pressed={Boolean(exhibit.reverseDisplay)}
              disabled={exhibit.works.length < 2}
              onClick={() => updateExhibit("reverseDisplay", !exhibit.reverseDisplay)}
            >
              {exhibit.reverseDisplay ? ui("倒序展示中", "逆順表示中") : ui("倒序展示", "逆順に表示")}
            </button>
          }
        >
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
                      <span>{selectedRelatedPhotoIds.includes(photoId) ? ui("已选", "選択中") : ui("分组", "組")}</span>
                    </button>
                  )}
                  <button
                    className="studio-sequence-open"
                    type="button"
                    onClick={() => openPhotoEditor(photoId)}
                    aria-label={`${ui("编辑照片", "写真を編集")} ${photoId}：${photo?.zh || photo?.ja || photo?.en || ui("未命名", "無題")}`}
                    title={ui("编辑照片信息", "写真情報を編集")}
                  >
                    <img src={photo?.thumbSrc || photo?.src} alt="" draggable="false" />
                    <span className="studio-sequence-copy">
                      <span className="studio-sequence-position">#{String(index + 1).padStart(2, "0")}</span>
                      <b>{photo?.zh || photo?.ja || photo?.en || photoId}</b>
                      <small><span>{ui("索引", "索引")} {photoId}</span><em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photoId))}</em></small>
                    </span>
                  </button>
                  <div className="studio-sequence-actions">
                    <button type="button" onClick={() => movePhoto(index, index - 1)} disabled={index === 0} aria-label={ui("向左移动", "左へ移動")}><ArrowLeft size={14} /></button>
                    <button type="button" onClick={() => movePhoto(index, index + 1)} disabled={index === exhibit.works.length - 1} aria-label={ui("向右移动", "右へ移動")}><ArrowRight size={14} /></button>
                    <button className="is-remove" type="button" onClick={() => removePhotoFromChapter(index)} aria-label={`${ui("从当前章节移除照片", "現在の章から写真を外す")} ${photoId}`} title={ui("移出本章", "章から外す")}><Trash size={14} /></button>
                  </div>
                </article>
              );
            })}
            {!exhibit.works.length && (
              <div className="studio-empty-inline">
                <ImageSquare size={22} weight="light" />
                <span>{ui("这一章还没有照片，从下方资料库点选添加。", "写真がありません。下のライブラリから追加してください。")}</span>
              </div>
            )}
          </div>

          <section className="studio-related-editor" aria-label={ui("关联影像组编辑", "関連写真セット編集")}>
            <header className="studio-related-editor__heading">
              <div>
                <h3>{ui("关联影像组", "関連写真セット")}</h3>
                <p>{ui("勾选上方 2–6 张照片，编排为一个整体组照", "上の写真を2〜6枚選択してグループ化")}</p>
              </div>
              <div className="studio-related-editor__heading-actions">
                <strong>{relatedGroups.length} {ui("组", "組")}{selectedRelatedPhotoIds.length > 0 ? ` · ${selectedRelatedPhotoIds.length} ${ui("张已选", "枚選択")}` : ""}</strong>
                <button
                  className="studio-related-editor__toggle"
                  type="button"
                  aria-expanded={relatedEditorOpen}
                  onClick={() => setRelatedEditorOpen((current) => !current)}
                >
                  <span>{relatedEditorOpen ? ui("收起版式", "閉じる") : ui("新建组 / 选版式", "レイアウトを選択")}</span>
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

            {relatedGroups.length > 0 && (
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
                    <button className="studio-related-group-card__remove" type="button" onClick={() => removeRelatedGroup(group.id)}><X size={13} /> {ui("解除", "解除")}</button>
                  </article>
                ))}
              </div>
            )}
          </section>
        </StudioCard>

        <StudioCard
          title={ui("从资料库添加", "ライブラリから追加")}
          action={
            <div className="studio-available-toolbar">
              <label className="photo-library-search studio-available-search">
                <MagnifyingGlass size={14} />
                <input value={availableQuery} onChange={(event) => setAvailableQuery(event.target.value)} placeholder={ui("搜索编号或标题", "番号・タイトル検索")} />
              </label>
              <label className="studio-filter-switch">
                <input type="checkbox" checked={showUnusedOnly} onChange={(event) => setShowUnusedOnly(event.target.checked)} />
                <span className="studio-filter-switch__track" aria-hidden="true"><i /></span>
                <span className="studio-filter-switch__copy"><b>{ui("仅未使用", "未使用のみ")}</b></span>
              </label>
            </div>
          }
        >
          <div className="studio-available-grid">
            {availablePhotos.map((photo) => {
              const usage = availableUsageMap.get(photo.id);
              const usageTitle = usage?.locations.join("\n") || "";
              return (
                <button type="button" onClick={() => addPhotoToChapter(photo.id)} key={photo.id}>
                  <div className="studio-available-thumb">
                    <img src={photo.thumbSrc || photo.src} alt="" />
                    {usage && <span className="studio-available-usage" title={usageTitle} aria-label={ui(`已在其他位置使用，共 ${usage.count} 处`, `ほかの場所で使用中、合計 ${usage.count}か所`)}>{ui("已用", "使用中")}</span>}
                  </div>
                  <span className="studio-available-copy">
                    <b>{ui("索引", "索引")} {photo.id} · {ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photo.id))}</b>
                    <small>{photo.zh || photo.ja || photo.en}</small>
                  </span>
                  <Plus size={15} />
                </button>
              );
            })}
            {!availablePhotos.length && (
              <div className="studio-empty-inline">
                <Check size={18} />
                <span>{availableQuery ? ui("没有匹配照片", "一致する写真がありません") : showUnusedOnly ? ui("没有未使用的照片", "未使用の写真がありません") : ui("资料库中的照片都已加入本章", "すべての写真が追加済みです")}</span>
              </div>
            )}
          </div>
        </StudioCard>
      </div>
    </div>
  );
}
