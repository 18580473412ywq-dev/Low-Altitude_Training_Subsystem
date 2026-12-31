// The same toolbar is used for the standalone optical view and mounted sensors.
(() => {
  const buttons = Array.from(document.querySelectorAll("[data-panel]"));
  let panel = "";
  document.body.classList.toggle("embedded", parent !== window);
  function reveal(next = "") {
    panel = next;
    for (const b of buttons) {
      const active = b.dataset.panel === next;
      b.setAttribute("aria-pressed", active);
      el(b.dataset.panel).hidden = !active;
    }
  }
  buttons.forEach(
    (b) =>
      (b.onclick = () =>
        reveal(panel === b.dataset.panel ? "" : b.dataset.panel)),
  );
  reveal();
  const sync = () => {
    el("parameterButton").hidden = el("effects").hidden;
    if (panel === "parameters" && el("effects").hidden) reveal();
  };
  document.addEventListener("feedChange", sync);
  sync();
  function pure(on) {
    reveal();
    document.body.classList.toggle("pure", on);
    el("leavePure").hidden = !on;
    if (parent !== window)
      parent.postMessage({ type: "cleanPreview", on }, "*");
  }
  el("pure").onclick = () => pure(true);
  el("leavePure").onclick = () => pure(false);
  function escapeLayer() {
    if (el("inspection").open) {
      el("inspection").close();
      return;
    }
    if (!el("leavePure").hidden) pure(false);
    else if (panel) reveal();
    else if (parent !== window)
      parent.postMessage({ type: "closeSensorPreview" }, "*");
  }
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el("inspection").open) escapeLayer();
  });
  if (parent === window) return;
  const fields = [site, sky, hour, perspective, glass, ...sliders];
  function remember() {
    const state = Object.fromEntries(fields.map((el) => [el.id, el.value]));
    parent.postMessage(
      {
        type: "viewState",
        state: {
          ...state,
          lens: feeds.lensState(),
          yaw,
          orbit,
          tilt,
          zoom,
          pitch,
          look,
        },
      },
      "*",
    );
  }
  for (const event of [
    "input",
    "change",
    "pointerup",
    "dblclick",
    "wheel",
    "click",
  ])
    document.addEventListener(event, remember);
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    if (e.data?.type === "escapePreview") escapeLayer();
    if (e.data?.type === "restoreUI") pure(false);
    if (e.data?.type !== "restoreView") return;
    const s = e.data.state;
    feeds.restoreLens(s.lens);
    for (const field of fields) field.value = s[field.id];
    locate();
    conditions();
    changeView();
    effects();
    heading(s.yaw);
    ({ orbit, tilt, zoom, pitch, look } = s);
  });
})();
