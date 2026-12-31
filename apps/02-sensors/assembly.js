// The shared Eve loader only needs Three and a material hook in this studio.
const T = THREE,
  lighting = { coat() {} };
function notice(text) {
  document.getElementById("loading").textContent = text;
}
function studio(stage, choose) {
  const world = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 0.02, 150);
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  stage.prepend(renderer.domElement);
  const key = new T.DirectionalLight(0xfff3df, 2.8),
    rim = new T.DirectionalLight(0x92d6ff, 3);
  key.position.set(5, 7, -6);
  rim.position.set(-4, 4, 4);
  world.add(key, rim, new T.HemisphereLight(0xe7f6ff, 0x86aacf, 2.1));
  const grid = new T.GridHelper(36, 36, 0x6595be, 0x5981a3);
  grid.material.transparent = true;
  grid.material.opacity = 0.27;
  world.add(grid);
  const mounts = new T.Group(),
    markers = document.getElementById("markers");
  world.add(mounts);
  function mesh(parent, geometry, color, x, y, z) {
    const obj = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.42 }),
    );
    parent.add(obj);
    obj.position.set(x, y, z);
    return obj;
  }
  function box(parent, x, y, z, w, h, d, c) {
    return mesh(parent, new T.BoxGeometry(w, h, d), c, x, y, z);
  }
  function disk(parent, x, y, z, r, h, c) {
    return mesh(parent, new T.CylinderGeometry(r, r, h, 32), c, x, y, z);
  }
  function quad() {
    const group = new T.Group();
    box(group, 0, 0, 0, 0.36, 0.17, 0.5, 0xdbe5ee);
    box(group, 0, 0.098, 0, 0.28, 0.045, 0.38, 0x244257);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const arm = box(
          group,
          x * 0.2,
          0,
          z * 0.2,
          0.6,
          0.054,
          0.065,
          0x243949,
        );
        arm.rotation.y = (-x * z * Math.PI) / 4;
        disk(group, x * 0.4, 0, z * 0.4, 0.064, 0.14, 0x152238);
        disk(
          group,
          x * 0.4,
          0.066,
          z * 0.4,
          0.058,
          0.025,
          z < 0 ? 0xff852e : 0x43efff,
        );
        const blade = box(
          group,
          x * 0.4,
          0.092,
          z * 0.4,
          0.54,
          0.014,
          0.047,
          0x62788d,
        );
        blade.rotation.y = x * z * 0.68;
        disk(group, x * 0.4, 0.105, z * 0.4, 0.038, 0.039, 0xcee5ed);
        box(group, x * 0.14, -0.15, z * 0.165, 0.025, 0.26, 0.025, 0x152238);
        box(group, x * 0.14, -0.28, 0, 0.04, 0.025, 0.46, 0x536c82);
      }
    return group;
  }
  const eve = new T.Group();
  const fleet = { eve, quad: quad() };
  world.add(...Object.values(fleet));
  let editSlot = null,
    afterDraw = null;
  const ray = new T.Raycaster();
  function surface(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(
      {
        x: (2 * (clientX - rect.left)) / rect.width - 1,
        y: 1 - (2 * (clientY - rect.top)) / rect.height,
      },
      camera,
    );
    // Only the visible template is selectable. Ignore the grid, sensors and cone.
    const meshes = [];
    fleet[frame.model].traverseVisible((o) => {
      if (o.isMesh) meshes.push(o);
    });
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit?.point.toArray().map((v) => +v.toFixed(4));
  }
  let frame,
    az,
    el,
    dist,
    spots = [];
  const projected = new T.Vector3();
  function draw() {
    if (!frame || !stage.clientWidth) return;
    camera.position.setFromSphericalCoords(dist, Math.PI / 2 - el, az);
    camera.lookAt(0, -frame.span * 0.043, 0);
    // The pick ray only sees the template. Show that same surface during placement.
    mounts.visible = !stage.classList.contains("placing");
    renderer.render(world, camera);
    const labels = [],
      w = stage.clientWidth,
      h = stage.clientHeight;
    for (const { button, point } of spots) {
      projected.copy(point).project(camera);
      const x = ((1 + projected.x) * w) / 2,
        y = ((1 - projected.y) * h) / 2;
      button.hidden =
        projected.z > 1 || projected.z < -1 || x < 0 || y < 0 || x > w || y > h;
      if (button.hidden) continue;
      // Preserve click targets when neighbouring mounts project onto each other.
      let left = x,
        top = y;
      for (let j = 0; j < 25; j++) {
        const angle = (j * Math.PI) / 4,
          offset = 34 * Math.ceil(j / 8);
        left = T.MathUtils.clamp(x + offset * Math.cos(angle), 15, w - 15);
        top = T.MathUtils.clamp(
          y + offset * Math.sin(angle),
          editSlot ? 55 : 15,
          editSlot ? h - (innerWidth > 880 ? 62 : 43) : h - 15,
        );
        if (labels.every((p) => Math.hypot(left - p.left, top - p.top) >= 33))
          break;
      }
      labels.push({ left, top });
      button.style.left = left + "px";
      button.style.top = top + "px";
      button.style.setProperty(
        "--leader",
        Math.hypot(x - left, y - top) + "px",
      );
      button.style.setProperty(
        "--angle",
        Math.atan2(y - top, x - left) + "rad",
      );
    }
    afterDraw?.();
  }
  function resize() {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    // Keep the model between the floating panels without resetting user zoom.
    const clearWidth = editSlot
      ? w
      : document.querySelector(".stagebar").offsetWidth;
    const rack = document.querySelector(".rack");
    const bottom = editSlot
      ? 0
      : Math.max(
          0,
          stage.getBoundingClientRect().bottom -
            rack.getBoundingClientRect().top,
        );
    camera.zoom = Math.min(0.97, (0.8 * clearWidth) / h);
    camera.setViewOffset(w, h, 0, bottom * 0.4, w, h);
    draw();
  }
  function reset() {
    az = 2.47;
    el = 0.21;
    dist = frame.span * 1.42;
    draw();
  }
  function pod(parent, kind) {
    const radar = kind === "radar",
      thermal = kind === "thermal";
    box(parent, 0, 0.17, 0.075, 0.28, 0.3, 0.23, 0x536d81);
    if (radar) box(parent, 0, 0, 0, 0.65, 0.33, 0.33, 0x202e40);
    else mesh(parent, new T.SphereGeometry(0.28, 28, 18), 0x1d2e42, 0, 0, 0);
    const face =
      kind === "laser"
        ? 0xff426e
        : kind === "rgb"
          ? 0x5594ff
          : radar
            ? 0x59d8ff
            : thermal
              ? 0xff8b39
              : 0x40edbb;
    if (radar)
      for (let i = -2; i <= 2; i++)
        box(parent, i * 0.113, 0, -0.17, 0.048, 0.24, 0.025, face);
    else {
      disk(parent, 0, 0, -0.205, 0.206, 0.16, 0x6e8c9f).rotation.x =
        Math.PI / 2;
      disk(parent, 0, 0, -0.296, 0.157, 0.027, face).rotation.x = Math.PI / 2;
      disk(parent, 0, 0, -0.32, 0.109, 0.035, 0x0c213c).rotation.x =
        Math.PI / 2;
      disk(parent, -0.03, 0.03, -0.34, 0.049, 0.01, face).rotation.x =
        Math.PI / 2;
    }
  }
  function cone(parent, d) {
    const length =
      ((0.15 + 0.21 * Math.min(1, d.range / 2000)) * frame.span) / frame.scale;
    const radius = length * Math.tan((Lab.fov(d) * Math.PI) / 360);
    const geo = new T.ConeGeometry(radius, length, 48, 1, true);
    geo.translate(0, -length / 2, 0);
    geo.rotateX(Math.PI / 2);
    const shell = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({
        color: 0x29dfff,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    );
    parent.add(shell);
    const lines = [];
    for (let i = 0; i < 64; i++) {
      const tip = (a) =>
        new T.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, -length);
      lines.push(tip((i * Math.PI) / 32), tip(((i + 1) * Math.PI) / 32));
      if (i % 16 === 0) lines.push(new T.Vector3(), tip((i * Math.PI) / 32));
    }
    lines.push(new T.Vector3(), new T.Vector3(0, 0, -length));
    parent.add(
      new T.LineSegments(
        new T.BufferGeometry().setFromPoints(lines),
        new T.LineBasicMaterial({
          color: 0x56ecff,
          transparent: true,
          opacity: 0.75,
        }),
      ),
    );
  }
  function update(a, selected) {
    const change = editSlot
      ? frame?.model !== a.frame.model
      : frame !== a.frame;
    frame = a.frame;
    for (const [key, m] of Object.entries(fleet))
      m.visible = frame.model === key;
    grid.scale.setScalar(frame.span / 11.7);
    grid.position.y = frame.ground;
    mounts.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    mounts.clear();
    markers.replaceChildren();
    spots = [];
    for (const base of frame.slots) {
      const slot = Lab.aimed(base, a.gimbal);
      const device = a.library[a.fit[slot.id]],
        active = slot.id === selected;
      const mount = new T.Group();
      mount.position.fromArray(slot.xyz);
      mount.scale.setScalar(frame.scale);
      mounts.add(mount);
      if (!slot.internal) {
        mount.quaternion.setFromUnitVectors(
          new T.Vector3(0, 0, -1),
          new T.Vector3(...slot.axis).normalize(),
        );
        if (device) {
          pod(mount, device.kind);
          if (active) cone(mount, device);
        } else {
          box(mount, 0, 0, 0, 0.31, 0.11, 0.26, 0x879aaa);
          if (active && editSlot)
            mount.add(
              new T.ArrowHelper(
                new T.Vector3(0, 0, -1),
                new T.Vector3(),
                (frame.span * 0.22) / frame.scale,
                0x66ddff,
              ),
            );
        }
      }
      const button = document.createElement("button");
      button.textContent = slot.id;
      button.title = slot.name + " · " + (device?.name || "空位");
      button.className =
        (slot.internal ? "internal " : "") + (device ? "" : "empty");
      button.setAttribute("aria-pressed", active);
      button.onclick = () => (editSlot || choose)(slot.id);
      markers.append(button);
      const point = mount.position.clone();
      point.y += frame.scale * (slot.internal ? 0.65 : -0.62);
      spots.push({ point, button, mount, id: slot.id });
    }
    if (change) reset();
    else draw();
  }
  // Drag only changes the transform. Reuse the sensor meshes and cone.
  function pose(slot) {
    const spot = spots.find((s) => s.id === slot.id);
    if (!spot) return;
    spot.mount.position.fromArray(slot.xyz);
    spot.point.copy(spot.mount.position);
    spot.point.y += frame.scale * (slot.internal ? 0.65 : -0.62);
    if (!slot.internal)
      spot.mount.quaternion.setFromUnitVectors(
        new T.Vector3(0, 0, -1),
        new T.Vector3(...slot.axis).normalize(),
      );
    draw();
  }
  new ResizeObserver(resize).observe(stage);
  let drag;
  stage.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || e.target !== renderer.domElement)
      return;
    stage.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
  };
  stage.onpointermove = (e) => {
    if (!drag || !stage.hasPointerCapture(e.pointerId)) return;
    az -= (e.clientX - drag[0]) * 0.008;
    el = T.MathUtils.clamp(el + (e.clientY - drag[1]) * 0.007, -1.4, 1.4);
    drag = [e.clientX, e.clientY];
    draw();
  };
  stage.onlostpointercapture = () => (drag = null);
  stage.onwheel = (e) => {
    e.preventDefault();
    dist = T.MathUtils.clamp(
      dist * Math.exp(e.deltaY * 0.001),
      frame.span * 0.65,
      frame.span * 5,
    );
    draw();
  };
  document.getElementById("home").onclick = reset;
  resize();
  const asset = exteriorModel(eve, new T.Group(), null);
  asset.ready.then(() => {
    document.getElementById("loading").hidden = !!asset.eve;
    draw();
  });
  return {
    update,
    reset,
    asset,
    camera,
    mounts,
    surface,
    redraw: draw,
    pose,
    edit(callback, overlay = null) {
      afterDraw = overlay;
      editSlot = callback;
      resize();
    },
  };
}
