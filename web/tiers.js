// How far a "Status Quo" model (the site as it is now) can be trusted. Tiers 1 and 2 can be generated so far.
export const STATUS_QUO = "status-quo";
export const TIERS = [
  { tier: 1, name: "Mapped", adds: "Rough buildings, streets and trees from public map data." },
  { tier: 2, name: "Measured", adds: "Official building outlines, laser-measured heights and roof shapes in central Dublin, and surveyed trees in South Dublin, and ground levels (detailed where the laser scan reaches, coarse elsewhere). Buildings changed since 2015 are updated from planning records where checked." },
  { tier: 3, name: "Drawn", adds: "Roofs, fa\u00e7ades and materials read from planning drawings." },
  { tier: 4, name: "Photographed", adds: "Appearance checked against as many usable photos as can be found." },
];
