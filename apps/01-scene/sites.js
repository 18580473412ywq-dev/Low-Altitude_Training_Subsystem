// 01 only. The aircraft origin is 1.79 m above its skids.
const sites = [
  { id: "H01", name: "起降场", pad: pads[0], radius: 26 },
  { id: "H02", name: "起降场", pad: pads[1], radius: 26 },
];
if (urban) {
  for (const [id, name, x, y, z, radius] of [
    ["H03", "福田楼顶", 5203.25, 289, 1690.75, 19],
    ["H04", "海上固定平台", -4300, 16, 4000, 16],
    ["H05", "静止船舶", -3770, 8, 4630, 13],
  ]) {
    const pad = new T.Vector3(x, y + 1.79, z);
    pads.push(pad);
    sites.push({
      id,
      name,
      pad,
      radius,
      elevated: true,
      rooftop: id === "H03",
    });
  }
}
flightDeck.sites = sites;
for (const s of sites) {
  s.surface = s.pad.y - 1.79;
  s.safe = s.radius - 9;
  if (s.elevated) buildSite(s);
}
function siteHazard(site) {
  if (!site?.elevated) return "";
  const dx = pos.x - site.pad.x,
    dz = pos.z - site.pad.z,
    h = pos.y - site.pad.y;
  if (h < 5 && Math.hypot(dx - site.sockX, dz - site.sockZ) < 7)
    return "过于接近风向袋";
  if (site.rooftop) {
    const rotation = new T.Quaternion().setFromEuler(
      new T.Euler(nose, -yaw, bank, "YXZ"),
    );
    const hit = routeField()(pos, pos, rotation, rotation, 0).hit;
    if (hit) return hit + "碰撞建筑";
  }
  if (site.id === "H05" && Math.abs(dx) < 19 && dz < -20 && dz > -57 && h < 17)
    return "过于接近船桥";
  if (site.id === "H04" && dx > 16 && dx < 40 && Math.abs(dz) < 19 && h < 10)
    return "过于接近平台设备";
  return "";
}

