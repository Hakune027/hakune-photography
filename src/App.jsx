import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import portfolioContent from "../content/site.json";
import { createPublicPhotoNumberMap, publicPhotoIds } from "./content-model";
import { createRevealController, notifyContentMotionReleased } from "./public/motion-controller.js";
import { setDocumentFavicon } from "./shared/site-assets.js";
import { AboutPage } from "./public/modules/about/index.js";
import { ArchivePage } from "./public/modules/archive/index.js";
import { buildCollectionDisplayModel, CollectionPage } from "./public/modules/collection/index.js";
import { CollectionOverview, CollectionsPage } from "./public/modules/collections/index.js";
import { HomeAbout, homeHeroDisplayPhotoIds, HomeHero, recentDisplayPhotoIds, RecentWorks } from "./public/modules/home/index.js";
import {
  clampLightboxIndex,
  Lightbox,
  resolveActiveLightboxWorks,
  resolveLightboxOpenSession,
  stepLightboxSession,
} from "./public/modules/lightbox/index.js";
import { ArchiveNavigation } from "./public/modules/navigation/index.js";
import { findActiveCollection, photoTimestamp, publicPhotoTitle } from "./public/photo-utils";
import { copyTextToClipboard } from "./public/clipboard-utils";
import {
  isSameRenderedRoute,
  pageTransitionDirection,
  positionRoute,
  routeFromHash,
  routeFromHashValue,
} from "./public/route-utils";
import { removePhotoShareParam, sharedPhotoIdFromSearch } from "./public/share-utils";
import {
  AmbientField, ClickFireworks, CursorTrail, FooterMascot, GlassTextGlow, LanguageSwitcher, MobileDesktopNotice,
  MusicEntryTransition, PageTransitionWipe, PreferenceMenu, SeasonalAtmosphere,
  allowPrefetch, useDeviceEnvironment, useInteractionSound,
} from "./public/modules/shared/index.js";
import { normalizeThemeMode, resolveThemeTokens, setDocumentMeta, siteShareDescription } from "./public/theme-utils";
import { loadStudioContent } from "./studio/api.js";

const loadMusicBoxModule = () => import("./public/modules/music/MusicBoxPage.jsx");
const MusicBoxPage = lazy(() => loadMusicBoxModule().then((module) => ({ default: module.MusicBoxPage })));
const PhotoSocialControls = lazy(() => import("./public/modules/social/index.js").then((module) => ({ default: module.PhotoSocialControls })));
const MemoAboutPage = memo(AboutPage);
const MemoArchivePage = memo(ArchivePage);
const MemoCollectionOverview = memo(CollectionOverview);
const MemoCollectionPage = memo(CollectionPage);
const MemoCollectionsPage = memo(CollectionsPage);
const MemoHomeAbout = memo(HomeAbout);
const MemoHomeHero = memo(HomeHero);
const MemoRecentWorks = memo(RecentWorks);
import {
  PUBLIC_CLICK_EFFECT_STORAGE_KEY,
  PUBLIC_CURSOR_TRAIL_STORAGE_KEY,
  PUBLIC_LANGUAGE_STORAGE_KEY,
  PUBLIC_MOBILE_NOTICE_DISMISSED_STORAGE_KEY,
  PUBLIC_SEASON_EFFECT_LAST_CUSTOM_KEY,
  PUBLIC_SEASON_EFFECT_STORAGE_KEY,
  PUBLIC_THEME_MODES,
  PUBLIC_THEME_STORAGE_KEY,
  resolveBaseThemeMode,
  documentLanguage,
  readReadingProgress,
  readStoredChoice,
  readStoredValue,
  writeReadingProgress,
  writeStoredValue,
} from "./shared/preferences.js";
import {
  isSeasonalEffect,
  PUBLIC_SEASON_PREFERENCE_MODES,
  SEASONAL_EFFECT_IDS,
} from "./shared/seasonal-atmosphere-settings.js";

