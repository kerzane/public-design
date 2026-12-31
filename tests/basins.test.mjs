import test from "node:test";
import assert from "node:assert/strict";
import { basins, measure } from "../web/basins.js";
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
