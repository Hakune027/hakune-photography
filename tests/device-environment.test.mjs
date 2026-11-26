import test from "node:test";
import assert from "node:assert/strict";
import { resolveDeviceEnvironment } from "../src/shared/device-environment.js";

test("classifies desktop with fine hover pointer", () => {
  const env = resolveDeviceEnvironment({
    viewportWidth: 1440,
    viewportHeight: 900,
    maxTouchPoints: 0,
    primaryFineHover: true,
    anyFineHover: true,
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
  });

  assert.equal(env.deviceType, "desktop");
  assert.equal(env.isDesktop, true);
  assert.equal(env.isTablet, false);
  assert.equal(env.isPhone, false);
  assert.equal(env.isCompactLayout, false);
  assert.equal(env.hasTouch, false);
  assert.equal(env.activeInput, "pointer");
  assert.equal(env.hoverCapable, true);
});

test("classifies phone in portrait and landscape as phone + touch", () => {
  const portrait = resolveDeviceEnvironment({
    viewportWidth: 390,
    viewportHeight: 844,
    maxTouchPoints: 5,
    primaryNoHover: true,
    primaryCoarse: true,
    anyCoarse: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
  });
  assert.equal(portrait.deviceType, "phone");
  assert.equal(portrait.isCompactLayout, true);
  assert.equal(portrait.hoverCapable, false);

  const landscape = resolveDeviceEnvironment({
    viewportWidth: 844,
    viewportHeight: 390,
    maxTouchPoints: 5,
    primaryNoHover: true,
    primaryCoarse: true,
    anyCoarse: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
  });
  assert.equal(landscape.deviceType, "phone");
  assert.equal(landscape.isCompactLayout, false);
  assert.equal(landscape.hoverCapable, false);
});

test("classifies wide-screen iPadOS tablet as tablet + non-hover touch (not desktop)", () => {
  const ipad = resolveDeviceEnvironment({
    viewportWidth: 1024,
    viewportHeight: 768,
    maxTouchPoints: 5,
    primaryNoHover: true,
    primaryCoarse: true,
    anyCoarse: true,
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
  });

  assert.equal(ipad.deviceType, "tablet");
  assert.equal(ipad.isTablet, true);
  assert.equal(ipad.isDesktop, false);
  assert.equal(ipad.isCompactLayout, false);
  assert.equal(ipad.hasTouch, true);
  assert.equal(ipad.activeInput, "touch");
  assert.equal(ipad.hoverCapable, false);
});

test("classifies Android/stylus tablet with mixed media queries as tablet + non-hover touch", () => {
  const stylusTablet = resolveDeviceEnvironment({
    viewportWidth: 1280,
    viewportHeight: 800,
    maxTouchPoints: 10,
    primaryFineHover: false,
    primaryNoHover: false,
    primaryCoarse: true,
    anyCoarse: true,
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pad) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
  });

  assert.equal(stylusTablet.deviceType, "tablet");
  assert.equal(stylusTablet.isCompactLayout, false);
  assert.equal(stylusTablet.hoverCapable, false);
});

test("tablet with attached trackpad/mouse switches hover capability dynamically by active pointer", () => {
  const baseSignals = {
    viewportWidth: 1180,
    viewportHeight: 820,
    maxTouchPoints: 5,
    primaryNoHover: true,
    primaryCoarse: true,
    anyFineHover: true,
    anyCoarse: true,
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15",
  };

  const usingTouch = resolveDeviceEnvironment({ ...baseSignals, lastPointerType: "touch" });
  assert.equal(usingTouch.deviceType, "tablet");
  assert.equal(usingTouch.activeInput, "touch");
  assert.equal(usingTouch.hoverCapable, false);

  const usingMouse = resolveDeviceEnvironment({ ...baseSignals, lastPointerType: "mouse" });
  assert.equal(usingMouse.deviceType, "tablet");
  assert.equal(usingMouse.activeInput, "pointer");
  assert.equal(usingMouse.hoverCapable, true);
});

test("touchscreen desktop laptop keeps desktop hover with mouse and switches to touch when touched", () => {
  const baseSignals = {
    viewportWidth: 1536,
    viewportHeight: 864,
    maxTouchPoints: 10,
    primaryFineHover: true,
    anyFineHover: true,
    anyCoarse: true,
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
  };

  const initial = resolveDeviceEnvironment(baseSignals);
  assert.equal(initial.deviceType, "desktop");
  assert.equal(initial.hasTouch, true);
  assert.equal(initial.hoverCapable, true);

  const touched = resolveDeviceEnvironment({ ...baseSignals, lastPointerType: "touch" });
  assert.equal(touched.deviceType, "desktop");
  assert.equal(touched.activeInput, "touch");
  assert.equal(touched.hoverCapable, false);
});
