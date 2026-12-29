// The reference is the wider UAV blade (+ or - long axis), +X for
// the NASA lift rotors and +Y for the pusher. See SOURCES.md for measurements.
function sourceProfile(r) {
  const micro = r.kind === "micro";
  const [width, pitch] = micro
    ? [7.5, 13.06]
    : r.kind === "quad"
      ? r.number === 1
        ? [306, 0.55]
        : [286, 0.54]
      : r.kind === "lift"
        ? [703, 0.04]
        : [578, 0.1];
  Object.assign(r.defaults, { width, pitch });
  r.settings = { ...r.defaults };
  r.radial = micro
    ? new THREE.Vector3(Math.cos(r.heading), Math.sin(r.heading), 0).multiplyScalar(
        [2, 3].includes(r.number) ? -1 : 1,
      )
    : r.kind === "tail"
      ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(1, 0, 0);
}

// The VSP blades have few spanwise stations (two on the Quadrotor).
// Cut long triangles in the source plane before bending. Intersections
// interpolate the original normals and stay on the same surface.
function splitSections(face, cuts) {
  const pieces = [];
  let rest = face;
  for (const x of cuts) {
    if (!rest.length) break;
    const inner = [],
      outer = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i],
        b = rest[(i + 1) % rest.length];
      if (a[0] <= x) inner.push(a);
      if (a[0] >= x) outer.push(a);
      if ((a[0] - x) * (b[0] - x) < 0) {
        const point = a.map((v, j) => v + ((b[j] - v) * (x - a[0])) / (b[0] - a[0]));
        inner.push(point);
        outer.push(point);
      }
    }
    if (inner.length > 2) pieces.push(inner);
    rest = outer;
  }
  if (rest.length > 2) pieces.push(rest);
  return pieces;
}

// Separate by connectivity, not azimuth: wide blades can cross the
// neighbouring sector near the root. The OBJ also includes a stationary
// hub in local coordinates, made of several disconnected surfaces.
function sourceParts(r) {
  const V = THREE.Vector3,
    g = r.stock.geometry,
    idx = g.index.array;
  const { position, normal } = g.attributes,
    count = r.defaults.count;
  const p = Array.from({ length: position.count }, (_, i) =>
    new V().fromBufferAttribute(position, i),
  );
  const parent = p.map((_, i) => i);
  function root(i) {
    while (parent[i] !== i) i = parent[i];
    return i;
  }
  for (let i = 0; i < idx.length; i += 3) {
    const k = root(idx[i]);
    parent[root(idx[i + 1])] = k;
    parent[root(idx[i + 2])] = k;
  }
  const sums = new Map();
  p.forEach((v, i) => {
    const key = root(i);
    if (!sums.has(key)) sums.set(key, { center: new V(), max: 0 });
    const s = sums.get(key);
    s.center.add(v);
    s.max = Math.max(s.max, Math.hypot(v.x, v.y));
  });
  const side = new V().crossVectors(r.axis, r.radial);
  const micro = r.kind === "micro",
    radius = r.defaults.diameter / 2000;
  for (const part of sums.values()) {
    const a = Math.atan2(part.center.dot(side), part.center.dot(r.radial));
    part.blade =
      micro && part.max < 0.00201 ? -1 : (count + Math.round((a * count) / (2 * Math.PI))) % count;
  }
  const parts = Array.from({ length: count + 1 }, (_, i) => {
    const u = r.radial.clone().applyAxisAngle(r.axis, (2 * Math.PI * i) / count);
    return {
      u,
      v: new V().crossVectors(r.axis, u).multiplyScalar(r.sign),
      points: [],
      indices: [],
      seen: new Map(),
    };
  });
  function project(vec, { u, v }) {
    return [vec.dot(u), vec.dot(v), vec.dot(r.axis)];
  }
  const data = p.map((point, i) => {
    const j = sums.get(root(i)).blade,
      part = parts[j < 0 ? count : j];
    return {
      part,
      row: [...project(point, part), ...project(new V().fromBufferAttribute(normal, i), part)],
    };
  });
  const cuts = (
    micro
      ? [0.6, 0.75, 0.86, 0.96]
      : [
          0.15, 0.24, 0.28, 0.32, 0.36, 0.4, 0.45, 0.5, 0.55, 0.62, 0.68, 0.75, 0.8, 0.86, 0.92,
          0.97,
        ]
  ).map((t) => radius * t);
  for (let i = 0; i < idx.length; i += 3) {
    const { part } = data[idx[i]];
    const tri = [0, 1, 2].map((k) => data[idx[i + k]].row);
    // The VSP root disk should shade separately from the leading edge.
    if (!micro && tri[0][0] < radius * 0.3 && tri.every((p) => Math.abs(p[0] - tri[0][0]) < 1e-6)) {
      tri.forEach((p) => {
        part.indices.push(part.points.length);
        part.points.push(p);
      });
      continue;
    }
    for (const poly of splitSections(tri, cuts)) {
      const ids = poly.map((v) => {
        if (!part.seen.has(v)) {
          part.seen.set(v, part.points.length);
          part.points.push(v);
        }
        return part.seen.get(v);
      });
      for (let j = 2; j < ids.length; j++) part.indices.push(ids[0], ids[j - 1], ids[j]);
    }
  }
  for (const part of parts) {
    delete part.seen;
    if (micro && part !== parts.at(-1)) {
      const cut = part.points
        .filter(([x]) => Math.abs(x - 0.75 * radius) < 1e-9)
        .sort((a, b) => a[1] - b[1]);
      const dy = cut.at(-1)[1] - cut[0][1],
        dz = cut.at(-1)[2] - cut[0][2];
      part.reference = { width: 1000 * Math.hypot(dy, dz), angle: Math.atan2(dz, dy) };
    }
    if (!micro) {
      part.widths = new Map();
      for (const [x, y] of part.points) {
        const station = Math.round(x * 1e5);
        const value = Math.abs(y) / (y < 0 ? 0.75 : 0.25);
        part.widths.set(station, Math.max(value, part.widths.get(station) || 0));
      }
    }
  }
  return parts;
}

