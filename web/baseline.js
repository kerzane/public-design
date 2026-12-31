// The "Status Quo" part of a site page: build, keep and show models of the site as it is now.
import { MARGIN } from "./model.js";
import { TIERS } from "./tiers.js";

function el(tag, text, attrs = {}) {
  const node = Object.assign(document.createElement(tag), attrs);
  if (text) node.textContent = text;
  return node;
}

// The server builds and keeps models, so everyone sees the same one.
export async function ask(ring, mode, tier) {
  const response = await fetch("api/baseline", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ring, mode, tier }), signal: AbortSignal.timeout(60000) });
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
  const button = el("button", "Create the tier 1 model", { type: "button", className: "primary" });
  const status = el("p", "", { role: "status" });
  box.replaceChildren(el("h3", "Status Quo"), el("p", "No models yet. Start with tier 1, built from public map data. Anyone viewing this site will see it."), button, status, ladder(box, ring, 0, 0));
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

// The tiers in order: view the ones reached, or take the next step.
function ladder(box, ring, reached, current) {
  const list = el("ol", "", { className: "tiers" });
  const status = el("p", "", { role: "status" });
  const step = (label, doing, mode, tier) => {
    const button = el("button", label, { type: "button" });
    button.addEventListener("click", async () => {
      button.disabled = true;
      status.textContent = doing;
      try {
        await show(box, ring, await ask(ring, mode, tier));
      } catch (error) {
        console.error(error);
        status.textContent = error.message;
        button.disabled = false;
      }
    });
    return button;
  };
  for (const { tier, name, adds } of TIERS) {
    const item = el("li", "", { className: tier <= reached ? "done" : "" });
    item.append(el("strong", `Tier ${tier}: ${name}${tier === current ? " (showing)" : ""}`), el("small", adds));
    if (tier <= reached && tier !== current) item.append(step(`View tier ${tier}`, "Loading\u2026", "read", tier));
    if (reached && tier === reached + 1) {
      if (tier === 2) item.append(step("Proceed to tier 2", "Fetching official outlines and tree survey\u2026", "upgrade"));
      else if (tier === 3) item.append(step("Proceed to tier 3", "Adding what has been read from photos\u2026", "upgrade", 3));
      else item.append(el("button", `Proceed to tier ${tier}`, { type: "button", disabled: true }), el("small", "Not available yet."));
    }
    list.append(item);
  }
  const wrap = el("div");
  wrap.append(list, status);
  return wrap;
}

let dispose = () => {};

async function show(box, ring, { model, version, tier, reached, fetchedAt, note }) {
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
    ...(model.records ?? []).map((r) => `Purple: ${r.name}, ${r.h} m from planning and building records, ref ${r.ref} (${r.note}).`),
    ...(model.details ? [`Street and ground detail: tram lines, railings, bollards, bins and similar as mapped in OpenStreetMap${model.detections != null ? "; lamps, poles, signs and traffic lights as detected in street photos, which may include some that have gone" : ""}. Shapes are standard stand-ins.`] : []),
    ...(model.read?.length ? [`Façades of ${model.read.length} buildings are drawn from street photos (${model.read.map((r) => `${r.name}, ${r.years}`).join("; ")}). They are approximations, read by eye or by an AI: walls no photo showed are assumed to match the rest of the building. Other buildings are unchanged.`] : []),
  ]) facts.append(el("li", line));
  const credit = el("p", `Revision ${version}, fetched ${fetchedAt.slice(0, 10)}. Data \u00a9 OpenStreetMap contributors (ODbL)${
    tier >= 2 ? "; building outlines \u00a9 Tailte \u00c9ireann and tree survey \u00a9 South Dublin County Council (CC BY 4.0)" : ""}${model.ground?.coarse ? "; coarse ground levels from Terrain Tiles (EU-DEM, produced using Copernicus data funded by the EU; SRTM courtesy of the USGS)" : ""}${model.records?.length ? "; planning and commencement records (Department of Housing and NBCO, CC BY)" : ""}${model.details ? "; street detail \u00a9 OpenStreetMap contributors and Mapillary (CC BY-SA 4.0)" : ""}${model.read?.length ? `; façades read from Mapillary photos by ${[...new Set(model.read.flatMap((r) => r.by ?? ["bct", "debigc", "ebel", "tamagusko", "yannakis"]))].sort().join(", ")} (CC BY-SA 4.0)` : ""}${count("laser") || model.ground?.covered >= 5 ? "; laser scan \u00a9 Laefer et al., New York University (CC BY 4.0)" : ""}. `, { className: "muted" });
  credit.append(el("a", "Licence", { href: "https://www.openstreetmap.org/copyright" }));
  const parts = [el("h3", "Status Quo"), el("h4", `Tier ${tier}: ${TIERS[tier - 1].name}`), stage,
    el("p", "Drag to turn, pinch or scroll to zoom. Walk (F) puts you on the ground. Keys work the same in both views: up and down arrows move, left and right turn, A and D step sideways, Shift is faster, Page Up and Page Down look up and down. From above, Q and E lower and raise you. Click the model first to use the keyboard.", { className: "muted" }), facts, credit];
  const status = el("p", note ?? "", { role: "status" });
  if (tier === 1) {
    const again = el("button", "Check for newer map data", { type: "button" });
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
    parts.push(again);
  }
  // Tier 2 models built before laser heights can be rebuilt; the old revision is kept.
  if (tier === 2 && !(model.method >= 5)) {
    const rebuild = el("button", "Rebuild with the latest measurements", { type: "button", className: "primary" });
    rebuild.addEventListener("click", async () => {
      rebuild.disabled = true;
      status.textContent = "Rebuilding\u2026";
      try {
        await show(box, ring, await ask(ring, "upgrade"));
      } catch (error) {
        console.error(error);
        status.textContent = error.message;
        rebuild.disabled = false;
      }
    });
    parts.push(rebuild);
  }
  box.replaceChildren(...parts, status, ladder(box, ring, reached, tier));
  try {
    dispose = (await import("./viewer.js")).view(stage, model);
  } catch (error) {
    console.error(error);
    stage.replaceChildren(el("p", "The 3D view could not start in this browser."));
  }
}
