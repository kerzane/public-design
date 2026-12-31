// The planning applications section of a site page.
import { setPins } from "./pins.js";

const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });

export async function applications(box, ring) {
  box.replaceChildren(el("p", "Looking up planning applications\u2026"));
  let found;
  try {
    const response = await fetch("api/planning", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ring }) });
    found = await response.json();
    if (!response.ok) throw new Error(found.error);
  } catch (error) {
    console.error(error);
    const again = el("button", "Try again", { type: "button" });
    again.addEventListener("click", () => applications(box, ring));
    box.replaceChildren(el("p", "Could not look up planning applications."), again);
    return;
  }
  const all = found.applications;
  const only = el("input", "", { type: "checkbox", checked: true });
  const label = el("label", "");
  label.append(only, " Only those likely to change a building's shape (a rough guess from the wording)");
  const count = el("p", "", { className: "muted" });
  const list = el("ol", "", { className: "applications" });

  function draw() {
    const shown = all.filter((a) => !only.checked || a.shape);
    // One number per spot, so several applications for one address share a marker.
    const spots = [];
    for (const a of shown) {
      const spot = spots.find((s) => Math.hypot(s.x - a.x, s.y - a.y) < 3);
      if (spot) spot.items.push(a);
      else spots.push({ x: a.x, y: a.y, items: [a] });
    }
    count.textContent = `${shown.length} of ${all.length} applications on or around the site, at ${spots.length} spots. The numbers match the markers on the model.${found.more ? " There are more than could be fetched." : ""}`;
    list.replaceChildren(...spots.map((spot) => {
      const item = el("li", "");
      item.append(el("strong", `${spot.items[0].address}${spot.items[0].onSite ? " (on the site)" : ""}`));
      for (const a of spot.items) {
        const more = el("details", "");
        const line = el("p", `${a.ref}, ${a.council}. `, { className: "muted" });
        if (a.link) line.append(el("a", a.direct ? "Council record and drawings" : "Council search page (enter the reference)", { href: a.link, target: "_blank", rel: "noopener" }));
        more.append(el("summary", `${a.received?.slice(0, 4) ?? "Undated"}: ${a.status}`), el("p", a.description), line);
        item.append(more);
      }
      return item;
    }));
    setPins(spots.map((s, i) => ({ x: s.x, y: s.y, n: i + 1 })));
  }
  only.addEventListener("change", draw);
  box.replaceChildren(label, count, list,
    el("p", "National Planning Application Database, \u00a9 Department of Housing, Local Government and Heritage (CC BY 4.0). Invalid applications are left out. A granted permission may never have been built.", { className: "muted" }));
  draw();
}
