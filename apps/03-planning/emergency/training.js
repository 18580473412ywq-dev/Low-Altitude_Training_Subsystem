const el = (id) => document.getElementById(id);
const clock = (seconds) =>
  [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
let state = mission.start(),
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
  if (!mission.deciding(state)) return;
  selection = id;
  notice = "";
  refresh();
}
function drawMap() {
  if (ready) view.draw(state, selection);
}
function updateCard(id) {
  const unit = mission.units[id],
    calc = mission.estimate(state, id);
  const active = id === mission.owner(state);
  const ok = calc.eligible && mission.timely(calc.eta, state.deadline);
  const node = cards[id];
  node.setAttribute("aria-pressed", selection === id);
  const impact =
    id === "A"
      ? "—"
      : id === "B"
        ? "延误 3 分钟"
        : mission.interrupted(state)
          ? "已中断"
          : "无影响";
  const status = active ? "执行中" : mission.status(state, id);
  const arrival =
    calc.eta === null
      ? '<span class="bad">无法回传</span>'
      : `<span class="eta ${ok ? "ok" : "warn"}">${clock(calc.eta)}</span>`;
  node.innerHTML = `<span class="unit"><span class="id">${id}</span>${status}</span>
 <span>${unit.thermal ? "热成像" : "仅可见光"}</span>
 <span class="range">${clock(calc.remaining)} / ${clock(calc.needed)}</span>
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
      message: "点机标或表格中的一行，预览航线和回传时刻。",
      preview: "都能按时回传时，优先让 B 继续巡检。",
      action: "请先选择飞行器",
    };
  const calc = mission.estimate(state, selection);
  const change = selection === active ? "维持" : "改派";
  const action = update
    ? change + " " + selection + " 机"
    : "确认派遣 " + selection + " 机";
  if (!calc.eligible) {
    const reason = mission.units[selection].thermal
      ? "剩余续航不够往返。"
      : "A 机 " +
        clock(calc.arrival) +
        " 可到场，但只有可见光相机，无法交付热成像。";
    return {
      title: notice ? "请重新选机" : "检查派遣条件",
      message: notice || reason,
      preview: "点击 B 或 C，比较热成像回传时刻。",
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
  const preview = update
    ? active === selection
      ? margin < 0
        ? "点其他机预览改派，也可维持原机观察超时结果。"
        : "可直接维持原机，或点其他机比较。"
      : selection === "B"
        ? "确认后 B 暂停巡检，C 返回待命点。"
        : "确认后 B 返回巡检线。点 B 可恢复原选择。"
    : selection === "B"
      ? "调走 B 会中断巡检。可点其他机比较，或确认派遣。"
      : "B 继续巡检。确认后开始计时。";
  return {
    title,
    message,
    preview,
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
    ? "指挥员已收到首帧"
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
        ? "到 01:00 自动暂停，请按新截止复核。"
        : "收到首帧后自动复盘。",
    action: ended ? "查看复盘" : outbound ? "快进至复核" : "快进至回传",
  };
}
function refresh() {
  const s = state;
  const intro = s.stage === "brief",
    picking = mission.deciding(s);
  document.body.dataset.stage = s.stage;
  document.body.classList.toggle("tracking", !picking && !intro);
  el("accept").disabled = !ready;
  el("accept").textContent = !ready
    ? "正在载入地图…"
    : intro
      ? "接单，开始训练"
      : "返回当前任务";
  el("goal").textContent = clock(s.deadline);
  el("duration").textContent = intro
    ? "深圳湾　·　训练约 3～5 分钟"
    : "玩法说明　·　已暂停计时";
  if (intro) {
    if (!el("brief").open) el("brief").showModal();
    return;
  }
  const outbound = s.stage === "outbound",
    done = s.stage === "done",
    update = s.stage === "update";
  el("clock").textContent = clock(s.time);
  el("deadline").textContent = clock(s.deadline);
  el("old").hidden = !update;
  el("phase").textContent = {
    pick: "首次派遣 · 暂停",
    outbound: "执行中",
    update: "现场更新 · 暂停",
    final: "执行中",
    done: "任务结束",
  }[s.stage];
  const hint = picking ? decision() : tracking();
  if (picking) mission.ids.forEach(updateCard);
  const stage = done ? 3 : s.first && !outbound ? 2 : 1;
  el("step").textContent = hint.title;
  el("number").textContent = picking
    ? "0" + stage + " / 03"
    : done
      ? "03 / 03"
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
    (mission.interrupted(state)
      ? "巡检曾中断，预计延误 3 分钟"
      : "巡检持续执行，未延误");
  el("events").replaceChildren(
    ...state.events.map(({ time, note }) => {
      const li = document.createElement("li"),
        stamp = document.createElement("time");
      stamp.textContent = clock(time);
      li.append(stamp, note);
      return li;
    }),
  );
  el("review").showModal();
}
function resume() {
  last = performance.now();
}
el("brief").oncancel = (e) => {
  if (state.stage === "brief") e.preventDefault();
};
el("brief").onclose = resume;
el("accept").onclick = () => {
  el("brief").close();
  if (state.stage === "brief") mission.accept(state);
  refresh();
};
el("help").onclick = () => el("brief").showModal();
el("go").onclick = () => {
  if (state.stage === "done") return showReview();
  if (mission.flying(state)) return advance(state.due - state.time);
  if (!mission.confirm(state, selection)) {
    notice = mission.units[selection].thermal
      ? "续航不足，未派出。"
      : "A 机缺少热成像载荷，未派出。";
  } else {
    notice = "";
    resume();
  }
  refresh();
};
function resetTraining() {
  el("review").close();
  state = mission.start();
  selection = snapshot = null;
  notice = "";
  refresh();
}
el("restart").onclick = el("reset").onclick = resetTraining;
el("retry").onclick = () => {
  el("review").close();
  state = structuredClone(snapshot);
  selection = state.first;
  notice = "";
  refresh();
};
for (const button of document.querySelectorAll("[data-close]"))
  button.onclick = () => button.closest("dialog").close();
el("params").onclick = () => el("assumptions").showModal();
function advance(seconds) {
  if (!mission.flying(state) || el("brief").open) return;
  const before = state.stage,
    second = Math.floor(state.time);
  mission.step(state, seconds);
  if (before !== state.stage) {
    if (state.stage === "update") snapshot = structuredClone(state);
    refresh();
    if (state.stage === "done") showReview();
  } else if (Math.floor(state.time) !== second) refresh();
  else drawMap();
}
function animate(now) {
  if (!document.hidden && mission.flying(state))
    advance(Math.min(0.5, (now - last) / 1000) * Number(el("rate").value));
  last = now;
  requestAnimationFrame(animate);
}
refresh();
view
  .load(drawMap)
  .then(() => {
    ready = true;
    refresh();
    if (el("brief").open && !el("assumptions").open)
      el("accept").focus({ preventScroll: true });
    requestAnimationFrame(animate);
  })
  .catch((error) => {
    console.error(error);
    el("accept").textContent = "地图加载失败，请检查 01-scene 资源与 WebGL";
  });
