import test from "node:test";
import assert from "node:assert/strict";
import { toMeasured, band } from "../web/measured.js";

const ring = [[-6.26, 53.35], [-6.259, 53.35], [-6.259, 53.3506]];
const outline = { geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } };
const tree = (lon, lat, p) => ({ geometry: { type: "Point", coordinates: [lon, lat] }, properties: p });

test("survey bands give their middle", () => {
  assert.deepEqual([band("10 to 15m"), band("3-6m"), band("00 to 05m"), band(null)], [12.5, 4.5, 2.5, 0]);
});
test("official outlines take heights from the mapped building there", () => {
  const base = { buildings: [{ p: [[10, -15], [20, -15], [20, -10]], h: 12.8, from: "storeys" }], trees: [] };
  const model = toMeasured(base, ring, { features: [outline] }, { features: [] });
  assert.deepEqual([model.buildings[0].h, model.buildings[0].from, model.buildings.length], [12.8, "storeys", 1]);
  assert.equal(toMeasured({ buildings: [], trees: [] }, ring, { features: [outline] }, {}).buildings[0].from, "guess");
});
test("surveyed trees replace mapped ones nearby", () => {
  const first = toMeasured({ buildings: [], trees: [] }, ring, {}, { features: [tree(-6.2595, 53.3502, { Height: "10 to 15m", Spread: "3-6m" })] });
  const [x, y] = first.trees[0];
  const model = toMeasured({ buildings: [], trees: [[x + 1, y], [x + 30, y]] }, ring, {}, { features: [tree(-6.2595, 53.3502, {})] });
  assert.equal(model.trees.length, 2);
  assert.equal(model.surveyed, 1);
});
test("a laser height wins over the mapped one", () => {
  const f = { ...outline, properties: { GUID: "a" } };
  const b = toMeasured({ buildings: [], trees: [] }, ring, { features: [f] }, {}, { a: 14.2 }).buildings[0];
  assert.deepEqual([b.h, b.from], [14.2, "laser"]);
});
