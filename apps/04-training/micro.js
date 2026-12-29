// +X nose, +Y port, +Z up. Scene IDs stay stable; the manufacturer's
// clockwise numbering begins at the front-right motor (see SOURCES.md).
function prepareMicro({ body, rotors }) {
  const T = THREE;
  const finish = {
    cf2_1: 0x263944,
    cf2_2: 0xe0ad44,
    cf2_3: 0x95a0a9,
    cf2_4: 0x91a3ae,
    cf2_5: 0x143f36,
    cf2_6: 0xc9d6df,
  };
  for (const [name, color] of Object.entries(finish)) {
    const part = body.getObjectByName(name);
    part.material.color.set(color);
    if (name === "cf2_6") {
      const g = part.geometry,
        p = g.attributes.position;
      g.userData.source = p.array.slice();
      // Separate the white webs from a coplanar wedge on the arms.
      for (let i = 0; i < p.count; i++)
        if (Math.abs(p.getZ(i) - 0.004223) < 1e-7) p.setZ(i, 0.004258);
      p.needsUpdate = true;
    }
  }
  const angles = [-36.70565, 28.58689, -44.56027, 44.96829];
  for (const [i, r] of rotors.entries()) {
    r.motor = 4 - i;
    r.sign = r.motor % 2 ? 1 : -1;
    r.heading = (angles[i] * Math.PI) / 180;
    const g = r.node.geometry,
      { position, normal } = g.attributes;
    r.node.material.color.set(0x384858);
    if (r.sign > 0) continue;
    // All four imported blades have the same handedness. Reflect only
    // the CW pair across its radial plane. Keep the raw mesh for overlay.
    g.userData.source = position.array.slice();
    g.userData.faces = g.index.array.slice();
    const c = Math.cos(2 * r.heading),
      s = Math.sin(2 * r.heading);
    for (const a of [position, normal]) {
      for (let k = 0; k < a.count; k++) {
        const x = a.getX(k),
          y = a.getY(k);
        a.setXY(k, c * x + s * y, s * x - c * y);
      }
      a.needsUpdate = true;
    }
    const idx = g.index.array;
    for (let j = 0; j < idx.length; j += 3) [idx[j + 1], idx[j + 2]] = [idx[j + 2], idx[j + 1]];
    g.index.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }
}

