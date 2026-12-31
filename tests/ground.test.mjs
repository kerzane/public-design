import test from "node:test";
import assert from "node:assert/strict";
import { level, split } from "../web/ground.js";
import { groundGrid } from "../web/measured.js";
import { fetchGround } from "../api/heights.js";

test("level follows the grid and is flat without one", () => {
  const g = { x: 0, y: 0, step: 4, cols: 2, rows: 2, z: [0, 4, 8, 12] };
  assert.equal(level(g, 2, 0), 2);
  assert.equal(level(g, 0, 2), 4);
  assert.equal(level(g, 2, 2), 6);
  assert.ok(Math.abs(level(g, 99, 99) - 12) < 0.001);
  assert.equal(level(null, 5, 5), 0);
});
test("split shortens edges, but not far outside the box", () => {
  const near = split([[[0, 0], [10, 0], [0, 10]]], 3);
  assert.ok(near.length > 10);
  assert.equal(split([[[50, 50], [60, 50], [50, 60]]], 3, [0, 0, 20, 20]).length, 1);
});
const ring = [[-6.267, 53.348], [-6.266, 53.348], [-6.266, 53.349], [-6.267, 53.349]];
test("the grid is relative to the middle of the site, and dropped if mostly unscanned", () => {
  const g = groundGrid(ring, (lon) => 5 + (lon + 6.2665) * 1000);
  assert.equal(g.datum, 5);
  assert.equal(g.z.length, g.cols * g.rows);
  assert.ok(g.z[0] < 0 && g.z[g.cols - 1] > 0);
  assert.equal(groundGrid(ring, () => NaN), null);
  const half = groundGrid(ring, (lon) => (lon < -6.2664 ? 5 : NaN));
  assert.ok(half.covered >= 50 && half.covered < 90);
  assert.ok(half.z.every((h) => h === 0));
});
test("coarse data fills in, meeting the laser ground without a step", () => {
  const none = groundGrid(ring, () => NaN, () => 40);
  assert.equal(none.datum, 40);
  assert.equal(none.covered, 0);
  assert.ok(none.coarse && none.z.every((h) => h === 0));
  const half = groundGrid(ring, (lon) => (lon < -6.2664 ? 5 : NaN), () => 40);
  assert.ok(half.z.every((h) => h === 0));
});
test("ground files are read and blended; gaps are NaN", async () => {
  const read = async (path) => path === "/cells/-1254_10669.json"
    ? Response.json({ ground: Array(64 * 112).fill(42) }) : new Response("", { status: 404 });
  const at = await fetchGround([53.347, -6.268, 53.348, -6.266], read);
  assert.ok(Math.abs(at(-1253.5 * 0.005, 10669.5 * 0.005) - 4.2) < 1e-9);
  assert.ok(Number.isNaN(at(-6.2, 53.3)));
});
