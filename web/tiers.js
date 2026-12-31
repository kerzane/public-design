// How far a "Status Quo" model (the site as it is now) can be trusted. Only tier 1 can be generated so far.
export const STATUS_QUO = "status-quo";
export const TIERS = [
  { tier: 1, name: "Mapped", adds: "Rough buildings, streets and trees from public map data." },
  { tier: 2, name: "Measured", adds: "Measured heights, ground slope, tree surveys and official building outlines." },
  { tier: 3, name: "Drawn", adds: "Roofs, fa\u00e7ades and materials read from planning drawings." },
  { tier: 4, name: "Photographed", adds: "Appearance checked against as many usable photos as can be found." },
  { tier: 5, name: "Surveyed", adds: "Photo or laser capture, or survey drawings, checked on site." },
];
