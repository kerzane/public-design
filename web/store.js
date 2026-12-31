// Sites are stored on the server. Earlier versions kept them in the browser; those are moved over once.
export const ringOf = (f) => f.geometry.coordinates[0].slice(0, -1);

const OLD_SITES = "my-sites-v1";

async function change(body) {
  const response = await fetch("api/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "The server did not answer.");
}
export const addSite = (id, name, ring) => change({ action: "add", id, name, ring });
export const removeSite = (id) => change({ action: "delete", id });

// Anything that fails to move stays in the browser and is tried again next time.
async function moveOldSites() {
  let items;
  try { items = JSON.parse(localStorage.getItem(OLD_SITES) ?? "[]"); } catch { return; }
  if (!items.length) return;
  const left = [];
  for (const f of items) await addSite(f.properties.id, f.properties.name, ringOf(f)).catch(() => left.push(f));
  try {
    if (left.length) localStorage.setItem(OLD_SITES, JSON.stringify(left));
    else localStorage.removeItem(OLD_SITES);
  } catch { /* storage is blocked; nothing to tidy */ }
}

export async function loadSites() {
  await moveOldSites();
  const response = await fetch("api/sites", { cache: "no-store" });
  if (!response.ok) throw new Error("The server did not answer.");
  return (await response.json()).sites;
}
