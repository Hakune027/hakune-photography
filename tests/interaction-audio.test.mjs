import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createInteractionAudio, interactionSoundForControl } from "../src/public/interaction-audio.js";

const flushAudio = async () => { for (let step = 0; step < 12; step += 1) await Promise.resolve(); };
const shutterDuration = 0.31006802721088433;

function fixture({ suspended = false, resumeError = false, sampleError = false, pendingSample = false, failFirstSample = null } = {}) {
  let time = 0;
  let contexts = 0;
  let resume;
  let releaseSample;
  let fetches = 0;
  let decodes = 0;
  const nodes = [];
  const gains = [];
  const pans = [];
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connections: [], connect(target) { this.connections.push(target); return target; }, disconnect() {} });
  const source = () => {
    const value = { ...node(), frequency: param(), playbackRate: param(), started: false, stopped: false,
      start(at, offset) { this.started = true; this.offset = offset; }, stop(at) { this.stopAt = at; this.stopped = true; } };
    nodes.push(value);
    return value;
  };
  class AudioContext {
    constructor() { contexts += 1; this.state = suspended ? "suspended" : "running"; }
    sampleRate = 48000;
    currentTime = 1;
    destination = node();
    createGain() {
      const gain = { ...param(), setValueAtTime(value) { this.value = value; } };
      gains.push(gain);
      return { ...node(), gain };
    }
    createBiquadFilter() { return { ...node(), Q: param(), frequency: param() }; }
    createBuffer(channels, length) {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    }
    createBufferSource() { return source(); }
    decodeAudioData() {
      decodes += 1;
      if (failFirstSample === "decode" && decodes === 1) return Promise.reject(new Error("invalid audio"));
      return Promise.resolve({ duration: shutterDuration, recorded: true });
    }
    createOscillator() { const contact = source(); contact.kind = "contact"; return contact; }
    createStereoPanner() {
      return { ...node(), pan: { setValueCurveAtTime(values, start, duration) { pans.push({ values, start, duration }); } } };
    }
    resume() {
      if (resumeError) return Promise.reject(new Error("blocked"));
      return new Promise((resolve) => { resume = () => { this.state = "running"; resolve(); }; });
    }
    close() { this.state = "closed"; return Promise.resolve(); }
  }
  const host = {
    AudioContext, performance: { now: () => time }, document: { visibilityState: "visible" },
    fetch(url) {
      fetches += 1;
      assert.ok(url.endsWith("/audio/camera-shutter-v2.mp3"));
      if (sampleError || (failFirstSample === "network" && fetches === 1)) return Promise.reject(new Error("offline"));
      const response = { ok: !(failFirstSample === "http" && fetches === 1), arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) };
      return pendingSample ? new Promise((resolve) => { releaseSample = () => resolve(response); }) : Promise.resolve(response);
    },
  };
  return { host, nodes, pans, gains, contextCount: () => contexts, sampleCounts: () => [fetches, decodes],
    advance: (amount) => { time += amount; }, unlock: () => resume(), releaseSample: () => releaseSample() };
}

test("50 percent preserves the existing sound level and 100 percent leaves amplification headroom", () => {
  const f = fixture();
  const audio = createInteractionAudio({ host: f.host, volumes: { click: 0.5, shutter: 0.5, friction: 0.5 } });
  audio.play("select");
  assert.deepEqual(f.gains.slice(0, 3).map((gain) => gain.value), [1, 1, 1]);
  audio.setVolumes({ click: 1, shutter: 0.25, friction: 0 });
  assert.deepEqual(f.gains.slice(0, 3).map((gain) => gain.value), [2, 0.5, 0]);
  audio.destroy();
});

