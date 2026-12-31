// Draws tier 3's ground and street detail.
import * as THREE from "three";

export function furnish(scene, model, { floor, paint, lay }) {
  const d = model.details, style = d.style ?? {};
  const triangles = (ring) => THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), []).map((f) => f.map((i) => ring[i]));
  const strip = (line, width, colour, y) => line.slice(1).forEach(([x, z], i) => {
    const [px, pz] = line[i], length = Math.hypot(x - px, z - pz);
    if (!length) return;
    const nx = (-(z - pz) / length) * (width / 2), nz = ((x - px) / length) * (width / 2);
    const a = [px - nx, pz - nz], b = [x - nx, z - nz], c = [x + nx, z + nz], e = [px + nx, pz + nz];
    lay([[a, b, c], [a, c, e]], colour, y);
  });
  for (const ring of d.paving) lay(triangles(ring), style.paving ?? "#c3c0b9", 0.06);
  for (const ring of d.quay ?? []) strip([...ring, ring[0]], 16, style.paving ?? "#c3c0b9", 0.05);
  for (const line of d.setts) strip(line, 2.6, "#77746e", 0.075);
  for (const line of d.rails) {
    strip(line, 3.4, "#8b857c", 0.19);
    for (const side of [-0.72, 0.72]) {
      strip(line.map(([x, y], i) => {
        const [ax, ay] = line[Math.max(0, i - 1)], [bx, by] = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(bx - ax, by - ay) || 1;
        return [x - ((by - ay) / l) * side, y + ((bx - ax) / l) * side];
      }), 0.1, "#3c3d40", 0.21);
    }
  }
  for (const ring of d.piers) lay(triangles(ring), "#8a7a64", 0.35);

  // A shape repeated at many spots, its foot on the ground.
  const many = (geometry, colour, spots, lift) => {
    if (!spots.length) return;
    const mesh = new THREE.InstancedMesh(geometry, paint(colour), spots.length), m = new THREE.Matrix4();
    spots.forEach(([x, y], i) => mesh.setMatrixAt(i, m.makeTranslation(x, floor(x, y) + lift, -y)));
    scene.add(mesh);
  };
  const post = (radius, height) => new THREE.CylinderGeometry(radius, radius, height, 8);
  const box = (w, h, dp) => new THREE.BoxGeometry(w, h, dp);

  // Railings and low walls.
  const posts = [];
  const bar = (a, b, y, thick, tall, colour) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!length) return;
    const mesh = new THREE.Mesh(box(length, tall, thick), paint(colour));
    mesh.position.set((a[0] + b[0]) / 2, floor((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + y, -(a[1] + b[1]) / 2);
    mesh.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
    scene.add(mesh);
  };
  for (const { p, kind } of d.fences) {
    p.slice(1).forEach((b, i) => {
      const a = p[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3) || 1;
      for (let k = 0; k < n; k++) {
        const s = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], t = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n];
        if (kind === "wall") bar(s, t, 0.45, 0.35, 0.9, "#8d877d");
        else {
          for (const y of [0.55, 1.08]) bar(s, t, y, 0.06, 0.06, "#c5cacd");
          posts.push(s, [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2]);
        }
      }
    });
  }
  many(post(0.04, 1.1), "#b9bfc3", posts, 0.55);
  many(post(0.1, 1), "#2f3234", d.bollards, 0.5);
  many(post(0.3, 0.95), "#a8adb0", d.bins, 0.48);
  many(new THREE.TorusGeometry(0.55, 0.07, 6, 14, Math.PI), "#8d9296", d.bikes, 0.2);
  many(post(0.04, 1.3), "#9aa0a3", d.rings, 0.65);
  many(new THREE.TorusGeometry(0.32, 0.11, 8, 18), "#c8261c", d.rings, 1.35);
  many(post(0.12, 6), "#8f9599", d.poles, 3);
  many(post(0.07, 3.2), "#5d6366", d.signals, 1.6);
  many(box(0.32, 0.9, 0.3), "#1d1f20", d.signals, 3.4);
  many(post(0.04, 2.4), "#7d8285", d.signs, 1.2);
  many(box(0.6, 0.6, 0.06), "#e9e6dc", d.signs, 2.5);
  many(post(0.06, 9), "#d7dadc", d.flagpoles, 4.5);
  many(box(0.9, 0.55, 0.06), "#1f6f4a", d.flagpoles, 8.5);
  many(post(0.14, 0.6), "#b8a02c", d.hydrants, 0.3);
  many(box(0.9, 1.2, 0.45), "#6f7a70", d.cabinets, 0.6);
  many(new THREE.CircleGeometry(0.35, 12).rotateX(-Math.PI / 2), "#55565a", d.manholes, 0.22);
  many(post(0.25, 1.4), "#1e6b3f", d.postboxes, 0.7);
  many(box(1.1, 1.2, 1.1), "#77736b", d.statues, 0.6);
  many(new THREE.CapsuleGeometry(0.28, 1.2, 4, 8), "#4d5a4e", d.statues, 2.1);
  many(post(0.05, 2.3), "#5d6366", d.umbrellas, 1.15);
  many(new THREE.ConeGeometry(1.5, 0.5, 8), "#e8e4da", d.umbrellas, 2.45);
  if (style.grilles) many(new THREE.RingGeometry(0.3, 0.85, 16).rotateX(-Math.PI / 2), "#44464a", model.trees, 0.2);

  // Glazed canopies on slim posts.
  for (const [a, b] of d.canopies ?? []) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = Math.ceil(length / 6);
    const roof = new THREE.Mesh(box(length, 0.15, 4.5), new THREE.MeshLambertMaterial({ color: "#bcd3d6", transparent: true, opacity: 0.6 }));
    roof.position.set(mid[0], floor(...mid) + 4.6, -mid[1]);
    roof.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
    scene.add(roof);
    many(post(0.09, 4.6), "#9aa4a8", Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]), 2.3);
  }
  // Lifting bridges: a steel frame and counterweight over each end.
  for (const { a, b } of d.lifts) {
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]), length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    for (const share of [0.15, 0.85]) {
      const x = a[0] + (b[0] - a[0]) * share, y = a[1] + (b[1] - a[1]) * share, group = new THREE.Group();
      for (const side of [-2.6, 2.6]) {
        const leg = new THREE.Mesh(box(0.6, 6, 0.6), paint("#737b80"));
        leg.position.set(0, 3, side);
        group.add(leg);
      }
      const weight = new THREE.Mesh(box(Math.min(4, length / 4), 2.2, 6), paint("#848c91"));
      weight.position.y = 6.6;
      group.add(weight);
      group.position.set(x, floor(x, y), -y);
      group.rotation.y = angle;
      scene.add(group);
    }
  }
  // Stone arches: two piers and the arch between them.
  for (const { at: [x, y], angle, width } of d.arches) {
    const half = width / 2, gap = half * 0.5, shape = new THREE.Shape();
    shape.moveTo(-half, 0); shape.lineTo(-half, 9); shape.lineTo(half, 9); shape.lineTo(half, 0);
    shape.lineTo(gap, 0); shape.lineTo(gap, 5); shape.absarc(0, 5, gap, 0, Math.PI, false); shape.lineTo(-gap, 0);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 2.4, bevelEnabled: false }).translate(0, 0, -1.2);
    const arch = new THREE.Mesh(geometry, paint("#9b958a"));
    arch.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 30), new THREE.LineBasicMaterial({ color: "#4a4a4a" })));
    arch.position.set(x, floor(x, y), -y);
    arch.rotation.y = angle;
    scene.add(arch);
  }
}
