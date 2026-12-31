// Offline A/B bench. The shared 01 environment expects a stationary observer.
const pos = new T.Vector3(),
  aircraft = { group: new T.Group() };
const bench = (() => {
  const embedded = parent !== window;
  document.body.classList.toggle("embedded", embedded);
  let suspended = embedded,
    moreNumbers = false;
  const $ = (id) => document.getElementById(id);
  const sound = sensorSound(false),
    beacons = DeviceScreen.fixtures();
  const baseline = {
    rgb: ["A", "color", "ev", 1],
    laser: ["B", "laser", "biasM", 12],
    night: ["A", "nv", "gainDb", 40],
    thermal: ["B", "ir", "targetMax", 850],
    radar: ["C", "rd", "alertM", 500],
    inertial: ["D", "imu", "drift", 180],
  };
  const notes = {
    night: "绿通道均值越高，画面越亮。",
    thermal: "仅测编号热源的温度。",
    radar: "橙色回波表示距离告警。",
    inertial: "累计误差含初始误差、零偏和漂移。",
    rgb: "辨识取决于像素与对焦，计入遮挡。",
    laser: "点选表面测距，标靶按中心测距。",
  };
  let library = { ...Lab.stock },
    kind = "night",
    seconds = 0,
    paused = false,
    dirty = true,
    ready = false,
    previous = null,
    readingTime = 0,
    mount,
    angle;
  const inputs = () =>
    Object.entries({ ...Lab.fields, ...Lab.special[kind] }).filter(
      ([k]) =>
        !["kg", "watts", "low", "high"].includes(k) &&
        !(kind === "inertial" && ["range", "fov"].includes(k)),
    );
  const imageMode = () => ["night", "thermal", "rgb", "laser"].includes(kind);
  let timeout;
  function notify(text) {
    clearTimeout(timeout);
    $("status").textContent = text;
    timeout = setTimeout(() => {
      $("status").textContent = "";
    }, 3200);
  }
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  function resetAudio() {
    sound.stop();
    for (const s of sides) s.lastCue = null;
  }
  const sides = ["A", "B"].map((id, i) => {
    const panel = $("panel").content.firstElementChild.cloneNode(true);
    $("panels").append(panel);
    const select = panel.querySelector("select"),
      canvas = panel.querySelector("canvas"),
      button = panel.querySelector("button");
    select.id = "model" + id;
    select.setAttribute("aria-label", id + " 型号");
    panel.querySelector("strong").textContent = id;
    button.id = "tune" + id;
    button.setAttribute("aria-label", "调参 " + id);
    const s = {
      id,
      panel,
      select,
      canvas,
      g: canvas.getContext("2d", { willReadFrequently: true }),
      tags: DeviceScreen.markers(panel.querySelector(".marks")),
      metrics: panel.querySelector(".metrics"),
    };
    select.onchange = () => assign(s, select.value);
    button.onclick = () => edit(s);
    return s;
  });
  const aids = comparisonAids(sides, $("zoom"));
  function assign(s, key, device = library[key]) {
    s.key = key;
    s.select.value = key;
    s.d = { ...device };
    s.panel.querySelector(".modified").hidden = !inputs().some(
      ([k]) => s.d[k] !== library[key][k],
    );
    resetAudio();
    dirty = true;
  }
  function options() {
    for (const s of sides) {
      s.select.replaceChildren(
        ...Object.entries(library)
          .filter(([, d]) => d.kind === kind)
          .map(([key, d]) => new Option(d.name, key)),
      );
      if (s.key) s.select.value = s.key;
    }
  }
  function example() {
    $("benchFault").value = "";
    const [, key, field, value] = baseline[kind];
    assign(sides[0], key);
    assign(sides[1], key, { ...library[key], [field]: value });
  }
  const scenarios = new Map([
    ["", { site: "air", hour: 21, sky: "晴", fog: 0 }],
  ]);
  const activeScene = () => scenarios.get($("scenario").value);
  function register(scene, select) {
    let id = [...scenarios].find(
      ([, s]) => JSON.stringify(scene) === JSON.stringify(s),
    )?.[0];
    if (!id) {
      id = String(scenarios.size);
      const names = [...$("scenario").options].map((o) => o.text);
      let label = scene.name;
      for (let n = 2; names.includes(label); n++)
        label = scene.name + " (" + n + ")";
      $("scenario").add(new Option(label, id));
      scenarios.set(id, scene);
      $("sceneChoice").hidden = false;
    }
    if (select) $("scenario").value = id;
  }
  function useScene() {
    $("site").value = activeScene().site;
    station();
    restoreEnvironment();
    seconds = 0;
    previous = null;
  }
  $("scenario").onchange = useScene;
  let frame = null,
    preferred = {},
    reference = "";
  function mountChoices() {
    const list = $("mountChoice");
    const candidates =
      frame?.slots.filter((s) => s.accept.includes(kind)) || [];
    $("mountLabel").hidden = !candidates.length;
    list.replaceChildren(
      ...candidates.map((s) => new Option(s.id + " · " + s.name, s.id)),
      new Option("Eve 标准位", ""),
    );
    if (
      preferred[kind] === "" ||
      candidates.some((s) => s.id === preferred[kind])
    )
      list.value = preferred[kind];
  }
  $("mountChoice").onchange = () => {
    preferred[kind] = $("mountChoice").value;
    station();
  };
  let board = false,
    beam = null;
  function clearBeam() {
    beam = null;
    for (const s of sides) s.panel.querySelector(".beam").hidden = true;
  }
  function barrier(on) {
    board = on;
    const btn = $("blockTarget");
    btn.hidden = !["rgb", "laser"].includes(kind) || !mount?.points.length;
    btn.textContent = on ? "移除挡板" : "T1 前加挡板";
    btn.setAttribute("aria-pressed", on);
    Sight.setBoard(on, mount?.origin, mount?.points[0]);
    dirty = true;
  }
  $("blockTarget").onclick = () => barrier(!board);
  sides.forEach((s) => {
    const screen = s.canvas.parentElement;
    screen.addEventListener("click", (e) => {
      if (kind !== "laser" || screen.classList.contains("inspect")) return;
      const r = screen.getBoundingClientRect(),
        slope = Math.tan((Lab.fov(s.d) * Math.PI) / 360);
      beam = [
        ((e.clientX - r.left) / r.width - 0.5) * slope,
        (((e.clientY - r.top) / r.height - 0.5) * slope * r.height) / r.width,
      ];
      dirty = true;
    });
  });
  function station() {
    const start = city.starts[$("site").value];
    pos.fromArray(start);
    angle = start[3];
    const targets = Perception.targets(
      start,
      $("site").selectedIndex,
      !!activeScene().fire,
      activeScene().targets,
    );
    DeviceScreen.place(beacons, targets);
    mountChoices();
    const custom = frame?.slots.find((s) => s.id === $("mountChoice").value);
    const slot =
      custom || Lab.airframes.eve.slots.find((s) => s.id === baseline[kind][0]);
    mount = slot.internal
      ? null
      : DeviceScreen.mount(slot, pos, T.MathUtils.degToRad(angle), targets);
    clearBeam();
    barrier(false);
    for (const s of sides)
      s.canvas.parentElement.classList.toggle("aiming", kind === "laser");
    reference = (custom ? frame.name : "Eve") + " · " + slot.id + " 位";

    displayParts($("hint"), [reference]);
    displayNumbers();
    resetAudio();
    dirty = true;
  }
  const experiments = new Map();
  function displayNumbers() {
    const required = !imageMode();
    $("numbers").hidden = required;
    $("numbers").setAttribute("aria-pressed", moreNumbers);
    document.body.classList.toggle("withNumbers", required || moreNumbers);
    displayParts($("selectedScene"), [
      activeScene().name,
      $("site").selectedOptions[0].text.split(" · ")[0],
      imageMode()
        ? $("sky").value + " " + $("hour").selectedOptions[0].text
        : "",
      imageMode() && +$("fog").value ? "雾 " + $("fog").value + "%" : "",
    ]);
  }
  $("numbers").onclick = () => {
    moreNumbers = !moreNumbers;
    displayNumbers();
    dirty = true;
  };
  for (const id of ["equal", "demo", "load"])
    $(id).addEventListener("click", () => $("conditionsPanel").hidePopover());
  function choose(next) {
    if (sides[0].d)
      experiments.set(
        kind,
        sides.map(({ key, d }) => ({ key, d })),
      );
    $("benchFault").value = "";
    kind = next;
    $("compactKind").value = next;
    for (const b of $("kinds").children)
      b.setAttribute("aria-pressed", b.id === kind);
    $("listen").hidden = kind !== "radar";
    $("environment").hidden = !imageMode();
    for (const s of sides) for (const t of s.tags) t.hidden = true;
    options();
    const previousPair = experiments.get(next);
    if (previousPair)
      previousPair.forEach(({ key, d }, i) => assign(sides[i], key, d));
    else example();
    station();
    seconds = 0;
    previous = null;
  }
  for (const [key, name] of Object.entries(Lab.kinds)) {
    const button = document.createElement("button");
    button.id = key;
    button.textContent = name;
    button.onclick = () => {
      if (kind !== key) choose(key);
    };
    $("compactKind").add(new Option(name, key));
    $("kinds").append(button);
  }
  $("compactKind").onchange = (e) => choose(e.target.value);
  $("conditionsPanel").ontoggle = (e) => {
    if (e.newState === "closed") $("experimentTools").open = false;
  };
  for (const key of Object.keys(Lab.sites))
    $("site").add(new Option(city.starts[key][4], key));
  $("site").onchange = station;
  $("channel").onchange = resetAudio;
  $("demo").onclick = example;
  $("equal").onclick = () => {
    $("benchFault").value = "";
    assign(sides[1], sides[0].key, sides[0].d);
  };
  $("load").onclick = () => $("file").click();
  function importLibrary(data) {
    const state = Lab.load(data),
      { custom, scenes, scenario } = state;
    frame = state.frames?.[state.airframe] || null;
    preferred = frame
      ? Object.fromEntries(
          Lab.evaluate(state).items.map((i) => [i.device.kind, i.slot.id]),
        )
      : {};
    for (const [id, scene] of Object.entries(scenes || {}))
      register(scene, id === scenario);
    let added = 0;
    for (const d of Object.values(custom)) {
      if (
        Object.values(library).some(
          (old) => JSON.stringify(old) === JSON.stringify(d),
        )
      )
        continue;
      const name = d.name;
      for (
        let n = 2;
        Object.values(library).some((old) => old.name === d.name);
        n++
      )
        d.name = name.slice(0, 21) + " (" + n + ")";
      library["local" + Object.keys(library).length] = d;
      added++;
    }
    return added;
  }
  // Read-only draft access. JSON import also works with isolated file origins.
  try {
    const raw = !embedded && localStorage.getItem("02.sensors.plans.3.draft");
    if (raw) importLibrary(JSON.parse(raw).document);
  } catch {
    notify("本地草稿不可用，可导入方案文件读取型号。");
  }
  if (location.hash) {
    try {
      const link = JSON.parse(decodeURIComponent(location.hash.slice(1)));
      if (link.frame) {
        frame = Lab.validateFrame(link.frame);
        preferred = { ...link.preferred };
        if (link.scene) register(Lab.validateScene(link.scene), true);
        else $("scenario").value = "";
      } else register(Lab.validateScene(link), true);
    } catch {
      notify("场景链接无效，请导入方案。");
    }
  }
  $("file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 512000) throw Error();
      const data = JSON.parse(await file.text());
      const n = importLibrary(data);
      options();
      station();
      if (data.parameters.editor.scenes) {
        if (data.parameters.editor.scenes[data.scenario_id]) useScene();
        notify("已载入场景库，新增 " + n + " 个型号");
        return;
      }
      if (frame) {
        notify("已载入 " + frame.name + " 的安装基准");
        return;
      }
      notify(
        n
          ? "新增 " + n + " 个自定义型号，请从对应类别选择。"
          : "没有新的自定义型号。",
      );
    } catch {
      notify("配置无效，已保留当前对比。");
    } finally {
      e.target.value = "";
    }
  };
  let editing, beforeEdit;
  function formValues(device) {
    $("inputs").replaceChildren();
    for (const [key, [title, min, max]] of inputs()) {
      const label = document.createElement("label");
      label.textContent = title;
      const menu = Array.isArray(min),
        field = document.createElement(menu ? "select" : "input");
      field.id = "param-" + key;
      if (menu) for (const v of min) field.add(new Option(v, v));
      else
        Object.assign(field, {
          type: "number",
          min,
          max,
          step: "any",
          title: min + " ~ " + max,
        });
      field.value = device[key];
      field.required = true;
      label.append(field);
      $("inputs").append(label);
    }
    $("error").textContent = "";
  }
  function edit(s) {
    editing = s;
    beforeEdit = s.d;
    $("editTitle").textContent = s.id + " · " + Lab.kinds[kind] + "临时调参";
    $("source").textContent = s.d.name + " · 实时预览";
    formValues(s.d);
    $("edit").showModal();
    displayParts(
      $("live"),
      Array.from($("diff").children, (el) => el.textContent),
    );
    if (innerWidth <= 760) s.panel.scrollIntoView({ block: "start" });
  }
  function cancelEdit() {
    assign(editing, editing.key, beforeEdit);
    $("edit").close();
  }
  $("edit").oncancel = (e) => {
    e.preventDefault();
    cancelEdit();
  };
  $("cancel").onclick = cancelEdit;
  $("original").onclick = () => {
    formValues(library[editing.key]);
    previewEdit();
  };
  $("paramForm").oninput = () => previewEdit();
  $("paramForm").onsubmit = (e) => {
    e.preventDefault();
    if (previewEdit(true)) $("edit").close();
  };
  function previewEdit(submit = false) {
    $("error").textContent = "";
    if (!$("paramForm").checkValidity()) {
      $("error").textContent = "请输入范围内的值，画面保留上次有效设置。";
      return false;
    }
    const d = { ...editing.d };
    for (const [key] of inputs()) {
      const input = $("param-" + key);
      d[key] = input.tagName === "SELECT" ? input.value : input.valueAsNumber;
    }
    try {
      Lab.validate(d);
      assign(editing, editing.key, d);
      return true;
    } catch (err) {
      $("error").textContent = err.message;
      if (submit && err.field) $("param-" + err.field).focus();
    }
  }
  function pause(value) {
    paused = value;
    $("pause").textContent = paused ? "继续" : "暂停";
    previous = null;
    dirty = true;
    resetAudio();
  }
  $("pause").onclick = () => pause(!paused);
  $("reset").onclick = () => {
    clearBeam();
    barrier(false);
    seconds = 0;
    pause(true);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause(true);
  });

  // The two panels share a world, clock and one source capture for equal FOV.
  let w = 0,
    h = 0;
  const uniforms = {
    sensorImage: { value: null },
    ...Sight.uniforms(),
    deviceMode: { value: 1 },
    nightSettings: { value: new T.Vector4() },
    sources: { value: Array.from({ length: 4 }, () => new T.Vector4()) },
    imageAspect: { value: 1 },
    exposure: { value: 0 },
    simulate: { value: true },
    inCabin: { value: false },
    gain: { value: 1 },
    noise: { value: 0 },
    fog: { value: 0 },
    tick: { value: 0 },
  };
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader:
        "varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: opticsShader,
    }),
  );
  const screenCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  screenCamera.position.z = 1;
  const zero = new T.Vector2(),
    particles = coords.slice();
  function environment() {
    const sky = $("sky").value;
    climate(
      sky,
      { 晴: 6000, 雨: 2400, 雪: 1800, 雾: 900 }[sky],
      +$("hour").value,
    );
    uniforms.exposure.value = Math.max(0, (sun.intensity - 0.035) / 3.65);
    uniforms.fog.value = +$("fog").value / 100;
    $("restoreEnv").disabled =
      $("sky").value === activeScene().sky &&
      +$("hour").value === activeScene().hour &&
      +$("fog").value === activeScene().fog;
    displayNumbers();
    $("fogValue").textContent = $("fog").value + "%";
    dirty = true;
  }
  function restoreEnvironment() {
    const env = activeScene();
    $("sky").value = env.sky;
    $("hour").value = env.hour;
    $("fog").value = env.fog;
    environment();
  }
  $("restoreEnv").onclick = restoreEnvironment;
  $("sky").onchange = $("hour").onchange = $("fog").oninput = environment;
  onresize = () => {
    dirty = true;
  };
  new ResizeObserver(onresize).observe(sides[0].canvas.parentElement);
  function size() {
    const frame = sides[0].canvas.parentElement;
    const width = frame.clientWidth,
      height = frame.clientHeight;
    if (w !== width || h !== height) {
      w = width;
      h = height;
      renderer.setSize(w, h, false);
      uniforms.sensorImage.value?.dispose();
      uniforms.sensorImage.value = new T.FramebufferTexture(w, h);
    }
    for (const { canvas } of sides) {
      const cw = imageMode() ? w : 960,
        ch = imageMode() ? h : 640;
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    }
  }
  $("benchFault").onchange = () => {
    dirty = true;
    resetAudio();
  };
  function capture(s, i, scale) {
    const d = s.fault.device;
    if (imageMode()) {
      if (!i || Lab.fov(d) !== Lab.fov(sides[0].d)) {
        DeviceScreen.aim(camera, mount, Lab.fov(d), w / h);
        // Place precipitation analytically to allow exact replay after rewind.
        if (!i) {
          if (precipitation.visible) {
            const travel = seconds * ($("sky").value === "雨" ? 35 : 5);
            for (let j = 1; j < coords.length; j += 3)
              coords[j] =
                ((particles[j] + 55 - (travel % 110) + 110) % 110) - 55;
          }
        }
        if (kind === "rgb") {
          if (!i) {
            city.update(pos);
            precipitation.position.copy(camera.position);
            drops.attributes.position.needsUpdate = true;
          }
          lighting.prepare(0);
          Sight.renderScene(w, h, () => renderer.render(scene, camera));
        } else {
          if (!i) render(0);
          else {
            lighting.prepare(0);
            renderer.render(scene, camera);
          }
          renderer.copyFramebufferToTexture(zero, uniforms.sensorImage.value);
        }
      }
      uniforms.deviceMode.value = DeviceScreen.mode(kind);
      const { reading, check } = DeviceScreen.image(
        d,
        camera,
        mount.points,
        s.tags,
        w,
        h,
        uniforms,
        $("sky").value,
      );
      if (kind === "laser" && beam) {
        const slope = Math.tan((Lab.fov(d) * Math.PI) / 360),
          u = 0.5 + beam[0] / slope,
          v = 0.5 + ((beam[1] / slope) * w) / h;
        reading.active =
          u < 0 || v < 0 || u > 1 || v > 1
            ? { state: "视场外" }
            : Sight.reading(Sight.trace(camera, u, v), d);
        Sight.mark(
          s.panel.querySelector(".beam"),
          T.MathUtils.clamp(u, 0.06, 0.94),
          T.MathUtils.clamp(v, 0.06, 0.94),
          reading.active,
        );
      }
      uniforms.tick.value = Math.floor(seconds * 15) % 4096;
      renderer.render(quad, screenCamera);
      s.g.drawImage(renderer.domElement, 0, 0);
      s.check = check;
      s.reading = reading;
    } else {
      if (kind === "radar") {
        s.check = DeviceScreen.coverage(d, null, mount.points);
        const r = Perception.radar(d, mount.points, seconds, s.lastCue ?? -1);
        if (r.cue && s.lastCue !== null && !paused && +$("channel").value === i)
          sound.play(r.cue);
        s.lastCue = r.cueScan;
        s.reading = r;
      } else s.reading = Perception.inertial(d, angle, seconds);
      DeviceScreen.draw(s.g, d, s.reading, scale);
    }
    s.time = seconds;
  }

  const sampler = document.createElement("canvas");
  sampler.width = 96;
  sampler.height = 54;
  const sampling = sampler.getContext("2d", { willReadFrequently: true });
  function brightness(s) {
    const canvas = s.canvas;
    sampling.drawImage(canvas, 0, 0, 96, 54);
    const data = sampling.getImageData(0, 0, 96, 54).data;
    s.sample = data;
    let sum = 0;
    for (let i = 1; i < data.length; i += 4) sum += data[i];
    return sum / (96 * 54);
  }
  function measures(s) {
    const r = s.reading,
      d = s.fault.device;
    if (kind === "rgb")
      return [
        ["有效视场", +Lab.fov(d).toFixed(1), "°"],
        ["可辨识", r.targets.filter((t) => t.resolved).length, ""],
        ["标靶", r.targets.length, ""],
        ["绿通道均值", brightness(s), "", 1],
      ];
    if (kind === "laser")
      return [
        ["测距误差", d.errorM, " m"],
        ["固定偏差", d.biasM, " m"],
        ["标靶", r.hits.length, ""],
        [
          "最近距离",
          r.hits.length ? Math.min(...r.hits.map((t) => t.measured)) : "—",
          " m",
          2,
        ],
      ];
    if (kind === "night")
      return [
        ["增益", d.gainDb, " dB"],
        ["噪声", d.noisePct, "%"],
        ["标靶", r.targets.length, ""],
        ["绿通道均值", brightness(s), "", 1],
      ];
    if (kind === "thermal")
      return [
        ["目标上限", d.targetMax, " °C"],
        ["可测", r.filter((t) => !t.limit).length, ""],
        ["超限", r.filter((t) => t.limit).length, ""],
        ["T1 读数", r.find((t) => t.id === "T1")?.measured ?? "—", " °C", 2],
      ];
    if (kind === "radar")
      return [
        ["扫描频率", d.scanHz, " Hz"],
        ["回波", r.hits.length, ""],
        ["告警", r.hits.filter((t) => t.alert).length, ""],
        [
          "最近测距",
          r.hits.length ? Math.min(...r.hits.map((t) => t.measured)) : "—",
          " m",
          1,
        ],
      ];
    return [
      ["初始误差", r.initial, "°", 3],
      ["零偏累积", r.bias, "°", 4],
      ["漂移累积", r.drift, "°", 5],
      ["合计", r.error, "°", 4],
    ];
  }
  const fmt = (v, precision = 3) =>
    typeof v === "number" ? String(+v.toFixed(precision)) : v;
  function delta(a, b, precision = 3) {
    if (typeof a !== "number" || typeof b !== "number")
      return a === b ? "—" : "不同";
    const change = +fmt(+fmt(b, precision) - +fmt(a, precision), precision);
    return (change > 0 ? "+" : "") + change;
  }
  function differences() {
    const [a, b] = sides;
    const rows = a.values.map(([title, x, unit, dec], i) => [
      title,
      x,
      b.values[i][1],
      unit,
      dec,
    ]);
    const parameters = inputs().map(([k, [label]]) => [
      label,
      a.d[k],
      b.d[k],
      "",
      5,
    ]);
    return { rows, parameters };
  }
  function present() {
    for (const s of sides) {
      s.values = measures(s);
      if (s.metrics.childElementCount !== s.values.length) {
        s.metrics.replaceChildren(
          ...s.values.map(() => document.createElement("span")),
        );
      }
      s.values.forEach(([key, val, unit, dec], i) => {
        const box = s.metrics.children[i];
        if (box.firstChild?.textContent !== key) {
          box.textContent = key;
          box.append(document.createElement("b"));
        }
        const number = kind === "inertial" ? val.toFixed(dec) : fmt(val, dec);
        const full = number + (val === "—" ? "" : unit);
        const compact =
          full.length > 11 && typeof val === "number"
            ? String(Number(val.toPrecision(5))) + unit
            : full;
        setText(box.lastChild, compact);
        if (full !== compact) box.title = full;
        else if (box.title) box.removeAttribute("title");
      });
    }
    const { parameters } = differences();
    const summary = sides[1].fault.active
      ? ["B " + sides[1].fault.label]
      : benchSummary(kind, sides, parameters, delta);
    const env = activeScene();
    const hints = [reference, kind === "laser" ? "点图测距" : ""];
    if (env.needs) {
      const [x, y] = sides.map((s) => Lab.requirement(env, s.d));
      if (x.value !== "非必需" || y.value !== "非必需") {
        hints.push(x.label);
        if (x.value === y.value) hints.push("两侧" + x.value);
        else hints.push("A " + x.value, "B " + y.value);
      }
    }
    displayParts($("diff"), summary);
    if (!env.needs) {
      const explanation =
        kind === "inertial"
          ? "误差条共用刻度"
          : kind === "radar"
            ? "橙色为告警区"
            : Lab.fov(sides[0].d) !== Lab.fov(sides[1].d)
              ? "虚线内为共同视场"
              : sides[0].d.range !== sides[1].d.range
                ? "量程只影响目标检出"
                : kind === "thermal"
                  ? "描边标出读数差异"
                  : "";
      hints.push(explanation);
    }
    displayParts($("hint"), hints);
    if ($("edit").open) displayParts($("live"), summary);
    setText($("timer"), seconds.toFixed(1) + " s");
  }
  function snapshot() {
    const { rows, parameters } = differences();
    if (sides[1].fault.active)
      rows.unshift(["异常", "正常", sides[1].fault.label, ""]);
    const [a, b] = sides;
    if (activeScene().needs) {
      const x = Lab.requirement(activeScene(), a.d),
        y = Lab.requirement(activeScene(), b.d);
      rows.push([x.label, x.value, y.value, ""]);
    }
    if (kind === "thermal" || kind === "radar" || kind === "laser") {
      if (kind === "laser" && a.reading.active)
        rows.push([
          "主动测距",
          Sight.format(a.reading.active),
          Sight.format(b.reading.active),
          "",
        ]);
      const lookup = (s, t) => {
        const p = (kind === "thermal" ? s.reading : s.reading.hits).find(
          (v) => v.id === t.id,
        );
        return !p ? s.check[t.index].miss : p.limit || p.measured;
      };
      for (const t of mount.points)
        rows.push([
          t.id + " " + (kind === "thermal" ? "测温" : "测距"),
          lookup(a, t),
          lookup(b, t),
          kind === "thermal" ? " °C" : " m",
          2,
        ]);
    }
    if (kind === "night" || kind === "rgb") {
      const targets = (s) =>
        s.reading.targets.map((t) => t.id).join("、") || "无";
      rows.push(["检出编号", targets(a), targets(b), ""]);
      for (const t of mount.points)
        rows.push([
          t.id,
          a.check[t.index].miss ||
            (kind === "rgb" ? a.check[t.index].detail : "检出"),
          b.check[t.index].miss ||
            (kind === "rgb" ? b.check[t.index].detail : "检出"),
          "",
        ]);
    }
    if (kind === "radar")
      rows.push([
        "本轮进度",
        a.reading.phase * 100,
        b.reading.phase * 100,
        "%",
        1,
      ]);
    const table = document.createElement("table");
    for (const row of [
      ["对比项", "A · " + a.d.name, "B · " + b.d.name, "B − A"],
      ...rows.filter(
        ([key]) =>
          key !== "T1 读数" &&
          !parameters.some(([label]) => label.split(" ")[0] === key),
      ),
      ...parameters,
    ]) {
      const [key, x, y, unit, dec] = row,
        tr = table.insertRow();
      const value = (v) => fmt(v, dec) + (typeof v === "number" ? unit : "");
      const cells =
        table.rows.length === 1
          ? row
          : [key, value(x), value(y), delta(x, y, dec)];
      if (
        table.rows.length > 1 &&
        !key.startsWith("任务") &&
        !(
          activeScene().needs &&
          /视场外|超出量程|超距/.test(String(x) + String(y))
        )
      )
        tr.className = fmt(x, dec) === fmt(y, dec) ? "same" : "changed";
      for (const text of cells) tr.insertCell().textContent = text;
    }
    const toggle = $("toggleRows");
    toggle.hidden =
      !table.querySelector(".changed") || !table.querySelector(".same");
    toggle.textContent = "显示全部";
    table.classList.toggle("onlyChanges", !toggle.hidden);
    toggle.onclick = () => {
      toggle.textContent = table.classList.toggle("onlyChanges")
        ? "显示全部"
        : "仅看变化";
    };
    $("rows").replaceChildren(table);
    const location = $("site").selectedOptions[0].text;
    $("allTitle").textContent = Lab.kinds[kind] + "对比";
    $("stamp").textContent =
      location.split(" · ")[0] + " · " + readingTime.toFixed(2) + " s";
    displayParts($("snapshotInfo"), [
      location,
      reference,
      ...(imageMode()
        ? [
            $("hour").selectedOptions[0].text + " " + $("sky").value,
            "雾强 " + $("fog").value + "%",
          ]
        : []),
    ]);
    $("snapshotConditions").open = false;
    $("notes").textContent =
      kind === "night" &&
      (a.d.noisePct !== b.d.noisePct || a.d.resolution !== b.d.resolution)
        ? "像素均差 " + pixelDistance(a, b) + "，越大差异越明显。"
        : notes[kind];
    $("all").showModal();
    $("all").scrollTop = 0;
  }
  $("details").onclick = () => {
    if (ready) {
      if (dirty) draw();
      snapshot();
    }
  };
  $("close").onclick = () => $("all").close();
  function draw() {
    // A hidden iframe can lose its size one frame before the suspend message.
    if (
      !innerWidth ||
      !innerHeight ||
      !sides[0].canvas.parentElement.clientWidth
    )
      return;
    size();
    sides.forEach((s, i) => {
      const type = i && $("benchFault").value;
      s.fault = FaultSim.sample(
        s.d,
        type ? { type, level: 100, at_ms: 0 } : null,
        seconds * 1000,
        { ...activeScene(), sky: $("sky").value, fog: +$("fog").value },
      );
    });
    const scale =
      kind === "inertial"
        ? sides.map((s) => Perception.inertial(s.fault.device, angle, 60).error)
        : kind === "radar"
          ? Math.max(...sides.map((s) => s.d.range))
          : null;
    sides.forEach((s, i) => capture(s, i, scale));
    aids(kind, imageMode());
    readingTime = seconds;
    present();
    dirty = false;
  }
  function animate(now) {
    if (suspended) {
      previous = null;
      requestAnimationFrame(animate);
      return;
    }
    if (!paused && previous !== null)
      seconds += Math.max(0, now - previous) / 1000;
    previous = now;
    if (dirty || !paused || (imageMode() && city.pending)) draw();
    requestAnimationFrame(animate);
  }
  // State crosses the file:// iframe boundary only by value. Keep each
  // experiment alive while inactive, and refresh A for changed installations.
  let hostMix = "";
  let lastSeat = "",
    lastDocument = "",
    lastScene = "",
    installed = {};
  function receive(state, seat) {
    const signature = JSON.stringify(state);
    if (signature === lastDocument && seat === lastSeat) return;
    const loaded = Lab.load(state),
      a = Lab.evaluate(loaded);
    const env = a.env.targets
      ? a.env
      : {
          site: "air",
          fog: 0,
          ...a.env,
          fire: loaded.scenario === "fire",
        };
    const changed = lastScene !== JSON.stringify(env);
    const savedScene = $("scenario").value;
    const priorFrame = frame;
    const choices = preferred;
    importLibrary(state);
    frame = a.frame;
    const next = {};
    const sameFrame = JSON.stringify(priorFrame) === JSON.stringify(frame);
    preferred = sameFrame ? { ...choices } : {};
    const focus = a.items.find((i) => i.slot.id === seat);
    const multiple =
      focus &&
      a.items.filter((i) => i.device.kind === focus.device.kind).length > 1;
    const selectedKind =
      multiple && (seat !== lastSeat || !sameFrame) ? focus.device.kind : null;
    lastSeat = seat;
    const primary = new Map();
    for (const i of a.items) {
      const k = i.device.kind;
      if (
        !primary.has(k) ||
        i.slot.id === (selectedKind === k ? seat : choices[k])
      )
        primary.set(k, i);
    }
    for (const { slot, device } of primary.values()) {
      const entry = JSON.stringify({ slot: slot.id, device });
      next[device.kind] = entry;
      if (installed[device.kind] === entry && sameFrame) {
        if (selectedKind === device.kind) preferred[device.kind] = seat;
        continue;
      }
      preferred[device.kind] = slot.id;
      const key = Object.keys(library).find(
        (k) =>
          library[k].name === device.name &&
          library[k].kind === device.kind &&
          Object.keys(device).every(
            (field) => device[field] === library[k][field],
          ),
      );
      const model = key || "mounted" + Object.keys(library).length;
      if (!key) library[model] = { ...device };
      const pair = experiments.get(device.kind);
      if (device.kind === kind) {
        options();
        assign(sides[0], model);
      } else if (pair) pair[0] = { key: model, d: { ...device } };
      else {
        const [, base, field, value] = baseline[device.kind];
        experiments.set(device.kind, [
          { key: model, d: { ...device } },
          { key: base, d: { ...library[base], [field]: value } },
        ]);
      }
    }
    installed = next;
    options();
    if (selectedKind && kind !== selectedKind) choose(selectedKind);
    if (changed) {
      register(env, true);
      useScene();
    } else {
      $("scenario").value = savedScene;
      station();
    }
    lastDocument = signature;
    lastScene = JSON.stringify(env);
  }
  addEventListener("message", (e) => {
    if (!embedded || e.source !== parent) return;
    if (e.data?.type === "escapeBench") {
      const menu = document.querySelector(":popover-open");
      if (menu) menu.hidePopover();
      else if ($("edit").open) cancelEdit();
      else if ($("all").open) $("all").close();
      else parent.postMessage({ type: "leaveBench" }, "*");
    }
    if (e.data?.type === "suspendBench") {
      suspended = true;
      previous = null;
      resetAudio();
      document
        .querySelectorAll(":popover-open")
        .forEach((el) => el.hidePopover());
    }
    if (e.data?.type === "workbench") {
      try {
        receive(e.data.state, e.data.selected);
        const mix = e.data.muted + "/" + e.data.volume;
        if (hostMix !== mix) {
          if (sound.muted !== e.data.muted) $("mute").click();
          $("volume").value = e.data.volume;
          $("volume").oninput();
          hostMix = mix;
        }
      } catch {
        notify("装配读取失败，请导入方案");
      }
      suspended = false;
      previous = null;
      dirty = true;
    }
  });
  addEventListener("keydown", (e) => {
    if (
      embedded &&
      e.key === "Escape" &&
      !document.querySelector("dialog[open],:popover-open")
    )
      parent.postMessage({ type: "leaveBench" }, "*");
  });
  $("site").value = activeScene().site;
  choose("night");
  restoreEnvironment();
  city
    .load("../01-scene/assets/shenzhen.js")
    .then(() => {
      ready = true;
      $("status").textContent = "";
      requestAnimationFrame(animate);
    })
    .catch((err) => {
      console.error(err);
      $("status").textContent =
        "深圳场景加载失败，请检查相邻的 01-scene 资源。";
    });
  return {
    sides,
    sound,
    get ready() {
      return ready;
    },
    get paused() {
      return paused;
    },
    get seconds() {
      return seconds;
    },
    get kind() {
      return kind;
    },
  };
})();