function chordAt(part, x) {
  return part.widths.get(Math.round(x * 1e5));
}

// The two OBJ leaves and the wall of their shared hub meet at two
// 28-edge loops. Close each cut before spacing copies around the axis.
function closeRoot(part) {
  const key = (i) =>
    part.points[i]
      .slice(0, 3)
      .map((x) => Math.round(x * 1e8))
      .join(",");
  const edges = new Map();
  for (let k = 0; k < part.indices.length; k += 3)
    for (let j = 0; j < 3; j++) {
      const a = part.indices[k + j],
        b = part.indices[k + ((j + 1) % 3)];
      const pair = [key(a), key(b)].sort().join("|");
      if (edges.has(pair)) edges.delete(pair);
      else edges.set(pair, [a, b]);
    }
  const next = new Map([...edges.values()].map(([a, b]) => [key(a), [a, b]]));
  const caps = [];
  for (const [start] of next) {
    const loop = [];
    let n = start;
    do {
      const [a, b] = next.get(n);
      next.delete(n);
      loop.push(a);
      n = key(b);
    } while (n !== start);
    const yz = loop.map((i) => new THREE.Vector2(part.points[i][1], part.points[i][2]));
    const flip = THREE.ShapeUtils.area(yz) > 0;
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(yz, [])) {
      caps.push(loop[a], loop[flip ? c : b], loop[flip ? b : c]);
    }
  }
  // New closure faces are hard edges. Do not smooth them into the blade.
  const start = part.points.length;
  return {
    ...part,
    points: part.points.concat(caps.map((i) => part.points[i])),
    indices: part.indices.concat(caps.map((_, i) => start + i)),
  };
}

function hubCollar(r, hub) {
  const { u, v } = hub,
    points = [],
    indices = [];
  for (let k = 0; k < 48; k++) {
    const a = (k * Math.PI) / 24,
      x = Math.cos(a),
      y = Math.sin(a);
    for (const [radius, z] of [
      [2.05, -1.74],
      [2.05, 1.74],
      [1.94, 1.74],
      [1.94, -1.74],
    ])
      points.push([(x * radius) / 1000, (y * radius) / 1000, z / 1000, x, y, 0]);
    for (let i = 0; i < 4; i++) {
      const j = 4 * k + i,
        m = 4 * k + ((i + 1) % 4);
      indices.push(j, (j + 4) % 192, m, m, (j + 4) % 192, (m + 4) % 192);
    }
  }
  if (r.sign < 0) indices.reverse();
  return { u, v, points: indices.map((i) => points[i]), indices: indices.map((_, i) => i) };
}