// Millimetre-scale teaching parts. Keep the original silver pack and
// aperture frame. The controller components belong on the lower PCB.
function microDetails(body, rotors, batch) {
  const T = THREE,
    V = T.Vector3;
  const pack = batch(body, "电池包细节"),
    pcb = batch(body, "板卡与臂根"),
    motors = batch(body, "电机饰环");
  const copper = 0xdba23b,
    ceramic = 0xd5c395,
    silver = 0xb9c4c6,
    black = 0x16232b;
  for (const s of [-1, 1]) {
    // Encapsulated metal pouch with a folded edge and insulating tape.
    pack.box(0, s * 13.52, 7.68, 20.32, 2.94, 7.06, s < 0 ? 0xe2a526 : 0x364250);
    pack.box(0, s * 11.95, 11.17, 20.18, 0.34, 0.13, black);
    pack.box(0, s * 15.02, 7.65, 19.83, 0.24, 5.94, s < 0 ? 0xc6831a : 0x263541);
    pack.box(s * 10.066, 0, 7.6, 0.09, 23.8, 1.45, 0x606e7f);
    for (let k = 0; k < 4; k++)
      pack.box(-6 + k * 3.98, s * 13.46, 11.23, 2.45, 1.46, 0.083, 0x314352);
  }
  // A small polarity mark and charge bars visible through the retainer.
  for (const s of [-1, 1]) {
    pack.box(0, s * 4.75, 11.176, 15.9, 7.03, 0.088, s > 0 ? 0xd9e0db : 0x293b4d);
    pack.box(-5.96, s * 4.75, 11.238, 1.95, 0.39, 0.064, s > 0 ? 0xde492b : silver);
    if (s > 0) pack.box(-5.96, s * 4.75, 11.246, 0.39, 1.95, 0.067, 0xde492b);
    for (let j = 0; j < 6; j++)
      pack.box(
        -2.7 + j * 1.45,
        s * 4.75,
        11.24,
        1,
        3.2,
        0.06,
        s > 0 ? 0x4b606c : j < 4 ? 0x53c7a9 : 0x637480,
      );
  }
  for (const s of [-1, 1]) {
    const path = [
      [3 + s * 0.75, -14.95, 7],
      [3 + s * 0.75, -17.7, 7.65],
      [6.3 + s * 0.6, -19, 6.7],
      [8.2 + s * 0.65, -18.4, 4.7],
      [8.2 + s * 0.65, -16.55, 3.55],
    ].map((p) => new V(...p));
    pack.put(
      new T.TubeGeometry(new T.CatmullRomCurve3(path), 24, 0.46, 10),
      s > 0 ? 0xdb3930 : 0x1a2431,
      0,
      0,
      0,
    );
  }
  pack.box(8.2, -15.93, 3.64, 3.68, 2.14, 1.97, 0xd6dcce);
  pack.box(8.2, -15.99, 4.68, 1.55, 1.21, 0.18, silver);
  // Pads, ICs, status lights and strain relief at each motor.
  for (const { node, motor } of rotors) {
    const x = node.position.x * 1000,
      y = node.position.y * 1000;
    const dx = Math.sign(x) * Math.SQRT1_2,
      dy = Math.sign(y) * Math.SQRT1_2;
    function chip(l, t, z, w, b, h, c) {
      pcb.put(
        new T.BoxGeometry(w, b, h).rotateZ(Math.atan2(dy, dx)),
        c,
        -0.64073 + l * dx - t * dy,
        -0.70395 + l * dy + t * dx,
        z,
      );
    }
    for (const t of [-1.09, 1.09]) chip(29.5, t, 4.235, 16, 0.105, 0.033, copper);
    chip(20.1, 0, 4.72, 3.5, 3.15, 1, black);
    for (let i = -2; i <= 2; i++)
      for (const s of [-1, 1]) chip(20.1 + i * 0.63, s * 1.67, 4.45, 0.28, 0.54, 0.49, silver);
    for (const s of [-1, 1]) {
      chip(23.37, s * 0.79, 4.53, 1.23, 0.76, 0.63, ceramic);
      for (const e of [-1, 1]) chip(23.37 + e * 0.57, s * 0.79, 4.56, 0.25, 0.78, 0.66, silver);
    }
    chip(26.2, 0, 4.5, 2.05, 2.05, 0.58, black);
    chip(
      26.2,
      0,
      4.96,
      1.51,
      1.35,
      0.39,
      motor === 4 ? 0xff604d : motor === 1 ? 0x37e595 : 0x37abff,
    );
    for (const z of [5.04, 10.63]) motors.ring(x, y, z, 3.21, 0.44, 0x283944);
    motors.ring(x, y, 10.25, 3.15, 0.24, copper);
    motors.ring(x, y, 11, 3.04, 0.24, silver);
    motors.ring(x, y, 4.74, 3.93, 0.35, 0x354b59);
    motors.ring(x, y, 4.95, 3.73, 0.15, 0x718593);
    const cap = batch(node, "示意轴帽");
    cap.ring(0, 0, 0.025, 0.342, 3.6, silver);
    cap.ring(0, 0, 1.84, 0.72, 0.22, 0x1d2f39);
    cap.ring(0, 0, 1.966, 0.49, 0.086, silver);
    cap.box(0, 0, 2.008, 0.69, 0.13, 0.034, black);
    cap.finish(0.001);
  }
  for (const group of [motors, pack, pcb]) group.finish(0.001);
}
