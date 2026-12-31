import test from "node:test";
import assert from "node:assert/strict";
import { blocked, move, freeSpot } from "../web/walk.js";

const block = [{ p: [[0, 0], [10, 0], [10, 10], [0, 10]] }];

test("walls stop you, even in one long step, and you slide along them", () => {
  assert.ok(move([-5, 5], [30, 5], block)[0] < 0);
  const [x, y] = move([-1, 1], [2, 4], block);
  assert.ok(x < 0 && y > 3.5);
});
test("walking starts outside buildings", () => {
  const at = freeSpot([5, 5], block);
  assert.equal(blocked(...at, block), false);
});
