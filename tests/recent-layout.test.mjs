import assert from "node:assert/strict";
import test from "node:test";
import {
  buildRecentRows,
  homeHeroDisplayPhotoIds,
  recentDisplayPhotoIds,
  recentPairStyle,
  recentPhotoRatio,
} from "../src/public/modules/home/utils/recent-layout.js";

function work(id, shape, dimensions) {
  return { id, shape, dimensions };
}

test("recent layout keeps wide photos on their own rows without stranding compact photos", () => {
  const rows = buildRecentRows([
    work("a", "portrait", "800 × 1000"),
    work("b", "wide", "1600 × 900"),
    work("c", "landscape", "1200 × 900"),
    work("d", "portrait", "800 × 1000"),
    work("e", "wide", "1600 × 900"),
    work("f", "square", "1000 × 1000"),
  ]);

  assert.deepEqual(rows.map((row) => row.map(({ work: item }) => item.id)), [
    ["a", "c"],
    ["b"],
    ["d", "f"],
    ["e"],
  ]);
  assert.deepEqual(rows.flat().map(({ displayIndex }) => displayIndex), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(rows.flat().map(({ sourceIndex }) => sourceIndex), [0, 2, 1, 3, 5, 4]);
});

test("recent layout preserves odd compact leftovers and source ordering", () => {
  const rows = buildRecentRows([
    work("a", "portrait", "800 × 1000"),
    work("b", "landscape", "1200 × 900"),
    work("c", "portrait", "800 × 1000"),
  ]);

  assert.deepEqual(rows.map((row) => row.map(({ work: item }) => item.id)), [["a", "b"], ["c"]]);
});

test("recent pair sizing uses intrinsic ratios and keeps both columns within the existing clamp", () => {
  assert.equal(recentPhotoRatio(work("wide", "wide", "4000 × 1000")), 2.4);
  assert.equal(recentPhotoRatio(work("tall", "portrait", "1000 × 4000")), 0.55);
  assert.equal(recentPhotoRatio(work("fallback", "portrait", "")), 0.8);

  assert.deepEqual(recentPairStyle([
    { ratio: 2.4 },
    { ratio: 0.55 },
  ]), {
    gridTemplateColumns: "minmax(0, 0.680fr) minmax(0, 0.320fr)",
  });
  assert.equal(recentPairStyle([{ ratio: 1 }]), undefined);
});

test("home display photo sequences follow visual row order and keep the hero first without duplicates", () => {
  const recentWorks = [
    work("a", "portrait", "800 × 1000"),
    work("b", "wide", "1600 × 900"),
    work("c", "landscape", "1200 × 900"),
    work("d", "portrait", "800 × 1000"),
  ];

  assert.deepEqual(recentDisplayPhotoIds(recentWorks), ["a", "c", "b", "d"]);
  assert.deepEqual(homeHeroDisplayPhotoIds(work("hero", "landscape", "1200 × 900"), recentWorks), [
    "hero",
    "a",
    "c",
    "b",
    "d",
  ]);
  assert.deepEqual(homeHeroDisplayPhotoIds(work("b", "wide", "1600 × 900"), recentWorks), [
    "b",
    "a",
    "c",
    "d",
  ]);
  assert.deepEqual(homeHeroDisplayPhotoIds(null, recentWorks), []);
});
