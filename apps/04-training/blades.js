// Teaching presets and limits in mm. The installed original has its own
// section measurements in source-blade.js.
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

function fieldsFor(r, style = r.settings.style) {
  const [minD, maxD, minW, maxW] = r.profile.limits;
  return {
    count: ["叶数", "片", 2, 6, 1],
    diameter: ["直径", "mm", minD, maxD, r.kind === "micro" ? 0.01 : 1],
    width: [
      "叶宽",
      "mm",
      minW,
      style ? maxW : r.kind === "tail" ? 600 : Math.max(maxW, Math.round(r.defaults.width * 1.2)),
      r.kind === "micro" ? (style ? 0.1 : 0.01) : 1,
    ],
    pitch: ["桨距角", "°", 0, 15, style ? 1 : 0.01],
    rpm: ["转速", "rpm", 0, 120, 1],
  };
}
function bounded(r, key, value, style) {
  const [, , lo, hi, step] = fieldsFor(r, style)[key];
  if (!Number.isFinite(value)) return r.settings[key];
  return Number(Math.max(lo, Math.min(hi, Math.round(value / step) * step)).toFixed(2));
}

// Sweep a closed section around the stock axis. Build in mm, convert once
// to the source frame (metres). All roots start inside their actual hubs.
function bladeGeometry({ axis, sign, profile, kind, radial: base }, settings, reuse) {
  const T = THREE,
    V = T.Vector3,
    tau = 2 * Math.PI,
    sides = 24;
  const { count, style, width, diameter, pitch } = settings;
  const radius = diameter / 2,
    [start, neck, depth] = profile.neck;
  const rows = 41;
  const size = (rows * count + (kind === "micro" ? 7 : 0)) * sides;
  const g = reuse || new T.BufferGeometry();
  if (!reuse) {
    g.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(size * 3), 3).setUsage(T.DynamicDrawUsage),
    );
    g.setAttribute("color", new T.BufferAttribute(new Float32Array(size * 3), 3));
  }
  const { position, color } = g.attributes,
    indices = [];
  let cursor = 0;
  const paint = [0x3d5674, 0xa9c2d8, 0xe4edf3, 0xffaa25, 0x112a43, 0x39bee5].map(
    (n) => new T.Color(n),
  );
  function point(p, c) {
    position.setXYZ(cursor, p.x * 0.001, p.y * 0.001, p.z * 0.001);
    if (!reuse) color.setXYZ(cursor, c.r, c.g, c.b);
    cursor++;
  }
  function join(first, rows) {
    if (reuse) return;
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
  const vertex = new V();
  const sector = Math.sin(Math.PI / count);
  const circle = Array.from({ length: sides }, (_, j) => [
    Math.cos((tau * j) / sides),
    Math.sin((tau * j) / sides),
  ]);
  for (let blade = 0; blade < count; blade++) {
    const radial = (
      base?.clone() ?? new V(kind === "lift" ? 1 : 0, kind === "lift" ? 0 : 1, 0)
    ).applyAxisAngle(axis, (tau * blade) / count);
    const tangent = new V().crossVectors(axis, radial);
    const first = cursor;
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1),
        r = start + (radius - start) * t;
      const shoulder = T.MathUtils.smootherstep(t, 0.055, kind === "quad" ? 0.235 : 0.32);
      const sweep = style === "swept" ? -0.22 * radius * t ** 2.65 * sign : 0;
      const taper = {
        straight: 0.14 * t ** 3,
        wide: 0.49 * ((t - 0.56) / 0.56) ** 2,
        slim: 0.39 * t ** 1.55,
        swept: 0.41 * t * t,
      }[style];
      // Constrain shoulder width to its angular sector, even for six
      // wide blades at minimum radius. Leave room for the swept centreline.
      // Round the leading corners progressively, with a short sealed tip.
      const end = Math.max(0, (t - 0.91) / 0.09);
      const tip = Math.sqrt(Math.max(0.018, 1 - 0.982 * end * end));
      const chord = Math.min(width * (1 - taper) * tip, 1.88 * (r * sector - Math.abs(sweep)));
      const twist = (sign * (pitch + 6 * (0.75 - t)) * Math.PI) / 180;
      const c = paint[i >= 38 ? 3 : i === 37 ? 2 : i === 36 ? 4 : i === 4 ? 5 : i < 6 ? 1 : 0];
      const cos = Math.cos(twist),
        sin = Math.sin(twist);
      for (const [x, y] of circle) {
        // Rounded leading edge, slender trailing edge, cambered mid-line.
        const u = (x * chord) / 2,
          v = chord * (0.058 * y * (1 + 0.58 * sign * x) + 0.018 * (1 - x * x));
        const lateral = sweep + T.MathUtils.lerp((x * neck) / 2, u * cos - v * sin, shoulder);
        const height = T.MathUtils.lerp((y * depth) / 2, v * cos + u * sin, shoulder);
        // Account for the swept tip when enforcing the diameter.
        const along = Math.sqrt(Math.max(0, r * r - lateral * lateral));
        point(
          vertex
            .copy(radial)
            .multiplyScalar(along)
            .addScaledVector(tangent, lateral)
            .addScaledVector(axis, height),
          c,
        );
      }
    }
    join(first, rows);
  }
  if (!reuse) g.setIndex(indices);
  position.needsUpdate = true;
  g.boundingBox = null;
  g.boundingSphere = null;
  g.computeVertexNormals();
  return g;
}

function installBlades(r, next) {
  const { node, stock } = r;
  const old = node.geometry;
  if (next.style) {
    const reuse = r.settings.style && r.settings.count === next.count;
    node.geometry = bladeGeometry(r, next, reuse ? old : null);
    if (node.material === stock.material)
      node.material = new THREE.MeshPhongMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        shininess: 42,
        specular: 0x475c73,
      });
    r.sweep = next.diameter * 0.001;
  } else {
    if (node.material !== stock.material) node.material.dispose();
    node.material = stock.material;
    const modified = ["count", "diameter", "width", "pitch"].some((k) => next[k] !== r.defaults[k]);
    if (modified) {
      const reuse = !r.settings.style && old !== stock.geometry && r.settings.count === next.count;
      node.geometry = morphSource(r, next, reuse ? old : null);
    } else {
      node.geometry = stock.geometry;
      r.sweep = stock.sweep;
    }
  }
  if (old !== stock.geometry && old !== node.geometry) old.dispose();
  r.settings = next;
}
