// Keep the workbench and its temporary models out of the saved assembly.
const workspace = (() => {
  const $ = (id) => document.getElementById(id),
    frame = $("benchFrame"),
    drafts = new Map();
  let current = "assembly",
    benchReady = false,
    clean = false,
    lastConfig = "",
    viewState,
    device = "",
    lastSeat = "";
  const keys = ["assembly", "editScene", "open", "experiment"];
  function sendBench() {
    if (!benchReady) return;
    frame.contentWindow.postMessage(
      current === "experiment"
        ? {
            type: "workbench",
            state: Lab.pack(plan),
            selected,
            muted: sound.muted,
            volume: $("volume").value,
          }
        : { type: "suspendBench" },
      "*",
    );
  }
  function setClean(on) {
    clean = on;
    document.body.classList.toggle("clean", on);
  }
  function badge() {
    const pending =
      drafts.get(plan.scenario)?.dirty === true && current !== "editScene";
    $("editScene").classList.toggle("pending", pending);
    $("draftNotice").hidden = !pending;
    $("draftNotice").textContent =
      current === "assembly"
        ? "场景修改未应用 · 继续编辑"
        : "场景修改未应用 · 当前使用已应用版本";
    $("editScene").title = pending ? "继续编辑未应用的场景" : "";
  }
  $("draftNotice").onclick = () => go("editScene");
  function go(next, discard = false) {
    if (current === next || $(next).disabled) return;
    $("message").textContent = "";
    if (current === "editScene") {
      const draft = workspace.scene.suspend();
      if (discard) drafts.delete(plan.scenario);
      else drafts.set(plan.scenario, draft);
    }
    if (current === "open") {
      device = previewMode;
      setClean(false);
      stopPreview();
    } else sound.stop();
    current = next;
    document.body.dataset.work = next;
    for (const id of keys)
      if (id === next) $(id).setAttribute("aria-current", "page");
      else $(id).removeAttribute("aria-current");
    badge();
    if (next === "editScene") workspace.scene.enter(drafts.get(plan.scenario));
    if (next === "open") {
      const config = JSON.stringify({ ...previewConfig(), faults: undefined });
      if (config !== lastConfig) {
        device = "";
        lastSeat = "";
        viewState = null;
        lastConfig = config;
      }
      const focus = analysis.items.find((i) => i.slot.id === selected);
      if (
        hasCabin() &&
        focus &&
        selected !== lastSeat &&
        analysis.items.filter((i) => i.device.kind === focus.device.kind)
          .length > 1
      )
        device = selected;
      lastSeat = selected;
      startPreview();
    }
    frame.hidden = next !== "experiment";
    if (next === "experiment" && !frame.hasAttribute("src"))
      frame.src = "compare.html";
    sendBench();
    window.scrollTo(0, 0);
  }
  for (const id of keys)
    $(id).onclick = (e) => {
      if (id === "experiment" && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
      e.preventDefault();
      go(id);
    };
  frame.onload = () => {
    benchReady = true;
    sendBench();
  };
  addEventListener("message", (e) => {
    if (
      current === "experiment" &&
      e.source === frame.contentWindow &&
      e.data?.type === "leaveBench"
    )
      return go("assembly");
    if (current !== "open" || e.source !== $("scene").contentWindow) return;
    if (e.data?.type === "previewReady") workspace.restorePreview();
    if (e.data?.type === "cleanPreview") setClean(e.data.on);
    if (e.data?.type === "viewState") viewState = e.data.state;
  });
  addEventListener("keydown", (e) => {
    if (
      e.key !== "Escape" ||
      document.querySelector("dialog:modal,:popover-open")
    )
      return;
    if (clean) $("scene").contentWindow.postMessage({ type: "restoreUI" }, "*");
    else if (current === "open")
      $("scene").contentWindow.postMessage({ type: "escapePreview" }, "*");
    else if (current === "experiment")
      frame.contentWindow.postMessage({ type: "escapeBench" }, "*");
    else if (current !== "assembly") go("assembly");
  });
  document.body.dataset.work = current;
  return {
    go,
    badge,
    clearDrafts() {
      drafts.clear();
      $("editScene").classList.remove("pending");
    },
    restorePreview() {
      if (viewState)
        $("scene").contentWindow.postMessage(
          { type: "restoreView", state: viewState },
          "*",
        );
      if (device) switchMode(device);
    },
  };
})();
