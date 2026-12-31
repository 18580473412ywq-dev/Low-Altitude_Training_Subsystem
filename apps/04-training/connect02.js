// Optional partner include, after the formal page's own scripts.
// Never boot a second sensor app or create substitutes for its missing globals.
(async () => {
  const self = document.currentScript,
    hash = new URLSearchParams(location.hash.slice(1));
  const legacy = self.dataset.compat === "c054d34";
  if (!legacy && (hash.get("target") !== "02" || !hash.has("from04"))) return;
  const url = (file) => new URL(file, self.src).href;
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = url("receive.css");
  document.head.append(css);
  const bar = document.createElement("div");
  bar.id = "transfer";
  bar.innerHTML =
    "<b>04 → 02" +
    (legacy ? " · 旧版" : "") +
    '</b><button id="eveBack" disabled>恢复 Eve</button><label>接收 JSON · O<input id="receive" type="file" accept=".json" hidden disabled /></label><output id="receipt" role="status">等待 02 场景就绪…</output>';
  document.body.prepend(bar);
  const error = (reason) => {
    const out = bar.querySelector("output");
    out.textContent = "未接入 · " + reason;
    out.title = out.textContent;
    out.style.color = "#ffba70";
  };
  const load = (file) =>
    new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url(file);
      script.onload = resolve;
      script.onerror = () => reject(Error("缺少 04 资源 " + file));
      document.body.append(script);
    });
  try {
    if (typeof el !== "function") throw Error("02 未提供 el，请核对正式入口的 feeds.js 和脚本顺序");
    const missing = [
      "perspective",
      "optics",
      "glass",
      "hint",
      "site",
      "sky",
      "hour",
      "reset",
      "displays",
    ].find((id) => !el(id));
    if (missing) throw Error("02 缺少控件 " + missing);
    if (
      !cabin?.renderCabin ||
      !aircraft?.exterior?.ready ||
      typeof changeView !== "function" ||
      typeof render !== "function" ||
      typeof last !== "number"
    )
      throw Error("02 的座舱或渲染接口不兼容");
    await aircraft.exterior.ready;
    if (!aircraft.exterior.eve) throw Error("02 默认机型未就绪");
    // Wait for a *rendered* scene. No camera changes or file input before this.
    const start = performance.now();
    while (!last) {
      if (performance.now() - start > 10000) throw Error("02 未完成首帧，请检查本地地图和依赖");
      await new Promise(requestAnimationFrame);
    }
    if (window.airframes !== undefined) throw Error("已有机型库，请勿重复安装 04 接口");
    window.airframes = {};
    for (const file of [
      "models/UAV-01",
      "models/EVT-01",
      "models/EVT-02",
      "micro",
      "details",
      "source-blade",
      "blades",
      "fittings",
      "structure",
      "airframe",
      "engine",
      "exchange",
      "receiver",
      "sense",
    ])
      await load(file + ".js");
    if (!window.sense04) throw Error("02 接收接口未安装");
  } catch (e) {
    error(e.message);
  }
})();
