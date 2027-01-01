// A model evolves in rounds. Round 0 is the open-data model; each later round is a set of changes
// an AI made from street photos (written by tools/rounds.py), applied in order.
import { applyReadings } from "./photos.js";
import { measure } from "./basins.js";

const middle = (p) => p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
const near = (a, b, limit) => Math.hypot(a[0] - b[0], a[1] - b[1]) < limit;
const inside = ([x, y], ring) => ring.reduce((hit, [x1, y1], i) => {
  const [x2, y2] = ring[(i + 1) % ring.length];
  return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !hit : hit;
}, false);

// What to say about each round, without its contents.
export const summary = (rounds) => rounds.map((r, i) => ({ n: i + 1, made: r.made, model: r.model,
  added: r.add?.length ?? 0, changed: r.change?.length ?? 0, removed: r.remove?.length ?? 0, read: r.buildings?.length ?? 0 }));

export function compose(base, toXY, rounds) {
  let model = { ...base, buildings: base.buildings.map((b) => ({ ...b })), shapes: [], read: [...(base.read ?? [])], basins: [...(base.basins ?? [])] };
  const by = new Set();
  const building = (at) => model.buildings.find((b) => near(middle(b.p), at, 1));
  for (const round of rounds) {
    // A facade already read (by hand, or in an earlier round) is kept.
    const fresh = (round.buildings ?? []).filter((r) => model.buildings.some((b) => !b.face && near(toXY(...r.at), middle(b.p), 4)));
    if (fresh.length) {
      const applied = applyReadings(model, toXY, fresh);
      model = { ...applied, read: [...model.read, ...applied.read] };
    }
    for (const at of round.place?.dry ?? []) {
      const i = model.water.findIndex((w) => inside(toXY(...at), w));
      if (i >= 0 && model.ground && !model.basins.some((b) => b.i === i)) model.basins.push(measure(model, i));
    }
    if (model.details && !model.details.style && round.place?.style?.paving) model.details = { ...model.details, style: round.place.style };
    for (const c of round.change ?? []) {
      const b = building(c.at);
      if (!b) continue;
      if (c.height) { b.h = c.height; delete b.roof; }
      if (c.colour) {
        b.colour = c.colour;
        if (b.face) b.face = { ...b.face, wall: c.colour };
        if (b.faces) b.faces = Object.fromEntries(Object.entries(b.faces).map(([k, f]) => [k, { ...f, wall: c.colour }]));
      }
    }
    for (const r of round.remove ?? []) {
      if (r.id) model.shapes = model.shapes.filter((s) => s.id !== r.id);
      else if (r.at) { const gone = building(r.at); model.buildings = model.buildings.filter((b) => b !== gone); }
    }
    model.shapes.push(...(round.add ?? []));
    (round.by ?? []).forEach((name) => by.add(name));
  }
  return { ...model, photographers: [...by].sort() };
}
