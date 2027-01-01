// A small plan of the model for walk mode: where you are, which way you face, and a tap to go elsewhere.
// North is up. The plan covers -limit..limit metres each way.
const PIXELS = 440;

export const planScale = (limit) => ({
  toPlan: (x, y) => [((x + limit) / (2 * limit)) * PIXELS, ((limit - y) / (2 * limit)) * PIXELS],
  toModel: (fx, fy) => [fx * 2 * limit - limit, limit - fy * 2 * limit], // fx, fy: 0..1 across the plan
});

export function minimap(model, limit, sea) {
  const { toPlan, toModel } = planScale(limit), scale = PIXELS / (2 * limit);
  const sheet = () => Object.assign(document.createElement("canvas"), { width: PIXELS, height: PIXELS });
  const canvas = sheet(), base = sheet(), pen = base.getContext("2d");
  canvas.className = "minimap";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Plan of the site. Tap a place to go there.");

  const path = (points, closed) => {
    pen.beginPath();
    points.forEach(([x, y], i) => pen[i ? "lineTo" : "moveTo"](...toPlan(x, y)));
    if (closed) pen.closePath();
  };
  const fill = (ring, colour) => { path(ring, true); pen.fillStyle = colour; pen.fill(); };
  const line = (points, colour, metres, closed) => {
    path(points, closed);
    pen.strokeStyle = colour;
    pen.lineWidth = Math.max(1.5, metres * scale);
    pen.lineJoin = "round";
    pen.stroke();
  };

  pen.fillStyle = "#e4e0d8";
  pen.fillRect(0, 0, PIXELS, PIXELS);
  (model.paved ?? []).forEach((r) => fill(r, "#d3ccc0"));
  model.greens.forEach((r) => fill(r, "#b5cf9f"));
  if (model.coast?.length)
    for (let x = -limit; x < limit; x += 4)
      for (let y = -limit; y < limit; y += 4)
        if (sea(x + 2, y + 2)) fill([[x, y], [x + 4, y], [x + 4, y + 4], [x, y + 4]], "#8fbbda");
  const dry = new Set((model.basins ?? []).filter((b) => !b.wet).map((b) => b.i));
  model.water.forEach((r, i) => fill(r, dry.has(i) ? "#bcb5a4" : "#8fbbda"));
  for (const road of model.roads) line(road.p, road.walk ? "#c3b9a8" : "#a3a3a8", road.w);
  for (const b of model.buildings) { fill(b.p, "#8d867b"); line(b.p, "#6f695f", 0, true); }
  for (const s of model.shapes ?? []) {
    if (s.shape === "rail" || s.shape === "steps") line(s.points, s.colour, s.width);
    else if (s.shape !== "cylinder") fill(s.points, s.colour);
  }
  pen.fillStyle = "#6f9a5c";
  for (const [x, y] of model.trees ?? []) { pen.beginPath(); pen.arc(...toPlan(x, y), Math.max(2, 2 * scale), 0, 2 * Math.PI); pen.fill(); }
  line(model.site, "#c02a12", 0, true);

  let last = "";
  function draw(x, y, yaw) {
    const now = `${x.toFixed(1)} ${y.toFixed(1)} ${yaw.toFixed(2)}`;
    if (now === last) return;
    last = now;
    const pen = canvas.getContext("2d"), [px, py] = toPlan(x, y);
    pen.drawImage(base, 0, 0);
    pen.save();
    pen.translate(px, py);
    pen.rotate(-yaw); // yaw turns anticlockwise from north
    pen.beginPath();
    pen.moveTo(0, -20); pen.lineTo(13, 14); pen.lineTo(0, 7); pen.lineTo(-13, 14);
    pen.closePath();
    pen.fillStyle = "#1d4ed8";
    pen.strokeStyle = "#fff";
    pen.lineWidth = 4;
    pen.stroke();
    pen.fill();
    pen.restore();
    canvas.dataset.at = now;
  }
  // The place in the model under a pointer event.
  const at = (e) => {
    const box = canvas.getBoundingClientRect();
    return toModel((e.clientX - box.left - canvas.clientLeft) / canvas.clientWidth, (e.clientY - box.top - canvas.clientTop) / canvas.clientHeight);
  };
  return { canvas, draw, at };
}
