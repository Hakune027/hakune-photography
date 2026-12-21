import { useEffect, useRef, useState } from "react";
import { createGlassPaneLayout } from "../utils/glass-wall-math.js";

const fill = { position: "absolute", inset: 0, width: "100%", height: "100%" };
const motionQuery = "(prefers-reduced-motion: reduce)";
const mounts = new Set();

if (import.meta.hot) {
  import.meta.hot.accept("../utils/glass-wall-engine.js", module => {
    if (module) mounts.forEach(mount => mount(module));
  });
}

function viewportLayout() {
  return createGlassPaneLayout(window.innerWidth, window.innerHeight);
}

function StaticGlass() {
  const [layout, setLayout] = useState(viewportLayout);
  useEffect(() => {
    const resize = () => setLayout(viewportLayout());
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const { width, height, panes } = layout;
  const edge = "#cef9ff52";
  const shadow = "#00091480";
  const core = "#65ccbd33";
  return (
    <div className="glass-wall__static" style={fill}>
      {panes.map(({ id, x, y, w, h, tintShift, bevelStrength }) => (
        <span key={id} className="glass-wall__pane" style={{
          position: "absolute", left: `${100 * x / width}%`, top: `${100 * y / height}%`,
          width: `${100 * w / width}%`, height: `${100 * h / height}%`,
          opacity: bevelStrength,
          background: `linear-gradient(112deg, rgba(179,208,227,${0.04 + tintShift * 3}), transparent 72%)`,
          boxShadow: [
            x && `inset 2px 0 ${core}, inset 3px 0 ${edge}, -2px 0 ${core}, -3px 0 ${shadow}`,
            y && `inset 0 2px ${core}, inset 0 3px ${edge}, 0 -2px ${core}, 0 -3px ${shadow}`,
          ].filter(Boolean).join(", "),
        }} />
      ))}
    </div>
  );
}

export function AmbientField({ glassTheme = false, routeKey = "", paused = false, isStudioPreview = false }) {
  if (glassTheme) return <GlassWall routeKey={routeKey} paused={paused} isStudioPreview={isStudioPreview} />;

  return (
    <div className="ambient-field" aria-hidden="true">
      <div className="ambient-geometry ambient-geometry--circle"><span /></div>
      <div className="ambient-geometry ambient-geometry--square"><span /></div>
      <div className="ambient-geometry ambient-geometry--diamond"><span /></div>
    </div>
  );
}

function GlassWall({ routeKey, paused, isStudioPreview }) {
  const canvasRef = useRef(null);
  const engine = useRef(null);
  const [wallState, setWallState] = useState("pending");
  const options = useRef({ paused });
  const [reducedMotion, setReducedMotion] = useState(() => Boolean(window.matchMedia?.(motionQuery)?.matches));
  const animate = !isStudioPreview && !reducedMotion;

  useEffect(() => {
    const media = window.matchMedia?.(motionQuery);
    if (!media) return;
    const change = () => setReducedMotion(media.matches);
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    options.current.paused = paused;
    engine.current?.updateOptions({ paused });
  }, [paused]);

  useEffect(() => {
    engine.current?.refreshSurfaces();
  }, [routeKey]);

  useEffect(() => {
    if (!animate) return;
    const canvas = canvasRef.current;
    function mount({ createGlassWallEngine }) {
      if (!mounts.has(mount)) return;
      engine.current?.destroy();
      setWallState("pending");
      engine.current = createGlassWallEngine({ canvas, initialOptions: options.current, onState: setWallState });
    }
    mounts.add(mount);
    import("../utils/glass-wall-engine.js").then(mount).catch(error => {
      if (!mounts.has(mount)) return;
      setWallState("static");
      console.warn("Glass wall using static panes", error);
    });
    return () => {
      mounts.delete(mount);
      engine.current?.destroy();
      engine.current = null;
    };
  }, [animate]);

  return (
    <div className="ambient-field" aria-hidden="true" data-glass-wall="true" data-theme-mode="dark" data-wall-state={animate ? wallState : "static"}>
      {(!animate || wallState === "static") && <StaticGlass />}
      {animate && <canvas ref={canvasRef} className="glass-wall__canvas" style={fill} />}
    </div>
  );
}
