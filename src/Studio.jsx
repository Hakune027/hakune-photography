import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowCounterClockwise,
  ArrowsIn,
  ArrowsOut,
  Check,
  Desktop,
  DeviceMobile,
  Eye,
  FloppyDisk,
  FolderOpen,
  Moon,
  Plus,
  SunDim,
} from "@phosphor-icons/react";
import "./studio.css";
import { chapterPhotoIds, normalizeContent } from "./content-model";
import { setDocumentFavicon } from "./site-assets";
import { SocialAdminPanel } from "./studio/modules/social/index.js";
import { previewDevices, primaryViews } from "./studio/config";
import { LoadingScreen } from "./studio/LoadingScreen";
import { ChapterPanel } from "./studio/modules/chapters/index.js";
import { CollectionPanel } from "./studio/modules/collections/index.js";
import { PhotosPanel } from "./studio/modules/photos/index.js";
import { SitePanel } from "./studio/modules/site/index.js";
import { StudioLanguageProvider } from "./studio/modules/core/index.js";
import { StatusPill } from "./studio/modules/layout/index.js";
import { clone } from "./studio/utils";
import { discardStudioUploads, loadStudioContent, saveStudioContent } from "./studio/api.js";
import {
  STUDIO_LANGUAGE_STORAGE_KEY,
  STUDIO_THEME_STORAGE_KEY,
  documentLanguage,
  normalizeThemeMode,
  readStoredChoice,
  writeStoredValue,
} from "./shared/preferences.js";