test("click, shutter, and friction use independent volume outputs", async () => {
  const f = fixture();
  const audio = createInteractionAudio({ host: f.host, volumes: { click: 0.2, shutter: 0.8, friction: 0.4 } });
  const reachesGain = (source, gain) => source.gain === gain || source.connections.some((target) => reachesGain(target, gain));
  audio.play("select");
  assert.deepEqual(f.gains.slice(0, 3).map((gain) => gain.value), [0.4, 1.6, 0.8]);
  assert.ok(f.nodes.every((source) => reachesGain(source, f.gains[0])), "both click layers use click volume");
  for (const gesture of ["sweep", "navigate"]) {
    f.advance(100);
    audio.play(gesture);
    assert.ok(reachesGain(f.nodes.at(-1), f.gains[2]), "route and image movement use friction volume");
  }
  f.advance(100);
  audio.play("open");
  await flushAudio();
  assert.ok(reachesGain(f.nodes.at(-1), f.gains[1]), "the recording uses shutter volume");
  audio.setVolumes({ click: 0, shutter: 0.8, friction: 0.4 });
  assert.deepEqual(f.gains.slice(0, 3).map((gain) => gain.value), [0, 1.6, 0.8]);
  const count = f.nodes.length;
  f.advance(100);
  audio.play("select");
  assert.equal(f.nodes.length, count);
  audio.play("open");
  await flushAudio();
  assert.equal(f.nodes.length, count + 1, "muting clicks leaves shutters available");
  audio.destroy();
});

test("muting only the shutter cancels its pending load without muting other sounds", async () => {
  const f = fixture({ pendingSample: true });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("open");
  await flushAudio();
  audio.setVolumes({ click: 0.3, shutter: 0, friction: 0.5 });
  audio.setVolumes({ click: 0.3, shutter: 0.7, friction: 0.5 });
  f.releaseSample();
  await flushAudio();
  assert.equal(f.nodes.length, 0, "re-enabling the shutter does not replay a previously muted opening");
  f.advance(100);
  audio.play("select");
  assert.equal(f.nodes.length, 2);
  audio.destroy();
});

test("zeroing all independent volumes cancels pending and active audio", async () => {
  const f = fixture({ pendingSample: true });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("select");
  f.advance(100);
  audio.play("sweep");
  f.advance(100);
  audio.play("open");
  await flushAudio();
  audio.setVolumes({ click: 0, shutter: 0, friction: 0 });
  f.releaseSample();
  await flushAudio();
  assert.deepEqual(f.gains.slice(0, 3).map((gain) => gain.value), [0, 0, 0]);
  assert.ok(f.nodes.every((source) => source.stopAt === undefined));
  assert.equal(f.nodes.filter((source) => source.buffer?.recorded).length, 0);
  f.advance(100);
  audio.play("select");
  assert.equal(f.nodes.length, 3);
  audio.setVolumes({ click: 0.5, shutter: 0.7, friction: 0.5 });
  audio.play("open");
  await flushAudio();
  assert.equal(f.gains[1].value, 1.4);
  assert.equal(f.nodes.at(-1).buffer.recorded, true);
  audio.destroy();
  const silent = fixture();
  createInteractionAudio({ host: silent.host, volumes: { click: 0, shutter: 0, friction: 0 } }).play("open");
  assert.equal(silent.contextCount(), 0);
});

test("audio is lazy, bounded, and throttles rapid gestures without queueing", async () => {
  const f = fixture();
  const audio = createInteractionAudio({ host: f.host });
  assert.equal(f.contextCount(), 0);
  audio.play("navigate");
  assert.equal(f.contextCount(), 1);
  assert.equal(f.nodes.length, 1);
  assert.ok(f.nodes[0].stopAt <= 1.32);
  audio.play("navigate");
  assert.equal(f.nodes.length, 1);
  f.advance(90);
  audio.play("open");
  await flushAudio();
  assert.equal(f.contextCount(), 1);
  assert.equal(f.nodes.length, 2);
  assert.ok(f.nodes.every((node) => node.started && node.stopped && node.stopAt <= 1 + Math.max(shutterDuration, 0.32)));
  audio.destroy();
});

test("muting cancels scheduled sources and prevents audio until re-enabled", async () => {
  const f = fixture();
  const audio = createInteractionAudio({ host: f.host });
  audio.play("open");
  await flushAudio();
  audio.setEnabled(false);
  assert.ok(f.nodes.every((node) => node.stopAt === undefined));
  f.advance(100);
  audio.play("navigate");
  assert.equal(f.nodes.length, 1);
  audio.setEnabled(true);
  audio.play("select");
  assert.equal(f.nodes.length, 3);
  audio.destroy();
  f.advance(100);
  audio.play("open");
  assert.equal(f.nodes.length, 3);
});

