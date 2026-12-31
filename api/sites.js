// The list of sites, independent of hosting and storage.
// `store` provides listSites(), addSite(site), removeSite(id), hideSample(id), hiddenSamples(), restoreSamples().
import { cleanRing } from "./service.js";

export const MAX_SITES = 200;
const SITE_ID = /^[0-9a-f-]{8,64}$/i;
const SAMPLE_ID = /^[a-z-]{1,40}$/;

const reply = (status, body) => ({ status, body });
const feature = ({ id, name, ring }) => ({ type: "Feature", properties: { id, name }, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } });

export async function listSites(store) {
  return reply(200, { sites: (await store.listSites()).map(feature), hidden: await store.hiddenSamples() });
}

export async function changeSites(input, { store, now = () => new Date() }) {
  const { action, id } = input;
  if (action === "restore") { await store.restoreSamples(); return reply(200, {}); }
  if (action === "delete" && SITE_ID.test(id)) { await store.removeSite(id); return reply(200, {}); }
  if (action === "delete" && SAMPLE_ID.test(id)) {
    if ((await store.hiddenSamples()).length < 20) await store.hideSample(id);
    return reply(200, {});
  }
  if (action === "add") {
    const ring = cleanRing(input.ring);
    const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
    if (!ring || !name || !SITE_ID.test(id)) return reply(400, { error: "That site can't be saved. It needs a name and a small outline in Ireland." });
    const have = await store.listSites();
    if (have.length >= MAX_SITES && !have.some((s) => s.id === id)) return reply(429, { error: "The limit on sites has been reached. Delete one first." });
    await store.addSite({ id, name, ring, createdAt: now().toISOString() });
    return reply(200, {});
  }
  return reply(400, { error: "Bad request" });
}
