// Where water is, and how to get across it. Model metres; no DOM here, so it can be tested.
// Water is a mapped water area, or the sea side of the coastline. Roads and paths over it are bridges.

function inside(x, y, ring) {
  let hit = false;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length];
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit;
  }
  return hit;
}

// Distance to a segment, how far along it (0 to 1) and which side (negative is to the right).
function near(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length));
  return { d: Math.hypot(x - ax - dx * t, y - ay - dy * t), t, side: dx * (y - ay) - dy * (x - ax) };
}

export function water(model) {
  const areas = (model.water ?? []).map((ring) => {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    return { ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  const coast = (model.coast ?? []).flatMap((line) => line.slice(1).map((b, i) => [line[i], b]));

  // OpenStreetMap draws coastlines with the sea on the right.
  function sea(x, y) {
    let best;
    for (const [a, b] of coast) {
      const n = near(x, y, a, b);
      if (!best || n.d < best.d) best = n;
    }
    return !!best && best.side < 0;
  }
  const wet = (x, y) => areas.some(({ ring, box }) => x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3] && inside(x, y, ring)) || sea(x, y);
  const onRoad = (x, y) => model.roads.some((road) =>
    road.p.slice(1).some((b, i) => near(x, y, road.p[i], b).d <= Math.max(1.5, road.w / 2)));

  return { sea, wet, onRoad, blocks: (x, y) => wet(x, y) && !onRoad(x, y) };
}

// Ground height that stays level across bridges: each wet stretch of a road or path runs straight
// from the bank on one side to the bank on the other.
export function bridged(model, wet, ground) {
  const decks = [];
  for (const road of model.roads) {
    const points = [];
    road.p.slice(1).forEach(([bx, by], i) => {
      const [ax, ay] = road.p[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2) || 1;
      for (let k = i ? 1 : 0; k <= n; k++) points.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
    });
    const soaked = points.map(([x, y]) => wet(x, y));
    // The bank height is the highest ground within a few metres of the water's edge.
    const bank = (from, step) => {
      let found = null;
      for (let k = from, n = 0; k >= 0 && k < points.length && !soaked[k] && n < 6; k += step, n++)
        found = Math.max(found ?? -Infinity, ground(...points[k]));
      return found;
    };
    for (let i = 0; i < points.length; i++) {
      if (!soaked[i]) continue;
      let end = i;
      while (end + 1 < points.length && soaked[end + 1]) end++;
      const before = bank(i - 1, -1), after = bank(end + 1, 1);
      // A road made only of the bridge itself has no dry points: use the ground at its ends.
      const h0 = before ?? after ?? ground(...points[0]), h1 = after ?? before ?? ground(...points.at(-1));
      const first = Math.max(0, i - 1), last = Math.min(points.length - 1, end + 1);
      for (let k = first; k < last; k++) {
        const height = (n) => h0 + ((h1 - h0) * (n - first)) / (last - first);
        decks.push({ a: points[k], b: points[k + 1], h0: height(k), h1: height(k + 1), half: Math.max(1.5, road.w / 2) + 0.5 });
      }
      i = end;
    }
  }
  return (x, y) => {
    let best;
    for (const deck of decks) {
      const n = near(x, y, deck.a, deck.b);
      if (n.d <= deck.half && (!best || n.d < best.d)) best = { d: n.d, h: deck.h0 + (deck.h1 - deck.h0) * n.t };
    }
    return best ? Math.max(best.h, ground(x, y)) : ground(x, y);
  };
}
