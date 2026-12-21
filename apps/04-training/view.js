const T = THREE,
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(35, 1, 0.01, 20),
  renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
view.append(renderer.domElement);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const light = new T.DirectionalLight(0xffffff, 2);
light.position.set(2, 5, 3);
scene.add(light, new T.HemisphereLight(0xeafaff, 0x739ccb, 1.5));
const grid = new T.GridHelper(5, 50, 0x427596, 0x325473);
grid.position.y = -0.14;
scene.add(grid);
let craft, yaw, pitch, distance;
function paint() {
  const w = view.clientWidth,
    h = view.clientHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  camera.position
    .set(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    )
    .multiplyScalar(distance);
  camera.lookAt(0, 0, 0);
  renderer.render(scene, camera);
}
function home() {
  yaw = 0.29;
  pitch = 0.68;
  distance = 1.95;
}
home();
new ResizeObserver(() => {
  renderer.setSize(view.clientWidth, view.clientHeight);
  paint();
}).observe(view);
view.onpointerdown = (e) => view.setPointerCapture(e.pointerId);
view.onpointermove = (e) => {
  if (view.hasPointerCapture(e.pointerId)) {
    yaw -= e.movementX * 0.01;
    pitch = Math.max(-1.5, Math.min(1.55, pitch + e.movementY * 0.01));
    paint();
  }
};
view.onwheel = (e) => {
  e.preventDefault();
  distance = Math.min(6, Math.max(0.45, distance * Math.exp(e.deltaY * 0.001)));
  paint();
};
function build({ n, r, d }) {
  if (craft) {
    scene.remove(craft);
    craft.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
  craft = new T.Group();
  scene.add(craft);
  const dark = 0x182738,
    white = 0xbad2e1,
    blue = 0x009fe8,
    mint = 0x21ffcf;
  function part(parent, geo, color, x, y, z, opacity = 1) {
    const m = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        color,
        metalness: 0.32,
        roughness: 0.44,
        transparent: opacity < 1,
        opacity,
      }),
    );
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function box(g, c, x, y, z, a, b, l) {
    return part(g, new T.BoxGeometry(a, b, l), c, x, y, z);
  }
  function drum(g, c, y, z, a, h) {
    return part(g, new T.CylinderGeometry(a, a, h, 48), c, 0, y, z);
  }
  drum(craft, dark, 0, 0, 0.115, 0.076);
  drum(craft, blue, 0.04, 0, 0.108, 0.012);
  part(
    craft,
    new T.CylinderGeometry(0.078, 0.11, 0.044, 8),
    white,
    0,
    0.067,
    0,
  );
  box(craft, dark, 0, 0.09, 0, 0.06, 0.005, 0.12);
  for (let i = -2; i <= 2; i++)
    box(craft, blue, 0, 0.094, i * 0.017, 0.04, 0.003, 0.005);
  for (let s of [-1, 1]) {
    box(craft, dark, s * 0.1, -0.125, 0, 0.018, 0.018, 0.31);
    for (let k of [-1, 1])
      box(
        craft,
        white,
        s * 0.079,
        -0.077,
        k * 0.07,
        0.016,
        0.11,
        0.016,
      ).rotation.z = s * 0.43;
  }
  box(craft, dark, 0, -0.035, 0.108, 0.085, 0.06, 0.047);
  drum(craft, blue, 0.121, 0, 0.024, 0.025).position.set(0, -0.035, 0.135);
  craft.children.at(-1).rotation.x = Math.PI / 2;
  for (let i = 0; i < n; i++) {
    const g = new T.Group();
    craft.add(g);
    g.rotation.y = ((2 * i + 1) * Math.PI) / n;
    box(g, dark, 0, 0, r / 2, 0.042, 0.034, r);
    box(g, white, 0, 0.018, r / 2, 0.031, 0.006, r * 0.84);
    box(g, blue, 0, 0.022, r - 0.069, 0.033, 0.008, 0.032);
    drum(g, dark, 0.012, r, 0.042, 0.078);
    drum(g, i === 0 || i === n - 1 ? mint : blue, 0.034, r, 0.043, 0.012);
    const rotor = new T.Group();
    g.add(rotor);
    rotor.position.set(0, 0.066, r);
    rotor.rotation.y = i * 2.19 + 0.6;
    part(
      rotor,
      new T.CylinderGeometry(d / 2, d / 2, 0.001, 64),
      0x87ddff,
      0,
      0,
      0,
      0.12,
    );
    part(
      rotor,
      new T.TorusGeometry(d / 2, 0.0015, 6, 96),
      0x76cfff,
      0,
      0,
      0,
    ).rotation.x = Math.PI / 2;
    for (let s of [-1, 1]) {
      part(
        rotor,
        new T.SphereGeometry(1, 24, 12),
        dark,
        0,
        0.004,
        s * d * 0.235,
      ).scale.set(0.023, 0.006, d * 0.255);
      box(rotor, mint, 0, 0.009, s * d * 0.426, 0.025, 0.004, d * 0.033);
    }
    drum(rotor, white, 0.01, 0, 0.019, 0.024);
  }
  paint();
}