function morphSource(r, next, reuse) {
  const T = THREE,
    V = T.Vector3;
  const parts = (r.parts ??= sourceParts(r));
  const { count } = next,
    micro = r.kind === "micro",
    same = count === r.defaults.count;
  const groups = Array.from({ length: count }, (_, i) => parts[same ? i : 0]);
  if (micro) {
    const hub = parts.at(-1);
    if (same) groups.push(hub);
    else {
      const [leaf, wall, collar] = (r.multi ??= [
        closeRoot(parts[0]),
        closeRoot(hub),
        hubCollar(r, hub),
      ]);
      groups.fill(leaf);
      groups.push(wall, collar);
    }
  }
  const g = reuse || new T.BufferGeometry();
  if (!reuse) {
    let size = 0;
    const indices = [];
    for (const part of groups) {
      for (const i of part.indices) indices.push(size + i);
      if (!size) g.userData.first = indices.length;
      size += part.points.length;
    }
    g.setIndex(indices);
    for (const name of ["position", "normal"])
      g.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(size * 3), 3).setUsage(T.DynamicDrawUsage),
      );
  }
  const { position, normal } = g.attributes;
  const radius = r.defaults.diameter / 2000;
  const scale = next.diameter / r.defaults.diameter;
  const sectionEdit = next.width !== r.defaults.width || next.pitch !== r.defaults.pitch;
  const base = micro ? 0.1 : r.kind === "quad" ? 0.15 : 0.24;
  const tmp = new V();
  let index = 0,
    reach = 0;
  for (const [i, part] of groups.entries()) {
    const hub = i >= count;
    // The two OBJ blades have different native chords and pitches. Keep
    // this difference for diameter-only edits. For a requested section,
    // calibrate each leaf against its own measured chord, including 0°.
    const refAngle = part.reference?.angle ?? (r.defaults.pitch * Math.PI) / 180;
    const chord = sectionEdit ? next.width / (part.reference?.width ?? r.defaults.width) : 1;
    const twist = sectionEdit ? (next.pitch * Math.PI) / 180 - refAngle : 0;
    const u =
      hub || same ? part.u : r.radial.clone().applyAxisAngle(r.axis, (2 * Math.PI * i) / count);
    const v = new V().crossVectors(r.axis, u).multiplyScalar(r.sign);
    for (const [x, y, z, nx, ny, nz] of part.points) {
      const f = x / radius;
      const w = hub ? 0 : T.MathUtils.smoothstep(f, base, 0.6);
      const c = Math.cos(w * twist),
        s = Math.sin(w * twist);
      const width = 1 + w * (chord - 1);
      let along =
        x +
        (scale - 1) *
          radius *
          (f >= 0.6 ? f : 0.6 * T.MathUtils.clamp((f - base) / (0.6 - base), 0, 1));
      let lateral = (y * c - z * s) * width;
      let height = (z * c + y * s) * width;
      if (micro && !hub) {
        // For this blunt-edged mesh, rotating the section makes its
        // tangential extrema swap sides of the 0.6 mm thick edge. Keep
        // these two chord witnesses fixed while tilting the camber line.
        const target = refAngle + w * twist;
        lateral = (y * width * Math.cos(target)) / Math.cos(refAngle);
        height = lateral * Math.tan(target) + (z - y * Math.tan(refAngle)) * width;
      }
      if (!hub && count > 2) {
        // Reserve an angular gap between adjacent leaves at small diameters.
        const limit = along * Math.tan(Math.PI / count) * 0.97;
        if (micro && Math.abs(lateral) > 0.68 * limit) {
          lateral =
            Math.sign(lateral) *
            limit *
            (0.68 + 0.32 * Math.tanh((Math.abs(lateral) / limit - 0.68) / 0.32));
        } else if (!micro) {
          // Keep each full chord, centred on its quarter-chord datum.
          // Move the section as a whole when the trailing edge would
          // leave its sector. Only compress it if both edges cannot fit.
          const native = chordAt(part, x);
          const full = native * width;
          const room = same ? Math.max(0.75 * native, limit) : limit;
          // Blend a rounded shoulder into the original blade. Preserve
          // chord at 75% and restore the source offset towards the tip.
          const narrowRoot = !same && r.kind !== "quad";
          const shoulder = narrowRoot ? 0.23 + 0.77 * T.MathUtils.smoothstep(f, 0.22, 0.73) : 1;
          const factor = Math.min(shoulder, (2 * room) / full);
          const span = full * factor;
          const shift = narrowRoot ? 0.25 * span * (1 - T.MathUtils.smoothstep(f, 0.4, 0.97)) : 0;
          lateral = lateral * factor + Math.max(shift, 0.75 * span - room);
        }
      }
      if (micro && f > 0.84) {
        // Maintain the requested tip circle while keeping 75% chord independent.
        const end = Math.sqrt(Math.max(0, (x * x + y * y) * scale * scale - lateral * lateral));
        along = T.MathUtils.lerp(along, end, T.MathUtils.smoothstep(f, 0.84, 0.96));
      }
      tmp.copy(u).multiplyScalar(along).addScaledVector(v, lateral).addScaledVector(r.axis, height);
      position.setXYZ(index, tmp.x, tmp.y, tmp.z);
      reach = Math.max(reach, Math.hypot(along, lateral));
      if (micro && same) {
        tmp
          .copy(u)
          .multiplyScalar((nx * width) / (1 + w * (scale - 1)))
          .addScaledVector(v, ny * c - nz * s)
          .addScaledVector(r.axis, nz * c + ny * s)
          .normalize();
        normal.setXYZ(index, tmp.x, tmp.y, tmp.z);
      }
      index++;
    }
  }
  if (!micro || !same) g.computeVertexNormals();
  normal.needsUpdate = position.needsUpdate = true;
  g.boundingBox = g.boundingSphere = null;
  r.sweep = reach * 2;
  return g;
}
