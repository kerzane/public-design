// What the API does, independent of where it is hosted and where things are stored.
// `store` provides latest(key, tier), add(row), removeModels(key), removeRaw(key) and countFetch(day).
// `fetchMap(query)` returns map data; `fetchOfficial(bbox)` returns official outlines and tree survey.
import { problem } from "../web/geo.js";
import { frame, query, toModel } from "../web/model.js";
import { toMeasured } from "../web/measured.js";
const STATUS_QUO = "status-quo";
import { applyReadings } from "../web/photos.js";
import { addDetails, detailQuery } from "../web/details.js";
import { VERSION, PLACES, READINGS } from "../web/readings.js";
import { compose, summary } from "../web/rounds.js";

export const DAILY_FETCHES = 50;
const REFRESH_AFTER = 24 * 60 * 60 * 1000;

export function cleanRing(ring) {
  if (!Array.isArray(ring) || ring.length < 3 || ring.length > 200) return null;
  const inIreland = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
    p[0] > -11 && p[0] < -5.3 && p[1] > 51.3 && p[1] < 55.5;
  if (!ring.every(inIreland)) return null;
  const clean = ring.map((p) => p.map((n) => Math.round(n * 1e7) / 1e7));
  const span = (i) => Math.max(...clean.map((p) => p[i])) - Math.min(...clean.map((p) => p[i]));
  // The area limit alone would allow a very long, thin sliver.
  return span(0) < 0.02 && span(1) < 0.012 && !problem(clean) ? clean : null;
}

export async function siteKey(ring) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(ring)));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const reply = (status, body) => ({ status, body });
export async function baseline(input, deps) {
  const { ring: given, mode = "read", tier, round } = input;
  const { store, fetchMap, fetchOfficial, fetchDetections = async () => null, fetchRounds = async () => [], now = () => new Date() } = deps;
  const ring = cleanRing(given);
  if (!ring || !["read", "create", "refresh", "upgrade", "delete-models", "delete-raw"].includes(mode)) return reply(400, { error: "That outline can't be modelled." });
  const key = await siteKey(ring);
  // There are no accounts yet, so anyone who can reach the site can delete.
  if (mode === "delete-models") { await store.removeModels(key); return reply(200, { model: null }); }
  if (mode === "delete-raw") { await store.removeRaw(key); return reply(200, {}); }

  // Sends one stored model, saying which is the highest tier this site has reached.
  const shown = async (row, note) => reply(200, { key, version: row.version, category: row.category ?? STATUS_QUO, tier: row.tier ?? 1,
    reached: (await store.latest(key))?.tier ?? 1, fetchedAt: row.fetchedAt, model: row.model, hasRaw: row.hasRaw, note });

  if (mode === "read") {
    // A tier asks for one stored stage as it is. Without one, the answer is the evolving model.
    if ([1, 2, 3].includes(tier)) {
      const row = await store.latest(key, tier);
      return row ? shown(row) : reply(200, { model: null });
    }
    const measured = await store.latest(key, 2);
    if (!measured) {
      const row = await store.latest(key);
      return row ? shown(row) : reply(200, { key, model: null });
    }
    // Rounds made before this model was created belong to one since deleted.
    const since = (await store.latest(key, 1))?.fetchedAt ?? "";
    const rounds = ((await fetchRounds(key)) ?? []).filter((r) => r.made > since);
    const n = Number.isInteger(round) && round >= 0 && round <= rounds.length ? round : rounds.length;
    const answer = await shown(measured);
    Object.assign(answer.body, { round: n, rounds: summary(rounds) });
    if (!n) return answer;
    // Later rounds build on the measured model plus mapped street detail.
    const detailed = await baseline({ ring, mode: "upgrade", tier: 3 }, deps);
    if (detailed.status !== 200) return reply(200, { ...answer.body, round: 0, note: `Showing round 0. ${detailed.body.error}` });
    const model = compose(detailed.body.model, frame(ring).toXY, rounds.slice(0, n));
    return reply(200, { ...answer.body, fetchedAt: rounds[n - 1].made, model });
  }
  const mapped = await store.latest(key, 1);
  // Tier 3 is the measured model with street detail (mapped, and detected in street photos) and
  // whatever has been read from photos of the place.
  if (mode === "upgrade" && tier === 3) {
    const measured = await store.latest(key, 2);
    if (!measured) return reply(409, { error: "Create the tier 2 model first." });
    const done = await store.latest(key, 3);
    if (done?.model.readings === VERSION && done.model.method >= measured.model.method) return shown(done);
    const fetchedAt = now().toISOString();
    if ((await store.countFetch(fetchedAt.slice(0, 10))) > DAILY_FETCHES) return reply(429, { error: "The daily limit for new map data has been reached. Try tomorrow." });
    const { toXY, bbox } = frame(ring);
    let mapped, detected;
    try {
      mapped = await fetchMap(detailQuery(bbox));
      if (mapped.remark) throw new Error(mapped.remark);
    } catch (error) {
      console.error(error.message);
      return reply(502, { error: "The open data server did not answer. Try again in a minute.", detail: error.message });
    }
    // Detections are a bonus: without them the model is still built, and says so.
    try { detected = await fetchDetections(bbox); } catch (error) { console.error(error.message); detected = null; }
    const model = { ...addDetails(applyReadings(measured.model, toXY, READINGS), toXY, mapped.elements, detected ?? [], PLACES),
      readings: VERSION, detections: detected ? detected.length : null };
    await store.add({ key, tier: 3, fetchedAt, ring, model, raw: { elements: mapped.elements, detected } });
    return shown(await store.latest(key, 3));
  }
  if (mode === "upgrade") {
    if (!mapped) return reply(409, { error: "Create the tier 1 model first." });
    const done = await store.latest(key, 2);
    if (done?.model.method >= 5) return shown(done);
  } else {
    if (mapped && mode === "create") return shown(mapped);
    if (mapped && now() - new Date(mapped.fetchedAt) < REFRESH_AFTER) return shown(mapped, "This was fetched within the last day.");
  }

  const fetchedAt = now().toISOString();
  if ((await store.countFetch(fetchedAt.slice(0, 10))) > DAILY_FETCHES) return reply(429, { error: "The daily limit for new map data has been reached. Try tomorrow." });
  const next = mode === "upgrade" ? 2 : 1;
  let raw, model;
  try {
    if (next === 2) {
      raw = await fetchOfficial(frame(ring).bbox);
      model = toMeasured(mapped.model, ring, raw.outlines, raw.trees, raw.heights, raw.ground, raw.terrain, raw.roofs);
    } else {
      raw = await fetchMap(query(frame(ring).bbox));
      // The server reports a timed-out or oversized query in "remark" alongside partial data.
      if (raw.remark) throw new Error(raw.remark);
      model = toModel(raw, ring);
    }
  } catch (error) {
    console.error(error.message);
    return reply(502, { error: "The open data server did not answer. Try again in a minute.", detail: error.message });
  }
  if (next === 2 && !model.buildings.length) return reply(422, { error: "There are no official building outlines here." });
  if (!model.buildings.length && !model.roads.length) return reply(422, { error: "Nothing is mapped here yet." });
  delete raw.ground; delete raw.terrain; delete raw.roofs;
  await store.add({ key, tier: next, fetchedAt, ring, model, raw });
  return shown(await store.latest(key, next));
}
