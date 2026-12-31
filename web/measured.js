// Builds a tier 2 model from a tier 1 model, official building outlines (Tailte Éireann) and a
// council tree survey. Both inputs are GeoJSON. No DOM or network here, so it can be tested.
import { frame } from "./model.js";
import { applyRecords } from "./records.js";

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

// Lowest (or highest) value within `r` steps, one direction then the other.
function sweep(values, cols, rows, r, pick) {
  const pass = (from, dx, dy) => from.map((_, at) => {
    const i = at % cols, j = (at - i) / cols;
    let best = from[at];
    for (let k = -r; k <= r; k++) {
      const a = i + k * dx, b = j + k * dy;
      if (a >= 0 && b >= 0 && a < cols && b < rows) best = pick(best, from[b * cols + a]);
    }
    return best;
  });
  return pass(pass(values, 1, 0), 0, 1);
}

// Gives every unknown value the nearest known one, spreading outwards a step at a time.
function spread(values, cols, rows) {
  const filled = [...values], queue = filled.flatMap((h, at) => (Number.isFinite(h) ? [at] : []));
  for (let n = 0; n < queue.length; n++) {
    const at = queue[n], i = at % cols, j = (at - i) / cols;
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      const next = b * cols + a;
      if (a < 0 || b < 0 || a >= cols || b >= rows || Number.isFinite(filled[next])) continue;
      filled[next] = filled[at];
      queue.push(next);
    }
  }
  return filled;
}

// Coarse heights include buildings and trees: shave off anything narrower than about 75 m, then soften.
function smoothed(values, cols, rows) {
  const low = sweep(spread(values, cols, rows), cols, rows, 9, Math.min);
  const opened = sweep(low, cols, rows, 9, Math.max);
  const sum = sweep(opened.map((h) => [h, 1]), cols, rows, 0, (a) => a); // pairs of total and count
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const from = sum.map(([t, n]) => [t, n]);
    sum.forEach((cell, at) => {
      const i = at % cols, j = (at - i) / cols;
      let total = 0, count = 0;
      for (let k = -5; k <= 5; k++) {
        const a = i + k * dx, b = j + k * dy;
        if (a >= 0 && b >= 0 && a < cols && b < rows) { total += from[b * cols + a][0] / from[b * cols + a][1]; count++; }
      }
      sum[at] = [total / count, 1];
    });
  }
  return sum.map(([t]) => t);
}

// The ground under the model as a 4 m grid, in metres above or below the middle of the site.
// `laserAt` is detailed but covers only part of Dublin; `wideAt` is coarse and covers everywhere.
// Where the laser scan stops, the coarse shape carries on from the scan's edge.
export function groundGrid(ring, laserAt, wideAt = () => NaN) {
  const [south, west, north, east] = frame(ring).bbox, { toXY } = frame(ring);
  const [x0, y0] = toXY(west, south), [x1, y1] = toXY(east, north), step = 4;
  const cols = Math.ceil((x1 - x0) / step) + 1, rows = Math.ceil((y1 - y0) / step) + 1;
  const spots = Array.from({ length: cols * rows }, (_, at) => [
    west + (((at % cols) * step) / (x1 - x0)) * (east - west), south + ((Math.floor(at / cols) * step) / (y1 - y0)) * (north - south)]);
  const laser = spots.map((p) => laserAt(...p)), wide = spots.map((p) => wideAt(...p));
  const scanned = laser.filter(Number.isFinite).length;
  const coarse = scanned < spots.length && wide.some(Number.isFinite);
  let filled;
  if (coarse) {
    const base = smoothed(wide, cols, rows);
    const gap = laser.map((h, i) => (Number.isFinite(h) ? h - base[i] : NaN));
    const shift = scanned ? spread(gap, cols, rows) : gap.map(() => 0);
    filled = base.map((h, i) => h + shift[i]);
  } else if (scanned >= spots.length / 2) filled = spread(laser, cols, rows);
  else return null;
  const [lon, lat] = centre(ring), [mx, my] = toXY(lon, lat);
  const middle = Math.round((my - y0) / step) * cols + Math.round((mx - x0) / step);
  const datum = filled[middle];
  const z = filled.map((h) => Math.round((h - datum) * 10) / 10);
  return { x: x0, y: y0, step, cols, rows, datum: Math.round(datum * 10) / 10,
    covered: Math.floor((100 * scanned) / spots.length), coarse, z };
}

// `laser` maps an outline's GUID to its measured height; `heightAt` gives the ground height.
export function toMeasured(base, ring, outlines, survey, laser = {}, heightAt = null, wideAt, roofs = {}) {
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
      const building = { p, h: measured ?? match?.h ?? (area(p) < 120 ? 6 : 9),
        from: measured ? "laser" : known?.from ?? "guess", name: match?.name };
      // A roof shape is a grid of heights above the ground, placed in the model's metres.
      const shape = measured && roofs[f.properties?.GUID];
      if (shape) {
        const [x, y] = toXY(...shape.o);
        building.roof = { x, y, step: 2, cols: shape.c, rows: shape.z.length / shape.c, z: shape.z.map((d) => d / 10) };
      }
      buildings.push(building);
    }
  }
  const surveyed = (survey.features ?? []).filter((f) => f.geometry?.type === "Point").map((f) => {
    const [x, y] = toXY(...f.geometry.coordinates);
    return [x, y, band(f.properties?.Height) || 7, band(f.properties?.Spread) || 5];
  });
  // A mapped tree close to a surveyed one is taken to be the same tree.
  const extra = base.trees.filter(([x, y]) => !surveyed.some(([sx, sy]) => Math.hypot(x - sx, y - sy) < 4));
  const recorded = applyRecords(buildings, toXY);
  return { ...base, buildings: recorded.buildings, records: recorded.used, trees: [...surveyed, ...extra], surveyed: surveyed.length,
    ground: heightAt ? groundGrid(ring, heightAt, wideAt) : null, method: 5 };
}
