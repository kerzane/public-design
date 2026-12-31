import test from "node:test";
import assert from "node:assert/strict";
import { toModel, rings, height, query, frame } from "../web/model.js";

const ring = [[-6.26, 53.35], [-6.259, 53.35], [-6.259, 53.3506]];
const pts = (list) => list.map(([lon, lat]) => ({ lon, lat }));

test("height prefers what is mapped and says where it came from", () => {
  assert.deepEqual(height({ height: "12 m" }), { h: 12, from: "mapped" });
  assert.equal(height({ "building:levels": "3" }).from, "storeys");
  assert.equal(height({ building: "yes" }).from, "guess");
});
test("split outer ways are joined, open ones dropped", () => {
  const a = pts([[0, 0], [1, 0], [1, 1]]), b = pts([[0, 0], [0, 1], [1, 1]]);
  const member = (geometry) => ({ role: "outer", geometry });
  assert.equal(rings({ type: "relation", members: [member(a), member(b)] })[0].length, 4);
  assert.equal(rings({ type: "way", geometry: a }).length, 0);
});
test("elements are sorted into the model", () => {
  const model = toModel({ elements: [
    { type: "node", lon: -6.2595, lat: 53.3502, tags: { natural: "tree" } },
    { type: "way", tags: { building: "yes" }, geometry: pts([...ring, ring[0]]) },
    { type: "way", tags: { highway: "footway" }, geometry: pts(ring) },
  ] }, ring);
  assert.deepEqual([model.trees.length, model.buildings.length, model.roads.length], [1, 1, 1]);
  assert.ok(Math.abs(model.site[1][0] - model.site[0][0] - 66.5) < 1);
});
test("query uses south, west, north, east", () => {
  const { bbox } = frame(ring);
  assert.ok(bbox[0] < bbox[2] && bbox[1] < bbox[3] && bbox[0] > 53);
  assert.match(query(bbox), /building.*\(53\.\d+,-6\.\d+/);
});
