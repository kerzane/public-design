// Heights taken from planning records, for buildings the 2015 laser scan no longer describes.
// Checked by hand, one at a time. A permission is not proof of what was built, so each entry
// says what else suggests it was. Only the mapped name is used to find the building.
export const RECORDS = [
  { name: "Premier Inn Twilfit House", h: 26.8, ref: "4009/23",
    note: "eight storeys; the map shows the hotel open. Set-backs on the top floor are not drawn" },
];

// Returns the model with recorded heights in place of older ones, and the records that applied.
export function applyRecords(model) {
  const used = RECORDS.filter((r) => model.buildings.some((b) => b.name === r.name));
  if (!used.length) return { model, used };
  return { used, model: { ...model, buildings: model.buildings.map((b) => {
    const record = used.find((r) => r.name === b.name);
    return record ? { ...b, h: record.h, from: "record" } : b;
  }) } };
}
