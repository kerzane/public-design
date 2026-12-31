import test from "node:test";
import assert from "node:assert/strict";
import { baseline, cleanRing, DAILY_FETCHES } from "../api/service.js";
import { listSites, changeSites } from "../api/sites.js";

const ring = [[-6.26, 53.35], [-6.259, 53.35], [-6.259, 53.3506]];
const data = { elements: [{ type: "way", tags: { highway: "residential" }, geometry: ring.map(([lon, lat]) => ({ lon, lat })) }] };

function world() {
  const rows = [];
  let n = 0, calls = 0, time = new Date("2027-01-01T10:00:00Z"), broken = false;
  const deps = {
    store: {
      latest: async (key) => rows.filter((r) => r.key === key).at(-1),
      add: async (row) => rows.push({ ...row, hasRaw: true }),
      removeModels: async (key) => rows.splice(0, rows.length, ...rows.filter((r) => r.key !== key)),
      removeRaw: async (key) => rows.filter((r) => r.key === key).forEach((r) => { r.raw = null; r.hasRaw = false; }),
      countFetch: async () => ++n,
    },
    fetchMap: async () => { calls++; if (broken) throw new Error("busy"); return data; },
    now: () => time,
  };
  return { rows, deps, calls: () => calls, later: () => { time = new Date("2027-01-03T10:00:00Z"); },
    break: () => { broken = true; }, spend: () => { n = DAILY_FETCHES; } };
}
const run = (w, mode) => baseline({ ring, mode }, w.deps);

test("reading never fetches; creating fetches once", async () => {
  const w = world();
  assert.equal((await run(w, "read")).body.model, null);
  assert.equal(w.calls(), 0);
  await run(w, "create");
  await run(w, "create");
  assert.equal((await run(w, "read")).body.version, 1);
  assert.equal(w.calls(), 1);
});
test("refresh waits a day, then adds a version and keeps the old one", async () => {
  const w = world();
  await run(w, "create");
  assert.equal((await run(w, "refresh")).body.version, 1);
  w.later();
  assert.equal((await run(w, "refresh")).body.version, 2);
  assert.equal(w.rows.length, 2);
});
test("a failed refresh leaves the stored model alone", async () => {
  const w = world();
  await run(w, "create");
  w.later();
  w.break();
  assert.equal((await run(w, "refresh")).status, 502);
  assert.equal((await run(w, "read")).body.version, 1);
});
test("fetches are capped per day", async () => {
  const w = world();
  w.spend();
  assert.equal((await run(w, "create")).status, 429);
  assert.equal(w.calls(), 0);
});
test("bad outlines are refused", () => {
  assert.equal(cleanRing([[0, 0], [1, 0], [1, 1]]), null);
  assert.equal(cleanRing("x"), null);
  assert.equal(cleanRing([[-6.3, 53.35], [-6.2, 53.35], [-6.2, 53.350001]]), null);
  assert.equal(cleanRing(ring).length, 3);
});
test("map data and models can be deleted separately, without fetching", async () => {
  const w = world();
  await run(w, "create");
  await run(w, "delete-raw");
  assert.equal(w.rows[0].raw, null);
  assert.ok((await run(w, "read")).body.model);
  await run(w, "delete-models");
  assert.equal((await run(w, "read")).body.model, null);
  assert.equal(w.calls(), 1);
});
test("sites are added, listed and deleted; samples are hidden and restored", async () => {
  const sites = new Map(), hidden = new Set();
  const store = {
    listSites: async () => [...sites.values()], addSite: async (s) => sites.set(s.id, s), removeSite: async (i) => sites.delete(i),
    hiddenSamples: async () => [...hidden], hideSample: async (i) => hidden.add(i), restoreSamples: async () => hidden.clear(),
  };
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const send = (input) => changeSites(input, { store });
  assert.equal((await send({ action: "add", id, name: " My site ", ring })).status, 200);
  assert.equal((await send({ action: "add", id: "smithfield", name: "x", ring })).status, 400);
  assert.equal((await listSites(store)).body.sites[0].properties.name, "My site");
  await send({ action: "delete", id });
  await send({ action: "delete", id: "smithfield" });
  assert.deepEqual((await listSites(store)).body, { sites: [], hidden: ["smithfield"] });
  await send({ action: "restore" });
  assert.deepEqual((await listSites(store)).body.hidden, []);
});
