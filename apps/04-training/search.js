// The same kernel runs in a single Worker and in disjoint partitions.
// Only effective geometry can be simulated. Keep request values for reload.
function candidate(d, row) {
  const { length, thickness, battery, drive } = row;
  return {
    ...d,
    requested: { ...d.requested, length },
    frame: { ...d.frame, length, thickness, battery },
    inputs: { ...d.inputs, drive },
  };
}
function simulateGrid({ design, limits, grid, begin, end }) {
  const engine = engineering(),
    data = [];
  for (let i = begin; i < end; i++) {
    let j = i;
    const row = { i };
    for (const [key, a] of Object.entries(grid)) {
      row[key] = a[j % a.length];
      j = Math.floor(j / a.length);
    }
    if (row.length < limits.length) {
      data.push({ i, issue: "结构限位" });
      continue;
    }
    const r = engine.evaluate(candidate(design, row));
    if (r.issues.length) {
      data.push({ i, issue: r.issues[0] });
      continue;
    }
    // 15 s full power vertical trial. Integrate quadratic drag using midpoint steps.
    let h = 0,
      v = 0;
    const k = (0.5 * 1.225 * r.area * r.cd) / r.mass,
      dt = 0.05;
    for (let t = 0; t < 300; t++) {
      const mid = v + 0.5 * dt * (r.accel - k * v * v);
      h += dt * mid;
      v += dt * (r.accel - k * mid * mid);
    }
    data.push({
      ...row,
      height: h,
      power: r.power,
      minutes: r.minutes,
      ratio: r.ratio,
      clearance: r.clearance,
    });
  }
  return data;
}
function launchSearch(config, progress) {
  const workers = new Set();
  let aborted = false;
  const source =
    [engineering, candidate, simulateGrid].map((fn) => fn.toString()).join("\n") +
    "\nonmessage=e=>postMessage(simulateGrid(e.data))";
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  const count = Object.values(config.grid).reduce((n, a) => n * a.length, 1);
  const concurrency = Math.min(4, Math.max(2, navigator.hardwareConcurrency || 2));
  function stop() {
    aborted = true;
    for (const w of workers) {
      w.terminate();
      w.cancel();
    }
    workers.clear();
    URL.revokeObjectURL(url);
  }
  async function pass(n) {
    const start = performance.now();
    const pieces = await Promise.all(
      Array.from(
        { length: n },
        (_, i) =>
          new Promise((resolve, reject) => {
            const w = new Worker(url);
            workers.add(w);
            w.cancel = () => reject(Error("已取消"));
            w.onmessage = ({ data }) => {
              w.terminate();
              workers.delete(w);
              resolve(data);
            };
            w.onmessageerror = w.onerror = (e) => {
              e.preventDefault?.();
              reject(Error("Worker 运行失败"));
            };
            w.postMessage({
              ...config,
              begin: Math.floor((count * i) / n),
              end: Math.floor((count * (i + 1)) / n),
            });
          }),
      ),
    );
    const data = pieces.flat();
    return { data, ms: performance.now() - start };
  }
  async function run() {
    progress("串行计算中");
    const a = await pass(1);
    if (aborted) throw Error("已取消");
    progress(concurrency + " 个 Worker 并行计算中");
    const b = await pass(concurrency);
    const rejects = {},
      rows = [];
    if (a.data.length !== count || b.data.length !== count) throw Error("任务不完整");
    b.data.forEach((r, i) => {
      if (r.i !== i || JSON.stringify(r) !== JSON.stringify(a.data[i]))
        throw Error("串并行校验未通过");
      if (r.issue) rejects[r.issue] = (rejects[r.issue] || 0) + 1;
      else rows.push(r);
    });
    return { count, concurrency, serial: a.ms, parallel: b.ms, rejects, rows };
  }
  return { stop, result: run().finally(stop) };
}
(() => {
  let undo = null;
  Lab.add("scan", (root) => {
    const { $, fmt } = Lab;
    if (undo?.revision !== Lab.revision) undo = null;
    const id = Lab.design.id,
      micro = id === "UAV-01",
      wing = id === "EVT-02";
    const min = micro ? 92 : wing ? 90 : 88,
      max = micro ? 130 : 125,
      thick = wing ? 110 : 135;
    const source = Lab.copy(Lab.design),
      rev = Lab.revision,
      limits = viewer.model.structure.limits();
    let job = null,
      latest = null;
    root.innerHTML = `<section class="sheet"><div class="bar"><h3>候选方案</h3><small id="countGrid"></small></div>
    <div id="bench" class="checkStrip"></div>
    <p role="status" id="scanStatus"></p>
    <div id="ranking"></div></section>
    <section class="sheet formSheet"><h3>扫描范围</h3>
    <p>臂长 ${min}–${max}%　粗细 75–${thick}%<br>三种电池 · 桨叶、载荷与风况沿用当前设计</p>
    <label>动力范围 / %</label><div class="driveRow"><input type="number" id="low" aria-label="动力下限" min="0" max="150" value="50"> 至 <input type="number" aria-label="动力上限" id="high" min="0" max="150" value="130"></div>
    <select id="density" aria-label="采样密度"><option value="0">快速扫描</option><option selected value="1">标准扫描</option><option value="2">精细扫描</option></select>
    <select id="goal" aria-label="排序目标"><option value="minutes">优先长续航</option><option value="power">优先低功率</option><option value="height">优先爬升高度</option></select>
    <div class="row"><button id="search" class="primary">扫描并校验</button><button id="stopSearch" disabled>取消</button></div>
    <p>每组模拟 15 秒爬升，续航按抗风功率估算。单机 Worker，耗时含启动和传输。</p>
    <div class="row"><button id="undoScan">撤销应用</button><button id="resetScan">恢复原厂</button></div></section>`;
    const status = $("scanStatus"),
      ranking = $("ranking"),
      bench = $("bench");
    const powerKeys = ["low", "high", "density"];
    function values(lo, hi, n) {
      return [
        ...new Set(Array.from({ length: n }, (_, i) => Math.round(lo + ((hi - lo) * i) / (n - 1)))),
      ];
    }
    function grid() {
      const [l, t, d] = [
        [9, 7, 11],
        [17, 13, 21],
        [33, 25, 31],
      ][+$("density").value];
      return {
        drive: values(+$("low").value, +$("high").value, d),
        length: values(min, max, l),
        thickness: values(75, thick, t),
        battery: ["none", "standard", "large"],
      };
    }
    function valid() {
      return (
        ["low", "high"].every((k) => $(k).validity.valid && Number.isFinite($(k).valueAsNumber)) &&
        +$("high").value >= +$("low").value
      );
    }
    function state() {
      $("stopSearch").disabled = !job;
      $("search").disabled = !!job || !valid();
      $("undoScan").disabled = !!job || !undo;
      $("resetScan").disabled = !!job;
      for (const k of powerKeys) $(k).disabled = !!job;
    }
    function clear() {
      latest = null;
      ranking.replaceChildren();
      status.className = "";
      status.textContent = valid()
        ? "将按初检和装配限位过滤，串并行逐项一致后才能应用。"
        : "请填写 0–150 的整数，下限不能高于上限";
      if (!valid()) status.className = "bad";
      $("countGrid").textContent = valid()
        ? Object.values(grid())
            .reduce((n, a) => n * a.length, 1)
            .toLocaleString() + " 组"
        : "";
      bench.innerHTML = `<span>当前续航 <b>${fmt(Lab.result.minutes)} min</b></span><span>推重比 <b>${fmt(Lab.result.ratio)}</b></span><span>功率 <b>${fmt(Lab.result.power)} W</b></span>`;
      state();
    }
    function rank() {
      if (!latest) return;
      const key = $("goal").value,
        dir = key === "power" ? 1 : -1;
      const { count, serial, parallel, concurrency, rows, rejects } = latest;
      rows.sort(
        (a, b) =>
          dir * (a[key] - b[key]) || b.ratio - a.ratio || b.clearance - a.clearance || a.i - b.i,
      );
      const best = [],
        seen = new Set();
      for (const row of rows) {
        const group = [row.length, row.thickness, row.battery].join();
        if (seen.has(group)) continue;
        seen.add(group);
        best.push(row);
        if (best.length === 5) break;
      }
      const stat = (text, t) =>
        `<span>${text} <b>${fmt(t)} ms</b> · ${Math.round((count / t) * 1000).toLocaleString()} 组/s</span>`;
      bench.innerHTML =
        stat("串行", serial) +
        stat(concurrency + " 路", parallel) +
        `<b>${fmt(serial / parallel)} ×</b>`;
      $("countGrid").textContent = `${count} 组一致 · ${rows.length} 可用`;
      const reasons = Object.entries(rejects)
        .map(([key, n]) => key + " " + n)
        .join("　");
      status.textContent =
        (rows.length ? "按首项原因排除 · " : "无可行方案 · ") + (reasons || "无冲突");
      if (!best.length) return;
      ranking.innerHTML = `<table><thead><tr><th>臂长 / 粗细</th><th>增配电池</th><th>动力</th><th>续航 min</th><th>功率 W</th><th>爬升 m</th><th></th></tr></thead><tbody>${best.map((r) => `<tr><th>${r.length}% / ${r.thickness}%</th><td>${{ none: "无", standard: "标准", large: "大容量" }[r.battery]}</td><td>${r.drive}%</td><td>${fmt(r.minutes)}</td><td>${fmt(r.power)}</td><td>${fmt(r.height)}</td><td><button>应用</button></td></tr>`).join("")}</tbody></table><p>每种结构与电池保留最优动力，同分优先推重比、净距。应用后请重新验证。</p>`;
      [...ranking.querySelectorAll("button")].forEach(
        (b, i) =>
          (b.onclick = () => {
            if (rev !== Lab.revision) {
              clear();
              status.textContent = "设计已变化，请重新扫描";
              return;
            }
            const row = best[i];
            Lab.apply(Lab.params(candidate(source, row)));
            if (
              Lab.result.issues.length ||
              ["minutes", "power", "ratio", "clearance"].some((k) => Lab.result[k] !== row[k])
            ) {
              Lab.apply(Lab.params(source));
              Lab.open("scan");
              $("scanStatus").textContent = "装配复核未通过，已回退";
              return;
            }
            undo = { before: Lab.params(source), revision: Lab.revision };
            Lab.open("fleet");
          }),
      );
    }
    for (const k of powerKeys) $(k).oninput = clear;
    $("goal").onchange = rank;
    $("undoScan").onclick = () => {
      if (undo?.revision !== Lab.revision) return;
      Lab.apply(undo.before);
      undo = null;
      Lab.open("fleet");
    };
    $("resetScan").onclick = () => {
      const { wind, direction, alpha } = Lab.inputs;
      const p = Lab.copy(Lab.params(Lab.base));
      Object.assign(p.inputs, { wind, direction, alpha });
      Lab.apply(p);
      undo = null;
      Lab.open("fleet");
    };
    $("search").onclick = async () => {
      if (job || !valid()) return;
      clear();
      try {
        job = launchSearch(
          { design: source, grid: grid(), limits },
          (v) => (status.textContent = v),
        );
        state();
        const result = await job.result;
        if (rev !== Lab.revision) throw Error("设计已变化，丢弃过期结果");
        latest = result;
        rank();
      } catch (e) {
        status.textContent = e.message;
        status.className = "bad";
      } finally {
        job = null;
        if (Lab.page === "scan" && root.contains(status)) state();
      }
    };
    $("stopSearch").onclick = () => job?.stop();
    clear();
    return () => {
      job?.stop();
      latest = null;
    };
  });
})();