test("controls keep short taps while photo opening reuses the shutter recording", async () => {
  const f = fixture();
  const audio = createInteractionAudio({ host: f.host });
  audio.play("select");
  assert.equal(f.nodes.length, 2);
  assert.equal(f.nodes[1].kind, "contact");
  assert.ok(f.nodes.every((node) => node.started && node.stopAt <= 1.05));
  for (let opening = 0; opening < 2; opening += 1) {
    f.advance(100);
    audio.play("open");
    await flushAudio();
    const shutter = f.nodes.at(-1);
    assert.equal(shutter.buffer.recorded, true);
    assert.notEqual(shutter.kind, "contact");
    assert.equal(shutter.playbackRate.value, 1, "opening preserves the mechanical recording's pitch");
    assert.equal(shutter.offset, undefined, "opening includes the leading shutter click");
    assert.ok(Math.abs(shutter.stopAt - (1 + shutterDuration)) < 0.00001);
  }
  for (const gesture of ["navigate", "sweep"]) {
    f.advance(100);
    audio.play(gesture);
    assert.notEqual(f.nodes.at(-1).kind, "contact");
  }
  assert.equal(f.nodes.filter((node) => node.kind === "contact").length, 1);
  assert.deepEqual(f.sampleCounts(), [1, 1], "repeated openings reuse one local recording");
  audio.setEnabled(false);
  assert.ok(f.nodes.every((node) => node.stopAt === undefined));
  audio.destroy();
});

test("closing is not a sound gesture and cannot create or play shutter audio", async () => {
  const f = fixture();
  const audio = createInteractionAudio({ host: f.host });
  audio.play("close");
  await flushAudio();
  assert.equal(f.contextCount(), 0);
  assert.equal(f.nodes.length, 0);
  assert.equal(interactionSoundForControl(control({ sound: "close" }), { isTrusted: true, button: 0 }), null);
  audio.destroy();
});

test("the supplied shutter recording is packaged as a local MP3 asset", () => {
  const mp3 = readFileSync(new URL("../src/public/audio/camera-shutter-v2.mp3", import.meta.url));
  assert.ok(mp3.length > 1000);
  assert.ok(mp3.toString("ascii", 0, 3) === "ID3" || (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0));
});

test("brief first-gesture loading preserves the complete shutter attack", async () => {
  const f = fixture({ pendingSample: true });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("open");
  await flushAudio();
  f.advance(100);
  f.releaseSample();
  await flushAudio();
  assert.equal(f.nodes.length, 1);
  assert.equal(f.nodes[0].offset, undefined);
  assert.equal(f.nodes[0].stopAt, 1 + shutterDuration);
  audio.destroy();
});

for (const reason of ["mute", "expired", "destroy", "newer gesture", "stop"]) {
  test(`loading a shutter never replays after ${reason}`, async () => {
    const f = fixture({ pendingSample: true });
    const audio = createInteractionAudio({ host: f.host });
    audio.play("open");
    await flushAudio();
    if (reason === "mute") audio.setEnabled(false);
    if (reason === "expired") f.advance(250);
    if (reason === "destroy") audio.destroy();
    if (reason === "stop") audio.stop();
    if (reason === "newer gesture") { f.advance(100); audio.play("select"); }
    f.releaseSample();
    await flushAudio();
    assert.equal(f.nodes.filter((node) => node.buffer?.recorded).length, 0);
    audio.destroy();
  });
}

for (const failure of ["network", "http", "decode"]) {
  test(`a ${failure} failure retries only on the next opening and then caches the recording`, async () => {
    const f = fixture({ failFirstSample: failure });
    const audio = createInteractionAudio({ host: f.host });
    audio.play("open");
    await flushAudio();
    assert.equal(f.nodes.length, 0);
    assert.equal(f.sampleCounts()[0], 1, "failure does not start an automatic retry");
    f.advance(100);
    audio.play("open");
    await flushAudio();
    assert.equal(f.nodes.length, 1);
    assert.equal(f.nodes[0].buffer.recorded, true);
    f.advance(100);
    audio.play("open");
    await flushAudio();
    assert.equal(f.nodes.length, 2);
    assert.deepEqual(f.sampleCounts(), [2, failure === "decode" ? 2 : 1]);
    audio.destroy();
  });
}

