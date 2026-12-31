// How far a "Status Quo" model (the site as it is now) can be trusted. Tiers 1 and 2 can be generated so far.
export const STATUS_QUO = "status-quo";
export const TIERS = [
  { tier: 1, name: "Mapped", adds: "Rough buildings, streets and trees from public map data." },
  { tier: 2, name: "Measured", adds: "Official building outlines, laser-measured heights and roof shapes in central Dublin, and surveyed trees in South Dublin, and ground levels (detailed where the laser scan reaches, coarse elsewhere). Buildings changed since 2015 are updated from planning records where checked." },
  { tier: 3, name: "Photographed", adds: "Street detail from maps and street photos (tram lines, railings, lamps, signs and more), plus façades, paving and drained water where the photos of a place have been read." },
];