// Local origin at deck centre. Batch structural details to keep the offshore
// installations inexpensive even when both are visible from Shenzhen Bay.
function buildSite(site) {
  const { pad, surface, radius: r, id } = site;
  const root = new T.Group();
  root.name = id;
  root.position.set(pad.x, surface, pad.z);
  scene.add(root);
  const steel = 0x475965,
    white = 0xf1f4ef,
    navy = 0x18394f,
    saffron = 0xffb62c,
    orange = 0xf35929,
    glass = 0x184463;
  const cylinder = new T.CylinderGeometry(1, 1, 1, 20),
    parts = new Map(),
    light = new T.MeshBasicMaterial();
  function add(geo, color, x, y, z, w, h, d, rotation, glow = false) {
    const key = geo.id + ":" + glow;
    if (!parts.has(key)) parts.set(key, { geo, glow, items: [] });
    const o = new T.Object3D();
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    if (rotation) o.quaternion.copy(rotation);
    o.updateMatrix();
    parts.get(key).items.push([o.matrix, new T.Color(color)]);
  }
  const slab = (c, x, y, z, w, h, d) => add(cube, c, x, y, z, w, h, d);
  const pole = (c, x, y, z, a, h, glow) =>
    add(cylinder, c, x, y, z, a, h, a, null, glow);
  function beam(c, a, b, w) {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a));
    const mid = new T.Vector3(...a).addScaledVector(v, 0.5);
    const len = v.length();
    add(
      cylinder,
      c,
      mid.x,
      mid.y,
      mid.z,
      w,
      len,
      w,
      new T.Quaternion().setFromUnitVectors(up, v.normalize()),
    );
  }
  function rail(x, z, u, v, y) {
    const n = Math.ceil(Math.hypot(x - u, z - v) / 2.6);
    for (let i = 0; i <= n; i++)
      pole(
        white,
        x + ((u - x) * i) / n,
        y + 0.55,
        z + ((v - z) * i) / n,
        0.052,
        1.1,
      );
    for (const h of [0.52, 1.1])
      beam(h === 1.1 ? saffron : white, [x, y + h, z], [u, y + h, v], 0.058);
  }
  function cabin(x, y, z, w, h, d) {
    slab(white, x, y + h / 2, z, w, h, d);
    slab(steel, x, y + h + 0.14, z, w + 0.6, 0.28, d + 0.65);
    for (const s of [-1, 1]) {
      slab(
        glass,
        x,
        y + h * 0.66,
        z + s * (d / 2 + 0.03),
        w - 0.8,
        h * 0.4,
        0.08,
      );
      slab(
        glass,
        x + s * (w / 2 + 0.03),
        y + h * 0.66,
        z,
        0.08,
        h * 0.4,
        d - 0.8,
      );
      for (let i = 1; i < w / 2; i++)
        slab(
          white,
          x - w / 2 + i * 2,
          y + h * 0.66,
          z + s * (d / 2 + 0.1),
          0.13,
          h * 0.43,
          0.14,
        );
      for (let i = 1; i < d / 2; i++)
        slab(
          white,
          x + s * (w / 2 + 0.1),
          y + h * 0.66,
          z - d / 2 + i * 2,
          0.14,
          h * 0.43,
          0.13,
        );
    }
  }
  function mast(x, y, z) {
    pole(white, x, y + 4.5, z, 0.17, 9);
    pole(orange, x, y + 8, z, 0.18, 2);
    pole(0xff3322, x, y + 9.12, z, 0.21, 0.22, true);
    for (let i = 0; i < 3; i++) {
      const w = 3.2 - i * 0.7;
      slab(white, x, y + 2 + i * 2, z, 2 * w, 0.17, 0.24);
      for (const s of [-1, 1])
        pole(steel, x + s * w, y + 2.65 + i * 2, z, 0.045, 1.4);
    }
    slab(white, x, y + 6.5, z, 3.4, 0.45, 0.42);
  }
  // Anti-slip coating, panel seams, alignment marks and perimeter chevrons.
  const paint = texture(1536, 1536, (c) => {
    c.scale(1.5, 1.5);
    c.translate(512, 512);
    c.fillStyle =
      id === "H03" ? "#364f60" : id === "H04" ? "#196254" : "#20656a";
    c.fillRect(-512, -512, 1024, 1024);
    for (let i = -512; i < 512; i += 32) {
      c.fillStyle = "#12283955";
      c.fillRect(-512, i, 1024, 1.5);
      c.fillStyle = "#c8fcff24";
      c.fillRect(-512, i + 2, 1024, 1);
      for (let j = -480; j < 512; j += 128) {
        c.fillStyle = "#08242c66";
        c.fillRect(j, i + 6, 2, 2);
      }
    }
    function circle(radius, color, width) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.arc(0, 0, radius, 0, 2 * Math.PI);
      c.stroke();
    }
    circle(496, "#101d27", 32);
    c.save();
    for (let i = 0; i < 96; i++) {
      c.rotate(Math.PI / 48);
      c.fillStyle = "#ffbf28";
      c.beginPath();
      c.moveTo(478, 0);
      c.lineTo(512, 10);
      c.lineTo(512, 26);
      c.lineTo(478, 16);
      c.fill();
    }
    c.restore();
    circle(458, "#f6fcff", 12);
    circle(310, "#ffd444", 19);
    c.fillStyle = "#fff";
    c.textAlign = "center";
    for (let i = 0; i < 36; i++) {
      c.rotate(Math.PI / 18);
      c.fillRect(-4, 425, 8, 26);
    }
    for (const s of [-1, 1]) c.fillRect(s * 96 - 29, -145, 58, 290);
    c.fillRect(-100, -27, 200, 54);
    c.font = "bold 62px Arial";
    c.fillText(id, 0, 402);
    c.font = "bold 31px Arial";
    c.fillText("D " + 2 * r, 0, -364);
    for (const s of [-1, 1]) {
      c.fillStyle = "#ffc638";
      c.fillRect(s * 379 - 34, -5, 68, 10);
      c.fillRect(s * 379 - 5, -26, 10, 52);
    }
  });
  const face = new T.Mesh(
    new T.CircleGeometry(r, 96),
    new T.MeshLambertMaterial({ map: paint }),
  );
  face.rotation.x = -Math.PI / 2;
  face.receiveShadow = true;
  root.add(face);
  pole(steel, 0, -0.51, 0, r + 0.02, 1);
  pole(saffron, 0, -0.34, 0, r + 0.07, 0.26);
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16,
      x = Math.sin(a),
      z = Math.cos(a);
    pole(0x46ffcb, x * (r - 0.55), 0.05, z * (r - 0.55), 0.125, 0.1, true);
    beam(steel, [x * (r - 3), -2.9, z * (r - 3)], [x * r, -0.92, z * r], 0.12);
  }
  if (id === "H03") {
    // Local building footprint at (5203.25,1690.75), flat roof at 286 m.
    pole(steel, 0, -2, 0, r - 3, 2.04);
    for (const s of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        slab(0xbcc8ce, s * 20, -2.3, i * 3, 2.5, 1.38, 2.75);
        pole(steel, s * 20, -1.59, i * 3, 0.99, 0.14);
        for (let k = -3; k <= 3; k++)
          slab(0x8194a0, s * 20 + 0.23 * k, -1.51, i * 3, 0.075, 0.05, 1.6);
      }
      for (const j of [-1, 1]) {
        pole(steel, s * 15, -1.15, j * 15, 0.1, 3.7);
        pole(0xff3c15, s * 15, 0.8, j * 15, 0.2, 0.24, true);
      }
    }
    cabin(0, -3, -20.8, 10, 3.6, 3.1);
    slab(steel, 0, -0.28, -19.4, 4, 0.45, 2.6);
  } else if (id === "H04") {
    slab(navy, 7, -3.55, 0, 49, 2, 35);
    slab(saffron, 7, -2.64, 0, 49.1, 0.4, 35.1);
    for (const s of [-1, 1]) {
      rail(-17.4, s * 17.3, 31, s * 17.3, -2.45);
      rail(s === 1 ? 31 : -17.4, -17, s === 1 ? 31 : -17.4, 17, -2.45);
      for (const x of [-13, 7, 27]) {
        pole(saffron, x, -11, s * 13, 1.4, 16);
        pole(steel, x, -15, s * 13, 1.48, 3.5);
        if (x === 27) continue;
        for (const t of [-1, 1])
          beam(
            saffron,
            [x, -10 + t * 5, s * 13],
            [x + 20, -10 - t * 5, s * 13],
            0.42,
          );
      }
      for (let i = 0; i < 12; i++)
        slab(steel, 19 + i * 0.42, -0.17 - i * 0.2, s * 1.9, 0.46, 0.2, 3.7);
    }
    slab(steel, 18, -0.24, 0, 5, 0.42, 7.5);
    cabin(26, -2.5, 0, 8, 5.8, 15);
    mast(27, 3.55, -4);
    for (let j = 0; j < 3; j++) pole(white, 25, 4, 1 + 2 * j, 0.85, 1.35);
    for (const z of [-12, 12]) slab(orange, 24, -0.95, z, 10, 3, 3.5);
  } else {
    // Stationary offshore support ship. Tapered bow to the north, aft landing deck.
    const outline = new T.Shape();
    outline.moveTo(-12, 17);
    outline.lineTo(12, 17);
    outline.lineTo(15, 10);
    outline.lineTo(15, -50);
    outline.quadraticCurveTo(14, -66, 0, -78);
    outline.quadraticCurveTo(-14, -66, -15, -50);
    outline.lineTo(-15, 10);
    outline.closePath();
    for (const [y, h, color] of [
      [-9, 2.4, 0xb43322],
      [-6.6, 4.15, navy],
      [-2.45, 0.45, orange],
      [-2, 0.25, 0x68818b],
    ]) {
      const g = new T.ExtrudeGeometry(outline, {
        depth: h,
        bevelEnabled: false,
      });
      g.rotateX(-Math.PI / 2);
      g.scale(1, 1, -1);
      const body = new T.Mesh(
        g,
        new T.MeshLambertMaterial({ color, side: T.DoubleSide }),
      );
      body.position.y = y;
      body.receiveShadow = true;
      root.add(body);
    }
    for (const s of [-1, 1]) {
      rail(s * 14.6, 10, s * 14.6, -51, -1.75);
      rail(s * 14.6, -51, s * 10, -64, -1.75);
      rail(s * 10, -64, 0, -77, -1.75);
      for (let i = 0; i < 20; i++)
        slab(0x9db6ba, s * 15, -3.45, 6 - 2.8 * i, 0.1, 0.65, 1.1);
      for (let i = 0; i < 4; i++) {
        slab(orange, s * 12, -0.15, -26 - 6 * i, 2.8, 2.7, 5);
        slab(white, s * 12, 1.28, -26 - 6 * i, 2.25, 0.3, 4);
      }
      pole(steel, s * 7, 0, -57, 1.4, 3.5);
      pole(0xeeeeee, s * 6, 11, -42, 1, 2);
      pole(0x192939, s * 6, 12, -42, 1.06, 0.6);
      for (let j = 0; j < 3; j++)
        rail(s * 10.6, -26, s * 10.6, -47, 1.5 + j * 3.4);
    }
    rail(-12, 16.7, 12, 16.7, -1.75);
    for (let j = 0; j < 3; j++) {
      cabin(0, -1.75 + j * 3.4, -36, 19, 3.2, 20);
      slab(white, 0, 1.45 + j * 3.4, -36, 22, 0.27, 21);
    }
    cabin(0, 8.55, -33, 24, 3.4, 10);
    mast(0, 12.3, -33);
    for (const x of [-8, 8]) {
      pole(white, x, 13, -33, 1.06, 1.6);
      add(new T.SphereGeometry(1, 16, 12), white, x, 14, -33, 1.26, 1.26, 1.26);
    }
    for (const x of [-6, 0, 6]) slab(orange, x, -0.32, -19, 4, 2.85, 7);
  }
  // A wind indicator uses the same wind vector as precipitation and dynamics.
  const sx = id === "H04" ? 18 : -r - 1,
    sz = id === "H05" ? -12 : -10;
  site.sockX = sx;
  site.sockZ = sz;
  pole(white, sx, 1, sz, 0.08, 7.8);
  const sock = [];
  for (let j = 0; j < 6; j++) {
    const flag = new T.Mesh(
      new T.CylinderGeometry(0.45 - j * 0.045, 0.405 - j * 0.045, 0.85, 12),
      new T.MeshLambertMaterial({ color: j % 2 ? white : orange }),
    );
    flag.userData.pole = new T.Vector3(pad.x + sx, surface + 4.75, pad.z + sz);
    flag.userData.axis = new T.Vector3();
    scene.add(flag);
    sock.push(flag);
  }
  windSocks.push(sock);
  for (const { geo, glow, items } of parts.values()) {
    const mesh = new T.InstancedMesh(geo, glow ? light : plain, items.length);
    items.forEach(([m, color], i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = !glow;
    root.add(mesh);
  }
}
