import { useEffect, useRef, useState } from "react";
import { LANTERN_ASSETS } from "../utils/lantern-mascot-assets.js";

const CAPTIONS = {
  zh: ["暗房显影中…", "稍微照亮一下…", "马上就好~"],
  ja: ["現像中…", "少し照らしてみるね…", "もうすぐだよ~"],
};

// Restored visual-novel expression cycle (wink never immediately follows blink)
const EXPRESSION_SEQUENCE = [
  { key: "default", durationMs: 1200 },
  { key: "curious", durationMs: 1650 },
  { key: "default", durationMs: 950 },
  { key: "blink", durationMs: 125 },
  { key: "default", durationMs: 1100 },
  { key: "wink", durationMs: 1150 },
  { key: "default", durationMs: 1050 },
  { key: "blink", durationMs: 125 },
];

const REVEAL_GRACE_MS = 110;
const CAPTION_INTERVAL_MS = 2600;

export function LightboxLoadingMascot({ visible = false, language = "zh" }) {
  const [shown, setShown] = useState(false);
  const [expression, setExpression] = useState("default");
  const [captionIndex, setCaptionIndex] = useState(0);
  const exprTimerRef = useRef(null);
  const stepRef = useRef(0);

  // Grace delay so already-cached instant photos never flash the loading mascot
  useEffect(() => {
    if (!visible) {
      setShown(false);
      setExpression("default");
      setCaptionIndex(0);
      stepRef.current = 0;
      if (exprTimerRef.current) window.clearTimeout(exprTimerRef.current);
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setShown(true);
    }, REVEAL_GRACE_MS);

    return () => window.clearTimeout(timer);
  }, [visible]);

  // Crisp instant expression switching while the loading mascot is visible
  useEffect(() => {
    if (!shown) return undefined;
    let cancelled = false;

    const advance = () => {
      if (cancelled) return;
      const step = EXPRESSION_SEQUENCE[stepRef.current % EXPRESSION_SEQUENCE.length];
      stepRef.current += 1;
      setExpression(step.key);
      exprTimerRef.current = window.setTimeout(advance, step.durationMs);
    };

    advance();

    return () => {
      cancelled = true;
      if (exprTimerRef.current) window.clearTimeout(exprTimerRef.current);
    };
  }, [shown]);

  useEffect(() => {
    if (!shown) return undefined;
    const interval = window.setInterval(() => {
      setCaptionIndex((prev) => prev + 1);
    }, CAPTION_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [shown]);

  useEffect(() => () => {
    if (exprTimerRef.current) window.clearTimeout(exprTimerRef.current);
  }, []);

  const pool = language === "ja" ? CAPTIONS.ja : CAPTIONS.zh;
  const caption = pool[captionIndex % pool.length];
  const { pivots } = LANTERN_ASSETS;

  return (
    <div
      className={`lightbox-mascot is-ready${shown ? " is-shown" : ""}`}
      data-no-water-ripple="true"
      aria-hidden={!shown}
    >
      <div className="lightbox-mascot__figure">
        <span
          className="lightbox-mascot__img"
          role="presentation"
          style={{ aspectRatio: LANTERN_ASSETS.aspectRatio }}
        >
          {/* 1. Lifted back foot behind the silver-grey pleated skirt ruffle */}
          <span
            className="lightbox-mascot__layer lightbox-mascot__layer--leg-r"
            style={{
              backgroundImage: `url(${LANTERN_ASSETS.legR})`,
              transformOrigin: pivots.legR,
            }}
          />

          {/* 2. Intact seamless body + head + twin buns + hair + untouched face/eyes + skirt + planted left leg */}
          <span
            className="lightbox-mascot__layer lightbox-mascot__layer--base"
            style={{ backgroundImage: `url(${LANTERN_ASSETS.base})` }}
          />

          {/* 3. Crisp instant AI expression overlays (curious / blink / wink) */}
          <span
            className={`lightbox-mascot__face${expression === "curious" ? " is-active" : ""}`}
            style={{
              ...LANTERN_ASSETS.facePatchStyle,
              backgroundImage: `url(${LANTERN_ASSETS.exprCurious})`,
            }}
          />
          <span
            className={`lightbox-mascot__face lightbox-mascot__face--blink${expression === "blink" ? " is-active" : ""}`}
            style={{
              ...LANTERN_ASSETS.facePatchStyle,
              backgroundImage: `url(${LANTERN_ASSETS.exprBlink})`,
            }}
          />
          <span
            className={`lightbox-mascot__face${expression === "wink" ? " is-active" : ""}`}
            style={{
              ...LANTERN_ASSETS.facePatchStyle,
              backgroundImage: `url(${LANTERN_ASSETS.exprWink})`,
            }}
          />

          {/* 4. Pure golden bangs from the same no_arm source above eyes & expressions */}
          <span
            className="lightbox-mascot__layer lightbox-mascot__layer--bangs"
            style={{ backgroundImage: `url(${LANTERN_ASSETS.bangs})` }}
          />

          {/* 5. Nested right arm + gravity-pendulum lantern (lantern BEHIND fingers!) */}
          <span
            className="lightbox-mascot__arm-group"
            style={{ transformOrigin: pivots.shoulder }}
          >
            <span
              className="lightbox-mascot__lantern-group"
              style={{ transformOrigin: pivots.grip }}
            >
              <span className="lightbox-mascot__glow" aria-hidden="true" />
              <span className="lightbox-mascot__motes" aria-hidden="true">
                <span className="lightbox-mascot__mote lightbox-mascot__mote--1" />
                <span className="lightbox-mascot__mote lightbox-mascot__mote--2" />
                <span className="lightbox-mascot__mote lightbox-mascot__mote--3" />
              </span>
              <span
                className="lightbox-mascot__layer lightbox-mascot__layer--lantern"
                style={{ backgroundImage: `url(${LANTERN_ASSETS.lantern})` }}
              />
              <span className="lightbox-mascot__flame" aria-hidden="true" />
            </span>
            <span
              className="lightbox-mascot__layer lightbox-mascot__layer--arm"
              style={{ backgroundImage: `url(${LANTERN_ASSETS.arm})` }}
            />
          </span>

          {/* 6. Subtle swaying ribbons & unbroken ahoge */}
          <span
            className="lightbox-mascot__layer lightbox-mascot__layer--ribbon-l"
            style={{
              backgroundImage: `url(${LANTERN_ASSETS.ribbonL})`,
              transformOrigin: pivots.ribbonL,
            }}
          />
          <span
            className="lightbox-mascot__layer lightbox-mascot__layer--ribbon-r"
            style={{
              backgroundImage: `url(${LANTERN_ASSETS.ribbonR})`,
              transformOrigin: pivots.ribbonR,
            }}
          />
          <span
            className="lightbox-mascot__layer lightbox-mascot__layer--ahoge"
            style={{
              backgroundImage: `url(${LANTERN_ASSETS.ahoge})`,
              transformOrigin: pivots.ahoge,
            }}
          />
        </span>
        <span className="lightbox-mascot__ground" aria-hidden="true" />
      </div>
      <span className="lightbox-mascot__caption" aria-live="polite">
        {caption}
      </span>
    </div>
  );
}
