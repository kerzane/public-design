import test from "node:test";
import assert from "node:assert/strict";
import { fetchHeights, cells } from "../api/heights.js";

test("cells cover the box and missing files are fine", async () => {
  const bbox = [53.347, -6.268, 53.348, -6.266];
  assert.ok(cells(bbox).includes("-1254_10669"));
  const read = async (path) => path === "/cells/-1254_10669.json" ? Response.json({ heights: { a: 5 } }) : new Response("", { status: 404 });
  assert.deepEqual(await fetchHeights(bbox, read), { a: 5 });
});
