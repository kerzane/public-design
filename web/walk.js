// Where a walker can stand, in model metres (x east, y north). Buildings are solid for now, and
// so is open water; `open` is water(model).blocks, which lets bridges through.
const BODY = 0.35; // how close to a wall you can get

function inside(x, y, ring) {
  let hit = false;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length];
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit;
  }
  return hit;
}

export function blocked(x, y, buildings, deep = () => false) {
  return [[0, 0], [BODY, 0], [-BODY, 0], [0, BODY], [0, -BODY]]
    .some(([dx, dy]) => deep(x + dx, y + dy) || buildings.some((b) => inside(x + dx, y + dy, b.p)));
}

// Moves towards (x, y) in short steps so walls can't be jumped, sliding along them when blocked.
export function move([px, py], [x, y], buildings, deep) {
  if (blocked(px, py, buildings, deep)) return [x, y]; // never trap someone who is already inside
  const steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 0.25));
  const dx = (x - px) / steps, dy = (y - py) / steps;
  for (let i = 0; i < steps; i++) {
    if (!blocked(px + dx, py + dy, buildings, deep)) { px += dx; py += dy; }
    else if (!blocked(px + dx, py, buildings, deep)) px += dx;
    else if (!blocked(px, py + dy, buildings, deep)) py += dy;
  }
  return [px, py];
}

// The open spot nearest to where you were looking.
export function freeSpot([x, y], buildings, deep) {
  for (let r = 0; r <= 300; r += 1.5) {
    const n = r ? Math.ceil((2 * Math.PI * r) / 1.5) : 1;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n, at = [x + r * Math.cos(a), y + r * Math.sin(a)];
      if (!blocked(...at, buildings, deep)) return at;
    }
  }
  return [x, y];
}
