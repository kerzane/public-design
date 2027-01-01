// A page for looking around one site's model, filling the window or the whole screen.
import { loadSites, ringOf } from "./store.js";
import { ask } from "./baseline.js";
import { view } from "./viewer.js";

const query = new URLSearchParams(location.search), id = query.get("id");
const $ = (selector) => document.querySelector(selector);
const stage = $(".stage"), full = $("#full");
const say = (text) => { const p = document.createElement("p"); p.textContent = text; stage.replaceChildren(p); };

if (id) $("#back").href = `site.html?id=${encodeURIComponent(id)}`;
if (document.fullscreenEnabled) { // some phones, iPhones among them, only allow it for video
  full.hidden = false;
  full.addEventListener("click", async () => {
    try {
      await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
    } catch (error) { console.error(error); }
    stage.focus({ preventScroll: true });
  });
  document.addEventListener("fullscreenchange", () => { full.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen"; });
}

try {
  const site = (await loadSites()).find((f) => f.properties.id === id);
  if (!site) say("Site not found. It may have been deleted.");
  else {
    document.title = `${site.properties.name}: model`;
    const round = query.has("round") ? Number(query.get("round")) : undefined;
    const found = await ask(ringOf(site), "read", round);
    if (!found.model || found.tier < 2) say("This site has no model yet. Create one from the site page.");
    else {
      $("#version").textContent = `${site.properties.name}, round ${found.round ?? 0}`;
      view(stage, found.model);
      stage.focus({ preventScroll: true });
    }
  }
} catch (error) {
  console.error(error);
  say("Could not show the model. Try reloading the page.");
}
