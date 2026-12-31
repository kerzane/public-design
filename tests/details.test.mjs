import test from "node:test";
import assert from "node:assert/strict";
import { addDetails } from "../web/details.js";

const toXY = (x, y) => [x, y];
const model = { site: [[-20, -20], [20, -20], [20, 20]], buildings: [{ p: [[5, 5], [9, 5], [9, 9], [5, 9]], from: "guess" }],
  water: [], trees: [], benches: [[0, 0]], lamps: [] };

test("mapped items and detections are added once each, and not inside buildings", () => {
  const out = addDetails(model, toXY,
    [{ type: "node", lon: 0.3, lat: 0, tags: { amenity: "bench" } }, { type: "node", lon: 7, lat: 7, tags: { barrier: "bollard" } },
      { type: "way", geometry: [{ lon: -5, lat: -5 }, { lon: 5, lat: -5 }], tags: { railway: "tram" } }],
    [{ object_value: "object--street-light", geometry: { coordinates: [3, 3] } },
      { object_value: "object--support--pole", geometry: { coordinates: [3.5, 3] } },
      { object_value: "object--traffic-cone", geometry: { coordinates: [-3, 3] } }]);
  assert.equal(out.benches.length, 1);
  assert.equal(out.details.bollards.length, 0);
  assert.equal(out.details.rails.length, 1);
  assert.equal(out.lamps.length, 1);
  assert.equal(out.details.poles.length, 0);
});
