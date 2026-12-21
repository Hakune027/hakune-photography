import test from "node:test";
import assert from "node:assert/strict";
import {
  GLASS_TEXT_LIGHT_RADIUS,
  GLASS_TEXT_TRAIL_TTL_MS,
  buildActiveLightField,
  buildLightMaskImage,
  computeClipInset,
  computeLightsBoundingBox,
  interpolateTrailSteps,
  rectIntersectsBounds,
  shouldSpawnTrailPoint,
} from "../src/public/modules/shared/utils/glass-text-glow-math.js";

test("buildActiveLightField produces primary light and smoothly decaying expanding trail points", () => {
  const lights = buildActiveLightField(
    { x: 240, y: 180 },
    1,
    [
      { x: 200, y: 180, bornAt: 850, radius: 100, peakAlpha: 0.56 },
      { x: 160, y: 180, bornAt: 500, radius: 100, peakAlpha: 0.56 },
      { x: 100, y: 180, bornAt: 50, radius: 100, peakAlpha: 0.56 },
    ],
    1000,
    { radius: GLASS_TEXT_LIGHT_RADIUS, ttlMs: GLASS_TEXT_TRAIL_TTL_MS },
  );

  assert.equal(lights.length, 3);
  assert.equal(lights[0].isPrimary, true);
  assert.equal(lights[1].isPrimary, false);
  assert.equal(lights[2].isPrimary, false);
  assert.ok(lights[1].alpha > lights[2].alpha);
  assert.ok(lights[2].radius > lights[1].radius);
});

test("buildLightMaskImage composes continuous radial gradients for primary and trail lights", () => {
  assert.equal(buildLightMaskImage([]), "none");
  const mask = buildLightMaskImage([
    { x: 120.4, y: 80.2, radius: 112, alpha: 0.9, isPrimary: true },
    { x: 96.1, y: 80.2, radius: 104, alpha: 0.4, isPrimary: false },
  ]);

  assert.match(mask, /^radial-gradient\(circle 112px at 120\.5px 80px,/);
  assert.match(mask, /, radial-gradient\(circle 104px at 96px 80px,/);
});

test("bounds, trail spacing, and overflow clip inset preserve halo bleed inside containers", () => {
  assert.equal(shouldSpawnTrailPoint(null, 10, 10, 12), true);
  assert.equal(shouldSpawnTrailPoint({ x: 10, y: 10 }, 15, 14, 12), false);
  assert.equal(shouldSpawnTrailPoint({ x: 10, y: 10 }, 24, 10, 12), true);

  const interpolated = interpolateTrailSteps({ x: 0, y: 0 }, 80, 0, 20, 4);
  assert.deepEqual(interpolated, [
    { x: 20, y: 0 },
    { x: 40, y: 0 },
    { x: 60, y: 0 },
    { x: 80, y: 0 },
  ]);
  assert.deepEqual(interpolateTrailSteps({ x: 0, y: 0 }, 8, 0, 20, 4), []);

  const bounds = computeLightsBoundingBox([
    { x: 200, y: 150, radius: 100, alpha: 0.9 },
    { x: 140, y: 150, radius: 90, alpha: 0.4 },
  ]);
  assert.deepEqual(bounds, { minX: 50, minY: 50, maxX: 300, maxY: 250 });
  assert.equal(rectIntersectsBounds({ left: 10, right: 60, top: 100, bottom: 120, width: 50, height: 20 }, bounds), true);
  assert.equal(rectIntersectsBounds({ left: 0, right: 40, top: 100, bottom: 120, width: 40, height: 20 }, bounds), false);

  const clipped = computeClipInset(
    { left: 100, top: 90, right: 260, bottom: 110 },
    { left: 50, top: 100, right: 400, bottom: 500 },
    48,
  );
  assert.equal(clipped, "inset(10px -48px -48px -48px)");
  assert.equal(
    computeClipInset(
      { left: 100, top: 20, right: 260, bottom: 40 },
      { left: 50, top: 100, right: 400, bottom: 500 },
    ),
    "hidden",
  );
});
