// The quad has only one or two stations per arm. Insert two cuts into
// the existing triangles, so the cabin seam and the last 0.55 m move rigidly.
function cutArm(geometry) {
  const T = THREE,
    positions = [],
    indices = [],
    seen = new Map();
  function add(point) {
    const key = point
      .toArray()
      .map((v) => v.toFixed(7))
      .join("/");
    if (!seen.has(key)) {
      seen.set(key, positions.length / 3);
      positions.push(point.x, point.y, point.z);
    }
    return seen.get(key);
  }
  function slice(poly, y) {
    const lower = [],
      upper = [];
    for (const [i, a] of poly.entries()) {
      const b = poly[(i + 1) % poly.length];
      if (a.y <= y) lower.push(a);
      if (a.y >= y) upper.push(a);
      if ((a.y - y) * (b.y - y) < 0) {
        const cross = a.clone().lerp(b, (y - a.y) / (b.y - a.y));
        lower.push(cross);
        upper.push(cross);
      }
    }
    return [lower, upper].filter((p) => p.length >= 3);
  }
  const idx = geometry.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    let polygons = [
      [0, 1, 2].map((k) =>
        new T.Vector3().fromBufferAttribute(geometry.attributes.position, idx[i + k]),
      ),
    ];
    for (const plane of [-5.8, -1, 1, 5.8])
      polygons = polygons.flatMap((poly) => slice(poly, plane));
    for (const poly of polygons) {
      for (let j = 1; j < poly.length - 1; j++)
        indices.push(add(poly[0]), add(poly[j]), add(poly[j + 1]));
    }
  }
  const result = new T.BufferGeometry();
  result.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  result.setIndex(indices);
  result.computeVertexNormals();
  return { geometry: result, xyz: result.attributes.position.array.slice() };
}

