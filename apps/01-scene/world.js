const urban = !new URLSearchParams(location.search).has("bay");
const T = THREE,
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(60, 1, 0.6, 11000);
const renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
onresize = () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
};
onresize();
const sun = new T.DirectionalLight(0xfff1d5, 2),
  ambient = new T.HemisphereLight(0xe5f6ff, 0xdce0da, 1.6);
sun.position.set(1000, 1150, 630);
scene.add(sun, ambient);
renderer.shadowMap.enabled = !urban;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -1850,
  right: 1850,
  top: 1750,
  bottom: -1750,
  far: 4500,
});
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
scene.fog = new T.FogExp2(0xd1e8ee, 0.0003);
const sky = new T.Mesh(
  new T.SphereGeometry(8500, 48, 32),
  new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: {
      horizon: { value: scene.fog.color },
      zenith: { value: new T.Color() },
    },
    vertexShader:
      "varying float h;void main(){h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform vec3 horizon,zenith;varying float h;
void main(){gl_FragColor=vec4(mix(horizon,zenith,pow(clamp(h*1.65,0.,1.),.55)),1.);
#include <colorspace_fragment>
}`,
  }),
);
scene.add(sky);
let seed = 87;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function texture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d", { willReadFrequently: urban }));
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
const windows = texture(128, 256, (c) => {
  c.fillStyle = "#ccd7df";
  c.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 128; i += 16)
    for (let j = 0; j < 256; j += 12) {
      c.fillStyle =
        rand() < 0.15 ? "#ffefbd" : rand() < 0.5 ? "#507089" : "#7095ae";
      c.fillRect(i, j, 14, 9);
    }
});
const wall = new T.MeshLambertMaterial({
  map: windows,
  emissiveMap: windows,
  emissive: 0xffffff,
});
const plain = new T.MeshLambertMaterial(),
  lit = new T.MeshBasicMaterial();
const cube = new T.BoxGeometry(),
  leaf = new T.DodecahedronGeometry(),
  batches = new Map();
function box(x, y, z, w, h, d, color, material = plain, angle = 0, geo = cube) {
  const key = material.id + "-" + geo.id;
  if (!batches.has(key)) batches.set(key, { material, geo, items: [] });
  const obj = new T.Object3D();
  obj.position.set(x, y + h / 2, z);
  obj.scale.set(w, h, d);
  obj.rotation.z = angle;
  obj.updateMatrix();
  batches.get(key).items.push([obj.matrix, new T.Color(color)]);
}
// Two vertical landing pads and supporting infrastructure
const turf = texture(512, 512, (c) => {
  c.fillStyle = "#80a35e";
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 10; i += 2) {
    c.fillStyle = "#365c3121";
    c.fillRect(i * 51, 0, 51, 512);
  }
  let noise = 197;
  for (let i = 0; i < 35000; i++) {
    noise = (noise * 16807) % 2147483647;
    c.fillStyle = i % 2 ? "#fbffc733" : "#133b2733";
    c.fillRect(noise % 512, Math.floor(noise / 512) % 512, 3, 3);
  }
});
turf.repeat.set(14, 24);
if (!urban) {
  box(
    -1660,
    -9,
    -500,
    3900,
    9,
    6800,
    0xffffff,
    new T.MeshLambertMaterial({ map: turf }),
  );
}
const padHeight = 0.6,
  touch = padHeight + 1.79;
const pads = urban
  ? [new T.Vector3(-4950, touch, 4500), new T.Vector3(-4950, touch, 3750)]
  : [new T.Vector3(0, touch, 260), new T.Vector3(0, touch, -300)];
const target = pads[1].clone().setY(30);
if (!urban) {
  box(284, 0, -500, 12, 1, 6800, 0xdedac6);
  box(255, 0, -500, 20, 0.3, 6800, 0x48525d);
  box(-104, 0, 0, 16, 0.22, 1430, 0x515864);
  for (let z = -700; z < 700; z += 15)
    box(-104, 0.22, z, 0.4, 0.04, 7, 0xf6edc0);
}
function platform(p, i) {
  const deck = new T.Mesh(
    new T.CylinderGeometry(26, 27, padHeight, 80),
    new T.MeshLambertMaterial({ color: 0x909eab }),
  );
  deck.position.set(p.x, padHeight / 2, p.z);
  scene.add(deck);
  const paint = texture(1024, 1024, (c) => {
    c.fillStyle = "#254e50";
    c.fillRect(0, 0, 1024, 1024);
    c.strokeStyle = "#426160";
    c.lineWidth = 2;
    for (let a = 0; a < 1024; a += 64) {
      c.strokeRect(a, 0, 64, 1024);
      c.strokeRect(0, a, 1024, 64);
    }
    c.translate(512, 512);
    for (const [r, w, color] of [
      [485, 14, "white"],
      [382, 17, "#ffd552"],
      [260, 8, "white"],
    ]) {
      c.lineWidth = w;
      c.strokeStyle = color;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = "white";
    c.fillRect(-146, -180, 76, 360);
    c.fillRect(70, -180, 76, 360);
    c.fillRect(-100, -36, 200, 72);
    c.font = "bold 64px Arial";
    c.textAlign = "center";
    c.fillText("H 0" + (i + 1), 0, 340);
    for (let a = 0; a < 12; a++) {
      c.rotate(Math.PI / 6);
      c.fillRect(-8, -480, 16, 42);
    }
  });
  const face = new T.Mesh(
    new T.CircleGeometry(25, 96),
    new T.MeshLambertMaterial({ map: paint }),
  );
  face.rotation.x = -Math.PI / 2;
  face.position.set(p.x, padHeight + 0.012, p.z);
  scene.add(face);

  if (urban) {
    // Fictional floating vertiports, including a shore-facing access pier.
    box(p.x - 31, 0, p.z, 139, 0.22, 79, 0x858f97);
    for (const sign of [-1, 1]) {
      box(p.x - 31, 0.24, p.z + sign * 38, 138, 0.35, 0.8, 0xfbe7ad);
      box(p.x + sign * 36, 0.2, p.z - 34, 5, 0.3, 5, 0x667987);
      box(p.x - 81, 0.24, p.z + sign * 19, 19, 5, 12, 0xc2d1d7);
      box(p.x - 81, 5.22, p.z + sign * 19, 20, 1, 13, 0x23667f);
      box(p.x - 71.4, 1.7, p.z + sign * 19, 0.3, 2.15, 11, 0x31627c);
    }
    box(p.x - 130, 0.06, p.z, 92, 0.26, 8, 0xbebcb3);
    for (let k = 0; k < 10; k++)
      box(p.x - 65 + 6 * k, 0.24, p.z, 3, 0.03, 0.45, 0xffdd72);
  }
  // Striped windsock and light poles.
  box(p.x - 29, 0, p.z - 23, 0.2, 9, 0.2, 0xdddbcd);
  for (let j = 0; j < 6; j++) {
    const flag = new T.Mesh(
      new T.CylinderGeometry(0.63 - j * 0.062, 0.57 - j * 0.062, 0.85, 16),
      new T.MeshLambertMaterial({ color: j % 2 ? 0xfaf3eb : 0xff5020 }),
    );
    flag.position.set(p.x - 29 - j * 0.81, 8.55 - j * 0.17, p.z - 23);
    flag.rotation.z = -1.78;
    scene.add(flag);
  }
  box(p.x - 52, 0, p.z, 110, 0.21, 65, 0x939ea4);
  for (let a = 0; a < 24; a++) {
    let t = (a * Math.PI) / 12;
    box(
      p.x + 25.5 * Math.sin(t),
      0.6,
      p.z + 25.5 * Math.cos(t),
      0.48,
      0.24,
      0.48,
      0x65ffbc,
      lit,
    );
  }
  for (let side of [-1, 1]) {
    box(p.x + side * 36, 0, p.z - 34, 0.3, 6, 0.3, 0xe6eaed);
    box(p.x + side * 36, 6, p.z - 34, 1.8, 0.36, 0.8, 0xfff7dc, lit);
  }
}
pads.forEach(platform);
if (!urban) {
  for (let z = -700; z < 740; z += 12) {
    box(255, 0.3, z, 0.35, 0.03, 6, 0xf6edc0);
    box(275, 0, z, 0.18, 4, 0.18, 0x415266);
    box(274.6, 4, z, 1, 0.2, 0.5, 0xffdd91, lit);
  }
  for (let z = -710; z < 750; z += 100) {
    box(40, 0, z, 2, 0.08, 100, 0xe6d4ba);
    for (let j = 0; j < 6; j++) tree(48, z + 12 * j - 40);
  }
  for (let z = -720; z < 750; z += 100) {
    if (pads.some((p) => Math.abs(p.z - z) < 95)) continue;
    for (let s of [-1, 1])
      for (let i = 0; i < 9; i++)
        tree(s * (30 + rand() * 42), z + rand() * 80 - 40);
  }
  for (let z = -440; z <= 550; z += 110) {
    box(-196, 0, z, 140, 0.28, 105, 0x969fa0);
    box(-210, 0, z, 75, 17, 66, 0xd8dcd6);
    box(-210, 17, z, 78, 2, 70, 0x7999ac);

    for (let j = -3; j <= 3; j++) {
      box(-171, 7, z + 7 * j, 1.5, 14, 0.6, 0xa9bec7);
      box(-206, 19, z + 8 * j, 56, 0.4, 6, 0x334c64);
    }
    for (const side of [-1, 1]) {
      box(-211, 11, z + side * 33, 60, 4, 0.55, 0x4698ac);
      box(-160, 0, z + side * 36, 3, 2, 7, 0xe3be57);
      box(-160, 2, z + side * 36, 2.9, 1.5, 4, 0x4f6573);
    }
    box(-172, 0, z, 1, 13, 55, 0x3f5769);
  }
  box(113, 0, -180, 14, 48, 14, 0xe5e6e1);
  box(113, 0, -180, 24, 6, 25, 0x8b9aa5);
  for (let i = 0; i < 6; i++)
    box(113, 9 + 6 * i, -180, 14.5, 2, 14.5, 0x3b6778);
  box(113, 46, -180, 26, 1.2, 26, 0xf0e9db);
  for (let j = -2; j <= 2; j++) {
    box(113 + j * 4, 47, -180, 0.41, 8, 24.4, 0xbcbaae);
    box(113, 47, -180 + j * 4, 24.4, 8, 0.41, 0xbcbaae);
  }
  box(113, 70, -180, 1.3, 1.3, 1.3, 0xff3c22, lit);

  box(113, 47, -180, 24, 8, 24, 0x254965);
  box(113, 55, -180, 26, 2, 26, 0xffffff);
  box(113, 57, -180, 1, 13, 1, 0xff6849);
  function tree(x, z) {
    const h = 4 + rand() * 8;
    box(x, 0, z, 1, h * 0.65, 1, 0x715942);
    box(
      x,
      h * 0.25,
      z,
      h * 0.41,
      h * 0.55,
      h * 0.41,
      rand() < 0.5 ? 0x316d49 : 0x589345,
      plain,
      0,
      leaf,
    );
  }
  for (let i = 0; i < 450; i++) {
    tree(154 + rand() * 76, rand() * 2600 - 1300);
    tree(-275 - rand() * 20, rand() * 2000 - 1000);
  }
  // Waterfront offices and mixed-use blocks
}
const facade = texture(256, 512, (c) => {
  c.fillStyle = "#3d637c";
  c.fillRect(0, 0, 256, 512);
  for (let j = 0; j < 512; j += 16)
    for (let i = 0; i < 256; i += 16) {
      c.fillStyle = ["#578aa6", "#78a2bc", "#88bed1", "#94b7cc", "#c2d6dd"][
        ((i * j) / 256 + i / 16 + j / 16) % 5 | 0
      ];
      c.fillRect(i + 1, j, 14, 12);
    }
});
const tower = new T.MeshLambertMaterial({
  map: facade,
  emissiveMap: facade,
  emissive: 0xa0c9ef,
});
if (!urban) {
  function highrise(x, z, h, r) {
    const core = new T.Mesh(new T.CylinderGeometry(r * 0.72, r, h, 12), tower);
    core.position.set(x, h / 2, z);
    core.castShadow = true;
    scene.add(core);
    for (let j = 0; j < 6; j++) {
      const crown = new T.Mesh(
        new T.CylinderGeometry(
          r * (1.02 - 0.056 * j),
          r * (1.02 - 0.056 * j),
          2,
          12,
        ),
        plain,
      );
      crown.position.set(x, (h * j) / 5, z);
      scene.add(crown);
    }
    box(x, h, z, 1, 24, 1, 0xc3d7fa);
    box(x, h + 24, z, 2, 1.6, 2, 0xff3b38, lit);
  }
  highrise(-375, -262, 198, 30);
  highrise(-375, -448, 142, 29);
  highrise(-588, -628, 232, 37);
  highrise(-519, -645, 166, 28);
  // City blocks
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 28; j++) {
      let x = 186 - 186 * i,
        z = 1600 - 186 * j;
      if (x > -300 && Math.abs(z) < 940) continue;
      box(x, 0, z, 186, 0.26, 186, 0x515c65);
      box(x, 0.26, z, 157, 0.3, 157, 0xb2b6ac);
      box(x, 0.28, z + 86, 186, 0.05, 0.65, 0xffda8c);
      box(x + 86, 0.28, z, 0.65, 0.05, 186, 0xffda8c);
      for (let k = -70; k <= 70; k += 35) {
        box(x + k, 0.3, z + 93, 14, 0.05, 0.65, 0xffffff);
        box(x + 93, 0.3, z + k, 0.65, 0.05, 14, 0xffffff);
      }
      if ((i === 3 && [10, 11, 12].includes(j)) || (i === 4 && j === 12)) {
        box(x, 0.57, z, 144, 0.2, 144, 0x638967);
        for (let t = -60; t < 70; t += 20) {
          tree(x + t, z + 64);
          tree(x - 68, z + t);
        }
        continue;
      }
      if (i < 7 && Math.abs(z) < 1200) {
        for (let d = -6; d <= 6; d++) {
          box(x + 73, 0.33, z + 93 + d * 1.7, 6, 0.05, 0.85, 0xf5f6ed);
          box(x + 93 + d * 1.7, 0.33, z + 73, 0.85, 0.05, 6, 0xf5f6ed);
        }
        for (let k = -2; k <= 2; k++) {
          const cx = x + k * 31 + i * 2;
          box(
            cx,
            0.35,
            z + 82,
            5,
            1.1,
            2.2,
            [0x334154, 0xc97745, 0xe9ecdc][(k + 2 + j) % 3],
          );
          box(cx, 1.45, z + 82, 3, 0.68, 2, 0x32465a);
        }
      }
      if (rand() < 0.16) {
        box(x, 0.56, z, 154, 0.1, 154, 0x66984f);
        for (let k = 0; k < 32; k++)
          tree(x + rand() * 140 - 70, z + rand() * 140 - 70);
        continue;
      }
      for (let a of [-42, 42])
        for (let b of [-42, 42]) {
          const w = 32 + rand() * 28,
            d = 28 + rand() * 30,
            h =
              14 +
              rand() ** 2 *
                (55 +
                  230 * Math.exp(-((x + 640) ** 2 + (z + 1190) ** 2) / 320000));
          box(
            x + a,
            0,
            z + b,
            w,
            h,
            d,
            [0x9fc6dd, 0xfffdf3, 0xecd5bd, 0xb4c5cc][Math.floor(rand() * 4)],
            h > 68 || i % 4 === 0 ? tower : wall,
          );
          box(x + a, h, z + b, w + 1, 2, d + 1, 0xd8dad4);
          box(x + a, h + 2, z + b, w * 0.4, h * 0.06, d * 0.48, 0xa7b5ba);
          if (i < 9 && Math.abs(z) < 1500) {
            box(x + a, 0.6, z + b, w + 5, 4, d + 5, 0x77858c);
            for (let k = 1; k < 4; k++)
              box(
                x + a + w * 0.33,
                h + 2,
                z + b + (k - 2) * 5,
                5,
                2,
                4,
                0x68777f,
              );
            if (h > 62) {
              for (const side of [-1, 1])
                box(
                  x + a + side * w * 0.48,
                  0,
                  z + b,
                  w * 0.06,
                  h,
                  d + 1,
                  0xe7efec,
                );
              for (let level = 16; level < h; level += 16)
                box(x + a, level, z + b, w + 1, 0.8, d + 1, 0xc1ced2);
            } else if (i % 2 === 1)
              box(
                x + a,
                h + 2,
                z + b - d * 0.24,
                w * 0.78,
                0.25,
                d * 0.28,
                0x285578,
              );
          }
          if (h > 170) box(x + a, h * 1.06, z + b, 1, 38, 1, 0xe5eaef);
        }
      for (let k = -63; k <= 63; k += 21) tree(x + 74, z + k);
    }
}
// Sea, islands and cable bridge
const waterTex = texture(512, 512, (c) => {
  c.fillStyle = "#208ea9";
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    c.fillStyle = rand() < 0.5 ? "#e1ffff39" : "#00476838";
    c.fillRect(rand() * 512, rand() * 512, rand() * 19, 1 + rand() * 2);
  }
});
waterTex.repeat.set(50, 120);
const water = new T.Mesh(
  new T.PlaneGeometry(16000, 16000),
  new T.MeshLambertMaterial({ map: waterTex }),
);
water.rotation.x = -Math.PI / 2;
water.position.y = -3;
if (!urban) scene.add(water);
// Layered ridges and a low island chain
function ridge(x, z, width, depth, height) {
  const g = new T.PlaneGeometry(width, depth, 160, 32);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position,
    phase = rand() * 10;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = p.getZ(i);
    const envelope =
      Math.cos((Math.PI * v) / depth) * Math.cos((Math.PI * u) / width);
    const profile =
      0.72 +
      0.21 * Math.sin(u / 340 + phase) +
      0.1 * Math.cos(u / 103 + v / 165) +
      0.07 * Math.sin(u / 52 + v / 61) +
      rand() * 0.06;
    p.setY(i, height * envelope * profile - 12);
  }
  g.computeVertexNormals();
  const hill = new T.Mesh(
    g,
    new T.MeshLambertMaterial({ color: 0x426f61, flatShading: true }),
  );
  hill.position.set(x, 0, z);
  scene.add(hill);
}
if (!urban) {
  ridge(0, -5150, 14000, 2500, 930);
  ridge(0, -3960, 12000, 1550, 525);
  ridge(2900, -1920, 3200, 1450, 275);
  ridge(3300, 420, 2400, 2600, 420);
  box(1570, 24, -995, 2600, 5, 32, 0x99a5ab);
  for (let x = 310; x < 2800; x += 130) box(x, -4, -995, 9, 28, 19, 0xced4da);
  for (let x of [700, 1120])
    for (let z of [-1010, -980]) {
      box(x, -4, z, 10, 152, 6, 0xf0eee2);
      for (let dx = -190; dx <= 190; dx += 19)
        if (dx)
          box(
            x + dx / 2,
            84 - Math.hypot(110, dx) / 2,
            z,
            1.2,
            Math.hypot(110, dx),
            1.2,
            0xffffff,
            plain,
            Math.atan2(dx, 110),
          );
    }
  for (let i = 0; i < 26; i++) {
    let x = 340 + rand() * 1030,
      z = rand() * 2600 - 1700;
    box(x, -3, z, 14, 5, 58, 0x344662);
    box(x, 2, z + 15, 12, 8, 17, 0xffffff);
    box(x, 2, z - 10, 11, 4, 30, 0xde7140);
  }
}
for (const { material, geo, items } of batches.values()) {
  const m = new T.InstancedMesh(geo, material, items.length);
  items.forEach(([matrix, color], i) => {
    m.setMatrixAt(i, matrix);
    m.setColorAt(i, color);
  });
  m.receiveShadow = true;
  m.castShadow = material === wall || geo === leaf;
  scene.add(m);
}

const ring = new T.Mesh(
  new T.RingGeometry(27, 28, 80),
  new T.MeshBasicMaterial({ color: 0x11ffff, side: T.DoubleSide }),
);
ring.rotation.x = -Math.PI / 2;
ring.position.set(target.x, 0.7, target.z);
scene.add(ring);
const drops = new T.BufferGeometry(),
  coords = new Float32Array(4500);
for (let i = 0; i < coords.length; i++) coords[i] = rand() * 110 - 55;
drops.setAttribute("position", new T.BufferAttribute(coords, 3));
function particleShape(rain) {
  return texture(32, 32, (c) => {
    c.fillStyle = "white";
    c.beginPath();
    c.ellipse(16, 16, rain ? 2 : 12, 15, rain ? 0.13 : 0, 0, Math.PI * 2);
    c.fill();
  });
}
const rainMap = particleShape(true),
  snowMap = particleShape(false);
const precipitation = new T.Points(
  drops,
  new T.PointsMaterial({ transparent: true, opacity: 0.8, fog: false }),
);
scene.add(precipitation);
function climate(type, vis, time) {
  const day = T.MathUtils.clamp((6 - Math.abs(time - 12)) * 0.7 + 0.45, 0, 1);
  const dusk = 1 - Math.abs(day * 2 - 1),
    clear = type === "晴";
  scene.fog.density = 1.55 / vis;
  scene.fog.color
    .set(0x142944)
    .lerp(new T.Color(clear ? 0xd6eef9 : 0xc1ccd4), day)
    .lerp(new T.Color(0xffae73), dusk * 0.85);
  sky.material.uniforms.zenith.value
    .set(0x02081e)
    .lerp(new T.Color(clear ? 0x3387d2 : 0x687b90), day);
  ambient.intensity = 0.24 + day * 1.42;
  sun.intensity = 0.06 + day * (clear ? 2 : 0.52);
  tower.emissiveIntensity = (1 - day) * 0.27;
  wall.emissiveIntensity = (1 - day) * 0.56;
  precipitation.visible = type === "雨" || type === "雪";
  precipitation.material.map = type === "雨" ? rainMap : snowMap;
  precipitation.material.size = type === "雨" ? 1.3 : 0.32;
  precipitation.material.color.set(type === "雨" ? 0xbce6ff : 0xffffff);
}
function render(dt) {
  if (urban) city.update(pos);
  sky.position.copy(camera.position);
  waterTex.offset.x += dt * 0.025;
  if (precipitation.visible) {
    precipitation.position.copy(camera.position);
    for (let i = 1; i < coords.length; i += 3) {
      coords[i] -= dt * (precipitation.material.map === rainMap ? 35 : 5);
      if (coords[i] < -55) coords[i] += 110;
    }
    drops.attributes.position.needsUpdate = true;
  }
  renderer.render(scene, camera);
}
