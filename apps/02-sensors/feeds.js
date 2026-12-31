const el = (id) => document.getElementById(id),
  $ = el;
const payload = (() => {
  if (!location.hash) return null;
  try {
    const p = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    const frame =
      p.frame?.trials || /^frame[0-9]{1,16}$/.test(p.airframe)
        ? Lab.validateFrame(p.frame)
        : null;
    const airframe = frame
      ? { ...Lab.templateOf(frame), ...frame }
      : Lab.airframes[p.airframe];
    if (
      !airframe ||
      (frame?.trials && p.airframe !== frame.base) ||
      typeof p.scenario !== "string" ||
      !Array.isArray(p.items) ||
      (!Lab.supportsDevices(airframe) && p.items.length !== 0) ||
      p.items.length > airframe.slots.length
    )
      return null;
    if (Object.hasOwn(Lab.missions, p.scenario)) delete p.scene;
    else if (/^scene[0-9]{1,16}$/.test(p.scenario))
      p.scene = Lab.validateScene(p.scene);
    else return null;
    for (const item of p.items) {
      item.device = Lab.upgradeLens(item.device);
      Lab.validate(item.device);
      const slot = airframe.slots.find((s) => s.id === item.id);
      if (!slot?.accept.includes(item.device.kind)) return null;
      item.slot = slot;
    }
    if (p.gimbal) Lab.validatePod(p.gimbal, p.items);
    if (p.faults) FaultSim.validate(p.faults, p.items);
    if (frame) p.frame = frame;
    return p;
  } catch {
    return null;
  }
})();
const feeds = (() => {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 640;
  const g = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const probe = new THREE.PerspectiveCamera(60, 1, 0.6, 11000);
  probe.layers.enable(1);
  const env = payload?.scene ?? Lab.missions[payload?.scenario];
  const origin = new THREE.Vector2();
  let version = 0,
    sweepStart = 0,
    lastEcho = -1;
  let current = null,
    revision = 0,
    lastPaint = -1,
    lastKey = "",
    info = "";
  let check = [],
    targets = [],
    reading = null;
  const beacons = DeviceScreen.fixtures(),
    tags = DeviceScreen.markers(el("hotspots"));
  beacons.visible = false;
  function locate(start, siteIndex) {
    if (!payload) return;
    targets = Perception.targets(
      start,
      siteIndex,
      payload.scenario === "fire",
      env.targets,
    );
    DeviceScreen.place(beacons, targets);
    restart();
  }
  let aim = null,
    lens = {},
    lock = "",
    board = false,
    restored = null;
  const pod = structuredClone(payload?.gimbal);
  if (pod)
    podControls(el("podPreview"), pod, () => {
      revision++;
    });
  const optical = () => ["rgb", "laser"].includes(current?.device.kind);
  const activeDevice = () =>
    current.device.kind === "rgb"
      ? { ...current.device, ...lens }
      : current.device;
  function boardState() {
    el("blockTarget").setAttribute("aria-pressed", board);
    el("blockTarget").textContent = board ? "移除挡板" : "T1 前加挡板";
    const m =
      optical() &&
      DeviceScreen.mount(Lab.aimed(current.slot, pod), pos, yaw, targets);
    Sight.setBoard(board && m, m.origin, targets[0]);
  }
  el("blockTarget").onclick = () => {
    board = !board;
    boardState();
  };
  function clearLens() {
    lens = {};
    lock = "";
    aim = null;
    board = false;
    el("beam").hidden = true;
    el("blockTarget").hidden = !optical() || !targets.length;
    boardState();
    if (current?.device.kind !== "rgb") return;
    const d = current.device;
    el("resolution").replaceChildren(
      ...Lab.special.rgb.resolution[1].map((v) => new Option(v, v)),
    );
    for (const id of ["focusM", "opticalZoom", "resolution"])
      el(id).value = d[id];
    el("focusM").disabled = false;
    el("lockFocus").replaceChildren(
      new Option("手动对焦", ""),
      ...targets.map((t) => new Option("对焦 " + t.id, t.id)),
    );
  }
  for (const id of ["focusM", "opticalZoom", "resolution"]) {
    el(id).oninput = (e) => {
      if (id === "resolution") lens.resolution = e.target.value;
      else if (e.target.value && e.target.validity.valid)
        lens[id] = e.target.valueAsNumber;
    };
    el(id).onchange = (e) => {
      e.target.value = activeDevice()[id];
    };
  }
  el("lockFocus").onchange = (e) => {
    lock = e.target.value;
    el("focusM").disabled = !!lock;
  };
  // Only taps on the right image select a beam. A drag elsewhere still moves the pilot view.
  let down;
  const right = el("right");
  right.addEventListener("pointerdown", (e) => {
    if (current?.device.kind !== "laser" || !e.isPrimary || e.button !== 0)
      return;
    e.stopPropagation();
    right.setPointerCapture(e.pointerId);
    down = [e.clientX, e.clientY];
  });
  right.addEventListener("pointercancel", () => (down = null));
  right.addEventListener("pointerup", (e) => {
    if (!down || current?.device.kind !== "laser") return;
    const [x, y] = down;
    down = null;
    if (Math.hypot(x - e.clientX, y - e.clientY) > 6) return;
    const r = right.getBoundingClientRect();
    aim = [
      (x - r.left) / r.width,
      (((y - r.top) / r.height - 0.5) * r.height) / r.width,
    ];
  });
  function restart() {
    clearLens();
    sweepStart = performance.now();
    lastEcho = -1;
    lastPaint = -1;
    lastKey = "";
    reading = null;
    el("readings").disabled = true;
    el("inspection").close();
  }
  el("zero").onclick = restart;
  el("closeReadings").onclick = () => el("inspection").close();
  el("readings").onclick = () => {
    if (!current || !reading) return;
    const d = { ...fault.device, ...lens };
    el("readTitle").textContent = Lab.kinds[d.kind] + "读数快照";
    displayParts(el("readContext"), [
      current.id + " 位 · " + d.name,
      site.selectedOptions[0].text,
      el("conditions").textContent,
      fault.label,
    ]);
    const list = el("readRows");
    list.replaceChildren();
    function row(title, value, warn) {
      const line = document.createElement("div"),
        span = document.createElement("span");
      line.textContent = title;
      span.textContent = value;
      if (warn) line.className = "alert";
      line.append(span);
      list.append(line);
    }
    const req = Lab.requirement(env, d);
    row(req.label, req.value, req.warn);
    function pair(label, a, other, b) {
      const line = document.createElement("div");
      line.className = "pairReading";
      displayParts(line, [label, a, other, b]);
      list.append(line);
    }
    const targetsById = new Map();
    function target(id, reference, result, warn) {
      const line = document.createElement("div");
      line.className = "readTarget" + (warn ? " alert" : "");
      displayParts(line, [id, reference, result]);
      targetsById.set(id, line);
    }
    if (d.range)
      pair(
        "量程",
        d.range.toLocaleString("zh-CN") + " m",
        "水平视场",
        +Lab.fov(d).toFixed(1) + "°",
      );
    for (const t of check)
      if (t.miss)
        target(t.id, "斜距 " + t.distance.toFixed(1) + " m", t.miss, true);
    if (d.kind === "laser") {
      if (reading.active)
        row(
          "主动测距",
          Sight.format(reading.active),
          reading.active.state !== "命中",
        );
      pair("测距误差", "±" + d.errorM + " m", "固定偏差", d.biasM + " m");
      for (const t of reading.hits)
        target(
          t.id,
          "参考 " + t.distance.toFixed(2) + " m",
          t.measured.toFixed(2) + " m",
        );
    } else if (d.kind === "rgb") {
      pair("变焦", d.opticalZoom + "×", "对焦", d.focusM + " m");
      row("分辨率", d.resolution);
      for (const t of reading.targets)
        target(
          t.id,
          "深度 " + Math.round(t.depth) + " m",
          t.detail + " · " + t.pixels.toFixed(1) + " px",
          !t.resolved,
        );
      row("曝光补偿", d.ev + " EV");
      row("饱和度", d.saturation + "%");
      row("检出标靶", reading.targets.map((t) => t.id).join("、") || "无");
    } else if (d.kind === "thermal") {
      row("目标测温范围", d.targetMin + " ~ " + d.targetMax + " °C");
      row("精度", "±" + d.errorC + " °C");
      for (const t of reading) {
        target(
          t.id,
          "参考 " + t.temp + " °C　" + Math.round(t.distance) + " m",
          t.limit || t.measured.toFixed(2) + " °C",
          t.limit,
        );
      }
      if (!reading.length) row("视场与量程内", "无热源");
      row("设备工作温度", d.low + " ~ " + d.high + " °C");
    } else if (d.kind === "night") {
      row("输入相对照度", (reading.light * 100).toFixed(1) + " %");
      row("增益", d.gainDb + " dB · ×" + reading.amplification.toFixed(1));
      row("模拟分辨率", d.resolution + " px");
      row("设备噪声", d.noisePct + " %");
      if (!reading.targets.length) row("量程内标靶", "无");
      for (const t of reading.targets)
        target(t.id, "斜距 " + Math.round(t.distance) + " m", "检出");
    } else if (d.kind === "radar") {
      pair("扫频", d.scanHz + " Hz", "测距误差", "±" + d.errorM + " m");
      row("告警距离", d.alertM + " m");
      for (const t of reading.hits) {
        target(
          t.id,
          "方位 " +
            t.bearing.toFixed(1) +
            "°　参考斜距 " +
            t.distance.toFixed(1) +
            " m",
          "测量 " + t.measured.toFixed(1) + " m" + (t.alert ? "　告警" : ""),
          t.alert,
        );
      }
      if (!reading.hits.length) row("视场与量程内", "无回波");
    } else {
      pair(
        "参考航向",
        reading.reference.toFixed(3) + "°",
        "模拟航向",
        reading.measured.toFixed(3) + "°",
      );
      row(
        "初始误差（精度 ±" + d.headingError + "°）",
        reading.initial.toFixed(4) + "°",
      );
      row("零偏累积（" + d.bias + " °/s）", reading.bias.toFixed(4) + "°");
      row("漂移累积（" + d.drift + " °/h）", reading.drift.toFixed(5) + "°");
      pair(
        "计时",
        reading.seconds.toFixed(1) + " s",
        "累计误差",
        reading.error.toFixed(5) + "°",
      );
    }
    for (const t of check)
      if (targetsById.has(t.id)) list.append(targetsById.get(t.id));
    const forecast = el("forecast");
    forecast.open = false;
    forecast.hidden = d.kind !== "inertial";
    if (!forecast.hidden) {
      const body = el("trend");
      body.replaceChildren();
      for (const seconds of [0, 60, 600, 3600]) {
        const t = Perception.inertial(d, reading.reference, seconds);
        const line = body.insertRow();
        for (const value of [
          seconds / 60,
          t.initial,
          t.bias,
          t.drift,
          t.error,
        ]) {
          line.insertCell().textContent =
            line.cells.length === 1 ? value : value.toFixed(4);
        }
      }
    }
    el("readNotes").textContent = {
      rgb: "按标靶像素直径和离焦估算辨识。",
      laser: "点击测最近建筑、地面或挡板。标靶按中心测距。",
      thermal: "仅编号热源可测温。",
      night: "按标称宽高的一半采样。",
      radar: "左负右正，橙色表示告警。",
      inertial: "初始误差取设定精度的 60%。",
    }[d.kind];
    el("inspection").showModal();
  };
  function settings() {
    if (env) {
      if (env.site) {
        site.value = env.site;
        el("fog").value = env.fog;
      }
      sky.value = env.sky;
      hour.value = env.hour;
    }
  }
  function sync() {
    document.body.classList.toggle("device", !!current);
    const device = current?.device;
    document.body.dataset.kind = device?.kind || "";
    const screen = device && ["radar", "inertial"].includes(device.kind);
    el("podPreview").hidden = !pod?.channels.includes(current?.id);
    el("lensTools").hidden = device?.kind !== "rgb";
    el("blockTarget").hidden = !optical() || !targets.length;
    el("effects").hidden = !!screen;
    document.dispatchEvent(new Event("feedChange"));
    el("clear").hidden = !!screen;
    el("exterior").hidden = !screen;
    el("legend").hidden = device?.kind !== "thermal";
    if (device?.kind === "thermal") {
      el("tempLow").textContent = device.targetMin + " °C";
      el("tempHigh").textContent = device.targetMax + " °C";
    }
    beacons.visible = !!current;
    el("readings").hidden = !current;
    el("zero").hidden = current?.device.kind !== "inertial";
    for (const t of tags) t.hidden = true;
    const title = el("right").querySelector("b");
    title.lastChild.textContent = current
      ? " " + Lab.kinds[current.device.kind] + " · 模拟"
      : " 传感器模拟";
    el("optics").hidden = !!current || perspective.value !== "pilot";
    if (!current) {
      el("feedInfo").textContent = "";
      el("hint").textContent =
        perspective.value === "pilot"
          ? "拖动转头 · 双击回正 ｜ 视线中心按绿光估算，材料、眩光与高度均未标定。"
          : "拖动环绕 · 滚轮缩放 ｜ 舱外不应用舱窗模型。";
    }
    if (current)
      el("hint").textContent = {
        rgb: "模拟可见光相机 · 按投影视场和量程标记目标。",
        laser: "编号标靶模拟测距，灰度外景辅助定位。",
        night: "框选标靶仅按视场与量程筛选。",
        thermal: "仅编号标靶模拟测温，伪彩背景不测温。",
        radar: "相对安装方向 · 橙色为距离告警，每轮最多一声。",
        inertial: "悬停参考 · 重新计时可观察误差累积。",
      }[current.device.kind];
  }
  addEventListener("message", (event) => {
    if (
      !payload ||
      event.source !== parent ||
      event.data?.type !== "sensorView"
    )
      return;
    const item = payload.items.find((d) => d.id === event.data.mode);
    if (!item && event.data.mode !== "") return;
    current = item || null;
    version = event.data.version;
    restart();
    if (
      restored &&
      restored.id === current?.id &&
      current.device.kind === "rgb"
    ) {
      const next = { ...current.device, ...restored.lens };
      Lab.validate(next);
      lens = restored.lens;
      for (const id of ["focusM", "opticalZoom", "resolution"])
        el(id).value = next[id];
      lock = restored.lock;
      el("lockFocus").value = lock;
      el("focusM").disabled = !!lock;
    }
    restored = null;
    revision++;
    sync();
  });
  const timeline = FaultSim.timeline();
  let sim = 0,
    configs = structuredClone(payload?.faults || {}),
    fault;
  function resetFaults(resetPod = false) {
    sim = 0;
    if (pod && resetPod) {
      Object.assign(pod, payload.gimbal);
      podControls(el("podPreview"), pod, () => {
        revision++;
      });
    }
    timeline.reset();
    configs = structuredClone(payload?.faults || {});
  }
  addEventListener("message", (e) => {
    if (!payload || e.source !== parent || e.data?.type !== "configureFault")
      return;
    const { id, faults } = e.data;
    if (Object.keys(faults).length) FaultSim.validate(faults, payload.items);
    payload.faults = faults;
    if (!id) resetFaults();
    else {
      timeline.reset(id);
      if (faults[id])
        configs[id] = { ...faults[id], at_ms: sim + faults[id].at_ms };
      else delete configs[id];
    }
    el("inspection").close();
  });
  function capture(now, dt) {
    if (!payload) return;
    sim += dt * 1000;
    const { outputs, alarms } = timeline.tick(payload.items, configs, sim, {
      ...env,
      sky: sky.value,
      fog: +el("fog").value,
    });
    if (alarms.length)
      parent.postMessage({ type: "faultCue", ids: alarms }, "*");
    fault = outputs[current?.id];
    const label = fault?.label || "";
    if (el("faultState").textContent !== label)
      el("faultState").textContent = label;
    el("right").classList.toggle("invalid", !!fault?.invalid);
    if (!current) return;
    if (fault.invalid) {
      reading = null;
      check = [];
      lastKey = "";
      lastPaint = -1;
      el("inspection").close();
      el("readings").disabled = true;
      el("beam").hidden = true;
      for (const t of tags) t.hidden = true;
      el("feedInfo").textContent = "";
      uniforms.deviceMode.value = 3;
      g.fillStyle = "#08192a";
      g.fillRect(0, 0, 960, 640);
      g.fillStyle = "#ffbf73";
      g.font = "bold 38px Microsoft YaHei";
      g.textAlign = "center";
      g.fillText("无有效数据", 480, 320);
      g.textAlign = "left";
      texture.needsUpdate = true;
      revision++;
      return;
    }
    const d =
      current.device.kind === "rgb"
        ? { ...fault.device, ...lens }
        : fault.device;
    const seconds = Math.max(0, now - sweepStart) / 1000;
    if (!uniforms.inCabin.value) uniforms.halfFov.value.set(camera.aspect, 1);
    // Render a fixed airframe sensor, independently of the pilot's head pose.
    if (["night", "thermal", "rgb", "laser"].includes(d.kind)) {
      const mount = DeviceScreen.mount(
        Lab.aimed(current.slot, pod),
        pos,
        yaw,
        targets,
      );
      probe.far = camera.far;
      DeviceScreen.aim(probe, mount, Lab.fov(d), w / h);
      if (d.kind === "rgb" && lock) {
        const t = mount.points.find((t) => t.id === lock);
        if (t) {
          const z = -new T.Vector3()
            .copy(t)
            .applyMatrix4(probe.matrixWorldInverse).z;
          if (z >= 10 && z <= 10000)
            el("focusM").value = d.focusM = lens.focusM = Math.round(z);
        }
      }
      const visible = aircraft.group.visible;
      aircraft.group.visible = false;
      if (d.kind === "rgb")
        Sight.renderScene(w, h, () => renderer.render(scene, probe));
      else {
        renderer.render(scene, probe);
        renderer.copyFramebufferToTexture(origin, uniforms.sensorImage.value);
      }
      aircraft.group.visible = visible;
      uniforms.deviceMode.value = DeviceScreen.mode(d.kind);

      ({ reading, info, check } = DeviceScreen.image(
        d,
        probe,
        mount.points,
        tags,
        w,
        h,
        uniforms,
        sky.value,
      ));
      if (d.kind === "laser" && aim) {
        const [u, dy] = aim,
          v = 0.5 + (dy * w) / h;
        reading.active =
          v < 0 || v > 1
            ? { state: "视场外" }
            : Sight.reading(Sight.trace(probe, u, v), d);
        Sight.mark(
          el("beam"),
          u,
          T.MathUtils.clamp(v, 0.03, 0.97),
          reading.active,
        );
      }
    } else {
      check = [];
      uniforms.deviceMode.value = 3;
      if (d.kind === "radar") {
        const mount = DeviceScreen.mount(
          Lab.aimed(current.slot, pod),
          pos,
          yaw,
          targets,
        );
        check = DeviceScreen.coverage(d, null, mount.points);
        reading = Perception.radar(d, mount.points, seconds, lastEcho);
        if (reading.cue) {
          lastEcho = reading.cueScan;
          parent.postMessage(
            { type: "sensorEcho", version, alert: reading.cue === "alert" },
            "*",
          );
        }
      } else
        reading = Perception.inertial(d, T.MathUtils.radToDeg(yaw), seconds);
      info = DeviceScreen.draw(g, d, reading);
      texture.needsUpdate = true;
    }
    el("readings").disabled = false;
    if (now - lastPaint > 110 || lastPaint < 0) {
      lastPaint = now;
      if (uniforms.deviceMode.value !== 3) {
        // Reuse the exact device shader for the MFD miniature.
        uniforms.simulate.value = true;
        renderer.render(quad, screenCamera);
        g.drawImage(
          renderer.domElement,
          0,
          renderer.domElement.height - h,
          w,
          h,
          0,
          0,
          960,
          640,
        );
      }
      revision++;
    }
    const req = Lab.requirement(env, d);
    const parts = [req.warn ? req.value : ""];
    if (d.kind === "radar" || d.kind === "inertial") parts.push(info);
    else {
      parts.push(
        d.name,
        "量程 " + d.range + " m",
        "检出 " + (reading.targets || reading.hits || reading).length,
      );
      if (d.kind === "laser" && !aim) parts.push("点右图测距");
      if (d.kind === "rgb")
        parts.push(
          d.opticalZoom + "×",
          "可辨 " + reading.targets.filter((t) => t.resolved).length,
        );
    }
    const text = parts.join("\n");
    if (text !== lastKey) {
      lastKey = text;
      const infoBox = el("feedInfo");
      displayParts(infoBox, parts);
      infoBox.firstElementChild?.classList.toggle("alert", req.warn);
    }
  }
  // Preserve 01's cached navigation image when a device replaces it.
  const base = document.createElement("canvas");
  base.width = 640;
  base.height = 332;
  let painted = -1;
  function paint(changed) {
    if (!payload || (!changed && painted === revision)) return false;
    painted = revision;
    const c = el("displays").getContext("2d");
    if (changed)
      base
        .getContext("2d")
        .drawImage(c.canvas, 744, 31, 640, 332, 0, 0, 640, 332);
    else c.drawImage(base, 744, 31);
    c.save();
    c.translate(744, 31);
    if (current) {
      c.fillStyle = "#071b28";
      c.fillRect(0, 0, 640, 332);
      c.drawImage(canvas, 0, 0, 960, 640, 0, 40, 402, 292);
      c.fillStyle = "#69f5dc";
      c.font = "bold 22px Microsoft YaHei";
      c.fillText(Lab.kinds[current.device.kind] + " · 模拟", 414, 105);
      c.fillStyle = "white";
      const d = activeDevice();
      c.fillText(d.name, 414, 155, 215);
      c.fillText(
        d.range
          ? "量程 " + d.range + " m"
          : "航向 " + (reading?.measured?.toFixed(2) || "—") + "°",
        414,
        200,
      );
      if (d.range)
        c.fillText("水平视场 " + +Lab.fov(d).toFixed(1) + "°", 414, 240);
      c.fillText("功耗 " + d.watts + " W", 414, d.range ? 280 : 240);
    }
    if (payload.items.length) {
      c.fillStyle = "#112334";
      c.fillRect(0, 0, 640, 40);
      c.font = "bold 21px Microsoft YaHei";
      const pages = [
        ["", "导航"],
        ...payload.items.map((i) => [i.id, Lab.kinds[i.device.kind]]),
      ];
      pages.forEach(([id, k], i) => {
        c.fillStyle = (current?.id || "") === id ? "#5cfff0" : "#a2bed2";
        c.fillText(
          id + " " + k,
          8 + (i * 640) / pages.length,
          28,
          640 / pages.length - 12,
        );
      });
    }
    c.restore();
    return true;
  }
  return {
    get pod() {
      return pod;
    },
    lensState() {
      return current?.device.kind === "rgb"
        ? { id: current.id, lens, lock }
        : null;
    },
    restoreLens(value) {
      restored = value;
    },
    settings,
    resetFaults,
    get fault() {
      return fault;
    },
    restart,
    locate,
    get reading() {
      return reading;
    },
    sync,
    paint,
    capture,
    texture,
    get current() {
      return current;
    },
  };
})();
