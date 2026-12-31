import test from "node:test";
import assert from "node:assert/strict";
import { basins, measure, carve, surface } from "../web/basins.js";
import { bridged, structure } from "../web/water.js";
import { level } from "../web/ground.js";

const ring = [[-20, -20], [20, -20], [20, 20], [-20, 20]];
// A 4 m grid that drops 3 m inside the outline.
const grid = { x: -40, y: -40, step: 4, cols: 21, rows: 21, z: [] };
for (let j = 0; j < 21; j++)
  for (let i = 0; i < 21; i++) grid.z.push(Math.abs(-40 + i * 4) < 20 && Math.abs(-40 + j * 4) < 20 ? -1 : 2);
const model = { water: [ring], ground: grid };

test("a dry basin takes its levels from the ground, with a level quay up to the edge", () => {
  const found = measure(model, 0);
  assert.deepEqual(found, { i: 0, rim: 2, bed: -1 });
  const dry = basins({ ...model, basins: [found] }, (x, y) => level(grid, x, y));
  assert.equal(dry.height(0, 0), -1);
  assert.equal(dry.height(20.5, 0), 2);
  assert.equal(dry.height(35, 0), 2);
});

test("ground with no drop still gets a bed below the rim", () => {
  const flat = { water: [ring], ground: { ...grid, z: grid.z.map(() => 1) } };
  assert.equal(measure(flat, 0).bed, -1.5);
});

test("cutting out a basin leaves distant ground in big pieces", () => {
  const dry = basins({ ...model, basins: [measure(model, 0)] }, () => 0);
  const out = carve([[[-2000, -30], [2000, -30], [0, 300]]], dry);
  assert.ok(out.length < 20000, `${out.length} pieces`);
  assert.ok(!out.some((t) => dry.within((t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3)));
});

test("water sits level below its edge, and bridges over it get a slab and parapets", () => {
  const found = surface(model, ring);
  assert.equal(found.rim, 2);
  assert.ok(found.bed <= 0.8);
  const crossing = { roads: [{ p: [[-30, 0], [30, 0]], w: 6 }] };
  const wet = (x, y) => Math.abs(x) < 20 && Math.abs(y) < 20;
  const parts = structure(bridged(crossing, wet, () => 2).decks, wet);
  assert.ok(parts.slabs.length > 10);
  assert.ok(parts.parapets.every((p) => Math.abs(Math.abs(p.a[1]) - 3.5) < 1e-6));
  assert.equal(parts.piers.length, 2);
});
