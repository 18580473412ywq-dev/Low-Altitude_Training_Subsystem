Lab.add("handoff", (root) => {
  const { $ } = Lab,
    verified = !!Lab.proof;
  root.innerHTML = `<section class="sheet"><div class="bar"><h3>跨系统接收</h3><small>同分支离线脚本 · 接入页在新窗口打开</small></div>
 <div id="receivers"></div><p>接收页选择本页导出的验证 JSON。接收时重新装配模型、检查限位和工况、复算六项记录。只含本地机型编号与参数，无需传输模型文件。</p></section>
 <section class="sheet formSheet"><h3>设计与验证记录</h3>
 <b>${Lab.design.id}　${verified ? "6 / 6 已验证" : "待验证"}</b><p>${Lab.fmt(Lab.result.mass)} kg　推重比 ${Lab.fmt(Lab.result.ratio)}<br>风速 ${Lab.inputs.wind} m/s　迎角 ${Lab.inputs.alpha}°</p>
 <button class="primary" id="sendFile" ${verified ? "" : "disabled"}>导出验证 JSON</button>
 <p><button id="toTests">${verified ? "查看曲线" : "前往性能验证"}</button></p>
 <p>正式训练锁定原 Eve。接入页的评分由 04 定义，仅用于教学。原系统启动文件保持独立。</p></section>`;
  for (const [id, page, name, desc] of [
    [
      "01",
      "flight",
      "自由飞行与训练",
      Lab.design.id === "UAV-01"
        ? "不接收 UAV，可打开标准 Eve 训练。"
        : "两款经验证的 EVT 可用于自由飞行。",
    ],
    ["02", "sensor", "传感器与环境感知", "跟随视角、机载视点与光学对照。"],
    ["03", "planning", "深圳湾巡检", "选择机位，按预计时间与续航分配任务。"],
  ]) {
    $("receivers").insertAdjacentHTML(
      "beforeend",
      `<div class="checkStrip"><div><strong>${id}　${name}</strong><p>${desc}</p></div><a class="control" id="link-${id}" href="${page}.html" target="_blank" rel="noopener">打开接收页 ↗</a></div>`,
    );
  }
  $("sendFile").onclick = () => {
    if (Lab.proof) Lab.save(Lab.proof, Lab.design.id + "-验证");
  };
  $("toTests").onclick = () => Lab.open("tests");
});
