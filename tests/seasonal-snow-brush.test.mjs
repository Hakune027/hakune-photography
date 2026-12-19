import assert from "node:assert/strict";
import test from "node:test";
import {
  FIELD_BINS,
  SNOW_BRUSH_RADIUS_PX,
  SurfacePhysics,
} from "../src/public/modules/shared/utils/seasonal-engine.js";

function createSurface({ left = 0, width, surfaceY = 200, depth = 0.6 }) {
  const snow = new Float32Array(FIELD_BINS).fill(depth);
  return {
    rect: {
      left,
      right: left + width,
      top: surfaceY,
      bottom: surfaceY + 40,
      width,
      height: 40,
    },
    surfaceY,
    visible: true,
    hasSnow: true,
    snow,
    settlingSnow: [],
  };
}

function clearedPixelSpan(surface) {
  let minIdx = FIELD_BINS;
  let maxIdx = -1;
  for (let i = 0; i < FIELD_BINS; i++) {
    if (surface.snow[i] === 0) {
      if (i < minIdx) minIdx = i;
      if (i > maxIdx) maxIdx = i;
    }
  }
  if (maxIdx < minIdx) return 0;
  return ((maxIdx - minIdx) / (FIELD_BINS - 1)) * surface.rect.width;
}

test("brushSnow clears a consistent CSS-pixel span on wide and narrow surfaces", () => {
  const wide = createSurface({ width: 1400, depth: 0.6 });
  const narrow = createSurface({ width: 240, depth: 0.6 });
  const physics = new SurfacePhysics();

  physics.visible = [wide];
  physics.brushSnow(700, 196, 6, 0, 16, () => {});
  const wideSpan = clearedPixelSpan(wide);

  physics.visible = [narrow];
  physics.brushSnow(120, 196, 6, 0, 16, () => {});
  const narrowSpan = clearedPixelSpan(narrow);

  const expectedMax = SNOW_BRUSH_RADIUS_PX * 2;
  assert.ok(wideSpan > 0 && wideSpan <= expectedMax + 1e-6, `expected wide span <= ${expectedMax}, got ${wideSpan}`);
  assert.ok(wideSpan < 40, `expected wide span < 40px, got ${wideSpan}`);
  assert.ok(narrowSpan > 0 && narrowSpan <= expectedMax + 1e-6, `expected narrow span <= ${expectedMax}, got ${narrowSpan}`);
  assert.ok(narrowSpan < 40, `expected narrow span < 40px, got ${narrowSpan}`);
  assert.ok(Math.abs(wideSpan - narrowSpan) < 8, `expected similar spans, got wide=${wideSpan} narrow=${narrowSpan}`);
});

test("brushSnow enforces tight vertical bounds and triggers onKick on contact", () => {
  const physics = new SurfacePhysics();

  // Cursor 20px below surfaceY should not clear snow.
  const belowSurface = createSurface({ width: 400, surfaceY: 200, depth: 0.6 });
  physics.visible = [belowSurface];
  physics.brushSnow(200, 220, 5, 0, 16, () => {
    assert.fail("should not kick snow when cursor is 20px below surfaceY");
  });
  assert.equal(clearedPixelSpan(belowSurface), 0);

  // Cursor 20px above thin snow (depth 0.2 * 16 = 3.2px) should not clear snow.
  const aboveThinSnow = createSurface({ width: 400, surfaceY: 200, depth: 0.2 });
  physics.visible = [aboveThinSnow];
  physics.brushSnow(200, 180, 5, 0, 16, () => {
    assert.fail("should not kick snow when cursor is 20px above thin snow");
  });
  assert.equal(clearedPixelSpan(aboveThinSnow), 0);

  // Cursor directly over the snow band should clear snow and trigger onKick.
  const origRandom = Math.random;
  Math.random = () => 0;
  let kicks = 0;
  try {
    const directHit = createSurface({ width: 400, surfaceY: 200, depth: 0.6 });
    physics.visible = [directHit];
    physics.brushSnow(200, 195, 5, 0, 16, () => {
      kicks += 1;
    });
    assert.ok(clearedPixelSpan(directHit) > 0, "expected snow to be cleared on direct hit");
    assert.ok(kicks > 0, "expected onKick to fire on direct hit");
  } finally {
    Math.random = origRandom;
  }
});
