import { useEffect, useRef, useState } from "react";

export function SeasonalAtmosphere({ mode = "off", themeMode = "light", settings, paused = false, routeKey = "", onActiveEffectChange }) {
  const edgeRef = useRef(null);
  const overlayRef = useRef(null);
  const engineRef = useRef(null);
  const effectCallbackRef = useRef(onActiveEffectChange);
  effectCallbackRef.current = onActiveEffectChange;
  const [reducedMotion, setReducedMotion] = useState(
    () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  );

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return undefined;
    const sync = () => setReducedMotion(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);

  const active = mode !== "off" && !reducedMotion;

  useEffect(() => {
    if (!active) {
      effectCallbackRef.current?.("none");
      return undefined;
    }
    let cancelled = false;
    const mountEngine = ({ createSeasonalAtmosphereEngine }) => {
      if (cancelled || !edgeRef.current || !overlayRef.current) return;
      engineRef.current?.destroy();
      engineRef.current = createSeasonalAtmosphereEngine({
        edgeCanvas: edgeRef.current,
        overlayCanvas: overlayRef.current,
        initialOptions: { mode, themeMode, settings, paused },
        onActiveEffectChange: (effect) => effectCallbackRef.current?.(effect),
      });
    };

    import("../utils/seasonal-engine.js").then(mountEngine);

    if (import.meta.hot) {
      import.meta.hot.accept("../utils/seasonal-engine.js", (nextModule) => {
        if (nextModule) mountEngine(nextModule);
      });
    }

    return () => {
      cancelled = true;
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, [active]);

  useEffect(() => {
    if (!engineRef.current) return;
    engineRef.current.updateOptions({ mode, themeMode, settings, paused });
  }, [mode, themeMode, settings, paused]);

  useEffect(() => {
    if (!engineRef.current) return;
    engineRef.current.refreshSurfaces(true);
  }, [routeKey]);

  if (!active) return null;

  return (
    <div className={`seasonal-atmosphere-layer${paused ? " is-paused" : ""}`} aria-hidden="true">
      <canvas ref={edgeRef} className="seasonal-atmosphere-layer__edge" />
      <canvas ref={overlayRef} className="seasonal-atmosphere-layer__overlay" />
    </div>
  );
}
