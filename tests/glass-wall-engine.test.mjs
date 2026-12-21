import assert from "node:assert/strict";
import test from "node:test";
import {
  createDropletSystem,
  createGlassPaneLayout,
  createMistField,
  extractSoftPhotoTint,
  glassFrameDelta,
  stampMistTrail,
  stampMistWipe,
  stepDropletSystem,
  stepMistCondensation,
} from "../src/public/modules/shared/utils/glass-wall-math.js";

const normalized = n => Number.isFinite(n) && n >= 0 && n <= 1;

test("rain uses even refresh intervals and retains elapsed time on high refresh screens", () => {
  for (const [hz, stride] of [[30,1], [60,1], [90,1], [120,2], [144,2], [165,2], [240,3], [300,3]]) {
    let last = null, seconds = 0;
    for (let i = 0; i <= hz * 2; i++) {
      const now = Math.round(i * 10000 / hz) / 10;
      const dt = glassFrameDelta(last, now);
      assert.equal(dt !== null, i % stride === 0, `${hz} Hz callback ${i}`);
      if (dt === null) continue;
      seconds += dt;
      last = now;
    }
    assert.ok(Math.abs(seconds - 2) < 1e-9);
  }
  assert.equal(glassFrameDelta(null, 9000), 0);
  assert.equal(glassFrameDelta(100, 9000), .05);
});

test("cached mist texture matches the simulation after trails and condensation", () => {
  const field = createMistField(144, 90);
  const check = () => assert.deepEqual(field.pixels, Uint8Array.from(field.data, x => Math.round(x * 255)));
  check();
  stampMistTrail(field, .2, .1, .7, .8);
  check();
  stepMistCondensation(field, 1 / 30);
  check();
});

for (const [width, height] of [[1440, 900], [1920, 1200], [768, 1024], [390, 844]]) {
  test(`glass panes tile ${width}x${height} deterministically`, () => {
    const layout = createGlassPaneLayout(width, height);
    assert.deepEqual(createGlassPaneLayout(width, height), layout);
    const { verticalSeams, horizontalSeams, panes } = layout;
    for (const [seams, limit] of [[verticalSeams, width], [horizontalSeams, height]]) {
      assert.ok(seams.length > 0);
      seams.forEach((n, i) => {
        assert.ok(Number.isFinite(n) && n > (seams[i - 1] ?? 0) && n < limit);
      });
    }

    const xs = [0, ...verticalSeams, width];
    const ys = [0, ...horizontalSeams, height];
    assert.equal(panes.length, (xs.length - 1) * (ys.length - 1));
    for (const [j, y] of ys.slice(0, -1).entries()) {
      for (const [i, x] of xs.slice(0, -1).entries()) {
        const pane = panes.find(p => p.x === x && p.y === y);
        assert.ok(pane && pane.w > 0 && pane.h > 0);
        assert.ok(Math.abs(x + pane.w - xs[i + 1]) < 1e-9);
        assert.ok(Math.abs(y + pane.h - ys[j + 1]) < 1e-9);
      }
    }
  });
}

test("resting mist is lighter in the center than along the perimeter", () => {
  const { base, data, cols, rows } = createMistField();
  assert.deepEqual(data, base);
  assert.ok(base.every(normalized));
  const center = [];
  const edges = [];
  base.forEach((value, i) => {
    const x = Math.abs((i % cols + 0.5) / cols - 0.5);
    const y = Math.abs((Math.floor(i / cols) + 0.5) / rows - 0.5);
    if (x < 0.25 && y < 0.15) center.push(value);
    if (Math.max(x, y) > 0.4) edges.push(value);
  });
  const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
  assert.ok(mean(center) > 0.2 && mean(center) < 0.45);
  assert.ok(mean(edges) > mean(center) + 0.28);
});

test("a local wipe marks the field dirty and repeated wipes stay bounded", () => {
  const field = createMistField(101, 101);
  field.dirty = false;
  stampMistWipe(field, 0.5, 0.5);
  assert.equal(field.dirty, true);
  for (const i of [5100, 5101, 5201]) assert.ok(field.data[i] < 0.04);
  assert.equal(field.data[0], field.base[0]);
  for (let i = 0; i < 10; i++) stampMistWipe(field, 0.5, 0.5, 0.06, 2);
  assert.ok(field.data.every(normalized));
});

test("a single long diagonal stroke clears every cell along its path", () => {
  const field = createMistField(101, 101);
  stampMistTrail(field, 0.1, 0.1, 0.9, 0.9);
  for (let i = 10; i <= 90; i++) {
    const k = i * field.cols + i;
    assert.ok(field.data[k] < 0.04, `gap at ${i}`);
  }
  assert.equal(field.data[100], field.base[100]);
});

