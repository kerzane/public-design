import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { controls as navigation } from "./controls.js";
import { MARGIN } from "./model.js";

// Draws a model from model.js. x is east, y is up and north is -z.
export function view(box, model) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  box.replaceChildren(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#cfe0ee");
  const camera = new THREE.PerspectiveCamera(45, 1, 0.3, 3000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI / 2.05;
  const sun = new THREE.DirectionalLight("#fff", 1.8);
  sun.position.set(120, 200, 150);
  scene.add(new THREE.HemisphereLight("#fff", "#8a8578", 1.6), sun);

  const paint = (color) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const shape = (ring) => new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x, y)));
  function flat(ring, color, y) {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape(ring)), paint(color));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    scene.add(mesh);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), paint("#d9d5cc"));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  (model.paved ?? []).forEach((r) => flat(r, "#c4bdb1", 0.04));
  model.greens.forEach((r) => flat(r, "#9dbb82", 0.08));
  model.water.forEach((r) => flat(r, "#7fadd1", 0.12));
  for (const road of model.roads) {
    road.p.slice(1).forEach(([x, y], i) => {
      const [px, py] = road.p[i];
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.hypot(x - px, y - py) + road.w * 0.3, road.w),
        paint(road.walk ? "#b9b0a2" : "#8f8f93"));
      mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(y - py, x - px));
      mesh.position.set((x + px) / 2, road.walk ? 0.18 : 0.16, -(y + py) / 2);
      scene.add(mesh);
    });
  }
  for (const b of model.buildings) {
    const geometry = new THREE.ExtrudeGeometry(shape(b.p), { depth: b.h, bevelEnabled: false });
    const mesh = new THREE.Mesh(geometry, paint(b.from === "guess" ? "#b9bdc2" : "#c98f6d"));
    mesh.rotation.x = -Math.PI / 2;
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: "#4a4a4a" })));
    scene.add(mesh);
  }
  // Surveyed trees carry their own height and spread; other things are drawn at a standard size.
  const add = (geometry, color, points, y) => points.forEach(([px, py, h, spread]) => {
    const mesh = new THREE.Mesh(geometry, paint(color));
    const up = h ? h / 7.2 : 1, across = spread ? spread / 5.2 : 1;
    mesh.scale.set(across, up, across);
    mesh.position.set(px, y * up, -py);
    scene.add(mesh);
  });
  add(new THREE.CylinderGeometry(0.25, 0.3, 3, 6), "#75543a", model.trees, 1.5);
  add(new THREE.IcosahedronGeometry(2.6, 1), "#5f8f4e", model.trees, 4.6);
  add(new THREE.BoxGeometry(1.6, 0.5, 0.5), "#6b4a2f", model.benches, 0.4);
  add(new THREE.CylinderGeometry(0.1, 0.12, 6, 5), "#3f4447", model.lamps, 3);

  const outline = [...model.site, model.site[0]].map(([x, y]) => new THREE.Vector3(x, 0.5, -y));
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(outline), new THREE.LineBasicMaterial({ color: "#c02a12" })));

  const size = Math.max(60, ...model.site.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)]));
  camera.position.set(size * 0.9, size * 2, size * 2.6);
  controls.update();
  const observer = new ResizeObserver(() => {
    renderer.setSize(box.clientWidth, box.clientHeight);
    camera.aspect = box.clientWidth / box.clientHeight;
    camera.updateProjectionMatrix();
  });
  observer.observe(box);
  const nav = navigation(box, renderer.domElement, camera, controls, model.buildings, size + MARGIN);
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    nav.step(Math.min(0.1, (now - last) / 1000));
    last = now;
    renderer.render(scene, camera);
  });
  return () => {
    renderer.setAnimationLoop(null);
    nav.dispose();
    observer.disconnect();
    controls.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
