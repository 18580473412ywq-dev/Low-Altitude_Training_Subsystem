// Original-form regression. Sample actual indexed triangles after deformation.
const assert = require("node:assert/strict");
const T = require("../01-scene/vendor/three.min.js"),
  V = T.Vector3;
const vm = require("node:vm"),
  fs = require("node:fs"),
  { join } = require("node:path");
const env = vm.createContext({ THREE: T, window: { airframes: {} } });
function load(name) {
  vm.runInContext(fs.readFileSync(join(__dirname, name + ".js"), "utf8"), env);
}
for (const name of ["blades", "micro", "source-blade"]) load(name);
function units(id) {
  load("models/" + id);
  const body = new T.Group(),
    rotors = [];
  for (const p of env.window.airframes[id].parts) {
    const g = new T.BufferGeometry();
    const decode = (s, C) => new C(Uint8Array.from(Buffer.from(s, "base64")).buffer);
    g.setAttribute("position", new T.BufferAttribute(decode(p.xyz, Float32Array), 3));
    g.setIndex(new T.BufferAttribute(decode(p.index, Uint16Array), 1));
    if (p.normal)
      g.setAttribute("normal", new T.BufferAttribute(decode(p.normal, Float32Array), 3));
    else g.computeVertexNormals();
    const node = new T.Mesh(g, new T.MeshBasicMaterial());
    body.add(node);
    node.name = p.name;
    if (p.rotor) {
      node.position.fromArray(p.rotor.center);
      g.translate(...p.rotor.center.map((v) => -v));
      rotors.push(env.powerUnit(id, rotors.length + 1, node, p.rotor));
    }
  }
  if (id === "UAV-01") env.prepareMicro({ body, rotors });
  rotors.forEach(env.sourceProfile);
  return rotors;
}
function closed(g) {
  const p = g.attributes.position,
    idx = g.index.array;
  const point = Array.from({ length: p.count }, (_, i) =>
    [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.round(x * 1e8)).join(","),
  );
  const edges = new Map();
  for (let j = 0; j < idx.length; j += 3)
    for (let k = 0; k < 3; k++) {
      const a = point[idx[j + k]],
        b = point[idx[j + ((k + 1) % 3)]];
      const key = a < b ? a + "|" + b : b + "|" + a;
      edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1));
    }
  assert.equal(
    Array.from(edges.values()).filter((x) => x !== 0).length,
    0,
    "open edge or reversed face",
  );
}
function normals(g) {
  const { position: p, normal: n } = g.attributes,
    idx = g.index.array;
  const a = new V(),
    b = new V(),
    c = new V();
  for (let j = 0; j < idx.length; j += 3) {
    a.fromBufferAttribute(p, idx[j]);
    b.fromBufferAttribute(p, idx[j + 1])
      .sub(a)
      .cross(c.fromBufferAttribute(p, idx[j + 2]).sub(a));
    const mean = a
      .fromBufferAttribute(n, idx[j])
      .add(c.fromBufferAttribute(n, idx[j + 1]))
      .add(c.fromBufferAttribute(n, idx[j + 2]));
    assert(b.length() > 1e-14 && b.dot(mean) >= -1e-13, "face area / normal");
  }
}
function section(r) {
  const g = r.node.geometry,
    p = g.attributes.position,
    idx = g.index.array;
  const plane = (0.75 * r.settings.diameter) / 2000;
  const t = new V().crossVectors(r.axis, r.radial).multiplyScalar(r.sign),
    cut = [];
  const a = new V(),
    b = new V();
  for (let j = 0; j < g.userData.first; j += 3)
    for (let k = 0; k < 3; k++) {
      a.fromBufferAttribute(p, idx[j + k]);
      b.fromBufferAttribute(p, idx[j + ((k + 1) % 3)]);
      const da = a.dot(r.radial) - plane,
        db = b.dot(r.radial) - plane;
      if ((da <= 0 && db > 0) || (db <= 0 && da > 0)) {
        a.lerp(b, da / (da - db));
        cut.push([a.dot(t), a.dot(r.axis)]);
      }
    }
  cut.sort((a, b) => a[0] - b[0]);
  const [x, y] = cut[0],
    [u, v] = cut.at(-1);
  const width = Math.hypot(u - x, v - y) * 1000,
    pitch = (Math.atan2(v - y, u - x) * 180) / Math.PI;
  return [Math.abs(width - r.settings.width), Math.abs(pitch - r.settings.pitch)];
}
for (const id of ["UAV-01", "EVT-01", "EVT-02"]) {
  let tested = 0,
    delta = 0,
    angle = 0,
    diameterError = 0;
  for (const r of units(id)) {
    const micro = r.kind === "micro",
      f = env.fieldsFor(r);
    const values = (key) => [
      ...new Set([f[key][2], ...(micro ? [r.defaults[key]] : []), f[key][3]]),
    ];
    const raw = r.stock.geometry.attributes.position.array.slice();
    for (const count of [2, 3, 4, 5, 6])
      for (const diameter of values("diameter"))
        for (const width of values("width"))
          for (const pitch of values("pitch")) {
            const cfg = { ...r.defaults, count, diameter, width, pitch };
            env.installBlades(r, cfg);
            const g = r.node.geometry;
            assert.equal(r.node.material, r.stock.material);
            if (micro) diameterError = Math.max(diameterError, Math.abs(r.sweep * 1000 - diameter));
            if (g !== r.stock.geometry) {
              const [dw, da] = section(r);
              delta = Math.max(delta, dw);
              angle = Math.max(angle, da);
              normals(g);
              if (diameter === f.diameter[2] && width === f.width[3] && pitch === 15) closed(g);
            }
            tested++;
          }
    env.installBlades(r, { ...r.defaults });
    assert.equal(r.node.geometry, r.stock.geometry);
    assert.deepEqual(r.node.geometry.attributes.position.array, raw);
  }
  console.log(
    id,
    tested,
    "max 75% errors mm/deg",
    delta.toFixed(5),
    angle.toFixed(5),
    "micro sweep error mm",
    diameterError.toFixed(5),
  );
  assert(
    diameterError < 0.005 &&
      delta < (id === "UAV-01" ? 0.003 : 1) &&
      angle < (id === "UAV-01" ? 0.005 : 0.15),
  );
}
