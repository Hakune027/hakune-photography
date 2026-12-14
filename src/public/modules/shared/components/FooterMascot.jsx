import { useCallback, useEffect, useRef, useState } from "react";
import { useMascotLayersReady } from "../hooks/useMascotLayersReady.js";
import { playMascotSound } from "../utils/mascot-sound.js";
import hiyoriBaseSrc from "../../../../assets/mascot/hiyori-peek-base.png";
import hiyoriEyesSrc from "../../../../assets/mascot/hiyori-peek-eyes.png";
import hiyoriBangsSrc from "../../../../assets/mascot/hiyori-peek-bangs.png";
import hiyoriRibbonLSrc from "../../../../assets/mascot/hiyori-peek-ribbon-l.png";
import hiyoriRibbonRSrc from "../../../../assets/mascot/hiyori-peek-ribbon-r.png";
import hiyoriAhogeSrc from "../../../../assets/mascot/hiyori-peek-ahoge.png";

const PEEK_LAYER_URLS = [
  hiyoriBaseSrc,
  hiyoriEyesSrc,
  hiyoriBangsSrc,
  hiyoriRibbonLSrc,
  hiyoriRibbonRSrc,
  hiyoriAhogeSrc,
];

const REACTIONS = {
  zh: ["Hiyo~", "♪", "咔嚓", "…？", "♡"],
  ja: ["Hiyo~", "♪", "パシャッ", "…？", "♡"],
};

const CLICK_COOLDOWN_MS = 320;
const HOP_DURATION_MS = 620;

export function FooterMascot({ language = "zh", variant = "footer" }) {
  const layersReady = useMascotLayersReady(PEEK_LAYER_URLS);
  const [hopping, setHopping] = useState(false);
  const [hopVector, setHopVector] = useState({ x: 0, tilt: 0 });
  const [reaction, setReaction] = useState("");
  const reactionIndexRef = useRef(0);
  const lastInteractAtRef = useRef(0);
  const hopTimerRef = useRef(null);
  const noteTimerRef = useRef(null);

  useEffect(() => () => {
    if (hopTimerRef.current) window.clearTimeout(hopTimerRef.current);
    if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
  }, []);

  const handleInteract = useCallback((event) => {
    const now = Date.now();
    if (now - lastInteractAtRef.current < CLICK_COOLDOWN_MS) return;
    lastInteractAtRef.current = now;
    playMascotSound("poke");

    const rect = event.currentTarget?.getBoundingClientRect?.();
    const hasPointer = rect && rect.width > 0 && Number.isFinite(event.clientX) && event.clientX > 0;
    const nx = hasPointer
      ? Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1))
      : 0;
    const nextVector = {
      x: Number((-nx * 2.2).toFixed(2)),
      tilt: Number((-nx * 2.8).toFixed(2)),
    };

    const pool = language === "ja" ? REACTIONS.ja : REACTIONS.zh;
    const nextNote = pool[reactionIndexRef.current % pool.length];
    reactionIndexRef.current += 1;

    setHopping(false);
    setHopVector(nextVector);
    if (hopTimerRef.current) window.clearTimeout(hopTimerRef.current);
    if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);

    window.requestAnimationFrame(() => {
      setHopping(true);
      setReaction(nextNote);
      hopTimerRef.current = window.setTimeout(() => setHopping(false), HOP_DURATION_MS);
      noteTimerRef.current = window.setTimeout(() => setReaction(""), 1850);
    });
  }, [language]);

  const label = language === "ja" ? "ひよりに挨拶する" : "戳一下探头的妃爱";
  const isSection = variant === "section";
  const Container = isSection ? "aside" : "div";

  return (
    <Container
      className={`footer-mascot${isSection ? " footer-mascot--section" : ""}${layersReady ? " is-ready" : ""}${hopping ? " is-hopping" : ""}`}
      data-no-water-ripple="true"
      style={{
        "--mascot-hop-x": `${hopVector.x}px`,
        "--mascot-hop-tilt": `${hopVector.tilt}deg`,
      }}
    >
      <span
        className={`footer-mascot__note${reaction ? " is-visible" : ""}`}
        aria-live="polite"
      >
        {reaction}
      </span>
      <button
        type="button"
        className="footer-mascot__trigger"
        data-ui-sound="none"
        onClick={handleInteract}
        aria-label={label}
      >
        <span className="footer-mascot__stage" aria-hidden="true">
          <span className="footer-mascot__figure">
            <span className="footer-mascot__img" role="presentation">
              <span
                className="footer-mascot__layer footer-mascot__layer--base"
                style={{ backgroundImage: `url(${hiyoriBaseSrc})` }}
              />
              <span
                className="footer-mascot__layer footer-mascot__layer--eyes"
                style={{ backgroundImage: `url(${hiyoriEyesSrc})` }}
              />
              <span
                className="footer-mascot__layer footer-mascot__layer--bangs"
                style={{ backgroundImage: `url(${hiyoriBangsSrc})` }}
              />
              <span
                className="footer-mascot__layer footer-mascot__layer--ribbon-l"
                style={{ backgroundImage: `url(${hiyoriRibbonLSrc})` }}
              />
              <span
                className="footer-mascot__layer footer-mascot__layer--ribbon-r"
                style={{ backgroundImage: `url(${hiyoriRibbonRSrc})` }}
              />
              <span
                className="footer-mascot__layer footer-mascot__layer--ahoge"
                style={{ backgroundImage: `url(${hiyoriAhogeSrc})` }}
              />
            </span>
          </span>
        </span>
      </button>
    </Container>
  );
}