test("mist returns gradually to near baseline in nine seconds and tolerates a time spike", () => {
  for (const dt of [1 / 30, 30]) {
    const field = createMistField(41, 41);
    stampMistWipe(field, 0.5, 0.5, 0.2, 1);
    const { data, base } = field;
    const center = Math.floor(data.length / 2);
    for (let frame = 0; frame < Math.ceil(9 / dt); frame++) {
      const previous = data.slice();
      stepMistCondensation(field, dt);
      assert.ok(data.every((n, i) => normalized(n) && n >= previous[i] && n <= base[i]));
      if (frame === 0 && dt < 1) assert.ok(data[center] > 0 && data[center] < base[center] / 2);
    }
    assert.ok(data.every((n, i) => n >= base[i] * 0.98));
  }
});

function checkDrops(system) {
  assert.equal(system.runners.length, 0);
  for (const drop of system.staticBeads) {
    assert.ok(normalized(drop.x) && normalized(drop.y));
    const pixels = drop.r * system.height;
    const [min, max] = drop.sliding ? [2.65, 4.2] : [0.85, 2.7];
    assert.ok(Number.isFinite(pixels) && pixels >= min - 1e-9 && pixels <= max + 1e-9);
    assert.ok(normalized(drop.opacity));
    assert.equal("refract" in drop, false);
    const [minStretch, maxStretch] = drop.sliding ? [1.2, 1.42] : [1, 1.16];
    assert.ok(drop.stretch >= minStretch && drop.stretch <= maxStretch);
  }
}

test("mobile limits bead count and creates no separate runners", () => {
  const desktop = createDropletSystem(1440, 900);
  const mobile = createDropletSystem(1440, 900, true);
  assert.ok(mobile.staticBeads.length < desktop.staticBeads.length);
  assert.equal(desktop.runners.length, 0);
  assert.equal(mobile.runners.length, 0);
});

test("beads grow in mist, slide once heavy enough, clear mist, and stay bounded through time spikes", () => {
  for (const system of [createDropletSystem(1440, 900), createDropletSystem(390, 844, true)]) {
    checkDrops(system);
    const field = createMistField(120, 80);
    let expectedTime = 0;
    let sawSlide = false;
    for (let i = 0; i < 600; i++) {
      const dt = i % 50 === 0 ? 30 : 0.05;
      stepDropletSystem(system, dt, field);
      expectedTime += Math.min(0.05, Math.max(0, dt));
      if (system.staticBeads.some(drop => drop.sliding)) sawSlide = true;
      checkDrops(system);
    }
    assert.ok(Math.abs(system.time - expectedTime) < 1e-9);
    assert.ok(sawSlide);
  }
});

test("wiping mist prevents a resting bead from growing and shrinks it back", () => {
  const system = createDropletSystem(1440, 900);
  const field = createMistField(101, 101);
  const bead = system.staticBeads[0];
  bead.x = 0.5;
  bead.y = 0.5;
  bead.r = 2.2 / system.height;
  bead.sliding = false;
  stampMistWipe(field, 0.5, 0.5, 0.12, 1);
  const before = bead.r;
  stepDropletSystem(system, 0.05, field);
  assert.ok(bead.r < before && !bead.sliding);
});

for (const mode of ["light", "dark"]) {
  test(`${mode} tint ignores invalid samples and softens neon red`, () => {
    const invalid = [null, {}, { r: NaN, g: 0, b: 0 }, { r: 0, g: -1, b: 256 }];
    for (const samples of [undefined, null, {}, [], invalid]) {
      const { r, g, b, strength } = extractSoftPhotoTint(samples, mode);
      assert.ok([r, g, b].every(normalized));
      assert.equal(strength, 0);
    }
    const red = { r: 255, g: 0, b: 0 };
    const tint = extractSoftPhotoTint([red], mode);
    assert.deepEqual(extractSoftPhotoTint([...invalid, red], mode), tint);
    const { r, g, b, strength } = tint;
    assert.ok([r, g, b].every(normalized));
    assert.ok(strength > 0 && strength <= 0.5);
    assert.ok(r > g && r > b && Math.max(r, g, b) - Math.min(r, g, b) < 0.15);
    const brightness = 0.213 * r + 0.715 * g + 0.072 * b;
    assert.ok(mode === "light" ? brightness > 0.8 : brightness < 0.2);
  });
}
