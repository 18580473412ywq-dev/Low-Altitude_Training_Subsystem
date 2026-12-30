// Both views operate on Lab.design and the same live Three.js aircraft.
(() => {
  const { $, fmt } = Lab;
  function simulate({ n, force, mass, load, area, cd }, trace = false) {
    const m = mass + load,
      k = 0.6125 * area * cd;
    let z = 0,
      v = 0,
      H = [0],
      V = [0];
    for (let i = 1; i <= 10000; i++) {
      v += 0.001 * ((n * force - k * v * Math.abs(v)) / m - 9.81);
      z += v * 0.001;
      if (z <= 0) {
        z = 0;
        v = Math.max(v, 0);
      }
      if (trace && i % 100 === 0) {
        H.push(z);
        V.push(v);
      }
    }
    return trace ? { z, v, H, V } : [z, v];
  }

  function vertical(m, n, load) {
    return { n, force: m.maxThrust / n, mass: m.mass - load, load, area: m.area, cd: m.cd };
  }

  // V0.1 files predate the library. Recheck their numbers in isolation.
  function archive(data) {
    const fields = {
      r: ["臂长 m", 0.18, 0.6, 0.01],
      d: ["桨径 m", 0.1, 0.5, 0.01],
      mass: ["空机质量 kg", 0.5, 10, 0.1],
      load: ["载荷 kg", 0, 10, 0.1],
      force: ["单桨推力 N", 0, 40, 0.5],
      cd: ["阻力系数 Cd", 0.1, 3, 0.05],
      area: ["参考面积 m²", 0.01, 2, 0.001],
    };
    function validate(q) {
      if (!q || ![4, 6].includes(q.n) || typeof q.manual !== "boolean") throw Error("旧版参数无效");
      for (const [key, [label, min, max]] of Object.entries(fields)) {
        if (!Number.isFinite(q[key]) || q[key] < min || q[key] > max)
          throw Error(label + " 范围 " + min + " – " + max);
      }
      if (q.d >= 2 * q.r * Math.sin(Math.PI / q.n) - 1e-9) throw Error("相邻桨盘相交");
    }
    if (
      data.schema_version !== 1 ||
      data.module !== "04-training" ||
      data.scenario_id !== "vertical" ||
      data.seed !== 42
    )
      throw Error("请选择 04 设计草稿或 V0.1 文件");
    const old = data.parameters;
    validate(old);
    let manual = old.manual;
    $("legacyFields").innerHTML =
      `<label>旋翼数<input disabled value="${old.n}"></label>` +
      Object.entries(fields)
        .map(
          ([key, [label, min, max, step]]) =>
            `<label>${label}<input id="old-${key}" type="number" min="${min}" max="${max}" step="${step}" value="${old[key]}"></label>`,
        )
        .join("");
    function update(e) {
      if (e?.target.id === "old-area") manual = true;
      const q = { n: old.n, manual };
      for (const k in fields) q[k] = $("old-" + k).valueAsNumber;
      if (!manual && Number.isFinite(q.r + q.d))
        $("old-area").value = q.area = +(
          0.04 +
          q.n * (0.04 * q.r + 0.025 * Math.PI * q.d * q.d)
        ).toFixed(3);
      try {
        validate(q);
        const [z, v] = simulate(q);
        $("legacyResult").textContent =
          `${manual ? "手填" : "估算"}面积 · 10 s 高度 ${z.toFixed(3)} m　末速 ${v.toFixed(3)} m/s`;
        $("oldSave").onclick = () => Lab.save({ ...data, parameters: q }, "vertical-v01");
        $("oldSave").disabled = false;
      } catch (err) {
        $("oldSave").disabled = true;
        $("legacyResult").textContent = err.message;
      }
    }
    $("legacyFields").oninput = update;
    $("oldAuto").onclick = () => {
      manual = false;
      update();
    };
    update();
    $("archive").showModal();
  }
  function batch(count, tasks, signal) {
    return new Promise((resolve, reject) => {
      const source =
        simulate.toString() +
        ";onmessage=e=>{for(const [i,q] of e.data)postMessage([i,q && simulate(q)])}";
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      const workers = [],
        out = [],
        start = performance.now();
      let done = 0;
      function stop() {
        signal.removeEventListener("abort", cancel);
        workers.forEach((w) => w.terminate());
        URL.revokeObjectURL(url);
      }
      function cancel() {
        stop();
        reject(new Error("已停止批跑"));
      }
      signal.addEventListener("abort", cancel);
      try {
        for (let j = 0; j < count; j++) {
          const w = new Worker(url);
          workers.push(w);
          w.onerror = (e) => {
            stop();
            reject(e);
          };
          w.onmessage = ({ data: [i, res] }) => {
            out[i] = res;
            if (++done % 32 === 0)
              $("report").textContent =
                (count === 1 ? "串行" : "并行") + "　" + done + " / " + tasks.length;
            if (done === tasks.length) {
              const ms = performance.now() - start;
              stop();
              resolve({ out, ms });
            }
          };
          w.postMessage(tasks.map((q, i) => [i, q]).filter(([i]) => i % count === j));
        }
      } catch (e) {
        stop();
        reject(e);
      }
    });
  }

  async function compare(key, units) {
    const abort = new AbortController(),
      dialog = $("batchBox"),
      report = $("report"),
      rows = $("rows");
    const d = Lab.design,
      n = d.id === "EVT-02" ? 8 : 4;
    const [label, unit, limit, scale] =
      key === "drive"
        ? ["可用动力", "%", 150, 1]
        : ["额外载荷", units.mass, units.micro ? 100 : 3000, units.scale];
    rows.replaceChildren();
    report.textContent = "启动串行计算…";
    $("batchTitle").textContent = `${d.id} · 扫描${label}（0 – ${limit} ${unit}）`;
    dialog.onclose = () => {
      abort.abort();
      rows.replaceChildren();
      report.textContent = "";
    };
    dialog.showModal();
    try {
      let seed = 42;
      const metrics = [],
        values = [];
      const tasks = Array.from({ length: 512 }, (_, i) => {
        seed = (1664525 * seed + 1013904223) >>> 0;
        const value = i ? Math.round((limit * seed) / 4294967296) / scale : d.inputs[key];
        const inputs = { ...d.inputs, [key]: value },
          m = aero.evaluate({ ...d, inputs });
        values.push(value * scale);
        metrics.push(m);
        return m.issues.length ? null : vertical(m, n, inputs.load);
      });
      const count = Math.max(2, Math.min(4, navigator.hardwareConcurrency || 2));
      const a = await batch(1, tasks, abort.signal),
        b = await batch(count, tasks, abort.signal);
      const speed = (x) => x.ms.toFixed(1) + " ms · " + Math.round(512000 / x.ms) + " 组/s";
      const same =
        JSON.stringify(a.out) === JSON.stringify(b.out) &&
        JSON.stringify(a.out[0]) === JSON.stringify(simulate(tasks[0]));
      report.textContent = `串行 ${speed(a)}　并行 ×${count}　${speed(b)}　加速比 ${(a.ms / b.ms).toFixed(2)}×
${same ? "单次基准及 512 组终值一致" : "结果不一致"} · 首行为当前设计，初检拦截 ${tasks.filter((x) => !x).length} 组`;
      rows.innerHTML =
        `<table><thead><tr><th>序号</th><th>${label} ${unit}</th><th>升力 N</th><th>末高 m</th><th>末速 m/s</th><th>初检</th></tr></thead><tbody>` +
        a.out
          .map(
            (res, i) =>
              `<tr><td>${i + 1}</td><td>${fmt(values[i])}</td><td>${fmt(metrics[i].maxThrust)}</td><td>${res ? res[0].toFixed(2) : "—"}</td><td>${res ? res[1].toFixed(2) : "—"}</td><td>${metrics[i].issues.join("、") || "通过"}</td></tr>`,
          )
          .join("") +
        "</tbody></table>";
    } catch (e) {
      if (!abort.signal.aborted) report.textContent = "计算失败，请检查浏览器 Worker 支持";
    }
  }

  function plot(id, label, data, baseline, end, position, unit) {
    const max = Math.max(0.01, ...(data || []), ...baseline) * 1.08;
    const x = (i) => 2 + (236 * i) / (baseline.length - 1),
      y = (v) => 73 - (69 * v) / max;
    function curve(values) {
      return values
        .map((v, i) => (i ? "L" : "M") + x(i).toFixed(2) + "," + y(v).toFixed(2))
        .join(" ");
    }
    const line = data ? curve(data) : null;
    $(id).innerHTML =
      `<div>${label}<b>${data ? fmt(data[position]) : "—"} <small>${unit}</small></b></div>
    <svg viewBox="0 0 240 78" aria-hidden="true" preserveAspectRatio="none">
    <defs><linearGradient id="fill-${id}" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
    <path class="graphGrid" d="M2 9H238M2 41H238M2 73H238M2 9V73M61 9V73M120 9V73M179 9V73M238 9V73"/>
    <path class="refLine" d="${curve(baseline)}"/>
    ${
      data
        ? `<path fill="url(#fill-${id})" stroke="none" d="${line}L238,73H2Z"/>
    <path d="${line}" stroke-width="2.2"/><circle cx="${x(position)}" cy="${y(data[position])}" r="2.5" fill="currentColor"/>`
        : ""
    }</svg>
    <div class="plotScale"><span>0</span><span>${end}</span></div>`;
    const svg = $(id).querySelector("svg");
    const caption = $("traceCaption");
    svg.style.cursor = "crosshair";
    svg.insertAdjacentHTML("beforeend", '<path class="cursorLine" visibility="hidden"/>');
    const cursor = svg.lastElementChild;
    svg.onpointermove = (event) => {
      const rect = svg.getBoundingClientRect();
      const fraction = (((event.clientX - rect.left) * 240) / rect.width - 2) / 236;
      const i = Math.max(
        0,
        Math.min(baseline.length - 1, Math.round(fraction * (baseline.length - 1))),
      );
      const at = id === "drag" ? i + " m/s" : (i / 10).toFixed(1) + " s";
      const delta = data ? data[i] - baseline[i] : null;
      cursor.setAttribute("d", `M${x(i)} 6V73`);
      cursor.setAttribute("visibility", "visible");
      caption.querySelector("output").textContent =
        `${label} · ${at}　基准 ${fmt(baseline[i])} → ${data ? fmt(data[i]) : "—"} ${unit}${data ? "　差 " + (delta > 0 ? "+" : "") + fmt(delta) : ""}`;
      caption.classList.add("reading");
    };
    svg.onpointerleave = () => {
      cursor.setAttribute("visibility", "hidden");
      caption.classList.remove("reading");
    };
  }

  function experiment() {
    const { structure, rotors } = viewer.model,
      id = Lab.design.id;
    const lift = rotors.filter((r) => r.kind !== "tail");
    const micro = id === "UAV-01",
      scale = micro ? 1000 : 1,
      mass = micro ? "g" : "kg";
    const wing = id === "EVT-02",
      n = lift.length;
    if (structure.state.exploded || structure.state.overlay) {
      structure.apply({ exploded: false, overlay: false });
      viewer.reframe("stock");
    }
    Lab.sync();
    const panel = $("experiment");
    panel.innerHTML = `<h2><svg><use href="#sliders"/></svg>实验参数<button id="reset" title="重置当前机型的全部设计与工况">恢复基准</button></h2>
  <div class="expBody">
  <div class="expTitle"><strong>${$("name").textContent}</strong><span>${id}</span></div>
  <dl class="expStats"></dl>
  <div class="expGroup"><div class="groupName">机体与升力桨<button id="editRotor">逐桨调整 →</button></div><div id="expShape"></div></div>
  <div class="expGroup"><div class="groupName">动力与风阻<button id="auto"></button></div><div id="expPower"></div></div>
  <div id="expHint"></div>
  <div id="notice" role="status"></div>
  <div class="expBottom">
  <div class="expActions"><button id="openFile">载入 JSON</button><input hidden type="file" id="file" accept=".json"><button id="save">保存设计</button></div>
  <div class="expActions"><select aria-label="批跑变量" id="axis"><option value="load">扫描载荷</option><option value="drive">扫描动力</option></select><button id="run">批跑 512 组</button></div>
  </div></div>`;
    $("traces").innerHTML =
      `<div id="traceCaption"><b>实时估算</b><span>恒推力 · 10 s</span><small>虚线为基准</small><output></output></div>
  <div class="graphs"><div id="altitude"></div><div id="speed"></div><div id="drag"></div></div>`;
    const hint = $("expHint"),
      notice = $("notice");
    const renderers = [];
    const mixed = () => lift.some((r) => r.settings.diameter !== lift[0].settings.diameter);
    // Only restore the affected values. Keep the camera, actual mesh and spin phase.
    function field(group, key, title, unit, limits, read, apply, restore) {
      let before;
      const render = numericControl(
        $(group),
        "exp-" + key,
        title,
        unit,
        read,
        (v, moving) => {
          if (!moving) {
            if (key === "diameter") editor.remember(lift);
            else before = Lab.copy(Lab.params());
          }
          const [lo, hi, step] = limits();
          v = +Math.max(lo, Math.min(hi, Math.round(v / step) * step)).toFixed(5);
          apply(v);
          refresh(group === "expShape" ? key : null);
        },
        hint,
        () => {
          restore(before);
          refresh(group === "expShape" ? key : null);
        },
        key === "diameter" ? mixed : undefined,
      );
      renderers.push(() => render(read(), ...limits()));
    }
    field(
      "expShape",
      "length",
      "臂长",
      "%",
      () => [structure.limits().length, micro ? 130 : 125, 1],
      () => structure.state.length,
      (length) => structure.apply({ length }),
      (b) => structure.apply({ length: b.requested.length }),
    );
    field(
      "expShape",
      "diameter",
      "升力桨径",
      "mm",
      () => fieldsFor(lift[0]).diameter.slice(2),
      () => lift[0].settings.diameter,
      (diameter) => lift.forEach((r) => installBlades(r, { ...r.settings, diameter })),
      editor.restore,
    );
    function input(key, title, unit, limits, ratio = 1) {
      field(
        "expPower",
        key,
        title,
        unit,
        () => limits,
        () => +(Lab.inputs[key] * ratio).toFixed(5),
        (v) => {
          Lab.inputs[key] = v / ratio;
          if (key === "cd") {
            Lab.inputs.source = "manual";
            Lab.inputs.reference = "";
          }
        },
        (b) => {
          Lab.inputs = b.inputs;
        },
      );
    }
    input("drive", "可用动力", "%", aero.fields.drive.slice(2));
    input("load", "额外载荷", mass, micro ? [0, 100, 1] : [0, 3000, 1], scale);
    input("wind", "风速", "m/s", aero.fields.wind.slice(2));
    input("cd", "基础 Cd", "", aero.fields.cd.slice(2));
    function refresh(geometry = false) {
      if (geometry) {
        // Sweep changes can alter the minimum arm length, even with a stock frame.
        if (geometry === "diameter") structure.apply({});
        viewer.highlight(null);
        viewer.reframe("edit");
      }
      Lab.sync();
      const m = Lab.result,
        x = Lab.inputs,
        original = Lab.original;
      for (const render of renderers) render();
      hint.dataset.text = hint.textContent = mixed()
        ? "各桨直径不同，显示 01 号。调整会同步全部升力桨。"
        : `桨径同步 ${n} 组升力桨${wing ? "，不含尾推" : ""} · Esc 取消输入`;
      const blocked = !!m.issues.length;
      $("run").disabled = blocked;
      notice.classList.toggle("bad", blocked);
      notice.textContent = blocked ? "禁止试飞 · " + m.issues.join("、") : "初检通过 · 教学估算";
      $("auto").disabled = x.source === "estimate";
      $("auto").textContent = {
        estimate: "Cd 自动估算",
        solver: "外部 Cd · 恢复自动",
        manual: "手填 Cd · 恢复自动",
      }[x.source];
      panel.querySelector("dl").innerHTML = [
        ["总质量", m.mass * scale, mass],
        ["最大升力", m.maxThrust * (micro ? 1000 : 0.001), micro ? "mN" : "kN"],
        ["推重比", m.ratio, ""],
        ["迎风面积", m.area * (micro ? 1e4 : 1), micro ? "cm²" : "m²"],
      ]
        .map(
          ([label, v, u]) => `<div><dt>${label}</dt><dd>${fmt(v)} <small>${u}</small></dd></div>`,
        )
        .join("");
      const live = blocked ? null : simulate(vertical(m, n, x.load), true),
        stock = simulate(vertical(original, n, 0), true),
        drag = (q) =>
          Array.from({ length: 31 }, (_, i) => 0.6125 * q.area * q.cd * i * i * (micro ? 1e3 : 1));
      $("traceCaption").classList.remove("reading");
      plot("altitude", "高度", live?.H, stock.H, "10 s", 100, "m");
      plot("speed", "垂直速度", live?.V, stock.V, "10 s", 100, "m/s");
      plot("drag", "风阻", drag(m), drag(original), "30 m/s", x.wind, micro ? "mN" : "N");
    }
    $("auto").onclick = () => {
      Object.assign(Lab.inputs, { cd: aero.presets[id].cd, source: "estimate", reference: "" });
      refresh();
    };
    $("run").onclick = () => compare($("axis").value, { micro, scale, mass });
    $("reset").onclick = () => {
      selectModel(fleet.find((item) => item.id === id));
      Lab.open("experiment");
    };
    $("editRotor").onclick = () => {
      Lab.open("fleet");
      $("power").click();
    };
    $("save").onclick = () => Lab.save(Lab.packet(), id + "-设计");
    $("openFile").onclick = () => $("file").click();
    Lab.file(
      $("file"),
      (p) => {
        if (p?.module !== "04-design") return archive(p);
        if (p.schema_version !== "1.0" || p.scenario_id !== p.parameters?.id)
          throw Error("设计版本或机型无效");
        Lab.apply(p.parameters);
        Lab.open("experiment");
      },
      notice,
    );
    refresh();
    return () => {
      if ($("batchBox").open) $("batchBox").close();
      panel.replaceChildren();
      $("traces").replaceChildren();
    };
  }
  Lab.experiment = experiment;
  $("nav-experiment").onclick = (e) => {
    e.preventDefault();
    if (Lab.page !== "experiment") Lab.open("experiment");
  };
  if (location.hash === "#experiment") Lab.open("experiment");
})();
