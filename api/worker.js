// Cloudflare entry point. Static files in web/ are served by Cloudflare; only /api/ comes here.
import { baseline } from "./service.js";
import { d1Store } from "./d1-store.js";

// Its operators allow use by any project. overpass-api.de is meant for OpenStreetMap editors and
// refused requests from Cloudflare.
const MAP_SOURCE = "https://overpass.private.coffee/api/interpreter";

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/api/baseline" || request.method !== "POST") return new Response("Not found", { status: 404 });
    const text = await request.text();
    let input;
    try { input = text.length < 20000 ? JSON.parse(text) : null; } catch { input = null; }
    if (!input) return Response.json({ error: "Bad request" }, { status: 400 });
    const fetchMap = async (data) => {
      const response = await fetch(env.MAP_SOURCE ?? MAP_SOURCE, {
        method: "POST", body: new URLSearchParams({ data }), signal: AbortSignal.timeout(40000),
        headers: { "User-Agent": "public-design-platform/0.1 (+https://public-design.kerzane.workers.dev)" },
      });
      if (!response.ok) throw new Error(`Map data server answered ${response.status}`);
      return response.json();
    };
    const { status, body } = await baseline(input, { store: d1Store(env.DB), fetchMap });
    return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  },
};
