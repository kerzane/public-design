// Numbered places to mark on the 3D model, in model metres. The list fills it; the viewer draws it.
let current = [];
const listeners = new Set();

export function setPins(pins) {
  current = pins;
  listeners.forEach((draw) => draw(current));
}

export function watchPins(draw) {
  listeners.add(draw);
  draw(current);
  return () => listeners.delete(draw);
}
