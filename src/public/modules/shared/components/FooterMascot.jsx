import { useCallback, useEffect, useRef, useState } from "react";
import hiyoriPeekSrc from "../../../../assets/hiyori-peek.png";

const REACTIONS = {
  zh: ["Hiyo~", "♪", "咔嚓", "…？", "♡"],
  ja: ["Hiyo~", "♪", "パシャッ", "…？", "♡"],
};

export function FooterMascot({ language = "zh", variant = "footer" }) {
  const [hopping, setHopping] = useState(false);
  const [hopVector, setHopVector] = useState({ x: 0, tilt: 0 });
  const [reaction, setReaction] = useState("");
  const reactionIndexRef = useRef(0);
  const hopTimerRef = useRef(null);
  const noteTimerRef = useRef(null);

  useEffect(() => () => {
    if (hopTimerRef.current) window.clearTimeout(hopTimerRef.current);
    if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
  }, []);

  const handleInteract = useCallback((event) => {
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
      hopTimerRef.current = window.setTimeout(() => setHopping(false), 540);
      noteTimerRef.current = window.setTimeout(() => setReaction(""), 1850);
    });
  }, [language]);

  const label = language === "ja" ? "ひよりに挨拶する" : "戳一下探头的妃爱";
  const isSection = variant === "section";
  const Container = isSection ? "aside" : "div";

  return (
    <Container
      className={`footer-mascot${isSection ? " footer-mascot--section" : ""}${hopping ? " is-hopping" : ""}`}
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
            <img
              className="footer-mascot__img"
              src={hiyoriPeekSrc}
              alt=""
              width="280"
              height="192"
              decoding="async"
              loading="lazy"
              draggable={false}
            />
          </span>
        </span>
      </button>
    </Container>
  );
}
