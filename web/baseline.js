// The "Status Quo" part of a site page: build, keep and show models of the site as it is now.
import { MARGIN } from "./model.js";

function el(tag, text, attrs = {}) {
  const node = Object.assign(document.createElement(tag), attrs);
  if (text) node.textContent = text;
  return node;
}

// The server builds and keeps models, so everyone sees the same one.
export async function ask(ring, mode, round) {
  const response = await fetch("api/baseline", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ring, mode, round }), signal: AbortSignal.timeout(90000) });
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
  if (found.model && found.tier >= 2) return show(box, ring, found);
  const button = el("button", "Create the model", { type: "button", className: "primary" });
  const status = el("p", "", { role: "status" });
  box.replaceChildren(el("h3", "Status Quo"), el("p", "No model yet. It starts from public map data and laser measurements, then improves in rounds from street photos. Anyone viewing this site will see it."), button, status);
  button.addEventListener("click", async () => {
    button.disabled = true;
    status.textContent = "Collecting buildings, streets, trees and measurements. This can take a minute.";
    try {
      await ask(ring, "create");
      await ask(ring, "upgrade");
      await show(box, ring, await ask(ring, "read"));
    } catch (error) {
      console.error(error);
      status.textContent = `Could not build the model. ${error.message}`;
      button.disabled = false;
    }
  });
}

// Chooses which round of the model to look at; the latest is shown first.
function history(box, ring, round, rounds) {
  const wrap = el("div", "", { className: "rounds" });
  const status = el("p", rounds.length ? "" : "The first photo round has not run yet. It usually starts within an hour or so.", { role: "status" });
  const choose = el("select", "", { id: "round" });
  const when = (made) => new Date(made).toLocaleString("en-IE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  for (const r of [...rounds].reverse()) {
    const changes = r.added + r.changed + r.removed + r.read;
    choose.append(el("option", `Round ${r.n}${r.n === rounds.length ? " (latest)" : ""}: ${when(r.made)}, ${changes ? `${changes} changes` : "no changes"}`, { value: r.n }));
  }
  choose.append(el("option", "Round 0: open data only", { value: 0 }));
  choose.value = round;
  choose.addEventListener("change", async () => {
    choose.disabled = true;
    status.textContent = "Loading\u2026";
    try {
      await show(box, ring, await ask(ring, "read", Number(choose.value)));
    } catch (error) {
      console.error(error);
      status.textContent = error.message;
      choose.disabled = false;
    }
  });
  wrap.append(el("label", "Version ", { htmlFor: "round" }), choose, el("p", "A new round runs every 6 hours.", { className: "muted" }), status);
  return wrap;
}

let dispose = () => {};

