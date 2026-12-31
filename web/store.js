// Sites a visitor created are kept in their browser until there is a database.
export const KEY = "my-sites-v1";
export const ringOf = (f) => f.geometry.coordinates[0].slice(0, -1);

export function loadMine() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return list.filter((f) => f?.properties?.name && f?.geometry?.coordinates?.[0]?.length > 3);
  } catch { return []; }
}

// Samples come from a file in the repository, so "removing" one hides it in this browser.
const HIDDEN = "hidden-samples-v1";
export function hiddenSamples() {
  try { return JSON.parse(localStorage.getItem(HIDDEN) ?? "[]"); } catch { return []; }
}
export const restoreSamples = () => localStorage.removeItem(HIDDEN);

export function removeSite(id) {
  const mine = loadMine();
  if (mine.some((f) => f.properties.id === id)) localStorage.setItem(KEY, JSON.stringify(mine.filter((f) => f.properties.id !== id)));
  else localStorage.setItem(HIDDEN, JSON.stringify([...new Set([...hiddenSamples(), id])]));
}
