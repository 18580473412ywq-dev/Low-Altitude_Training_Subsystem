const byId = (id) => document.getElementById(id);
const sound = sensorSound();
const shelf = schemes();
let plan = Lab.initial(),
  selected = "A",
  analysis,
  previewMode = "",
  session = 0,
  modeVersion = 0;
const studioView = studio(byId("stage"), choose);
const selectOptions = (el, entries) =>
  el.replaceChildren(...entries.map(([k, v]) => new Option(v.name, k)));
function node(tag, text, cls = "") {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}
function metric(label, value) {
  const pair = node("span", label, "metric");
  pair.append(node("b", value));
  return pair;
}
function measureRange(d) {
  return [
    metric("量程", d.range.toLocaleString("zh-CN") + " m"),
    metric("水平视场", +Lab.fov(d).toFixed(1) + "°"),
  ];
}
function show(text, warning = false) {
  const message = byId("message");
  message.textContent = text;
  clearTimeout(show.timer);
  show.timer = setTimeout(() => (message.textContent = ""), 3200);
  byId("message").classList.toggle("warn", warning);
}
function meter(title, value, max, unit) {
  const row = node("div", title, "meter");
  row.append(
    node("span", value + " / " + max + " " + unit, value > max ? "warn" : ""),
  );
  const bar = node("div", "", "track"),
    fill = node("div", "", value > max ? "bad" : "");
  fill.style.width = Math.min(100, (value * 100) / max) + "%";
  bar.append(fill);
  return [row, bar];
}
function report() {
  const a = analysis;
  byId("env").textContent =
    a.env.sky + "　" + a.env.temp + " °C　" + Lab.timeLabel(a.env.hour);
  byId("taskName").textContent = a.env.name;
  byId("goal").textContent = a.env.task;
  byId("taskDetails").open = false;
  byId("requirements").replaceChildren(
    ...Object.entries(a.env.needs).map(([k, r]) => {
      const pass = !a.missing.some(([key]) => k === key);
      const row = node("div", Lab.kinds[k] + (r ? " ≥ " + r + " m" : ""));
      row.append(
        node("span", pass ? "✓ 达标" : "待补齐", pass ? "ok" : "warn"),
      );
      return row;
    }),
  );
  byId("budgets").replaceChildren(
    ...meter("载荷", a.kg, a.frame.kg, "kg"),
    ...meter("功耗", a.watts, a.frame.watts, "W"),
  );
  byId("capabilities").textContent =
    a.caps.map((k) => Lab.kinds[k]).join(" · ") || "暂无";
  const brief = byId("quickIssue");
  brief.hidden = !a.issues.length;
  brief.textContent =
    a.issues.length > 1 ? a.issues.length + " 项问题待处理" : a.issues[0] || "";
  brief.title = a.issues.join("\n");
  const problems = byId("issues");
  const outside = a.items.filter((i) => !a.rated(i.device));
  problems.replaceChildren(
    ...a.deviceIssues
      .filter((text) => outside.length < 2 || !text.endsWith(" 温度越界"))
      .map((text) => node("div", text)),
  );
  if (outside.length > 1) {
    const group = node("details", "");
    group.append(
      node(
        "summary",
        outside.length +
          " 台设备温度越界（" +
          outside.map((i) => i.slot.id).join("、") +
          "）",
      ),
    );
    for (const { slot, device: d } of outside)
      group.append(
        node(
          "div",
          slot.id +
            " · " +
            d.name +
            "　" +
            a.env.temp +
            " °C 超出 " +
            d.low +
            " ~ " +
            d.high +
            " °C",
        ),
      );
    problems.append(group);
  }
  recommendations();
}
byId("tools").onclick = (e) => {
  if (e.target.closest("button,a")) byId("tools").hidePopover();
};
for (const [trigger, box, close] of [
  ["openPlan", "planBox", "closePlan"],
  ["help", "helpBox", "closeHelp"],
  ["audioSettings", "audioBox", "closeAudio"],
]) {
  byId(trigger).onclick = () => {
    const modal = byId(box);
    modal.showModal();
    modal.scrollTop = 0;
  };
  byId(close).onclick = () => byId(box).close();
}
byId("audioBox").onclose = () => (byId("audioFeedback").textContent = "");
byId("strategy").onchange = recommendations;
byId("planBox").onclose = () => {
  const trials = byId("suggest").querySelector("details");
  if (trials) trials.open = false;
};
function tab(advanced) {
  byId("advanced").setAttribute("aria-pressed", advanced);
  byId("basic").setAttribute("aria-pressed", !advanced);
  for (const label of byId("params").children)
    label.hidden = label.classList.contains("specific") !== advanced;
  const d = analysis.library[byId("model").value];
  byId("effect").textContent = advanced
    ? {
        rgb: "变焦收窄基础视场，分辨率与对焦距离影响细节。",
        laser: "按视场内标靶斜距加固定偏差与确定性仪器误差，负读数截为零。",
        night: "增益和噪声影响低照度图像，分辨率决定模拟采样密度。",
        thermal:
          "上下限决定可测温区间，精度约束测温误差。工作耐温在基础参数中设置。",
        radar:
          "扫描频率控制扫速。测距误差影响读数和距离告警，橙色点触发告警音。",
        inertial:
          "航向精度约束初始误差，零偏和漂移随时间累积。预览中可重新计时。",
      }[d.kind]
    : "工作温度用于适配检查，重量与功耗计入预算。";
}
byId("advanced").onclick = () => tab(true);
byId("basic").onclick = () => tab(false);
function fields() {
  const d = analysis.library[byId("model").value];
  const intro = byId("deviceIntro");
  for (const type of byId("compatible").children)
    type.classList.toggle("chosen", type.textContent === Lab.kinds[d.kind]);
  intro.replaceChildren(
    ...(d.range ? measureRange(d) : [metric(Lab.kinds[d.kind], "内置")]),
    metric("重量", d.kg + " kg"),
    metric("功耗", d.watts + " W"),
    metric("工作温度", d.low + " ~ " + d.high + " °C"),
  );
  const installed = analysis.fit[selected];
  byId("install").hidden = installed === byId("model").value;
  byId("installed").hidden = !byId("install").hidden;
  const mounted = analysis.library[installed];
  const info = byId("coneInfo");
  info.replaceChildren(
    !mounted
      ? selected + " 位待安装"
      : byId("install").hidden
        ? "拖动旋转　滚轮缩放"
        : "已装" + Lab.kinds[mounted.kind],
  );
  if (mounted?.range && !byId("install").hidden)
    info.append(...measureRange(mounted));
  byId("install").textContent = installed ? "替换" : "安装";
  info.classList.toggle("hint", !!mounted && byId("install").hidden);
  byId("remove").disabled = !installed;
  byId("remove").title = installed
    ? "拆卸 " + analysis.library[installed].name
    : "";
}
byId("editModel").onclick = () => {
  const d = analysis.library[byId("model").value];
  byId("editTitle").textContent = "自定义" + Lab.kinds[d.kind] + "型号";
  byId("sourceModel").textContent = "基于 " + d.name;
  byId("customError").textContent = "";
  byId("notes").open = false;
  byId("name").value = d.name.slice(0, 26) + " 改";
  byId("params").replaceChildren();
  for (const [key, [title, min, max]] of Object.entries({
    ...Lab.fields,
    ...Lab.special[d.kind],
  })) {
    if (d.kind === "inertial" && ["range", "fov"].includes(key)) continue;
    const label = node("label", title, Lab.fields[key] ? "" : "specific");
    const choices = Array.isArray(min);
    const input = node(choices ? "select" : "input", "");
    if (choices) for (const v of min) input.add(new Option(v, v));
    else Object.assign(input, { type: "number", min, max, step: "any" });
    Object.assign(input, { id: key, required: true, value: d[key] });
    label.append(input);
    if (!choices) {
      const hint = node("small", min + " ~ " + max);
      hint.id = key + "-hint";
      input.setAttribute("aria-describedby", hint.id);
      label.append(hint);
    }
    byId("params").append(label);
  }
  tab(false);
  byId("modelBox").showModal();
  byId("modelBox").scrollTop = 0;
};
byId("cancelModel").onclick = () => byId("modelBox").close();
byId("custom").oninput = () => (byId("customError").textContent = "");
function render(choice) {
  workspace.badge();
  analysis = Lab.evaluate(plan);
  const a = analysis,
    frame = a.frame;
  selectOptions(byId("plane"), Object.entries(Lab.frames(plan)));
  byId("plane").value = plan.airframe;
  selectOptions(
    byId("mission"),
    Object.entries({ ...Lab.missions, ...plan.scenes }),
  );
  const scene = a.env.targets ? a.env : undefined;
  const bench = plan.frames?.[plan.airframe]
    ? {
        frame: plan.frames[plan.airframe],
        scene,
        preferred: Object.fromEntries(
          a.items.map((i) => [i.device.kind, i.slot.id]),
        ),
      }
    : scene;
  byId("experiment").href =
    "compare.html" +
    (bench ? "#" + encodeURIComponent(JSON.stringify(bench)) : "");
  byId("mission").value = plan.scenario;
  byId("count").textContent = a.items.length + " / " + frame.slots.length;
  byId("slots").replaceChildren(
    ...frame.slots.map((slot) => {
      const button = node("button", ""),
        d = a.library[a.fit[slot.id]];
      button.setAttribute("aria-pressed", selected === slot.id);
      const name = node("span", d?.name || "空位");
      name.prepend(
        node("small", slot.name + " · " + (slot.internal ? "内部" : "外部")),
      );
      button.append(node("b", slot.id), name);
      button.onclick = () => choose(slot.id);
      return button;
    }),
  );
  const slot = frame.slots.find((s) => s.id === selected),
    d = a.library[a.fit[selected]];
  byId("slotName").textContent = slot.id + " 位 · " + slot.name;
  byId("compatible").replaceChildren(
    "兼容",
    ...slot.accept.map((k) => node("span", Lab.kinds[k])),
  );
  const input = byId("model");
  selectOptions(
    input,
    Object.entries(a.library).filter(([, d]) => slot.accept.includes(d.kind)),
  );
  if (choice || d) input.value = choice || a.fit[selected];
  fields();
  report();
  byId("editPod").hidden = !hasCabin() || !a.items.some(Lab.canPan);
  byId("editPod").textContent = plan.gimbal
    ? "吊舱 · " + plan.gimbal.channels.join("/")
    : "配置吊舱";
  studioView.update({ ...a, gimbal: plan.gimbal }, selected);
  shelf.remember();
  const cockpit = Lab.supportsDevices(frame);
  const info = byId("trainingInfo"),
    source = frame.trials?.parameters;
  info.hidden = !source;
  info.textContent = source
    ? [
        "04 已验证",
        source.rotors.length + " 组桨",
        "臂长 " + source.frame.length + "%",
        ...(source.id === "EVT-02" ? ["翼展 " + source.frame.span + "%"] : []),
        { guard: "护圈", duct: "涵道" }[source.frame.shield],
        "动力 " + source.inputs.drive + "%",
        "设备限额仅供感知教学，非实际飞行承载",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  byId("enterFlight").disabled = source?.id === "UAV-01";
  byId("enterFlight").title = source?.id === "UAV-01"
    ? "UAV-01 仅在 02、03、04 使用"
    : "用已应用的方案打开 01 飞行训练";
  byId("configureFault").textContent = plan.faults
    ? "故障实验 · " + Object.keys(plan.faults).length + " 处"
    : "故障实验";

  byId("noCabin").hidden = cockpit;
  byId("open").title = cockpit ? "" : "无座舱，仅提供通用光学演示";
}
function dismissHint() {
  byId("stage").classList.add("explored");
}
byId("stage").addEventListener("pointerdown", dismissHint, { once: true });
byId("stage").addEventListener("wheel", dismissHint, { once: true });
function choose(id) {
  dismissHint();
  selected = id;
  render();
  show(
    "已选 " +
      selected +
      " 位 · " +
      (analysis.library[analysis.fit[id]]?.name || "空位"),
  );
}
function update(text) {
  render();
  const warn = analysis.issues.length > 0;
  sound.play(warn ? "alert" : "fit");
  show(text);
}
byId("plane").onchange = (e) => {
  delete plan.gimbal;
  delete plan.faults;
  plan.airframe = e.target.value;
  selected = Lab.frameOf(plan).slots[0].id;
  update("已切换机型，保留各自装配");
};
byId("mission").onchange = (e) => {
  plan.scenario = e.target.value;
  update("场景已切换，装配保持");
};
byId("model").onchange = fields;
byId("install").onclick = () =>
  reviewFit({ ...analysis.fit, [selected]: byId("model").value });
byId("remove").onclick = () => reviewFit({ ...analysis.fit, [selected]: null });
byId("custom").onsubmit = (e) => {
  e.preventDefault();
  const invalid = e.currentTarget.querySelector(":invalid");
  if (invalid) {
    if (invalid.id !== "name") tab(!Lab.fields[invalid.id]);
    invalid.reportValidity();
    return;
  }
  try {
    const d = {
      ...analysis.library[byId("model").value],
      name: byId("name").value.trim(),
    };
    for (const k of Object.keys({ ...Lab.fields, ...Lab.special[d.kind] }))
      if (byId(k))
        d[k] =
          byId(k).tagName === "SELECT" ? byId(k).value : byId(k).valueAsNumber;
    Lab.validate(d);
    if (Object.values(analysis.library).some((item) => item.name === d.name))
      throw Error("请使用不同的型号名称");
    if (Object.keys(plan.custom).length >= 100)
      throw Error("自定义型号最多 100 个");
    let suffix = Date.now();
    while (Object.hasOwn(plan.custom, "user" + suffix)) suffix++;
    const id = "user" + suffix;
    plan.custom[id] = d;
    byId("modelBox").close();
    render(id);
    show("新型号已加入库。点击安装或替换，再保存方案。");
  } catch (err) {
    if (err.field) {
      tab(!Lab.fields[err.field]);
      byId(err.field).focus();
    }
    const error = byId("customError");
    error.textContent = err.message;
    error.scrollIntoView({ block: "nearest" });
  }
};
function apply(state, text) {
  workspace.clearDrafts();
  plan = state;
  selected = Lab.frameOf(plan).slots[0].id;
  render();
  studioView.reset();
  show(text);
}
byId("reset").onclick = () => {
  const next = Lab.initial();
  next.custom = plan.custom;
  if (plan.frames) {
    next.frames = plan.frames;
    for (const [id, f] of Object.entries(plan.frames))
      next.fits[id] = Object.fromEntries(f.slots.map((s) => [s.id, null]));
  }
  if (plan.scenes) next.scenes = plan.scenes;
  shelf.replace(next, "复位装配并保留自定义库");
};
// Keep named saves and drafts complete. An ordinary Eve file must still open in 01.
function exchangePlan() {
  if (analysis.frame.model !== "eve") return Lab.pack(plan);
  const standalone = structuredClone(plan);
  for (const [id, f] of Object.entries(standalone.frames || {})) {
    if (!f.trials) continue;
    delete standalone.frames[id];
    delete standalone.fits[id];
  }
  if (standalone.frames && !Object.keys(standalone.frames).length)
    delete standalone.frames;
  return Lab.pack(standalone);
}
// Pass a snapshot only to the new tab. No model data in history or shared storage.
byId("enterFlight").onclick = () => {
  const dest = "../01-scene/index.html";
  const reason =
    !hasCabin() || !(analysis.frame.model === "eve" ||
        (analysis.frame.trials && ["EVT-01", "EVT-02"].includes(analysis.frame.model)))
      ? "01 仅支持 Eve 与已验证的两款 EVT"
      : !analysis.items.length
        ? "尚未安装设备"
        : analysis.env.fog > 80
          ? "01 附加雾强上限为 80%"
          : "";
  if (reason) {
    if (confirm(reason + "。要单独打开 01，不载入方案吗？"))
      window.open(dest, "_blank", "noopener");
    return;
  }
  if (
    byId("editScene").classList.contains("pending") &&
    !confirm("场景修改尚未应用。用已应用的版本进入 01？")
  )
    return;
  const model = analysis.frame.model;
  const payload = JSON.stringify(exchangePlan());
  const token = crypto.randomUUID();
  const tab = window.open(dest + "#sense-" + token, "_blank");
  if (!tab) return show("请允许打开新标签页，或导出 JSON 在 01 载入", true);
  const cleanup = () => {
    clearTimeout(timer);
    removeEventListener("message", connect);
  };
  function connect(e) {
    if (e.source !== tab || e.data?.request !== token || !e.ports[0]) return;
    cleanup();
    const port = e.ports[0];
    const timeout = setTimeout(() => {
      port.close();
      show("01 未确认接收，请在飞行首页核对", true);
    }, 35000);
    port.onmessage = ({ data }) => {
      if (data?.request !== token || data.type !== "02-result" || data.target !== "01") return;
      clearTimeout(timeout);
      port.close();
      if (data.applied && data.model === model) show("01 已接收 · " + model);
      else show("01 未接入 · " + (data.reason || "机型不一致"), true);
    };
    port.postMessage(payload);
  }
  addEventListener("message", connect);
  const timer = setTimeout(() => {
    cleanup();
    show("未收到 01 响应，请手动载入 JSON", true);
  }, 30000);
};
byId("export").onclick = () => {
  const link = node("a", "");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(exchangePlan(), null, 2)], {
      type: "application/json",
    }),
  );
  link.download = "02-" + plan.airframe + "-" + plan.scenario + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  const ordinary =
    analysis.frame.model === "eve" &&
    Object.values(plan.frames || {}).some((f) => f.trials);
  show(
    ordinary
      ? "已导出 01 兼容方案，改装机型仍保留在 02"
      : plan.faults
        ? "已导出含故障设置的方案"
        : "已导出装配方案",
  );
};
byId("import").onclick = () => byId("file").click();
function silence() {
  modeVersion++;
  sound.stop();
}
function hasCabin() {
  return Lab.supportsDevices(analysis.frame);
}
function opticsLabel() {
  return analysis.frame.display === "remote-mfd"
    ? "机载光学"
    : hasCabin()
      ? "光学对比"
      : "通用光学演示";
}
function previewConfig() {
  return {
    airframe: plan.airframe,
    frame: plan.frames?.[plan.airframe],
    scenario: plan.scenario,
    scene: plan.scenes?.[plan.scenario],
    faults: plan.faults,
    gimbal: plan.gimbal,
    items: hasCabin()
      ? analysis.items.map(({ slot, device }) => ({ id: slot.id, device }))
      : [],
  };
}
function switchMode(id) {
  if (byId("modes").matches(":popover-open")) byId("modes").hidePopover();
  if (id === previewMode || (id && !hasCabin())) return;
  silence();
  previewMode = id;
  const item = analysis.items.find((i) => i.slot.id === id);
  for (const b of byId("modes").querySelectorAll("button"))
    b.setAttribute("aria-pressed", b.dataset.id === id);
  byId("scene").contentWindow.postMessage(
    { type: "sensorView", mode: id, version: modeVersion },
    "*",
  );
  byId("devicePicker").textContent =
    (item
      ? item.slot.id + " · " + Lab.kinds[item.device.kind]
      : opticsLabel()) + " ▾";
  sound.play("mode");
}
addEventListener("message", (event) => {
  if (byId("preview").hidden || event.source !== byId("scene").contentWindow)
    return;
  if (event.data?.type === "faultCue") {
    sound.play("alert");
    show(event.data.ids.join("、") + " 位故障", true);
    return;
  }
  if (event.data?.type === "closeSensorPreview") return exitPreview();
  if (
    event.data?.type !== "sensorEcho" ||
    event.data.version !== modeVersion ||
    byId("audioBox").open
  )
    return;
  const radar = analysis.items.find(
    (i) => i.slot.id === previewMode && i.device.kind === "radar",
  );
  if (radar) sound.play(event.data.alert ? "alert" : "ping");
});
function exitPreview() {
  workspace.go("assembly");
}
function stopPreview() {
  silence();
  session++;
  byId("scene").src = "about:blank";
  byId("preview").hidden = true;
  document.body.classList.remove("showing");
  if (byId("modes").matches(":popover-open")) byId("modes").hidePopover();
}
function startPreview() {
  silence();
  previewMode = "";
  byId("devicePicker").textContent = opticsLabel() + (hasCabin() ? " ▾" : " ⓘ");
  const token = ++session;
  document.body.classList.add("showing");
  byId("preview").hidden = false;

  const modes = byId("modes");
  modes.replaceChildren();
  const choices = hasCabin()
    ? [
        ["", opticsLabel()],
        ...analysis.items.map((i) => [
          i.slot.id,
          i.slot.id + " · " + Lab.kinds[i.device.kind],
        ]),
      ]
    : [];
  for (const [id, title] of choices) {
    const button = node("button", title);
    if (id) {
      const item = analysis.items.find((i) => i.slot.id === id);
      const desc = node("small", item.slot.name + " · " + item.device.name);
      button.append(desc);
      if (modes.childElementCount === 1)
        modes.append(node("div", "已装设备", "modeGroup"));
    }
    button.dataset.id = id;
    button.setAttribute("aria-pressed", !id);
    button.onclick = () => switchMode(id);
    button.disabled = true;
    modes.append(button);
  }

  if (hasCabin() && analysis.items.length) {
    const button = node("button", "故障实验", "configure");
    button.onclick = () => {
      modes.hidePopover();
      byId("configureFault").click();
    };
    modes.append(button);
  }
  if (!hasCabin())
    modes.append(
      node("span", "本机无座舱。使用 Eve 模型演示光学效果，不接入本机设备。"),
    );
  const scene = byId("scene");
  scene.onload = () => {
    if (token !== session) return;
    for (const b of modes.querySelectorAll("button")) b.disabled = false;
  };
  scene.src =
    "preview.html#" + encodeURIComponent(JSON.stringify(previewConfig()));

  sound.play("mode");
}
byId("listen").onclick = () => {
  sound.play(byId("sample").value);
  byId("audioFeedback").textContent =
    sound.muted || !+byId("volume").value
      ? "当前静音或音量为零"
      : "试听 · " + byId("sample").selectedOptions[0].textContent;
};
shelf.start();
render();
