const el = (id) => document.getElementById(id);
const clock = (seconds) =>
  [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
const exerciseButtons = document.querySelectorAll("[data-exercise]");
const levelButtons = document.querySelectorAll("[data-level]");
const initial = new URLSearchParams(location.search);
const lessons = new Map([
  ["duty", { name: "综合值班", model: duty, ui: dutyUI }],
  ["multi", { name: "多任务调度", model: dual, ui: pairUI }],
  ["recovery", { name: "任务恢复", model: recovery, ui: recoveryUI }],
  ["corridor", { name: "街区通行协调", model: corridor, ui: corridorUI }],
  ["slots", { name: "集中起降排序", model: slots, ui: slotsUI }],
]);
const createLesson = (key, level, variant) =>
  lessons.has(key)
    ? lessons.get(key).model.start(level, variant)
    : mission.start(key === "endurance" ? "endurance" : "standard");
const lesson = () => lessons.get(state.exercise);
const isDuty = () => state.exercise === "duty";
const isDual = () => state.exercise === "multi";
const isRecovery = () => state.exercise === "recovery";
const isCorridor = () => state.exercise === "corridor";
const isSlots = () => state.exercise === "slots";
const engine = () => lesson()?.model ?? mission;
let state = createLesson(
    initial.get("exercise"),
    initial.get("level"),
    initial.get("variant"),
  ),
  selection = null,
  snapshot = null,
  notice = "",
  ready = false,
  last = 0;
const cards = {};
for (const id of mission.ids) {
  const card = document.createElement("button");
  card.className = "columns card";
  card.dataset.unit = id;
  card.onclick = () => {
    selectUnit(id);
  };
  cards[id] = card;
  el("cards").append(card);
}
function selectUnit(id) {
  if (isSlots()) return slotsUI.select(id);
  if (isRecovery()) return recoveryUI.select(id);
  if (!mission.deciding(state)) return;
  if (isDual()) return pairUI.assign(state.focus, id);
  selection = id;
  notice = "";
  refresh();
}
function drawMap() {
  if (ready) view.draw(state, selection);
}
function updateCard(id) {
  const unit = mission.unit(state, id),
    calc = mission.estimate(state, id);
  const active = id === mission.owner(state);
  const ok = calc.eligible && mission.timely(calc.eta, state.deadline);
  const node = cards[id];
  node.setAttribute("aria-pressed", selection === id);
  const impact = !calc.eligible
    ? "—"
    : id === "B"
      ? "延误 3 分"
      : mission.interrupted(state)
        ? "已中断"
        : "无影响";
  const status = active ? "执行中" : mission.status(state, id);
  const arrival =
    calc.eta === null
      ? '<span class="bad">无法回传</span>'
      : !calc.eligible
        ? '<span class="bad">续航不足</span>'
        : `<span class="eta ${ok ? "ok" : "warn"}">${clock(calc.eta)}</span>`;
  // Keep both budgets in the same unit when either includes seconds.
  const range =
    calc.remaining % 60 === 0 && calc.needed % 60 === 0
      ? calc.remaining / 60 + " 分 / " + calc.needed / 60 + " 分"
      : clock(calc.remaining) + " / " + clock(calc.needed);
  node.innerHTML = `<span class="unit"><span class="id">${id}</span>${status}</span>
 <span>${unit.thermal ? "热成像" : "仅可见光"}</span>
 <span class="range ${calc.reserve < 0 ? "bad" : ""}">${range}</span>
 ${arrival}<span>${impact}</span>`;
}
function decision() {
  const active = mission.owner(state);
  const update = state.stage === "update";
  const title = update
    ? "截止提前，请复核"
    : selection
      ? "确认派遣方案"
      : "点选一架飞机";
  if (!selection)
    return {
      title,
      message:
        state.exercise === "endurance"
          ? "点选最近的 A 机，核对往返续航。"
          : "点机标或表格行预览航线。",
      preview: "均能按时回传时，优先保留巡检。",
      action: "请选择飞行器",
    };
  const calc = mission.estimate(state, selection);
  const change = selection === active ? "维持" : "改派";
  const action = update
    ? change + " " + selection + " 机"
    : "确认派遣 " + selection + " 机";
  if (!calc.eligible) {
    const reason =
      calc.reserve < 0
        ? `${selection} 机 ${clock(calc.arrival)} 能到场，返航缺 ${-calc.reserve} 秒。`
        : "A 机 " +
          clock(calc.arrival) +
          " 可到场，但只有可见光相机，无法交付热成像。";
    return {
      title: notice ? "请重新选机" : "检查派遣条件",
      message: notice || reason,
      preview:
        calc.reserve < 0
          ? `剩余 ${clock(calc.remaining)}，往返需 ${clock(calc.needed)}。请选择 B 或 C。`
          : "点击 B 或 C，比较热成像回传时刻。",
      action: notice ? "请更换飞行器" : action,
      warning: true,
    };
  }
  const margin = state.deadline - calc.eta;
  const timing =
    margin === 0
      ? "准时"
      : margin > 0
        ? "提前 " + clock(margin)
        : "超时 " + clock(-margin);
  const message =
    selection + " 机 " + clock(calc.eta) + " 回传，" + timing + "。";
  const consequence = update
    ? active === selection
      ? margin < 0
        ? "可改派，维持原机会超时。"
        : "可维持原机或改派。"
      : selection === "B"
        ? "确认后 B 暂停巡检，C 返回待命点。"
        : "确认后 B 返回巡检线。点 B 可恢复原选择。"
    : selection === "B"
      ? "调走 B 会中断巡检。"
      : "B 继续巡检。";
  return {
    title,
    message,
    preview:
      state.exercise === "endurance"
        ? (calc.reserve === 0
            ? "续航刚好够往返。"
            : "往返余量 " + clock(calc.reserve) + "。") + consequence
        : consequence,
    action: action + (margin < 0 ? "（超时）" : ""),
    warning: margin < 0,
  };
}
function tracking() {
  const owner = mission.owner(state);
  const ended = state.stage === "done",
    outbound = state.stage === "outbound";
  const change =
    mission.changed(state) && state.time < 120
      ? state.first + " 机" + mission.status(state, state.first) + "。"
      : "";
  const patrol = mission.interrupted(state)
    ? (owner === "B" ? "巡检暂停" : "巡检已中断") + "，预计延误 3 分钟。"
    : "B 机继续巡检。";
  const title = ended
    ? "首帧已回传"
    : outbound
      ? "等待现场更新"
      : state.time >= state.deadline
        ? "已超时，等待回传"
        : "等待首帧回传";
  return {
    title,
    message:
      owner +
      " 机" +
      (ended ? "已于 " : "预计 ") +
      clock(state.due) +
      " 回传。" +
      change +
      patrol,
    preview: ended
      ? "复盘可从 01:00 重试。"
      : outbound
        ? "01:00 暂停复核。"
        : "收到首帧后自动复盘。",
    action: ended ? "查看复盘" : outbound ? "快进至复核" : "快进至回传",
  };
}
function setBrief() {
  const extra = state.exercise === "endurance";
  center.render();
  el("levels").hidden = !lesson() || state.stage !== "brief";
  el("guideTitle").textContent = "操作步骤";
  for (const button of exerciseButtons)
    button.setAttribute(
      "aria-pressed",
      button.dataset.exercise === state.exercise,
    );
  el("recoveryParams").hidden = !isRecovery();
  if (isDuty()) return dutyUI.brief();
  if (isCorridor()) return corridorUI.brief();
  if (isSlots()) return slotsUI.brief();
  if (isRecovery()) return recoveryUI.brief();
  el("occupancyRule").textContent = "同机执行时段不得重叠，调走 B 会暂停巡检。";
  el("role").textContent = extra
    ? "无人机调度员 · 核对返航余量"
    : "你是无人机调度员";
  el("payloadRule").textContent = extra
    ? "三架飞机均配备热成像相机。"
    : "须配备热成像相机，仅有可见光相机的飞机到场也无法交图。";
  el("rangeRule").textContent = extra
    ? "剩余续航须覆盖往返，本练习允许余量为零。"
    : "剩余续航须覆盖去程和返航。";
  const released = isDual() ? dual.available(state) : [];
  if (isDual()) pairUI.brief();
  el("distanceLabel").textContent = isDual()
    ? released.map((k) => dual.job(state, k).short).join(" / ") + "初始距离"
    : "初始距离";
  el("parameters").replaceChildren(
    ...mission.ids.map((id) => {
      const u = mission.unit(state, id);
      const row = document.createElement("tr");
      for (const value of [
        id,
        (isDual()
          ? released
              .map((key) =>
                Math.round(
                  Math.hypot(
                    ...dual.job(state, key).point.map((x, i) => x - u.home[i]),
                  ),
                ),
              )
              .join(" / ")
          : Math.round(Math.hypot(...u.home))) + " m",
        Number(u.speed.toFixed(2)) + " m/s",
        isDual() ? pairUI.describe(id) : u.thermal ? "热成像" : "可见光",
        clock(u.endurance),
      ])
        row.insertCell().textContent = value;
      return row;
    }),
  );
}
for (const button of levelButtons)
  button.onclick = () => {
    if (state.stage !== "brief" || !lesson()) return;
    state = createLesson(
      state.exercise,
      button.dataset.level,
      button.dataset.level === "exam" ? center.examNumber(state.exercise) : 1,
    );
    refresh();
  };
for (const button of exerciseButtons)
  button.onclick = () => {
    if (state.stage !== "brief") return;
    const preferences = center.select(button.dataset.exercise);
    if (state.exercise === button.dataset.exercise) return refresh();
    state = createLesson(button.dataset.exercise, ...preferences);
    refresh();
  };
function refresh() {
  const s = state;
  const intro = s.stage === "brief",
    picking = mission.deciding(s);
  document.body.dataset.stage = s.stage;
  const multi = isDual(),
    restoring = isRecovery();
  document.body.classList.toggle("dual", !!lesson());
  document.body.classList.toggle("recovery", restoring);
  document.body.classList.toggle("slots", isSlots());
  document.body.classList.toggle("tracking", !lesson() && !picking && !intro);
  el("comparison").hidden = !!lesson();
  document.body.classList.toggle("corridor", isCorridor());
  el("passDesk").hidden = !isCorridor();
  document.body.classList.toggle("duty", isDuty());
  el("dutyDesk").hidden = !isDuty();
  el("slotDesk").hidden = !isSlots();
  el("pairs").hidden = !multi;
  el("restoreDesk").hidden = !restoring;
  el("scenario").textContent = lesson()
    ? lesson().name + "　" + pairUI.levelName()
    : s.exercise === "endurance"
      ? "续航约束"
      : "火情侦察";
  el("singleDeadline").hidden = !!lesson();
  el("dualDeadline").hidden = !lesson();
  const exam = s.level === "exam" && !!s.variant;
  el("retry").textContent = exam
    ? "同题重试"
    : restoring || isSlots() || isCorridor() || isDuty()
      ? "重新练习"
      : multi
        ? "重新分配"
        : "从 01:00 重试";
  el("briefVariant").hidden = !exam || !intro;
  el("nextVariant").hidden = !exam;
  el("compareRelief").hidden = !restoring || s.finished == null;
  el("recordHeading").textContent =
    multi || restoring ? "分项成绩" : "决策记录";
  el("decisionTitle").textContent = restoring ? "任务时间线" : "决策详情";
  el("accept").disabled = !ready;
  el("accept").textContent = !ready
    ? "正在载入地图…"
    : intro
      ? "接受任务"
      : "返回当前任务";
  if (!lesson()) el("goal").textContent = clock(s.deadline);
  if (intro) {
    setBrief();
    if (!el("brief").open) el("brief").showModal();
    return;
  }
  const outbound = s.stage === "outbound",
    done = s.stage === "done",
    update = s.stage === "update";
  el("clock").textContent = clock(s.time);
  if (lesson()) {
    lesson().ui.refreshPanel();
    drawMap();
    return;
  }
  el("deadline").textContent = clock(s.deadline);
  el("old").hidden = !update;
  el("phase").textContent = {
    pick: "首次派遣",
    outbound: "执行中",
    update: "时限更新",
    final: "执行中",
    done: "任务结束",
  }[s.stage];
  const hint = picking ? decision() : tracking();
  if (picking) mission.ids.forEach(updateCard);
  const stage = done ? 3 : s.first && !outbound ? 2 : 1;
  el("step").textContent = hint.title;
  el("number").textContent = picking
    ? stage + " / 3"
    : done
      ? "3 / 3"
      : clock(Math.ceil((outbound ? 60 : s.due) - s.time)) + " 后";
  const fraction = picking
    ? stage / 3
    : done
      ? 1
      : outbound
        ? s.time / 60
        : (s.time - 60) / (s.due - 60);
  el("progress").style.width = 100 * fraction + "%";
  el("message").textContent = hint.message;
  el("message").className = hint.warning ? "warn" : "";
  el("preview").textContent = hint.preview;
  el("go").textContent = hint.action;
  el("go").disabled = picking && (!selection || !!notice);
  el("go").classList.toggle("caution", !!hint.warning && !notice);
  drawMap();
}
function showReview() {
  if (lesson()) return lesson().ui.review();
  const margin = state.deadline - state.time;
  el("result").className = margin >= 0 ? "ok" : "bad";
  el("result").textContent =
    margin === 0
      ? "准时达标"
      : margin > 0
        ? "达标 · 提前 " + clock(margin)
        : "未达标 · 超时 " + clock(-margin);
  el("impact").textContent =
    mission.owner(state) +
    " 机回传 " +
    clock(state.time) +
    "　/　截止 " +
    clock(state.deadline) +
    "　/　" +
    (mission.interrupted(state) ? "巡检延误 3 分钟" : "巡检未延误");
  const extra = state.exercise === "endurance";
  el("reviewTitle").textContent = extra ? "续航约束 · 派遣复盘" : "派遣复盘";
  el("fuel").hidden = !extra;
  if (extra) {
    const { remaining, returnTime, reserve } = mission.estimate(
      state,
      mission.owner(state),
    );
    el("fuel").textContent =
      `返航余量 ${clock(reserve)}　·　到场剩余 ${clock(remaining)}，返航需 ${clock(returnTime)}`;
  }
  const log = new Map();
  for (const { time, note } of state.events) {
    if (!log.has(time)) log.set(time, new Set());
    log.get(time).add(note);
  }
  el("events").replaceChildren(
    ...Array.from(log, ([time, notes]) => {
      const li = document.createElement("li"),
        stamp = document.createElement("time"),
        actions = document.createElement("span");
      stamp.textContent = clock(time);
      actions.textContent = [...notes].join("。");
      li.append(stamp, actions);
      return li;
    }),
  );
  el("review").showModal();
}
function resume() {
  last = performance.now();
}
el("brief").oncancel = (e) => {
  if (state.stage === "brief") {
    e.preventDefault();
    center.back();
  }
};
el("brief").onclose = resume;
el("accept").onclick = () => {
  el("brief").close();
  if (state.stage === "brief") engine().accept(state);
  refresh();
};
el("help").onclick = () => {
  center.rules(true);
  setBrief();
  el("brief").showModal();
};
el("go").onclick = () => {
  if (state.stage === "done") return showReview();
  if (lesson()) return lesson().ui.act();
  if (mission.flying(state)) return advance(state.due - state.time);
  if (!mission.confirm(state, selection)) {
    notice = mission.unit(state, selection).thermal
      ? `${selection} 机未派出，返航缺 ${-mission.estimate(state, selection).reserve} 秒。`
      : "A 机缺少热成像载荷，未派出。";
  } else {
    notice = "";
    resume();
  }
  refresh();
};
function resetTraining(retry = false, variant = state.variant) {
  el("review").close();
  el("decisionLog").open = false;
  center.rules(false);
  state = createLesson(state.exercise, state.level, variant);
  selection = snapshot = null;
  notice = "";
  for (const id of [
    "events",
    "decisions",
    "result",
    "impact",
    "fuel",
    "choices",
    "watch",
    "restoreChoices",
    "visitStrip",
    "backupRule",
    "reliefPlans",
    "reliefSummary",
    "reliefContext",
    "slotRows",
    "slotTimeline",
    "slotParams",
    "dutyOptions",
    "dutyStrip",
    "dutyParams",
    "dutyLive",
    "dutyBulletin",
    "passOptions",
    "reservations",
    "passParams",
    "restriction",
  ])
    el(id).replaceChildren();
  if (retry) engine().accept(state);
  resume();
  refresh();
  if (!retry) drawMap();
}
el("restart").onclick = el("reset").onclick = () => resetTraining();
el("nextVariant").onclick = el("briefVariant").onclick = () => {
  if (
    state.variant &&
    state.level === "exam" &&
    ["brief", "done"].includes(state.stage)
  )
    resetTraining(false, 3 - state.variant);
};
el("retry").onclick = () => {
  if (lesson()) return resetTraining(true);
  el("review").close();
  state = structuredClone(snapshot);
  selection = state.first;
  notice = "";
  refresh();
};
for (const button of document.querySelectorAll("[data-close]"))
  button.onclick = () => button.closest("dialog").close();
el("params").onclick = () => el("assumptions").showModal();
const flying = () =>
  isDual() ? state.stage === "run" : engine().flying(state);
function advance(seconds) {
  if (!flying() || el("brief").open) return;
  const before = state.stage,
    second = Math.floor(state.time);
  engine().step(state, seconds);
  if (before !== state.stage) {
    if (isRecovery() || isSlots()) selection = null;
    if (state.stage === "update") snapshot = structuredClone(state);
    refresh();
    if (state.stage === "done") showReview();
  } else if (Math.floor(state.time) !== second) refresh();
  else drawMap();
}
function animate(now) {
  if (!document.hidden && flying())
    advance(Math.min(0.5, (now - last) / 1000) * Number(el("rate").value));
  last = now;
  requestAnimationFrame(animate);
}
const center = trainingCenter();
refresh();
view
  .load(drawMap)
  .then(() => {
    ready = true;
    refresh();
    if (el("brief").open && !el("assumptions").open) center.focus();
    requestAnimationFrame(animate);
  })
  .catch((error) => {
    console.error(error);
    el("accept").textContent = "地图加载失败，请检查 01-scene 资源与 WebGL";
  });