async function show(box, ring, { model, version, fetchedAt, note, round = 0, rounds = [] }) {
  const tier = round ? 3 : 2;
  dispose();
  const count = (from) => model.buildings.filter((b) => b.from === from).length;
  const stage = el("div", "", { className: "stage" });
  const facts = el("ul");
  for (const line of [
    `Buildings: ${model.buildings.length}. ${tier >= 2 ? `Height measured by laser in 2015: ${count("laser")}. ` : ""}Height as mapped: ${count("mapped")}. Worked out from storeys: ${count("storeys")}. Guessed (grey): ${count("guess")}.`,
    tier >= 2
      ? `Building outlines are official. Trees from the South Dublin survey: ${model.surveyed}${model.surveyed ? "" : " (it does not cover this area)"}. All trees shown: ${model.trees.length}.`
      : `Trees: ${model.trees.length}. Benches: ${model.benches.length}. Street lamps: ${model.lamps.length}. Only those someone has mapped appear.`,
    ...(count("laser") ? ["Laser heights are roof height above nearby low points, so changes since 2015 are missed."] : []),
    model.ground
      ? `${!model.ground.coarse ? "Ground is estimated from the 2015 laser scan." : model.ground.covered >= 5 ? `Ground is from the 2015 laser scan for ${model.ground.covered}% of this area; the rest is from coarse national data and may be a few metres out.` : "Ground is from coarse national data: it shows the general slope only and may be a few metres out."} Roof shapes are from the 2015 scan where it has them, to about 2 m detail; other roofs are flat. Street widths are standard stand-ins.`
      : "Ground is flat, roofs are flat, and street widths are standard stand-ins.",
    `Covers the site (red line) and about ${MARGIN} m around it.`,
    ...(model.shapes?.length ? [`${model.shapes.length} smaller items and details were added by an AI from street photos. It can misplace or invent things; later rounds may correct them.`] : []),
    ...(model.records ?? []).map((r) => `Purple: ${r.name}, ${r.h} m from planning and building records, ref ${r.ref} (${r.note}).`),
    ...(model.details ? [`Street and ground detail: tram lines, railings, bollards, bins and similar as mapped in OpenStreetMap${model.detections != null ? "; lamps, poles, signs and traffic lights as detected in street photos, which may include some that have gone" : ""}. Shapes are standard stand-ins.`] : []),
    ...(model.read?.length ? [`Façades of ${model.read.length} buildings are drawn from street photos (${model.read.map((r) => `${r.name}, ${r.years}`).join("; ")}). They are approximations, read by eye or by an AI: walls no photo showed are assumed to match the rest of the building. Other buildings are unchanged.`] : []),
  ]) facts.append(el("li", line));
  const credit = el("p", `${model.photographers?.length ? `Photo rounds use Mapillary photos by ${model.photographers.join(", ")} (CC BY-SA 4.0). ` : ""}Revision ${version}, ${round ? "updated" : "fetched"} ${fetchedAt.slice(0, 10)}. Data \u00a9 OpenStreetMap contributors (ODbL)${
    tier >= 2 ? "; building outlines \u00a9 Tailte \u00c9ireann and tree survey \u00a9 South Dublin County Council (CC BY 4.0)" : ""}${model.ground?.coarse ? "; coarse ground levels from Terrain Tiles (EU-DEM, produced using Copernicus data funded by the EU; SRTM courtesy of the USGS)" : ""}${model.records?.length ? "; planning and commencement records (Department of Housing and NBCO, CC BY)" : ""}${model.details ? "; street detail \u00a9 OpenStreetMap contributors and Mapillary (CC BY-SA 4.0)" : ""}${model.read?.length ? `; façades read from Mapillary photos by ${[...new Set(model.read.flatMap((r) => r.by ?? ["bct", "debigc", "ebel", "tamagusko", "yannakis"]))].sort().join(", ")} (CC BY-SA 4.0)` : ""}${count("laser") || model.ground?.covered >= 5 ? "; laser scan \u00a9 Laefer et al., New York University (CC BY 4.0)" : ""}. `, { className: "muted" });
  credit.append(el("a", "Licence", { href: "https://www.openstreetmap.org/copyright" }));
  const page = new URLSearchParams({ id: new URLSearchParams(location.search).get("id"), round });
  const explore = el("a", "Explore full page", { href: `explore.html?${page}`, className: "button primary" });
  const parts = [el("h3", "Status Quo"), history(box, ring, round, rounds), explore, stage,
    el("p", "Drag to turn, pinch or scroll to zoom. Walk (F) puts you on the ground, with a small plan: tap it to go there. Keys work the same in both views: up and down arrows move, left and right turn, A and D step sideways, Shift is faster, Page Up and Page Down look up and down. From above, Q and E lower and raise you. Click the model first to use the keyboard.", { className: "muted" }), facts, credit];
  const status = el("p", note ?? "", { role: "status" });
  // Models built before laser heights can be rebuilt; the old revision is kept.
  if (!round && !(model.method >= 5)) {
    const rebuild = el("button", "Rebuild with the latest measurements", { type: "button", className: "primary" });
    rebuild.addEventListener("click", async () => {
      rebuild.disabled = true;
      status.textContent = "Rebuilding\u2026";
      try {
        await ask(ring, "upgrade");
        await show(box, ring, await ask(ring, "read"));
      } catch (error) {
        console.error(error);
        status.textContent = error.message;
        rebuild.disabled = false;
      }
    });
    parts.push(rebuild);
  }
  box.replaceChildren(...parts, status);
  try {
    dispose = (await import("./viewer.js")).view(stage, model);
  } catch (error) {
    console.error(error);
    stage.replaceChildren(el("p", "The 3D view could not start in this browser."));
  }
}
