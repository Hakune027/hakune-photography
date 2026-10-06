import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { localizedName } from "../../../photo-utils";
import { chapterAnchorId } from "../utils/collection-model.js";

export function ChapterNavigation({ collection, language }) {
  const [activeExhibitId, setActiveExhibitId] = useState(collection.exhibits[0]?.id || "");
  const chapterScrollLockRef = useRef(null);
  const chapterScrollFrameRef = useRef(null);
  const chapterScrollFallbackRef = useRef(null);
  const chapterNavListRef = useRef(null);

  useEffect(() => {
    chapterScrollLockRef.current = null;
    setActiveExhibitId(collection.exhibits[0]?.id || "");
  }, [collection.id, collection.exhibits]);

  const chapterOffset = () => window.innerWidth <= 640 ? 112 : 96;

  const alignChapterAnchor = (exhibitId, behavior = "auto") => {
    const target = document.getElementById(chapterAnchorId(collection.id, exhibitId));
    if (!target) return false;
    target.scrollIntoView({ block: "start", inline: "nearest", behavior });
    return true;
  };

  useEffect(() => {
    if (collection.exhibits.length < 2) return undefined;

    const getAnchors = () => collection.exhibits
      .map((exhibit) => document.getElementById(chapterAnchorId(collection.id, exhibit.id)))
      .filter(Boolean);

    const syncActiveExhibit = () => {
      const anchors = getAnchors();
      if (!anchors.length) return;

      const activationLine = chapterOffset() + 12;
      let activeAnchor = anchors[0];

      for (const anchor of anchors) {
        if (anchor.getBoundingClientRect().top <= activationLine) activeAnchor = anchor;
        else break;
      }

      const nextId = activeAnchor.dataset.exhibitId;
      if (nextId) setActiveExhibitId((current) => current === nextId ? current : nextId);
    };

    const handleViewportChange = () => {
      if (chapterScrollFrameRef.current !== null) return;
      chapterScrollFrameRef.current = window.requestAnimationFrame(() => {
        chapterScrollFrameRef.current = null;
        if (!chapterScrollLockRef.current) syncActiveExhibit();
      });
    };

    const finishManualScroll = () => {
      const lockedId = chapterScrollLockRef.current;
      if (!lockedId) return;
      setActiveExhibitId(lockedId);
      chapterScrollLockRef.current = null;
      if (chapterScrollFallbackRef.current !== null) {
        window.clearTimeout(chapterScrollFallbackRef.current);
        chapterScrollFallbackRef.current = null;
      }
      syncActiveExhibit();
    };

    syncActiveExhibit();
    window.addEventListener("scroll", handleViewportChange, { passive: true });
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scrollend", finishManualScroll);

    return () => {
      window.removeEventListener("scroll", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scrollend", finishManualScroll);
      if (chapterScrollFrameRef.current !== null) window.cancelAnimationFrame(chapterScrollFrameRef.current);
      if (chapterScrollFallbackRef.current !== null) window.clearTimeout(chapterScrollFallbackRef.current);
    };
  }, [collection.id, collection.exhibits]);

  const scrollToExhibit = (exhibitId) => {
    if (!document.getElementById(chapterAnchorId(collection.id, exhibitId))) return;

    if (chapterScrollFallbackRef.current !== null) window.clearTimeout(chapterScrollFallbackRef.current);
    chapterScrollLockRef.current = exhibitId;
    setActiveExhibitId(exhibitId);

    window.requestAnimationFrame(() => alignChapterAnchor(exhibitId, "smooth"));

    chapterScrollFallbackRef.current = window.setTimeout(() => {
      if (chapterScrollLockRef.current === exhibitId) chapterScrollLockRef.current = null;
      chapterScrollFallbackRef.current = null;
    }, 1200);
  };

  useLayoutEffect(() => {
    if (!activeExhibitId || window.innerWidth > 640) return;

    const list = chapterNavListRef.current;
    const activeButton = Array.from(list?.querySelectorAll("[data-exhibit-nav-id]") || [])
      .find((button) => button.dataset.exhibitNavId === activeExhibitId);
    if (!list || !activeButton) return;

    const listRect = list.getBoundingClientRect();
    const buttonRect = activeButton.getBoundingClientRect();
    const preferredAnchor = listRect.width * 0.36;
    const buttonAnchor = (buttonRect.left - listRect.left) + (buttonRect.width / 2);
    const targetLeft = list.scrollLeft + buttonAnchor - preferredAnchor;
    const maximumLeft = Math.max(0, list.scrollWidth - list.clientWidth);
    const nextLeft = Math.min(maximumLeft, Math.max(0, targetLeft));
    if (Math.abs(nextLeft - list.scrollLeft) < 1) return;

    list.scrollLeft = nextLeft;
  }, [activeExhibitId, collection.id]);

  if (collection.exhibits.length < 2) return null;

  return (
    <nav className="chapter-nav" aria-label={language === "zh" ? "子分类导航" : "小分類ナビゲーション"}>
      <span>{language === "zh" ? "章节" : "章"}</span>
      <ol ref={chapterNavListRef}>
        {collection.exhibits.map((exhibit, index) => (
          <li key={exhibit.id}>
            <button
              data-ui-sound="select"
              type="button"
              aria-current={activeExhibitId === exhibit.id ? "true" : undefined}
              data-exhibit-nav-id={exhibit.id}
              onClick={() => scrollToExhibit(exhibit.id)}
            >
              <small>{String(index + 1).padStart(2, "0")}</small>
              <b lang={language === "zh" ? "zh-CN" : "ja"}>{localizedName(exhibit, language)}</b>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
