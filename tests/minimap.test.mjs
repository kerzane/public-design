import test from "node:test";
import assert from "node:assert/strict";
import { planScale } from "../web/minimap.js";

test("the plan has north up and a tap maps back to the same place", () => {
  const { toPlan, toModel } = planScale(100);
  assert.deepEqual(toPlan(0, 0), [220, 220]);
  assert.deepEqual(toPlan(-100, 100), [0, 0]);
  const [px, py] = toPlan(30, -40);
  assert.deepEqual(toModel(px / 440, py / 440).map(Math.round), [30, -40]);
});
