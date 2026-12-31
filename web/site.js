import { hectares } from "./geo.js";
import { loadMine, ringOf } from "./store.js";
import { designs } from "./baseline.js";

const id = new URLSearchParams(location.search).get("id");
const main = document.getElementById("site");

function el(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

async function find() {
  const own = loadMine().find((f) => f.properties.id === id);
  if (own) return { site: own, own: true };
  const samples = (await (await fetch("sites.json")).json()).features;
  return { site: samples.find((f) => f.properties.id === id), own: false };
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
  designs(box, site.properties.id, ring);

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
