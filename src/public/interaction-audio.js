import { isSameRenderedRoute, routeFromHashValue } from "./route-utils.js";
import { normalizeSoundVolumes, soundVolumeGain, SOUND_VOLUME_KEYS } from "../shared/interaction-sound-settings.js";

// Fine paper friction: grain swells through a stroke instead of striking at onset.
// The sweep follows the existing 320 ms red line. Controls use a dry tap;
// opening a photo uses the supplied shutter recording at its original pitch.
const photoSoundUrl = new URL("./audio/camera-shutter-v2.mp3", import.meta.url).href;
const controlTap = { volumeKey: "click", duration: 0.045, frequency: 1500, endFrequency: 1000, gain: 0.325, contact: true, contactGain: 0.225 };
const gestures = {
  select: controlTap,
  navigate: { volumeKey: "friction", duration: 0.22, frequency: 2400, endFrequency: 3400, gain: 0.25 },
  open: { volumeKey: "shutter", sample: true, duration: 0.31006802721088433, rate: 1, gain: 0.95 },
  sweep: { volumeKey: "friction", duration: 0.32, frequency: 2300, endFrequency: 3800, gain: 0.38, pan: 0.72 },
};

export function createInteractionAudio({ host = globalThis.window, enabled = true, volumes } = {}) {
  volumes = normalizeSoundVolumes(volumes);
  let context = null;
  const soundOutputs = new Map();
  let disposed = false;
  let request = 0;
  let latestVolumeKey = null;
  let lastPlayedAt = -Infinity;
  let photoSound = null;
  const buffers = new Map();
  const sources = new Set();
  const now = () => host?.performance?.now() ?? Date.now();
  const visible = () => host?.document?.visibilityState !== "hidden";

  function stop() {
    request += 1;
    latestVolumeKey = null;
    for (const source of sources) {
      try { source.stop(); } catch { /* Already ended. */ }
    }
    sources.clear();
  }

  function render(gesture, direction, offset = 0) {
    const soundOutput = soundOutputs.get(gesture.volumeKey);
    const start = context.currentTime;
    const remaining = gesture.duration - offset;
    let buffer = buffers.get(gesture.duration);
    if (!buffer) {
      buffer = context.createBuffer(1, Math.ceil(context.sampleRate * gesture.duration), context.sampleRate);
      const samples = buffer.getChannelData(0);
      let fiber = 0.8;
      let nextFiber = 0.8;
      const grainSize = Math.max(1, Math.round(context.sampleRate * 0.003));
      for (let index = 0; index < samples.length; index += 1) {
        if (index % grainSize === 0) {
          fiber = nextFiber;
          nextFiber = 0.55 + Math.random() * 0.45;
        }
        const progress = index / (samples.length - 1);
        const pressure = gesture.contact ? 1 : Math.pow(Math.sin(Math.PI * progress), 1.6);
        const texture = fiber + (nextFiber - fiber) * (index % grainSize) / grainSize;
        samples[index] = (Math.random() * 2 - 1) * (gesture.contact ? 1 : texture) * pressure;
      }
      buffers.set(gesture.duration, buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const highpass = context.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 850;
    highpass.Q.value = 0.5;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = gesture.contact ? 0.55 : 0.45;
    const initialFrequency = gesture.frequency * Math.pow(gesture.endFrequency / gesture.frequency, offset / gesture.duration);
    filter.frequency.setValueAtTime(initialFrequency, start);
    filter.frequency.exponentialRampToValueAtTime(gesture.endFrequency, start + remaining);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gesture.gain, start + Math.min(gesture.contact ? 0.006 : 0.008, remaining / 2));
    if (gesture.contact) {
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + remaining);
      source.connect(filter).connect(envelope);
    } else source.connect(highpass).connect(filter).connect(envelope);
    let panner = null;
    if (gesture.pan && typeof context.createStereoPanner === "function") {
      panner = context.createStereoPanner();
      const sign = direction === "back" ? -1 : 1;
      const positions = Float32Array.from({ length: 64 }, (_, index) => {
        const progress = (offset + remaining * index / 63) / gesture.duration;
        const position = progress * progress * (3 - 2 * progress);
        return sign * gesture.pan * (position * 2 - 1);
      });
      panner.pan.setValueCurveAtTime(positions, start, remaining);
      envelope.connect(panner).connect(soundOutput);
    } else envelope.connect(soundOutput);
    sources.add(source);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      highpass.disconnect();
      filter.disconnect();
      envelope.disconnect();
      panner?.disconnect();
    };
    source.start(start, offset);
    source.stop(start + remaining);

    // Restore the original short wooden contact only for control feedback.
    if (gesture.contact && offset < 0.04) {
      const contact = context.createOscillator();
      const damping = context.createGain();
      contact.type = "sine";
      const progress = Math.min(1, offset / 0.035);
      contact.frequency.setValueAtTime(155 * Math.pow(75 / 155, progress), start);
      contact.frequency.exponentialRampToValueAtTime(75, start + Math.max(0.001, 0.035 - offset));
      damping.gain.setValueAtTime(0, start);
      damping.gain.linearRampToValueAtTime(gesture.contactGain * Math.pow(0.0001 / gesture.contactGain, offset / 0.04), start + Math.min(0.004, (0.04 - offset) / 2));
      damping.gain.exponentialRampToValueAtTime(0.0001, start + 0.04 - offset);
      contact.connect(damping).connect(soundOutput);
      sources.add(contact);
      contact.onended = () => {
        sources.delete(contact);
        contact.disconnect();
        damping.disconnect();
      };
      contact.start(start);
      contact.stop(start + remaining);
    }
  }

  function renderPhotoSound(gesture, buffer) {
    const remaining = buffer.duration / gesture.rate;
    if (remaining <= 0) return;
    const source = context.createBufferSource();
    const envelope = context.createGain();
    const start = context.currentTime;
    source.buffer = buffer;
    source.playbackRate.value = gesture.rate;
    envelope.gain.setValueAtTime(gesture.gain, start);
    source.connect(envelope).connect(soundOutputs.get(gesture.volumeKey));
    sources.add(source);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      envelope.disconnect();
    };
    source.start(start);
    source.stop(start + remaining);
  }

  function loadPhotoSound() {
    if (disposed) return Promise.resolve(null);
    if (!photoSound) {
      photoSound = Promise.resolve().then(() => host.fetch(photoSoundUrl))
        .then((response) => response.ok ? response.arrayBuffer() : Promise.reject())
        .then((data) => disposed ? null : context.decodeAudioData(data))
        .catch(() => {
          // A later deliberate opening may retry; never replay this gesture.
          photoSound = null;
          return null;
        });
    }
    return photoSound;
  }

  function ensureContext() {
    const AudioContext = host?.AudioContext || host?.webkitAudioContext;
    if (!AudioContext) return false;
    if (!context) {
      context = new AudioContext({ latencyHint: "interactive" });
      for (const key of SOUND_VOLUME_KEYS) {
        const soundOutput = context.createGain();
        soundOutput.gain.value = soundVolumeGain(volumes[key]);
        soundOutput.connect(context.destination);
        soundOutputs.set(key, soundOutput);
      }
      // Fetch only a local asset after a deliberate gesture. Controls never
      // wait for it, and repeated photo openings reuse the decoded recording.
      loadPhotoSound();
    }
    return true;
  }

  function prepare() {
    if (disposed || !enabled || !visible()) return;
    try {
      if (ensureContext() && context.state !== "running") Promise.resolve(context.resume()).catch(() => {});
    } catch { /* Preparing audio never emits a sound or delays a click. */ }
  }

  function play(name = "select", { direction = "forward", replace = false } = {}) {
    const gesture = gestures[name];
    if (disposed || !enabled || !visible() || !gesture || volumes[gesture.volumeKey] === 0) return;
    const requestedAt = now();
    if (!replace && requestedAt - lastPlayedAt < 80) return;
    try {
      if (!ensureContext()) return;
      if (replace) stop();
      lastPlayedAt = requestedAt;
      latestVolumeKey = gesture.volumeKey;
      const currentRequest = ++request;
      const photoLoading = gesture.sample ? loadPhotoSound() : null;
      const playIfCurrent = (photoBuffer) => {
        const elapsed = Math.max(0, now() - requestedAt) / 1000;
        // Never replay an old gesture after audio permission, mute, or tab changes.
        if (disposed || !enabled || volumes[gesture.volumeKey] === 0 || !visible() || currentRequest !== request
          || elapsed > 0.2 || elapsed >= gesture.duration || context.state !== "running") return;
        try {
          if (gesture.sample) {
            // Keep the shutter's leading click intact after a brief startup.
            if (photoBuffer) renderPhotoSound(gesture, photoBuffer);
          } else {
            // Procedural route audio joins the current stroke after startup.
            render(gesture, direction, elapsed);
          }
        } catch { /* Audio must never interrupt navigation. */ }
      };
      const whenReady = () => photoLoading ? photoLoading.then(playIfCurrent) : playIfCurrent();
      if (context.state === "running") whenReady();
      else Promise.resolve(context.resume()).then(whenReady).catch(() => {});
    } catch { /* Unsupported or blocked audio is silently optional. */ }
  }

  return {
    play,
    prepare,
    stop,
    setVolumes(values) {
      volumes = normalizeSoundVolumes(values);
      if (latestVolumeKey && volumes[latestVolumeKey] === 0) {
        request += 1;
        latestVolumeKey = null;
      }
      for (const [key, soundOutput] of soundOutputs) {
        soundOutput.gain.setValueAtTime(soundVolumeGain(volumes[key]), context.currentTime);
      }
      if (SOUND_VOLUME_KEYS.every((key) => volumes[key] === 0)) stop();
    },
    setEnabled(value) {
      enabled = Boolean(value);
      if (!enabled) stop();
    },
    destroy() {
      disposed = true;
      stop();
      buffers.clear();
      soundOutputs.clear();
      try { Promise.resolve(context?.close()).catch(() => {}); } catch { /* Already closed. */ }
    },
  };
}

export function interactionSoundForControl(control, event, currentRoute) {
  if (!control || !event.isTrusted || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
    || (event.button !== undefined && event.button !== 0)
    || control.disabled || control.getAttribute("aria-disabled") === "true") return null;
  const href = control.getAttribute("href");
  // Current-page links may still scroll to an anchor, but do not sweep a page.
  if (control.tagName === "A" && href?.startsWith("#") && currentRoute
    && isSameRenderedRoute(currentRoute, routeFromHashValue(href))) return null;
  const explicit = control.closest("[data-ui-sound]")?.getAttribute("data-ui-sound");
  if (explicit === "none") return null;
  if (explicit && gestures[explicit]) {
    if (control.getAttribute("aria-pressed") === "true" && explicit === "select"
      && control.closest('[role="group"]')) return null;
    return explicit;
  }
  return control.tagName === "A" && href?.startsWith("#") && control.target !== "_blank"
    && !control.hasAttribute("download") ? "navigate" : null;
}
