// Compound swept cylinders in the Eve frame. X right, Y up, Z aft.
// Include the disc radii even when the animated blades are edge-on.
const eveEnvelope = [
  ["机身", 0, 0, 0, 1.45, 1.8],
  ["机身", 0, 0, -1.6, 1.45, 1.8],
  ["机鼻", 0, 0, -3.3, 1.7, 1.5],
  ["机尾", 0, 0.55, 2.5, 1.1, 1.25],
  ["尾翼", 0, 1, 4, 1.1, 1.5],
];
for (const s of [-1, 1]) {
  const side = s < 0 ? "左" : "右";
  for (const x of [2, 4.5]) {
    eveEnvelope.push([side + "机翼", s * x, 0.75, 0, 1.45, 0.42]);
    for (const z of x === 2 ? [-3.08, 1.14] : [-2.81, 0.85])
      eveEnvelope.push([
        side + "旋翼",
        s * x,
        x === 2 ? 0.67 : 0.97,
        z,
        1.48,
        0.38,
      ]);
  }
  eveEnvelope.push([side + "尾桨", s * 2, 0.5, 3.7, 0.75, 0.8]);
}

// Minimum horizontal distance to a closed polygon along AB. Checking both
// endpoints alone would miss a thin wall crossed between updates.
function sweptDistance(ax, az, bx, bz, points) {
  let best = Infinity,
    inside = false;
  const dx = bx - ax,
    dz = bz - az,
    dd = dx * dx + dz * dz;
  let [u, v] = points.at(-1);
  for (const [x, z] of points) {
    const ex = x - u,
      ez = z - v,
      ee = ex * ex + ez * ez;
    if (!ee) continue;
    if (v > az != z > az && ax < u + ((az - v) * ex) / ez) inside = !inside;
    const cross = dx * ez - dz * ex;
    if (cross) {
      const t = ((u - ax) * ez - (v - az) * ex) / cross,
        k = ((u - ax) * dz - (v - az) * dx) / cross;
      if (t >= 0 && t <= 1 && k >= 0 && k <= 1) return 0;
    }
    const a = clamp(((ax - u) * ex + (az - v) * ez) / ee, 0, 1),
      b = clamp(((bx - u) * ex + (bz - v) * ez) / ee, 0, 1),
      c = dd ? clamp(((x - ax) * dx + (z - az) * dz) / dd, 0, 1) : 0;
    best = Math.min(
      best,
      (ax - u - a * ex) ** 2 + (az - v - a * ez) ** 2,
      (bx - u - b * ex) ** 2 + (bz - v - b * ez) ** 2,
      (x - ax - c * dx) ** 2 + (z - az - c * dz) ** 2,
    );
    u = x;
    v = z;
  }
  return inside ? 0 : Math.sqrt(best);
}

function towerOutline(b, y) {
  const { levels, sides, round } = b.profile;
  const f = clamp((y - b.base) / b.h, 0, 1);
  const i = levels.findIndex(([h], i) => i > 0 && h >= f);
  const [lo, r] = levels[i - 1],
    [hi, R] = levels[i];
  const radius = r + ((R - r) * (f - lo)) / (hi - lo) + (round ? 0.5 : 1.75);
  return Array.from({ length: sides }, (_, n) => {
    const a = (n * 2 * Math.PI) / sides;
    return [b.x + Math.sin(a) * radius, b.z + Math.cos(a) * radius];
  });
}

function buildingField(buildings) {
  const cells = new Map(),
    bin = (x) => Math.floor(x / 128);
  for (const b of buildings) {
    const x = b.points.map((p) => p[0]),
      z = b.points.map((p) => p[1]);
    b.top = b.base + b.h;
    b.x0 = b.profile ? b.x - 48 : Math.min(...x);
    b.x1 = b.profile ? b.x + 48 : Math.max(...x);
    b.z0 = b.profile ? b.z - 48 : Math.min(...z);
    b.z1 = b.profile ? b.z + 48 : Math.max(...z);
    for (let i = bin(b.x0); i <= bin(b.x1); i++)
      for (let j = bin(b.z0); j <= bin(b.z1); j++) {
        const id = i * 4096 + j;
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(b);
      }
  }
  const parts = eveEnvelope.map(([name, x, y, z, r, h]) => ({
    name,
    local: new T.Vector3(x, y, z),
    r,
    h,
    a: new T.Vector3(),
    b: new T.Vector3(),
  }));
  const candidates = new Set();
  return function scan(from, to, rot, nextRot = rot, range = 40) {
    const low = Math.min(from.y, to.y) - 3,
      x0 = Math.min(from.x, to.x) - 7,
      x1 = Math.max(from.x, to.x) + 7,
      z0 = Math.min(from.z, to.z) - 7,
      z1 = Math.max(from.z, to.z) + 7;
    candidates.clear();
    for (let i = bin(x0 - range); i <= bin(x1 + range); i++)
      for (let j = bin(z0 - range); j <= bin(z1 + range); j++) {
        const list = cells.get(i * 4096 + j);
        if (list)
          for (const b of list) if (b.top >= low - range) candidates.add(b);
      }
    for (const p of parts) {
      p.a.copy(p.local).applyQuaternion(rot).add(from);
      p.b.copy(p.local).applyQuaternion(nextRot).add(to);
    }
    let gap = range;
    for (const wall of candidates) {
      if (
        wall.top < low - gap ||
        wall.x1 < x0 - gap ||
        wall.x0 > x1 + gap ||
        wall.z1 < z0 - gap ||
        wall.z0 > z1 + gap
      )
        continue;
      const polygon = wall.profile ? towerOutline(wall, low) : wall.points;
      for (const { a, b, name, r, h } of parts) {
        const vertical = Math.max(0, Math.min(a.y, b.y) - h - wall.top);
        if (vertical > gap) continue;
        // Clip the sweep against the roof plane before testing contact.
        let ax = a.x,
          az = a.z,
          bx = b.x,
          bz = b.z;
        if (!vertical && Math.max(a.y, b.y) > wall.top + h) {
          const f = (wall.top + h - a.y) / (b.y - a.y);
          const x = ax + (bx - ax) * f,
            z = az + (bz - az) * f;
          if (a.y > b.y) {
            ax = x;
            az = z;
          } else {
            bx = x;
            bz = z;
          }
        }
        const side = sweptDistance(ax, az, bx, bz, polygon) - r;
        if (side <= 0 && !vertical)
          return { gap: 0, hit: name, roof: wall.top };
        gap = Math.min(gap, Math.hypot(Math.max(0, side), vertical));
      }
    }
    return { gap };
  };
}
let futianField;
function routeField() {
  if (!futianField) {
    const blocks = [];
    for (let i = 1; i <= 3; i++)
      for (let j = -1; j <= 1; j++) blocks.push(...city.buildingData(i, j));
    futianField = buildingField(blocks);
  }
  return futianField;
}
