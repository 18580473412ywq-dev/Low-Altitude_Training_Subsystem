// The menu only chooses a starting state. Running tasks use the same paused rules view.
function trainingCenter() {
  let patrol = initial.get("exercise") === "patrol";
  let fleetSize = initial.get("fleet") === "10" ? 10 : 5;
  let dispatch = state.exercise === "endurance" ? "endurance" : "standard";
  const preferences = new Map();
  const examNumbers = new Map();
  const modules = document.querySelectorAll("[data-module]");
  const sizes = document.querySelectorAll("[data-fleet]");
  const moduleId = () =>
    patrol ? "patrol" : lesson() ? state.exercise : "single";

  function summary() {
    if (patrol)
      return [
        fleetSize === 5 ? "深圳湾分区巡检" : "扩编机队巡检",
        `调度 ${fleetSize} 架飞机，完成 15 个预设航点。`,
        "点地图加航点，选航点调整执行机与高度。",
        "自动分配剩余航点，开始巡检并查看各机进度。",
      ];
    if (!lesson())
      return [
        state.exercise === "endurance" ? "返航余量核算" : "火情侦察",
        `首张热像须在 ${clock(state.deadline)} 或更早回传。`,
        state.exercise === "endurance"
          ? "三机均有热成像，剩余续航须覆盖往返。"
          : "选有热成像、能往返的飞机，尽量不中断巡检。",
        "点机预览并确认派遣，01:00 按新时限复核。",
      ];
    const advanced = state.level === "advanced",
      exam = state.level === "exam";
    if (isDual()) {
      const tasks = dual.available(state).map((k) => dual.job(state, k));
      return [
        advanced ? "分批派遣" : "双现场图像回传",
        tasks
          .map((j) => j.short + j.payload + "截止 " + clock(j.deadline))
          .join("，"),
        "按载荷选机，同一架飞机的占用时段不能重叠。",
        advanced
          ? clock(dual.job(state, "fire").release) +
            " 下发新任务，须立即另派可用机。"
          : "两机同时出发，两项均按时回传即达标。",
      ];
    }
    if (isRecovery()) {
      const { due, deadline, release } = recovery.config(state);
      return [
        release ? "接替机占用与释放" : "从断点恢复巡检",
        `热像截止 ${clock(due)}，巡检截止 ${clock(deadline)}。`,
        release
          ? `A 机 ${clock(release)} 释放，接替须留足返航续航。`
          : "改派 B 回传热像，再选有足够续航的接替机。",
        "到达断点后确认续巡，4 个巡检点不重不漏。",
      ];
    }
    if (isDuty()) return dutyUI.summary();
    if (isCorridor()) return corridorUI.summary();
    const known = slots.start(state.level);
    slots.accept(known);
    const [a, b] = slots.plan(known);
    return [
      advanced || exam ? "动态起降调序" : "共享起降位 H",
      `A 最晚 ${clock(a.latest)} 进入，B 进场需 ${b.duration} 秒、续航 ${b.energy} 秒。`,
      "H 每次限一机，空中等待和进场均耗电。",
      exam
        ? "每轮点选下一架，保留原序也要选，再确认执行。"
        : advanced
          ? "用上下箭头调序，新请求到达后复核待排飞机。"
          : "用上下箭头调序，让两机准时进入并完成起降。",
    ];
  }
  function rules(open) {
    el("brief").classList.toggle("reading", open);
    el("overview").hidden = open;
    el("rules").hidden = !open;
    el("instructions").textContent = open ? "返回选关" : "操作规则";
    el("back").hidden = open;
    el("exercises").hidden = open;
    el("introTitle").textContent = open ? "操作规则" : title();
  }
  function title() {
    return patrol ? "协同巡检" : (lesson()?.name ?? "应急派遣");
  }
  function render() {
    const intro = state.stage === "brief",
      reading = el("overview").hidden;
    el("introTitle").textContent = reading ? "操作规则" : title();
    el("instructions").hidden = patrol || !intro;
    el("params").hidden = el("accept").hidden = patrol;
    el("launchPatrol").hidden = !patrol;
    el("launchPatrol").href =
      "../index.html" + (fleetSize === 10 ? "?fleet=10" : "");
    el("dispatchLevels").hidden = moduleId() !== "single";
    el("patrolLevels").hidden = !patrol;
    for (const b of modules)
      b.setAttribute("aria-pressed", b.dataset.module === moduleId());
    for (const b of sizes)
      b.setAttribute("aria-pressed", Number(b.dataset.fleet) === fleetSize);
    if (!intro) return;
    if (state.level === "exam" && state.variant) examNumbers.set(state.exercise, state.variant);
    if (lesson()) preferences.set(state.exercise, [state.level, state.variant]);
    const [name, ...steps] = summary();
    el("missionName").textContent = name;
    el("duration").textContent =
      "深圳湾" +
      (state.variant && state.level === "exam"
        ? "　·　题目 " + state.variant
        : "");
    el("goals").replaceChildren(
      ...steps.map((text) => {
        const item = document.createElement("li");
        item.textContent = text;
        return item;
      }),
    );
  }
  function select(key) {
    patrol = key === "patrol";
    if (key === "standard" || key === "endurance") dispatch = key;
    el("chapter").hidden = false;
    rules(false);
    return preferences.get(key) || [];
  }
  function back() {
    if (!el("rules").hidden) return rules(false);
    el("chapter").hidden = true;
    document.querySelector("[data-module][aria-pressed=true]").focus();
  }
  el("back").onclick = back;
  el("instructions").onclick = () => rules(el("rules").hidden);
  for (const b of sizes)
    b.onclick = () => {
      fleetSize = Number(b.dataset.fleet);
      render();
    };
  for (const b of modules)
    if (!b.dataset.exercise)
      b.onclick = () => {
        select(b.dataset.module);
        state = createLesson(dispatch);
        refresh();
      };
  function focus() {
    if (!el("chapter").hidden && el("rules").hidden)
      el(patrol ? "launchPatrol" : "accept").focus({ preventScroll: true });
  }
  return { render, rules, select, back, focus, examNumber: (key) => examNumbers.get(key) ?? 1 };
}
