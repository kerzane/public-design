import test from "node:test";
import assert from "node:assert/strict";
import { hectares, selfIntersects, overlaps, problem } from "../web/geo.js";

// Roughly a 100 m square in Dublin.
const square = [[-6.26, 53.35], [-6.2585, 53.35], [-6.2585, 53.3509], [-6.26, 53.3509]];
const shift = (dx) => square.map(([x, y]) => [x + dx, y]);

test("area of a 100 m square is about a hectare", () => {
  assert.ok(Math.abs(hectares(square) - 1) < 0.05);
});
test("bow tie crosses itself", () => {
  assert.equal(selfIntersects([square[0], square[2], square[1], square[3]]), true);
  assert.equal(selfIntersects(square), false);
});
test("overlap is detected", () => {
  assert.equal(overlaps(square, shift(0.0007)), true);
  assert.equal(overlaps(square, shift(0.01)), false);
});
test("outline limits", () => {
  assert.equal(problem(square), "");
  assert.match(problem(square.slice(0, 2)), /three/);
  assert.match(problem([[-6.3, 53.3], [-6.2, 53.3], [-6.2, 53.4]]), /Too big/);
});
