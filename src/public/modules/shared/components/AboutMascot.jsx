import { useCallback, useEffect, useRef, useState } from "react";
import { playMascotSound } from "../utils/mascot-sound.js";
import hiyoriCameraBaseSrc from "../../../../assets/hiyori-camera-base.png";
import hiyoriCameraPropSrc from "../../../../assets/hiyori-camera-prop.png";
import hiyoriCameraRibbonLSrc from "../../../../assets/hiyori-camera-ribbon-l.png";
import hiyoriCameraRibbonRSrc from "../../../../assets/hiyori-camera-ribbon-r.png";
import hiyoriCameraAhogeSrc from "../../../../assets/hiyori-camera-ahoge.png";

const CAMERA_REACTIONS = {
  zh: ["咔嚓 ♪", "拍下来了！", "Hiyo~", "笑一个~"],
  ja: ["パシャッ ♪", "撮れたよ！", "Hiyo~", "はいチーズ~"],
};

const CLICK_COOLDOWN_MS = 320;
const SNAP_DURATION_MS = 620;

export function AboutMascot({ language = "zh" }) {
  const [snapping, setSnapping] = useState(false);
  const [hopVector, setHopVector] = useState({ x: 0, tilt: 0 });
  const [reaction, setReaction] = useState("");
  const indexRef = useRef(0);
  const lastInteractAtRef = useRef(0);
  const snapTimerRef = useRef(null);
  const noteTimerRef = useRef(null);

  useEffect(() => () => {
    if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
  }, []);

  const handleSnap = useCallback((event) => {
    const now = Date.now();
    if (now - lastInteractAtRef.current < CLICK_COOLDOWN_MS) return;
    lastInteractAtRef.current = now;
    playMascotSound("camera");

    const rect = event.currentTarget?.getBoundingClientRect?.();
    const hasPointer = rect && rect.width > 0 && Number.isFinite(event.clientX) && event.clientX > 0;
    const nx = hasPointer
      ? Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1))
      : 0;
    const nextVector = {
      x: Number((-nx * 2.2).toFixed(2)),
      tilt: Number((-nx * 2.8).toFixed(2)),
    };

    const pool = language === "ja" ? CAMERA_REACTIONS.ja : CAMERA_REACTIONS.zh;
    const nextNote = pool[indexRef.current % pool.length];
    indexRef.current += 1;

    setSnapping(false);
    setHopVector(nextVector);
    if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);

    window.requestAnimationFrame(() => {
      setSnapping(true);
      setReaction(nextNote);
      snapTimerRef.current = window.setTimeout(() => setSnapping(false), SNAP_DURATION_MS);
      noteTimerRef.current = window.setTimeout(() => setReaction(""), 1900);
    });
  }, [language]);

  const label = language === "ja" ? "カメラを持ったひより" : "举着相机的妃爱";

  return (
    <aside
      className={`about-mascot${snapping ? " is-snapping" : ""}`}
      data-no-water-ripple="true"
      style={{
        "--mascot-hop-x": `${hopVector.x}px`,
        "--mascot-hop-tilt": `${hopVector.tilt}deg`,
      }}
    >
      <span
        className={`about-mascot__note${reaction ? " is-visible" : ""}`}
        aria-live="polite"
      >
        {reaction}
      </span>
      <button
        type="button"
        className="about-mascot__trigger"
        data-ui-sound="none"
        onClick={handleSnap}
        aria-label={label}
      >
        <span className="about-mascot__img" role="presentation">
          <span
            className="about-mascot__layer about-mascot__layer--base"
            style={{ backgroundImage: `url(${hiyoriCameraBaseSrc})` }}
          />
          <span
            className="about-mascot__layer about-mascot__layer--camera"
            style={{ backgroundImage: `url(${hiyoriCameraPropSrc})` }}
          />
          <span
            className="about-mascot__layer about-mascot__layer--ribbon-l"
            style={{ backgroundImage: `url(${hiyoriCameraRibbonLSrc})` }}
          />
          <span
            className="about-mascot__layer about-mascot__layer--ribbon-r"
            style={{ backgroundImage: `url(${hiyoriCameraRibbonRSrc})` }}
          />
          <span
            className="about-mascot__layer about-mascot__layer--ahoge"
            style={{ backgroundImage: `url(${hiyoriCameraAhogeSrc})` }}
          />
        </span>
      </button>
    </aside>
  );
}
