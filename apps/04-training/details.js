// Teaching overlays. The reference surfaces stay separate and unmodified.
function addDetails({ root, body, rotors }) {
  const T = THREE,
    V = T.Vector3,
    links = [];
  function attach(parent, geo, name) {
    const node = new T.Mesh(
      geo,
      new T.MeshPhongMaterial({
        vertexColors: true,
        specular: 0x586e82,
        shininess: 44,
      }),
    );
    node.name = name;
    node.castShadow = node.receiveShadow = true;
    links.push(node);
    parent.add(node);
    return node;
  }

  // Merge the tiny stationary parts into one vertex-coloured draw call.
  function batch(parent, name) {
    const positions = [],
      normals = [],
      colors = [],
      indices = [];
    function put(g, c, x, y, z) {
      const base = positions.length / 3;
      const { position, normal } = g.attributes,
        color = new T.Color(c);
      for (let i = 0; i < position.count; i++) {
        positions.push(position.getX(i) + x, position.getY(i) + y, position.getZ(i) + z);
        normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
        colors.push(color.r, color.g, color.b);
      }
      for (const n of g.index.array) indices.push(base + n);
      g.dispose();
    }
    return {
      put,
      box(x, y, z, w, d, h, c) {
        put(new T.BoxGeometry(w, d, h), c, x, y, z);
      },
      ring(x, y, z, r, h, c) {
        put(new T.CylinderGeometry(r, r, h, 36).rotateX(Math.PI / 2), c, x, y, z);
      },
      finish(scale = 1) {
        const g = new T.BufferGeometry();
        for (const [key, data] of Object.entries({
          position: positions,
          normal: normals,
          color: colors,
        }))
          g.setAttribute(key, new T.Float32BufferAttribute(data, 3));
        g.setIndex(indices);
        g.scale(scale, scale, scale);
        return attach(parent, g, name);
      },
    };
  }
  if (root.name === "UAV-01") {
    // Millimetres. These two illustrative inserts sit on cf2_3 in the two
    // openings of cf2_1. Both stock pin headers stay clear.
    const pcb = batch(body, "示意板卡与电机环");
    const copper = 0xecba5a,
      ceramic = 0xccaf81,
      metal = 0xb2c1ce,
      black = 0x172634;
    for (const side of [-1, 1]) {
      const y = side * 4.745,
        x = side * 1.7;
      pcb.box(0, y, 11.503, 15.9, 7.1, 0.72, 0x087960);
      pcb.box(x, y, 12.36, 4.9, 4.8, 1, black);
      pcb.ring(x - 1.7, y - 1.8, 12.87, 0.2, 0.035, metal);
      for (const s of [-1, 1]) {
        for (let i = -3; i <= 3; i++) {
          pcb.box(x + s * 2.6, y + i * 0.56, 11.985, 0.52, 0.27, 0.26, metal);
          pcb.box(x + i * 0.56, y + s * 2.57, 11.985, 0.27, 0.5, 0.26, metal);
          pcb.box(x + i * 0.56, y + s * 3, 11.88, 0.112, 0.76, 0.049, copper);
        }
      }
      pcb.box(-side * 4.5, y, 12.25, 3.5, 2.45, 0.8, black);
      pcb.box(-side * 4.5, y, 12.69, 3.04, 2.0, 0.12, metal);
      for (const k of [-2.44, 2.44])
        for (let i = 0; i < 4; i++) {
          const cx = -side * (2.6 + i * 1.32);
          pcb.box(cx, y + k, 12.05, 0.65, 1.04, 0.41, i === 1 ? black : ceramic);
          for (const a of [-0.52, 0.52]) pcb.box(cx, y + k + a, 12.04, 0.69, 0.24, 0.39, metal);
        }
      for (const k of [-2.5, -1, 0.5, 2]) pcb.ring(side * 6.7, y + k, 11.89, 0.39, 0.06, copper);
    }
    for (const { node } of rotors) {
      const { x, y } = node.position;
      for (const z of [5.3, 10.7]) pcb.ring(x * 1000, y * 1000, z, 3.19, 0.38, 0x23425c);
      pcb.ring(x * 1000, y * 1000, 10.32, 3.14, 0.21, copper);
      const cap = batch(node, "示意轴帽");
      cap.ring(0, 0, 0.025, 0.333, 3.6, metal);
      cap.ring(0, 0, 1.85, 0.63, 0.21, 0x475866);
      cap.box(0, 0, 1.966, 0.8, 0.14, 0.03, black);
      cap.finish(0.001);
    }
    pcb.finish(0.001);
    return links;
  }

  // Sectioned shaft, fitted inside the measured hub and support. Start/end
  // represent the centres of the actual cap rings in the parent's frame.
  function shaft(parent, origin, direction, start, end, radius, tip, name) {
    const length = end - start;
    const part = batch(parent, name);
    const sections = [
      [0, radius],
      [0.32, radius],
      [0.36, radius * 1.12],
      [0.49, radius * 1.12],
      [0.52, radius * 0.91],
      [0.83, tip * 1.18],
      [1, tip],
    ];
    for (let i = 1; i < sections.length; i++) {
      const [a, r] = sections[i - 1],
        [b, s] = sections[i];
      const g = new T.CylinderGeometry(s, r, (b - a) * length, 24, 1, true);
      part.put(
        g,
        i === 3 ? 0x23bfea : i === 5 ? 0x5e758a : 0xabc4d7,
        0,
        ((a + b - 1) * length) / 2,
        0,
      );
    }
    const m = part.finish();
    m.position.copy(origin).addScaledVector(direction, (start + end) / 2);
    m.quaternion.setFromUnitVectors(new V(0, 1, 0), direction);
    return m;
  }
  const quad = root.name === "EVT-01";
  for (const [i, { node, axis }] of rotors.entries()) {
    const n = i + 1;
    if (quad || n === 9) {
      const count = quad ? 4 : 6;
      for (let j = 0; j < count; j++) {
        const d = new V(0, 1, 0).applyAxisAngle(axis, (2 * Math.PI * j) / count);
        shaft(
          node,
          new V(),
          d,
          quad ? 0.185 : 0.194,
          quad ? 0.588 : 0.308,
          quad ? 0.062 : 0.043,
          quad ? 0.007 : 0.014,
          "桨根连接杆",
        );
      }
    }
    // Rear Quadrotor hubs already overlap their arms. Lift + Cruise uses
    // separate depths for each rear mount, including the two canted ones.
    if (quad ? n <= 2 : n % 2 === 0) {
      const d = quad
        ? new V(-0.17, -Math.sign(node.position.y) * 0.2, -0.43).normalize()
        : axis.clone().negate();
      const end = quad ? 0.447435 : { 2: 0.42596, 4: 0.44712, 6: 0.400865, 8: 0.42596 }[n];
      const link = shaft(
        body,
        node.position,
        d,
        quad ? 0.216 : 0.066,
        end,
        quad ? 0.079 : 0.088,
        quad ? 0.022 : 0.038,
        "桨毂支撑轴",
      );
      link.userData.mount = n;
    }
  }
  if (!quad) {
    for (const side of [-1, 1]) {
      shaft(
        body,
        new V(4.59, side * 0.835, 0.72),
        new V(-0.06, -side * 0.14, 0.32).normalize(),
        0,
        0.25,
        0.03,
        0.038,
        "主起落架接头",
      );
    }
  }
  return links;
}