test("a failed control-triggered preload can recover on a later photo opening", async () => {
  const f = fixture({ failFirstSample: "network" });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("select");
  await flushAudio();
  assert.equal(f.nodes.length, 2);
  f.advance(100);
  audio.play("open");
  await flushAudio();
  assert.equal(f.nodes.at(-1).buffer.recorded, true);
  assert.deepEqual(f.sampleCounts(), [2, 1]);
  audio.destroy();
});

test("audio permission does not retry a failed opening until a new gesture", async () => {
  const f = fixture({ suspended: true, failFirstSample: "network" });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("open");
  await flushAudio();
  f.unlock();
  await flushAudio();
  assert.equal(f.sampleCounts()[0], 1);
  assert.equal(f.nodes.length, 0);
  f.advance(100);
  audio.play("open");
  await flushAudio();
  assert.equal(f.nodes.length, 1);
  assert.deepEqual(f.sampleCounts(), [2, 1]);
  audio.destroy();
});

test("openings during loading share the request and only the latest gesture plays", async () => {
  const f = fixture({ pendingSample: true });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("open");
  await flushAudio();
  f.advance(100);
  audio.play("open");
  await flushAudio();
  assert.equal(f.sampleCounts()[0], 1);
  f.releaseSample();
  await flushAudio();
  assert.equal(f.nodes.length, 1);
  assert.deepEqual(f.sampleCounts(), [1, 1]);
  audio.stop();
  assert.equal(f.nodes[0].stopAt, undefined, "closing cancels an already playing shutter");
  audio.destroy();
});

test("a missing shutter recording leaves controls and navigation working", async () => {
  const f = fixture({ sampleError: true });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("open");
  await flushAudio();
  assert.equal(f.nodes.length, 0);
  f.advance(100);
  audio.play("select");
  assert.equal(f.nodes.length, 2);
  f.advance(100);
  audio.play("sweep");
  assert.equal(f.nodes.length, 3);
  audio.destroy();
});

test("paper friction swells through the stroke without a button-like attack", () => {
  const f = fixture();
  const audio = createInteractionAudio({ host: f.host });
  for (const gesture of ["navigate", "sweep"]) {
    audio.play(gesture);
    const samples = f.nodes.at(-1).buffer.getChannelData(0);
    const meanSquare = (start, end) => {
      const slice = samples.slice(Math.floor(samples.length * start), Math.floor(samples.length * end));
      return slice.reduce((sum, value) => sum + value * value, 0) / slice.length;
    };
    assert.equal(Math.abs(samples[0]), 0);
    assert.ok(Math.abs(samples.at(-1)) < 0.00001);
    assert.ok(meanSquare(0, 0.08) < meanSquare(0.42, 0.58) * 0.05);
    assert.ok(meanSquare(0.92, 1) < meanSquare(0.42, 0.58) * 0.05);
    f.advance(100);
  }
  assert.equal(f.nodes.length, 2, "each navigation gesture uses one friction source, without an impact layer");
  audio.destroy();
});

test("red-line audio lasts 320 ms, reverses direction, and replaces preceding gestures", () => {
  const f = fixture();
  const audio = createInteractionAudio({ host: f.host });
  audio.prepare();
  assert.equal(f.nodes.length, 0, "unlocking route audio stays silent");
  audio.play("select");
  audio.play("sweep", { direction: "forward", replace: true });
  assert.equal(f.nodes[0].stopAt, undefined, "a route stroke cancels the preceding gesture");
  assert.equal(f.nodes[1].stopAt, undefined, "a route stroke also cancels the contact layer");
  assert.equal(f.nodes[2].stopAt, 1.32);
  assert.equal(f.pans[0].duration, 0.32);
  assert.ok(f.pans[0].values[0] < 0 && f.pans[0].values.at(-1) > 0);
  audio.play("sweep", { direction: "back", replace: true });
  assert.equal(f.nodes[2].stopAt, undefined);
  assert.ok(f.pans[1].values[0] > 0 && f.pans[1].values.at(-1) < 0);
  audio.destroy();
});

test("suspended audio resumes once for the latest gesture", async () => {
  const f = fixture({ suspended: true });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("navigate");
  assert.equal(f.nodes.length, 0);
  f.unlock();
  await Promise.resolve();
  assert.equal(f.nodes.length, 1);
  audio.destroy();
});

