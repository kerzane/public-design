// Keyboard, drag and on-screen controls for a model:
// overview: arrows move, Shift+arrows orbit, Q/E down/up, +/- zoom, Home resets.
// walking: arrows walk and turn, A/D sidestep, Shift runs, PgUp/PgDn or drag to look, F exits.
import * as THREE from "three";
import { move, freeSpot } from "./walk.js";

// Metres per second. Twice a real walking pace, which suits open spaces; lower it if walking indoors is added.
const EYE = 1.79, SPEED = 3.4;
const KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE",
  "PageUp", "PageDown", "Equal", "Minus", "NumpadAdd", "NumpadSubtract", "Home"]);

export function controls(box, canvas, camera, orbit, buildings, limit, floor, deep) {
  const keys = new Set();
  const start = { position: camera.position.clone(), target: orbit.target.clone() };
  let shift = false, walking = false, yaw = 0, pitch = 0, saved, drag;
  const listeners = new AbortController();
  const on = (node, type, fn, options) => node.addEventListener(type, fn, { ...options, signal: listeners.signal });
  const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text });

  box.tabIndex = 0;
  box.setAttribute("aria-label", "3D model. Press F to walk; arrow keys move.");
  const toggle = make("button", "walk-toggle", "Walk (F)");
  toggle.type = "button";
  const pad = make("div", "pad", "");
  for (const [code, label, name] of [["ArrowUp", "\u25b2", "Forward"], ["ArrowLeft", "\u25c0", "Turn left"], ["ArrowDown", "\u25bc", "Back"], ["ArrowRight", "\u25b6", "Turn right"]]) {
    const b = make("button", code, label);
    b.type = "button";
    b.setAttribute("aria-label", name);
    on(b, "pointerdown", (e) => { keys.add(code); e.preventDefault(); });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) on(b, type, () => keys.delete(code));
    pad.append(b);
  }
  box.append(toggle, pad);

  function look() {
    camera.rotation.set(pitch, yaw, 0);
  }
  function set(walk) {
    if (walk === walking) return;
    walking = walk;
    keys.clear();
    orbit.enabled = !walk;
    box.classList.toggle("walking", walk);
    toggle.textContent = walk ? "Exit walk (F)" : "Walk (F)";
    if (walk) {
      saved = { position: camera.position.clone(), target: orbit.target.clone() };
      const ahead = camera.getWorldDirection(new THREE.Vector3());
      yaw = Math.atan2(-ahead.x, -ahead.z);
      pitch = 0;
      const [x, y] = freeSpot([orbit.target.x, -orbit.target.z], buildings, deep);
      camera.position.set(x, floor(x, y) + EYE, -y);
      camera.rotation.order = "YXZ";
      camera.fov = 68;
      look();
    } else {
      camera.rotation.order = "XYZ";
      camera.fov = 45;
      camera.position.copy(saved.position);
      orbit.target.copy(saved.target);
      orbit.update();
    }
    camera.updateProjectionMatrix();
  }
  function walkTo(x, z) {
    const [nx, ny] = move([camera.position.x, -camera.position.z], [x, -z], buildings, deep);
    camera.position.x = Math.max(-limit, Math.min(limit, nx));
    camera.position.z = -Math.max(-limit, Math.min(limit, ny));
    camera.position.y = floor(camera.position.x, -camera.position.z) + EYE;
  }

  on(toggle, "click", () => { set(!walking); box.focus({ preventScroll: true }); });
  on(box, "keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    shift = e.shiftKey;
    if (e.code === "KeyF") { if (!e.repeat) set(!walking); }
    else if (e.code === "Home" && !walking) { camera.position.copy(start.position); orbit.target.copy(start.target); orbit.update(); }
    else if (e.code === "Home") set(false);
    else if (KEYS.has(e.code)) keys.add(e.code);
    else return;
    e.preventDefault();
  });
  on(box, "keyup", (e) => { shift = e.shiftKey; keys.delete(e.code); });
  on(box, "focusout", (e) => { if (!box.contains(e.relatedTarget)) { keys.clear(); shift = false; } });
  on(canvas, "pointerdown", (e) => {
    box.focus({ preventScroll: true });
    if (walking) { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }
  });
  on(canvas, "pointermove", (e) => {
    if (!walking || !drag) return;
    yaw -= (e.clientX - drag[0]) * 0.004;
    pitch = Math.max(-1.3, Math.min(1.3, pitch - (e.clientY - drag[1]) * 0.004));
    drag = [e.clientX, e.clientY];
    look();
  });
  for (const type of ["pointerup", "pointercancel"]) on(canvas, type, () => { drag = null; });
  on(canvas, "wheel", (e) => {
    if (!walking) return;
    e.preventDefault();
    walkTo(camera.position.x + Math.sin(yaw) * e.deltaY * 0.01, camera.position.z + Math.cos(yaw) * e.deltaY * 0.01);
  }, { passive: false });

  const held = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
  function step(dt) {
    if (!keys.size) return;
    const ahead = held("ArrowUp", "KeyW") - held("ArrowDown", "KeyS");
    const turn = held("ArrowRight") - held("ArrowLeft");
    if (walking) {
      const speed = SPEED * (shift ? 2.6 : 1) * dt, side = held("KeyD") - held("KeyA");
      yaw -= turn * 1.5 * dt;
      pitch = Math.max(-1.3, Math.min(1.3, pitch + (held("PageUp") - held("PageDown")) * 1.2 * dt));
      look();
      if (ahead || side) walkTo(camera.position.x + (-Math.sin(yaw) * ahead + Math.cos(yaw) * side) * speed,
        camera.position.z + (-Math.cos(yaw) * ahead - Math.sin(yaw) * side) * speed);
      return;
    }
    const offset = camera.position.clone().sub(orbit.target), distance = offset.length();
    if (shift && (turn || ahead)) {
      const s = new THREE.Spherical().setFromVector3(offset);
      s.theta += turn * 1.3 * dt;
      s.phi = Math.max(0.05, Math.min(Math.PI * 0.499, s.phi - ahead * dt));
      camera.position.copy(orbit.target).add(offset.setFromSpherical(s));
    } else if (ahead || turn) {
      const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      const shiftBy = new THREE.Vector3(forward.x * ahead - forward.z * turn, 0, forward.z * ahead + forward.x * turn)
        .multiplyScalar(Math.max(2, distance * 0.7) * dt);
      camera.position.add(shiftBy);
      orbit.target.add(shiftBy);
    }
    const up = held("KeyE") - held("KeyQ");
    if (up) {
      const rise = up * Math.max(2, distance * 0.5) * dt;
      camera.position.y = Math.max(0.3, camera.position.y + rise);
      orbit.target.y = Math.max(0, orbit.target.y + rise);
    }
    const zoom = held("Equal", "NumpadAdd") - held("Minus", "NumpadSubtract");
    if (zoom) {
      const o = camera.position.clone().sub(orbit.target);
      camera.position.copy(orbit.target).add(o.setLength(Math.max(5, Math.min(600, o.length() * (1 - zoom * 1.1 * dt)))));
    }
    orbit.update();
  }

  return {
    step,
    walking: () => walking,
    dispose: () => { listeners.abort(); toggle.remove(); pad.remove(); box.classList.remove("walking"); },
  };
}
