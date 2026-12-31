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

// The ground with its basins cut out: flat bed inside, and the quay kept level up to the edge.
export function basins(model, land) {
  const list = (model.basins ?? []).map((b) => ({ ...b, ring: model.water[b.i] }));
  const within = (x, y) => list.find((b) => inside(x, y, b.ring));
  const height = (x, y) => {
    const own = within(x, y);
    if (own) return own.bed;
    const h = land(x, y);
    const edge = list.find((b) => away(x, y, b.ring) < 14);
    return edge && !model.water.some((w) => inside(x, y, w)) ? Math.max(h, edge.rim) : h;
  };
  return { list, within, height };
}
