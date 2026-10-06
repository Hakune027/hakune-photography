import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalizeSoundVolumes } from "../../../../shared/interaction-sound-settings.js";
import { PUBLIC_SOUND_STORAGE_KEY, readStoredChoice, writeStoredValue } from "../../../../shared/preferences.js";
import { createInteractionAudio, interactionSoundForControl } from "../../../interaction-audio.js";
import { isSameRenderedRoute, routeFromHashValue } from "../../../route-utils.js";

export function useInteractionSound({ preview = false, volumes, legacyVolume } = {}) {
  const [enabled, setEnabled] = useState(() => readStoredChoice(PUBLIC_SOUND_STORAGE_KEY, ["on", "off"], "on") === "on");
  const audioRef = useRef(null);
  const levels = useMemo(() => normalizeSoundVolumes(volumes, legacyVolume), [volumes, legacyVolume]);
  const volumesRef = useRef(levels);
  useEffect(() => {
    volumesRef.current = levels;
    audioRef.current?.setVolumes(levels);
  }, [levels]);
  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.visibilityState === "hidden") audioRef.current?.stop();
    };
    const stop = () => audioRef.current?.stop();
    document.addEventListener("visibilitychange", stopWhenHidden);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", stopWhenHidden);
      window.removeEventListener("pagehide", stop);
      audioRef.current?.destroy();
      audioRef.current = null;
    };
  }, []);
  const playSound = useCallback((name, options) => {
    if (preview || !enabled) return;
    if (!audioRef.current) audioRef.current = createInteractionAudio({ volumes: volumesRef.current });
    audioRef.current.play(name, options);
  }, [enabled, preview]);
  const stopSound = useCallback(() => audioRef.current?.stop(), []);
  // Route effects keep a stable callback and reuse only gesture-unlocked audio.
  // Visiting a shared URL or receiving a Studio update must not start sound.
  const playTransitionSound = useCallback((direction, animated) => {
    if (!preview) audioRef.current?.play(animated ? "sweep" : "navigate", { direction, replace: true });
  }, [preview]);
  const toggleSound = useCallback(() => {
    const next = !enabled;
    audioRef.current?.setEnabled(next);
    writeStoredValue(PUBLIC_SOUND_STORAGE_KEY, next ? "on" : "off");
    setEnabled(next);
    if (next && !preview) {
      if (!audioRef.current) audioRef.current = createInteractionAudio({ volumes: volumesRef.current });
      audioRef.current.play("select");
    }
  }, [enabled, preview]);
  const handleSoundClick = useCallback((event, currentRoute) => {
    const control = event.target.closest?.("button, a[href]");
    if (!control || !event.currentTarget.contains(control)) return;
    const sound = interactionSoundForControl(control, event, currentRoute);
    if (sound && control.tagName === "A" && currentRoute
      && !isSameRenderedRoute(currentRoute, routeFromHashValue(control.getAttribute("href")))) {
      if (!preview && enabled) {
        if (!audioRef.current) audioRef.current = createInteractionAudio({ volumes: volumesRef.current });
        audioRef.current.prepare();
      }
      return;
    }
    if (sound) playSound(sound);
  }, [enabled, playSound, preview]);
  const handleSoundChange = useCallback((event) => {
    if (event.target.tagName !== "SELECT") return;
    const sound = interactionSoundForControl(event.target, event);
    if (sound) playSound(sound);
  }, [playSound]);
  return { soundEnabled: enabled, toggleSound, playSound, stopSound, playTransitionSound, handleSoundClick, handleSoundChange };
}
