import test from "node:test";
import assert from "node:assert/strict";
import { summary, changesShape, toList } from "../api/planning.js";

test("applicants' names are dropped from descriptions", () => {
  assert.equal(summary("I, Jane Doe, intend to apply for permission for a rear extension at 1 Main St."), "A rear extension at 1 Main St.");
  assert.equal(summary("We, X Ltd, intend to apply. The development will consist of a new roof."), "The development will consist of a new roof.");
  assert.ok(!summary("I John Smith am applying at my house").includes("John"));
  assert.ok(!summary("John Smith intends to apply for permission for a porch.").includes("John"));
});
test("shape changes are picked out", () => {
  assert.ok(changesShape("Demolition of shed and construction of two storey house"));
  assert.ok(!changesShape("The erection of 4 No. high level signs"));
  assert.ok(!changesShape("Change of use at first floor of a four storey building and new signage"));
});
test("invalid ones go; on-site ones come first", () => {
  const ring = [[-6.267, 53.348], [-6.266, 53.348], [-6.266, 53.349], [-6.267, 53.349]];
  const at = (lon, decision) => ({ geometry: { type: "Point", coordinates: [lon, 53.3485] },
    properties: { Decision: decision, ApplicationNumber: String(lon), PlanningAuthority: "Dublin City Council" } });
  const list = toList({ features: [at(-6.2655, "GRANT PERMISSION   "), at(-6.2665, ""), at(-6.2664, "APPLICATION DECLARED INVA")] }, ring);
  assert.equal(list.length, 2);
  assert.ok(list[0].onSite && !list[1].onSite);
  assert.equal(list[1].status, "Grant permission");
  assert.ok(list[0].link.includes("agileapplications") && !list[0].direct);
});
