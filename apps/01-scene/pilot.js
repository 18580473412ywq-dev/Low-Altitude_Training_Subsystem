// Cabin space is fixed to the airframe. Only the eye rotates within it.
// Independent near plane avoids z-fighting in the large outdoor scene.
function buildCabin() {
  const cabin = new T.Scene(),
    eye = new T.PerspectiveCamera(66, 1, 0.025, 6);
  const dark = new T.MeshPhongMaterial({ color: 0x1a222c }),
    edge = new T.MeshPhongMaterial({ color: 0x586672 }),
    alloy = new T.MeshPhongMaterial({ color: 0xc3d1d7 });
  const fill = new T.HemisphereLight(0xe3efff, 0x93aac4, 1.9);
  cabin.add(fill);
  const light = new T.DirectionalLight(0xfff5e7, 1.65);
  const inverseFrame = new T.Quaternion();
  [dark, edge, alloy].forEach((m) => lighting.coat(m, "trim"));
  dark.specular.setHex(0x878380);
  dark.shininess = 22;
  edge.specular.setHex(0xada7a0);
  alloy.specular.setHex(0xe6d8bf);
  cabin.add(light);
  const mesh = (geometry, mat, x, y, z, parent = cabin) => {
    const m = new T.Mesh(geometry, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const block = (x, y, z, w, h, d, m, parent) =>
    mesh(new T.BoxGeometry(w, h, d), m, x, y, z, parent);
  function rail(a, b, r, m) {
    const u = new T.Vector3(...a),
      v = new T.Vector3(...b),
      p = u.clone().lerp(v, 0.5);
    const beam = mesh(
      new T.CylinderGeometry(r, r, u.distanceTo(v), 16),
      m,
      p.x,
      p.y,
      p.z,
    );
    beam.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      v.sub(u).normalize(),
    );
  }
  for (const s of [-1, 1]) {
    rail([s * 0.77, -0.41, -0.96], [s * 1.12, 0.56, -0.62], 0.07, dark);
    rail([s * 0.77, -0.41, -0.927], [s * 1.12, 0.56, -0.587], 0.049, alloy);
    rail([s * 0.77, -0.41, -0.889], [s * 1.12, 0.56, -0.549], 0.027, edge);

    // Continuous tapered window sill and lower door, extending into the rear bulkhead.
    const slope = 0.19;
    const xAt = (z) => s * (0.78 + slope * (z + 0.94));
    const sidePanel = (z, y, length, height, width, inset, material) => {
      const panel = block(
        xAt(z) + s * inset,
        y,
        z,
        width,
        height,
        length,
        material,
      );
      panel.rotation.y = s * Math.atan(slope);
    };
    sidePanel(0, -0.73, 2.72, 0.78, 0.135, 0.061, dark);
    sidePanel(0.025, -0.367, 2.49, 0.081, 0.1, 0.002, edge);
    rail([xAt(-1.18), -0.34, -1.18], [xAt(1.23), -0.34, 1.23], 0.055, dark);
    sidePanel(0.04, -0.422, 2.38, 0.01, 0.012, -0.01, alloy);
    sidePanel(0.08, -0.63, 0.73, 0.08, 0.045, -0.02, edge);
    sidePanel(0.08, -0.63, 0.68, 0.057, 0.04, -0.039, dark);
    rail([xAt(-0.1), -0.43, -0.1], [s * 1, 0.57, -0.08], 0.055, dark);
    sidePanel(0.96, 0.06, 0.63, 1.05, 0.12, 0, dark);
    rail([xAt(0.65), -0.4, 0.65], [xAt(0.65), 0.57, 0.65], 0.055, edge);
    sidePanel(0.19, 0.53, 1.85, 0.115, 0.15, 0.04, dark);
  }
  // Overlap the edges so even steep downward views have no line of sight
  // between the floor, rear wall, instrument binnacle and side panels.
  block(0, 0.56, 0, 2.82, 0.1, 2.57, dark);
  block(0, -0.22, 1.14, 2.82, 1.67, 0.14, dark);
  block(0, -0.714, -1.167, 1.78, 0.763, 0.19, dark);
  block(0, -0.343, -1.16, 1.72, 0.04, 0.14, dark);

  // Left stick controls yaw and climb, right controls translation.
  const sticks = [];
  for (const side of [-1, 1]) {
    const stick = new T.Group();
    sticks.push(stick);
    stick.position.set(side * 0.49, -0.943, -0.58);
    cabin.add(stick);
    block(side * 0.49, -1, -0.58, 0.25, 0.12, 0.38, edge);
    mesh(
      new T.CylinderGeometry(0.072, 0.1, 0.059, 32),
      dark,
      side * 0.49,
      -0.93,
      -0.58,
    );
    mesh(
      new T.CylinderGeometry(0.016, 0.027, 0.16, 24),
      alloy,
      0,
      0.09,
      0,
      stick,
    );
    for (let i = 0; i < 4; i++)
      mesh(
        new T.CylinderGeometry(0.066 - i * 0.009, 0.079 - i * 0.009, 0.022, 24),
        dark,
        0,
        0.03 + i * 0.027,
        0,
        stick,
      );
    mesh(
      new T.CylinderGeometry(0.046, 0.034, 0.162, 18),
      dark,
      0,
      0.211,
      0,
      stick,
    );
    mesh(
      new T.CylinderGeometry(0.052, 0.046, 0.04, 18),
      edge,
      0,
      0.28,
      0,
      stick,
    );
    mesh(
      new T.CylinderGeometry(0.025, 0.027, 0.015, 18),
      new T.MeshPhongMaterial({ color: 0xc35d3a }),
      0,
      0.306,
      0,
      stick,
    );
    for (let i = 0; i < 3; i++)
      mesh(
        new T.CylinderGeometry(0.042 + i * 0.002, 0.042 + i * 0.002, 0.005, 18),
        edge,
        0,
        0.19 + i * 0.022,
        0,
        stick,
      );
  }
  block(0, -1.04, 0, 2.82, 0.12, 2.64, dark);

  const consoleGroup = new T.Group();
  cabin.add(consoleGroup);
  consoleGroup.position.set(0, -0.48, -0.986);
  consoleGroup.rotation.x = -0.31;
  block(0, -0.064, -0.038, 1.43, 0.527, 0.074, edge, consoleGroup);
  block(0, -0.064, -0.028, 1.42, 0.52, 0.073, dark, consoleGroup);
  block(0, 0.184, 0.007, 1.46, 0.029, 0.115, dark, consoleGroup);
  const lip = mesh(
    new T.CylinderGeometry(0.009, 0.009, 1.46, 24),
    edge,
    0,
    0.196,
    0.06,
    consoleGroup,
  );
  lip.rotation.z = Math.PI / 2;
  const screen = new T.CanvasTexture($("displays"));
  screen.colorSpace = T.SRGBColorSpace;
  screen.minFilter = T.LinearFilter;
  screen.generateMipmaps = false;
  const panelMat = new T.MeshBasicMaterial({ map: screen });
  mesh(
    new T.PlaneGeometry(1.39, 0.356),
    panelMat,
    0,
    -0.011,
    0.011,
    consoleGroup,
  );
  const caps = [],
    ray = new T.Raycaster();
  for (const [i, [code, title]] of switches.entries()) {
    const face = texture(256, 128, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#485864");
      g.addColorStop(1, "#18202a");
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = "#f5faff";
      c.textAlign = "center";
      c.font = "bold 41px Microsoft YaHei";
      c.fillText(title, 128, 60);
      c.fillStyle = "#a9dfff";
      c.font = "bold 40px Consolas";
      c.fillText(code, 128, 110);
    });
    const x = (i - 4.5) * 0.137;
    block(x, -0.257, 0.011, 0.135, 0.109, 0.02, edge, consoleGroup);
    const button = block(
      x,
      -0.257,
      0.033,
      0.126,
      0.098,
      0.04,
      dark,
      consoleGroup,
    );
    const cap = mesh(
      new T.PlaneGeometry(0.122, 0.089),
      new T.MeshBasicMaterial({ map: face }),
      0,
      0,
      0.021,
      button,
    );
    cap.userData.code = code;
    const led = block(
      0,
      0.041,
      0.022,
      0.073,
      0.007,
      0.003,
      new T.MeshBasicMaterial(),
      button,
    );
    caps.push({ cap, led, button });
  }
  function hit(event) {
    ray.setFromCamera(
      {
        x: (event.clientX / innerWidth) * 2 - 1,
        y: 1 - (event.clientY / innerHeight) * 2,
      },
      eye,
    );
    return ray.intersectObjects(
      caps.map((item) => item.cap),
      false,
    )[0]?.object.userData.code;
  }
  function renderCabin(head, active, pressed, power) {
    sticks[0].rotation.set(-axis("E", "Q") * 0.26, 0, -axis("D", "A") * 0.29);
    sticks[1].rotation.set(-axis("W", "S") * 0.26, 0, -axis("X", "Z") * 0.29);
    eye.aspect = camera.aspect;
    eye.updateProjectionMatrix();
    eye.quaternion.copy(head);
    // Remove the pilot's head movement from the world camera before
    // transforming sunlight to the fixed airframe.
    inverseFrame.copy(head).multiply(camera.quaternion.clone().invert());
    light.position.copy(lighting.direction).applyQuaternion(inverseFrame);
    lighting.cabinDir.copy(light.position);
    light.color.copy(sun.color);
    light.intensity = sun.intensity * 1.18;
    fill.intensity = 0.53 + ambient.intensity * 0.67;
    panelMat.color.setScalar(power ? 1 : 0);
    if (
      power &&
      drawDisplays(
        pos,
        yaw,
        velocity.length(),
        $("bearing").textContent,
        bank,
        nose,
        phase(),
        limit,
        $("conditions").textContent,
      )
    )
      screen.needsUpdate = true;
    for (const { cap, led, button } of caps) {
      const on = active.includes(cap.userData.code);
      button.position.z =
        pressed === cap.userData.code ? 0.015 : on ? 0.025 : 0.033;
      led.material.color.set(on ? 0x53ffc5 : 0x10171c);
      cap.material.color.set(on ? 0xb8fff6 : 0xffffff);
    }
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(cabin, eye);
    renderer.autoClear = true;
  }
  return { hit, renderCabin, caps, eye };
}
