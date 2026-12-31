// Sites are stored on the server. Earlier versions kept them in the browser; those are moved over once.
export const ringOf = (f) => f.geometry.coordinates[0].slice(0, -1);

const OLD_SITES = "my-sites-v1";
const OLD_HIDDEN = "hidden-samples-v1";

async function change(body) {
  const response = await fetch("api/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "The server did not answer.");
}
export const addSite = (id, name, ring) => change({ action: "add", id, name, ring });
export const removeSite = (id) => change({ action: "delete", id });
export const restoreSamples = () => change({ action: "restore" });

function old(key) {
  try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; }
}

// Anything that fails to move stays in the browser and is tried again next time.
async function moveOldData() {
  for (const [key, move] of [
    [OLD_SITES, (f) => addSite(f.properties.id, f.properties.name, ringOf(f))],
    [OLD_HIDDEN, (id) => removeSite(id)],
  ]) {
    const items = old(key);
    if (!items.length) continue;
    const left = [];
    for (const item of items) await move(item).catch(() => left.push(item));
    try {
      if (left.length) localStorage.setItem(key, JSON.stringify(left));
      else localStorage.removeItem(key);
    } catch { /* storage is blocked; nothing to tidy */ }
  }
}

export async function loadSites() {
  await moveOldData();
  const response = await fetch("api/sites", { cache: "no-store" });
  if (!response.ok) throw new Error("The server did not answer.");
  return response.json();
}
