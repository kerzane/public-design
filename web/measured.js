// Builds a tier 2 model from a tier 1 model, official building outlines (Tailte Éireann) and a
// council tree survey. Both inputs are GeoJSON. No DOM or network here, so it can be tested.
import { frame } from "./model.js";

const centre = (ring) => [0, 1].map((i) => ring.reduce((s, p) => s + p[i], 0) / ring.length);

function inside([x, y], ring) {
  let hit = false;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit;
  });
  return hit;
}

function area(ring) {
  return Math.abs(ring.reduce((s, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length];
    return s + x * ny - nx * y;
  }, 0)) / 2;
}

// Survey sizes are bands such as "10 to 15m" or "3-6m": use the middle.
export function band(text) {
  const numbers = String(text ?? "").match(/\d+(\.\d+)?/g)?.map(Number);
  return numbers ? numbers.slice(0, 2).reduce((a, b) => a + b) / Math.min(numbers.length, 2) : 0;
}

// `laser` maps an outline's GUID to its measured height.
export function toMeasured(base, ring, outlines, survey, laser = {}) {
  const { toXY } = frame(ring);
  const buildings = [];
  for (const f of outlines.features ?? []) {
    const g = f.geometry;
    const polygons = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : [];
    for (const [outer] of polygons) {
      const p = outer.slice(0, -1).map(([lon, lat]) => toXY(lon, lat));
      if (p.length < 3) continue;
      // The outlines carry no heights, so take them from the mapped building in the same place.
      const within = base.buildings.filter((b) => inside(centre(b.p), p));
      const matches = within.length ? within : base.buildings.filter((b) => inside(centre(p), b.p));
      const known = matches.filter((b) => b.from !== "guess").sort((a, b) => b.h - a.h)[0];
      const match = known ?? matches[0];
      const measured = laser[f.properties?.GUID];
      buildings.push({ p, h: measured ?? match?.h ?? (area(p) < 120 ? 6 : 9),
        from: measured ? "laser" : known?.from ?? "guess", name: match?.name });
    }
  }
  const surveyed = (survey.features ?? []).filter((f) => f.geometry?.type === "Point").map((f) => {
    const [x, y] = toXY(...f.geometry.coordinates);
    return [x, y, band(f.properties?.Height) || 7, band(f.properties?.Spread) || 5];
  });
  // A mapped tree close to a surveyed one is taken to be the same tree.
  const extra = base.trees.filter(([x, y]) => !surveyed.some(([sx, sy]) => Math.hypot(x - sx, y - sy) < 4));
  return { ...base, buildings, trees: [...surveyed, ...extra], surveyed: surveyed.length, method: 2 };
}
