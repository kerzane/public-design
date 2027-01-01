import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { controls as navigation } from "./controls.js";
import { MARGIN } from "./model.js";
import { level, split } from "./ground.js";
import { water, bridged, structure } from "./water.js";
import { basins, carve } from "./basins.js";
import { watchPins } from "./pins.js";
import { facade } from "./facade.js";
import { furnish } from "./furnish.js";
import { minimap } from "./minimap.js";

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
  const terrain = model.ground;
  const wet = water(model);
  const dry = basins(model, (x, y) => level(terrain, x, y));
  const land = dry.height;
  // Ground-level surfaces stop at the edge of water and dry basins; bridge decks carry on over them.
  const cut = (triangles) => carve(triangles, dry);
  const floor = terrain ? bridged(model, wet.wet, land) : land; // where you stand, including bridges
  const area = terrain && [terrain.x, terrain.y, terrain.x + (terrain.cols - 1) * terrain.step, terrain.y + (terrain.rows - 1) * terrain.step];
  // A flat shape laid over the ground, `lift` metres above it.
  function lay(triangles, color, lift, height = floor) {
    const points = (height === land ? cut(terrain ? split(triangles, 3, area) : triangles) : terrain ? split(triangles, 3, area) : triangles).flatMap((t) => {
      const [[ax, ay], [bx, by], [cx, cy]] = t;
      return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0 ? [t[0], t[2], t[1]] : t; // face upwards
    });
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(([x, y]) => new THREE.Vector3(x, height(x, y) + lift, -y)));
    geometry.computeVertexNormals();
    scene.add(new THREE.Mesh(geometry, paint(color)));
  }
  function flat(ring, color, lift, height = land) {
    const points = ring.map(([x, y]) => new THREE.Vector2(x, y));
    if (points.length > 1 && points[0].equals(points.at(-1))) points.pop();
    lay(THREE.ShapeUtils.triangulateShape(points, []).map((face) => face.map((i) => [points[i].x, points[i].y])), color, lift, height);
  }
  if (terrain) {
    const { x, y, step, cols, rows, z } = terrain;
    const triangles = [];
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const sw = [x + i * step, y + j * step], se = [sw[0] + step, sw[1]], nw = [sw[0], sw[1] + step], ne = [se[0], nw[1]];
        triangles.push([sw, se, nw], [se, ne, nw]);
      }
    const points = cut(triangles).flat().map(([px, py]) => new THREE.Vector3(px, land(px, py), -py));
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    geometry.computeVertexNormals();
    scene.add(new THREE.Mesh(geometry, paint("#d9d5cc")));
  }
  // Beyond the measured ground (or under everything, without it) is a plain sheet.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), paint("#d9d5cc"));
  ground.rotation.x = -Math.PI / 2;
  if (terrain) ground.position.y = terrain.z.reduce((a, b) => Math.min(a, b)) - 0.5;
  scene.add(ground);
  (model.paved ?? []).forEach((r) => flat(r, "#c4bdb1", 0.04));
  model.greens.forEach((r) => flat(r, "#9dbb82", 0.08));
  if (!terrain) model.water.forEach((r) => flat(r, "#7fadd1", 0.12));
  // A bar from a to b, its top following the two heights.
  function bar(a, b, h0, h1, width, depth, material) {
    const from = new THREE.Vector3(a[0], h0 - depth / 2, -a[1]), to = new THREE.Vector3(b[0], h1 - depth / 2, -b[1]);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, depth, from.distanceTo(to) + 0.05), material);
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.lookAt(to);
    scene.add(mesh);
  }
  const quay = paint("#77716a"), cope = paint("#b9b4a9");
  const reach = area && [area[0] - 20, area[1] - 20, area[2] + 20, area[3] + 20];
  for (const { ring, rim, bed, wet: full } of dry.list) {
    const points = ring.map(([x, y]) => new THREE.Vector2(x, y));
    const faces = THREE.ShapeUtils.triangulateShape(points, []).map((face) => face.map((k) => ring[k]));
    lay(faces, full ? "#7fadd1" : "#aaa393", 0.02, () => bed);
    ring.forEach(([ax, ay], k) => {
      const [bx, by] = ring[(k + 1) % ring.length], length = Math.hypot(bx - ax, by - ay);
      if (length < 0.1) return;
      // Quay wall, a stretch at a time, leaving openings where this water runs into other water.
      const n = Math.ceil(length / 4), nx = (by - ay) / length, ny = (ax - bx) / length;
      for (let s = 0; s < n; s++) {
        const p = [ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n], q = [ax + ((bx - ax) * (s + 1)) / n, ay + ((by - ay) * (s + 1)) / n];
        const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        if (mx < reach[0] || my < reach[1] || mx > reach[2] || my > reach[3]) continue;
        const open = [1, -1].every((side) => dry.within(mx + nx * side * 0.8, my + ny * side * 0.8));
        if (open) continue;
        bar(p, q, rim, rim, 0.5, rim - bed, quay);
        bar(p, q, rim + 0.1, rim + 0.1, 1.4, 0.2, cope);
      }
    });
  }
  if (floor.decks) {
    const { slabs, parapets, piers } = structure(floor.decks, (x, y) => !!dry.within(x, y));
    const deep = (x, y) => dry.within(x, y)?.bed ?? land(x, y);
    for (const { a, b, h0, h1, width } of slabs) bar(a, b, h0 + 0.1, h1 + 0.1, width, 0.7, quay);
    for (const { a, b, h0, h1 } of parapets) bar(a, b, h0 + 1.15, h1 + 1.15, 0.3, 1.05, cope);
    for (const { at: [x, y], n, h, width } of piers) {
      const low = deep(x, y);
      if (h - low > 1) bar([x - n[0] * width / 2, y - n[1] * width / 2], [x + n[0] * width / 2, y + n[1] * width / 2], h - 0.5, h - 0.5, 1.2, h - 0.5 - low, quay);
    }
  }
  // The sea has no outline of its own: colour the squares on the sea side of the coastline.
  if (model.coast?.length) {
    const edge = Math.max(...model.site.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)])) + MARGIN, tiles = [];
    for (let x = -edge; x < edge; x += 4)
      for (let y = -edge; y < edge; y += 4)
        if (wet.sea(x + 2, y + 2)) tiles.push([[x, y], [x + 4, y], [x, y + 4]], [[x + 4, y], [x + 4, y + 4], [x, y + 4]]);
    lay(tiles, "#7fadd1", 0.12, land);
  }
  for (const road of model.roads) {
    road.p.slice(1).forEach(([x, y], i) => {
      const [px, py] = road.p[i];
      const length = Math.hypot(x - px, y - py);
      if (!length) return;
      // Run the strip a little past each end so corners join up.
      const ax = (x - px) / length, ay = (y - py) / length, over = road.w * 0.15, half = road.w / 2;
      const corner = (along, side) => [px + ax * along - ay * side, py + ay * along + ax * side];
      const a = corner(-over, -half), b = corner(length + over, -half), c = corner(length + over, half), d = corner(-over, half);
      lay([[a, b, c], [a, c, d]], road.walk ? "#b9b0a2" : "#8f8f93", road.walk ? 0.18 : 0.16);
    });
  }
  // A building with a measured roof: the roof surface over the outline, and walls up to its edge.
  function shaped(b, base, middle) {
    const high = (x, y) => middle + Math.max(2, level(b.roof, x, y));
    const at = ([x, y], h = high(x, y)) => new THREE.Vector3(x, h, -y);
    const ring = b.p.map(([x, y]) => new THREE.Vector2(x, y));
    if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
    const faces = THREE.ShapeUtils.triangulateShape(ring, []).map((face) => face.map((i) => [ring[i].x, ring[i].y]));
    const points = split(faces, 2.5).flatMap(([p, q, r]) =>
      ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0 ? [p, r, q] : [p, q, r]).map((v) => at(v)));
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], length = p.distanceTo(q), n = Math.ceil(length / 2) || 1;
      for (let k = 0; k < n; k++) {
        const s = [p.x + ((q.x - p.x) * k) / n, p.y + ((q.y - p.y) * k) / n];
        const t = [p.x + ((q.x - p.x) * (k + 1)) / n, p.y + ((q.y - p.y) * (k + 1)) / n];
        points.push(at(s, base), at(t, base), at(t), at(s, base), at(t), at(s));
      }
    });
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    geometry.computeVertexNormals();
    return geometry;
  }
  // A drawing of each read wall, just outside it.
  function front(b, base, top) {
    const area = b.p.reduce((s, [x, y], i) => s + x * b.p[(i + 1) % b.p.length][1] - b.p[(i + 1) % b.p.length][0] * y, 0);
    b.p.forEach(([x, y], k) => {
      const [u, v] = b.p[(k + 1) % b.p.length], length = Math.hypot(u - x, v - y), face = b.faces?.[k] ?? b.face;
      if (!face || length < 1) return;
      const out = area > 0 ? 1 : -1, nx = (out * (v - y)) / length, ny = (-out * (u - x)) / length;
      const map = new THREE.CanvasTexture(facade(length, top - base, face));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(length, top - base), new THREE.MeshLambertMaterial({ map }));
      panel.position.set((x + u) / 2 + nx * 0.08, (base + top) / 2, -((y + v) / 2 + ny * 0.08));
      panel.rotation.y = Math.atan2(nx, -ny);
      scene.add(panel);
    });
  }
  for (const b of model.buildings) {
    // Heights are measured from the ground beside the building; walls reach down to its lowest corner.
    const under = b.p.map(([x, y]) => floor(x, y)).sort((m, n) => m - n);
    const base = under[0], middle = under[under.length >> 1];
    let geometry;
    if (b.roof) geometry = shaped(b, base, middle);
    else {
      geometry = new THREE.ExtrudeGeometry(shape(b.p), { depth: middle + b.h - base, bevelEnabled: false });
      geometry.rotateX(-Math.PI / 2).translate(0, base, 0);
    }
    const read = b.face ?? Object.values(b.faces ?? {})[0];
    const plain = b.from === "guess" ? "#b9bdc2" : b.from === "record" ? "#9b86c4" : b.colour ?? "#c98f6d";
    // With façades read from photos, the walls take their colour and the roof is left grey.
    const mesh = new THREE.Mesh(geometry, !b.face ? paint(plain) : b.roof ? paint(read.wall) : [paint("#8c8f93"), paint(read.wall)]);
    if (read) front(b, base, middle + b.h);
    // Only real creases are outlined, so a sloping roof isn't covered in triangle edges.
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, b.roof ? 35 : 1), new THREE.LineBasicMaterial({ color: "#4a4a4a" })));
    scene.add(mesh);
  }
  // Things added from photos in later rounds, built from a few basic shapes. Heights are above street level.
  const paints = new Map();
  const coat = (colour) => paints.get(colour) ?? paints.set(colour, paint(colour)).get(colour);
  function block(ring, low, high, material) {
    const geometry = new THREE.ExtrudeGeometry(shape(ring), { depth: high - low, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2).translate(0, low, 0);
    scene.add(new THREE.Mesh(geometry, material));
  }
  for (const { shape: kind, points, bottom, top, width, colour } of model.shapes ?? []) {
    const material = coat(colour), [x, y] = points[0], base = floor(x, y);
    if (kind === "cylinder") {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(width / 2, width / 2, top - bottom, 10), material);
      post.position.set(x, base + (bottom + top) / 2, -y);
      scene.add(post);
    } else if (kind === "rail") {
      points.slice(1).forEach((b, i) => bar(points[i], b, floor(...points[i]) + top, floor(...b) + top, width, top - bottom, material));
    } else if (kind === "steps") {
      const [a, b] = points, length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (let i = 0; i < 6; i++) bar(at(i / 6), at((i + 1) / 6), base + bottom + ((top - bottom) * (i + 1)) / 6, base + bottom + ((top - bottom) * (i + 1)) / 6, width, ((top - bottom) * (i + 1)) / 6, material);
    } else if (kind === "pitched_roof") {
      const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length;
      const corners = points.flatMap((p, i) => {
        const q = points[(i + 1) % points.length];
        return [new THREE.Vector3(p[0], base + bottom, -p[1]), new THREE.Vector3(q[0], base + bottom, -q[1]), new THREE.Vector3(cx, base + top, -cy)];
      });
      const geometry = new THREE.BufferGeometry().setFromPoints(corners);
      geometry.computeVertexNormals();
      scene.add(new THREE.Mesh(geometry, material));
    } else block(points, base + bottom, base + top, material);
  }
  // Surveyed trees carry their own height and spread; other things are drawn at a standard size.
  const add = (geometry, color, points, y) => points.forEach(([px, py, h, spread]) => {
    const mesh = new THREE.Mesh(geometry, paint(color));
    const up = h ? h / 7.2 : 1, across = spread ? spread / 5.2 : 1;
    mesh.scale.set(across, up, across);
    mesh.position.set(px, floor(px, py) + y * up, -py);
    scene.add(mesh);
  });
  add(new THREE.CylinderGeometry(0.25, 0.3, 3, 6), "#75543a", model.trees, 1.5);
  add(new THREE.IcosahedronGeometry(2.6, 1), "#5f8f4e", model.trees, 4.6);
  const stone = model.details?.style?.bench === "granite";
  add(new THREE.BoxGeometry(stone ? 1.9 : 1.6, 0.5, stone ? 0.8 : 0.5), stone ? "#3a3b3e" : "#6b4a2f", model.benches, 0.4);
  if (model.details) furnish(scene, model, { floor, paint, lay: (t, colour, y) => lay(t, colour, y, land) });
  add(new THREE.CylinderGeometry(0.1, 0.12, 6, 5), "#3f4447", model.lamps, 3);

  const outline = [...model.site, model.site[0]].flatMap(([x, y], i, all) => {
    if (!i) return [new THREE.Vector3(x, floor(x, y) + 0.5, -y)];
    const [px, py] = all[i - 1], n = Math.ceil(Math.hypot(x - px, y - py) / 2) || 1;
    return Array.from({ length: n }, (_, k) => {
      const qx = px + ((x - px) * (k + 1)) / n, qy = py + ((y - py) * (k + 1)) / n;
      return new THREE.Vector3(qx, floor(qx, qy) + 0.5, -qy);
    });
  });
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(outline), new THREE.LineBasicMaterial({ color: "#c02a12" })));

  // Numbered markers: the same size on screen at any distance, and hidden while walking.
  const markers = new THREE.Group();
  scene.add(markers);
  const clearMarkers = () => {
    for (const sprite of markers.children) { sprite.material.map.dispose(); sprite.material.dispose(); }
    markers.clear();
  };
  const unwatch = watchPins((pins) => {
    clearMarkers();
    for (const { x, y, n } of pins) {
      const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }), pen = canvas.getContext("2d");
      pen.fillStyle = "#14695a";
      pen.beginPath(); pen.arc(32, 32, 30, 0, 2 * Math.PI); pen.fill();
      pen.fillStyle = "#fff";
      pen.font = "bold 32px sans-serif";
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(String(n), 32, 34);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false }));
      sprite.scale.set(0.045, 0.045, 1);
      sprite.position.set(x, floor(x, y) + 2, -y);
      markers.add(sprite);
    }
  });

  const size = Math.max(60, ...model.site.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)]));
  camera.position.set(size * 0.9, size * 2, size * 2.6);
  controls.update();
  const observer = new ResizeObserver(() => {
    renderer.setSize(box.clientWidth, box.clientHeight);
    camera.aspect = box.clientWidth / box.clientHeight;
    camera.updateProjectionMatrix();
  });
  observer.observe(box);
  const nav = navigation(box, renderer.domElement, camera, controls, model.buildings, size + MARGIN, floor, wet.blocks,
    minimap(model, size + MARGIN, wet.sea));
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    nav.step(Math.min(0.1, (now - last) / 1000));
    last = now;
    markers.visible = !nav.walking();
    renderer.render(scene, camera);
  });
  return () => {
    renderer.setAnimationLoop(null);
    nav.dispose();
    unwatch();
    clearMarkers();
    observer.disconnect();
    controls.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