export function Studio() {
  const [uiLanguage, setUiLanguage] = useState(() => readStoredChoice(STUDIO_LANGUAGE_STORAGE_KEY, ["zh", "ja"], "zh"));
  const [uiTheme, setUiTheme] = useState(() => readStoredChoice(STUDIO_THEME_STORAGE_KEY, ["light", "dark"], "light"));
  const ui = (zh, ja) => uiLanguage === "ja" ? ja : zh;
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [view, setView] = useState("site");
  const [selectedPhotoId, setSelectedPhotoId] = useState("");
  const [selectedCollectionId, setSelectedCollectionId] = useState("");
  const [selectedExhibitId, setSelectedExhibitId] = useState("");
  const [saveState, setSaveState] = useState("saved");
  const [discarding, setDiscarding] = useState(false);
  const [photoUploadActive, setPhotoUploadActive] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(() => Date.now());
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [previewDevice, setPreviewDevice] = useState("desktop");
  const [previewScale, setPreviewScale] = useState(0.5);
  const previewRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const editorRef = useRef(null);
  const historyRef = useRef({ past: [], future: [] });
  const savedDraftRef = useRef(null);
  const pendingUploadIdsRef = useRef(new Set());
  const draftRevisionRef = useRef(0);
  const savingRef = useRef(false);
  const saveActionRef = useRef(null);
  const undoActionRef = useRef(null);
  const redoActionRef = useRef(null);
  const saveStateRef = useRef(saveState);

  const load = async () => {
    setError("");
    try {
      const content = normalizeContent(await loadStudioContent({
        fallbackMessage: ui("请确认 Studio 是通过 npm run studio 启动的。", "Studio が npm run studio で起動されているか確認してください。"),
      }));
      const collectionId = content.site.defaultCollectionId || content.collections[0]?.id || "";
      savedDraftRef.current = clone(content);
      pendingUploadIdsRef.current.clear();
      setDraft(content);
      setSelectedPhotoId(content.photos[0]?.id || "");
      setSelectedCollectionId(collectionId);
      setSelectedExhibitId(content.collections.find((item) => item.id === collectionId)?.exhibits[0]?.id || "");
      setPreviewRevision(Date.now());
      setSaveState("saved");
      historyRef.current = { past: [], future: [] };
      draftRevisionRef.current = 0;
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    writeStoredValue(STUDIO_LANGUAGE_STORAGE_KEY, uiLanguage);
    document.documentElement.lang = documentLanguage(uiLanguage);
  }, [uiLanguage]);

  useEffect(() => {
    const mode = normalizeThemeMode(uiTheme, "light");
    writeStoredValue(STUDIO_THEME_STORAGE_KEY, mode);
    document.documentElement.dataset.studioThemeMode = mode;
    document.documentElement.style.colorScheme = mode;
    return () => {
      delete document.documentElement.dataset.studioThemeMode;
      document.documentElement.style.colorScheme = "";
    };
  }, [uiTheme]);

  useEffect(() => {
    if (!draft) {
      document.title = "HAKUNE STUDIO — 编辑器";
      setDocumentFavicon("");
      return;
    }
    const customTitle = String(draft.site.browserTitle || "").trim();
    const archiveName = String(draft.site.archiveName || "HAKUNE ARCHIVE").trim();
    const publicTitle = customTitle || `${archiveName} — 写真作品集`;
    document.title = `${publicTitle} — 编辑器`;
    setDocumentFavicon(draft.site.faviconSrc);
  }, [draft?.site?.archiveName, draft?.site?.browserTitle, draft?.site?.faviconSrc]);

  const activeCollection = useMemo(() => draft?.collections.find((item) => item.id === selectedCollectionId) || draft?.collections[0], [draft, selectedCollectionId]);
  const activeExhibit = useMemo(() => activeCollection?.exhibits.find((item) => item.id === selectedExhibitId) || activeCollection?.exhibits[0], [activeCollection, selectedExhibitId]);

  useEffect(() => {
    if (!activeCollection) return;
    if (!activeCollection.exhibits.some((item) => item.id === selectedExhibitId)) setSelectedExhibitId(activeCollection.exhibits[0]?.id || "");
  }, [activeCollection?.id, activeCollection?.exhibits, selectedExhibitId]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return undefined;
    const frame = window.requestAnimationFrame(() => {
      editor.scrollTo({ top: 0, behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, selectedCollectionId, selectedExhibitId]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !previewOpen || !("ResizeObserver" in window)) return undefined;
    const updateScale = () => {
      const device = previewDevices[previewDevice];
      const availableWidth = Math.max(280, canvas.clientWidth - 32);
      const availableHeight = Math.max(420, canvas.clientHeight - 32);
      const maxScale = previewDevice === "mobile" ? 1 : 0.78;
      setPreviewScale(Math.max(0.3, Math.min(maxScale, availableWidth / device.width, availableHeight / device.height)));
    };
    const observer = new ResizeObserver(updateScale);
    observer.observe(canvas);
    updateScale();
    return () => observer.disconnect();
  }, [previewOpen, previewExpanded, previewDevice]);

  const previewFocusPhotoId = view === "photos" ? selectedPhotoId : view === "chapter" ? activeExhibit?.works[0] || null : null;
  const previewFocusCategoryId = ["collection", "chapter"].includes(view) ? activeCollection?.id : null;
  const previewCollectionId = ["collection", "chapter"].includes(view) ? activeCollection?.id : null;

  const sendPreview = useCallback(() => {
    if (!draft || !previewOpen || !previewRef.current?.contentWindow) return;
    previewRef.current.contentWindow.postMessage({ type: "hakune-preview", content: draft, focusPhotoId: previewFocusPhotoId, focusCategoryId: previewFocusCategoryId, previewCollectionId }, window.location.origin);
  }, [draft, previewOpen, previewFocusPhotoId, previewFocusCategoryId, previewCollectionId]);

  useEffect(() => {
    sendPreview();
  }, [sendPreview]);

  useEffect(() => {
    if (!previewOpen) return undefined;
    const handlePreviewReady = (event) => {
      if (event.origin !== window.location.origin || event.source !== previewRef.current?.contentWindow) return;
      if (event.data?.type === "hakune-preview-ready") sendPreview();
    };
    window.addEventListener("message", handlePreviewReady);
    return () => window.removeEventListener("message", handlePreviewReady);
  }, [previewOpen, sendPreview]);

  const mutate = (recipe) => {
    setDraft((current) => {
      const next = clone(current);
      recipe(next);
      normalizeContent(next);
      historyRef.current.past.push(current);
      if (historyRef.current.past.length > 60) historyRef.current.past.shift();
      historyRef.current.future = [];
      draftRevisionRef.current += 1;
      return next;
    });
    setSaveState("dirty");
  };

  const undo = () => {
    const previous = historyRef.current.past.pop();
    if (!previous) return;
    setDraft((current) => {
      historyRef.current.future.push(current);
      draftRevisionRef.current += 1;
      return previous;
    });
    setSaveState("dirty");
  };

  const redo = () => {
    const next = historyRef.current.future.pop();
    if (!next) return;
    setDraft((current) => {
      historyRef.current.past.push(current);
      draftRevisionRef.current += 1;
      return next;
    });
    setSaveState("dirty");
  };

  const discardAllChanges = async () => {
    if (!draft || !savedDraftRef.current || savingRef.current || discarding || photoUploadActive || saveState === "saved") return;
    if (!window.confirm(ui(
      "取消所有未保存的修改？\n\n编辑器将恢复到最近一次成功保存的内容，并删除本次保存后新上传的图片文件。此操作无法撤销。",
      "未保存の変更をすべて破棄しますか？\n\n直近に保存された内容へ戻し、保存後に新しくアップロードした画像ファイルを削除します。この操作は元に戻せません。",
    ))) return;

    setDiscarding(true);
    try {
      const pendingUploadIds = [...pendingUploadIdsRef.current];
      const cleanupResult = pendingUploadIds.length ? await discardStudioUploads(pendingUploadIds) : null;

      const restored = cleanupResult?.protectedIds?.length
        ? normalizeContent(await loadStudioContent({ cache: "no-store" }))
        : clone(savedDraftRef.current);
      savedDraftRef.current = clone(restored);
      const restoredCollection = restored.collections.find((item) => item.id === selectedCollectionId)
        || restored.collections.find((item) => item.id === restored.site.defaultCollectionId)
        || restored.collections[0];
      const restoredExhibit = restoredCollection?.exhibits.find((item) => item.id === selectedExhibitId)
        || restoredCollection?.exhibits[0];
      const restoredPhotoId = restored.photos.some((photo) => photo.id === selectedPhotoId)
        ? selectedPhotoId
        : restored.photos[0]?.id || "";

      pendingUploadIdsRef.current.clear();
      historyRef.current = { past: [], future: [] };
      draftRevisionRef.current += 1;
      setDraft(restored);
      setSelectedCollectionId(restoredCollection?.id || "");
      setSelectedExhibitId(restoredExhibit?.id || "");
      setSelectedPhotoId(restoredPhotoId);
      setPreviewRevision(Date.now());
      setSaveState("saved");
    } catch (discardError) {
      window.alert(ui(
        `取消修改失败，当前草稿已保留：${discardError.message}`,
        `変更の破棄に失敗したため、現在の下書きを保持しました：${discardError.message}`,
      ));
    } finally {
      setDiscarding(false);
    }
  };

  const save = async () => {
    if (!draft || savingRef.current || discarding || photoUploadActive) return;

    const saveRevision = draftRevisionRef.current;
    let contentToSave = normalizeContent(clone(draft));
    const pendingUploadsAtSave = new Set(pendingUploadIdsRef.current);
    savingRef.current = true;
    setSaveState("saving");

    try {
      const saveResult = await saveStudioContent(contentToSave);
      contentToSave = normalizeContent(saveResult?.content || contentToSave);
      savedDraftRef.current = clone(contentToSave);
      for (const photoId of pendingUploadsAtSave) pendingUploadIdsRef.current.delete(photoId);

      const hasNewerChanges = draftRevisionRef.current !== saveRevision;
      setSaveState(hasNewerChanges ? "dirty" : "saved");
      setPreviewRevision(Date.now());

      if (!hasNewerChanges) {
        historyRef.current = { past: [], future: [] };
        setDraft(contentToSave);
      }

      if ("BroadcastChannel" in window) {
        const channel = new BroadcastChannel("hakune-studio-content");
        channel.postMessage({ type: "saved", content: contentToSave });
        channel.close();
      }

      if (saveResult?.cleanupWarning) {
        window.alert(ui(
          `内容已经保存，但未能清理部分未使用的 WebP：${saveResult.cleanupWarning}`,
          `内容は保存されましたが、一部の未使用 WebP を削除できませんでした：${saveResult.cleanupWarning}`,
        ));
      }
    } catch (saveError) {
      setSaveState("error");
      window.alert(ui(`保存失败：${saveError.message}`, `保存に失敗しました：${saveError.message}`));
    } finally {
      savingRef.current = false;
    }
  };

  saveActionRef.current = save;
  undoActionRef.current = undo;
  redoActionRef.current = redo;
  saveStateRef.current = saveState;

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        saveActionRef.current?.();
      } else if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undoActionRef.current?.();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        redoActionRef.current?.();
      }
    };
    const handleBeforeUnload = (event) => {
      if (saveStateRef.current === "dirty" || saveStateRef.current === "error") {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  const addCollection = () => {
    const id = `collection-${Date.now()}`;
    mutate((next) => { next.collections.push({ id, status: "draft", coverPhotoId: next.photos[0]?.id || "", eyebrow: "PHOTO COLLECTION", titleJa: "新しい分類", titleZh: "新的分类", titleEn: "NEW COLLECTION", statusLabelJa: "継続更新", statusLabelZh: "持续更新", statusLabelEn: "ONGOING ARCHIVE", focus: "", introJa: "この分類に収めた写真の記録。", introZh: "收录在这个分类中的影像记录。", density: "standard", photoIds: [], exhibits: [] }); });
    setSelectedCollectionId(id);
    setSelectedExhibitId("");
    setView("collection");
  };

  const selectCollection = (collectionId, nextView = "collection") => {
    const collection = draft.collections.find((item) => item.id === collectionId);
    setSelectedCollectionId(collectionId);
    setSelectedExhibitId(collection?.exhibits[0]?.id || "");
    setView(nextView);
  };

  if (!draft) {
    return (
      <StudioLanguageProvider language={uiLanguage}>
        <LoadingScreen error={error} onRetry={load} ui={ui} />
      </StudioLanguageProvider>
    );
  }

  const viewLabels = uiLanguage === "ja"
    ? { site: "サイト設定", collection: "作品集設定", chapter: "章の編集", photos: "写真ライブラリ", social: "リアクション管理" }
    : { site: "网站设置", collection: "分类设置", chapter: "章节编排", photos: "照片资料库", social: "互动管理" };
  const studioViewKey = view === "collection"
    ? `${view}-${activeCollection.id}`
    : view === "chapter"
      ? `${view}-${activeExhibit?.id || "empty"}`
      : view;

  return (
    <StudioLanguageProvider language={uiLanguage}>
    <div className="studio-shell" data-ui-language={uiLanguage} data-theme={uiTheme}>
      <aside className="studio-sidebar">
        <div className="studio-brand"><span>HAKUNE</span><small>CONTENT STUDIO</small></div>
        <nav className="studio-primary-nav" aria-label={ui("Studio 功能", "Studio 機能")}>
          {primaryViews.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "is-active" : ""} type="button" onClick={() => setView(item.id)} key={item.id}><Icon size={18} weight="thin" /><span>{uiLanguage === "ja" ? item.labelJa : item.labelZh}</span></button>; })}
        </nav>

        <div className="studio-tree-heading"><span>COLLECTIONS</span><button type="button" onClick={addCollection} aria-label={ui("新建分类", "作品集を追加")}><Plus size={15} /></button></div>
        <div className="studio-collection-tree">
          {draft.collections.map((collection) => {
            const isActive = collection.id === activeCollection.id;
            const cover = draft.photos.find((photo) => photo.id === collection.coverPhotoId) || draft.photos[0];
            return (
              <section className={isActive ? "is-active" : ""} key={collection.id}>
                <button className="studio-tree-collection" type="button" onClick={() => selectCollection(collection.id)}>
                  <img src={cover?.thumbSrc || cover?.src} alt="" /><span><b>{(uiLanguage === "ja" ? collection.titleJa : collection.titleZh || collection.titleJa).replace(/\n/g, " ")}</b><small>{chapterPhotoIds(collection).length} {ui("张使用", "枚使用")} · {collection.exhibits.length} {ui("章", "章")}</small></span><StatusPill status={collection.status} />
                </button>
                {isActive && (
                  <div className="studio-tree-children">
                    <button className={view === "collection" ? "is-current" : ""} type="button" onClick={() => setView("collection")}><FolderOpen size={14} /> {ui("分类概览", "作品集概要")}</button>
                    {collection.exhibits.map((exhibit, index) => <button className={view === "chapter" && exhibit.id === activeExhibit?.id ? "is-current" : ""} type="button" onClick={() => { setSelectedExhibitId(exhibit.id); setView("chapter"); }} key={exhibit.id}><span>{String(index + 1).padStart(2, "0")}</span>{uiLanguage === "ja" ? exhibit.ja : exhibit.zh || exhibit.ja}<small>{exhibit.works.length}</small></button>)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
        <div className="studio-sidebar__footer"><span>LOCAL ONLY</span><small>Ctrl+S {ui("保存", "保存")} · Ctrl+Z {ui("撤销", "元に戻す")}</small></div>
      </aside>

      <main className="studio-main">
        <header className="studio-topbar">
          <div className="studio-breadcrumb"><span>HAKUNE STUDIO</span><i>/</i><b>{viewLabels[view]}</b>{["collection", "chapter"].includes(view) && <><i>/</i><em>{(uiLanguage === "ja" ? activeCollection.titleJa : activeCollection.titleZh || activeCollection.titleJa).replace(/\n/g, " ")}</em></>}</div>
          <div className="studio-topbar__actions">
            <div className="studio-ui-language-switch" role="group" aria-label={ui("编辑器界面语言", "エディター表示言語")}>
              <span>UI</span>
              <button type="button" aria-pressed={uiLanguage === "zh"} onClick={() => setUiLanguage("zh")}>中文</button>
              <i>/</i>
              <button type="button" aria-pressed={uiLanguage === "ja"} onClick={() => setUiLanguage("ja")}>日本語</button>
            </div>
            <div className="studio-ui-theme-switch" role="group" aria-label={ui("编辑器显示模式", "エディター表示モード")}>
              <span>THEME</span>
              <button type="button" aria-pressed={uiTheme === "light"} onClick={() => setUiTheme("light")}><SunDim size={14} /><em>{ui("浅色", "ライト")}</em></button>
              <i>/</i>
              <button type="button" aria-pressed={uiTheme === "dark"} onClick={() => setUiTheme("dark")}><Moon size={14} /><em>{ui("暗色", "ダーク")}</em></button>
            </div>
            <div className="studio-history-actions"><button type="button" onClick={undo} disabled={!historyRef.current.past.length} title={ui("撤销 Ctrl+Z", "元に戻す Ctrl+Z")} aria-label={ui("撤销", "元に戻す")}><ArrowLeft size={15} /></button><button type="button" onClick={redo} disabled={!historyRef.current.future.length} title={ui("重做 Ctrl+Shift+Z", "やり直す Ctrl+Shift+Z")} aria-label={ui("重做", "やり直す")}><ArrowRight size={15} /></button><button type="button" onClick={discardAllChanges} disabled={saveState === "saved" || saveState === "saving" || discarding || photoUploadActive} title={ui("取消所有修改", "すべての変更を破棄")} aria-label={ui("取消所有修改", "すべての変更を破棄")}><ArrowCounterClockwise size={15} /></button></div>
            <span className={`studio-save-state is-${saveState}`}>{saveState === "saved" && <Check size={14} />}{saveState === "dirty" ? ui("尚未保存", "未保存") : saveState === "saving" ? ui("保存中…", "保存中…") : saveState === "error" ? ui("保存失败", "保存失敗") : ui("已保存", "保存済み")}</span>
            <button className={`studio-button studio-button--ghost ${previewOpen ? "is-active" : ""}`} type="button" onClick={() => setPreviewOpen((value) => !value)}><Eye size={16} /> {previewOpen ? ui("关闭预览", "プレビューを閉じる") : ui("打开预览", "プレビューを開く")}</button>
            <a className="studio-button studio-button--ghost" href="/" target="_blank" rel="noreferrer"><ArrowsOut size={16} /> {ui("打开网站", "サイトを開く")}</a>
            <button className="studio-button studio-button--primary" type="button" onClick={save} disabled={saveState === "saving" || saveState === "saved" || discarding || photoUploadActive}><FloppyDisk size={16} /> {ui("保存", "保存")}</button>
          </div>
        </header>

        <div className={`studio-workspace ${previewOpen ? "is-preview-open" : ""} ${previewExpanded ? "is-preview-expanded" : ""}`}>
          <section className="studio-editor" ref={editorRef}>
            <div className="studio-view-stage" key={studioViewKey}>
              {view === "site" && <SitePanel draft={draft} mutate={mutate} />}
              {view === "collection" && <CollectionPanel draft={draft} selectedId={activeCollection.id} mutate={mutate} setView={setView} setSelectedExhibitId={setSelectedExhibitId} />}
              {view === "chapter" && <ChapterPanel draft={draft} selectedCollectionId={activeCollection.id} selectedExhibitId={activeExhibit?.id || ""} setSelectedExhibitId={setSelectedExhibitId} setSelectedPhotoId={setSelectedPhotoId} setView={setView} mutate={mutate} />}
              {view === "photos" && <PhotosPanel draft={draft} selectedPhotoId={selectedPhotoId} setSelectedPhotoId={setSelectedPhotoId} mutate={mutate} onPhotoUploaded={(photoId) => pendingUploadIdsRef.current.add(photoId)} onUploadStateChange={setPhotoUploadActive} />}
              {view === "social" && <SocialAdminPanel draft={draft} language={uiLanguage} ui={ui} />}
            </div>
          </section>

          {previewOpen && <aside className="studio-preview">
            <header><div className="studio-preview__meta"><span>LIVE PREVIEW</span><small>{uiLanguage === "ja" ? previewDevices[previewDevice].labelJa : previewDevices[previewDevice].labelZh} · {Math.round(previewScale * 100)}%</small></div><div className="studio-preview__controls"><div className="studio-device-switcher" role="group" aria-label={ui("预览设备", "プレビュー端末")}><button type="button" aria-pressed={previewDevice === "desktop"} onClick={() => setPreviewDevice("desktop")}><Desktop size={15} /><span>{ui("桌面", "デスクトップ")}</span></button><button type="button" aria-pressed={previewDevice === "mobile"} onClick={() => setPreviewDevice("mobile")}><DeviceMobile size={15} /><span>{ui("手机", "モバイル")}</span></button></div><button type="button" onClick={() => setPreviewExpanded((value) => !value)}>{previewExpanded ? <ArrowsIn size={16} /> : <ArrowsOut size={16} />}<span>{previewExpanded ? ui("恢复", "元に戻す") : ui("放大", "拡大")}</span></button></div></header>
            <div className="studio-preview__canvas" ref={previewCanvasRef}><div className={`studio-preview__stage is-${previewDevice}`} style={{ width: `${previewDevices[previewDevice].width * previewScale}px`, height: `${previewDevices[previewDevice].height * previewScale}px`, "--preview-scale": previewScale }}><iframe key={`${previewRevision}-${previewDevice}`} ref={previewRef} title={ui("网站实时预览", "サイトのライブプレビュー")} style={{ width: `${previewDevices[previewDevice].width}px`, height: `${previewDevices[previewDevice].height}px` }} src={`/?studioPreview=1&revision=${previewRevision}`} onLoad={() => previewRef.current?.contentWindow?.postMessage({ type: "hakune-preview", content: draft, focusPhotoId: previewFocusPhotoId, focusCategoryId: previewFocusCategoryId, previewCollectionId }, window.location.origin)} /></div></div>
          </aside>}
        </div>
      </main>
    </div>
    </StudioLanguageProvider>
  );
}
