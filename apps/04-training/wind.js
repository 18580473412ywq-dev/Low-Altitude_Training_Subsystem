// Qualitative, dimensionless stream paths. No mesh-based fluid solver.
Lab.add("wind", (root) => {
  const { $, controls, fmt } = Lab,
    T = THREE,
    V = T.Vector3;
  root.innerHTML = `<div id="channel">
 <canvas id="windCanvas"></canvas>
 <div class="windTag" id="originalTag"></div><div class="windTag" id="adaptedTag"></div>
 <span class="windCaption">近似流场 · 非 CFD　<span>↑ 升力</span>　<b>→ 来流</b>　<em>阻力</em></span></div>
 <div class="sheet formSheet"><h3>来流设置</h3><div id="windInputs"></div>
 <label class="valueRow">雾浓度<input id="density" type="range" min="0" max="100" value="64"><small id="smoke"></small></label>
 <div class="toggles"><label><input id="paths" type="checkbox" checked>流线</label>
 <label><input id="jets" type="checkbox" checked>下洗</label>
 <label><input id="forces" type="checkbox" checked>力矢量</label>
 <label><input id="both" type="checkbox" checked>双机</label></div>
 <div class="row"><button id="pauseWind" class="primary">暂停</button><button id="resetWind">重置视角</button></div>
 <p>拖动旋转，滚轮缩放。0° 从机头来流，正角向右偏。风速为零时仍可观察动力下洗。</p><p id="flowState"></p></div>`;
  const canvas = $("windCanvas"),
    renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  renderer.autoClear = false;
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
  let running = true,
    time = 0,
    last = performance.now(),
    frame,
    yaw = -1.1,
    tilt = 0.39,
    zoom = 1,
    drag;
  const system = { frames: 0, rigs: [], renderer };
  Lab.wind = system;
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 32;
  const ctx = sprite.getContext("2d"),
    halo = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  halo.addColorStop(0, "#fff");
  halo.addColorStop(0.35, "#ffffff9a");
  halo.addColorStop(1, "#fff0");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 32, 32);
  const texture = new T.CanvasTexture(sprite);
  function rig(d) {
    const scene = new T.Scene(),
      m = buildAirframe(d.id, d);
    const span = viewer.model.span;
    m.root.scale.setScalar(1 / span);
    const light = new T.DirectionalLight(0xfff5ec, 2.1);
    light.position.set(-3, 5, -4);
    const rim = new T.DirectionalLight(0x71dfff, 1.2);
    rim.position.set(2, 3, 4);
    const floor = new T.GridHelper(3, 24, 0x387399, 0x24425a);
    floor.position.y = -0.46;
    scene.add(m.root, light, rim, new T.HemisphereLight(0xffffff, 0x6e8eb4, 1.4), floor);
    const pathGeom = new T.BufferGeometry(),
      linePos = new T.BufferAttribute(new Float32Array(3 * 2 * 60 * 15), 3);
    pathGeom.setAttribute("position", linePos);
    const lines = new T.LineSegments(
      pathGeom,
      new T.LineBasicMaterial({ color: 0x89e7ff, transparent: true, opacity: 0.45 }),
    );
    lines.frustumCulled = false;
    const mist = new T.BufferGeometry(),
      pos = new T.BufferAttribute(new Float32Array(3 * 4400), 3).setUsage(T.DynamicDrawUsage);
    mist.setAttribute("position", pos);
    const cloud = new T.Points(
      mist,
      new T.PointsMaterial({
        color: 0xf3fbff,
        map: texture,
        size: 5,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    );
    cloud.frustumCulled = false;
    const arrows = [0x69efb8, 0x53d8ff, 0xff9950].map(
      (c) => new T.ArrowHelper(new V(0, 1, 0), new V(), 0.3, c, 0.045, 0.024),
    );
    scene.add(cloud, lines, ...arrows);
    for (const arrow of arrows)
      for (const piece of [arrow.line, arrow.cone]) {
        piece.material.depthTest = false;
        piece.material.transparent = true;
        piece.renderOrder = 4;
      }
    const forward = new V(),
      side = new V(),
      p = new V(),
      up = new V(0, 1, 0);
    const jets = m.rotors.map((r) => ({
      r,
      center: new V(),
      axis: new V(),
      u: new V(),
      v: new V(),
      radius: r.sweep / 2 / span,
    }));
    const inv = Math.PI / 180;
    let speed, angle, drive, width;
    function path(t, h, lane, phase) {
      const z = 2.24 * (t - 0.5),
        q = Math.exp(-z * z * 10),
        wake = Math.max(0, z) * Math.exp(-z);
      const lift = q * (h >= 0 ? 1 : -1) * 0.13 * Math.exp(-h * h * 38 - lane * lane * 9);
      return p
        .copy(forward)
        .multiplyScalar(z)
        .addScaledVector(side, lane * (1 + width * q) + wake * 0.047 * Math.sin(20 * z + phase))
        .addScaledVector(
          up,
          h + lift + q * angle * 0.16 + wake * (0.065 * Math.sin(z * 13 + phase) - drive * 0.16),
        );
    }
    function configure(input, result) {
      angle = input.alpha * inv;
      speed = input.wind;
      drive = Math.sqrt(d.inputs.drive / 100);
      width = 0.34 * Math.sqrt(result.area / aero.presets[d.id].area);
      forward.set(Math.sin(input.direction * inv), 0, Math.cos(input.direction * inv));
      side.set(forward.z, 0, -forward.x);
      m.root.rotation.x = angle;
      m.root.updateMatrixWorld(true);
      for (const jet of jets) {
        jet.r.node.getWorldPosition(jet.center);
        jet.axis.copy(jet.r.axis).transformDirection(m.body.matrixWorld).negate();
        jet.u.copy(jet.r.radial).transformDirection(m.body.matrixWorld);
        jet.v.crossVectors(jet.axis, jet.u).normalize();
      }
      let j = 0;
      for (let row = 0; row < 15; row++) {
        const h = ((row % 3) - 1) * 0.115,
          lane = (Math.floor(row / 3) - 2) * 0.145;
        for (let k = 0; k < 60; k++)
          for (const a of [k, k + 1]) {
            path(a / 60, h, lane, row);
            linePos.setXYZ(j++, p.x, p.y, p.z);
          }
      }
      linePos.needsUpdate = true;
      lines.visible = $("paths").checked && speed > 0;
      const force = $("forces").checked;
      const lengths = [
        0.24 * Math.min(result.ratio, 2.2),
        0.18 + speed * 0.016,
        Math.min(0.52, 0.18 + Math.sqrt(result.drag / result.weight) * 0.5),
      ];
      arrows.forEach((arrow, i) => {
        arrow.visible = force && (i ? speed > 0 : drive > 0);
        arrow.position.set(0, i === 1 ? 0.33 : 0, 0);
        if (i === 1) arrow.position.addScaledVector(forward, -0.55);
        if (i === 2) arrow.position.addScaledVector(forward, 0.1);
        arrow.setDirection(i ? forward : up.clone().applyQuaternion(m.root.quaternion));
        arrow.setLength(lengths[i], 0.055, 0.032);
      });
    }
    function draw() {
      let j = 0;
      cloud.material.size = Math.min(6, Math.max(3, canvas.clientHeight / 118));
      const density = +$("density").value / 100;
      const streams = speed > 0 ? Math.floor(3000 * density) : 0;
      for (let i = 0; i < streams; i++) {
        const lane = (((i * 0.754877666) % 1) - 0.5) * 0.84,
          h = (((i * 0.569840296) % 1) - 0.5) * 0.41;
        const t = (i * 0.618034 + time * speed * 0.028) % 1;
        path(t, h, lane, i * 0.61 + time * 3);
        pos.setXYZ(j++, p.x, p.y, p.z);
      }
      if ($("jets").checked && drive > 0) {
        for (let i = 0; i < Math.floor(1400 * density); i++) {
          const jet = jets[i % jets.length],
            t = (i * 0.41421 + time * drive * 0.64) % 1;
          const a = i * 2.39996 + t * jet.r.sign * 3;
          const w = jet.radius * (0.35 + 0.5 * (((i * 37) % 83) / 82)) * (1 + t * 0.42);
          p.copy(jet.center)
            .addScaledVector(jet.axis, t * 0.51)
            .addScaledVector(forward, speed * t * t * 0.013);
          p.addScaledVector(jet.u, w * Math.cos(a)).addScaledVector(jet.v, w * Math.sin(a));
          pos.setXYZ(j++, p.x, p.y, p.z);
        }
      }
      for (const { r } of jets)
        r.node.quaternion.setFromAxisAngle(r.axis, time * drive * r.sign * 3);
      mist.setDrawRange(0, j);
      pos.needsUpdate = true;
      renderer.render(scene, camera);
    }
    return { draw, configure, cloud, lines, arrows, m, scene, jets };
  }
  const rigs = (system.rigs = [rig(Lab.base), rig(Lab.design)]);
  function render() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      both = $("both").checked;
    if (!w || !h) return;
    const width = both ? Math.floor(w / 2) : w;
    const scale = Math.max(0.77, (0.76 * h) / width) / zoom;
    camera.position.set(
      4 * Math.sin(yaw) * Math.cos(tilt),
      4 * Math.sin(tilt),
      -4 * Math.cos(yaw) * Math.cos(tilt),
    );
    camera.lookAt(0, 0, 0);
    Object.assign(camera, {
      top: scale,
      bottom: -scale,
      right: (width / h) * scale,
      left: (-width / h) * scale,
    });
    camera.updateProjectionMatrix();
    renderer.clear();
    if (both) {
      renderer.setViewport(0, 0, width, h);
      rigs[0].draw();
    }
    renderer.setViewport(w - width, 0, width, h);
    rigs[1].draw();
    system.frames++;
  }
  function refresh() {
    $("originalTag").hidden = !$("both").checked;
    $("channel").classList.toggle("solo", !$("both").checked);
    $("smoke").textContent = $("density").value + "%";
    $("flowState").textContent = Lab.inputs.wind
      ? "同工况 · 质量、迎风面积与动力来自设计指标。"
      : "零来流 · 阻力与来流粒子已关闭";
    [Lab.original, Lab.result].forEach((r, i) => {
      $(i ? "adaptedTag" : "originalTag").textContent =
        (i ? "当前" : "原厂") + "　阻力 " + fmt(r.drag) + " N";
      rigs[i].configure(Lab.inputs, r);
    });
    render();
  }
  controls($("windInputs"), ["wind", "direction", "alpha"], refresh);
  for (const k of ["density", "paths", "jets", "forces", "both"]) $(k).oninput = refresh;
  function loop(now) {
    time += Math.min(0.08, (now - last) / 1000);
    last = now;
    render();
    frame = requestAnimationFrame(loop);
  }
  $("pauseWind").onclick = () => {
    running = !running;
    $("pauseWind").textContent = running ? "暂停" : "继续";
    if (running) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    } else cancelAnimationFrame(frame);
  };
  $("resetWind").onclick = () => {
    yaw = -1.1;
    tilt = 0.39;
    zoom = 1;
    render();
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    yaw += (e.clientX - drag[0]) * 0.009;
    tilt = T.MathUtils.clamp(tilt + (e.clientY - drag[1]) * 0.009, -1.45, 1.45);
    drag = [e.clientX, e.clientY];
    render();
  };
  canvas.onlostpointercapture = () => (drag = null);
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom = T.MathUtils.clamp(zoom * Math.exp(-e.deltaY * 0.001), 0.55, 3);
    render();
  };
  const resize = new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    render();
  });
  resize.observe(canvas);
  refresh();
  frame = requestAnimationFrame(loop);
  return () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    for (const { scene, m } of rigs) {
      releaseAirframe(m);
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    }
    texture.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    Lab.wind = null;
  };
});