// Editable display geometry. Always deform from a snapshot in native metres.
function createStructure(model) {
  const T = THREE,
    V = T.Vector3,
    { body, root, links, rotors } = model;
  const micro = root.name === "UAV-01",
    quad = root.name === "EVT-01",
    cruise = root.name === "EVT-02";
  const defaults = {
    length: 100,
    thickness: 100,
    support: "stock",
    shield: "none",
    payload: "none",
    battery: "none",
    span: 100,
    chord: 100,
    foil: "stock",
    tip: "stock",
    extension: 0,
    exploded: false,
    overlay: false,
  };
  const state = { ...defaults };
  const kit = new T.Group(),
    reference = new T.Group();
  for (const g of [kit, reference]) {
    g.quaternion.copy(body.quaternion);
    g.position.copy(body.position);
    root.add(g);
  }
  const original = body.children.map((node) => {
    const rotor = rotors.find((r) => r.node === node);
    const geometry = node.geometry;
    return {
      node,
      rotor,
      geometry,
      center: node.position.clone(),
      xyz: geometry.attributes.position.array.slice(),
      normal: geometry.attributes.normal.array.slice(),
    };
  });
  const centers = rotors.map((r) => r.node.position.clone());
  const center = centers.reduce((a, p) => a.add(p), new V()).divideScalar(centers.length);
  const design = fittings(kit);
  const scratch = new V();
  let sweeps = "",
    changed = false;
  function clear(group) {
    for (const m of group.children) {
      m.geometry.dispose();
      m.material.dispose();
    }
    group.clear();
  }
  function overlay() {
    if (!state.overlay) {
      clear(reference);
      return;
    }
    if (reference.children.length) return;
    for (const { node, geometry, xyz, center } of original) {
      if (links.includes(node)) continue;
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.BufferAttribute(geometry.userData.source || xyz, 3));
      g.setIndex(
        geometry.userData.faces
          ? new T.BufferAttribute(geometry.userData.faces, 1)
          : geometry.index.clone(),
      );
      const ghost = new T.Mesh(
        g,
        new T.MeshBasicMaterial({
          color: 0xffbd58,
          transparent: true,
          opacity: 0.13,
          wireframe: true,
          depthWrite: false,
        }),
      );
      ghost.position.copy(center);
      reference.add(ghost);
    }
  }
  const stations = [0, 4.492, 6.51, 6.828, 7.145, 7.329, 7.512, 7.696];
  function station(p) {
    return stations.findIndex((y) => Math.abs(Math.abs(p.y) - y) < 0.01);
  }
  function wingSections() {
    const { xyz } = original.find((o) => o.node.name === "Wing_1");
    const rows = stations.map(() => []);
    for (let i = 0; i < xyz.length; i += 3) {
      const p = new V().fromArray(xyz, i);
      rows[station(p)].push(p);
    }
    return rows.map((row) => {
      row.sort((a, b) => a.x - b.x);
      return [
        row[0],
        row
          .slice(-5)
          .reduce((a, p) => a.add(p), new V())
          .divideScalar(5),
      ];
    });
  }
  const sections = cruise ? wingSections() : null;
  function wingPoint(p) {
    const [a, b] = sections[station(p)];
    const chord = b.x - a.x;
    const u = T.MathUtils.clamp((p.x - a.x) / chord, 0, 1);
    const line = T.MathUtils.lerp(a.z, b.z, u);
    const bend = T.MathUtils.smoothstep(Math.abs(p.y), 6.51, 7.697);
    const mid = (a.x + b.x) / 2;
    p.x = mid + ((p.x - mid) * state.chord) / 100;
    if (state.foil === "thin") p.z = line + (p.z - line) * 0.76;
    if (state.foil === "camber") p.z += 0.029 * chord * 4 * u * (1 - u);
    if (state.tip === "raised") p.z += 0.72 * bend * bend;
    if (state.tip === "swept") p.x += 0.79 * bend;
    // For reductions keep the two rotor rows apart. Absorb the change
    // outside the last support station, where no motor has to move.
    if (state.span < 100)
      p.y +=
        Math.sign(p.y) *
        Math.max(0, (Math.abs(p.y) - 6.51) / (7.69608 - 6.51)) *
        7.69608 *
        (state.span / 100 - 1);
    else p.y *= state.span / 100;
  }
  const inner = (n) => n >= 3 && n <= 6;
  const lateral = (n) =>
    Math.sign(centers[n - 1].y) * (inner(n) ? 2.5146 : 5.715) * Math.max(0, state.span / 100 - 1);
  function shift(n) {
    const c = centers[n - 1],
      factor = state.length / 100 - 1;
    if (micro) return c.clone().sub(center).multiplyScalar(factor);
    if (quad) return new V(c.x * factor, c.y * factor, 0);
    return n === 9
      ? new V(state.extension * 0.001, 0, 0)
      : new V((c.x - 3.6) * factor, lateral(n), 0);
  }
  function microArm(p, part) {
    const dx = p.x - center.x,
      dy = p.y - center.y;
    const far = (Math.abs(dx) + Math.abs(dy)) * Math.SQRT1_2 > 0.035;
    if (far) {
      const i = centers.findIndex((c) => (c.x - center.x) * dx > 0 && (c.y - center.y) * dy > 0);
      if (i >= 0) p.add(shift(i + 1));
    }
    if (part === "cf2_5" && p.z > 0.011 && state.exploded) p.z += 0.59 * 0.015;
    if (part === "cf2_6" && Math.abs(p.z + 0.001217) < 0.000001)
      p.z = 0.004223 - (0.00544 * state.thickness) / 100;
  }
  function supportPoint(p, n) {
    const y = Math.abs(p.y),
      thick = state.thickness / 100 - 1;
    if (quad) {
      const front = n === 2;
      const d = shift(p.y < 0 ? n : n - 1);
      // Preserve the end section at the bearing. The two halves share
      // centre vertices at y=0, with one or two intermediate sections.
      if (y > 1.001 && y < 5.799) {
        const [x, z] = front ? [-3.40806, 0.51672] : y < 2 ? [1.97949, 0.28468] : [2.98353, 0.6426];
        p.x += (p.x - x) * thick;
        p.z += (p.z - z) * thick;
      }
      p.addScaledVector(d, T.MathUtils.clamp((y - 1) / 4.8, 0, 1));
    } else {
      const f = T.MathUtils.clamp(n % 2 ? (2.83 - p.x) / 0.83 : (p.x - 4.34) / 0.9, 0, 1);
      const amount = thick * Math.sin(Math.PI * f);
      const cy = Math.sign(p.y) * (inner(n) ? 2.5146 : 5.715);
      const cz = inner(n) ? (n === 6 ? 2.435 : 2.405) : 2.32;
      p.y += (p.y - cy) * amount + lateral(n);
      p.z += (p.z - cz) * amount;
      p.x += shift(n).x * f;
    }
  }
  function deform(item, fn) {
    const { geometry: g, xyz, normal } = item;
    if (!fn && !item.edited) return;
    const pos = g.attributes.position;
    if (!fn) {
      pos.array.set(xyz);
      g.attributes.normal.array.set(normal);
      g.attributes.normal.needsUpdate = true;
    } else {
      for (let i = 0; i < pos.count; i++) {
        const p = scratch.fromArray(xyz, i * 3);
        fn(p);
        pos.setXYZ(i, p.x, p.y, p.z);
      }
      g.computeVertexNormals();
    }
    item.edited = !!fn;
    pos.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }
  function limits() {
    const guarded = state.shield !== "none";
    const d = Math.max(...rotors.filter((r) => r.number !== 9).map((r) => r.sweep));
    let length = micro ? 92 : quad ? 88 : 90,
      span = 95;
    if (micro) {
      const limit = Math.ceil(((d / 2 + 0.0195 + (guarded ? 0.002 : 0)) / 0.046185) * 100);
      length = Math.max(length, guarded ? limit : Math.min(100, limit));
    }
    if (quad) length = Math.max(length, Math.ceil(((d + (guarded ? 0.5 : 0.1)) / 12.73698) * 100));
    if (cruise && guarded) span = Math.max(100, Math.ceil(((d + 0.205) / 3.14) * 100));
    return { length, span };
  }
  function braces(offset) {
    if (state.support === "stock") return;
    for (const r of rotors) {
      const n = r.number;
      if (n === 9) continue;
      const c = centers[n - 1].clone().add(shift(n));
      if (micro) {
        const foot = c.clone().setZ(0.0004);
        for (const side of [-1, 1]) {
          const start = new V(Math.sign(c.x) * 0.008, Math.sign(c.y) * 0.009, 0.0031);
          start[side < 0 ? "x" : "y"] *= 0.25;
          design.brace(start, foot, 0.00078);
        }
      } else if (quad) {
        const side = Math.sign(c.y);
        const front = n <= 2;
        const foot = front ? new V(-6.79, side * 6.364, 0.812) : new V(6.517, side * 6.362, 2.652);
        if (front)
          foot.copy(c).addScaledVector(new V(-0.17, -side * 0.2, -0.43).normalize(), 0.445);
        else foot.add(shift(n));
        const anchor = new V(front ? 0.5 : -0.46, side * 0.52, -0.79);
        const mid = anchor.clone().lerp(foot, 0.53);
        const top = front ? new V(-3.41, side * 3.302, 0.517) : new V(2.98, side * 2.373, 0.643);
        top.addScaledVector(shift(n), (Math.abs(top.y) - 1) / 4.8);
        design.brace(anchor, foot, 0.068);
        design.brace(mid, top, 0.048);
      } else {
        const cy = Math.sign(c.y) * (inner(n) ? 2.5146 : 5.715) + lateral(n);
        const h = inner(n) ? 2.41 : 2.32;
        const root = new V(3.6, cy * 0.61, inner(n) ? 2.6 : 2.54);
        const a = new V(n % 2 ? 2.17 : 5.03, cy, h);
        a.x += shift(n).x * (n % 2 ? 0.795 : 0.767);
        // Both ends sit in the wing or the support. Elevate the forward
        // brace and lower the rear brace away from the blade plane.
        const bend = root.clone().lerp(a, 0.6);
        bend.z = h + (n % 2 ? 0.32 : -0.2);
        design.brace(root, bend, 0.045);
        design.brace(bend, a, 0.045);
      }
    }
    design.finish("机臂斜撑").position.z = micro ? 0 : offset;
  }
  function rebuild() {
    clear(kit);
    overlay();
    const s = state;
    const minimum = limits();
    s.length = Math.max(requested.length, minimum.length);
    s.span = Math.max(requested.span, minimum.span);
    const explode = s.exploded ? (micro ? 0.015 : quad ? 1.45 : 1.04) : 0;
    const armEdit = s.length !== 100 || s.thickness !== 100 || s.span !== 100;
    const wingEdit = s.span !== 100 || s.chord !== 100 || s.tip !== "stock" || s.foil !== "stock";
    for (const item of original) {
      const { node, rotor, center: base } = item;
      const name = node.name;
      const support = /Rotor[-_](\d)[-_]Support/i.exec(name);
      const n = rotor?.number || node.userData.mount || node.userData.unit;
      node.position.copy(base);
      if (n) {
        const d = shift(n);
        node.position.add(d);
        if (n === 9) node.position.x += explode * (rotor ? 1.65 : 0.9);
        else {
          node.position.z += explode * (rotor ? 2.05 : node.userData.mount ? 1 : 1.48);
        }
      } else if (support) {
        const index = Number(support[1]);
        if (quad && armEdit) {
          if (!item.cut) item.cut = cutArm(item.geometry);
          node.geometry = item.cut.geometry;
          deform(item.cut, (p) => supportPoint(p, index));
        } else {
          if (item.cut) {
            item.cut.geometry.dispose();
            item.cut = null;
            node.geometry = item.geometry;
          }
          deform(item, armEdit ? (p) => supportPoint(p, index) : null);
        }
        node.position.z += explode * 0.68;
      } else if (name === "Wing_1") {
        deform(item, wingEdit ? wingPoint : null);
        node.position.z += explode * 0.37;
      } else if (micro) {
        if (/^cf2_[456]$/.test(name) || name === "电机饰环" || name === "板卡与臂根")
          deform(item, armEdit || s.exploded ? (p) => microArm(p, name) : null);
        if (name === "cf2_1" || name === "cf2_2") node.position.z += explode * 0.59;
        if (name === "cf2_4" || name === "电机饰环") node.position.z += explode * 1.15;
        if (name === "cf2_6") node.position.z -= explode * 0.62;
      } else if (/^LandingGear|主起落架/.test(name)) node.position.z -= explode * 0.9;
      else if (/^Tail/.test(name)) node.position.x += explode * 0.7;
    }
    braces(explode * 0.68);
    design.mounts(root.name, s, explode);
    if (s.extension) {
      const hub = rotors[8].node.position.clone();
      hub.x -= explode * 0.75;
      design.extension(centers[8].x, hub, hub.z);
    }
    if (s.shield !== "none")
      for (const r of rotors) {
        if (r.number === 9) continue;
        const m = design.protection(r, r.node.position, s.shield);
        m.position.z -= explode * 0.34;
      }
    sweeps = rotors.map((r) => r.sweep).join(",");
    changed = Object.keys(defaults).some((key) => s[key] !== defaults[key]);
    root.updateMatrixWorld(true);
    model.structure.onChange?.();
  }
  const requested = { length: 100, span: 100 };
  function apply(patch) {
    Object.assign(state, patch);
    for (const k of ["span", "length"]) if (k in patch) requested[k] = patch[k];
    rebuild();
  }
  return {
    state,
    kit,
    reference,
    centers,
    requested,
    apply,
    limits,
    dispose() {
      for (const item of original) if (item.cut) item.geometry.dispose();
    },
    reset() {
      apply(defaults);
    },
    sync() {
      if (changed && sweeps !== rotors.map((r) => r.sweep).join(",")) {
        rebuild();
        return true;
      }
      return false;
    },
  };
}
