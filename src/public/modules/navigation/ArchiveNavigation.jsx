import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { localizedField } from "../../photo-utils";
import { collectionHref, normalizeCollectionRouteId, positionRoute } from "../../route-utils";
import { DeferredImage, useDeviceEnvironment } from "../shared/index.js";

export function ArchiveNavigation({ archiveName, language, route, collections, photoMap, children }) {
  const [collectionsMenuOpen, setCollectionsMenuOpen] = useState(false);
  const collectionsMenuOpenTimerRef = useRef(null);
  const collectionsMenuCloseTimerRef = useRef(null);
  const deviceEnv = useDeviceEnvironment();
  const collectionsMenuEnabled = route.page !== "collections" && deviceEnv.hoverCapable;

  const cancelCollectionsMenuOpen = () => {
    if (collectionsMenuOpenTimerRef.current !== null) {
      window.clearTimeout(collectionsMenuOpenTimerRef.current);
      collectionsMenuOpenTimerRef.current = null;
    }
  };

  const cancelCollectionsMenuClose = () => {
    if (collectionsMenuCloseTimerRef.current !== null) {
      window.clearTimeout(collectionsMenuCloseTimerRef.current);
      collectionsMenuCloseTimerRef.current = null;
    }
  };

  const openCollectionsMenu = () => {
    cancelCollectionsMenuOpen();
    cancelCollectionsMenuClose();
    setCollectionsMenuOpen(true);
  };

  const scheduleCollectionsMenuOpen = () => {
    cancelCollectionsMenuOpen();
    cancelCollectionsMenuClose();
    collectionsMenuOpenTimerRef.current = window.setTimeout(() => {
      setCollectionsMenuOpen(true);
      collectionsMenuOpenTimerRef.current = null;
    }, 180);
  };

  const scheduleCollectionsMenuClose = () => {
    cancelCollectionsMenuOpen();
    cancelCollectionsMenuClose();
    collectionsMenuCloseTimerRef.current = window.setTimeout(() => {
      setCollectionsMenuOpen(false);
      collectionsMenuCloseTimerRef.current = null;
    }, 140);
  };

  useEffect(() => {
    setCollectionsMenuOpen(false);
    cancelCollectionsMenuOpen();
    cancelCollectionsMenuClose();
    return () => {
      cancelCollectionsMenuOpen();
      cancelCollectionsMenuClose();
    };
  }, [route.page, route.id, collectionsMenuEnabled]);

  const scrollCurrentRouteToTop = (event, targetRoute) => {
    const isSameRoute = route.page === targetRoute.page
      && route.id === targetRoute.id
      && route.anchor === targetRoute.anchor;
    if (!isSameRoute) return;

    event.preventDefault();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shouldAnimateReturn = window.scrollY > 2 && !reducedMotion;
    positionRoute(targetRoute, shouldAnimateReturn ? "smooth" : "auto");
  };

  return (
    <>
      <header className="archive-nav">
      <a
        className="archive-nav__brand"
        href="#top"
        onClick={(event) => scrollCurrentRouteToTop(event, { page: "home", anchor: "top" })}
      >
        {archiveName}
      </a>
      <nav aria-label={language === "zh" ? "作品导航" : "作品ナビゲーション"}>
        <a
          className={route.page === "home" && route.anchor === "top" ? "is-current" : ""}
          href="#top"
          onClick={(event) => scrollCurrentRouteToTop(event, { page: "home", anchor: "top" })}
        >
          <span>{language === "zh" ? "主页" : "ホーム"}</span><small>HOME</small>
        </a>
        <a
          className={route.page === "collections" ? "is-current" : ""}
          href="#/collections"
          aria-haspopup={collectionsMenuEnabled ? "true" : undefined}
          aria-expanded={collectionsMenuEnabled ? collectionsMenuOpen : undefined}
          onMouseEnter={collectionsMenuEnabled ? scheduleCollectionsMenuOpen : undefined}
          onMouseLeave={collectionsMenuEnabled ? scheduleCollectionsMenuClose : undefined}
          onFocus={collectionsMenuEnabled ? openCollectionsMenu : undefined}
          onBlur={collectionsMenuEnabled ? scheduleCollectionsMenuClose : undefined}
          onClick={(event) => scrollCurrentRouteToTop(event, { page: "collections" })}
        >
          <span>{language === "zh" ? "作品集" : "作品集"}</span><small>COLLECTIONS</small>
        </a>
        <a
          className={route.page === "archive" ? "is-current" : ""}
          href="#/archive"
          onClick={(event) => scrollCurrentRouteToTop(event, { page: "archive" })}
        >
          <span>{language === "zh" ? "全部照片" : "全写真"}</span><small>ARCHIVE</small>
          </a>
        <a className={route.page === "music" ? "is-current" : ""} href="#/music">
          <span>{language === "zh" ? "音乐盒" : "音楽箱"}</span><small>MUSIC</small>
        </a>
        <a
          className={route.page === "about" ? "is-current" : ""}
          href="#/about"
          onClick={(event) => scrollCurrentRouteToTop(event, { page: "about" })}
        >
          <span>{language === "zh" ? "关于" : "紹介"}</span><small>ABOUT</small>
        </a>
      </nav>
      {children}
      </header>

      {collectionsMenuEnabled && <div
        className={`archive-nav__collections-panel${collectionsMenuOpen ? " is-open" : ""}`}
        aria-hidden={!collectionsMenuOpen}
        onMouseEnter={openCollectionsMenu}
        onMouseLeave={scheduleCollectionsMenuClose}
        onFocus={openCollectionsMenu}
        onBlur={scheduleCollectionsMenuClose}
      >
        <div className="archive-nav__collections-panel-heading">
          <span>{language === "zh" ? "画集入口" : "作品集入口"}</span>
          <small>COLLECTION INDEX</small>
        </div>
        <div className="archive-nav__collections-list">
          {collections.map((collection) => {
            const cover = photoMap.get(collection.coverPhotoId);
            const title = localizedField(collection, "title", language).replace(/\s*\n\s*/g, " ");
            const currentCollectionId = route.page === "collection"
              ? normalizeCollectionRouteId(route.id)
              : "";
            const isCurrentCollection = Boolean(currentCollectionId)
              && currentCollectionId === normalizeCollectionRouteId(collection.id);
            return (
              <a
                className={`archive-nav__collection-entry${isCurrentCollection ? " is-current" : ""}`}
                aria-current={isCurrentCollection ? "page" : undefined}
                href={collectionHref(collection)}
                key={collection.id}
                tabIndex={collectionsMenuOpen ? 0 : -1}
                onClick={() => setCollectionsMenuOpen(false)}
              >
                <span className="archive-nav__collection-thumb" aria-hidden="true" data-no-water-ripple="true">
                  {cover && <DeferredImage src={cover.thumbSrc || cover.src} alt="" loading="lazy" />}
                </span>
                <span className="archive-nav__collection-copy">
                  <b lang={language === "zh" ? "zh-CN" : "ja"}>{title}</b>
                  <small>{collection.titleEn || collection.focus || "PHOTOGRAPHIC COLLECTION"}</small>
                </span>
              </a>
            );
          })}
        </div>
        <a
          className="archive-nav__collections-all"
          href="#/collections"
          tabIndex={collectionsMenuOpen ? 0 : -1}
          onClick={(event) => {
            setCollectionsMenuOpen(false);
            scrollCurrentRouteToTop(event, { page: "collections" });
          }}
        >
          <span>{language === "zh" ? "查看全部作品集" : "すべての作品集を見る"}</span>
          <ArrowRight size={15} weight="thin" />
        </a>
      </div>}
    </>
  );
}
