import { PUBLIC_SOUND_STORAGE_KEY, readStoredChoice } from "../../../../shared/preferences.js";

let sharedContext = null;
let noiseBuffer = null;

function isMascotSoundAllowed() {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (document.visibilityState === "hidden") return false;
  if (window.location?.search?.includes("studioPreview")) return false;
  return readStoredChoice(PUBLIC_SOUND_STORAGE_KEY, ["on", "off"], "on") === "on";
}

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedContext || sharedContext.state === "closed") {
    sharedContext = new AudioCtx();
    noiseBuffer = null;
  }
  return sharedContext;
}

function getMicroNoiseBuffer(ctx) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.max(1, Math.ceil(ctx.sampleRate * 0.03));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const decay = 1 - i / length;
    data[i] = (Math.random() * 2 - 1) * decay * decay;
  }
  noiseBuffer = buffer;
  return buffer;
}

function renderPokePop(ctx) {
  const start = ctx.currentTime;
  const jitter = 0.96 + Math.random() * 0.08;

  // Soft bouncy upward marimba/bubble pop ("poko~")
  const bodyOsc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  bodyOsc.type = "sine";
  bodyOsc.frequency.setValueAtTime(480 * jitter, start);
  bodyOsc.frequency.exponentialRampToValueAtTime(750 * jitter, start + 0.052);
  bodyOsc.frequency.exponentialRampToValueAtTime(670 * jitter, start + 0.115);

  bodyGain.gain.setValueAtTime(0.0001, start);
  bodyGain.gain.linearRampToValueAtTime(0.115, start + 0.01);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);

  bodyOsc.connect(bodyGain).connect(ctx.destination);
  bodyOsc.onended = () => {
    bodyOsc.disconnect();
    bodyGain.disconnect();
  };
  bodyOsc.start(start);
  bodyOsc.stop(start + 0.125);

  // Delicate warm overtone shimmer for plush chibi character
  const overOsc = ctx.createOscillator();
  const overFilter = ctx.createBiquadFilter();
  const overGain = ctx.createGain();
  overOsc.type = "triangle";
  overOsc.frequency.setValueAtTime(720 * jitter, start + 0.006);
  overOsc.frequency.exponentialRampToValueAtTime(1120 * jitter, start + 0.068);

  overFilter.type = "lowpass";
  overFilter.frequency.setValueAtTime(2200, start);

  overGain.gain.setValueAtTime(0.0001, start + 0.006);
  overGain.gain.linearRampToValueAtTime(0.032, start + 0.018);
  overGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);

  overOsc.connect(overFilter).connect(overGain).connect(ctx.destination);
  overOsc.onended = () => {
    overOsc.disconnect();
    overFilter.disconnect();
    overGain.disconnect();
  };
  overOsc.start(start + 0.006);
  overOsc.stop(start + 0.09);
}

function renderMiniCameraSnap(ctx) {
  const start = ctx.currentTime;
  const jitter = 0.97 + Math.random() * 0.06;
  const buffer = getMicroNoiseBuffer(ctx);

  // Two crisp miniature mechanical clicks ("ka-cha")
  const ticks = [
    { offset: 0, freq: 2700, gain: 0.095, dur: 0.018 },
    { offset: 0.034, freq: 3600, gain: 0.115, dur: 0.022 },
  ];
  for (const tick of ticks) {
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(tick.freq * jitter, start + tick.offset);
    filter.Q.setValueAtTime(1.4, start + tick.offset);

    gain.gain.setValueAtTime(0.0001, start + tick.offset);
    gain.gain.linearRampToValueAtTime(tick.gain, start + tick.offset + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + tick.offset + tick.dur);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(start + tick.offset);
    src.stop(start + tick.offset + tick.dur + 0.004);
  }

  // Tiny cheerful chime pip right on shutter release
  const pipOsc = ctx.createOscillator();
  const pipGain = ctx.createGain();
  pipOsc.type = "sine";
  pipOsc.frequency.setValueAtTime(860 * jitter, start + 0.032);
  pipOsc.frequency.exponentialRampToValueAtTime(1060 * jitter, start + 0.105);

  pipGain.gain.setValueAtTime(0.0001, start + 0.032);
  pipGain.gain.linearRampToValueAtTime(0.055, start + 0.042);
  pipGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.115);

  pipOsc.connect(pipGain).connect(ctx.destination);
  pipOsc.onended = () => {
    pipOsc.disconnect();
    pipGain.disconnect();
  };
  pipOsc.start(start + 0.032);
  pipOsc.stop(start + 0.12);
}

export function playMascotSound(kind = "poke") {
  if (!isMascotSoundAllowed()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const playNow = () => {
      if (ctx.state !== "running") return;
      if (kind === "camera") renderMiniCameraSnap(ctx);
      else renderPokePop(ctx);
    };
    if (ctx.state === "running") {
      playNow();
    } else {
      Promise.resolve(ctx.resume()).then(playNow).catch(() => {});
    }
  } catch {
    // Audio is strictly optional and must never interrupt interaction.
  }
}