test("first-gesture audio startup joins the red line without extending its stroke", async () => {
  const f = fixture({ suspended: true });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("sweep");
  f.advance(100);
  f.unlock();
  await Promise.resolve();
  assert.equal(f.nodes[0].offset, 0.1);
  assert.ok(Math.abs(f.nodes[0].stopAt - 1.22) < 0.00001);
  assert.ok(Math.abs(f.pans[0].duration - 0.22) < 0.00001);
  audio.destroy();
});

for (const reason of ["mute", "hidden", "expired", "destroy", "stop"]) {
  test(`pending audio never replays after ${reason}`, async () => {
    const f = fixture({ suspended: true });
    const audio = createInteractionAudio({ host: f.host });
    audio.play("navigate");
    if (reason === "mute") audio.setEnabled(false);
    if (reason === "hidden") f.host.document.visibilityState = "hidden";
    if (reason === "expired") f.advance(250);
    if (reason === "destroy") audio.destroy();
    if (reason === "stop") audio.stop();
    f.unlock();
    await Promise.resolve();
    assert.equal(f.nodes.length, 0);
    audio.destroy();
  });
}

test("unsupported, rejected and initially disabled audio stay harmless", async () => {
  assert.doesNotThrow(() => createInteractionAudio({ host: {} }).play("select"));
  const f = fixture({ resumeError: true, suspended: true });
  const audio = createInteractionAudio({ host: f.host });
  audio.play("open");
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(f.nodes.length, 0);
  audio.destroy();
  const disabled = fixture();
  createInteractionAudio({ host: disabled.host, enabled: false }).play("select");
  assert.equal(disabled.contextCount(), 0);
});

function control({ tag = "BUTTON", sound, group = false, ...attributes } = {}) {
  return {
    tagName: tag, disabled: attributes.disabled, target: attributes.target,
    getAttribute: (key) => attributes[key] ?? null,
    hasAttribute: (key) => key in attributes,
    closest: (selector) => selector === "[data-ui-sound]"
      ? (sound ? { getAttribute: () => sound } : null) : (group ? {} : null),
  };
}

test("only deliberate supported controls sound; disabled and modified clicks are silent", () => {
  const event = { isTrusted: true, button: 0 };
  assert.equal(interactionSoundForControl(control({ sound: "select" }), event), "select");
  assert.equal(interactionSoundForControl(control({ tag: "A", href: "#/archive" }), event), "navigate");
  assert.equal(interactionSoundForControl(control({ tag: "A", href: "https://example.com" }), event), null);
  assert.equal(interactionSoundForControl(control({ sound: "none" }), event), null);
  assert.equal(interactionSoundForControl(control({ sound: "select", disabled: true }), event), null);
  assert.equal(interactionSoundForControl(control({ sound: "select", "aria-disabled": "true" }), event), null);
  assert.equal(interactionSoundForControl(control({ sound: "select" }), { ...event, ctrlKey: true }), null);
  assert.equal(interactionSoundForControl(control({ sound: "select" }), { ...event, isTrusted: false }), null);
  assert.equal(interactionSoundForControl(control({ sound: "select", group: true, "aria-pressed": "true" }), event), null);
  assert.equal(interactionSoundForControl(control({ sound: "select", "aria-pressed": "true" }), event), "select");
  assert.equal(interactionSoundForControl(control({ tag: "SELECT", sound: "select" }), { isTrusted: true }), "select");
});

test("current-page navigation stays silent across home aliases and collection routes", () => {
  const event = { isTrusted: true, button: 0 };
  const home = { page: "home", anchor: "top" };
  for (const href of ["#", "#/", "#top", "#collections", "#recent"]) {
    assert.equal(interactionSoundForControl(control({ tag: "A", href }), event, home), null, href);
  }
  for (const page of ["collections", "archive", "about"]) {
    assert.equal(interactionSoundForControl(control({ tag: "A", href: `#/${page}` }), event, { page }), null);
  }
  const collection = { page: "collection", id: "light-city-distance" };
  assert.equal(interactionSoundForControl(control({ tag: "A", href: "#/collection/light-city-distance" }), event, collection), null);
  assert.equal(interactionSoundForControl(control({ tag: "A", href: "#/archive" }), event, home), "navigate");
  assert.equal(interactionSoundForControl(control({ tag: "A", href: "#top" }), event, { page: "archive" }), "navigate");
  assert.equal(interactionSoundForControl(control({ tag: "A", href: "#/collection/other" }), event, collection), "navigate");
});