export function App() {
  const [content, setContent] = useState(portfolioContent);
  const contentRef = useRef(content);
  const [lightboxSession, setLightboxSession] = useState(null);
  const [externalSocialPhotoId, setExternalSocialPhotoId] = useState(null);
  const [externalSocialOpen, setExternalSocialOpen] = useState(false);
  const [footerEmailCopied, setFooterEmailCopied] = useState(false);
  const externalSocialCloseTimerRef = useRef(null);
  const lightboxSessionRef = useRef(null);
  const lightboxHistoryRef = useRef(null);
  const lightboxSharedEntryRef = useRef(false);
  const sharedPhotoHandledRef = useRef(false);
  const pendingResumeRef = useRef(null);
  const lastBrowsedPhotoRef = useRef(null);
  const [previewCollectionId, setPreviewCollectionId] = useState(null);
  const [language, setLanguage] = useState(() => readStoredChoice(PUBLIC_LANGUAGE_STORAGE_KEY, ["zh", "ja"], "zh"));
  const [themeMode, setThemeMode] = useState(() => readStoredChoice(PUBLIC_THEME_STORAGE_KEY, PUBLIC_THEME_MODES, "light"));
  const [clickEffectEnabled, setClickEffectEnabled] = useState(() => readStoredChoice(PUBLIC_CLICK_EFFECT_STORAGE_KEY, ["on", "off"], "on") === "on");
  const toggleClickEffect = useCallback(() => {
    setClickEffectEnabled((current) => {
      const next = !current;
      writeStoredValue(PUBLIC_CLICK_EFFECT_STORAGE_KEY, next ? "on" : "off");
      return next;
    });
  }, []);
  const [cursorTrailEnabled, setCursorTrailEnabled] = useState(() => readStoredChoice(PUBLIC_CURSOR_TRAIL_STORAGE_KEY, ["on", "off"], "on") === "on");
  const toggleCursorTrail = useCallback(() => {
    setCursorTrailEnabled((current) => {
      const next = !current;
      writeStoredValue(PUBLIC_CURSOR_TRAIL_STORAGE_KEY, next ? "on" : "off");
      return next;
    });
  }, []);
  const [seasonEffectMode, setSeasonEffectMode] = useState(
    () => readStoredChoice(PUBLIC_SEASON_EFFECT_STORAGE_KEY, PUBLIC_SEASON_PREFERENCE_MODES, "off"),
  );
  const [seasonLastCustomEffect, setSeasonLastCustomEffect] = useState(
    () => readStoredChoice(PUBLIC_SEASON_EFFECT_LAST_CUSTOM_KEY, SEASONAL_EFFECT_IDS, "snow"),
  );
  const changeSeasonEffectMode = useCallback((nextMode) => {
    const normalized = PUBLIC_SEASON_PREFERENCE_MODES.includes(nextMode) ? nextMode : "off";
    setSeasonEffectMode(normalized);
    writeStoredValue(PUBLIC_SEASON_EFFECT_STORAGE_KEY, normalized);
    if (isSeasonalEffect(normalized)) {
      setSeasonLastCustomEffect(normalized);
      writeStoredValue(PUBLIC_SEASON_EFFECT_LAST_CUSTOM_KEY, normalized);
    }
  }, []);
  const [readingProgress, setReadingProgress] = useState(readReadingProgress);
  const [route, setRoute] = useState(routeFromHash);
  const [musicBoxMounted, setMusicBoxMounted] = useState(() => routeFromHash().page === "music");
  const [musicEntryTransition, setMusicEntryTransition] = useState(null);
  const [musicEntryPhase, setMusicEntryPhase] = useState("all");
  const routeRef = useRef(route);
  const motionRootRef = useRef(null);
  const readingProgressRef = useRef(null);
  const languageTransitionRef = useRef({ active: false, animations: [] });
  const isStudioPreview = useMemo(() => new URLSearchParams(window.location.search).has("studioPreview"), []);
  const deviceEnv = useDeviceEnvironment();
  const [mobileNoticeDismissed, setMobileNoticeDismissed] = useState(
    () => readStoredValue(PUBLIC_MOBILE_NOTICE_DISMISSED_STORAGE_KEY, "") === "1",
  );
  const dismissMobileNotice = useCallback(() => {
    writeStoredValue(PUBLIC_MOBILE_NOTICE_DISMISSED_STORAGE_KEY, "1");
    setMobileNoticeDismissed(true);
  }, []);
  const showMobileNotice = !isStudioPreview && (deviceEnv.isPhone || deviceEnv.isTablet) && !mobileNoticeDismissed;
  const { soundEnabled, toggleSound, playSound, stopSound, playTransitionSound, handleSoundClick, handleSoundChange } = useInteractionSound({ preview: isStudioPreview, volumes: content.site.soundVolumes, legacyVolume: content.site.soundVolume });
  const baseThemeMode = resolveBaseThemeMode(themeMode);
  const isGlassTheme = themeMode === "glass";
  const resolvedTheme = useMemo(() => resolveThemeTokens(content.theme, themeMode), [content.theme, themeMode]);

  const visibleCollections = useMemo(() => {
    const published = content.collections.filter((item) => item.status !== "draft" && item.exhibits.length > 0);
    if (!isStudioPreview || !previewCollectionId) return published;
    const focused = content.collections.find((item) => item.id === previewCollectionId);
    return focused?.status === "draft" && focused.exhibits.length > 0 ? [focused] : published;
  }, [content.collections, isStudioPreview, previewCollectionId]);

  const defaultCollection = useMemo(() => findActiveCollection(content, visibleCollections), [content, visibleCollections]);
  const photoMap = useMemo(() => new Map(content.photos.map((photo) => [photo.id, photo])), [content.photos]);
  const works = useMemo(
    () => publicPhotoIds(content, visibleCollections).map((id) => photoMap.get(id)).filter(Boolean),
    [content, visibleCollections, photoMap],
  );
  const publicNumberMap = useMemo(
    () => createPublicPhotoNumberMap(content, visibleCollections),
    [content, visibleCollections],
  );
  const archiveWorks = useMemo(
    () => [...works].sort((left, right) => photoTimestamp(right) - photoTimestamp(left)),
    [works],
  );
  const recentWorks = useMemo(() => archiveWorks.slice(0, 6), [archiveWorks]);
  const heroWork = photoMap.get(content.site.heroPhotoId) || photoMap.get(defaultCollection?.coverPhotoId) || recentWorks[0] || works[0];
  const heroNumber = publicNumberMap.get(heroWork?.id)
    || String(Math.max(0, content.photos.findIndex((photo) => photo.id === heroWork?.id)) + 1).padStart(2, "0");
  const defaultLightboxWorks = useMemo(
    () => heroWork && !works.some((work) => work.id === heroWork.id) ? [heroWork, ...works] : works,
    [heroWork, works],
  );
  const workIndexMap = useMemo(() => new Map(defaultLightboxWorks.map((work, index) => [work.id, index])), [defaultLightboxWorks]);
  const activeLightboxWorks = useMemo(
    () => resolveActiveLightboxWorks(lightboxSession, defaultLightboxWorks, photoMap),
    [defaultLightboxWorks, lightboxSession, photoMap],
  );
  const activeIndex = useMemo(
    () => (lightboxSession ? clampLightboxIndex(lightboxSession.index, activeLightboxWorks.length) : null),
    [activeLightboxWorks.length, lightboxSession],
  );
  const homeRecentDisplayPhotoIds = useMemo(() => recentDisplayPhotoIds(recentWorks), [recentWorks]);
  const homeHeroLightboxIds = useMemo(
    () => homeHeroDisplayPhotoIds(heroWork, recentWorks),
    [heroWork, recentWorks],
  );
  const lightboxNumberMap = useMemo(() => {
    if (!heroWork || publicNumberMap.has(heroWork.id)) return publicNumberMap;
    const next = new Map(publicNumberMap);
    next.set(heroWork.id, heroNumber);
    return next;
  }, [heroNumber, heroWork, publicNumberMap]);
  const resumeTarget = useMemo(() => {
    if (!readingProgress) return null;
    const photo = photoMap.get(readingProgress.photoId);
    const collection = visibleCollections.find((item) => (
      item.id === readingProgress.collectionId && item.photoIds.includes(readingProgress.photoId)
    ));
    if (!photo || !collection) return null;
    const exhibit = collection.exhibits.find((item) => item.id === readingProgress.exhibitId)
      || collection.exhibits.find((item) => item.works.includes(readingProgress.photoId))
      || null;
    return {
      photo,
      collection,
      exhibit,
      mode: readingProgress.mode,
      publicNumber: publicNumberMap.get(photo.id) || "—",
    };
  }, [photoMap, publicNumberMap, readingProgress, visibleCollections]);
  const activeCollection = visibleCollections.find((collection) => collection.id === route.id) || defaultCollection;

  const handleInternalRouteClick = useCallback((event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest?.("a[href]");
    if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;

    const href = anchor.getAttribute("href");
    if (!href || !href.startsWith("#")) return;

    const rawHash = href.replace(/^#/, "");
    const isApplicationRoute = !rawHash
      || rawHash === "top"
      || ["collections", "recent", "/collections", "/archive", "/about"].includes(rawHash)
      || rawHash === "/music"
      || rawHash.startsWith("/collection/");
    if (!isApplicationRoute) return;

    const nextRoute = routeFromHashValue(href);
    if (isSameRenderedRoute(routeRef.current, nextRoute)) return;

    // Updating location.hash directly lets mobile browsers jump the old page
    // to the target anchor before the transition cover is visible. pushState
    // changes the URL without native scrolling, then the existing transition
    // pipeline receives one synthetic hashchange event.
    event.preventDefault();
    const oldURL = window.location.href;
    const nextURL = new URL(oldURL);
    nextURL.hash = href;
    window.history.pushState(window.history.state, "", nextURL);

    const hashEvent = typeof HashChangeEvent === "function"
      ? new HashChangeEvent("hashchange", { oldURL, newURL: nextURL.href })
      : new Event("hashchange");
    window.dispatchEvent(hashEvent);
  }, []);

  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let sequence = 0;
    let phaseTimer = null;
    let contentMotionFrame = null;

    const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
    const preventScroll = (event) => event.preventDefault();
    const preventScrollKey = (event) => {
      const activeTag = document.activeElement?.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(activeTag)) return;
      if (scrollKeys.has(event.key)) event.preventDefault();
    };
    const lockScroll = () => {
      window.addEventListener("wheel", preventScroll, { passive: false });
      window.addEventListener("touchmove", preventScroll, { passive: false });
      window.addEventListener("keydown", preventScrollKey);
    };
    const unlockScroll = () => {
      window.removeEventListener("wheel", preventScroll);
      window.removeEventListener("touchmove", preventScroll);
      window.removeEventListener("keydown", preventScrollKey);
    };

    const commitRoute = (nextRoute) => {
      if (nextRoute.page !== "music") setMusicEntryPhase("all");
      flushSync(() => setRoute(nextRoute));
      routeRef.current = nextRoute;
    };

    const cancelContentMotionRelease = () => {
      if (contentMotionFrame !== null) {
        window.cancelAnimationFrame(contentMotionFrame);
        contentMotionFrame = null;
      }
    };

    const releaseContentMotion = (immediate = false) => {
      const root = document.documentElement;
      cancelContentMotionRelease();
      if (immediate) {
        delete root.dataset.pageContentMotion;
        notifyContentMotionReleased();
        return;
      }
      contentMotionFrame = window.requestAnimationFrame(() => {
        contentMotionFrame = window.requestAnimationFrame(() => {
          delete root.dataset.pageContentMotion;
          notifyContentMotionReleased();
          contentMotionFrame = null;
        });
      });
    };

    const clearTransitionState = ({ releaseMotion = true, immediate = false } = {}) => {
      const root = document.documentElement;
      delete root.dataset.pageTransitionActive;
      delete root.dataset.pageTransitionDirection;
      delete root.dataset.pageTransitionPhase;
      document.body.classList.remove("page-transition-open");
      unlockScroll();
      if (releaseMotion) releaseContentMotion(immediate);
    };

    const beginTransitionState = (direction) => {
      const root = document.documentElement;
      cancelContentMotionRelease();
      root.dataset.pageContentMotion = "paused";
      document.body.classList.add("page-transition-open");
      lockScroll();
      root.dataset.pageTransitionActive = "true";
      root.dataset.pageTransitionDirection = direction;
      root.dataset.pageTransitionPhase = "sweep";
    };

    const wait = (duration) => new Promise((resolve) => {
      phaseTimer = window.setTimeout(resolve, duration);
    });

    const waitForPaint = () => new Promise((resolve) => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
    });

    const handleHashChange = async () => {
      const nextRoute = routeFromHash();
      const currentRoute = routeRef.current;
      const samePage = currentRoute.page === nextRoute.page && currentRoute.id === nextRoute.id;
      const canAnimate = !samePage && !isStudioPreview && !reducedMotion.matches;

      sequence += 1;
      const currentSequence = sequence;
      if (phaseTimer !== null) window.clearTimeout(phaseTimer);
      if (nextRoute.page !== "music") {
        setMusicEntryTransition(null);
      }

      if (nextRoute.page === "music" && currentRoute.page !== "music") {
        const direction = pageTransitionDirection(currentRoute, nextRoute);
        setMusicBoxMounted(true);
        clearTransitionState();
        if (reducedMotion.matches) {
          playTransitionSound(direction, false);
          setMusicEntryPhase("all");
          commitRoute(nextRoute);
        }
        else {
          setMusicEntryPhase("prepare");
          setMusicEntryTransition({
            id: currentSequence,
            onStart: () => playTransitionSound(direction, false),
            onCover: () => {
              setMusicEntryPhase("turntable");
              commitRoute(nextRoute);
            },
          });
        }
        return;
      }

      if (!canAnimate) {
        clearTransitionState();
        if (!samePage) playTransitionSound(pageTransitionDirection(currentRoute, nextRoute), false);
        commitRoute(nextRoute);
        return;
      }

      clearTransitionState({ releaseMotion: false });
      beginTransitionState(pageTransitionDirection(currentRoute, nextRoute));
      playTransitionSound(pageTransitionDirection(currentRoute, nextRoute), true);

      // 先让红线穿过旧页面。此时 React 路由尚未改变。
      await wait(320);
      if (currentSequence !== sequence) return;

      // 从中线向上下铺开纸色遮罩，完整盖住旧页面。
      document.documentElement.dataset.pageTransitionPhase = "cover";
      await wait(420);
      if (currentSequence !== sequence) return;

      // 只有遮罩完全覆盖屏幕后才切换页面，用户看不到瞬切。
      commitRoute(nextRoute);
      await waitForPaint();
      if (currentSequence !== sequence) return;

      // 新页面就绪后，整层纸色遮罩直接淡出；不再从中线反向收回。
      document.documentElement.dataset.pageTransitionPhase = "reveal";
      await wait(420);

      if (currentSequence === sequence) clearTransitionState();
    };

    window.addEventListener("hashchange", handleHashChange);
    return () => {
      sequence += 1;
      if (phaseTimer !== null) window.clearTimeout(phaseTimer);
      cancelContentMotionRelease();
      window.removeEventListener("hashchange", handleHashChange);
      clearTransitionState({ immediate: true });
    };
  }, [isStudioPreview, playTransitionSound]);

  useLayoutEffect(() => {
    writeStoredValue(PUBLIC_LANGUAGE_STORAGE_KEY, language);
    document.documentElement.lang = documentLanguage(language);
  }, [language]);

  useEffect(() => () => {
    languageTransitionRef.current.animations.forEach((animation) => animation.cancel());
  }, []);

  const changeLanguage = useCallback(async (nextLanguage) => {
    if (nextLanguage === language || languageTransitionRef.current.active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLanguage(nextLanguage);
      return;
    }

    const visibleTextElements = () => {
      const targets = [];
      const visit = (element) => {
        if (element.closest?.("#rows")) return;
        if (!element.textContent.trim()) return;
        const bounds = element.getBoundingClientRect();
        if (bounds.bottom < 0 || bounds.top > window.innerHeight) return;

        const containsMedia = Boolean(element.querySelector("img, picture, video, canvas"));
        if (!containsMedia) {
          targets.push(element);
          return;
        }

        [...element.children].forEach(visit);
      };

      [
        document.querySelector(".archive-nav nav"),
        motionRootRef.current,
        document.querySelector(".music-box-host:not([hidden])")?.shadowRoot?.querySelector(".page"),
      ]
        .filter(Boolean)
        .forEach(visit);
      return targets;
    };
    const animateText = (elements, keyframes, duration) => elements.map((element) => element.animate(
      typeof keyframes === "function" ? keyframes(element) : keyframes,
      {
        duration,
        easing: "cubic-bezier(0.38, 0, 0.2, 1)",
        fill: "both",
      },
    ));
    const waitForAnimations = (animations) => Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
    const transition = languageTransitionRef.current;

    transition.active = true;
    const outgoingElements = visibleTextElements();
    const originalOpacities = new Map(outgoingElements.map((element) => [element, getComputedStyle(element).opacity]));
    const outgoing = animateText(outgoingElements, (element) => [
      { filter: "blur(0px)", opacity: originalOpacities.get(element) },
      { filter: "blur(6px)", opacity: 0 },
    ], 220);
    transition.animations = outgoing;
    await waitForAnimations(outgoing);

    flushSync(() => setLanguage(nextLanguage));

    const incoming = animateText(visibleTextElements(), (element) => [
      { filter: "blur(6px)", opacity: 0 },
      { filter: "blur(0px)", opacity: originalOpacities.get(element) || 1 },
    ], 380);
    transition.animations = incoming;
    outgoing.forEach((animation) => animation.cancel());
    await waitForAnimations(incoming);
    incoming.forEach((animation) => animation.cancel());
    transition.animations = [];
    transition.active = false;
  }, [language]);

  useLayoutEffect(() => {
    const mode = normalizeThemeMode(themeMode, "light");
    const root = document.documentElement;

    writeStoredValue(PUBLIC_THEME_STORAGE_KEY, mode);

    root.dataset.themeMode = baseThemeMode;
    if (isGlassTheme) root.dataset.glassTheme = "true";
    else delete root.dataset.glassTheme;
    root.style.colorScheme = baseThemeMode;
    root.style.setProperty("--paper", resolvedTheme.paper);
    root.style.setProperty("--ink", resolvedTheme.ink);
    root.style.setProperty("--muted", resolvedTheme.muted);
    root.style.setProperty("--accent", resolvedTheme.accent);
    root.style.setProperty("--ambient-opacity", String(resolvedTheme.ambientOpacity));
    root.style.setProperty("--ambient-duration", `${resolvedTheme.motionSeconds}s`);
  }, [themeMode, baseThemeMode, isGlassTheme, resolvedTheme]);

  useEffect(() => {
    const customTitle = String(content.site.browserTitle || "").trim();
    const archiveName = String(content.site.archiveName || "HAKUNE ARCHIVE").trim();
    const title = customTitle || (language === "ja" ? `${archiveName} — 写真アーカイブ` : `${archiveName} — 摄影作品集`);
    const description = language === "ja"
      ? (String(content.site.shareDescriptionJa || "").trim() || `${archiveName}：光と街、日常のあいだを記録する写真アーカイブ。`)
      : siteShareDescription(content.site);

    document.title = title;
    setDocumentMeta('meta[name="description"]', { name: "description" }, description);
    setDocumentMeta('meta[property="og:title"]', { property: "og:title" }, title);
    setDocumentMeta('meta[property="og:description"]', { property: "og:description" }, description);
    setDocumentMeta('meta[property="og:type"]', { property: "og:type" }, "website");
    setDocumentMeta('meta[name="twitter:title"]', { name: "twitter:title" }, title);
    setDocumentMeta('meta[name="twitter:description"]', { name: "twitter:description" }, description);
  }, [content.site.archiveName, content.site.browserTitle, content.site.shareDescription, content.site.shareDescriptionJa, language]);

  useEffect(() => {
    setDocumentFavicon(content.site.faviconSrc);
  }, [content.site.faviconSrc]);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  useEffect(() => {
    setExternalSocialOpen(false);
    setExternalSocialPhotoId(null);
    if (externalSocialCloseTimerRef.current) {
      window.clearTimeout(externalSocialCloseTimerRef.current);
      externalSocialCloseTimerRef.current = null;
    }
  }, [route.page, route.id]);

  useEffect(() => () => {
    if (externalSocialCloseTimerRef.current) window.clearTimeout(externalSocialCloseTimerRef.current);
  }, []);

  useEffect(() => {
    if (musicBoxMounted || isStudioPreview || !allowPrefetch()) return undefined;
    let cancelled = false;
    const warmMusicBox = () => {
      if (cancelled) return;
      // Warm only the code and template. Mounting also requests covers and audio.
      void loadMusicBoxModule()
        .then((module) => module.prefetchMusicBoxTemplate?.())
        .catch(() => {});
    };
    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(warmMusicBox, { timeout: 2500 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(idleId);
      };
    }
    const timer = window.setTimeout(warmMusicBox, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isStudioPreview, musicBoxMounted]);

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  useLayoutEffect(() => {
    positionRoute(route, "auto");
  }, [route.page, route.id, route.anchor]);

  useEffect(() => {
    let channel;
    const previewTimers = new Set();

    const schedulePreviewScroll = (callback, delay) => {
      const timer = window.setTimeout(() => {
        previewTimers.delete(timer);
        callback();
      }, delay);
      previewTimers.add(timer);
    };

    const openCollectionRoute = (collectionId) => {
      if (!collectionId) return;
      window.location.hash = `/collection/${encodeURIComponent(collectionId)}`;
    };

    const focusPhoto = (photoId, sourceContent = contentRef.current, preferredCollectionId = null) => {
      if (!photoId) return;
      const preferred = sourceContent.collections.find((collection) => collection.id === preferredCollectionId && collection.photoIds.includes(photoId));
      const owner = preferred
        || sourceContent.collections.find((collection) => collection.exhibits.some((exhibit) => exhibit.works.includes(photoId)))
        || sourceContent.collections.find((collection) => collection.photoIds.includes(photoId));
      if (owner) openCollectionRoute(owner.id);
      else window.location.hash = "/archive";
      schedulePreviewScroll(() => {
        document.querySelector(`[data-photo-id="${CSS.escape(photoId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 180);
    };

    const focusCategory = (categoryId) => {
      if (!categoryId) return;
      openCollectionRoute(categoryId);
      schedulePreviewScroll(() => {
        document.querySelector(`[data-category-id="${CSS.escape(categoryId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 140);
    };

    const handlePreview = (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "hakune-preview" && event.data.content) {
        setContent(event.data.content);
        setPreviewCollectionId(event.data.previewCollectionId || null);
        if (event.data.focusPhotoId) focusPhoto(event.data.focusPhotoId, event.data.content, event.data.previewCollectionId);
        else if (event.data.focusCategoryId) focusCategory(event.data.focusCategoryId);
        else if (!event.data.previewCollectionId) window.location.hash = "top";
      }
      if (event.data?.type === "hakune-preview-focus") focusPhoto(event.data.photoId);
    };

    if (import.meta.env.DEV && !isStudioPreview) {
      loadStudioContent({ cache: "no-store" })
        .then((latest) => { if (latest) setContent(latest); })
        .catch(() => {});
    }

    if (import.meta.env.DEV && "BroadcastChannel" in window) {
      channel = new BroadcastChannel("hakune-studio-content");
      channel.addEventListener("message", (event) => {
        if (event.data?.type === "saved" && event.data.content) setContent(event.data.content);
      });
    }

    window.addEventListener("message", handlePreview);
    if (isStudioPreview && window.parent !== window) {
      window.parent.postMessage({ type: "hakune-preview-ready" }, window.location.origin);
    }
    return () => {
      window.removeEventListener("message", handlePreview);
      previewTimers.forEach((timer) => window.clearTimeout(timer));
      previewTimers.clear();
      channel?.close();
    };
  }, [isStudioPreview]);

  useLayoutEffect(() => {
    const root = motionRootRef.current;
    if (!root) return undefined;

    const controller = createRevealController(root);
    controller.start();
    return () => controller.destroy();
  }, [route.page, route.id, route.anchor, content]);

  useEffect(() => {
    const progressEl = readingProgressRef.current;
    if (!progressEl) return undefined;

    let cachedScrollableHeight = 0;
    let rafId = null;

    const measureScrollableHeight = () => {
      const root = document.documentElement;
      const stableViewportHeight = Number.parseFloat(root.style.getPropertyValue("--stable-viewport-height"))
        || Number.parseFloat(getComputedStyle(root).getPropertyValue("--stable-viewport-height"));
      const viewportHeight = Number.isFinite(stableViewportHeight) && stableViewportHeight > 0
        ? stableViewportHeight
        : window.innerHeight;
      cachedScrollableHeight = Math.max(0, root.scrollHeight - viewportHeight);
    };

    const applyProgress = () => {
      rafId = null;
      const scrollable = cachedScrollableHeight > 0;
      progressEl.dataset.scrollable = scrollable ? "true" : "false";
      const ratio = scrollable ? Math.min(1, Math.max(0, window.scrollY / cachedScrollableHeight)) : 0;
      progressEl.style.setProperty("--scroll-progress", String(ratio));
    };

    const scheduleProgress = () => {
      if (rafId === null) rafId = window.requestAnimationFrame(applyProgress);
    };

    const handleResize = () => {
      measureScrollableHeight();
      scheduleProgress();
    };

    let activePointerId = null;
    const scrollToClientY = (clientY) => {
      measureScrollableHeight();
      if (cachedScrollableHeight <= 0) return;
      const bounds = progressEl.getBoundingClientRect();
      const height = Math.max(1, bounds.height || window.innerHeight || 1);
      const ratio = Math.min(1, Math.max(0, (clientY - bounds.top) / height));
      progressEl.style.setProperty("--scroll-progress", String(ratio));
      window.scrollTo({ top: ratio * cachedScrollableHeight, behavior: "instant" });
    };

    const stopDragging = () => {
      if (activePointerId === null) return;
      if (progressEl.hasPointerCapture?.(activePointerId)) {
        try {
          progressEl.releasePointerCapture(activePointerId);
        } catch {
          // Ignore already-released pointer captures.
        }
      }
      activePointerId = null;
      progressEl.classList.remove("is-dragging");
      document.documentElement.classList.remove("is-scrollbar-dragging");
    };

    const handlePointerDown = (event) => {
      if (event.pointerType === "touch" || event.button !== 0) return;
      measureScrollableHeight();
      if (cachedScrollableHeight <= 0) return;
      event.preventDefault();
      activePointerId = event.pointerId;
      progressEl.setPointerCapture?.(event.pointerId);
      progressEl.classList.add("is-dragging");
      document.documentElement.classList.add("is-scrollbar-dragging");
      scrollToClientY(event.clientY);
    };

    const handlePointerMove = (event) => {
      if (activePointerId !== event.pointerId) return;
      event.preventDefault();
      scrollToClientY(event.clientY);
    };

    const handlePointerUp = (event) => {
      if (activePointerId !== event.pointerId) return;
      stopDragging();
    };

    measureScrollableHeight();
    applyProgress();

    const resizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(handleResize)
      : null;
    resizeObserver?.observe(document.documentElement);

    progressEl.addEventListener("pointerdown", handlePointerDown);
    progressEl.addEventListener("pointermove", handlePointerMove);
    progressEl.addEventListener("pointerup", handlePointerUp);
    progressEl.addEventListener("pointercancel", handlePointerUp);
    window.addEventListener("scroll", scheduleProgress, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("orientationchange", handleResize, { passive: true });
    return () => {
      stopDragging();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      progressEl.removeEventListener("pointerdown", handlePointerDown);
      progressEl.removeEventListener("pointermove", handlePointerMove);
      progressEl.removeEventListener("pointerup", handlePointerUp);
      progressEl.removeEventListener("pointercancel", handlePointerUp);
      window.removeEventListener("scroll", scheduleProgress);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
    };
  }, [route]);

  useEffect(() => {
    const handleLightboxPopState = () => {
      if (lightboxSessionRef.current === null || !lightboxHistoryRef.current) return;
      stopSound();
      lightboxSessionRef.current = null;
      lightboxHistoryRef.current = null;
      setLightboxSession(null);
    };

    window.addEventListener("popstate", handleLightboxPopState);
    return () => window.removeEventListener("popstate", handleLightboxPopState);
  }, [stopSound]);

  const openExternalSocial = useCallback((photoId) => {
    if (!photoId) return;
    if (externalSocialCloseTimerRef.current) {
      window.clearTimeout(externalSocialCloseTimerRef.current);
      externalSocialCloseTimerRef.current = null;
    }
    setExternalSocialOpen(false);
    setExternalSocialPhotoId(photoId);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setExternalSocialOpen(true));
    });
  }, []);

  const closeExternalSocial = useCallback(() => {
    setExternalSocialOpen(false);
    if (externalSocialCloseTimerRef.current) window.clearTimeout(externalSocialCloseTimerRef.current);
    externalSocialCloseTimerRef.current = window.setTimeout(() => {
      setExternalSocialPhotoId(null);
      externalSocialCloseTimerRef.current = null;
    }, 300);
  }, []);

  const rememberWork = useCallback((photoId, mode = "browse") => {
    if (!photoId || isStudioPreview) return;
    const currentRoute = routeRef.current;
    const preferredCollection = currentRoute.page === "collection"
      ? visibleCollections.find((collection) => collection.id === currentRoute.id && collection.photoIds.includes(photoId))
      : null;
    const collection = preferredCollection
      || visibleCollections.find((item) => item.exhibits.some((exhibit) => exhibit.works.includes(photoId)))
      || visibleCollections.find((item) => item.photoIds.includes(photoId));
    if (!collection) return;
    const exhibit = collection.exhibits.find((item) => item.works.includes(photoId));
    const nextProgress = {
      photoId,
      collectionId: collection.id,
      exhibitId: exhibit?.id || "",
      mode,
      viewedAt: Date.now(),
    };
    if (writeReadingProgress(nextProgress)) setReadingProgress(nextProgress);
  }, [isStudioPreview, visibleCollections]);

  useEffect(() => {
    if (route.page !== "collection" || activeIndex !== null || isStudioPreview) return undefined;
    let settleTimer = null;

    const rememberCenteredWork = () => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
        const viewportCenter = viewportHeight / 2;
        const candidates = [...document.querySelectorAll(".collection-page [data-photo-id]")]
          .map((element) => {
            const bounds = element.getBoundingClientRect();
            const visibleHeight = Math.max(0, Math.min(bounds.bottom, viewportHeight) - Math.max(bounds.top, 0));
            const possibleHeight = Math.min(Math.max(bounds.height, 1), viewportHeight);
            const centerDistance = Math.abs((bounds.top + bounds.bottom) / 2 - viewportCenter) / viewportHeight;
            return {
              photoId: element.dataset.photoId,
              visibility: visibleHeight / possibleHeight,
              score: (visibleHeight / possibleHeight) - centerDistance * 0.15,
            };
          })
          .filter((candidate) => candidate.photoId && candidate.visibility >= 0.45)
          .sort((left, right) => right.score - left.score);
        const photoId = candidates[0]?.photoId;
        const progressKey = photoId ? `${route.id}:${photoId}` : "";
        if (!photoId || lastBrowsedPhotoRef.current === progressKey) return;
        lastBrowsedPhotoRef.current = progressKey;
        rememberWork(photoId, "browse");
      }, 850);
    };

    rememberCenteredWork();
    window.addEventListener("scroll", rememberCenteredWork, { passive: true });
    window.addEventListener("resize", rememberCenteredWork);
    return () => {
      window.clearTimeout(settleTimer);
      window.removeEventListener("scroll", rememberCenteredWork);
      window.removeEventListener("resize", rememberCenteredWork);
    };
  }, [activeIndex, isStudioPreview, rememberWork, route.id, route.page]);

  const openWork = useCallback((photoId, options = null) => {
    setExternalSocialOpen(false);
    setExternalSocialPhotoId(null);
    const nextSession = resolveLightboxOpenSession(photoId, options, workIndexMap, photoMap);
    if (!nextSession) return;
    playSound("open");

    if (lightboxSessionRef.current === null && !isStudioPreview) {
      const marker = `hakune-lightbox-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.history.pushState({ ...window.history.state, hakuneLightbox: marker }, "", window.location.href);
      lightboxHistoryRef.current = marker;
    }

    lightboxSessionRef.current = nextSession;
    setLightboxSession(nextSession);
  }, [isStudioPreview, photoMap, playSound, workIndexMap]);

  const openHomeHeroWork = useCallback(
    (photoId) => openWork(photoId, { photoIds: homeHeroLightboxIds, index: 0 }),
    [homeHeroLightboxIds, openWork],
  );

  useEffect(() => {
    if (isStudioPreview || sharedPhotoHandledRef.current) return;

    const photoId = sharedPhotoIdFromSearch(window.location.search);
    if (!photoId) {
      sharedPhotoHandledRef.current = true;
      return;
    }

    if (workIndexMap.get(photoId) === undefined) return;

    const selector = `[data-photo-id="${CSS.escape(photoId)}"]`;
    const target = document.querySelector(selector);
    if (!target) {
      const owner = visibleCollections.find((collection) => (
        collection.exhibits.some((exhibit) => exhibit.works.includes(photoId))
        || collection.photoIds.includes(photoId)
      ));
      const ownerIsCurrentRoute = owner
        && route.page === "collection"
        && route.id === owner.id;

      if (owner && !ownerIsCurrentRoute) {
        window.location.hash = `/collection/${encodeURIComponent(owner.id)}`;
        return;
      }
    }

    let sharedOptions = null;
    if (route.page === "collection" && activeCollection) {
      const displayModel = buildCollectionDisplayModel(activeCollection, photoMap);
      if (displayModel.chapterLightboxPhotoIds.includes(photoId)) {
        sharedOptions = { photoIds: displayModel.chapterLightboxPhotoIds };
      } else if (displayModel.coverLightboxPhotoIds.includes(photoId)) {
        sharedOptions = { photoIds: displayModel.coverLightboxPhotoIds };
      }
    } else if (route.page === "home") {
      if (homeRecentDisplayPhotoIds.includes(photoId)) {
        sharedOptions = { photoIds: homeRecentDisplayPhotoIds };
      } else if (heroWork?.id === photoId) {
        sharedOptions = { photoIds: homeHeroLightboxIds, index: 0 };
      }
    }
    const nextSession = resolveLightboxOpenSession(photoId, sharedOptions, workIndexMap, photoMap);
    if (!nextSession) return;

    let focusFrame = null;
    let settleFrame = null;
    let openFrame = null;
    focusFrame = window.requestAnimationFrame(() => {
      settleFrame = window.requestAnimationFrame(() => {
        openFrame = window.requestAnimationFrame(() => {
          document.querySelector(selector)?.scrollIntoView({ behavior: "auto", block: "center" });
          sharedPhotoHandledRef.current = true;
          lightboxSharedEntryRef.current = true;
          lightboxSessionRef.current = nextSession;
          setLightboxSession(nextSession);
        });
      });
    });

    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.cancelAnimationFrame(settleFrame);
      window.cancelAnimationFrame(openFrame);
    };
  }, [activeCollection, heroWork?.id, homeHeroLightboxIds, homeRecentDisplayPhotoIds, isStudioPreview, photoMap, route.id, route.page, visibleCollections, workIndexMap]);

  const closeLightbox = useCallback(() => {
    const marker = lightboxHistoryRef.current;
    const openedFromSharedLink = lightboxSharedEntryRef.current;
    lightboxSessionRef.current = null;
    lightboxHistoryRef.current = null;
    lightboxSharedEntryRef.current = false;
    setLightboxSession(null);

    if (openedFromSharedLink) {
      window.history.replaceState(window.history.state, "", removePhotoShareParam(window.location.href));
      return;
    }

    if (marker && window.history.state?.hakuneLightbox === marker) {
      window.history.back();
    }
  }, []);

  const moveLightbox = useCallback((direction) => {
    if (activeLightboxWorks.length < 2 || lightboxSessionRef.current === null) return;
    stopSound();
    setLightboxSession((current) => {
      const next = stepLightboxSession(current, direction, activeLightboxWorks.length);
      lightboxSessionRef.current = next;
      return next;
    });
  }, [activeLightboxWorks.length, stopSound]);

  useEffect(() => {
    if (activeIndex === null) return;
    rememberWork(activeLightboxWorks[activeIndex]?.id, "lightbox");
  }, [activeIndex, activeLightboxWorks, rememberWork]);

  const resumeViewing = useCallback(() => {
    if (!resumeTarget) return;
    const target = { collectionId: resumeTarget.collection.id, photoId: resumeTarget.photo.id };
    const currentRoute = routeRef.current;
    if (currentRoute.page === "collection" && currentRoute.id === target.collectionId) {
      document.querySelector(`[data-photo-id="${CSS.escape(target.photoId)}"]`)?.scrollIntoView({ behavior: "auto", block: "center" });
      return;
    }

    pendingResumeRef.current = target;
    window.location.hash = `/collection/${encodeURIComponent(target.collectionId)}`;
  }, [resumeTarget]);

  useEffect(() => {
    const pending = pendingResumeRef.current;
    if (!pending || route.page !== "collection" || route.id !== pending.collectionId) return undefined;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      document.querySelector(`[data-photo-id="${CSS.escape(pending.photoId)}"]`)?.scrollIntoView({ behavior: "auto", block: "center" });
      pendingResumeRef.current = null;
    }, reducedMotion ? 0 : 460);
    return () => window.clearTimeout(timer);
  }, [route.id, route.page]);

  if (!defaultCollection || !heroWork) return <main className="empty-archive">{language === "ja" ? "表示できる写真コレクションがありません。" : "当前没有可展示的摄影分类。"}</main>;

  const contactEmail = String(content.site.contactEmail || "2228055359@qq.com").trim();
  const themeStyle = {
    colorScheme: baseThemeMode,
    "--paper": resolvedTheme.paper,
    "--ink": resolvedTheme.ink,
    "--muted": resolvedTheme.muted,
    "--accent": resolvedTheme.accent,
    "--ambient-opacity": resolvedTheme.ambientOpacity,
    "--ambient-duration": `${resolvedTheme.motionSeconds}s`,
  };

  return (
    <div className="site-shell" style={themeStyle} data-theme-mode={baseThemeMode} data-glass-theme={isGlassTheme ? "true" : undefined} onClickCapture={(event) => {
      handleSoundClick(event, routeRef.current);
      handleInternalRouteClick(event);
    }} onChangeCapture={handleSoundChange}>
      <div ref={readingProgressRef} className="reading-progress" aria-hidden="true">
        <span className="reading-progress__track" />
        <span className="reading-progress__fill" />
      </div>
      <AmbientField
        glassTheme={isGlassTheme}
        routeKey={`${route.page}-${route.id || ""}`}
        paused={activeIndex !== null}
        isStudioPreview={isStudioPreview}
      />
      {!isStudioPreview && deviceEnv.hoverCapable && <CursorTrail themeMode={baseThemeMode} trailEnabled={cursorTrailEnabled} />}
      {!isStudioPreview && deviceEnv.hoverCapable && isGlassTheme && (
        <GlassTextGlow enabled={isGlassTheme} routeKey={`${route.page}-${route.id || ""}-${activeIndex !== null ? "lightbox" : "page"}`} />
      )}
      {!isStudioPreview && (
        <SeasonalAtmosphere
          mode={isGlassTheme ? "off" : seasonEffectMode}
          themeMode={baseThemeMode}
          settings={content.site.seasonalAtmosphere}
          paused={activeIndex !== null}
          routeKey={`${route.page}-${route.id || ""}`}
        />
      )}
      {clickEffectEnabled && <ClickFireworks themeMode={baseThemeMode} />}
      <PageTransitionWipe />
      <MusicEntryTransition
        glassTheme={isGlassTheme}
        transition={musicEntryTransition}
        paper={resolvedTheme.paper}
        accent={resolvedTheme.accent}
        onStart={musicEntryTransition?.onStart}
        onCover={musicEntryTransition?.onCover}
        onComplete={() => {
          setMusicEntryTransition(null);
          setMusicEntryPhase("index");
        }}
      />
      <ArchiveNavigation
        archiveName={content.site.archiveName}
        language={language}
        route={route}
        collections={visibleCollections}
        photoMap={photoMap}
      >
        <div className="site-preference-controls">
          <LanguageSwitcher language={language} onChange={changeLanguage} />
          {!isStudioPreview && <PreferenceMenu
            language={language}
            themeMode={themeMode}
            onThemeModeChange={setThemeMode}
            soundEnabled={soundEnabled}
            onSoundToggle={toggleSound}
            soundLabels={(content.site.soundLabels || portfolioContent.site.soundLabels)[language]}
            clickEffectEnabled={clickEffectEnabled}
            onClickEffectToggle={toggleClickEffect}
            cursorTrailEnabled={cursorTrailEnabled}
            onCursorTrailToggle={deviceEnv.hoverCapable ? toggleCursorTrail : undefined}
            seasonEffectMode={seasonEffectMode}
            seasonLastCustomEffect={seasonLastCustomEffect}
            seasonDisabled={isGlassTheme}
            onSeasonEffectChange={changeSeasonEffectMode}
            hintBlocked={deviceEnv.isPhone || showMobileNotice || activeIndex !== null || Boolean(musicEntryTransition)}
          />}
        </div>
      </ArchiveNavigation>

      {musicBoxMounted && (
        <Suspense fallback={null}>
          <MusicBoxPage tracks={content.musicTracks} collections={content.musicCollections} active={route.page === "music"} entryPhase={musicEntryPhase} themeMode={baseThemeMode} glassTheme={isGlassTheme} language={language} onControlSound={() => playSound("select")} />
        </Suspense>
      )}

      {route.page !== "music" && (
      <div ref={motionRootRef} className={`page-transition-layer page-transition-layer--${route.page} motion-root`} key={`${route.page}-${route.id || ""}`}>
        {route.page === "home" && (
          <main className="home-page">
            <MemoHomeHero
              content={content}
              collection={defaultCollection}
              heroWork={heroWork}
              workCount={works.length}
              onOpen={openHomeHeroWork}
              onResume={resumeViewing}
              resumeTarget={resumeTarget}
              language={language}
              publicNumber={heroNumber}
            />
            <MemoCollectionOverview collections={visibleCollections} photoMap={photoMap} language={language} publicNumberMap={publicNumberMap} />
            <MemoRecentWorks works={recentWorks} onOpen={openWork} language={language} publicNumberMap={publicNumberMap} />
            <MemoHomeAbout content={content} language={language} />
          </main>
        )}

        {route.page === "collections" && (
          <MemoCollectionsPage
            collections={visibleCollections}
            photoMap={photoMap}
            language={language}
            publicNumberMap={publicNumberMap}
          />
        )}

        {route.page === "collection" && activeCollection && (
          <MemoCollectionPage
            collection={activeCollection}
            photoMap={photoMap}
            onOpen={openWork}
            onSocialOpen={openExternalSocial}
            language={language}
            publicNumberMap={publicNumberMap}
          />
        )}

        {route.page === "archive" && <MemoArchivePage collections={visibleCollections} works={archiveWorks} onOpen={openWork} language={language} publicNumberMap={publicNumberMap} />}
        {route.page === "about" && <MemoAboutPage content={content} language={language} />}

        <footer className="site-footer reveal" data-weather-surface="top">
          <a href="#top">{content.site.archiveName}</a>
          <p>{language === "zh" ? content.site.footerTextZh || content.site.footerText : content.site.footerText}</p>
          {contactEmail && (
            <button
              className={`site-footer__contact${footerEmailCopied ? " is-copied" : ""}`}
              data-ui-sound="select"
              type="button"
              onClick={async () => {
                const copied = await copyTextToClipboard(contactEmail);
                if (!copied) return;
                setFooterEmailCopied(true);
                window.setTimeout(() => setFooterEmailCopied(false), 1600);
              }}
              aria-label={language === "zh" ? `复制邮箱 ${contactEmail}` : `メールアドレス ${contactEmail} をコピー`}
              title={language === "zh" ? "点击复制邮箱" : "クリックしてメールアドレスをコピー"}
            >
              {contactEmail}
              <span className="visually-hidden" aria-live="polite">{footerEmailCopied ? (language === "zh" ? "已复制" : "コピー済み") : ""}</span>
            </button>
          )}
          <p>{content.site.copyright}</p>
          <FooterMascot language={language} />
        </footer>
      </div>
      )}

      {externalSocialPhotoId && activeIndex === null && (
        <Suspense fallback={null}>
          <PhotoSocialControls
            key={`page-social-${externalSocialPhotoId}`}
            photoId={externalSocialPhotoId}
            language={language}
            open={externalSocialOpen}
            onOpenChange={(nextOpen) => {
              if (nextOpen) setExternalSocialOpen(true);
              else closeExternalSocial();
            }}
            showActions={false}
            panelId="page-social-panel"
            presentation="modal"
            contextPhoto={photoMap.get(externalSocialPhotoId)}
            contextTitle={publicPhotoTitle(photoMap.get(externalSocialPhotoId), language, publicNumberMap.get(externalSocialPhotoId))}
          />
        </Suspense>
      )}
      {activeIndex !== null && (
        <Lightbox index={activeIndex} works={activeLightboxWorks} archiveName={content.site.archiveName} onClose={closeLightbox} onCloseStart={stopSound} onMove={moveLightbox} language={language} publicNumberMap={lightboxNumberMap} />
      )}
      {showMobileNotice && (
        <MobileDesktopNotice language={language} onDismiss={dismissMobileNotice} />
      )}
    </div>
  );
}
