import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { initializeMusicBox } from "./music-box-runtime.js";

function dispatchMusicMessage(root, data) {
  if (data.type === "hakune-music-prepare") root?.host?.classList.remove("music-motion-ready");
  if (["hakune-music-enter", "hakune-music-enter-turntable", "hakune-music-enter-index"].includes(data.type)) {
    root?.host?.classList.add("music-motion-ready");
  }
  root?.dispatchEvent(new CustomEvent("hakune-music-message", { detail: data }));
}

function dispatchMusicPhase(root, phase) {
  const type = {
    prepare: "hakune-music-prepare",
    turntable: "hakune-music-enter-turntable",
    index: "hakune-music-enter-index",
    all: "hakune-music-enter",
  }[phase] || "hakune-music-enter";
  dispatchMusicMessage(root, { type });
}

let cachedTemplatePromise = null;

function getMusicBoxTemplateUrl() {
  const version = import.meta.env?.MUSIC_BOX_TEMPLATE_HASH || "";
  return version ? `/music-box.html?v=${encodeURIComponent(version)}` : "/music-box.html";
}

export function prefetchMusicBoxTemplate() {
  if (!cachedTemplatePromise) {
    cachedTemplatePromise = fetch(getMusicBoxTemplateUrl(), { cache: "no-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("音乐盒页面载入失败");
        return response.text();
      })
      .catch((error) => {
        cachedTemplatePromise = null;
        throw error;
      });
  }
  return cachedTemplatePromise;
}

const EMPTY_LIST = Object.freeze([]);

export function MusicBoxPage({ tracks = EMPTY_LIST, collections = EMPTY_LIST, active = false, entryPhase = "all", themeMode = "light", glassTheme = false, language = "zh", onControlSound }) {
  const hostRef = useRef(null);
  const rootRef = useRef(null);
  const initializedRef = useRef(false);
  const propsRef = useRef({ tracks, collections, themeMode, active, entryPhase, language });
  propsRef.current = { tracks, collections, themeMode, active, entryPhase, language };

  useEffect(() => {
    let cancelled = false;
    const playControlSound = (event) => {
      if (event.target.closest?.("button")) onControlSound?.();
    };

    async function mountMusicBox() {
      const source = await prefetchMusicBoxTemplate();
      if (cancelled || !hostRef.current) return;

      const parsed = new DOMParser().parseFromString(source, "text/html");
      const root = hostRef.current.shadowRoot || hostRef.current.attachShadow({ mode: "open" });
      const styles = parsed.querySelector("style")?.textContent || "";
      const scopedStyles = styles
        .replaceAll(':root[data-glass-theme="true"]', ':host([data-glass-theme="true"])')
        .replaceAll(':root[data-theme-mode="dark"]', ':host([data-theme-mode="dark"])')
        .replaceAll(":root", ":host")
        .replaceAll("html:not(.music-motion-ready)", ":host(:not(.music-motion-ready))");
      const fullStyleText = `:host { display:block; position:fixed; inset:0; z-index:50; color-scheme:light; container-type:inline-size; } :host([hidden]) { display:none; }\n${scopedStyles}`;
      root.addEventListener("click", playControlSound, true);
      if (root.childElementCount) {
        const existingStyle = root.querySelector("style");
        if (existingStyle) existingStyle.textContent = fullStyleText;
        rootRef.current = root;
        initializedRef.current = true;
        const current = propsRef.current;
        dispatchMusicMessage(root, { type: "hakune-music-theme", mode: current.themeMode });
        dispatchMusicMessage(root, { type: "hakune-music-language", language: current.language });
        dispatchMusicMessage(root, { type: "hakune-music-tracks", tracks: current.tracks, collections: current.collections });
        dispatchMusicPhase(root, current.active ? current.entryPhase : "prepare");
        return;
      }
      const style = document.createElement("style");
      style.textContent = fullStyleText;
      root.append(style);
      for (const child of parsed.body.children) root.append(document.importNode(child, true));

      rootRef.current = root;
      initializeMusicBox(root);
      initializedRef.current = true;
      const current = propsRef.current;
      dispatchMusicMessage(root, { type: "hakune-music-theme", mode: current.themeMode });
      dispatchMusicMessage(root, { type: "hakune-music-language", language: current.language });
      dispatchMusicMessage(root, { type: "hakune-music-tracks", tracks: current.tracks, collections: current.collections });
      const initialPhase = current.active
        ? (current.entryPhase === "index" ? "all" : current.entryPhase)
        : "prepare";
      dispatchMusicPhase(root, initialPhase);
    }

    mountMusicBox().catch((error) => {
      if (!cancelled) console.error(error);
    });

    return () => {
      cancelled = true;
      rootRef.current?.dispatchEvent(new CustomEvent("hakune-music-message", { detail: { type: "hakune-music-dispose" } }));
      rootRef.current?.removeEventListener("click", playControlSound, true);
      rootRef.current = null;
      initializedRef.current = false;
    };
  }, []);

  const sendTracks = useCallback(() => {
    if (initializedRef.current) dispatchMusicMessage(rootRef.current, { type: "hakune-music-tracks", tracks, collections });
  }, [tracks, collections]);
  useEffect(sendTracks, [sendTracks]);

  useEffect(() => {
    if (initializedRef.current && active) dispatchMusicMessage(rootRef.current, { type: "hakune-music-theme", mode: themeMode });
  }, [themeMode, active]);

  useLayoutEffect(() => {
    if (initializedRef.current) dispatchMusicMessage(rootRef.current, { type: "hakune-music-language", language });
  }, [language]);

  useEffect(() => {
    if (!initializedRef.current || (!active && entryPhase !== "prepare")) return;
    dispatchMusicPhase(rootRef.current, active ? entryPhase : "prepare");
  }, [active, entryPhase]);

  return <div
    ref={hostRef}
    className="music-box-host"
    data-theme-mode={themeMode}
    data-glass-theme={glassTheme ? "true" : undefined}
    style={{ colorScheme: themeMode }}
    hidden={!active}
    aria-hidden={!active}
  />;
}
