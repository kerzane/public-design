import test from "node:test";
import assert from "node:assert/strict";
import { applyRecords } from "../web/records.js";

test("a recorded height replaces the old one without changing the stored model", () => {
  const stored = { buildings: [{ name: "Premier Inn Twilfit House", h: 13.1, from: "laser" }, { h: 9, from: "guess" }] };
  const { model, used } = applyRecords(stored);
  assert.deepEqual(model.buildings.map((b) => [b.h, b.from]), [[26.8, "record"], [9, "guess"]]);
  assert.equal(used.length, 1);
  assert.equal(stored.buildings[0].h, 13.1);
});
