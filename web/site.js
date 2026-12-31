import { hectares } from "./geo.js";
import { loadMine, ringOf, removeSite, hiddenSamples } from "./store.js";
import { designs, ask } from "./baseline.js";

const id = new URLSearchParams(location.search).get("id");
const main = document.getElementById("site");

function el(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

// The delete choices. Each says what it keeps, and asks before doing anything.
function manage(box, ring, own) {
  const section = el("section");
  const status = el("p");
  status.setAttribute("role", "status");
  const action = (label, explain, run) => {
    const button = el("button", label);
    button.type = "button";
    button.className = "danger";
    button.addEventListener("click", async () => {
      if (!confirm(`${label}?\n\n${explain}`)) return;
      section.querySelectorAll("button").forEach((b) => (b.disabled = true));
      status.textContent = "Deleting\u2026";
      try {
        await run();
      } catch (error) {
        console.error(error);
        status.textContent = "That did not work. Nothing else was removed; try again.";
      }
      section.querySelectorAll("button").forEach((b) => (b.disabled = false));
    });
    const row = el("div");
    row.append(button, el("small", explain));
    section.append(row);
  };
  const leave = () => { removeSite(id); location.href = "./"; };
  const siteNote = own ? "Removes its name and outline from this browser." : "Hides this sample in this browser. You can restore it from the home page.";
  section.append(el("h2", "Delete"));
  action("Delete models", "Removes every version of the model and its map data from the server. The site stays.", async () => {
    await ask(ring, "delete-models");
    status.textContent = "Models deleted.";
    designs(box, ring);
  });
  action("Delete stored map data", "Removes the original map download from the server. The models stay, but can't be rebuilt from it.", async () => {
    await ask(ring, "delete-raw");
    status.textContent = "Stored map data deleted.";
  });
  action("Delete site", `${siteNote} Any models stay on the server.`, async () => leave());
  action("Delete everything", `Models and map data go from the server. ${siteNote}`, async () => {
    // Server first: if it fails, the site is still here to try again from.
    await ask(ring, "delete-models");
    leave();
  });
  section.append(status);
  return section;
}

async function find() {
  const own = loadMine().find((f) => f.properties.id === id);
  if (own) return { site: own, own: true };
  const samples = (await (await fetch("sites.json")).json()).features;
  return { site: samples.find((f) => f.properties.id === id && !hiddenSamples().includes(id)), own: false };
}

function show({ site, own }) {
  const mapBox = document.getElementById("map");
  if (!site) {
    mapBox.remove();
    main.replaceChildren(el("h1", "Site not found"),
      el("p", "Projects you create are only visible in the browser where you made them."));
    return;
  }
  const ring = ringOf(site);
  const box = el("div");
  document.title = `${site.properties.name}: Public design platform`;
  main.replaceChildren(
    el("h1", site.properties.name),
    el("p", own ? "Your project, saved in this browser only." : `${site.properties.idea} This is a made-up placeholder.`),
    el("p", `${hectares(ring).toFixed(2)} hectares.`),
    el("h2", "Designs"), box,
    el("h2", "Discussion"), el("p", "Comments are not available yet."));
  main.append(manage(box, ring, own));
  designs(box, ring);

  const bounds = new maplibregl.LngLatBounds();
  ring.forEach((p) => bounds.extend(p));
  const map = new maplibregl.Map({
    container: mapBox,
    style: "https://tiles.openfreemap.org/styles/liberty",
    bounds, fitBoundsOptions: { padding: 40 },
    cooperativeGestures: true,
  });
  map.on("load", () => {
    map.addSource("site", { type: "geojson", data: site });
    map.addLayer({ id: "site-fill", type: "fill", source: "site", paint: { "fill-color": "#14695a", "fill-opacity": 0.25 } });
    map.addLayer({ id: "site-line", type: "line", source: "site", paint: { "line-color": "#14695a", "line-width": 3 } });
  });
}

find().then(show).catch(() => {
  main.replaceChildren(el("p", "Could not load this site. Try reloading the page."));
});
