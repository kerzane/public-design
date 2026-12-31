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

// The ground under the model as a 4 m grid, in metres above or below the middle of the site.
// Gaps take the nearest scanned level. Returns null if less than half of the area was scanned.
export function groundGrid(ring, heightAt) {
  const [south, west, north, east] = frame(ring).bbox, { toXY } = frame(ring);
  const [x0, y0] = toXY(west, south), [x1, y1] = toXY(east, north), step = 4;
  const cols = Math.ceil((x1 - x0) / step) + 1, rows = Math.ceil((y1 - y0) / step) + 1;
  const found = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      found.push(heightAt(west + ((i * step) / (x1 - x0)) * (east - west), south + ((j * step) / (y1 - y0)) * (north - south)));
  const known = found.filter(Number.isFinite).sort((a, b) => a - b);
  if (known.length < found.length / 2) return null;
  // Spread outwards from the scanned points, one step at a time.
  const filled = [...found], queue = filled.flatMap((h, at) => (Number.isFinite(h) ? [at] : []));
  for (let n = 0; n < queue.length; n++) {
    const at = queue[n], i = at % cols, j = (at - i) / cols;
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      const next = b * cols + a;
      if (a < 0 || b < 0 || a >= cols || b >= rows || Number.isFinite(filled[next])) continue;
      filled[next] = filled[at];
      queue.push(next);
    }
  }
  const [lon, lat] = centre(ring);
  const datum = Number.isFinite(heightAt(lon, lat)) ? heightAt(lon, lat) : known[known.length >> 1];
  const z = filled.map((h) => Math.round((h - datum) * 10) / 10);
  return { x: x0, y: y0, step, cols, rows, datum: Math.round(datum * 10) / 10, covered: Math.round((100 * known.length) / found.length), z };
}

// `laser` maps an outline's GUID to its measured height; `heightAt` gives the ground height.
export function toMeasured(base, ring, outlines, survey, laser = {}, heightAt = null) {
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
  return { ...base, buildings, trees: [...surveyed, ...extra], surveyed: surveyed.length,
    ground: heightAt ? groundGrid(ring, heightAt) : null, method: 3 };
}
