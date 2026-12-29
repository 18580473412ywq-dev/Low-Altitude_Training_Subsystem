function createAssembly(viewer, editor) {
  const $ = (id) => document.getElementById(id);
  let assembly, state, id;
  const frame = $("frame"),
    wing = $("wing");
  const fields = new Map();
  function panel(tab) {
    frame.hidden = tab !== "frame";
    wing.hidden = tab !== "wing";
    for (const b of $("sectionTabs").children)
      b.setAttribute("aria-pressed", b.dataset.panel === tab);
  }
  function summary() {
    const micro = id === "UAV-01",
      lift = id === "EVT-02";
    const l = state.length / 100;
    $("dimensions").textContent = micro
      ? "对角 " + (92.37 * l).toFixed(1) + " mm"
      : lift
        ? "前后轴距 " + (4.307 * l).toFixed(2) + " m"
        : "左右轴距 " + (12.737 * l).toFixed(2) + " m";
    if (lift)
      $("aeroDims").textContent =
        ((15.392 * state.span) / 100).toFixed(2) +
        " × " +
        ((1.658 * state.chord) / 100).toFixed(2) +
        " m";
    const labels = [];
    if (state.exploded) labels.push("爆炸视图");
    if (state.overlay) labels.push("金色线框 · 原厂");
    if (state.length !== assembly.requested.length)
      labels.push("臂长自动调至 " + state.length + "%");
    if (state.span !== assembly.requested.span) labels.push("翼展自动调至 " + state.span + "%");
    $("legend").hidden = !labels.length;
    $("legend").textContent = labels.join("　");
    $("frameNote").textContent = "相对原厂尺寸调节。结构仅作示意，恢复时保留动力设置。";
  }
  function refresh() {
    const min = assembly.limits();
    for (const [key, { render, lo, hi, step }] of fields)
      render(state[key], min[key] ?? lo, hi, step);
    for (const button of $("assembly").querySelectorAll("[data-option]"))
      button.setAttribute("aria-pressed", button.dataset.option === state[button.dataset.key]);
    $("exploded").checked = state.exploded;
    $("reference").checked = state.overlay;
    summary();
    window.labState?.sync();
  }
  function adjust(key, value) {
    assembly.apply({ [key]: value });
    refresh();
    viewer.reframe(key === "exploded" ? (value ? "explode" : "stock") : "edit");
  }
  function range(parent, key, title, unit, lo, hi, step = 1) {
    let previous;
    const render = numericControl(
      parent,
      key,
      title,
      unit,
      () => state[key],
      (value, continuing) => {
        if (!continuing) previous = assembly.requested[key] ?? state[key];
        const min = assembly.limits()[key] ?? lo;
        adjust(key, Math.max(min, Math.min(hi, Math.round(value / step) * step)));
      },
      null,
      () => adjust(key, previous),
    );
    fields.set(key, { render, lo, hi, step });
  }
  function row(parent, key, title, choices) {
    const group = document.createElement("div");
    group.className = "component";
    const label = document.createElement("span");
    label.textContent = title;
    const options = document.createElement("div");
    options.className = "segments";
    options.setAttribute("role", "group");
    options.setAttribute("aria-label", title);
    for (const [value, name] of Object.entries(choices)) {
      const b = document.createElement("button");
      b.textContent = name;
      b.dataset.key = key;
      b.dataset.option = value;
      b.onclick = () => adjust(key, value);
      options.append(b);
    }
    group.append(label, options);
    parent.append(group);
  }
  for (const button of $("sectionTabs").children)
    button.onclick = () => panel(button.dataset.panel);
  $("structure").onclick = () => {
    editor.close();
    document.querySelector(".profile article").hidden = true;
    $("overview").setAttribute("aria-pressed", false);
    $("structure").setAttribute("aria-pressed", true);
    $("assembly").hidden = false;
    refresh();
    viewer.reframe();
  };
  $("exploded").onchange = (e) => adjust("exploded", e.target.checked);
  $("reference").onchange = (e) => adjust("overlay", e.target.checked);
  $("belly").onclick = () => viewer.reframe("belly");
  $("stockFrame").onclick = () => {
    assembly.reset();
    refresh();
    viewer.reframe("stock");
  };
  function reset() {
    assembly = viewer.model.structure;
    state = assembly.state;
    id = viewer.model.root.name;
    assembly.onChange = summary;
    fields.clear();
    frame.innerHTML =
      '<div class="line"><strong>机臂</strong><output id="dimensions"></output></div>';
    const lift = id === "EVT-02";
    range(frame, "length", "臂长", "%", lift ? 90 : 88, id === "UAV-01" ? 130 : 125);
    range(frame, "thickness", "粗细", "%", 75, lift ? 110 : 135);
    row(frame, "support", "支撑", { stock: "原厂", brace: "斜撑" });
    row(frame, "shield", "防护", { none: "无", guard: "保护罩", duct: "涵道" });
    row(frame, "payload", "挂载", { none: "无", camera: "云台", cargo: "货箱" });
    row(frame, "battery", "电池", { none: "无", standard: "标准", large: "加厚" });
    $("sectionTabs").hidden = !lift;
    wing.replaceChildren();
    if (lift) {
      wing.innerHTML =
        '<div class="line"><strong>翼展 × 根弦</strong><output id="aeroDims"></output></div>';
      range(wing, "span", "翼展", "%", 95, 125);
      range(wing, "chord", "翼弦", "%", 80, 125);
      row(wing, "foil", "翼型", { stock: "原厂", thin: "薄翼", camber: "增弯" });
      row(wing, "tip", "翼尖", { stock: "原厂", raised: "上翘", swept: "后掠" });
      const title = document.createElement("strong");
      title.textContent = "巡航推进器";
      wing.append(title);
      range(wing, "extension", "加长", "mm", 0, 480, 10);
      const tail = document.createElement("button");
      tail.id = "tailEdit";
      tail.textContent = "编辑 09 尾推桨 →";
      tail.onclick = () => editor.tail();
      wing.append(tail);
    }
    panel("frame");
    refresh();
  }
  return { reset };
}
