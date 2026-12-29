// Original teaching fittings, native metres. One coloured mesh per assembly.
function fittings(parent) {
  const T = THREE,
    V = T.Vector3;
  const steel = 0x91aec5,
    dark = 0x203d59,
    carbon = 0x344f69,
    cyan = 0x19bce8,
    gold = 0xf6ae38,
    white = 0xc4d9e6;
  const up = new V(0, 0, 1),
    yAxis = new V(0, 1, 0);
  const positions = [],
    normals = [],
    colors = [],
    indices = [];
  function part(g, c, p, axis) {
    if (axis) g.applyQuaternion(new T.Quaternion().setFromUnitVectors(yAxis, axis));
    const start = positions.length / 3,
      col = new T.Color(c);
    const { position, normal } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i) + p.x, position.getY(i) + p.y, position.getZ(i) + p.z);
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      colors.push(col.r, col.g, col.b);
    }
    for (const i of g.index.array) indices.push(start + i);
    g.dispose();
  }
  function finish(name) {
    const g = new T.BufferGeometry();
    for (const [k, a] of Object.entries({ position: positions, normal: normals, color: colors })) {
      g.setAttribute(k, new T.Float32BufferAttribute(a, 3));
      a.length = 0;
    }
    g.setIndex(indices.slice());
    indices.length = 0;
    const m = new T.Mesh(
      g,
      new T.MeshPhongMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        specular: 0x57728b,
        shininess: 40,
      }),
    );
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function rod(a, b, r, c, tip = r) {
    const d = b.clone().sub(a);
    part(new T.CylinderGeometry(tip, r, d.length(), 16), c, a.clone().lerp(b, 0.5), d.normalize());
  }
  function box(x, y, z, w, d, h, c) {
    part(new T.BoxGeometry(w, d, h), c, new V(x, y, z));
  }
  function brace(a, b, r) {
    rod(a, b, r, carbon);
    for (const t of [0.09, 0.85]) {
      rod(a.clone().lerp(b, t), a.clone().lerp(b, t + 0.06), r * 1.28, cyan);
    }
    part(new T.SphereGeometry(r * 1.35, 12, 8), steel, b);
  }
  function protection(unit, center, type) {
    const { axis, kind, number } = unit;
    const duct = type === "duct";
    const micro = kind === "micro",
      lift = kind === "lift";
    const radius = unit.sweep / 2;
    const inner = radius + (micro ? 0.001 : lift ? 0.032 : 0.09);
    const wall = (micro ? 0.001 : lift ? 0.046 : 0.13) * (duct ? 1 : 0.6);
    const h = (micro ? 0.0045 : lift ? 0.086 : 0.245) * (duct ? 1 : 0.38);
    // Rolled lip and two narrow contrasting bands on a stationary shroud.
    const outer = inner + wall;
    const ring = (points, color) =>
      part(
        new T.LatheGeometry(
          points.map(([r, z]) => new T.Vector2(r, z * h)),
          80,
        ),
        color,
        center,
        axis,
      );
    ring(
      [
        [inner, -0.9],
        [inner, 0.86],
        [inner + 0.17 * wall, 1],
        [outer, 1],
        [outer, 0.7],
      ],
      white,
    );
    ring(
      [
        [outer, 0.7],
        [outer, 0.5],
      ],
      cyan,
    );
    ring(
      [
        [outer, 0.5],
        [outer, -0.82],
      ],
      duct ? carbon : steel,
    );
    ring(
      [
        [outer, -0.82],
        [outer, -1],
        [inner + 0.18 * wall, -1],
        [inner, -0.9],
      ],
      dark,
    );
    const offset = micro ? -0.0067 : lift ? (number % 2 ? 0.108 : -0.118) : -0.17;
    const gauge = micro ? 0.00049 : lift ? 0.012 : 0.031;
    const base = center.clone().addScaledVector(axis, offset);
    const tangent = new V(1, 0, 0);
    for (let i = 0; i < 3; i++) {
      const dir = tangent.clone().applyAxisAngle(axis, (2 * Math.PI * (i + 0.15)) / 3);
      const end = base.clone().addScaledVector(dir, inner + wall * 0.5);
      rod(base, end, gauge, steel);
      if (Math.abs(offset) > h * 0.96)
        rod(
          end,
          end.clone().addScaledVector(axis, -offset + Math.sign(offset) * h * 0.87),
          gauge,
          carbon,
        );
    }
    const result = finish((duct ? "涵道 " : "保护罩 ") + number);
    result.userData = { unit: number, inner, outer };
    return result;
  }
  function mounts(id, s, explode) {
    const micro = id === "UAV-01",
      quad = id === "EVT-01";
    // Mounting plate and battery case. Labels and capacity are illustrative.
    const [x, top, seat, w, d, h] = micro
      ? [0, 0.002573, 0.002573, 0.018, 0.026, 0.005]
      : quad
        ? [0.1, -1.76, -1.64, 1.1, 0.66, 0.19]
        : [3.57, 0.73, 0.785, 1.2, 0.77, 0.21];
    let batteryBottom = top;
    if (s.battery !== "none") {
      const thick = h * (s.battery === "large" ? 1.29 : 1);
      batteryBottom = top - thick;
      if (!micro)
        for (const side of [-1, 1])
          box(x, side * 0.15, (seat + top) / 2, w * 0.78, 0.065, seat - top + 0.02, dark);
      box(x, 0, top - thick * 0.5, w, d, thick, carbon);
      box(x, 0, batteryBottom, w * 0.92, d * 0.94, h * 0.085, steel);
      for (const side of [-1, 1]) {
        box(x + side * 0.34 * w, 0, top - thick * 0.52, w * 0.085, d * 1.024, thick * 1.05, dark);
        box(x, side * 0.501 * d, top - thick * 0.5, w * 0.5, d * 0.02, h * 0.21, gold);
      }
      for (let i = -2; i <= 2; i++)
        box(x + i * w * 0.093, 0, batteryBottom - h * 0.05, 0.045 * w, d * 0.69, h * 0.04, dark);
      finish("外挂电池").position.z = -explode * 0.55;
    }
    if (s.payload !== "none") {
      const cx = micro ? 0 : quad ? -0.94 : 2.46;
      const z = micro ? batteryBottom - (s.battery === "none" ? 0 : 0.00025) : top;
      const size = micro ? 0.013 : quad ? 0.56 : 0.65;
      const delta = (a, b, c) => new V(cx + a * size, b * size, z + c * size);
      if (!micro)
        for (const side of [-1, 1])
          box(cx, side * 0.15, (seat + top) / 2, size * 0.75, 0.06, seat - top + 0.015, steel);
      box(cx, 0, z - size * 0.035, size * 0.92, size * 0.85, size * 0.078, carbon);
      if (s.payload === "camera") {
        const lens = delta(0, 0, -0.29);
        part(new T.SphereGeometry(size * 0.23, 32, 20), white, lens);
        for (const side of [-1, 1])
          box(cx, side * size * 0.23, z - size * 0.18, size * 0.22, size * 0.09, size * 0.29, dark);
        rod(delta(0, -0.3, -0.27), delta(0, 0.3, -0.27), size * 0.065, cyan);
        const front = micro ? 1 : -1;
        rod(lens, delta(front * 0.234, 0, -0.422), 0.136 * size, dark);
        rod(delta(front * 0.231, 0, -0.42), delta(front * 0.249, 0, -0.43), 0.105 * size, 0x1687ae);
        rod(
          delta(front * 0.247, 0, -0.43),
          delta(front * 0.253, 0, -0.433),
          0.081 * size,
          0x051624,
        );
      } else {
        box(cx, 0, z - size * 0.26, size, size * 0.78, size * 0.36, steel);
        for (const side of [-1, 1])
          box(
            cx + side * 0.32 * size,
            0,
            z - size * 0.26,
            size * 0.085,
            size * 0.795,
            size * 0.375,
            gold,
          );
        box(cx, 0, z - 0.443 * size, size * 0.36, size * 0.37, size * 0.018, dark);
      }
      finish("机腹挂载").position.z = -explode * (micro ? 1.25 : 0.75);
    }
  }
  function extension(x, hub, z) {
    const start = new V(x - 0.18, 0, z),
      end = hub.clone();
    rod(start, end, 0.146, steel, 0.126);
    rod(start.clone().lerp(end, 0.34), start.clone().lerp(end, 0.48), 0.15, cyan);
    finish("巡航推进器延长座");
  }
  return { brace, finish, protection, mounts, extension };
}
