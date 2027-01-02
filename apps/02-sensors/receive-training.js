// Native assembly entry. A new user action invalidates pending reads and handshakes.
(() => {
  const file = byId("file");
  let generation = 0;
  function cancel() {
    ++generation;
  }
  addEventListener("pagehide", cancel);
  document.addEventListener("input", cancel, true);
  document.addEventListener("click", cancel, true);
  file.addEventListener("cancel", cancel);
  function prepare(data) {
    if (data?.module === "04-trials") return Training04.designState(data, plan);
    if (data?.module === "04-design")
      throw Error("草稿不能接入，请先运行六项验证");
    return Lab.load(data);
  }
  async function read(item) {
    const ticket = ++generation;
    if (!item) return;
    try {
      if (item.size > 512000) throw Error("方案文件过大");
      const text = await item.text();
      if (generation !== ticket) return;
      const data = JSON.parse(text);
      const state = prepare(data);
      // Validate the entire file before considering a repeat. A matching
      // airframe alone is insufficient: different revisions share the same ID.
      const previous = plan.frames?.[plan.airframe]?.trials;
      if (data.module === "04-trials" && previous && data.scenario_id === plan.airframe) {
        let same = true;
        try {
          verifyRun(data, previous);
        } catch {
          same = false;
        }
        if (same) {
          confirmAction(
            "已装配 " + plan.airframe,
            [node("p", "验证包与当前机型一致。保留安装位、设备、吊舱和故障设置。")],
            "保留装配",
            () => show("已核对验证包 · 装配未变"),
          );
          return;
        }
      }
      shelf.replace(
        state,
        data.module === "04-trials"
          ? "应用 " + state.airframe + " 改装"
          : "导入方案",
      );
    } catch (error) {
      if (generation === ticket)
        show(
          "方案格式或安装位无效，当前装配未变 · " +
            (error instanceof SyntaxError ? "JSON 语法错误" : error.message),
          true,
        );
    }
  }
  file.onchange = () => {
    const item = file.files[0];
    file.value = "";
    read(item);
  };
  const available = () =>
    document.body.dataset.work === "assembly" &&
    !document.querySelector("dialog:modal");
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => {
    e.preventDefault();
    if (available()) read(e.dataTransfer.files[0]);
  });
  document.addEventListener("keydown", (e) => {
    if (
      e.code !== "KeyO" ||
      e.repeat ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      !available() ||
      e.target.closest?.("input,select,textarea,[contenteditable]")
    )
      return;
    e.preventDefault();
    file.click();
  });

  const params = new URLSearchParams(location.hash.slice(1));
  const request = params.get("from04"),
    target = "02";
  if (
    !opener ||
    !request ||
    params.get("target") !== target ||
    !window.MessageChannel
  )
    return;
  const ticket = generation;
  const { port1, port2 } = new MessageChannel();
  let used = false;
  function result(applied, reason) {
    port1.postMessage({
      type: "04-result",
      request,
      target,
      applied,
      reason,
      model: plan.airframe,
    });
    port1.close();
  }
  port1.onmessage = ({ data }) => {
    if (
      used ||
      data?.request !== request ||
      data.target !== target ||
      data.type !== "04-trials"
    )
      return;
    used = true;
    try {
      if (generation !== ticket || !available())
        throw Error("装配已变化，请重新发起接入");
      if (data.packet?.module !== "04-trials")
        throw Error("需要 04 性能验证包");
      const next = shelf.receive(prepare(data.packet));
      const rig = studioView.training;
      // update() renders synchronously. Confirm the installed mesh, not just a parsed file.
      requestAnimationFrame(() => {
        if (
          plan !== next ||
          !rig ||
          rig !== studioView.training ||
          rig.packet !== data.packet ||
          !rig.m.root.parent ||
          !rig.m.root.visible ||
          rig.m.root.name !== plan.airframe ||
          rig.m.rotors.length !== data.packet.parameters.rotors.length ||
          studioView.mounts.children.length !== analysis.frame.slots.length
        )
          result(false, "装配状态变化，请检查机型");
        else result(true);
      });
    } catch (error) {
      show("未接入 · " + error.message, true);
      result(false, error.message);
    }
  };
  opener.postMessage(
    { type: "04-ready", version: "1.0", target, request },
    "*",
    [port2],
  );
  addEventListener("pagehide", () => port1.close(), { once: true });
})();
