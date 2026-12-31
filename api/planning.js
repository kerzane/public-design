// Planning applications near a site, from the National Planning Application Database
// (Department of Housing, CC BY 4.0). Asked for live; nothing is stored.
import { frame } from "../web/model.js";
import { cleanRing } from "./service.js";

const SOURCE = "https://services.arcgis.com/NzlPQPKn5QF9v2US/arcgis/rest/services/IrishPlanningApplications/FeatureServer/0/query";
// Applicant names and addresses are deliberately not requested.
const FIELDS = "PlanningAuthority,ApplicationNumber,DevelopmentDescription,DevelopmentAddress,ApplicationStatus,Decision,ReceivedDate,WithdrawnDate,AppealDecision,LinkAppDetails";
// Councils whose records carry no link to the application: send people to their search page.
const SEARCH = { "Dublin City Council": "https://planning.agileapplications.ie/dublincity" };

const clean = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

// Drops the opening "I, <name>, intend to apply for..." so people's names aren't repeated here.
export function summary(text) {
  const all = clean(text);
  const after = all.match(/\b(the (proposed )?development (will )?(consists?|comprises?|includes?)\b.*)$/i);
  if (after) return after[1][0].toUpperCase() + after[1].slice(1);
  if (!/^(protected structure\W*)?(i|we)\b|^.{0,120}\b(intends?|wish(es)?) to apply\b/i.test(all)) return all;
  const rest = all.match(/\b(permission|retention)\b.*?\b(for|to)\b (.*)$/i);
  return rest ? rest[3][0].toUpperCase() + rest[3].slice(1) : "See the council's record for the description.";
}

// A rough pick of the applications likely to have drawings that alter a building's form.
// Putting up signs doesn't count.
export const changesShape = (text) => /demoli|construction of|erection of|extension (to|at)\b|(rear|side|roof|storey|floor|vertical) extension|additional (floor|storey)|new (building|roof|facade|fa\u00e7ade)|storey (building|extension) (to|on|over)/i.test(text.replace(/erection of[^;]{0,80}?sign(s|age)?\b/gi, ""));

export function inside([x, y], ring) {
  let hit = false;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit;
  });
  return hit;
}

export function toList(body, ring) {
  const { toXY } = frame(ring);
  const site = ring.map((p) => toXY(...p));
  const list = [];
  for (const f of body.features ?? []) {
    const p = f.properties, decision = clean(p.Decision).toUpperCase();
    // Invalid applications were never considered.
    if (/INVA/.test(decision) || /invalid/i.test(p.ApplicationStatus ?? "") || f.geometry?.type !== "Point") continue;
    const at = toXY(...f.geometry.coordinates);
    const description = summary(p.DevelopmentDescription);
    const link = clean(p.LinkAppDetails);
    list.push({
      ref: clean(p.ApplicationNumber), council: clean(p.PlanningAuthority), address: clean(p.DevelopmentAddress), description,
      received: p.ReceivedDate ? new Date(p.ReceivedDate).toISOString().slice(0, 10) : null,
      status: p.WithdrawnDate ? "Withdrawn" : clean(p.AppealDecision) ? `On appeal: ${clean(p.AppealDecision).toLowerCase()}`
        : decision ? decision[0] + decision.slice(1).toLowerCase() : clean(p.ApplicationStatus),
      link: /^https?:\/\//i.test(link) ? link : SEARCH[clean(p.PlanningAuthority)] ?? null,
      direct: /^https?:\/\//i.test(link),
      shape: changesShape(description), onSite: inside(at, site), x: at[0], y: at[1],
    });
  }
  // On the site first, then nearest first; newest first at the same spot.
  return list.sort((a, b) => b.onSite - a.onSite || Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || String(b.received).localeCompare(String(a.received)));
}

export async function planning({ ring: given }, source = SOURCE) {
  const ring = cleanRing(given);
  if (!ring) return { status: 400, body: { error: "That outline can't be searched." } };
  const [south, west, north, east] = frame(ring).bbox;
  const params = new URLSearchParams({ f: "geojson", where: "1=1", geometry: [west, south, east, north].join(","),
    geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", spatialRel: "esriSpatialRelIntersects",
    outFields: FIELDS, orderByFields: "ReceivedDate DESC", resultRecordCount: "2000" });
  try {
    const response = await fetch(`${source}?${params}`, { signal: AbortSignal.timeout(25000) });
    if (!response.ok) throw new Error(`planning database answered ${response.status}`);
    const body = await response.json();
    if (!Array.isArray(body.features)) throw new Error("unexpected answer from the planning database");
    return { status: 200, body: { applications: toList(body, ring), more: Boolean(body.exceededTransferLimit || body.properties?.exceededTransferLimit) } };
  } catch (error) {
    console.error(error.message);
    return { status: 502, body: { error: "The planning database did not answer. Try again in a minute." } };
  }
}
