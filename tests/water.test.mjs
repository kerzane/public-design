import test from "node:test";
import assert from "node:assert/strict";
import { water, bridged } from "../web/water.js";
import { move } from "../web/walk.js";

// A river running north-south between x = 0 and 20, with a bridge along y = 0.
const model = { water: [[[0, -50], [20, -50], [20, 50], [0, 50]]], roads: [{ p: [[-30, 0], [50, 0]], w: 6 }] };

test("you can't walk into water, but you can cross the bridge", () => {
  const w = water(model);
  assert.ok(move([-5, 20], [30, 20], [], w.blocks)[0] < 0);
  assert.equal(move([-5, 0], [30, 0], [], w.blocks)[0], 30);
  assert.ok(Math.abs(move([10, 0], [10, 30], [], w.blocks)[1]) <= 3);
});
test("the sea is on the right of the coastline", () => {
  const w = water({ water: [], roads: [], coast: [[[0, 0], [10, 0]]] });
  assert.equal(w.wet(5, -3), true);
  assert.equal(w.wet(5, 3), false);
});
test("bridges stay level with the banks", () => {
  const ground = (x) => (x > 0 && x < 20 ? -4 : 1);
  const floor = bridged(model, water(model).wet, ground);
  assert.equal(floor(10, 0), 1);
  assert.equal(floor(10, 20), -4);
});
