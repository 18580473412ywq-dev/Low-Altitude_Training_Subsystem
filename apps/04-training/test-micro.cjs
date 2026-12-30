const assert = require("node:assert/strict");
module.exports = async function testMicro(page) {
  await page.click('[data-id="UAV-01"]');
  const housing = await page.evaluate(() => {
    const { body, rotors } = viewer.model;
    const parts = airframes["UAV-01"].parts;
    const stats = ["护臂", "下壳", "环形腰封", "上壳"].map((name) => {
      const {
        index,
        attributes: { position: p },
      } = body.getObjectByName(name).geometry;
      const edges = new Map();
      let clearance = Infinity,
        volume = 0;
      for (let i = 0; i < index.count; i += 3) {
        const ids = index.array.slice(i, i + 3);
        const [a, b, c] = Array.from(ids, (j) => new THREE.Vector3().fromBufferAttribute(p, j));
        volume += a.dot(b.cross(c)) / 6;
        for (let j = 0; j < 3; j++) {
          const u = ids[j],
            v = ids[(j + 1) % 3],
            key = [Math.min(u, v), Math.max(u, v)].join("/");
          const list = edges.get(key) || [];
          list.push(u < v ? 1 : -1);
          edges.set(key, list);
        }
      }
      for (let i = 0; i < p.count; i++)
        for (const { node } of rotors)
          clearance = Math.min(
            clearance,
            1000 * Math.hypot(p.getX(i) - node.position.x, p.getY(i) - node.position.y) - 28,
          );
      return {
        name,
        closed: [...edges.values()].every((x) => x.length === 2 && x[0] + x[1] === 0),
        volume,
        clearance,
      };
    });
    return {
      stats,
      boards: body.children.filter((o) => /^cf2_[1235]$/.test(o.name)).length,
      source: parts.reduce((sum, p) => sum + p.triangles, 0),
    };
  });
  console.log("Housing", housing);
  assert.equal(housing.boards, 0);
  assert.equal(housing.source, 9434);
  for (const part of housing.stats) {
    assert(part.closed && part.volume > 0);
    if (part.name !== "护臂") assert(part.clearance > 0);
  }
  const checks = await page.evaluate(() =>
    viewer.model.rotors.map((r, i) => {
      const V = THREE.Vector3,
        g = r.node.geometry,
        { position: p, normal: n } = g.attributes,
        idx = g.index.array;
      const u = new V(Math.cos(r.heading), Math.sin(r.heading), 0);
      const t = new V().crossVectors(r.axis, u).multiplyScalar(r.sign);
      const a = new V(),
        b = new V(),
        c = new V(),
        face = new V(),
        normal = new V();
      let reversed = 0,
        changed = 0;
      const slices = [-0.9, -0.75, -0.5, 0.5, 0.75, 0.9].map((f) => ({
        plane: (f * r.sweep) / 2,
        points: [],
      }));
      for (let j = 0; j < idx.length; j += 3) {
        const ids = idx.slice(j, j + 3);
        a.fromBufferAttribute(p, ids[0]);
        b.fromBufferAttribute(p, ids[1]);
        c.fromBufferAttribute(p, ids[2]);
        face.crossVectors(b.sub(a), c.sub(a));
        normal.set(0, 0, 0);
        for (let k = 0; k < 3; k++) {
          normal.add(c.fromBufferAttribute(n, ids[k]));
          if (g.userData.faces && ids[k] !== g.userData.faces[j + [0, 2, 1][k]]) changed++;
          a.fromBufferAttribute(p, ids[k]);
          b.fromBufferAttribute(p, ids[(k + 1) % 3]);
          for (const { plane, points } of slices) {
            const da = a.dot(u) - plane,
              db = b.dot(u) - plane;
            if (da * db <= 0 && da !== db) {
              c.copy(a).lerp(b, da / (da - db));
              points.push([c.dot(t) * Math.sign(plane), c.z]);
            }
          }
        }
        if (face.dot(normal) < -1e-13) reversed++;
      }
      const angles = slices.map(({ points }) => {
        points.sort((a, b) => a[0] - b[0]);
        const l = points[0],
          h = points.at(-1);
        return (Math.atan2(h[1] - l[1], h[0] - l[0]) * 180) / Math.PI;
      });
      return { motor: r.motor, sign: r.sign, angles, reversed, changed };
    }),
  );
  console.log(
    "Micro blade normals and chord extrema",
    checks.map((x) => [x.motor, x.reversed, ...x.angles.map((a) => +a.toFixed(2))]),
  );
  for (const [i, x] of checks.entries()) {
    assert.equal(x.motor, 4 - i);
    assert.equal(x.sign, [-1, 1, -1, 1][i]);
    assert.equal(x.changed, 0);
    assert.equal(x.reversed, 0);
    const [a, b, c, d, e, f] = x.angles;
    assert(a > 0 && a < b && b < c && d > e && e > f && f > 0);
  }
};
