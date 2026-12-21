const $ = (id) => document.getElementById(id);
const fields = {
  r: [geometry, "臂长 m", 0.18, 0.6, 0.01],
  d: [geometry, "桨径 m", 0.1, 0.5, 0.01],
  mass: [power, "空机质量 kg", 0.5, 10, 0.1],
  load: [power, "载荷 kg", 0, 10, 0.1],
  force: [power, "单桨推力 N", 0, 40, 0.5],
  cd: [aero, "阻力系数 Cd", 0.1, 3, 0.05],
  area: [aero, "参考面积 m²", 0.01, 2, 0.001],
};
let manual = false,
  p,
  busy = false;
for (const [id, [group, title, min, max, step]] of Object.entries(fields)) {
  group.insertAdjacentHTML(
    "beforeend",
    `<label title="${min} ～ ${max}">${title}<input type=number id="${id}" min="${min}" max="${max}" step="${step}"></label>`,
  );
  $(id).oninput = () => {
    if (id === "area") manual = true;
    update();
  };
}
function validate(q) {
  if (!q || ![4, 6].includes(q.n)) throw Error("机型无效");
  for (const [id, [, title, min, max]] of Object.entries(fields))
    if (!Number.isFinite(q[id]) || q[id] < min || q[id] > max)
      throw Error(title + " 请输入 " + min + " ～ " + max);
  if (q.d >= 2 * q.r * Math.sin(Math.PI / q.n) - 1e-9)
    throw Error("相邻桨盘相交，请减小桨径或增加臂长");
}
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
function plot(el, data, end, width, color) {
  const max = Math.max(0.01, ...data);
  const pts = data
    .map((y, i) => [
      6 + (i * (width - 14)) / (data.length - 1),
      83 - (y / max) * 60,
    ])
    .join(" ");
  el.innerHTML = `<svg viewBox="0 0 ${width} 108"><path d="M6 23H${width - 8}M6 53H${width - 8}M6 83H${width - 8}" stroke="#355068"/><polygon points="6,83 ${pts} ${width - 8},83" fill="${color}" opacity=".1"/><polyline points="${pts}" stroke="${color}" stroke-width="2.4" fill="none"/><g fill="#ccdeee" font-size="12"><text x="5" y="16">${max.toFixed(2)}</text><text x="5" y="102">0</text><text x="${width - 7}" y="102" text-anchor="end">${end}</text></g></svg>`;
}
function clearBatch() {
  rows.innerHTML = "";
  report.textContent =
    "512 组工况，每组 10 秒。计入线程启动与通信，并行可能更慢。";
}
axis.onchange = clearBatch;
function update() {
  clearBatch();
  const q = { n: +n.value };
  for (const id in fields) q[id] = $(id).valueAsNumber;
  if (!manual && Number.isFinite(q.r + q.d))
    area.value = q.area = +(
      0.04 +
      q.n * (0.04 * q.r + (0.1 * Math.PI * q.d * q.d) / 4)
    ).toFixed(3);
  rule.textContent =
    (manual ? "面积手动锁定" : "面积自动估算") +
    " · 机身 0.04 m² + 臂长 × 0.04 m × 臂数 + 总桨盘面积的 10%";
  try {
    validate(q);
  } catch (e) {
    notice.textContent = e.message + "。保留上次有效预览。";
    save.disabled = run.disabled = true;
    return;
  }
  p = q;
  save.disabled = run.disabled = false;
  build(p);
  const m = p.mass + p.load,
    t = p.force * p.n,
    ratio = t / (9.81 * m);
  model.textContent =
    (p.n === 4 ? "Q4" : "H6") +
    "　/　外径 " +
    (2 * p.r + p.d).toFixed(2) +
    " m";
  summary.innerHTML = `总质量　<b>${m.toFixed(2)} kg</b><p>总推力　<b>${t.toFixed(2)} N</b></p>推重比　<b>${ratio.toFixed(3)}</b>`;
  notice.textContent =
    ratio <= 1 ? "推力不足以离地" : ratio > 3 ? "推重比偏高，请检查参数" : "";
  const { z, v, H, V } = simulate(p, true);
  result.innerHTML = `10 s 末　高度 <b>${z.toFixed(2)} m</b>　速度 <b>${v.toFixed(2)} m/s</b>`;
  plot(
    drag,
    Array.from({ length: 41 }, (_, i) => 0.6125 * p.cd * p.area * (i / 2) ** 2),
    20,
    290,
    "#ffc16b",
  );
  plot(heightPlot, H, "10 s", 140, "#55f0db");
  plot(speedPlot, V, "10 s", 140, "#54b6ff");
}
function apply(q, locked = false) {
  manual = locked;
  n.value = q.n;
  for (const id in fields) $(id).value = q[id];
  update();
}
function preset() {
  const six = n.value === "6";
  apply({
    n: +n.value,
    r: six ? 0.38 : 0.32,
    d: 0.28,
    mass: six ? 3 : 2,
    load: 0.5,
    force: 8,
    cd: 1,
    area: 0.1,
  });
}
n.onchange = preset;
reset.onclick = () => {
  home();
  axis.selectedIndex = n.selectedIndex = 0;
  preset();
};
auto.onclick = () => {
  manual = false;
  cd.value = 1;
  update();
};
save.onclick = () => {
  const a = document.createElement("a");
  a.download = "training.json";
  a.href = URL.createObjectURL(
    new Blob([
      JSON.stringify(
        {
          schema_version: 1,
          module: "04-training",
          scenario_id: "vertical",
          seed: 42,
          parameters: { ...p, manual },
        },
        null,
        2,
      ),
    ]),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
openFile.onclick = () => file.click();
file.onchange = async () => {
  try {
    const c = JSON.parse(await file.files[0].text());
    if (
      c.schema_version !== 1 ||
      c.module !== "04-training" ||
      c.scenario_id !== "vertical" ||
      c.seed !== 42 ||
      typeof c.parameters?.manual !== "boolean"
    )
      throw Error("格式错误");
    validate(c.parameters);
    if (!busy) apply(c.parameters, c.parameters.manual);
  } catch (e) {
    notice.textContent = "载入失败，请检查机型文件";
  } finally {
    file.value = "";
  }
};
reset.click();

function batch(count, tasks) {
  return new Promise((resolve, reject) => {
    const source =
      simulate.toString() +
      ";onmessage=e=>{for(const [i,q] of e.data)postMessage([i,simulate(q)])}";
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    const workers = [],
      out = [],
      start = performance.now();
    let done = 0;
    function stop() {
      workers.forEach((w) => w.terminate());
      URL.revokeObjectURL(url);
    }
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
            report.textContent =
              (count === 1 ? "串行" : "并行") +
              "　" +
              done +
              " / " +
              tasks.length;
          if (done === tasks.length) {
            const ms = performance.now() - start;
            stop();
            resolve({ out, ms });
          }
        };
        w.postMessage(
          tasks.map((q, i) => [i, q]).filter(([i]) => i % count === j),
        );
      }
    } catch (e) {
      stop();
      reject(e);
    }
  });
}
run.onclick = async () => {
  busy = true;
  const controls = document.querySelectorAll("button,select,input");
  controls.forEach((c) => (c.disabled = true));
  rows.innerHTML = "";
  report.textContent = "正在启动串行试验…";
  try {
    let seed = 42;
    const key = axis.value,
      limit = fields[key][3];
    const tasks = Array.from({ length: 512 }, (_, i) => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return {
        ...p,
        [key]: i ? +((limit * seed) / 4294967296).toFixed(2) : p[key],
      };
    });
    const count = Math.max(2, Math.min(4, navigator.hardwareConcurrency || 2));
    const a = await batch(1, tasks),
      b = await batch(count, tasks);
    const fmt = (x) =>
      x.ms.toFixed(1) + " ms · " + Math.round(512000 / x.ms) + " 组/s";
    const same =
      JSON.stringify(a.out) === JSON.stringify(b.out) &&
      JSON.stringify(a.out[0]) === JSON.stringify(simulate(p));
    report.textContent =
      "串行 " +
      fmt(a) +
      "　｜　并行 ×" +
      count +
      "　" +
      fmt(b) +
      "　｜　加速比 " +
      (a.ms / b.ms).toFixed(2) +
      "× " +
      (a.ms < b.ms ? "（并行较慢）" : "") +
      "　｜　" +
      (same ? "单次基准及 512 组终值一致" : "结果不一致");
    rows.innerHTML =
      "<table><thead><tr><th>编号</th><th>载荷 kg</th><th>单桨 N</th><th>末高 m</th><th>末速 m/s</th><th>状态</th></tr></thead><tbody>" +
      a.out
        .map(
          ([z, v], i) =>
            `<tr><td>${i + 1}</td><td>${tasks[i].load}</td><td>${tasks[i].force}</td><td>${z.toFixed(2)}</td><td>${v.toFixed(2)}</td><td>${z ? "离地" : "推力不足"}</td></tr>`,
        )
        .join("") +
      "</tbody></table>";
  } catch (e) {
    report.textContent = "计算失败，请检查浏览器 Worker 支持";
  } finally {
    busy = false;
    controls.forEach((c) => (c.disabled = false));
  }
};
