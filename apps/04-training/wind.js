// Qualitative, dimensionless stream paths. No mesh-based fluid solver.
Lab.add("wind", (root) => {
  const { $, controls, fmt } = Lab,
    T = THREE,
    V = T.Vector3;
  root.innerHTML = `<div id="channel">
 <div class="tunnelReadings"><div id="originalTag"></div><div id="adaptedTag"></div></div>
 <canvas id="windCanvas" aria-label="风洞模型，拖动旋转，滚轮缩放"></canvas>
 <div class="tunnelKey"><span>近似流场 · 非 CFD</span><b>来流</b><b>升力</b><b>阻力</b></div></div>
 <div class="sheet formSheet" id="tunnelTools"><h3>来流设置</h3><div id="windInputs"></div>
 <label class="valueRow">雾浓度<input id="density" type="range" min="0" max="100" value="64"><small id="smoke"></small></label>
 <div class="toggles"><label><input id="paths" type="checkbox" checked>流线</label>
 <label><input id="jets" type="checkbox" checked>下洗</label>
 <label><input id="forces" type="checkbox" checked>力矢量</label>
 <label><input id="both" type="checkbox" checked>双机对照</label></div>
 <div class="row"><button id="pauseWind" class="primary">暂停</button><button id="resetWind">重置视角</button></div>
 <p id="flowState"></p><p>拖动旋转，滚轮缩放。0° 从机头来流，正角向右偏。</p></div>`;
  const canvas = $("windCanvas"),
    renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  renderer.autoClear = false;
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
  let running = true,
    time = 0,
    last = performance.now(),
    frame,
    yaw = -0.91,
    tilt = 0.53,
    zoom = 1,
    drag;
  const system = { frames: 0, rigs: [], renderer, camera };
  Lab.wind = system;
  // Store fixed centre lines. Screen-facing strips give continuous soft smoke
  // without rebuilding thousands of particles for each frame or camera move.
  function buildMist(scene, jets) {
    const streams = 10, steps = 72, arms = 4, count = streams + arms * jets.length;
    const size = (steps + 1) * count;
    const centres = Array.from({ length: size }, () => new V());
    const geometry = new T.BufferGeometry();
    const ribbon = new T.BufferGeometry();
    const lineData = new T.BufferGeometry();
    const indexes = [];
    const attr = (g, key, dim, n) => {
      const a = new T.BufferAttribute(new Float32Array(dim * n), dim);
      g.setAttribute(key, a);
      return a;
    };
    const position = attr(ribbon, "position", 3, 2 * size);
    const tangent = attr(ribbon, "along", 3, 2 * size);
    const spec = attr(ribbon, "spec", 4, 2 * size);
    const dots = attr(geometry, "position", 3, 4400);
    const sample = attr(geometry, "samplePath", 3, 4400);
    const track = attr(lineData, "position", 3, streams * steps * 2);
    const strength = attr(lineData, "color", 4, streams * steps * 2);
    const widths = new Float32Array(size);
    const uniforms = {
      clock: { value: 0 }, flow: { value: 0 }, motor: { value: 0 },
      amount: { value: 0 }, pixel: { value: 0 },
    };
    const common = `
      uniform float clock, flow, motor, amount, pixel;
      // Packet spacing and transport rates are shared by both views.
      float signalAt(float t, float seed, float jet) {
        float progress = t - clock * mix(flow, motor, jet);
        return 0.66 + 0.26 * sin(26.0*progress + seed)
                    + 0.14 * sin(47.0*progress - 2.0*seed)
                    + 0.06 * sin(89.0*progress + seed);
      }
      float fade(float t, float jet) {
        return smoothstep(0.0,0.08,t) * (1.0-smoothstep(mix(.65,.42,jet),1.0,t));
      }`;
    const sheet = new T.Mesh(ribbon, new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, uniforms,
      vertexShader: common + `
        attribute vec3 along;
        attribute vec4 spec;
        varying vec4 haze;
        varying vec2 filament;
        void main() {
          vec4 q = modelViewMatrix * vec4(position, 1.0);
          vec2 tangent = (mat3(modelViewMatrix)*along).xy;
          float facing = length(tangent);
          vec2 n = vec2(-tangent.y,tangent.x) / max(facing,.0001);
          float t = spec.x, seed = spec.z, jet = spec.w;
          float speed = mix(flow,motor,jet);
          float phase = (t - clock*speed) * 31.0 + seed;
          float roll = sin(phase)*.1 + sin(phase*1.68)*.065;
          q.xy += n * (spec.y * (1.0 + .12*cos(phase)) + abs(spec.y)*roll);
          filament = vec2(.24*sin(phase*.72),.25*cos(phase*.59+.75));
          gl_Position = projectionMatrix*q;
          haze = vec4(sign(spec.y), t, jet, amount*fade(t,jet)
               * signalAt(t,seed,jet) * mix(.43,.39,jet)
               * smoothstep(.03,.48,facing) * step(.0001,speed));
        }`,
      fragmentShader: `
        varying vec4 haze;
        varying vec2 filament;
        void main() {
          float x = abs(haze.x);
          float cover = 1.0-smoothstep(0.0,1.0,x);
          float core = 1.0-smoothstep(0.0,.35,x);
          float wisps = 1.0-smoothstep(.0,.19,abs(haze.x-filament.x))
                      + 1.0-smoothstep(.0,.22,abs(haze.x-filament.y));
          float alpha = haze.w * (.64*cover + .14*core + .17*wisps);
          gl_FragColor=vec4(mix(vec3(.94,.985,1.),vec3(.73,.90,1.),haze.z),alpha);
        }`,
    }));
    sheet.material.forceSinglePass = true;
    // The secondary layer uses stratified samples along the same curves.
    // No random reseeding between frames; individual samples stay very faint.
    const cloud = new T.Points(geometry, new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms,
      vertexShader: common + `
        attribute vec3 samplePath;
        varying float opacity;
        void main(){
          float t=samplePath.x, seed=samplePath.y, jet=samplePath.z;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_PointSize=clamp(pixel*mix(.036,.025,jet),2.,22.);
          opacity=amount*fade(t,jet)*signalAt(t,seed,jet)*mix(.035,.044,jet);
        }`,
      fragmentShader: `
        varying float opacity;
        void main(){
          vec2 d=gl_PointCoord*2.-1.;
          float u=max(0.,1.-dot(d,d));
          gl_FragColor=vec4(.94,.98,1.,opacity*u*u);
        }`,
    }));
    const lines = new T.LineSegments(lineData, new T.LineBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false,
    }));
    for (const o of [sheet, cloud, lines]) {
      o.frustumCulled = false;
      scene.add(o);
    }
    lines.renderOrder = 2;
    for (let row = 0; row < count; row++)
      for (let k = 0; k < steps; k++) {
        const i = 2 * (row * (steps + 1) + k);
        indexes.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
      }
    ribbon.setIndex(indexes);
    function bake(path, jetPath, forward) {
      const vec = new V();
      let n = 0;
      for (let row = 0; row < count; row++) {
        const start = row * (steps + 1);
        const jet = row >= streams;
        const seed = row * 2.39996;
        for (let k = 0; k <= steps; k++) {
          const i = start + k, t = k / steps;
          widths[i] = jet ? jetPath(centres[i], t, row - streams, arms) : path(centres[i], t, row);
        }
        for (let k = 0; k <= steps; k++) {
          const i = start + k, t = k / steps, p = centres[i];
          // A wide strip must not turn inside out when a wake bends toward
          // the eye. Smooth its normal, then follow the mean flow downstream.
          const bevel = jet ? 2 : 4;
          vec.subVectors(
            centres[start + Math.min(steps, k + bevel)],
            centres[start + Math.max(0, k - bevel)],
          ).normalize();
          if (!jet) vec.lerp(forward, 0.27 + 0.73 * T.MathUtils.smoothstep(t, 0.53, 0.76)).normalize();
          for (const sign of [-1, 1]) {
            const j = 2 * i + Number(sign === 1);
            position.setXYZ(j, p.x, p.y, p.z);
            tangent.setXYZ(j, vec.x, vec.y, vec.z);
            spec.setXYZW(j, t, sign * widths[i], seed, +jet);
          }
          if (!jet && k < steps)
            for (const j of [i, i + 1]) {
              const q = centres[j], f = (j - start) / steps;
              track.setXYZ(n, q.x, q.y, q.z);
              strength.setXYZW(n++, 0.24, 0.77, 0.94, 0.39 * Math.min(1, f * 9, (1 - f) * 4));
            }
        }
      }
      for (const a of [position, tangent, spec, track, strength]) a.needsUpdate = true;
    }
    function settings(speed, drive, density) {
      uniforms.flow.value = speed * 0.022;
      uniforms.motor.value = drive * 0.54;
      uniforms.amount.value = density;
      sheet.visible = density > 0 && (speed > 0 || drive > 0);
      ribbon.setDrawRange(0, (drive ? count : streams) * steps * 6);
      const horizontal = speed ? Math.floor(3000 * density) : 0;
      const vertical = drive ? Math.floor(1400 * density) : 0;
      const p = new V();
      for (let i = 0; i < horizontal + vertical; i++) {
        const jet = i >= horizontal;
        const row = jet ? streams + (i - horizontal) % (count - streams) : i % streams;
        const t = (i * 0.618034) % 1;
        const k = Math.floor(t * steps), j = row * (steps + 1) + k;
        p.lerpVectors(centres[j], centres[j + 1], t * steps - k);
        const scatter = widths[j] * 0.52;
        dots.setXYZ(
          i,
          p.x + scatter * Math.sin(i * 5),
          p.y + scatter * Math.cos(i * 3),
          p.z + scatter * Math.sin(i),
        );
        sample.setXYZ(i, t, row * 2.39996, +jet);
      }
      dots.needsUpdate = sample.needsUpdate = true;
      geometry.setDrawRange(0, horizontal + vertical);
    }
    return { sheet, cloud, lines, centres, uniforms, bake, settings, steps, streams };
  }
  function rig(d) {
    const scene = new T.Scene(),
      m = buildAirframe(d.id, d);
    const span = viewer.model.span;
    m.root.scale.setScalar(1 / span);
    const light = new T.DirectionalLight(0xfff5ec, 2.1);
    light.position.set(-3, 5, -4);
    const rim = new T.DirectionalLight(0x71dfff, 1.2);
    rim.position.set(2, 3, 4);
    const floor = new T.GridHelper(3, 24, 0x294b62, 0x1b364b);
    floor.position.y = -0.46;
    floor.material.transparent = true;
    floor.material.opacity = 0.62;
    floor.material.depthWrite = false;
    scene.add(m.root, light, rim, new T.HemisphereLight(0xffffff, 0x6e8eb4, 1.4), floor);
    const arrows = [0x69efb8, 0x53d8ff, 0xff9950].map(
      (c) => new T.ArrowHelper(new V(0, 1, 0), new V(), 0.3, c, 0.045, 0.024),
    );
    scene.add(...arrows);
    for (const arrow of arrows)
      for (const piece of [arrow.line, arrow.cone]) {
        piece.material.depthTest = false;
        piece.material.transparent = true;
        piece.renderOrder = 4;
      }
    const forward = new V(),
      side = new V(),
      up = new V(0, 1, 0);
    const jets = m.rotors.map((r) => ({
      r,
      center: new V(),
      axis: new V(),
      u: new V(),
      v: new V(),
      radius: r.sweep / 2 / span,
    }));
    const mist = buildMist(scene, jets);
    const { cloud, lines } = mist;
    const body = m.body.children.find((n) => /^(Fuselage|下壳)/.test(n.name));
    const bounds = new T.Box3(), centre = new V(), radius = new V();
    const inv = Math.PI / 180;
    let speed, angle, drive, length, clearance, axis, offset;
    // The small central lanes split before the nose. Use the support radii
    // of the rotated fuselage box; a wing-span estimate would miss side wind.
    function path(p, t, row) {
      const z = 2.38 * (t - 0.5), s = z - axis;
      const sign = row % 2 ? 1 : -1;
      const band = Math.floor(row / 2);
      const lane = [0.018, 0.080, 0.17, 0.28, 0.39][band];
      const h = [0.015, -0.034, 0.069, -0.069, 0.018][band];
      const upstream = T.MathUtils.smoothstep(s, -length - 0.38, -length);
      const downstream = T.MathUtils.smoothstep(s, length, length + 0.56);
      const split = upstream * (1 - downstream);
      const edge = Math.hypot(clearance, lane) + 0.024 + 0.017 * band;
      const wake = T.MathUtils.smoothstep(s, length, length + 0.68);
      const spread = wake * (0.04 + 0.07 * lane);
      const trail = Math.sin(9 * s + row * 2.45);
      p.copy(forward).multiplyScalar(z)
        .addScaledVector(side, offset * split + sign * (lane + (edge - lane) * split + spread)
          + spread * trail * 0.43)
        .addScaledVector(up, centre.y + h + split * (0.12 * angle + 0.011 * sign)
          + wake * (0.029 * Math.sin(12 * s + row) - 0.036 * drive));
      return (0.045 + 0.008 * (band % 2)) * (1 + 0.4 * split + 1.75 * wake);
    }
    function jetPath(p, t, index, arms) {
      const jet = jets[Math.floor(index / arms)];
      const a = (index % arms) * 2 * Math.PI / arms + jet.r.sign * t * 1.32;
      const w = jet.radius * (0.54 + 0.21 * t);
      const depth = (0.19 + 1.12 * jet.radius) * drive;
      p.copy(jet.center)
        .addScaledVector(jet.axis, t * depth)
        .addScaledVector(jet.u, w * Math.cos(a))
        .addScaledVector(jet.v, w * Math.sin(a))
        .addScaledVector(forward, speed * t * t * 0.011);
      return jet.radius * (0.42 + 0.48 * t);
    }
    let cache;
    function configure(input, result) {
      angle = input.alpha * inv;
      speed = input.wind;
      drive = Math.sqrt(d.inputs.drive / 100);
      forward.set(Math.sin(input.direction * inv), 0, Math.cos(input.direction * inv));
      side.set(forward.z, 0, -forward.x);
      const key = [angle, speed, input.direction, drive, result.area].join();
      if (cache !== key) {
        cache = key;
        m.root.rotation.x = angle;
        m.root.updateMatrixWorld(true);
        bounds.setFromObject(body, true);
        bounds.getCenter(centre);
        bounds.getSize(radius).multiplyScalar(0.5);
        const support = (v) => Math.abs(v.x) * radius.x + Math.abs(v.z) * radius.z;
        length = support(forward);
        clearance = support(side) + 0.013 * Math.sqrt(result.area / aero.presets[d.id].area);
        axis = centre.dot(forward);
        offset = centre.dot(side);
        for (const jet of jets) {
          jet.r.node.getWorldPosition(jet.center);
          jet.axis.copy(jet.r.axis).transformDirection(m.body.matrixWorld).negate();
          jet.u.copy(jet.r.radial).transformDirection(m.body.matrixWorld);
          jet.v.crossVectors(jet.axis, jet.u).normalize();
        }
        mist.bake(path, jetPath, forward);
      }
      mist.settings(speed, $("jets").checked ? drive : 0, +$("density").value / 100);
      lines.visible = $("paths").checked && speed > 0;
      const force = $("forces").checked;
      const lengths = [
        0.24 * Math.min(result.ratio, 2.2),
        0.2 + speed * 0.014,
        Math.min(0.52, 0.18 + Math.sqrt(result.drag / result.weight) * 0.5),
      ];
      arrows.forEach((arrow, i) => {
        arrow.visible = force && (i ? speed > 0 : drive > 0);
        arrow.position.set(0, i === 1 ? 0.44 : 0, 0);
        if (i === 1) arrow.position.addScaledVector(forward, -0.55);
        if (i === 2) arrow.position.addScaledVector(forward, 0.1);
        arrow.setDirection(i ? forward : up.clone().applyQuaternion(m.root.quaternion));
        arrow.setLength(lengths[i], 0.055, 0.032);
      });
    }
    function draw() {
      mist.uniforms.clock.value = time;
      mist.uniforms.pixel.value = canvas.height / (camera.top - camera.bottom);
      for (const { r } of jets)
        r.node.quaternion.setFromAxisAngle(r.axis, time * drive * r.sign * 3);
      renderer.render(scene, camera);
    }
    return { draw, configure, cloud, lines, arrows, m, scene, jets, mist, bounds };
  }
  const rigs = (system.rigs = [rig(Lab.base), rig(Lab.design)]);
  // Keep the largest rotor envelope in view, including the shield. The same
  // scale applies to both sides, so changing span does not rescale one plane.
  let extent;
  function render() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      both = $("both").checked;
    if (!w || !h) return;
    const width = both ? Math.floor(w / 2) : w;
    const scale = Math.max(extent, (extent * h) / width) / zoom;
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
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    if (both) {
      renderer.setViewport(0, 0, width, h);
      renderer.setScissor(0, 0, width, h);
      rigs[0].draw();
    }
    renderer.setViewport(w - width, 0, width, h);
    renderer.setScissor(w - width, 0, width, h);
    rigs[1].draw();
    renderer.setScissorTest(false);
    system.frames++;
  }
  function refresh() {
    $("originalTag").hidden = !$("both").checked;
    $("channel").classList.toggle("solo", !$("both").checked);
    $("smoke").textContent = $("density").value + "%";
    $("flowState").textContent = Lab.inputs.wind
      ? ($("both").checked ? "两侧共用风况和视角。" : "当前设计。") + "下洗随动力与桨径变化。"
      : "零来流 · 水平输运停止，通电旋翼仍产生下洗。";
    [Lab.original, Lab.result].forEach((r, i) => {
      $(i ? "adaptedTag" : "originalTag").innerHTML =
        `<strong>${i ? "当前" : "原厂"}</strong><span>阻力 <b>${fmt(r.drag)}</b> N</span>`;
      rigs[i].configure(Lab.inputs, r);
    });
    extent = 0.73;
    for (const rig of rigs) {
      for (const j of rig.jets) {
        const pad = rig.m.structure.state.shield === "none" ? 0.025 : 0.048;
        extent = Math.max(extent, j.center.length() + j.radius + pad);
      }
    }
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
    yaw = -0.91;
    tilt = 0.53;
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
    renderer.dispose();
    renderer.forceContextLoss();
    Lab.wind = null;
  };
});
