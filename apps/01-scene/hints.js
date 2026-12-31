// One description per command, shared by the physical cap and the screen button.
// These are static definitions, never an answer or the next step in an exam.
function installHints(view, cabin) {
  const purpose = {
    P: "接通或切断机上主电源。",
    M: "启动或停止八组升力旋翼。",
    B: "开关航行灯，让其他飞行器识别机身方向。",
    F: "开关着陆灯，照亮前下方区域。",
    G: "切换精调，降低平移和升降速度。",
    T: "自动垂直起飞，在目标高度悬停。",
    H: "结束当前移动或自动航线，减速悬停。",
    N: "自动飞向 H02 任务点上方。",
    R: "自动飞回本次起点上方。",
    L: "对准附近平台并自动降落。",
    U: "控制航电系统供电。",
    I: "控制飞行姿态与稳定系统。",
    K: "操作保护盖和动力安全锁。",
    Y: "确认电池电量和供电状态。",
    4: "开关前窗雨刷，清除积雨和积雪。",
    5: "查看电源、飞控与旋翼转速。",
    6: "查看地图、航向与任务距离。",
    7: "查看离坪高度、水平偏移和升降率。",
    8: "查看机上检查单。",
    9: "标记告警已读，保留告警原因。",
  };
  const hints = Object.fromEntries(
    switches.map(([key, name]) => [key, [name, purpose[key], key]]),
  );
  Object.assign(hints, {
    inside: ["舱内视角", "切到飞行员视角，拖动前窗转头。", "V"],
    outside: [
      "舱外视角",
      "拖动环绕，滚轮缩放。O 预览机模，Shift + O 还原。",
      "V",
    ],
    startPage: ["飞行首页", "打开常用设置和飞行按键指南。"],
    audioOpen: ["声音设置", "调节旋翼、风雨、操作和告警音量。"],
    pause: ["暂停飞行", "冻结场景和训练计时，再按一次继续。", "空格"],
    reset: ["复位", "恢复默认空中起点、视角和晴天。"],
    open: ["天气", "调整风场、雨阻、能见度和时刻，飞行继续。"],
    academy: ["训练中心", "选择训练模式和环境，选科时飞行继续。"],
    mapOpen: ["深圳全图", "飞行继续，点选位置后确认传送。", "J"],
    start: ["起始位置", "切换起点并重设返航位置。"],
    locate: ["定位操作件", "将视角转向当前操作位置。"],
    fold: ["检查单", "展开或收起本轮训练的检查单。"],
    exitCourse: ["退出训练", "结束本轮并恢复自由飞行。"],
  });
  gears.forEach(
    (g, i) =>
      (hints[i + 1] = [
        g.name + "档",
        "切换飞行速度档，前进上限 " + g.forward + " m/s。",
        i + 1,
      ]),
  );
  const tip = $("controlHint");
  let current = null,
    timer,
    x,
    y;
  function clear() {
    clearTimeout(timer);
    current = null;
    tip.hidden = true;
  }
  function identify(target) {
    if (target === view)
      return inside && !flightDeck.lesson?.completed
        ? cabin.hit({ clientX: x, clientY: y })
        : null;
    const b = target?.closest("button,select");
    if (!b || b.disabled) return null;
    if (b.id === "fly") return ["N", "R", "L"].includes(mode) ? "H" : "N";
    if (b.id === "home") return "R";
    if (b.id === "warning") return "9";
    return (
      b.dataset.key ??
      (b.dataset.gear !== undefined ? String(+b.dataset.gear + 1) : b.id)
    );
  }
  function place() {
    const margin = 10,
      w = tip.offsetWidth,
      h = tip.offsetHeight;
    tip.style.left = clamp(x - w / 2, margin, innerWidth - w - margin) + "px";
    tip.style.top = (y - h - 35 > margin ? y - h - 35 : y + 26) + "px";
  }
  function hover(e) {
    x = e.clientX;
    y = e.clientY;
    const code =
      e.buttons || drag || e.pointerType === "touch"
        ? null
        : identify(e.target);
    view.style.cursor = drag
      ? "grabbing"
      : inside && e.target === view && code
        ? "pointer"
        : "grab";
    if (!code || !Object.hasOwn(hints, code)) return clear();
    if (current === code) {
      if (!tip.hidden) place();
      return;
    }
    clear();
    current = code;
    timer = setTimeout(() => {
      if (drag || identify(document.elementFromPoint(x, y)) !== code)
        return clear();
      const [title, description, key] = hints[code];
      $("hintTitle").textContent = title;
      $("hintKey").hidden = !key;
      $("hintKey").textContent = key ?? "";
      $("hintText").textContent = description;
      tip.hidden = false;
      place();
    }, 500);
  }
  window.addEventListener("pointermove", hover);
  for (const event of [
    "pointerdown",
    "pointercancel",
    "keydown",
    "wheel",
    "blur",
    "resize",
  ])
    window.addEventListener(event, clear, true);
  document.addEventListener("pointerout", (e) => {
    if (
      !e.relatedTarget ||
      e.target === view ||
      e.target.closest?.("button,select")
    )
      clear();
  });
  document.addEventListener("visibilitychange", clear);
  return clear;
}
