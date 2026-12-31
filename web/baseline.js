// The "Designs" part of a site page: build, keep and show the model of the site as it is now.
import { frame, query, toModel, MARGIN } from "./model.js";

const SOURCE = "https://overpass-api.de/api/interpreter";
const key = (id) => `model-v1:${id}`;

function el(tag, text, attrs = {}) {
  const node = Object.assign(document.createElement(tag), attrs);
  if (text) node.textContent = text;
  return node;
}

function saved(id, ring) {
  try {
    const entry = JSON.parse(localStorage.getItem(key(id)));
    return entry?.ring === JSON.stringify(ring) ? entry : null;
  } catch { return null; }
}

export function designs(box, id, ring) {
  const entry = saved(id, ring);
  if (entry) return show(box, id, ring, entry);
  const button = el("button", "Create a model of the site today", { type: "button", className: "primary" });
  const status = el("p", "", { role: "status" });
  box.replaceChildren(el("p", "No models yet. A first one can be built from public map data, showing what is there now."), button, status);
  button.addEventListener("click", async () => {
    button.disabled = true;
    status.textContent = "Collecting buildings, streets and trees. This can take half a minute.";
    try {
      const response = await fetch(SOURCE, { method: "POST", body: new URLSearchParams({ data: query(frame(ring).bbox) }), signal: AbortSignal.timeout(45000) });
      if (!response.ok) throw new Error(`Map data server answered ${response.status}`);
      const data = await response.json();
      // The server reports a timed-out or oversized query in "remark" alongside partial data.
      if (data.remark) throw new Error(data.remark);
      const made = { ring: JSON.stringify(ring), date: new Date().toISOString().slice(0, 10), model: toModel(data, ring) };
      if (!made.model.buildings.length && !made.model.roads.length) throw new Error("Nothing is mapped here");
      try { localStorage.setItem(key(id), JSON.stringify(made)); } catch { made.unsaved = true; }
      await show(box, id, ring, made);
    } catch (error) {
      console.error(error);
      status.textContent = "Could not build the model. The free map data server may be busy, so try again in a minute.";
      button.disabled = false;
    }
  });
}

async function show(box, id, ring, { model, date, unsaved }) {
  const count = (from) => model.buildings.filter((b) => b.from === from).length;
  const stage = el("div", "", { className: "stage" });
  const facts = el("ul");
  for (const line of [
    `Buildings: ${model.buildings.length}. Height as mapped: ${count("mapped")}. Worked out from storeys: ${count("storeys")}. Guessed (grey): ${count("guess")}.`,
    `Trees: ${model.trees.length}. Benches: ${model.benches.length}. Street lamps: ${model.lamps.length}. Only those someone has mapped appear.`,
    "Ground is flat, roofs are flat, and street widths are standard stand-ins.",
    `Covers the site (red line) and about ${MARGIN} m around it.`,
  ]) facts.append(el("li", line));
  const credit = el("p", `Data © OpenStreetMap contributors (ODbL), fetched ${date}. `, { className: "muted" });
  credit.append(el("a", "Licence", { href: "https://www.openstreetmap.org/copyright" }));
  const again = el("button", "Fetch the data again", { type: "button" });
  again.addEventListener("click", () => { try { localStorage.removeItem(key(id)); } catch {} location.reload(); });
  box.replaceChildren(el("h3", "As it is today"), stage, el("p", "Drag to turn, pinch or scroll to zoom.", { className: "muted" }),
    facts, el("p", unsaved ? "Your browser would not store this model, so it will be gone when you leave." : "Saved in this browser only.", { className: "muted" }),
    credit, again);
  try {
    (await import("./viewer.js")).view(stage, model);
  } catch (error) {
    console.error(error);
    stage.replaceChildren(el("p", "The 3D view could not start in this browser."));
  }
}
