// Isolate edits until a complete scene is validated and applied.
(() => {
  const $ = byId,
    box = $("sceneBox"),
    form = $("sceneForm"),
    canvas = $("plot");
  let points,
    index,
    editing,
    scale,
    drag = null;
  const defaults = {
    night: 650,
    thermal: 500,
    radar: 500,
    rgb: 500,
    laser: 600,
  };
  for (const [key, label] of Object.entries(Lab.sites))
    $("sceneSite").add(new Option(label, key));
  for (const h of Lab.hours)
    $("sceneHour").add(new Option(Lab.timeLabel(h), h));
  for (const [key, name] of Object.entries(Lab.kinds)) {
    const col = node("div", ""),
      label = node("label", name),
      check = node("input", "");
    check.id = "need-" + key;
    check.type = "checkbox";
    label.prepend(check);
    col.append(label);
    if (key === "inertial") col.append(node("span", "航向参考", "muted"));
    else {
      const field = node("input", "");
      Object.assign(field, {
        type: "number",
        min: 1,
        max: 20000,
        required: true,
        id: "range-" + key,
      });
      field.setAttribute("aria-label", name + "最低量程 m");
      col.append(field);
    }
    $("needs").append(col);
  }
  const sections = ["base", "env", "task", "target"];
  let page = "base",
    dirty = false;
  function tab(next) {
    page = next;
    for (const key of sections) {
      $(key + "Page").hidden = page !== key;
      $(key + "Tab").setAttribute("aria-pressed", page === key);
    }
    if (page === "target") draw();
    box.scrollTop = 0;
  }
  for (const key of sections) $(key + "Tab").onclick = () => tab(key);
  const keys = Object.keys(Lab.targetFields);
  for (const [key, [label, min, max]] of Object.entries(Lab.targetFields)) {
    const row = node("label", key === "bearing" ? "方位 °（右偏为正）" : label),
      field = node("input", "");
    Object.assign(field, {
      type: "number",
      required: true,
      id: "pt-" + key,
      min,
      max,
      title: min + " 至 " + max,
    });
    row.append(field);
    $("pointFields").append(row);
    field.oninput = () => {
      if (field.validity.valid) {
        points[index][key] = field.valueAsNumber;
      }
      draw();
    };
  }
  function invalidPoint() {
    const field = $("pointFields").querySelector(":invalid");
    if (field) {
      $("exactPoint").open = true;
      field.reportValidity();
    }
    return !!field;
  }
  function select(i) {
    index = i;
    $("pointList").replaceChildren(
      ...points.map((_, j) => {
        const button = node("button", "T" + (j + 1));
        button.type = "button";
        button.setAttribute("aria-pressed", j === i);
        button.onclick = () => {
          if (!invalidPoint()) select(j);
        };
        return button;
      }),
    );
    for (const k of keys) $("pt-" + k).value = points[i][k];
    $("addPoint").disabled = points.length >= 4;
    $("removePoint").disabled = points.length <= 1;
    draw();
  }
  $("addPoint").onclick = () => {
    if (invalidPoint()) return;
    dirty = true;
    points.push({
      bearing: 15 * points.length,
      distance: 500 + points.length * 100,
      up: -60,
      temp: 80,
    });
    select(points.length - 1);
  };
  $("removePoint").onclick = () => {
    dirty = true;
    points.splice(index, 1);
    select(Math.min(index, points.length - 1));
  };
  // Logical dimensions are independent of backing pixel density.
  const g = canvas.getContext("2d"),
    rad = Math.PI / 180;
  function xy(p) {
    return [
      225 + Math.sin(p.bearing * rad) * p.distance * scale,
      180 - Math.cos(p.bearing * rad) * p.distance * scale,
    ];
  }
  const probe = new T.PerspectiveCamera(60, 1, 0.6, 11000);
  const deviceSelect = $("coverageDevice");
  let displayedItem;
  deviceSelect.onchange = draw;
  function overlay() {
    const item = analysis.items.find((i) => i.slot.id === deviceSelect.value);
    const result = $("detection"),
      slant = $("slant"),
      rating = $("rating");
    $("targetId").textContent = "目标 T" + (index + 1);
    $("plotSpecs").hidden = !item;
    if (!item) {
      result.textContent = "无外部设备，暂不估算";
      result.className = "muted";
      slant.textContent = rating.textContent = "";
      return [];
    }
    const { slot, device: d } = item;
    if (displayedItem !== item) {
      displayedItem = item;
      $("coverageSpecs").replaceChildren(...measureRange(d));
      $("plotNote").replaceChildren(
        node("strong", slot.id + " 位 · " + d.name),
        node("div", coverageMethod(d)),
      );
    }
    const targets = Perception.targets([0, 0, 0, 0], 0, false, points);
    const mount = DeviceScreen.mount(
      Lab.aimed(slot, plan.gimbal),
      new T.Vector3(),
      0,
      targets,
    );
    DeviceScreen.aim(probe, mount, Lab.fov(d), 1.5);
    const check = DeviceScreen.coverage(d, probe, mount.points);
    const angle = Math.atan2(mount.axis.z, mount.axis.x),
      half = (Lab.fov(d) * rad) / 2;
    const x = 225 + mount.origin.x * scale,
      y = 180 + mount.origin.z * scale;
    g.save();
    g.beginPath();
    g.arc(225, 180, 147, 0, Math.PI * 2);
    g.clip();
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, d.range * scale, angle - half, angle + half);
    g.closePath();
    g.fillStyle = "#2cd7ff22";
    g.strokeStyle = "#53cef4";
    g.fill();
    g.stroke();
    g.restore();
    const t = check[index],
      limit = !t.miss && d.kind === "thermal" && Perception.thermal(d, t).limit;
    if ($("pointFields").querySelector(":invalid")) {
      slant.textContent = rating.textContent = "";
      result.textContent = "请检查目标参数";
      result.className = "warn";
      return check;
    }
    slant.textContent = "斜距 " + t.distance.toFixed(1) + " m";
    const temp = $("sceneTemp").valueAsNumber;
    rating.textContent = !$("sceneTemp").validity.valid
      ? "请检查环境温度"
      : temp < d.low || temp > d.high
        ? "环境 " +
          temp +
          " °C 超出设备工作温度 " +
          d.low +
          " ~ " +
          d.high +
          " °C"
        : "";
    result.textContent =
      t.miss ||
      (limit
        ? "测温" + limit
        : rating.textContent
          ? "仅几何可见"
          : "✓ 预计检出");
    result.className = t.miss || limit || rating.textContent ? "warn" : "ok";
    return check;
  }
  function draw() {
    if (!points?.length) return;
    const reach = Math.max(...points.map((p) => p.distance));
    if (!drag)
      scale = 147 / [500, 1000, 2000, 3000, 5000].find((v) => v >= reach);
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.fillStyle = "#081a2c";
    g.fillRect(0, 0, 450, 360);
    const line = (x, y, u, v, color) => {
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(u, v);
      g.stroke();
    };
    for (let i = 0; i < 450; i += 30) {
      line(i + 15, 0, i + 15, 360, "#0f263a");
      line(0, i, 450, i, "#0f263a");
    }
    const ring = (x, y, r, color, fill) => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.strokeStyle = color;
      g.stroke();
      if (fill) {
        g.fillStyle = fill;
        g.fill();
      }
    };
    for (let i = 1; i <= 4; i++) ring(225, 180, (147 * i) / 4, "#26445b");
    line(225, 33, 225, 327, "#33607b");
    line(78, 180, 372, 180, "#33607b");
    const compact = canvas.clientWidth < 360;
    g.font = compact ? "19px Microsoft YaHei" : "14px Microsoft YaHei";
    g.fillStyle = "#9cbcd4";
    g.fillText("前向  0°", 201, 21);
    g.fillText("拖动目标", compact ? 351 : 375, 343);
    g.fillText("外圈  " + Math.round(147 / scale) + " m", 15, 343);
    g.fillText("−90°", 23, 185);
    g.fillText("+90°", 383, 185);
    const check = overlay();
    const [u, v] = xy(points[index]);
    line(225, 180, u, v, "#ffb363");
    g.fillStyle = "#c2edff";
    g.beginPath();
    g.moveTo(225, 169);
    g.lineTo(232, 188);
    g.lineTo(225, 184);
    g.lineTo(218, 188);
    g.fill();
    const rects = [];
    for (const i of [index, ...points.keys()]) {
      if (rects.some((r) => r.i === i)) continue;
      const [x, y] = xy(points[i]),
        color =
          i === index ? "#ffc172" : check[i]?.miss ? "#93a4ba" : "#65e3ef";
      if (i === index) ring(x, y, 12, color, "#ffac4f22");
      ring(x, y, 5, color, color);
      const left = x > 300 ? x - 39 : x + 13;
      const top =
        [0, -24, 24, -48, 48, 72, -72]
          .map((d) => y + d)
          .find(
            (t) =>
              t >= 12 &&
              t <= 348 &&
              !rects.some(
                (r) => Math.abs(r.x - left) < 35 && Math.abs(r.y - t) < 22,
              ),
          ) ?? y;
      rects.push({ i, x: left, y: top });
      g.fillStyle = "#0c2034ee";
      g.fillRect(left - 3, top - 10, 27, 21);
      g.fillStyle = color;
      g.font = compact ? "bold 20px Consolas" : "bold 15px Consolas";
      g.fillText("T" + (i + 1), left, top + 5);
    }
  }
  new ResizeObserver(() => {
    if (canvas.clientWidth) draw();
  }).observe(canvas);
  function coord(e) {
    const r = canvas.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * 450) / r.width,
      ((e.clientY - r.top) * 360) / r.height,
    ];
  }
  function move(e) {
    if (e.pointerId !== drag?.id) return;
    const [x, y] = coord(e),
      dx = x - 225,
      dy = 180 - y;
    const p = points[index];
    dirty = true;
    p.bearing = Math.round(Math.atan2(dx, dy) / rad);
    p.distance = Math.max(
      50,
      Math.min(5000, Math.round(Math.hypot(dx, dy) / scale)),
    );
    $("pt-bearing").value = p.bearing;
    $("pt-distance").value = p.distance;
    draw();
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    if (invalidPoint()) return;
    const [x, y] = coord(e);
    let nearest = -1,
      min = 14;
    points.forEach((p, i) => {
      const [u, v] = xy(p),
        d = Math.hypot(x - u, y - v);
      if (d < min) {
        min = d;
        nearest = i;
      }
    });
    drag = { id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    if (nearest >= 0) select(nearest);
    else move(e);
  };
  canvas.onpointermove = move;
  canvas.onlostpointercapture = () => {
    drag = null;
    draw();
  };
  function needs() {
    const result = {};
    for (const k of Object.keys(Lab.kinds)) {
      const on = $("need-" + k).checked;
      if (k !== "inertial") $("range-" + k).disabled = !on;
      if (on) result[k] = k === "inertial" ? 0 : $("range-" + k).valueAsNumber;
    }
    return result;
  }
  function status() {
    $("sceneFogValue").value = $("sceneFog").value + "%";
    const env = { temp: $("sceneTemp").valueAsNumber, needs: needs() };
    const valid =
      Object.keys(env.needs).length &&
      !form.querySelector("#envPage :invalid,#taskPage :invalid");
    const a =
      valid &&
      Lab.evaluate({ ...plan, scenario: "draft", scenes: { draft: env } });
    $("sceneCheck").textContent = !a
      ? "请完善要求"
      : a.issues.length
        ? a.issues.length === 1
          ? a.issues[0]
          : a.issues.length + " 项待处理"
        : "当前装配达标";
    $("sceneCheck").className = a && !a.issues.length ? "ok" : "warn";
  }
  form.oninput = (e) => {
    if (e.target !== deviceSelect) dirty = true;
    $("sceneError").textContent = "";
    status();
  };
  function freeName(name) {
    const names = Object.values({ ...Lab.missions, ...plan.scenes }).map(
      (s) => s.name,
    );
    for (let i = 1; ; i++) {
      const suffix = " · 副本" + (i === 1 ? "" : i),
        candidate = name.slice(0, 24 - suffix.length) + suffix;
      if (!names.includes(candidate)) return candidate;
    }
  }
  workspace.scene = {
    suspend() {
      box.close();
      return {
        page,
        dirty,
        points,
        index,
        open: $("exactPoint").open,
        fields: Array.from(form.querySelectorAll("input,select"), (el) => [
          el.id,
          el.type === "checkbox" ? el.checked : el.value,
        ]),
      };
    },
    enter(draft) {
      dirty = !!draft?.dirty;
      const env = Lab.environment(plan);
      editing = !!plan.scenes?.[plan.scenario];
      $("sceneBase").textContent = editing ? "自定义" : "基于" + env.name;
      $("saveScene").textContent = editing ? "更新场景" : "创建并应用";
      $("copyScene").hidden = $("dropScene").hidden = !editing;
      $("sceneError").textContent = "";
      $("sceneName").value = editing ? env.name : freeName(env.name);
      $("sceneSite").value = env.site || "air";
      $("sceneSky").value = env.sky;
      $("sceneTemp").value = env.temp;
      $("sceneHour").value = env.hour;
      $("sceneFog").value = env.fog ?? 0;
      $("sceneTask").value = env.task;
      for (const k of Object.keys(Lab.kinds)) {
        $("need-" + k).checked = Object.hasOwn(env.needs, k);
        if (k !== "inertial")
          $("range-" + k).value = env.needs[k] ?? defaults[k];
      }
      points = env.targets
        ? structuredClone(env.targets)
        : Perception.layout(0, plan.scenario === "fire");
      const devices = analysis.items.filter((i) => !i.slot.internal);
      deviceSelect.replaceChildren(
        ...devices.map(
          ({ slot, device }) =>
            new Option(slot.id + " 位 · " + device.name, slot.id),
        ),
      );
      deviceSelect.hidden = !devices.length;
      const preferred = devices.find((i) =>
        Object.hasOwn(env.needs, i.device.kind),
      );
      if (preferred) deviceSelect.value = preferred.slot.id;
      select(0);
      $("exactPoint").open = !!draft?.open;
      if (draft) {
        points = draft.points;
        select(draft.index);
        for (const [id, value] of draft.fields) {
          const el = $(id);
          if (el.type === "checkbox") el.checked = value;
          else if (
            el !== deviceSelect ||
            devices.some((i) => i.slot.id === value)
          )
            el.value = value;
        }
      }
      box.show();
      status();
      tab(draft?.page || "base");
    },
  };
  function finish() {
    workspace.go("assembly", true);
  }
  function save(copy) {
    const invalid = form.querySelector(":invalid");
    if (invalid) {
      tab(sections.find((k) => $(k + "Page").contains(invalid)));
      if (invalid.closest("details")) $("exactPoint").open = true;
      invalid.reportValidity();
      return;
    }
    try {
      let name = $("sceneName").value.trim();
      if (copy && name === Lab.environment(plan).name) name = freeName(name);
      const scene = Lab.validateScene({
        name,
        task: $("sceneTask").value,
        site: $("sceneSite").value,
        sky: $("sceneSky").value,
        hour: +$("sceneHour").value,
        temp: +$("sceneTemp").value,
        fog: +$("sceneFog").value,
        needs: needs(),
        targets: points,
      });
      const scenes = { ...plan.scenes };
      if (copy && Object.keys(scenes).length >= 30)
        throw Error("当前方案最多保存 30 个场景");
      if (
        Object.entries({ ...Lab.missions, ...scenes }).some(
          ([id, s]) => s.name === scene.name && (copy || id !== plan.scenario),
        )
      )
        throw Error("场景名称已存在，请修改名称");
      let id = plan.scenario;
      if (copy) {
        let stamp = Date.now();
        while (scenes["scene" + stamp]) stamp++;
        id = "scene" + stamp;
      }
      const applyScene = () => {
        finish();
        scenes[id] = scene;
        plan.scenario = id;
        plan.scenes = scenes;
        update("已应用「" + scene.name + "」 · 装配保持");
      };
      if (copy) applyScene();
      else
        confirmAction(
          "更新当前场景",
          [
            node(
              "p",
              "将替换草稿中的「" +
                Lab.environment(plan).name +
                "」，已保存的命名方案保持不变。",
            ),
          ],
          "确认更新",
          applyScene,
        );
    } catch (e) {
      $("sceneError").textContent = e.message;
      if (!Object.keys(needs()).length) tab("task");
      else if (!$("sceneName").value.trim() || e.message.includes("名称"))
        tab("base");
    }
  }
  $("copyScene").onclick = () => save(true);
  form.onsubmit = (e) => {
    e.preventDefault();
    save(!editing);
  };
  $("cancelScene").onclick = () => {
    if (!dirty) return finish();
    confirmAction(
      "放弃场景修改？",
      [node("p", "未应用的环境、任务和目标修改将丢失。", "warn")],
      "放弃修改",
      finish,
    );
  };
  $("dropScene").onclick = () =>
    confirmAction(
      "删除场景",
      [
        node(
          "p",
          "从当前草稿中删除「" +
            Lab.environment(plan).name +
            "」并返回常规巡检。",
          "warn",
        ),
      ],
      "确认删除",
      () => {
        finish();
        delete plan.scenes[plan.scenario];
        if (!Object.keys(plan.scenes).length) delete plan.scenes;
        plan.scenario = "routine";
        update("已删除场景，装配保持");
      },
    );
})();
