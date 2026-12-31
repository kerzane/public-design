import { hectares, overlaps, problem, MAX_HECTARES } from "./geo.js";
import { loadSites, addSite, ringOf, restoreSamples } from "./store.js";

const $ = (id) => document.getElementById(id);
const collection = (features) => ({ type: "FeatureCollection", features });

let samples = [];
let mine = [];
let problemText = "";
let drawing = null; // array of corners while drawing
let selected = null;

const hidden = new Set();
const all = () => [...samples.filter((f) => !hidden.has(f.properties.id)), ...mine];

const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/liberty",
  center: [-6.259, 53.347],
  zoom: 13.2,
});
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

function el(tag, text, attrs = {}) {
  const node = Object.assign(document.createElement(tag), attrs);
  if (text) node.textContent = text;
  return node;
}

function refresh() {
  map.getSource("sites")?.setData(collection(all().map((f) => ({
    ...f, properties: { ...f.properties, selected: f === selected, mine: mine.includes(f) },
  }))));
  map.getSource("dots")?.setData(collection(all().map((f) => {
    const ring = ringOf(f);
    const mean = (i) => ring.reduce((sum, p) => sum + p[i], 0) / ring.length;
    return { type: "Feature", properties: { id: f.properties.id, mine: mine.includes(f) }, geometry: { type: "Point", coordinates: [mean(0), mean(1)] } };
  })));
  const pts = drawing ?? [];
  const shapes = pts.map((p) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: p } }));
  if (pts.length > 1) shapes.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.length > 2 ? [...pts, pts[0]] : pts } });
  map.getSource("draft")?.setData(collection(shapes));
  drawPanel();
}

function select(feature, move = true) {
  selected = feature;
  if (feature && move) {
    const bounds = new maplibregl.LngLatBounds();
    ringOf(feature).forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, { padding: 120, maxZoom: 17 });
  }
  refresh();
}

function button(label, onClick, attrs = {}) {
  const b = el("button", label, { type: "button", ...attrs });
  b.addEventListener("click", onClick);
  return b;
}

function drawPanel() {
  const panel = $("panel");
  panel.replaceChildren();
  panel.classList.toggle("drawing", Boolean(drawing));
  if (drawing) return drawForm(panel);
  if (selected) {
    const own = mine.includes(selected);
    panel.append(el("h2", selected.properties.name),
      el("p", own ? "Your project." : selected.properties.idea),
      el("p", `${hectares(ringOf(selected)).toFixed(2)} hectares. Designs are not built yet.`, { className: "muted" }),
      el("a", "Open site page", { href: `site.html?id=${encodeURIComponent(selected.properties.id)}`, className: "button primary" }),
      button("Back to all projects", () => select(null)));
    return;
  }
  panel.append(button("New project", () => { drawing = []; selected = null; refresh(); }, { className: "primary" }));
  if (problemText) panel.append(el("p", problemText, { className: "warn" }));
  const list = el("ul");
  for (const f of all()) {
    const item = el("li");
    item.append(button(`${f.properties.name}${mine.includes(f) ? " (yours)" : " (sample)"}`, () => select(f)));
    list.append(item);
  }
  panel.append(list);
  if (hidden.size) panel.append(button("Restore deleted samples", async () => {
    try { await restoreSamples(); hidden.clear(); problemText = ""; } catch (error) { problemText = error.message; }
    refresh();
  }));
}

function drawForm(panel) {
  const size = drawing.length > 2 ? ` ${hectares(drawing).toFixed(2)} of ${MAX_HECTARES} hectares.` : "";
  const issue = drawing.length > 2 ? problem(drawing) : "";
  panel.append(el("h2", "Outline your site"), el("p", `Tap the map to add each corner.${size}`));
  if (issue) panel.append(el("p", issue, { className: "warn" }));
  if (drawing.length > 2) {
    const near = all().filter((f) => overlaps(drawing, ringOf(f)));
    if (near.length) {
      panel.append(el("p", "This overlaps an existing project. You could join it instead:"));
      near.forEach((f) => panel.append(button(f.properties.name, () => { drawing = null; select(f); })));
    }
  }
  const form = el("form");
  const name = el("input", "", { placeholder: "Project name", maxLength: 80, required: true, value: $("panel").dataset.name ?? "" });
  name.setAttribute("aria-label", "Project name");
  name.addEventListener("input", () => { panel.dataset.name = name.value; });
  form.append(name, el("button", "Save", { type: "submit", className: "primary", disabled: Boolean(problem(drawing)) }));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (problem(drawing) || !name.value.trim()) return;
    const feature = { type: "Feature", properties: { id: crypto.randomUUID?.() ?? String(Date.now()), name: name.value.trim() },
      geometry: { type: "Polygon", coordinates: [[...drawing, drawing[0]]] } };
    form.querySelector("[type=submit]").disabled = true;
    try {
      await addSite(feature.properties.id, feature.properties.name, ringOf(feature));
    } catch (error) {
      form.querySelector("[type=submit]").disabled = false;
      alert(error.message); // the outline stays on screen to try again
      return;
    }
    mine.push(feature);
    drawing = null;
    delete panel.dataset.name;
    select(feature);
  });
  panel.append(form,
    button("Undo corner", () => { drawing.pop(); refresh(); }, { disabled: !drawing.length }),
    button("Cancel", () => { drawing = null; delete panel.dataset.name; refresh(); }));
}

drawPanel();

map.on("load", async () => {
  map.addSource("sites", { type: "geojson", data: collection([]) });
  map.addSource("dots", { type: "geojson", data: collection([]) });
  map.addSource("draft", { type: "geojson", data: collection([]) });
  const colour = ["case", ["get", "mine"], "#b4530a", "#14695a"];
  map.addLayer({ id: "sites-fill", type: "fill", source: "sites", paint: { "fill-color": colour, "fill-opacity": ["case", ["get", "selected"], 0.5, 0.25] } });
  map.addLayer({ id: "sites-line", type: "line", source: "sites", paint: { "line-color": colour, "line-width": ["case", ["get", "selected"], 4, 2] } });
  // Markers keep small sites visible when zoomed out.
  map.addLayer({ id: "sites-dot", type: "circle", source: "dots", maxzoom: 15, paint: { "circle-color": colour, "circle-radius": 9, "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
  map.addLayer({ id: "draft-line", type: "line", source: "draft", paint: { "line-color": "#1d4ed8", "line-width": 3 } });
  map.addLayer({ id: "draft-point", type: "circle", source: "draft", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": "#1d4ed8", "circle-radius": 6 } });
  try {
    samples = (await (await fetch("sites.json")).json()).features;
  } catch { console.error("Could not load sample sites"); }
  try {
    const saved = await loadSites();
    mine = saved.sites;
    saved.hidden.forEach((id) => hidden.add(id));
  } catch { problemText = "Could not load your saved sites. Try reloading the page."; }
  refresh();
});

map.on("click", (e) => {
  if (drawing) {
    drawing.push([e.lngLat.lng, e.lngLat.lat]);
    refresh();
    return;
  }
  if (!map.getLayer("sites-fill")) return;
  const hit = map.queryRenderedFeatures(e.point, { layers: ["sites-dot", "sites-fill"] })[0];
  if (hit) select(all().find((f) => f.properties.id === hit.properties.id));
});
