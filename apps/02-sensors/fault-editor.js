(() => {
  const $ = byId,
    box = $("faultBox"),
    seat = $("faultSlot"),
    type = $("faultKind");
  for (const [key, name] of Object.entries(FaultSim.labels))
    type.add(new Option(name, key));
  function explain() {
    $("faultOptions").hidden = !type.value;
    const fixed = ["failed", "loss"].includes(type.value);
    $("strength").hidden = fixed;
    $("faultLevel").disabled = fixed || !type.value;
    $("faultDelay").disabled = !type.value;
    $("faultDesc").textContent =
      {
        failed: "中断画面和读数，恢复后重新采样。",
        loss: "每 4 秒丢失前 2 秒的输出。",
        bias: "夜视增噪，可见光欠曝，其他读数产生正偏差。",
        environment: "按天气、雾强和场景温度，在 10 秒内逐渐降低量程或精度。",
      }[type.value] || "";
    $("armFault").textContent = type.value ? "应用到方案" : "恢复此位";
  }
  function sync() {
    const f = plan.faults?.[seat.value];
    type.value = f?.type || "";
    $("faultDelay").value = (f?.at_ms || 0) / 1000;
    $("faultLevel").value = f?.level || 75;
    explain();
    $("faultList").textContent =
      Object.entries(plan.faults || {})
        .map(
          ([id, f]) =>
            id +
            " 位　" +
            FaultSim.labels[f.type] +
            "　" +
            (f.at_ms ? f.at_ms / 1000 + " s 后" : "立即"),
        )
        .join("\n") || "全部正常";
  }
  type.onchange = explain;
  seat.onchange = sync;
  $("configureFault").onclick = () => {
    if (!hasCabin() || !analysis.items.length)
      return show("请使用有座舱且已装设备的机型", true);
    seat.replaceChildren(
      ...analysis.items.map(
        ({ slot, device }) =>
          new Option(
            slot.id + " 位 · " + slot.name + " · " + device.name,
            slot.id,
          ),
      ),
    );
    if (analysis.fit[previewMode || selected])
      seat.value = previewMode || selected;
    sync();
    box.showModal();
  };
  function applyFault(config, id) {
    if (Object.keys(config).length)
      plan.faults = FaultSim.validate(config, analysis.items);
    else delete plan.faults;
    shelf.remember();
    box.close();
    $("configureFault").textContent = plan.faults
      ? "故障实验 · " + Object.keys(plan.faults).length + " 处"
      : "故障实验";
    if (!$("preview").hidden)
      $("scene").contentWindow.postMessage(
        { type: "configureFault", faults: config, id },
        "*",
      );
    show(plan.faults ? "已更新故障实验，导出将包含设置" : "已恢复正常");
  }
  $("closeFault").onclick = () => box.close();
  $("clearFault").onclick = () => applyFault({}, "");
  $("faultForm").onsubmit = (e) => {
    e.preventDefault();
    const config = { ...plan.faults };
    if (type.value)
      config[seat.value] = {
        type: type.value,
        at_ms: Math.round(+$("faultDelay").value * 1000),
        level: +$("faultLevel").value,
      };
    else delete config[seat.value];
    applyFault(config, seat.value);
  };
})();
