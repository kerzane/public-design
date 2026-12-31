// Turns OpenStreetMap data (an Overpass response) into a small model of a place, in metres
// east (x) and north (y) of the site's centre. No DOM or network here, so it can be tested.
export const MARGIN = 80; // metres of surroundings around the site
const STOREY = 3.2;
const ROAD_WIDTHS = { motorway: 12, trunk: 11, primary: 10, secondary: 9, tertiary: 8, residential: 6,
  unclassified: 6, service: 4, living_street: 5, pedestrian: 5, footway: 2, path: 1.5, cycleway: 2, steps: 2 };

export function frame(ring) {
  const lon0 = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  const toXY = (lon, lat) => [Math.round((lon - lon0) * kx * 10) / 10, Math.round((lat - lat0) * ky * 10) / 10];
  const lons = ring.map((p) => p[0]), lats = ring.map((p) => p[1]);
  const bbox = [Math.min(...lats) - MARGIN / ky, Math.min(...lons) - MARGIN / kx,
    Math.max(...lats) + MARGIN / ky, Math.max(...lons) + MARGIN / kx];
  return { toXY, bbox };
}

export function query(bbox) {
  const b = bbox.map((n) => n.toFixed(6)).join(",");
  const parts = ['way["building"]', 'relation["building"]', 'way["highway"]', 'node["natural"="tree"]',
    'way["natural"="tree_row"]', 'way["leisure"~"^(park|garden|playground)$"]', 'way["landuse"="grass"]',
    'way["natural"="water"]', 'relation["natural"="water"]', 'way["natural"="coastline"]', 'node["amenity"="bench"]', 'node["highway"="street_lamp"]'];
  return `[out:json][timeout:30];(${parts.map((p) => `${p}(${b});`).join("")});out geom;`;
}

// Joins the outer ways of a multipolygon into closed rings.
export function rings(element) {
  const lines = element.type === "way" ? [element.geometry]
    : (element.members ?? []).filter((m) => m.role === "outer" && m.geometry).map((m) => m.geometry);
  const todo = lines.map((l) => l.filter(Boolean).map((p) => [p.lon, p.lat])).filter((l) => l.length > 1);
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const out = [];
  while (todo.length) {
    const ring = todo.shift();
    while (!same(ring[0], ring.at(-1))) {
      const i = todo.findIndex((l) => same(l[0], ring.at(-1)) || same(l.at(-1), ring.at(-1)));
      if (i < 0) break;
      const [next] = todo.splice(i, 1);
      if (!same(next[0], ring.at(-1))) next.reverse();
      ring.push(...next.slice(1));
    }
    if (ring.length > 3 && same(ring[0], ring.at(-1))) out.push(ring.slice(0, -1));
  }
  return out;
}

export function height(tags) {
  const mapped = parseFloat(tags.height);
  if (mapped > 0) return { h: mapped, from: "mapped" };
  const levels = parseFloat(tags["building:levels"]);
  if (levels > 0) return { h: levels * STOREY, from: "storeys" };
  const low = ["house", "terrace", "semidetached_house", "detached", "garage", "shed", "roof"];
  return { h: low.includes(tags.building) ? 6 : 9, from: "guess" };
}

export function toModel(data, ring) {
  const { toXY } = frame(ring);
  const local = (r) => r.map(([lon, lat]) => toXY(lon, lat));
  const model = { site: local(ring), buildings: [], roads: [], greens: [], water: [], trees: [], benches: [], lamps: [] };
  for (const e of data.elements ?? []) {
    const t = e.tags ?? {};
    if (e.type === "node") {
      const at = toXY(e.lon, e.lat);
      if (t.natural === "tree") model.trees.push(at);
      else if (t.amenity === "bench") model.benches.push(at);
      else if (t.highway === "street_lamp") model.lamps.push(at);
    } else if (t.building && t.location !== "underground") {
      const { h, from } = height(t);
      for (const r of rings(e)) model.buildings.push({ p: local(r), h, from, name: t.name });
    } else if (t.highway && t.area !== "yes" && t.tunnel !== "yes" && e.geometry) {
      model.roads.push({ p: local(e.geometry.map((g) => [g.lon, g.lat])), w: ROAD_WIDTHS[t.highway] ?? 4,
        walk: ["pedestrian", "footway", "path", "cycleway", "steps"].includes(t.highway) });
    } else if (t.natural === "tree_row" && e.geometry) {
      const pts = local(e.geometry.map((g) => [g.lon, g.lat]));
      pts.slice(1).forEach(([x, y], i) => {
        const [px, py] = pts[i];
        const n = Math.max(1, Math.round(Math.hypot(x - px, y - py) / 8));
        for (let k = 0; k < n; k++) model.trees.push([px + ((x - px) * k) / n, py + ((y - py) * k) / n]);
      });
    } else if (t.natural === "coastline" && e.geometry) {
      (model.coast ??= []).push(local(e.geometry.map((g) => [g.lon, g.lat])));
    } else if (t.natural === "water") {
      for (const r of rings(e)) model.water.push(local(r));
    } else if (t.leisure || t.landuse === "grass" || t.highway) {
      for (const r of rings(e)) (t.highway ? (model.paved ??= []) : model.greens).push(local(r));
    }
  }
  return model;
}
