import test from "node:test";
import assert from "node:assert/strict";
import { applyReadings } from "../web/photos.js";

test("readings go on the building at the spot, and single walls by their midpoint", () => {
  const square = (x) => [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]];
  const model = { buildings: [{ p: square(0) }, { p: square(100) }] };
  const out = applyReadings(model, (x, y) => [x, y], [{ name: "A", at: [5, 5], face: { wall: "a" }, walls: [{ at: [10, 5], wall: "b" }] }]);
  assert.equal(out.buildings[0].face.wall, "a");
  assert.equal(out.buildings[0].faces[1].wall, "b");
  assert.equal(out.buildings[1].face, undefined);
  assert.equal(out.read.length, 1);
});
