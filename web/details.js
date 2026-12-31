// Tier 3's ground and street detail: what is mapped in OpenStreetMap beyond tier 1, what Mapillary
// has detected in street photos, and what has been read from the photos of a particular place.
import { measure } from "./basins.js";
import { rings } from "./model.js";

export function detailQuery(bbox) {
  const b = bbox.map((n) => n.toFixed(6)).join(",");
  const parts = ['way["railway"~"^(tram|rail|light_rail)$"]', 'way["barrier"]', 'node["barrier"="bollard"]',
    'node["amenity"~"^(bench|waste_basket|bicycle_parking|post_box|cafe|restaurant|bar|pub)$"]', 'node["emergency"~"^(life_ring|fire_hydrant)$"]',
    'node["man_made"~"^(flagpole|street_cabinet)$"]', 'node["historic"~"^(monument|memorial)$"]', 'node["tourism"="artwork"]',
    'way["tourism"="artwork"]', 'way["historic"]', 'way["man_made"="pier"]', 'way["highway"="pedestrian"]["area"="yes"]', 'way["bridge"="movable"]'];
  return `[out:json][timeout:30];(${parts.map((p) => `${p}(${b});`).join("")});out geom;`;
}

// Mapillary's names for the things worth drawing, and what we call them.
const DETECTED = {
  "object--street-light": "lamps", "object--bench": "benches", "object--trash-can": "bins", "object--bike-rack": "bikes",
  "object--support--pole": "poles", "object--support--utility-pole": "poles", "object--junction-box": "cabinets",
  "object--fire-hydrant": "hydrants", "object--manhole": "manholes", "object--mailbox": "postboxes",
};
function detectedKind(value) {
  if (DETECTED[value]) return DETECTED[value];
  if (value.startsWith("object--traffic-light")) return "signals";
  if (value.startsWith("object--traffic-sign") || /^(regulatory|warning|information)--/.test(value)) return value.includes("temporary") ? null : "signs";
  return null;
}

const inside = ([x, y], ring) => ring.reduce((hit, [x1, y1], i) => {
  const [x2, y2] = ring[(i + 1) % ring.length];
  return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !hit : hit;
}, false);
const near = (a, b, limit) => Math.hypot(a[0] - b[0], a[1] - b[1]) < limit;

export function addDetails(model, toXY, elements = [], features = [], places = []) {
  const at = (p) => toXY(p.lon, p.lat);
  const extent = Math.max(...model.site.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)])) + 85;
  const within = (p) => Math.abs(p[0]) <= extent && Math.abs(p[1]) <= extent;
  const open = (p) => within(p) && !model.buildings.some((b) => inside(p, b.p)) && !model.water.some((w) => inside(p, w));
  const d = { rails: [], fences: [], paving: [], piers: [], setts: [], lifts: [], arches: [], statues: [], bollards: [], bins: [], bikes: [],
    rings: [], posts: [], flagpoles: [], hydrants: [], cabinets: [], manholes: [], postboxes: [], poles: [], signals: [], signs: [], umbrellas: [] };
  const points = { benches: [...model.benches], lamps: [...model.lamps] };
  // One of each thing per spot: a detection next to the same mapped item is that item.
  const put = (kind, p, gap = 1.2) => {
    const list = points[kind] ?? d[kind];
    if (open(p) && !list.some((q) => near(p, q, gap))) list.push(p);
  };
  const line = (e) => (e.geometry ?? []).filter(Boolean).map(at);
  let buildings = model.buildings;

  for (const e of elements) {
    const t = e.tags ?? {};
    if (e.type === "node") {
      const p = at(e);
      if (/triumphal arch/i.test(`${t.description} ${t.name}`) && within(p)) {
        // Its two piers are often in the outlines as small guessed buildings: they give its line.
        const piers = buildings.filter((b) => b.from === "guess" && near(b.p[0], p, 9));
        const [a, b] = piers.length > 1 ? [piers[0].p[0], piers[1].p[0]] : [[p[0] - 3, p[1]], [p[0] + 3, p[1]]];
        d.arches.push({ at: p, angle: Math.atan2(b[1] - a[1], b[0] - a[0]), width: Math.min(14, Math.max(8, Math.hypot(b[0] - a[0], b[1] - a[1]) + 3)) });
        buildings = buildings.filter((building) => !piers.includes(building));
      } else if (t.barrier === "bollard") put("bollards", p, 0.5);
      else if (t.amenity === "bench") put("benches", p);
      else if (t.amenity === "waste_basket") put("bins", p);
      else if (t.amenity === "bicycle_parking") put("bikes", p);
      else if (t.amenity === "post_box") put("postboxes", p, 3);
      else if (t.emergency === "life_ring") put("rings", p);
      else if (t.emergency === "fire_hydrant") put("hydrants", p);
      else if (t.man_made === "flagpole") put("flagpoles", p);
      else if (t.man_made === "street_cabinet") put("cabinets", p);
      else if (t.historic || t.tourism === "artwork") put("statues", p, 2);
      else if (t.outdoor_seating === "yes") put("umbrellas", p, 4);
      continue;
    }
    const p = line(e);
    if (p.length < 2 || !p.some(within)) continue;
    if (t.railway) d.rails.push(p);
    else if (t.man_made === "pier") d.piers.push(...rings(e).map((r) => r.map(([lon, lat]) => toXY(lon, lat))));
    else if (t.bridge === "movable" && t["bridge:movable"] === "bascule") d.lifts.push({ a: p[0], b: p[p.length - 1] });
    else if (t.barrier === "bollard") {
      p.slice(1).forEach(([x, y], i) => {
        const [px, py] = p[i], n = Math.floor(Math.hypot(x - px, y - py) / 2);
        for (let k = 0; k <= n; k++) put("bollards", [px + ((x - px) * k) / (n || 1), py + ((y - py) * k) / (n || 1)], 1.5);
      });
    } else if (["fence", "guard_rail", "wall"].includes(t.barrier)) {
      d.fences.push({ p, kind: t.barrier === "wall" ? "wall" : "rail" });
    } else if (t.highway === "pedestrian" && t.area === "yes") d.paving.push(p);
  }
  for (const f of features) {
    const kind = detectedKind(f.object_value ?? "");
    if (kind && f.geometry) put(kind, toXY(...f.geometry.coordinates), kind === "signs" || kind === "signals" ? 2 : 2.5);
  }
  d.poles = d.poles.filter((p) => ![...points.lamps, ...d.signals, ...d.signs].some((q) => near(p, q, 2.5)));

  // What the photos show about this particular place.
  const place = places.find((r) => within(toXY(...r.at)) && near(toXY(...r.at), [0, 0], 150));
  if (place) {
    d.style = place.style;
    d.setts = (place.setts ?? []).map((s) => s.map((p) => toXY(...p)));
    d.canopies = (place.canopies ?? []).map((s) => s.map((p) => toXY(...p)));
    d.quay = model.water.filter((w) => w.some(within));
  }
  // Water the photos show to be drained.
  const dry = (place?.dry ?? []).map((at) => model.water.findIndex((w) => inside(toXY(...at), w))).filter((i) => i >= 0);
  return { ...model, buildings, benches: points.benches, lamps: points.lamps, details: d, basins: model.ground ? dry.map((i) => measure(model, i)) : [] };
}
