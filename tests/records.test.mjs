import test from "node:test";
import assert from "node:assert/strict";
import { applyRecords } from "../web/records.js";

const square = (x) => [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]];
const toXY = (x, y) => [x, y];

test("records match by name nearby, or by the outline at the spot, and drop old roofs", () => {
  const buildings = [{ name: "Hotel", p: square(0), h: 13, from: "laser", roof: {} }, { name: "Hotel", p: square(500), h: 9 },
    { p: square(100), h: 3 }, { p: square(200), h: 5 }];
  const { buildings: out, used } = applyRecords(buildings, toXY, [
    { name: "Hotel", at: [5, 5], h: 26, ref: "a", note: "" }, { at: [105, 5], h: 8, ref: "b", note: "" }]);
  assert.deepEqual(out.map((b) => b.h), [26, 9, 8, 5]);
  assert.ok(!("roof" in out[0]) && out[0].from === "record");
  assert.equal(used.length, 2);
  assert.equal(buildings[0].h, 13);
});
