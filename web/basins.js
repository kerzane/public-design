// Docks and ponds that the photos show to be dry: a bed below the surrounding ground, walled in.
// The outline stays in model.water, so bridges still cross it and walkers still can't go in.
// Model metres; no DOM here, so it can be tested.
import { level } from "./ground.js";

function inside(x, y, ring) {
  let hit = false;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length];
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit;
  }
  return hit;
}
const away = (x, y, ring) => Math.min(...ring.map(([ax, ay], i) => {
  const [bx, by] = ring[(i + 1) % ring.length], dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}));
const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
const TYPICAL = 2.5; // metres, where the ground data shows no drop

// How high the rim and bed of one water outline are, from the measured ground. The ground data
// sags towards a drop, so the quay level is taken some way back and held out to the edge.
export function measure(model, i) {
  const ring = model.water[i], xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const rim = [], bed = [];
  for (let x = Math.min(...xs) - 18; x <= Math.max(...xs) + 18; x += 2)
    for (let y = Math.min(...ys) - 18; y <= Math.max(...ys) + 18; y += 2) {
      const d = away(x, y, ring);
      if (inside(x, y, ring)) { if (d > 4) bed.push(level(model.ground, x, y)); }
      else if (d > 10 && d < 18 && !model.water.some((w) => inside(x, y, w))) rim.push(level(model.ground, x, y));
    }
  const top = rim.length ? middle(rim) : 0, low = bed.length ? middle(bed) : top;
  const round = (v) => Math.round(v * 10) / 10;
  return { i, rim: round(top), bed: round(top - low >= 1 ? low : top - TYPICAL) };
}

// The level of water still in a dock, canal or river: below the ground along its edge. Only the
// stretch of the outline over measured ground is sampled, since a river runs for kilometres.
export function surface(model, ring) {
  const g = model.ground, rim = [], within = [];
  const covered = (x, y) => x >= g.x && y >= g.y && x <= g.x + (g.cols - 1) * g.step && y <= g.y + (g.rows - 1) * g.step;
  const wet = (x, y) => model.water.some((w) => inside(x, y, w));
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length], length = Math.hypot(bx - ax, by - ay);
    if (!length) return;
    const nx = (by - ay) / length, ny = (ax - bx) / length;
    for (let s = 1.5; s < length; s += 3) {
      const x = ax + ((bx - ax) * s) / length, y = ay + ((by - ay) * s) / length;
      if (!covered(x, y)) continue;
      for (const side of [1, -1]) {
        const at = (d) => [x + nx * d * side, y + ny * d * side];
        if (inside(...at(1), ring)) { if (inside(...at(5), ring)) within.push(level(g, ...at(5))); }
        else if (!wet(...at(10))) rim.push(level(g, ...at(10)));
      }
    }
  });
  const top = rim.length ? middle(rim) : 0, low = within.length ? middle(within) : top;
  const round = (v) => Math.round(v * 10) / 10;
  return { rim: round(top), bed: round(Math.min(low, top - 1.2)) };
}

// The ground with every dock, canal and river cut out of it: flat inside, at the water's level or
// at the bed where it is dry, and the quay kept level up to the edge.
export function basins(model, land) {
  const dry = model.basins ?? [];
  const list = (model.ground ? model.water ?? [] : []).map((ring, i) => {
    const found = dry.find((b) => b.i === i);
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    return { i, ring, ...(found ?? { ...surface(model, ring), wet: true }), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  const near = (x, y, b, by) => x >= b.box[0] - by && y >= b.box[1] - by && x <= b.box[2] + by && y <= b.box[3] + by;
  const within = (x, y) => list.find((b) => near(x, y, b, 0) && inside(x, y, b.ring));
  const height = (x, y) => {
    const own = within(x, y);
    if (own) return own.bed;
    const h = land(x, y);
    const edge = list.find((b) => near(x, y, b, 14) && away(x, y, b.ring) < 14);
    return edge ? Math.max(h, edge.rim) : h;
  };
  return { list, within, height };
}

// Removes the parts of ground-level triangles that lie over water or a basin. Only the pieces
// along an outline are cut small, so the number grows with its length, not its area.
export function carve(triangles, dry, fine = 1.5) {
  let out = triangles;
  for (const { ring, box } of dry.list) {
    const edges = ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
    const kept = [];
    const todo = out.map((t) => [t, edges]);
    while (todo.length) {
      const [t, nearby] = todo.pop();
      const x0 = Math.min(t[0][0], t[1][0], t[2][0]), x1 = Math.max(t[0][0], t[1][0], t[2][0]);
      const y0 = Math.min(t[0][1], t[1][1], t[2][1]), y1 = Math.max(t[0][1], t[1][1], t[2][1]);
      if (x1 < box[0] || x0 > box[2] || y1 < box[1] || y0 > box[3]) { kept.push(t); continue; }
      const touching = nearby.filter(([[ax, ay], [bx, by]]) => Math.max(ax, bx) >= x0 && Math.min(ax, bx) <= x1 && Math.max(ay, by) >= y0 && Math.min(ay, by) <= y1);
      const lengths = t.map((p, i) => Math.hypot(t[(i + 1) % 3][0] - p[0], t[(i + 1) % 3][1] - p[1]));
      const i = lengths.indexOf(Math.max(...lengths));
      if (!touching.length || lengths[i] <= fine) {
        if (!inside((t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, ring)) kept.push(t);
        continue;
      }
      const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      todo.push([[a, m, c], touching], [[m, b, c], touching]);
    }
    out = kept;
  }
  return out;
}
