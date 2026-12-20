import assert from "node:assert/strict";
import test from "node:test";
import { createDiscCoverController } from "../src/public/modules/music/disc-cover-controller.js";

const XLINK_NS = "http://www.w3.org/1999/xlink";

function createMockSvgDom() {
  const attrs = new Map();
  const nsAttrs = new Map();
  const labelCoverGroup = { style: { display: "none" } };
  const labelDefaultTypo = { style: { display: "" } };
  const labelCoverImg = {
    setAttribute(name, value) {
      attrs.set(name, value);
    },
    getAttribute(name) {
      return attrs.get(name) ?? null;
    },
    removeAttribute(name) {
      attrs.delete(name);
    },
    setAttributeNS(ns, name, value) {
      const localName = name.includes(":") ? name.split(":")[1] : name;
      nsAttrs.set(`${ns}:${localName}`, value);
      attrs.set(name, value);
    },
    removeAttributeNS(ns, localName) {
      nsAttrs.delete(`${ns}:${localName}`);
      attrs.delete(`xlink:${localName}`);
    },
    getAttributeNS(ns, localName) {
      return nsAttrs.get(`${ns}:${localName}`) ?? null;
    },
  };
  return { labelCoverGroup, labelCoverImg, labelDefaultTypo, attrs, nsAttrs };
}

function createFakeImageFactory(onSrc) {
  const loaders = [];
  const createImage = () => {
    const loader = {
      onload: null,
      onerror: null,
      complete: false,
      naturalWidth: 0,
      _src: "",
      get src() {
        return this._src;
      },
      set src(value) {
        this._src = value;
        if (onSrc) onSrc(this, value);
      },
      triggerLoad() {
        this.complete = true;
        this.naturalWidth = 640;
        this.onload?.();
      },
      triggerError() {
        this.complete = true;
        this.naturalWidth = 0;
        this.onerror?.();
      },
    };
    loaders.push(loader);
    return loader;
  };
  return { createImage, loaders };
}

function assertBaseColor(dom) {
  assert.equal(dom.labelCoverGroup.style.display, "none");
  assert.equal(dom.labelDefaultTypo.style.display, "");
  assert.equal(dom.labelCoverImg.getAttribute("href"), null);
  assert.equal(dom.labelCoverImg.getAttribute("xlink:href"), null);
  assert.equal(dom.labelCoverImg.getAttributeNS(XLINK_NS, "href"), null);
}

function assertShowingCover(dom, src) {
  assert.equal(dom.labelCoverGroup.style.display, "");
  assert.equal(dom.labelDefaultTypo.style.display, "none");
  assert.equal(dom.labelCoverImg.getAttribute("href"), src);
  assert.equal(dom.labelCoverImg.getAttributeNS(XLINK_NS, "href"), src);
}

test("slow initial load shows base color until onload fires", () => {
  const dom = createMockSvgDom();
  const { createImage, loaders } = createFakeImageFactory();
  const controller = createDiscCoverController({ ...dom, createImage });

  controller.update("/cover-a.webp");
  assert.equal(loaders.length, 1);
  assertBaseColor(dom);

  loaders[0].triggerLoad();
  assertShowingCover(dom, "/cover-a.webp");
});

test("switching from loaded track A to slow track B clears A immediately", () => {
  const dom = createMockSvgDom();
  const { createImage, loaders } = createFakeImageFactory();
  const controller = createDiscCoverController({ ...dom, createImage });

  controller.update("/cover-a.webp");
  loaders[0].triggerLoad();
  assertShowingCover(dom, "/cover-a.webp");

  controller.update("/cover-b.webp");
  assert.equal(loaders.length, 2);
  assertBaseColor(dom);

  loaders[1].triggerLoad();
  assertShowingCover(dom, "/cover-b.webp");
});

test("network error keeps base color and does not restore previous cover", () => {
  const dom = createMockSvgDom();
  const { createImage, loaders } = createFakeImageFactory();
  const controller = createDiscCoverController({ ...dom, createImage });

  controller.update("/cover-a.webp");
  loaders[0].triggerLoad();
  assertShowingCover(dom, "/cover-a.webp");

  controller.update("/cover-b.webp");
  assertBaseColor(dom);

  loaders[1].triggerError();
  assertBaseColor(dom);
});

test("rapid switch A -> B (slow) -> C (fast) ignores late B onload", () => {
  const dom = createMockSvgDom();
  const { createImage, loaders } = createFakeImageFactory();
  const controller = createDiscCoverController({ ...dom, createImage });

  controller.update("/cover-a.webp");
  loaders[0].triggerLoad();

  controller.update("/cover-b.webp");
  assertBaseColor(dom);

  controller.update("/cover-c.webp");
  loaders[2].triggerLoad();
  assertShowingCover(dom, "/cover-c.webp");

  // Late load from detached/superseded loader B must be ignored.
  assert.equal(loaders[1].onload, null);
  loaders[1].triggerLoad();
  assertShowingCover(dom, "/cover-c.webp");
});

test("rapid switch A -> B (slow) -> empty cover ignores late B onload", () => {
  const dom = createMockSvgDom();
  const { createImage, loaders } = createFakeImageFactory();
  const controller = createDiscCoverController({ ...dom, createImage });

  controller.update("/cover-a.webp");
  loaders[0].triggerLoad();

  controller.update("/cover-b.webp");
  controller.update("");
  assertBaseColor(dom);

  assert.equal(loaders[1].onload, null);
  loaders[1].triggerLoad();
  assertBaseColor(dom);
});

test("repeated update with same URL does not reload or flicker", () => {
  const dom = createMockSvgDom();
  const { createImage, loaders } = createFakeImageFactory();
  const controller = createDiscCoverController({ ...dom, createImage });

  controller.update("/cover-a.webp");
  controller.update("/cover-a.webp");
  assert.equal(loaders.length, 1);
  assertBaseColor(dom);

  loaders[0].triggerLoad();
  assertShowingCover(dom, "/cover-a.webp");

  controller.update("/cover-a.webp");
  assert.equal(loaders.length, 1);
  assertShowingCover(dom, "/cover-a.webp");
});

test("already-cached image displays synchronously and detaches handlers", () => {
  const dom = createMockSvgDom();
  let setCalls = 0;
  const origSetAttribute = dom.labelCoverImg.setAttribute.bind(dom.labelCoverImg);
  dom.labelCoverImg.setAttribute = (name, value) => {
    setCalls += 1;
    origSetAttribute(name, value);
  };

  const { createImage, loaders } = createFakeImageFactory((loader) => {
    loader.complete = true;
    loader.naturalWidth = 640;
  });
  const controller = createDiscCoverController({ ...dom, createImage });

  controller.update("/cover-cached.webp");
  assertShowingCover(dom, "/cover-cached.webp");
  assert.equal(loaders[0].onload, null);
  assert.equal(loaders[0].onerror, null);
  assert.equal(setCalls, 1);

  loaders[0].triggerLoad();
  assert.equal(setCalls, 1);
});

test("dispose cancels pending load so late onload is ignored", () => {
  const dom = createMockSvgDom();
  const { createImage, loaders } = createFakeImageFactory();
  const controller = createDiscCoverController({ ...dom, createImage });

  controller.update("/cover-a.webp");
  assertBaseColor(dom);

  controller.dispose();
  assert.equal(loaders[0].onload, null);
  assert.equal(loaders[0].onerror, null);
  loaders[0].triggerLoad();
  assertBaseColor(dom);
});
