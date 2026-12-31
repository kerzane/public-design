// Puts façades read from photos on the matching buildings of a measured model (tier 3).
import { READINGS } from "./readings.js";

const middle = (points) => points.reduce((s, p) => [s[0] + p[0] / points.length, s[1] + p[1] / points.length], [0, 0]);
const near = (a, b, limit) => Math.hypot(a[0] - b[0], a[1] - b[1]) < limit;

export function applyReadings(model, toXY, readings = READINGS) {
  const read = [];
  const buildings = model.buildings.map((b) => {
    const found = readings.find((r) => near(toXY(...r.at), middle(b.p), 4));
    if (!found) return b;
    const faces = {};
    for (const { at, ...face } of found.walls ?? []) {
      const spot = toXY(...at);
      const k = b.p.findIndex((p, i) => near(spot, middle([p, b.p[(i + 1) % b.p.length]]), 2));
      if (k >= 0) faces[k] = face;
    }
    read.push({ name: found.name, years: found.years, ...(found.by && { by: found.by }) });
    return { ...b, ...(found.face && { face: found.face }), faces };
  });
  return { ...model, buildings, read };
}
