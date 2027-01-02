const Lab = (() => {
  const $ = (id) => document.getElementById(id),
    copy = (v) => JSON.parse(JSON.stringify(v)),
    navigation = new Map();
  const title = {
    wind: "风洞",
    metrics: "设计指标",
    tests: "性能验证",
    handoff: "系统接入",
    scan: "批量优化",
  };
  const workspace = $("lab"),
    nav = document.querySelector("nav");
  const ui = {
    $,
    copy,
    base: null,
    design: null,
    key: "",
    page: "fleet",
    proof: null,
    revision: 0,
    onLeave: null,
  };
  function sync() {
    if (!ui.base || ui.switching || ui.busy || ui.base.id !== viewer.model.root.name) return;
    const { structure, rotors } = viewer.model;
    const { overlay, exploded, ...frame } = structure.state;
    const d = {
      id: ui.base.id,
      requested: { ...structure.requested },
      frame,
      rotors: rotors.map((r) => ({ ...r.settings })),
      inputs: { ...ui.inputs },
      stock: ui.base.stock,
      sweeps: rotors.map((r) => r.sweep),
    };
    const key = JSON.stringify(params(d));
    if (ui.key !== key) {
      ui.revision++;
      $("quickUndo").hidden = true;
      ui.proof = ui.drafts?.previewProof(key) || null;
      ui.key = key;
    }
    ui.design = d;
    ui.original = aero.evaluate(ui.base, d.inputs);
    ui.result = aero.evaluate(d);
    const m = ui.result;
    $("summary").textContent =
      ui.page !== "fleet"
        ? "设计指标 →"
        : `${fmt(m.mass)} kg　推重比 ${fmt(m.ratio)}　${m.issues[0] || "查看指标 →"}`;
    $("summary").classList.toggle("bad", !!m.issues.length);
    ui.drafts?.changed();
    if (!workspace.hidden) status();
  }
  function status() {
    $("labId").title = $("labId").textContent = ui.design.id + "   /   " + (ui.drafts?.name() || "未命名草稿");
    const badge = $("safety");
    badge.textContent = ui.result.issues.length
      ? "禁止试飞 · " + ui.result.issues.join("、")
      : ui.page === "handoff"
        ? ui.proof
          ? "6 / 6 已验证"
          : "待性能验证"
        : "设计初检通过";
    badge.classList.toggle("bad", !!ui.result.issues.length);
  }
  function model() {
    if (ui.busy) return;
    setBase();
    sync();
  }
  function setBase() {
    const m = viewer.model;
    const { exploded, overlay, ...frame } = m.structure.state;
    const stock = m.rotors.map((r) => ({ ...r.defaults }));
    ui.inputs = aero.inputs(m.root.name);
    ui.base = {
      id: m.root.name,
      requested: { ...m.structure.requested },
      frame,
      stock,
      rotors: stock,
      inputs: { ...ui.inputs },
      sweeps: m.rotors.map((r) => r.stock.sweep),
    };
    ui.proof = null;
  }
  function params(d = ui.design) {
    return { id: d.id, frame: d.frame, requested: d.requested, rotors: d.rotors, inputs: d.inputs };
  }
  function packet(module = "04-design") {
    return {
      schema_version: "1.0",
      module,
      scenario_id: ui.design.id,
      seed: 404,
      parameters: copy(params()),
    };
  }
  const check = checkDesign;
  function apply(raw) {
    const d = check(copy(raw));
    if (ui.drafts && !ui.drafts.installing() && d.id !== ui.design.id)
      return ui.drafts.importDesign(d);
    ui.drafts?.flush();
    ui.busy = true;
    try {
      selectModel(fleet.find((x) => x.id === d.id));
      setBase();
      ui.inputs = d.inputs;
      viewer.model.rotors.forEach((r, i) => installBlades(r, d.rotors[i]));
      viewer.model.structure.apply({ ...d.frame, ...d.requested });
      assembly.reset();
      editor.reset();
      viewer.reframe("stock");
    } finally {
      ui.busy = false;
    }
    sync();
  }
  function save(data, file) {
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      ),
      link = document.createElement("a");
    link.href = url;
    link.download = file + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function file(input, handler, report) {
    let request = 0;
    input.onclick = input.oncancel = () => ++request;
    input.onchange = async () => {
      const ticket = ++request,
        revision = ui.revision,
        page = ui.page;
      const chosen = input.files[0];
      input.value = "";
      if (!chosen) return;
      try {
        if (chosen.size > 1000000) throw Error("文件不能超过 1 MB");
        const text = await chosen.text();
        if (ticket !== request || !input.isConnected || page !== ui.page) return;
        if (revision !== ui.revision) throw Error("设计已变化，请再次选择文件");
        await handler(JSON.parse(text));
      } catch (e) {
        if (ticket !== request || !input.isConnected || page !== ui.page) return;
        report.textContent = "未载入 · " + e.message;
        report.classList.add("bad");
      }
    };
  }
  function fmt(v) {
    return v === 0
      ? "0"
      : Math.abs(v) < 0.01
        ? Number(v.toPrecision(4)).toString()
        : String(+v.toFixed(Math.abs(v) < 1 ? 5 : 2));
  }
  function add(id, init) {
    navigation.set(id, init);
    const b = document.createElement("a");
    b.href = "#" + id;
    b.textContent = title[id];
    b.id = "nav-" + id;
    b.onclick = (e) => {
      e.preventDefault();
      open(id);
    };
    nav.append(b);
  }
  function choose(item) {
    if (item.id === ui.design.id) return;
    ui.drafts.select(item);
    if (ui.page === "experiment") open("experiment");
  }
  function open(id) {
    ui.drafts?.leave();
    ui.onLeave?.();
    ui.onLeave = null;
    ui.page = id;
    document.body.dataset.page = id;
    for (const b of nav.children) b.removeAttribute("aria-current");
    (id === "fleet" ? nav.firstElementChild : $("nav-" + id)).setAttribute("aria-current", "page");
    const testing = id === "experiment";
    workspace.hidden = id === "fleet" || testing;
    document.querySelector("main").classList.toggle("testing", testing);
    if (testing || location.hash === "#experiment") {
      history.replaceState(null, "", testing ? "#experiment" : location.href.split("#")[0]);
    }
    document.title = (testing ? "参数实验" : title[id] || "机型库") + " · 04 集群加速训练";
    document.querySelector("main").classList.toggle("concealed", !workspace.hidden);
    $("labContent").replaceChildren();
    if (workspace.hidden) {
      editor.close();
      sync();
      if (testing) {
        ui.onLeave = ui.experiment();
      }
      return;
    }
    viewer.spin(false);
    sync();
    $("labTitle").textContent = title[id];
    ui.onLeave = navigation.get(id)($("labContent"));
  }
  function controls(target, keys, refresh) {
    for (const k of keys) {
      const [label, unit, min, upper, step] = aero.fields[k],
        max = k === "load" && ui.design.id === "UAV-01" ? 0.1 : upper;
      const row = document.createElement("label");
      row.className = "valueRow";
      row.innerHTML = `<span>${label}</span><input type="number" id="lab-${k}" min="${min}" max="${max}" step="${step}"><small>${unit}</small>`;
      const el = row.querySelector("input");
      el.value = ui.inputs[k];
      if (k === "cd") el.disabled = ui.inputs.source === "estimate";
      let initial;
      el.onfocus = () => { initial = ui.inputs[k]; };
      el.oninput = () => {
        if (!Number.isFinite(el.valueAsNumber) || !el.validity.valid) {
          el.setAttribute("aria-invalid", "true");
          return;
        }
        el.removeAttribute("aria-invalid");
        ui.inputs[k] = el.valueAsNumber;
        sync();
        refresh();
      };
      function rollback() {
        if (initial !== undefined && initial !== ui.inputs[k]) {
          ui.inputs[k] = initial;
          sync();
          refresh();
        }
        el.value = ui.inputs[k];
      }
      el.onblur = () => {
        if (el.getAttribute("aria-invalid") === "true") rollback();
        el.value = ui.inputs[k];
        el.removeAttribute("aria-invalid");
      };
      el.onkeydown = (e) => {
        if (e.key === "Escape") { rollback(); el.blur(); }
        if (e.key === "Enter") el.blur();
      };
      target.append(row);
    }
  }
  function renderMetrics(root) {
    root.innerHTML = `<div class="sheet"><div class="bar"><h3>原厂与当前设计</h3><small>同一风况 · 教学估算</small></div>
 <table><thead><tr><th>指标 / 单位</th><th>原厂</th><th>当前</th><th>差值</th><th>变化</th><th>依据</th></tr></thead><tbody id="metricsRows"></tbody></table>
 <div id="checks" class="checkStrip"></div>
 <div class="row"><button id="draftSave">导出 JSON</button><button id="pickDraft">载入 JSON</button><input type="file" id="draftLoad" accept=".json" hidden><button id="flyCheck" class="primary">试飞预检</button></div>
 <p id="draftStatus" role="status"></p>
 <details><summary>估算依据与单位</summary><p id="assumptions"></p>
 <p>动力百分比代表可用推力设定。试转转速仅控制动画。载荷偏心按半跨计。</p></details></div>
 <div class="sheet formSheet"><h3>工况与动力</h3><div id="conditions"></div>
 <select id="originCd"><option value="estimate">经验估算 · Cd</option><option value="manual">手填 · Cd</option><option value="solver">外部求解值 · Cd</option></select>
 <input id="solverRef" maxlength="80" placeholder="填写外部求解器和工况记录编号">
 </div>`;
    const out = $("draftStatus");
    function refresh() {
      const a = ui.original,
        b = ui.result,
        x = ui.inputs;
      $("metricsRows").innerHTML = aero.metrics
        .map(([k, label, unit]) => {
          const diff = b[k] - a[k],
            pct = aero.delta(b[k], a[k]);
          const method =
            k === "disk"
              ? "几何"
              : k === "drag"
                ? { manual: "手填 Cd", solver: "外部 Cd", estimate: "估算" }[x.source]
                : k === "mass" && x.load
                  ? "估算 + 手填"
                  : "估算";
          const sign = diff > 0 ? "+" : "";
          return `<tr><th>${label} <small>${unit}</small></th><td>${fmt(a[k])}</td><td>${fmt(b[k])}</td><td>${sign}${fmt(diff)}</td><td>${pct === null ? "—" : sign + fmt(pct) + "%"}</td><td>${method}</td></tr>`;
        })
        .join("");
      $("checks").innerHTML =
        `<span>估算净距 <b>${fmt(b.clearance * 1000)} mm</b></span><span>重心偏移 <b>${fmt(b.cg)}%</b></span><span>推力裕量 <b>${fmt((b.ratio - 1) * 100)}%</b></span>`;
      const { requested, frame } = ui.design;
      for (const [k, n] of [
        ["length", "臂长"],
        ["span", "翼展"],
      ])
        if (requested[k] !== frame[k])
          $("checks").insertAdjacentHTML(
            "beforeend",
            "<span>" + n + "限位 <b>" + requested[k] + "% → " + frame[k] + "%</b></span>",
          );
      $("flyCheck").disabled = !!b.issues.length;
      $("assumptions").textContent =
        "桨盘按实际扫掠计算，不计尾推。质量含" +
        (ui.design.id === "UAV-01" ? " XML 基准" : "教学假设基准") +
        "，功率按悬停及抗风估算。原值为 0 时百分比留空。";
      $("solverRef").hidden = x.source !== "solver";
      $("lab-cd").disabled = x.source === "estimate";
      out.textContent = "";
      out.classList.remove("bad");
    }
    controls($("conditions"), Object.keys(aero.fields), refresh);
    $("originCd").value = ui.inputs.source;
    $("originCd").onchange = (e) => {
      ui.inputs.source = e.target.value;
      if (e.target.value === "estimate")
        $("lab-cd").value = ui.inputs.cd = aero.presets[ui.design.id].cd;
      sync();
      refresh();
    };
    $("solverRef").value = ui.inputs.reference;
    let priorRef;
    $("solverRef").onfocus = () => { priorRef = ui.inputs.reference; };
    $("solverRef").onkeydown = (e) => {
      if (e.key === "Escape") {
        e.target.value = ui.inputs.reference = priorRef;
        sync();
        refresh();
      }
      if (["Enter", "Escape"].includes(e.key)) e.target.blur();
    };
    $("solverRef").oninput = (e) => {
      ui.inputs.reference = e.target.value;
      sync();
      refresh();
    };
    $("pickDraft").onclick = () => $("draftLoad").click();
    $("draftSave").onclick = () => save(packet(), ui.design.id + "-草稿");
    file(
      $("draftLoad"),
      (p) => {
        if (
          p?.module !== "04-design" || p.seed !== 404 ||
          p.schema_version !== "1.0" ||
          p.scenario_id !== p.parameters?.id
        )
          throw Error("需要 04 设计草稿");
        ui.drafts.importDesign(p.parameters);
        open("metrics");
        $("draftStatus").textContent = "已重载，初检已重算";
      },
      out,
    );
    $("flyCheck").onclick = () => {
      if (!ui.result.issues.length)
        out.textContent = ui.proof
          ? "初检通过 · 六项已验证，可在系统接入导出"
          : "初检通过 · 尚未完成性能验证";
    };
    refresh();
  }
  Object.assign(ui, {
    sync,
    status,
    model,
    params,
    choose,
    packet,
    check,
    apply,
    save,
    file,
    fmt,
    add,
    open,
    controls,
  });
  nav.firstElementChild.onclick = (e) => {
    e.preventDefault();
    if (ui.page !== "fleet") open("fleet");
  };
  $("summary").onclick = () => open("metrics");
  $("return3d").onclick = () => open("fleet");
  add("metrics", renderMetrics);
  model();
  return ui;
})();
window.labState = Lab;
