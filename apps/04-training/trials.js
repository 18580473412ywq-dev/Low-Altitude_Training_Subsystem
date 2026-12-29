function runTrials(engine, stock, design) {
  const env = design.inputs,
    planes = [stock, design];
  const pair = planes.map((d) => engine.evaluate(d, env));
  for (const [i, m] of pair.entries())
    if (m.issues.length) throw Error((i ? "当前" : "原厂") + "无法试飞 · " + m.issues.join("、"));
  const side = planes.map((d) => engine.evaluate(d, { ...env, direction: 90 }));
  const datasets = [];
  function series(name, axis, measure, summary, unit, desc, xMax, fn, total) {
    const samples = Array.from({ length: 61 }, (_, i) => {
      const x = (i / 60) * xMax;
      return [x, ...pair.map((m, j) => fn(m, x, j))];
    });
    const values = total ? pair.map(total) : samples.at(-1).slice(1);
    if (![...samples.flat(), ...values].every(Number.isFinite)) throw Error("实验结果超出范围");
    datasets.push({ name, axis, measure, summary, unit, desc, samples, values });
  }
  series(
    "静推",
    "油门 %",
    "推力 N",
    "满油门",
    "N",
    "静止空气，升力桨推力按油门平方估算，不含尾推。",
    100,
    (m, x) => m.maxThrust * (x / 100) ** 2,
  );
  series(
    "悬停",
    "时间 s",
    "耗电 Wh",
    "60 秒耗电",
    "Wh",
    "静风定高，按桨盘诱导功率和经验效率估算。",
    60,
    (m, t) => (m.hover * t) / 3600,
  );
  series(
    "爬升",
    "时间 s",
    "高度 m",
    "15 秒高度",
    "m",
    "从静止满推爬升，按剩余推力与二次阻力估算，不含高度控制。",
    15,
    (m, t) => {
      const k = (0.5 * 1.225 * m.area * m.cd) / m.mass;
      return Math.log(Math.cosh(Math.sqrt(m.accel * k) * t)) / k;
    },
  );
  series(
    "风阻",
    "风速 m/s",
    "阻力 N",
    "设定风速",
    "N",
    "保持所选风向、迎角，风速由零升至设定值。",
    env.wind,
    (m, v) => 0.5 * 1.225 * m.area * m.cd * v * v,
  );
  series(
    "侧风",
    "时间 s",
    "漂移 m",
    "10 秒偏移",
    "m",
    "相同风速和迎角下，固定正侧风 90°，无横向位置控制。",
    10,
    (m, t, j) => {
      const k = (0.5 * 1.225 * side[j].area * m.cd) / m.mass;
      return env.wind * t - Math.log1p(k * env.wind * t) / k;
    },
  );
  series(
    "续航",
    "时间 min",
    "剩余电量 Wh",
    "可用时长",
    "min",
    "按当前风况定点抗风，预留 15% 电量。耗尽后曲线保持为零。",
    Math.max(...pair.map((m) => m.minutes)),
    (m, t) => Math.max(0, m.wh - (t * m.power) / 60),
    (m) => m.minutes,
  );
  return { method: "04-lumped-1", datasets };
}
function verifyRun(record, expected) {
  if (JSON.stringify(record) !== JSON.stringify(expected))
    throw Error("记录缺失、过期或与重算不符");
}
Lab.add("tests", (root) => {
  const { $, fmt } = Lab;
  root.innerHTML = `<div class="sheet trials"><div id="trialTabs"></div>
  <div id="values" class="bar"></div><div id="plot"></div><div class="bar" id="readout"></div><p id="caption"></p></div>
  <div class="sheet formSheet"><h3>同工况对照</h3><div id="testEnv"></div>
  <button id="startTrials" class="primary">运行六项实验</button>
  <p id="testMsg" role="status"></p>
  <div class="row"><button id="saveRun">保存结果</button><label class="control">复核记录<input type="file" accept=".json" id="importRun" hidden></label></div>
  <p>教学估算 · 原厂保持原配置，当前设计包含附加载荷。复核时请先恢复同一设计与工况。</p></div>`;
  let tab = 0;
  function refresh() {
    const proof = Lab.proof,
      stats = proof?.validation.datasets;
    $("startTrials").disabled = !!(Lab.result.issues.length || Lab.original.issues.length);
    $("saveRun").disabled = !proof;
    $("testMsg").className = "";
    $("testMsg").textContent = proof
      ? "已完成 · 每项 61 个样点"
      : Lab.original.issues.length
        ? "原厂无法试飞，降低风速"
        : Lab.result.issues.length
          ? "请先解决设计问题"
          : "待验证 · 修改后需重跑";
    $("trialTabs").innerHTML = ["静推", "悬停", "爬升", "风阻", "侧风", "续航"]
      .map(
        (v, i) =>
          `<button id="trial-${i}" aria-pressed="${i === tab}" ${stats ? "" : "disabled"}>${v}</button>`,
      )
      .join("");
    [...$("trialTabs").children].forEach(
      (e, i) =>
        (e.onclick = () => {
          tab = i;
          refresh();
        }),
    );
    $("readout").replaceChildren();
    if (!stats) {
      $("values").textContent = $("caption").textContent = "";
      $("plot").textContent = "运行实验后，在这里对照原厂与当前曲线";
      return;
    }
    const { samples, values, unit, summary, axis, measure, desc } = stats[tab];
    $("values").innerHTML =
      `<strong>${summary} · ${unit}</strong><span style="color:#ffcf87">┄ 原厂　${fmt(values[0])}</span><b>━ 当前　${fmt(values[1])}</b>`;
    $("caption").textContent = desc;
    const max = Math.max(...samples.flatMap((r) => r.slice(1))) || 1,
      end = samples.at(-1)[0];
    const x = (i) => 94 + (end ? i / 60 : 0) * 646,
      y = (v) => 329 - (v / max) * 283;
    const ticks = Array.from(
      { length: 6 },
      (_, i) => `<path stroke="#294259" d="M94 ${y((max * i) / 5)}h646"/>
    <text text-anchor="end" x="83" y="${y((max * i) / 5) + 5}">${fmt((max * i) / 5)}</text>
    ${end || !i ? `<text x="${x(i * 12)}" y="356" text-anchor="middle">${fmt((end * i) / 5)}</text>` : ""}`,
    ).join("");
    const curves = [2, 1]
      .map(
        (j) =>
          `<polyline points="${samples.map((a, i) => x(i) + "," + y(a[j])).join(" ")}" stroke="${j === 1 ? "#ffcf87" : "#56dafa"}" fill="none" stroke-width="${j === 1 ? 2.5 : 4}" stroke-dasharray="${j === 1 ? "9 7" : "none"}"/><circle cx="${x(60)}" cy="${y(samples[60][j])}" r="${j === 1 ? 3 : 6}" fill="${j === 1 ? "#ffcf87" : "#56dafa"}"/>`,
      )
      .join("");
    $("plot").innerHTML =
      `<svg viewBox="0 0 792 400" role="img" aria-label="${measure}随${axis}变化"><text x="94" y="20">${measure}</text><text x="414" y="390" text-anchor="middle">${axis}</text>${ticks}${curves}<g id="cursor"></g></svg>`;
    $("readout").innerHTML =
      `<input aria-label="逐点读数" type="range" min="0" max="60" id="sample" value="30" ${end ? "" : "disabled"}><span id="timepoint"></span><span id="twoValues"></span><b id="difference"></b>`;
    const scrub = $("sample");
    function mark() {
      const i = +scrub.value,
        [t, a, b] = samples[i];
      $("timepoint").textContent = axis + "　" + fmt(t);
      $("twoValues").textContent = measure + "　" + fmt(a) + " → " + fmt(b);
      $("difference").textContent = "差　" + (b > a ? "+" : "") + fmt(b - a);
      $("cursor").innerHTML =
        `<path d="M${x(i)} 46V329" stroke="#91b4cf" stroke-dasharray="4 4"/><circle cx="${x(i)}" cy="${y(b)}" r="7" fill="#56dafa"/><circle cx="${x(i)}" cy="${y(a)}" r="4" fill="#ffcf87"/>`;
    }
    scrub.oninput = mark;
    const svg = $("plot").firstElementChild;
    svg.onpointerdown = svg.onpointermove = (e) => {
      if (!end) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      scrub.value = Math.round(((p.x - 94) * 60) / 646);
      mark();
    };
    mark();
  }
  Lab.controls($("testEnv"), ["wind", "direction", "alpha"], refresh);
  function compute() {
    return { ...Lab.packet("04-trials"), validation: runTrials(aero, Lab.base, Lab.design) };
  }
  $("startTrials").onclick = () => {
    Lab.proof = compute();
    refresh();
  };
  $("saveRun").onclick = () => {
    if (Lab.proof) Lab.save(Lab.proof, Lab.design.id + "-验证");
  };
  Lab.file(
    $("importRun"),
    (record) => {
      const p = compute();
      verifyRun(record, p);
      Lab.proof = p;
      refresh();
      $("testMsg").textContent = "复核通过 · 六项重算一致";
    },
    $("testMsg"),
  );
  refresh();
});
