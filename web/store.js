// Sites a visitor created are kept in their browser until there is a database.
export const KEY = "my-sites-v1";
export const ringOf = (f) => f.geometry.coordinates[0].slice(0, -1);

export function loadMine() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return list.filter((f) => f?.properties?.name && f?.geometry?.coordinates?.[0]?.length > 3);
  } catch { return []; }
}
