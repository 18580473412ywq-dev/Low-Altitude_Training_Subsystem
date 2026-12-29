// Independent geometry inspection in the original native coordinate system.
const assert = require("node:assert/strict");
const T = require("../01-scene/vendor/three.min.js"),
  V = T.Vector3;
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const env = vm.createContext({ THREE: T, window: { airframes: {} } });
function load(path) {
  vm.runInContext(readFileSync(join(__dirname, path), "utf8"), env);
}
load("blades.js");
function mesh(part) {
  const geo = new T.BufferGeometry();
  function array(data, type) {
    return new type(Uint8Array.from(Buffer.from(data, "base64")).buffer);
  }
  geo.setAttribute("position", new T.BufferAttribute(array(part.xyz, Float32Array), 3));
  geo.setIndex(new T.BufferAttribute(array(part.index, Uint16Array), 1));
  return new T.Mesh(geo, new T.MeshBasicMaterial({ side: T.DoubleSide }));
}

function closed(g) {
  const edges = new Map();
  const idx = g.index.array;
  for (let k = 0; k < idx.length; k += 3)
    for (let i = 0; i < 3; i++) {
      const a = idx[k + i],
        b = idx[k + ((i + 1) % 3)];
      const id = Math.min(a, b) * 65536 + Math.max(a, b);
      const rec = edges.get(id) || [0, 0];
      rec[0]++;
      rec[1] += Math.sign(a - b);
      edges.set(id, rec);
    }
  for (const [n, balance] of edges.values()) assert(n === 2 && balance === 0, "closed winding");
}

function inspectLimits(r) {
  const [d0, d1, w0, w1] = r.profile.limits;
  const micro = r.kind === "micro";
  const offset = micro ? 7 * 24 : 0;
  const along = r.kind === "lift" ? new V(1, 0, 0) : new V(0, 1, 0);
  const normal = r.axis,
    side = new V().crossVectors(normal, along);
  let tested = 0,
    maxHeight = 0,
    maxAngle = 0;
  const p = new V();
  for (const style of ["straight", "wide", "slim", "swept"])
    for (const diameter of [d0, d1])
      for (const width of [w0, w1])
        for (const pitch of [0, 15])
          for (const count of [2, 3, 4, 5, 6]) {
            const g = env.bladeGeometry(r, { style, diameter, width, pitch, count });
            if (tested === 0) closed(g);
            const pos = g.attributes.position;
            assert.equal(pos.count, offset + count * 41 * 24);
            let radius = 0;
            for (let i = offset; i < pos.count; i++) {
              p.fromBufferAttribute(pos, i).multiplyScalar(1000);
              const h = p.dot(normal);
              maxHeight = Math.max(maxHeight, Math.abs(h));
              radius = Math.max(radius, Math.sqrt(p.lengthSq() - h * h));
              if (i < offset + 41 * 24) {
                const angle = Math.abs(Math.atan2(p.dot(side), p.dot(along)));
                maxAngle = Math.max(maxAngle, (angle * count) / Math.PI);
                assert(angle < Math.PI / count, "Adjacent blades overlap " + r.kind + " " + style);
              }
            }
            assert(Math.abs(2 * radius - diameter) < 0.002, "swept diameter");
            const at = (row, pt) => new V().fromBufferAttribute(pos, offset + row * 24 + pt);
            const tilt = (row) => {
              const edge = at(row, 0).sub(at(row, 12));
              return (Math.atan2(edge.dot(normal), edge.dot(side)) * 180) / Math.PI;
            };
            assert(
              at(40, 0).distanceTo(at(40, 12)) < 0.2 * at(36, 0).distanceTo(at(36, 12)),
              "tip taper",
            );
            assert(Math.abs(tilt(30) - pitch * r.sign) < 0.001);
            assert(Math.abs(tilt(15) - tilt(30)) > 2);
            assert(Math.abs(at(24, 6).sub(at(24, 18)).dot(normal)) > width * 0.00005);
            if (style === "swept") assert(at(40, 6).dot(side) * r.sign < -0.00009 * diameter);
            g.dispose();
            tested++;
          }
  const limits = { micro: 1.7, quad: 100, lift: 70, tail: 50 };
  assert(maxHeight < limits[r.kind], r.kind + " axial envelope " + maxHeight);
  console.log(
    r.kind,
    tested,
    "extremes, max |height| mm",
    maxHeight.toFixed(3),
    "sector used %",
    (100 * maxAngle).toFixed(2),
  );
}

let samples = 0;
for (const id of ["UAV-01", "EVT-01", "EVT-02"]) {
  load("models/" + id + ".js");
  const parts = env.window.airframes[id].parts;
  const rotors = parts.filter((a) => a.rotor);
  for (const [i, part] of rotors.entries()) {
    const r = env.powerUnit(id, i + 1, mesh(part), part.rotor);
    if (i === 0 || i === 8 || (id === "EVT-02" && i === 4)) inspectLimits(r);
    const center = new V(...part.rotor.center);
    const micro = r.kind === "micro";
    const hub = mesh(
      parts.find((o) =>
        micro ? o.name === "cf2_4" : /hub/i.test(o.name) && o.name.includes(i + 1),
      ),
    );
    const geo = env.bladeGeometry(r, { ...r.defaults, count: 6, style: "swept" });
    const pos = geo.attributes.position;
    if (micro) {
      const dist = new T.Raycaster(center, new V(0, 0, -1)).intersectObject(hub)[0].distance;
      assert(Math.abs(dist + pos.getZ(0)) < 1e-7);
    }
    for (let blade = 0; blade < 6; blade++)
      for (let k = 0; k < 24; k++) {
        const p = new V().fromBufferAttribute(pos, (micro ? 7 * 24 : 0) + blade * 41 * 24 + k);
        if (micro) assert(Math.hypot(p.x, p.y) < 0.0019 && Math.abs(p.z) < 0.0013);
        else
          for (let shift = 0; shift < 4; shift++) {
            const dir = p
              .clone()
              .applyAxisAngle(r.axis, (Math.PI * shift) / 12)
              .normalize();
            const h = new T.Raycaster(center, dir).intersectObject(hub)[0];
            assert(h && h.distance > p.length(), id + " " + (i + 1) + " root " + k);
          }
        samples++;
      }
  }
}
console.log("17 root sets,", samples, "ring vertices inside hubs, 4 motor seats checked");
