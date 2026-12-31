// Pure geometry helpers. A ring is an array of [lon, lat] points, not repeated at the end.
export const MAX_HECTARES = 5;

export function hectares(ring) {
  if (ring.length < 3) return 0;
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  let sum = 0;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += (x1 * kx) * (y2 * ky) - (x2 * kx) * (y1 * ky);
  });
  return Math.abs(sum) / 2 / 10000;
}

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function segmentsCross(a, b, c, d) {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
}

const edges = (ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]]);

export function selfIntersects(ring) {
  const e = edges(ring);
  return e.some(([a, b], i) => e.slice(i + 1).some(([c, d]) => segmentsCross(a, b, c, d)));
}

function inside([x, y], ring) {
  let hit = false;
  for (const [[x1, y1], [x2, y2]] of edges(ring)) {
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit;
  }
  return hit;
}

export function overlaps(a, b) {
  return a.some((p) => inside(p, b)) || b.some((p) => inside(p, a)) ||
    edges(a).some(([p, q]) => edges(b).some(([r, s]) => segmentsCross(p, q, r, s)));
}

// Returns a message saying why the outline can't be saved, or "" if it can.
export function problem(ring) {
  if (ring.length < 3) return "Add at least three corners.";
  if (selfIntersects(ring)) return "The outline crosses itself.";
  if (hectares(ring) > MAX_HECTARES) return `Too big: the limit is ${MAX_HECTARES} hectares.`;
  if (hectares(ring) < 0.001) return "Too small: spread the corners out.";
  return "";
}
