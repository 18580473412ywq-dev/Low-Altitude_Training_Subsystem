// The three formal apps own their DOM and scene. Never infer success from window.open.
let patrolSession;
Lab.add("handoff", (root) => {
  const { $, proof, revision } = Lab;
  const model = Lab.design.id,
    verified = !!proof;
  const destinations = [
    [
      "01",
      "自由飞行",
      "01-scene",
      "flight",
      "M3 13 21 3 14 21 11 14Z M11 14 21 3",
      "仅限 EVT，正式训练锁定 Eve",
    ],
    [
      "02",
      "传感器与环境感知",
      "02-sensors",
      "sensor",
      "M3 8V3H8M16 3H21V8M21 16V21H16M8 21H3V16M17 12A5 5 0 1 0 7 12A5 5 0 1 0 17 12",
      "应用到装配实验室 · 安装传感器并预览",
    ],
    [
      "03",
      "任务规划",
      "03-planning",
      "planning",
      "M6 6H17A3 3 0 0 1 17 12H7A3 3 0 0 0 7 18H18 M5 4V8M19 16V20",
      "深圳湾协同巡检 · F02 起连续分配",
    ],
  ];
  const current = () =>
    root.isConnected && Lab.page === "handoff" && Lab.proof === proof && Lab.revision === revision;
  root.innerHTML = `<section class="handoff" aria-label="选择接收系统">
    <div class="passline"><div><h3>${verified ? "选择接收系统" : "先完成性能验证"}</h3>
    <p>${verified ? "正式入口在新窗口打开，接收结果以目标系统回执为准。" : "当前设计需要六项有效结果。修改设计或工况后需重新运行。"}</p></div>
    <button id="toTests" class="${verified ? "" : "primary"}">${verified ? "复核曲线" : "前往性能验证"} →</button></div>
    <div id="receivers"></div>
    <div class="reserve"><button id="sendFile" ${verified ? "" : "disabled"}>导出验证 JSON</button>
    <details><summary>手动导入与旧版兼容</summary>
    <p>在 01 飞行首页、02 装配实验室或 03 巡检机队的导入入口载入验证 JSON。以下为旧版演示，不能证明正式系统已接入。</p>
    <div class="oldLinks"></div></details></div>
  </section>`;
  let pending = null;
  function finish() {
    if (!pending) return;
    clearTimeout(pending.timer);
    window.removeEventListener("message", pending.listen);
    pending.port?.close();
    pending = null;
  }
  function launch(id, folder, status, button) {
    if (!current() || !proof) return;
    if (pending) pending.end("已停止等待回执", "wait");
    const request = crypto.randomUUID();
    const url = new URL(`../${folder}/index.html`, location.href);
    url.hash = new URLSearchParams({ from04: request, target: id });
    const show = (text, state) => {
      status.textContent = text;
      status.dataset.state = state;
    };
    const reuse = id === "03" && patrolSession && !patrolSession.child.closed;
    const child = reuse ? patrolSession.child : window.open(url.href, "_blank");
    if (!child) {
      show("窗口被阻止，请允许弹窗后重试", "error");
      return;
    }
    const job = { end, listen };
    pending = job;
    function end(text, state) {
      if (pending !== job) return;
      if (reuse && !job.port) patrolSession = null;
      if (current()) show(text, state);
      button.disabled = false;
      finish();
    }
    function listen(event) {
      const msg = event.data,
        port = event.ports[0];
      // file: windows have opaque origins. Bind a single-use port to this exact popup.
      if (
        !current() ||
        pending !== job ||
        event.source !== child ||
        !port ||
        msg?.type !== "04-ready" ||
        msg.request !== request ||
        (reuse && msg.first !== patrolSession?.first) ||
        msg.target !== id ||
        msg.version !== "1.0"
      )
        return;
      window.removeEventListener("message", listen);
      if (id === "03" && !reuse && msg.first === request)
        patrolSession = { child, first: request };
      if (reuse) {
        clearTimeout(job.timer);
        job.timer = setTimeout(() => end("未收到回执，请在机队中核对", "wait"), 30000);
      }
      job.port = port;
      port.onmessage = ({ data }) => {
        if (data?.request !== request || data.target !== id || data.type !== "04-result") return;
        const slot = id === "03" && /^F[0-9]{2}$/.test(data.slot) ? " · " + data.slot : "";
        if (data.applied === true && data.model === model && (id !== "03" || slot))
          end("已接收 · " + model + slot, "ok");
        else end("未接入 · " + String(data.reason || "回执与机型不符").slice(0, 90), "error");
      };
      port.postMessage({ type: "04-trials", request, target: id, packet: proof });
      show(id === "01" ? "等待飞行确认…" : id === "02" ? "已传递，等待装配确认…" : "等待机位确认…", "wait");
    }
    button.disabled = true;
    show("已打开，尚未确认接收", "wait");
    window.addEventListener("message", listen);
    if (reuse) {
      child.postMessage({ type: "04-invite", target: id, request, version: "1.0" }, "*");
      child.focus();
    }
    job.timer = setTimeout(
      () =>
        end(
          job.port ? "未收到回执，请在目标页核对" : "未收到接收端响应，请检查版本或手动导入",
          "wait",
        ),
      id === "01" ? 35000 : id === "03" ? (reuse ? 4000 : 30000) : 12000,
    );
  }
  for (const [id, name, folder, legacy, icon, description] of destinations) {
    const excluded = id === "01" && model === "UAV-01";
    $("receivers").insertAdjacentHTML(
      "beforeend",
      `<div class="destination">
     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>
     <div><h3><span>${id}</span> ${name}</h3><p>${description}</p></div>
     <output id="target-${id}" role="status" data-state="${excluded ? "excluded" : "idle"}">${excluded ? "不接收 UAV" : verified ? "可发起" : "待验证"}</output>
     <button id="link-${id}" aria-label="打开${name}正式入口" ${excluded || !verified ? "disabled" : ""}>应用到 ${id} ↗</button>
     </div>`,
    );
    const button = $("link-" + id);
    button.onclick = () => launch(id, folder, $("target-" + id), button);
    if (id === "02") continue;
    root
      .querySelector(".oldLinks")
      .insertAdjacentHTML(
        "beforeend",
        `<a href="${legacy}.html" target="_blank" rel="noopener">${id} ${name} ↗</a>`,
      );
  }
  $("sendFile").onclick = () => {
    if (current() && proof) Lab.save(proof, model + "-验证");
  };
  $("toTests").onclick = () => Lab.open("tests");
  return finish;
});
