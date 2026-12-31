// Ground height on a grid in model metres. No DOM or three.js here, so it can be tested.
// ground = { x, y (south-west corner), step, cols, rows, z: row by row from the south }

// Height at (x, y), following the same two triangles per square that are drawn. Flat without data.
export function level(ground, x, y) {
  if (!ground) return 0;
  const { cols, rows, step, z } = ground;
  const u = Math.max(0, Math.min(cols - 1.000001, (x - ground.x) / step));
  const v = Math.max(0, Math.min(rows - 1.000001, (y - ground.y) / step));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = j * cols + i;
  return a + b <= 1
    ? z[at] + (z[at + 1] - z[at]) * a + (z[at + cols] - z[at]) * b
    : z[at + cols + 1] + (z[at + cols] - z[at + cols + 1]) * (1 - a) + (z[at + 1] - z[at + cols + 1]) * (1 - b);
}

// Splits triangles until no edge is longer than `edge`, so flat shapes can follow the ground.
export function split(triangles, edge, box = [-Infinity, -Infinity, Infinity, Infinity]) {
  // Pieces wholly outside the box are left as they are: map shapes can run far beyond the model.
  const outside = (t) => [0, 1].some((k) => t.every((p) => p[k] < box[k]) || t.every((p) => p[k] > box[k + 2]));
  const out = [], todo = [...triangles];
  while (todo.length) {
    const t = todo.pop();
    const lengths = t.map((p, i) => Math.hypot(t[(i + 1) % 3][0] - p[0], t[(i + 1) % 3][1] - p[1]));
    const i = lengths.indexOf(Math.max(...lengths));
    if (lengths[i] <= edge || outside(t)) { out.push(t); continue; }
    const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    todo.push([a, m, c], [m, b, c]);
  }
  return out;
}
