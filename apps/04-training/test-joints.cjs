// Numerical fit checks against the display meshes, in metres.
function inspectJoints({ body, rotors, links, root }, T) {
  const V = T.Vector3;
  const quad = root.name === "EVT-01",
    uav = root.name === "UAV-01";
  root.updateMatrixWorld(true);
  const out = [];
  for (const [i, r] of rotors.entries()) {
    const n = i + 1,
      center = r.node.getWorldPosition(new V());
    const hub = body.children.find((o) => /hub/i.test(o.name) && o.name.includes(n));
    const support = body.children.find(
      (o) => /support/i.test(o.name) && o.name.includes(quad ? (n < 3 ? 2 : 4) : n),
    );
    const hits = (mesh, p, d) =>
      new T.Raycaster(p, d)
        .intersectObject(mesh, false)
        .map((h) => h.distance)
        .filter((v, j, a) => !j || v - a[j - 1] > 1e-6);
    if (uav) {
      const motor = body.getObjectByName("cf2_4");
      const dir = new V(0, 0, -1).transformDirection(body.matrixWorld);
      const top = hits(motor, center, dir)[0];
      const pos = r.node.geometry.attributes.position;
      let bottom = Infinity;
      for (let k = 0; k < pos.count; k++) {
        if (Math.hypot(pos.getX(k), pos.getY(k)) < 0.0021) bottom = Math.min(bottom, pos.getZ(k));
      }
      if (Math.abs(top + bottom) > 1e-6) throw Error("Motor gap " + n);
      out.push([n, "motor", top + bottom]);
      continue;
    }
    function check(link, target, ends) {
      const points = link.geometry.attributes.position;
      const y =
        link.geometry.boundingBox ||
        (link.geometry.computeBoundingBox(), link.geometry.boundingBox);
      const dir = new V(0, 1, 0).transformDirection(link.matrixWorld);
      const h = hits(hub, center, dir),
        t = hits(target, center, dir);
      const start = link.localToWorld(new V(0, y.min.y, 0)).distanceTo(center);
      const end = link.localToWorld(new V(0, y.max.y, 0)).distanceTo(center);
      if (!h.length || !t.length || start >= h[0] || end <= t[0] || end >= t.at(-1))
        throw Error(JSON.stringify({ n, start, end, h, t }));
      {
        let checked = 0;
        for (let j = 0; j < points.count; j++) {
          if (points.getY(j) !== y.max.y) continue;
          const p = new V().fromBufferAttribute(points, j).applyMatrix4(link.matrixWorld);
          const count = hits(target, p, new V(0.381, 0.619, 0.743).normalize()).length;
          if (!(count % 2)) throw Error("support end outside " + n + " at " + j);
          checked++;
        }
        if (checked < 24) throw Error("Insufficient end ring samples");
        out.push([n, ends ? "mount" : "root", t[0] - h[0], ends ? end : end - t[0], checked]);
      }
    }
    const mount = links.find((l) => l.userData.mount === n);
    if (mount) check(mount, support, true);
    else if (n !== 9) {
      const dir = (
        quad ? new V(0.07, -Math.sign(r.node.position.y) * 0.2, -0.35) : r.axis.clone()
      ).transformDirection(body.matrixWorld);
      // Where the centreline misses a curved surface, test for a hub vertex inside it.
      const a = hits(hub, center, dir),
        b = hits(support, center, dir);
      if (!a.length || !b.length || a[0] < b[0]) {
        const pos = hub.geometry.attributes.position;
        let overlap = false;
        for (let k = 0; k < pos.count && !overlap; k++) {
          const p = new V().fromBufferAttribute(pos, k).applyMatrix4(hub.matrixWorld);
          overlap = hits(support, p, dir).length % 2 === 1;
        }
        if (!overlap) throw Error("No support contact " + n);
      }
      out.push([n, "direct"]);
    }
    for (const link of r.node.children.filter((l) => l.name === "桨根连接杆"))
      check(link, r.node, false);
    if (!quad && n < 9) {
      for (const sign of [-1, 1]) {
        const dir = new V(sign, 0, 0).transformDirection(r.node.matrixWorld);
        if (!(hits(hub, center, dir)[0] > hits(r.node, center, dir)[0]))
          throw Error("Blade gap " + n);
        out.push([n, "direct root"]);
      }
    }
    if (n === 9) {
      const dir = new V(-1, 0, 0).transformDirection(body.matrixWorld);
      const fuselage = body.children.find((o) => o.name.startsWith("Fuselage"));
      if (!(hits(hub, center, dir)[0] > hits(fuselage, center, dir)[0])) throw Error("Tail gap");
    }
  }
  for (const link of links.filter((l) => l.name === "主起落架接头")) {
    const p = link.geometry.attributes.position;
    link.geometry.computeBoundingBox();
    const { min, max } = link.geometry.boundingBox;
    for (const [side, re] of [
      [min, link.position.y > 0 ? /RightStr/ : /LeftStr/],
      [max, /^Fuselage/],
    ]) {
      const target = body.children.find((o) => re.test(o.name));
      let count = 0;
      for (let j = 0; j < p.count; j++)
        if (p.getY(j) === side.y) {
          const origin = new V().fromBufferAttribute(p, j).applyMatrix4(link.matrixWorld);
          if (
            new T.Raycaster(origin, new V(0.381, 0.619, 0.743).normalize()).intersectObject(
              target,
              false,
            ).length %
              2 !==
            1
          )
            throw Error("Gear outside " + target.name + " " + j);
          count++;
        }
      if (count < 24) throw Error("Gear ring");
      out.push([link.position.y, "gear", side.y, 0, count]);
    }
  }
  return out;
}
module.exports = inspectJoints;
