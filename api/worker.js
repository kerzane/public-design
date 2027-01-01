// Cloudflare entry point. Static files in web/ are served by Cloudflare; only /api/ comes here.
import { baseline } from "./service.js";
import { listSites, changeSites } from "./sites.js";
import { d1Store } from "./d1-store.js";
import { fetchOfficial } from "./official.js";
import { fetchHeights, fetchGround, fetchRoofs } from "./heights.js";
import { fetchTerrain } from "./terrain.js";
import { planning } from "./planning.js";

// Free servers whose operators allow use by apps, tried in order. overpass-api.de is meant for
// OpenStreetMap editors and refused requests from Cloudflare.
const MAP_SOURCES = ["https://overpass.private.coffee/api/interpreter", "https://ovp.dresel.systems/api/interpreter"];

async function fetchFrom(sources, data) {
  let failure;
  for (const source of sources) {
    try {
      const response = await fetch(source, {
        method: "POST", body: new URLSearchParams({ data }), signal: AbortSignal.timeout(25000),
        headers: { "User-Agent": "public-design-platform/0.1 (+https://public-design.kerzane.workers.dev)" },
      });
      if (!response.ok) throw new Error(`answered ${response.status}`);
      return await response.json();
    } catch (error) {
      failure = new Error(`${new URL(source).host}: ${error.message}`);
      console.error(failure.message);
    }
  }
  throw failure;
}

const json = ({ status, body }) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const store = d1Store(env.DB);
    if (path === "/api/sites" && request.method === "GET") return json(await listSites(store));
    if (!["/api/baseline", "/api/sites", "/api/planning"].includes(path) || request.method !== "POST") return new Response("Not found", { status: 404 });
    // Stops other websites sending changes through a visitor's browser.
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return new Response("Expected JSON", { status: 415 });
    const text = await request.text();
    let input;
    try { input = text.length < 20000 ? JSON.parse(text) : null; } catch { input = null; }
    if (!input) return Response.json({ error: "Bad request" }, { status: 400 });
    if (path === "/api/sites") return json(await changeSites(input, { store }));
    if (path === "/api/planning") return json(await planning(input, env.PLANNING_SOURCE));
    const fetchMap = (data) => fetchFrom(env.MAP_SOURCE ? [env.MAP_SOURCE] : MAP_SOURCES, data);
    const asset = (file) => env.ASSETS.fetch(new URL(file, request.url));
    const fetchDetections = env.MAPILLARY_TOKEN ? async ([south, west, north, east]) => {
      const url = `https://graph.mapillary.com/map_features?limit=2000&fields=object_value,geometry&bbox=${[west, south, east, north].join(",")}`;
      const response = await fetch(url, { headers: { Authorization: `OAuth ${env.MAPILLARY_TOKEN.trim()}` }, signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error(`Mapillary answered ${response.status}`);
      return (await response.json()).data;
    } : undefined;
    const fetchRounds = async (key) => {
      const response = await asset(`/rounds/${key}.json`);
      return response.ok ? (await response.json()).rounds : [];
    };
    return json(await baseline(input, { store, fetchMap, fetchDetections, fetchRounds, fetchOfficial: async (bbox) => ({ ...(await fetchOfficial(bbox, env.OFFICIAL_SOURCE)),
      heights: await fetchHeights(bbox, asset), roofs: await fetchRoofs(bbox, asset), ground: await fetchGround(bbox, asset),
      terrain: await fetchTerrain(bbox, env.TERRAIN_SOURCE) }) }));
  },
};
