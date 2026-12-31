// What the API does, independent of where it is hosted and where things are stored.
// `store` provides latest(key), add(row), removeModels(key), removeRaw(key) and countFetch(day). `fetchMap(query)` returns map data.
import { problem } from "../web/geo.js";
import { frame, query, toModel } from "../web/model.js";
import { STATUS_QUO } from "../web/tiers.js";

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
const shown = (row, note) => reply(200, { version: row.version, category: row.category ?? STATUS_QUO, tier: row.tier ?? 1, fetchedAt: row.fetchedAt, model: row.model, hasRaw: row.hasRaw, note });

export async function baseline({ ring: given, mode = "read" }, { store, fetchMap, now = () => new Date() }) {
  const ring = cleanRing(given);
  if (!ring || !["read", "create", "refresh", "delete-models", "delete-raw"].includes(mode)) return reply(400, { error: "That outline can't be modelled." });
  const key = await siteKey(ring);
  // There are no accounts yet, so anyone who can reach the site can delete.
  if (mode === "delete-models") { await store.removeModels(key); return reply(200, { model: null }); }
  if (mode === "delete-raw") { await store.removeRaw(key); return reply(200, {}); }
  const have = await store.latest(key);
  if (mode === "read") return have ? shown(have) : reply(200, { model: null });
  if (have && mode === "create") return shown(have);
  if (have && now() - new Date(have.fetchedAt) < REFRESH_AFTER) return shown(have, "This was fetched within the last day.");

  const fetchedAt = now().toISOString();
  if ((await store.countFetch(fetchedAt.slice(0, 10))) > DAILY_FETCHES) return reply(429, { error: "The daily limit for new map data has been reached. Try tomorrow." });
  let raw, model;
  try {
    raw = await fetchMap(query(frame(ring).bbox));
    // The server reports a timed-out or oversized query in "remark" alongside partial data.
    if (raw.remark) throw new Error(raw.remark);
    model = toModel(raw, ring);
  } catch (error) {
    console.error(error.message);
    return reply(502, { error: "The free map data server did not answer. Try again in a minute." });
  }
  if (!model.buildings.length && !model.roads.length) return reply(422, { error: "Nothing is mapped here yet." });
  await store.add({ key, version: (have?.version ?? 0) + 1, fetchedAt, ring, model, raw });
  return shown(await store.latest(key));
}
