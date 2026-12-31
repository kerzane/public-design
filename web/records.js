// Heights from planning applications and building control notices, for buildings the 2015 laser
// scan no longer describes. Checked by hand, one at a time: each needs a sign that it was built.
// Sources: National Planning Application Database and the national commencement notice data (CC BY).
export const RECORDS = [
  { name: "Premier Inn Twilfit House", at: [-6.2665574, 53.3477004], h: 26.8, ref: "4009/23",
    note: "work started 2024 and the map shows the hotel; top-floor set-backs are not drawn" },
  { name: "National Transport Authority", at: [-6.2790895, 53.3474743], h: 24, ref: "3475/19",
    note: "completion certificate issued; estimated from a top floor at 20.5 m plus one storey" },
  { at: [-6.2412911, 53.3434661], h: 8.7, ref: "2964/21",
    note: "work started 2023; no completion certificate seen" },
];

function inside([x, y], ring) {
  let hit = false;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit;
  });
  return hit;
}
const near = (ring, [x, y], limit) => ring.some(([px, py]) => Math.hypot(px - x, py - y) < limit);

// Puts recorded heights on the matching outlines (by mapped name nearby, else the outline at the
// spot). A recorded building loses its old roof shape. Returns the records that matched.
export function applyRecords(buildings, toXY, records = RECORDS) {
  const used = [];
  const out = buildings.map((b) => {
    const record = records.find((r) => {
      const at = toXY(...r.at);
      return r.name ? b.name === r.name && near(b.p, at, 60) : inside(at, b.p);
    });
    if (!record) return b;
    if (!used.includes(record)) used.push(record);
    const { roof, ...rest } = b;
    return { ...rest, h: record.h, from: "record" };
  });
  return { buildings: out, used: used.map(({ name, h, ref, note }) => ({ name: name ?? "A building", h, ref, note })) };
}
