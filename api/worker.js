// Cloudflare entry point. Static files in web/ are served by Cloudflare; only /api/ comes here.
import { baseline } from "./service.js";
import { d1Store } from "./d1-store.js";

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

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/api/baseline" || request.method !== "POST") return new Response("Not found", { status: 404 });
    const text = await request.text();
    let input;
    try { input = text.length < 20000 ? JSON.parse(text) : null; } catch { input = null; }
    if (!input) return Response.json({ error: "Bad request" }, { status: 400 });
    const fetchMap = (data) => fetchFrom(env.MAP_SOURCE ? [env.MAP_SOURCE] : MAP_SOURCES, data);
    const { status, body } = await baseline(input, { store: d1Store(env.DB), fetchMap });
    return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  },
};
