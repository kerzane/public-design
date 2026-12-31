// Draws one wall from a reading: floors and windows at the right spacing, not the actual photo.
const SCALE = 12; // canvas pixels per metre

export function facade(length, height, { style, wall, glass, floor, bay, ground }) {
  const scale = Math.min(SCALE, 1024 / Math.max(length, height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.ceil(length * scale), height: Math.ceil(height * scale) });
  const pen = canvas.getContext("2d");
  // Metres from the left and from the ground.
  const rect = (x, y, w, h, colour) => {
    pen.fillStyle = colour;
    pen.fillRect(x * scale, (height - y - h) * scale, w * scale, h * scale);
  };
  rect(0, 0, length, height, wall);
  const bays = Math.max(1, Math.round(length / bay)), wide = length / bays;
  const low = Math.min(ground.h, height), floors = Math.max(0, Math.round((height - low) / floor)), tall = (height - low) / (floors || 1);
  if (style === "ribbed") {
    for (let i = 0; i < bays; i++) rect(i * wide, 0, 0.12, height, "rgba(0,0,0,0.3)");
    rect(length * 0.1, 0.3, length * 0.5, low - 0.6, glass);
    return canvas;
  }
  for (let f = 0; f < floors; f++) {
    const y = low + f * tall;
    if (style === "curtain") rect(0, y + 0.15, length, tall - 0.3, glass);
    if (style === "bands") rect(0, y + tall * 0.42, length, tall * 0.55, glass);
    for (let i = 0; i < bays; i++) {
      const x = i * wide;
      if (style === "punched") rect(x + wide * 0.3, y + tall * 0.25, wide * 0.4, tall * 0.58, glass);
      if (style === "frame") rect(x + wide * 0.1, y + tall * 0.2, wide * 0.8, tall * 0.62, glass);
      if (style === "curtain" || style === "bands") rect(x, y + (style === "bands" ? tall * 0.42 : 0), 0.1, style === "bands" ? tall * 0.55 : tall, wall);
      if (style === "frame") rect(x + wide / 2 - 0.06, y + tall * 0.2, 0.12, tall * 0.62, wall);
    }
  }
  rect(0, 0, length, low, ground.colour);
  const span = Math.max(1, Math.round(length / 4.5)), step = length / span;
  for (let i = 0; i < span; i++) {
    const x = i * step;
    if (ground.kind === "colonnade") rect(x + 0.6, 0, step - 1.2, low - 0.8, "#2b3335");
    if (ground.kind === "glazed") rect(x + 0.4, 0.5, step - 0.8, low - 1.1, glass);
    if (ground.kind === "shop") rect(x + 0.3, 0.3, step - 0.6, low - 1.3, "#2f5a41");
    if (ground.kind === "arches") {
      rect(x + 1, 0, step - 2, low - 1.6, "#1f2526");
      pen.beginPath();
      pen.arc((x + step / 2) * scale, (height - low + 1.6) * scale, (step / 2 - 1) * scale, Math.PI, 0);
      pen.fill();
    }
  }
  return canvas;
}
