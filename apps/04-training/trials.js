Lab.add("tests", (root) => {
  const { $, fmt } = Lab;
  root.innerHTML = `<div class="sheet trials"><div id="trialTabs"></div>
  <div id="values" class="bar"></div><div id="plot"></div><div class="bar" id="readout"></div><p id="caption"></p></div>
  <div class="sheet formSheet verifyPanel"><h3>验证工况</h3><div id="testEnv"></div>
  <button id="startTrials" class="primary">运行六项实验</button>
  <p id="testMsg" role="status"></p>
  <div class="row"><button id="saveRun">保存结果</button><button id="reviewRun">复核 JSON</button>
  <input type="file" accept=".json" id="importRun" hidden></div>
  <details class="method"><summary>教学估算 · 复核条件</summary>
  <p>原厂保持原配置，当前设计含附加载荷。复核前请恢复相同设计和工况，每项重算 61 个样点。</p></details></div>`;
  let tab = 0;
  $("reviewRun").onclick = () => $("importRun").click();
  const titles = ["静推", "悬停", "爬升", "风阻", "侧风", "续航"];
  const tabs = titles.map((title, i) => {
    const button = document.createElement("button");
    button.id = "trial-" + i;
    button.textContent = title;
    button.onclick = () => { tab = i; refresh(); };
    $("trialTabs").append(button);
    return button;
  });
  function refresh() {
    const proof = Lab.proof,
      stats = proof?.validation.datasets;
    $("startTrials").disabled = !!(Lab.result.issues.length || Lab.original.issues.length);
    $("saveRun").disabled = !proof;
    $("testMsg").className = proof ? "verified" : $("startTrials").disabled ? "bad" : "";
    $("testMsg").textContent = proof
      ? "已验证 · 6 / 6 项"
      : Lab.original.issues.length
        ? "原厂无法试飞，降低风速"
        : Lab.result.issues.length
          ? "无法验证 · " + Lab.result.issues[0]
          : "待验证 · 设计或工况变更后需重跑";
    tabs.forEach((e, i) => {
      e.disabled = !stats;
      e.setAttribute("aria-pressed", String(i === tab));
    });
    $("readout").replaceChildren();
    if (!stats) {
      $("values").textContent = $("caption").textContent = "";
      $("plot").textContent = "点击「运行六项实验」对照原厂与当前设计";
      return;
    }
    const { samples, values, unit, summary, axis, measure, desc } = stats[tab];
    $("values").innerHTML =
      `<strong>${summary} · ${unit}</strong><span style="color:#ffcf87">┄ 原厂　${fmt(values[0])}</span><b>━ 当前　${fmt(values[1])}</b><b class="delta">差值 ${values[1] > values[0] ? "+" : ""}${fmt(values[1]-values[0])} ${unit}</b>`;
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
      scrub.setAttribute("aria-valuetext", $("timepoint").textContent + "，" + $("twoValues").textContent);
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
    return {
      ...Lab.packet("04-trials"),
      model_version: modelVersion,
      validation: runTrials(aero, Lab.base, Lab.design),
    };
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
      // An old file can only be migrated here, by comparing to a fresh local run.
      const expected = Lab.copy(p);
      if (!Object.hasOwn(record.validation || {}, "basis")) {
        delete expected.validation.basis;
        if (!Object.hasOwn(record, "model_version")) delete expected.model_version;
      }
      verifyRun(record, expected);
      Lab.proof = p;
      refresh();
      $("testMsg").textContent = "复核通过 · 六项重算一致";
    },
    $("testMsg"),
  );
  refresh();
});
