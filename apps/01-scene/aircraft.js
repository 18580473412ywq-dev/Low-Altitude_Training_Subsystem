// Model axes: +X starboard, +Y up, -Z nose. Dimensions in metres.
function buildAircraft() {
  const group = new T.Group(),
    rotors = [];
  const shell = (color, shininess = 45) =>
    new T.MeshPhongMaterial({
      color,
      shininess,
      specular: 0x55596a,
      emissive: new T.Color(color).multiplyScalar(0.055),
      side: T.DoubleSide,
    });
  const enamel = shell(0xe6eff6),
    graphite = shell(0x1a293b),
    rubber = shell(0x0d141e, 5),
    trim = shell(0x0caad7),
    silver = shell(0x8496a6),
    glass = shell(0x153447, 95);
  const luminous = (color) => new T.MeshBasicMaterial({ color });
  const aqua = luminous(0x40ebff),
    red = luminous(0xff2637),
    green = luminous(0x26ff94);

  const lamp = luminous(0xfff9dc);
  const spotlight = new T.SpotLight(0xffefc2, 1300, 65, 0.48, 0.52, 1.65);
  scene.add(spotlight, spotlight.target);
  // Simplified environment reflection on curved canopy.
  const env = texture(512, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    [
      [0, "#173855"],
      [0.4, "#7ca6c4"],
      [0.49, "#f0faff"],
      [0.51, "#617c8b"],
      [0.7, "#264951"],
      [1, "#172330"],
    ].forEach(([y, k]) => g.addColorStop(y, k));
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    for (let j = 0; j < 120; j++) {
      c.fillStyle = j % 2 ? "#557488" : "#385866";
      c.fillRect(j * 5, 100 + ((j * 23) % 25), 5, 36);
    }
  });
  env.mapping = T.EquirectangularReflectionMapping;
  glass.envMap = env;
  glass.combine = T.MixOperation;
  glass.reflectivity = 0.35;
  const sphere = new T.SphereGeometry(1, 32, 18);
  function part(geometry, material, x = 0, y = 0, z = 0, parent = group) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function oval(mat, x, y, z, w, h, d, parent) {
    const m = part(sphere, mat, x, y, z, parent);
    m.scale.set(w, h, d);
    return m;
  }
  function strut(mat, from, to, r) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to),
      mid = a.clone().lerp(b, 0.5);
    const tube = part(
      new T.CylinderGeometry(r, r, a.distanceTo(b), 12),
      mat,
      ...mid.toArray(),
    );
    tube.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      b.sub(a).normalize(),
    );
    return tube;
  }
  // Loft closed elliptical cross-sections along the fuselage or wings.
  function loft(rows, mat, wing = false, parent = group) {
    const verts = [],
      indices = [],
      n = 32;
    rows.forEach(([axis, y, center, w, h], j) => {
      for (let i = 0; i < n; i++) {
        const theta = (i * 2 * Math.PI) / n,
          lateral = center + w * Math.cos(theta);
        verts.push(
          wing ? axis : lateral,
          y + h * Math.sin(theta),
          wing ? lateral : axis,
        );
        if (j) {
          const a = j * n + i,
            b = j * n + ((i + 1) % n);
          indices.push(a - n, b - n, b, b, a, a - n);
        }
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return part(g, mat, 0, 0, 0, parent);
  }
  loft(
    [
      [-3.76, -0.33, 0, 0.01, 0.01],
      [-3.58, -0.3, 0, 0.57, 0.33],
      [-3, -0.21, 0, 1, 0.57],
      [-2, -0.13, 0, 1.22, 0.85],
      [-0.8, -0.05, 0, 1.3, 1.06],
      [0.9, -0.03, 0, 1.25, 1.04],
      [1.65, 0.03, 0, 1.06, 0.9],
      [2.6, 0.18, 0, 0.69, 0.6],
      [3.7, 0.37, 0, 0.32, 0.31],
      [4.3, 0.44, 0, 0.02, 0.01],
    ],
    enamel,
  );
  loft(
    [
      [-3.54, -0.2, 0, 0.25, 0.17],
      [-3.15, 0.03, 0, 0.86, 0.48],
      [-2.46, 0.31, 0, 1.13, 0.71],
      [-1.65, 0.41, 0, 1.26, 0.81],
      [-0.65, 0.44, 0, 1.29, 0.82],
      [0.7, 0.44, 0, 1.25, 0.77],
      [1.58, 0.4, 0, 1.03, 0.65],
      [2.35, 0.43, 0, 0.53, 0.33],
      [2.69, 0.4, 0, 0.01, 0.01],
    ],
    glass,
  );
  oval(graphite, 0, -0.63, -0.4, 1.17, 0.54, 2.65);
  oval(enamel, 0, 1.13, -0.32, 0.86, 0.185, 1.45);
  // Spine, antenna base and aft position lamp.
  oval(graphite, 0, 1.27, -0.4, 0.385, 0.056, 0.696);
  oval(silver, 0, 1.313, -0.4, 0.282, 0.022, 0.565);
  oval(aqua, 0, 0.44, 4.28, 0.093, 0.084, 0.067);
  const beacon = oval(red, 0, 1.37, -0.15, 0.11, 0.066, 0.11);
  for (const s of [-1, 1]) {
    // Narrow window mullions follow the curved cabin profile.
    for (const [z, r, y, h] of [
      [-1.65, 1.26, 0.41, 0.81],
      [0.7, 1.25, 0.44, 0.77],
      [1.58, 1.03, 0.4, 0.65],
    ]) {
      const pt = (a) => [s * r * Math.cos(a), y + h * Math.sin(a), z];
      for (let j = -1; j < 6; j++)
        strut(graphite, pt(j * 0.19), pt((j + 1) * 0.19), 0.032);
    }
    oval(aqua, s * 0.69, -0.17, -3.36, 0.165, 0.047, 0.091).rotation.y =
      -s * 0.57;

    oval(graphite, s * 0.52, -0.31, -3.58, 0.215, 0.109, 0.102);
    oval(lamp, s * 0.52, -0.31, -3.65, 0.154, 0.062, 0.055);
    oval(silver, s * 1.275, -0.185, -0.65, 0.06, 0.042, 0.207);
    for (const z of [-1.5, 0.14]) {
      strut(silver, [s * 1.285, -0.1, z], [s * 1.03, -0.66, z], 0.016);
    }
    // Belt line, rear cooling louvers and landing gear.
    loft(
      [
        [-3.57, -0.29, 0.57, 0.01, 0.01],
        [-3, -0.21, 1, 0.034, 0.046],
        [-2, -0.13, 1.22, 0.036, 0.06],
        [-0.8, -0.05, 1.3, 0.036, 0.065],
        [0.9, -0.03, 1.25, 0.036, 0.08],
        [1.65, 0.03, 1.06, 0.036, 0.09],
        [2.6, 0.18, 0.69, 0.036, 0.074],
        [3.7, 0.37, 0.32, 0.03, 0.04],
        [4.25, 0.44, 0.06, 0.02, 0.02],
      ].map(([z, y, x, w, h]) => [z, y, s * x, w, h]),
      trim,
    );
    for (let j = 0; j < 6; j++)
      oval(
        graphite,
        s * (0.816 - j * 0.047),
        0.48,
        2.04 + 0.11 * j,
        0.072,
        0.145,
        0.036,
      ).rotation.z = s * 0.45;
    for (const z of [-1.75, 1.36]) {
      strut(silver, [s * 0.68, -0.72, z], [s * 1.03, -1.53, z + 0.15], 0.07);

      strut(
        graphite,
        [s * 0.84, -0.65, z - 0.45],
        [s * 1.03, -1.41, z + 0.15],
        0.039,
      );
      strut(
        silver,
        [s * 0.92, -1.26, z + 0.14],
        [s * 1.03, -1.26, z + 0.14],
        0.051,
      );
      oval(graphite, s * 1.025, -1.28, z + 0.15, 0.15, 0.07, 0.29);
      const wheel = part(
        new T.CylinderGeometry(0.25, 0.25, 0.17, 24),
        rubber,
        s * 1.03,
        -1.54,
        z + 0.15,
      );
      wheel.rotation.z = Math.PI / 2;
      oval(silver, s * 1.12, -1.54, z + 0.15, 0.025, 0.127, 0.127);
    }
    // Swept V tail with contrasting tips.
    const fin = (x, y, z, w, h) => [s * x, y, z, w, h];
    loft(
      [
        fin(0.19, 0.46, 3.05, 0.84, 0.14),
        fin(1.43, 1.64, 4.03, 0.5, 0.082),
        fin(1.55, 1.76, 4.13, 0.46, 0.075),
      ],
      enamel,
      true,
    );
    loft(
      [
        fin(1.55, 1.76, 4.13, 0.46, 0.075),
        fin(1.78, 1.98, 4.29, 0.38, 0.055),
        fin(1.8, 2, 4.31, 0.36, 0.01),
      ],
      trim,
      true,
    );
    oval(aqua, s * 1.79, 2, 4.55, 0.048, 0.05, 0.11);
    for (const end of [-1, 1]) {
      const front = end < 0,
        x = s * (front ? 3.65 : 4.25),
        z = front ? -2.32 : 2.12,
        y = front ? 0.04 : 0.85;
      const root = front ? -1.6 : 1.08;
      loft(
        [
          [s * 0.65, y - 0.28, root, 0.87, 0.23],
          [s * 1.37, y - 0.18, root, 0.78, 0.16],
          [x, y, z, 0.47, 0.105],
          [x + s * 0.16, y, z, 0.32, 0.03],
        ],
        enamel,
        true,
      );
      // Painted bands wrap over the outboard portion of each lifting surface.
      const stripe = (t) => [
        s * 1.37 + (x - s * 1.37) * t,
        y - 0.18 + 0.18 * t,
        root + (z - root) * t,
        0.79 - 0.31 * t,
        0.166 - 0.055 * t,
      ];
      loft([stripe(0.64), stripe(0.676)], graphite, true);
      loft([stripe(0.7), stripe(0.78)], trim, true);
      strut(
        graphite,
        [s * 1.35, y - 0.18, root + 0.72],
        [x, y, z + 0.436],
        0.04,
      );
      oval(graphite, x, y, z, 0.35, 0.32, 0.94);
      oval(enamel, x, y + 0.085, z - 0.04, 0.36, 0.29, 0.86);
      oval(trim, x, y + 0.02, z + 0.63, 0.249, 0.19, 0.24);
      oval(s < 0 ? red : green, x, y + 0.07, z + 0.84, 0.11, 0.068, 0.097);
      strut(silver, [x, y + 0.26, z], [x, y + 0.54, z], 0.126);

      for (let i = 0; i < 5; i++) {
        for (const side of [-1, 1])
          oval(
            graphite,
            x + side * 0.292,
            y + 0.194,
            z + 0.068 * i,
            0.045,
            0.046,
            0.021,
          );
      }
      for (const [h, r, m] of [
        [0.31, 0.24, graphite],
        [0.39, 0.21, silver],
        [0.43, 0.2, trim],
      ]) {
        part(new T.CylinderGeometry(r * 0.91, r, 0.055, 24), m, x, y + h, z);
      }
      const hub = new T.Group();
      hub.position.set(x, y + 0.53, z);
      group.add(hub);
      rotors.push({ hub, direction: s * end });
      const bladeMat = new T.MeshPhongMaterial({
        color: 0x152331,
        transparent: true,
        opacity: 0.62,
        side: T.DoubleSide,
      });
      for (let i = 0; i < 3; i++) {
        const blade = new T.Group();
        blade.rotation.y = (i * 2 * Math.PI) / 3;
        hub.add(blade);
        loft(
          [
            [0.06, 0, 0, 0.056, 0.038],
            [0.46, 0.02, 0, 0.145, 0.038],
            [1.58, 0.042, 0.14, 0.096, 0.02],
            [1.77, 0.047, 0.21, 0.08, 0.016],
          ],
          bladeMat,
          true,
          blade,
        );
        loft(
          [
            [1.77, 0.047, 0.21, 0.08, 0.016],
            [1.92, 0.05, 0.27, 0.059, 0.016],
            [1.93, 0.05, 0.28, 0.01, 0.01],
          ],
          trim,
          true,
          blade,
        );
      }
      oval(graphite, x, y + 0.54, z, 0.235, 0.139, 0.235);
      oval(enamel, x, y + 0.62, z, 0.16, 0.102, 0.16);
      const disk = part(
        new T.CircleGeometry(1.93, 64),
        new T.MeshBasicMaterial({
          color: 0x9bcbdc,
          transparent: true,
          opacity: 0.105,
          side: T.DoubleSide,
          depthWrite: false,
        }),
        x,
        y + 0.548,
        z,
      );
      disk.rotation.x = -Math.PI / 2;
      const rim = part(
        new T.RingGeometry(1.85, 1.93, 64),
        new T.MeshBasicMaterial({
          color: 0x6addf8,
          transparent: true,
          opacity: 0.26,
          side: T.DoubleSide,
          depthWrite: false,
        }),
        x,
        y + 0.58,
        z,
      );
      rim.rotation.x = -Math.PI / 2;
      Object.assign(rotors[rotors.length - 1], { disk, rim, bladeMat });
    }
  }
  // A soft contact shadow only over each pad, where surface height is known.
  const shadowMap = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#000b");
    g.addColorStop(1, "#0000");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const shadow = part(
    new T.PlaneGeometry(12, 11),
    new T.MeshBasicMaterial({
      map: shadowMap,
      transparent: true,
      depthWrite: false,
    }),
    0,
    0,
    0,
    scene,
  );
  shadow.rotation.x = -Math.PI / 2;
  const original = new T.Group();
  original.add(...group.children);
  group.add(original);
  const exterior = exteriorModel(group, original, env);
  scene.add(group);
  function update(pos, yaw, bank, nose, dt, visible, rpm, nav, landing) {
    spotlight.visible = landing;
    if (landing) {
      spotlight.position.copy(pos);
      spotlight.target.position.set(
        pos.x + Math.sin(yaw) * 7,
        pos.y - 8,
        pos.z - Math.cos(yaw) * 7,
      );
    }
    lamp.color.set(landing ? 0xfffbd9 : 0x486075);
    aqua.color.set(nav ? 0x40ebff : 0x234f63);
    red.color.set(nav ? 0xff2637 : 0x641a27);
    green.color.set(nav ? 0x26ff94 : 0x16433b);

    group.visible = visible;
    const surface =
      visible &&
      pads.find(
        (p, i) =>
          pos.y >= p.y - 0.1 &&
          pos.y - p.y < 15.6 &&
          Math.hypot(pos.x - p.x, pos.z - p.z) <
            (globalThis.flightDeck?.sites?.[i]?.radius ?? 26) - 2,
      );
    shadow.visible = !!surface;
    if (surface) {
      shadow.position.set(pos.x, surface.y - 1.79 + 0.038, pos.z);
      shadow.material.opacity = (15.6 - pos.y + surface.y) / 15;
    }
    if (!visible) return;
    group.position.copy(pos);
    group.rotation.set(nose, -yaw, bank, "YXZ");
    if (exterior.model) {
      exterior.update(
        dt,
        rpm,
        nav,
        landing,
        Math.max(0, velocity.x * Math.sin(yaw) - velocity.z * Math.cos(yaw)),
      );
      return;
    }
    for (const { hub, direction, disk, rim, bladeMat } of rotors) {
      hub.rotation.y += dt * direction * 16 * rpm;
      disk.visible = rim.visible = rpm > 0.42;
      bladeMat.opacity = 1 - rpm * 0.45;
    }
    beacon.visible = nav && performance.now() % 1150 < 260;
  }
  return { update, group, exterior };
}
