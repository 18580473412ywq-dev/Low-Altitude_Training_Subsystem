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
    microDetails(body, rotors, batch);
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
