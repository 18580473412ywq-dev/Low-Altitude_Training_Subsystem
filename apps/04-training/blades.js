// Display dimensions in mm. Only the nominal diameter and blade count come
// from the reference. The remaining values are teaching presets and limits.
const bladeProfiles = {
  micro: { diameter: 46.22, width: 5.2, limits: [33, 56, 3.4, 7.2], neck: [1.4, 1.2, 1.1] },
  quad: { diameter: 9435, width: 345, limits: [6700, 12000, 215, 495], neck: [150, 110, 102] },
  lift: { diameter: 3048, width: 235, limits: [2150, 3100, 150, 335], neck: [265, 175, 126] },
  tail: { diameter: 2743, width: 166, limits: [1935, 2790, 106, 238], neck: [160, 105, 91] },
};
const bladeStyles = {
  straight: ["直叶", 1],
  wide: ["宽叶", 1.38],
  slim: ["窄叶", 0.7],
  swept: ["后掠", 1.08],
};
const mirrorPairs = {
  "UAV-01": [4, 3, 2, 1],
  "EVT-01": [2, 1, 4, 3],
  "EVT-02": [7, 8, 5, 6, 3, 4, 1, 2, null],
};
function powerUnit(id, number, node, rotor) {
  const kind =
    id === "UAV-01" ? "micro" : id === "EVT-01" ? "quad" : number === 9 ? "tail" : "lift";
  const profile = bladeProfiles[kind];
  const defaults = {
    style: null,
    count: rotor.blades,
    diameter: profile.diameter,
    width: profile.width,
    pitch: 9,
    rpm: 24,
  };
  return {
    node,
    kind,
    number,
    mirror: mirrorPairs[id][number - 1],
    profile,
    defaults,
    settings: { ...defaults },
    axis: new THREE.Vector3(...rotor.axis).normalize(),
    sign: rotor.sign,
    angle: 0,
    sweep: rotor.sweep,
    stock: { geometry: node.geometry, material: node.material, sweep: rotor.sweep },
  };
}

function fieldsFor(r) {
  const [minD, maxD, minW, maxW] = r.profile.limits;
  return {
    count: ["叶数", "片", 2, 6, 1],
    diameter: ["直径", "mm", minD, maxD, r.kind === "micro" ? 0.01 : 1],
    width: ["叶宽", "mm", minW, maxW, r.kind === "micro" ? 0.1 : 1],
    pitch: ["桨距", "°", 0, 15, 1],
    rpm: ["转速", "rpm", 0, 120, 1],
  };
}
function bounded(r, key, value) {
  const [, , lo, hi, step] = fieldsFor(r)[key];
  if (!Number.isFinite(value)) return r.settings[key];
  return Number(Math.max(lo, Math.min(hi, Math.round(value / step) * step)).toFixed(2));
}

// Sweep a closed section around the stock axis. Build in mm, convert once
// to the source frame (metres). All roots start inside their actual hubs.
function bladeGeometry({ axis, sign, profile, kind }, settings) {
  const T = THREE,
    V = T.Vector3,
    tau = 2 * Math.PI,
    sides = 24;
  const { count, style, width, diameter, pitch } = settings;
  const radius = diameter / 2,
    [start, neck, depth] = profile.neck;
  const positions = [],
    colors = [],
    indices = [];
  const paint = [0x49607c, 0x91aaca, 0xe4edf3, 0xf6a638, 0x164665, 0x39bee5].map(
    (n) => new T.Color(n),
  );
  function point(p, c) {
    positions.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
    colors.push(c.r, c.g, c.b);
  }
  function join(first, rows) {
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < sides; j++) {
        const a = first + i * sides + j,
          b = first + i * sides + ((j + 1) % sides);
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    const end = first + (rows - 1) * sides;
    for (let j = 1; j < sides - 1; j++)
      indices.push(first, first + j + 1, first + j, end, end + j, end + j + 1);
  }
  if (kind === "micro") {
    // The stock OBJ includes its hub. Its replacement sits on cf2_4.
    const rings = [
      [-1.75, 1.94, 4],
      [-1.52, 2.13, 4],
      [1.3, 2.13, 4],
      [1.55, 1.94, 5],
      [1.69, 1.42, 4],
      [1.71, 0.68, 1],
      [1.96, 0.56, 1],
    ];
    for (const [z, r, c] of rings)
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides;
        point(new V(r * Math.cos(a), r * Math.sin(a), z), paint[c]);
      }
    join(0, rings.length);
  }
  const rows = 41;
  for (let blade = 0; blade < count; blade++) {
    const radial = new V(kind === "lift" ? 1 : 0, kind === "lift" ? 0 : 1, 0).applyAxisAngle(
      axis,
      (tau * blade) / count,
    );
    const tangent = new V().crossVectors(axis, radial);
    const first = positions.length / 3;
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1),
        r = start + (radius - start) * t;
      const shoulder = T.MathUtils.smoothstep(t, 0.055, kind === "quad" ? 0.26 : 0.32);
      const sweep = style === "swept" ? -0.22 * radius * t ** 2.65 * sign : 0;
      const taper = {
        straight: 0.14 * t ** 3,
        wide: 0.49 * ((t - 0.56) / 0.56) ** 2,
        slim: 0.39 * t ** 1.55,
        swept: 0.41 * t * t,
      }[style];
      // Constrain shoulder width to its angular sector, even for six
      // wide blades at minimum radius. Leave room for the swept centreline.
      const chord = Math.min(
        width * (1 - taper) * (1 - 0.46 * T.MathUtils.smoothstep(t, 0.93, 1)),
        1.88 * (r * Math.sin(Math.PI / count) - Math.abs(sweep)),
      );
      const twist = (sign * (pitch + 6 * (0.75 - t)) * Math.PI) / 180;
      const c = paint[i >= 38 ? 3 : i === 37 ? 2 : i < 5 ? 1 : 0];
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides,
          x = Math.cos(a),
          y = Math.sin(a);
        // Rounded leading edge, slender trailing edge, cambered mid-line.
        const u = (x * chord) / 2,
          v = chord * (0.058 * y * (1 + 0.58 * sign * x) + 0.018 * (1 - x * x));
        const lateral =
          sweep +
          T.MathUtils.lerp((x * neck) / 2, u * Math.cos(twist) - v * Math.sin(twist), shoulder);
        const height = T.MathUtils.lerp(
          (y * depth) / 2,
          v * Math.cos(twist) + u * Math.sin(twist),
          shoulder,
        );
        // Account for the swept tip when enforcing the diameter.
        const along = Math.sqrt(Math.max(0, r * r - lateral * lateral));
        point(
          radial
            .clone()
            .multiplyScalar(along)
            .addScaledVector(tangent, lateral)
            .addScaledVector(axis, height),
          c,
        );
      }
    }
    join(first, rows);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function installBlades(r, next) {
  const { node, stock } = r;
  const old = node.geometry;
  if (next.style) {
    node.geometry = bladeGeometry(r, next);
    if (old === stock.geometry)
      node.material = new THREE.MeshPhongMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        shininess: 42,
        specular: 0x475c73,
      });
    r.sweep = next.diameter * 0.001;
  } else {
    if (node.material !== stock.material) node.material.dispose();
    node.geometry = stock.geometry;
    node.material = stock.material;
    r.sweep = stock.sweep;
    r.angle = 0;
    node.quaternion.identity();
  }
  if (old !== stock.geometry) old.dispose();
  r.settings = next;
}
