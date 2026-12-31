// The "Designs" part of a site page: build, keep and show the model of the site as it is now.
import { MARGIN } from "./model.js";

function el(tag, text, attrs = {}) {
  const node = Object.assign(document.createElement(tag), attrs);
  if (text) node.textContent = text;
  return node;
}

// The server builds and keeps models, so everyone sees the same one.
export async function ask(ring, mode) {
  const response = await fetch("api/baseline", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ring, mode }), signal: AbortSignal.timeout(60000) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

export async function designs(box, ring) {
  box.replaceChildren(el("p", "Looking for a model\u2026"));
  let found;
  try {
    found = await ask(ring, "read");
  } catch (error) {
    console.error(error);
    const retry = el("button", "Try again", { type: "button" });
    retry.addEventListener("click", () => designs(box, ring));
    return box.replaceChildren(el("p", "Could not check for a model."), retry);
  }
  if (found.model) return show(box, ring, found);
  const button = el("button", "Create a model of the site today", { type: "button", className: "primary" });
  const status = el("p", "", { role: "status" });
  box.replaceChildren(el("p", "No models yet. A first one can be built from public map data, showing what is there now. Anyone viewing this site will see it."), button, status);
  button.addEventListener("click", async () => {
    button.disabled = true;
    status.textContent = "Collecting buildings, streets and trees. This can take half a minute.";
    try {
      await show(box, ring, await ask(ring, "create"));
    } catch (error) {
      console.error(error);
      status.textContent = `Could not build the model. ${error.message}`;
      button.disabled = false;
    }
  });
}

let dispose = () => {};

async function show(box, ring, { model, version, fetchedAt, note }) {
  dispose();
  const count = (from) => model.buildings.filter((b) => b.from === from).length;
  const stage = el("div", "", { className: "stage" });
  const facts = el("ul");
  for (const line of [
    `Buildings: ${model.buildings.length}. Height as mapped: ${count("mapped")}. Worked out from storeys: ${count("storeys")}. Guessed (grey): ${count("guess")}.`,
    `Trees: ${model.trees.length}. Benches: ${model.benches.length}. Street lamps: ${model.lamps.length}. Only those someone has mapped appear.`,
    "Ground is flat, roofs are flat, and street widths are standard stand-ins.",
    `Covers the site (red line) and about ${MARGIN} m around it.`,
  ]) facts.append(el("li", line));
  const credit = el("p", `Version ${version}. Data \u00a9 OpenStreetMap contributors (ODbL), fetched ${fetchedAt.slice(0, 10)}. `, { className: "muted" });
  credit.append(el("a", "Licence", { href: "https://www.openstreetmap.org/copyright" }));
  const again = el("button", "Check for newer map data", { type: "button" });
  const status = el("p", note ?? "", { role: "status" });
  again.addEventListener("click", async () => {
    again.disabled = true;
    status.textContent = "Fetching. The current model stays if this fails.";
    try {
      await show(box, ring, await ask(ring, "refresh"));
    } catch (error) {
      console.error(error);
      status.textContent = error.message;
      again.disabled = false;
    }
  });
  box.replaceChildren(el("h3", "As it is today"), stage, el("p", "Drag to turn, pinch or scroll to zoom.", { className: "muted" }),
    facts, credit, again, status);
  try {
    dispose = (await import("./viewer.js")).view(stage, model);
  } catch (error) {
    console.error(error);
    stage.replaceChildren(el("p", "The 3D view could not start in this browser."));
  }
}
