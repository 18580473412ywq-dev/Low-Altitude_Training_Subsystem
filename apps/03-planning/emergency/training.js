const el = (id) => document.getElementById(id);
const clock = (seconds) =>
  [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const phases = {
  brief: "任务简报",
  pick: "首次派遣",
  outbound: "派遣执行",
  update: "时限更新",
  final: "现场侦察",
  done: "训练复盘",
};
let state = mission.start(),
  selection = null,
  snapshot = null,
  notice = "",
  ready = false,
  last = 0;
const cards = {};
for (const id of mission.ids) {
  const card = document.createElement("button");
  card.className = "card";
  card.dataset.unit = id;
  card.onclick = () => selectUnit(id);
  el("cards").append(card);
  cards[id] = card;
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
  const active = id === mission.owner(state),
    patrol = mission.interrupted(state);
  const ok = calc.eligible && mission.timely(calc.eta, state.deadline);
  const node = cards[id];
  node.disabled = !mission.deciding(state);
  node.setAttribute("aria-pressed", selection === id);
  const effect =
    id === "A"
      ? "缺少热成像"
      : id === "B"
        ? "巡检预计延误 3 分钟"
        : patrol
          ? "已有巡检中断"
          : "巡检无影响";
  const hypothetical = mission.owner(state) && !active;
  const title =
    id === "A"
      ? "预计到场 · 无法回传"
      : hypothetical
        ? "若现在派出 · 首帧"
        : state.stage === "done"
          ? "实际首帧回传"
          : "预计首帧回传";
  node.innerHTML = `<span class="row"><b><span class="id">${id}</span>${mission.status(state, id)}</b><span>${unit.thermal ? "热成像" : "仅可见光"}</span></span>
  <span class="row">续航 · 剩余 / 所需 <span>${clock(calc.remaining)} / ${clock(calc.needed)}</span></span>
  <span class="row">${title}<span class="eta ${ok ? "ok" : "warn"}">${clock(calc.arrival)}</span></span>
  <span class="row"><span class="${ok ? "ok" : "bad"}">${!calc.eligible ? "不符合" : ok ? "可达标" : "超时 " + clock(calc.eta - state.deadline)}</span><span>${effect}</span></span>`;
}
function preview() {
  const active = mission.owner(state);
  if (!selection)
    return state.stage === "brief"
      ? "请先阅读左侧三条规则，再接收任务。"
      : "点击机标或右侧机卡，预览调派影响。";
  if (!mission.deciding(state))
    return state.stage === "done"
      ? "已接收到 " + active + " 机首帧热成像。"
      : "执行中 · " + active + " 机预计 " + clock(state.due) + " 回传首帧。";
  const calc = mission.estimate(state, selection);
  if (!calc.eligible && mission.units[selection].thermal)
    return "剩余续航不足以覆盖往返，请重选。";
  if (!calc.eligible)
    return "<b>A 机 · 最近</b>可到场，但可见光画面无法替代热成像。";
  const diff = state.deadline - calc.eta;
  const timing =
    diff === 0
      ? "准时达标"
      : diff > 0
        ? "提前 " + clock(diff)
        : "超时 " + clock(-diff);
  const decision = active === selection ? "维持" : active ? "改派" : "预览";
  const change =
    selection === "B"
      ? active === "C"
        ? "B 暂停巡检，C 返回待命点。"
        : active
          ? "巡检继续暂停。"
          : "B 暂停巡检，预计延误 3 分钟。"
      : active === "B"
        ? "B 返回巡检线，已产生中断。"
        : "B 继续巡检。";
  return `<b>${decision} ${selection} 机 · ${clock(calc.eta)} 回传</b>${timing}。${change}`;
}
function refresh() {
  const s = state,
    active = mission.owner(s),
    picking = mission.deciding(s),
    moving = mission.flying(s);
  const update = s.stage === "update";
  el("clock").textContent = clock(s.time);
  el("deadline").textContent = clock(s.deadline);
  el("phase").textContent = phases[s.stage];
  el("limit").textContent =
    s.deadline === 360 ? "首帧截止　06:00" : "截止提前　06:00 → 04:00";
  el("owner").textContent = active
    ? active + " 机 · " + mission.status(s, active)
    : "待派遣";
  el("patrol").className = mission.interrupted(s) ? "warn" : "";
  el("patrol").textContent = !mission.interrupted(s)
    ? "执行中　·　无延误"
    : (active === "B" ? "已暂停" : s.time < 120 ? "返回中" : "已恢复") +
      " · 预计延误 3 分钟";
  el("mapnote").hidden = !update;
  el("mapnote").textContent = "现场更新　06:00 → 04:00　·　时钟暂停";
  for (const id of mission.ids) updateCard(id);
  el("preview").innerHTML = preview();
  el("step").textContent = {
    brief: "训练准备　/　建议 3～5 分钟",
    pick: "01　首次决策 · 时钟暂停",
    outbound: "01　执行中",
    update: "02　复核决策 · 时钟暂停",
    final: "02　执行中",
    done: "03　训练结束",
  }[s.stage];
  const current = active ? active + " 机预计 " + clock(s.due) + " 回传" : "";
  const message = {
    brief: ready
      ? "核对载荷、往返续航和回传时限，兼顾原巡检。"
      : "正在加载深圳离线地图…",
    pick: selection
      ? "确认后开始计时。可继续选择其他飞行器比较。"
      : "选择一架飞行器，查看航线和任务影响。",
    outbound: current + "，请留意现场消息。",
    update: current + "。请按新截止复核，选择维持或改派。",
    final:
      s.time >= s.deadline ? "已到截止时刻，等待首帧回传。" : current + "。",
    done: "模拟首帧已收到，可查看决策记录或重新训练。",
  };
  el("message").textContent = notice || message[s.stage];
  el("message").className = notice ? "bad" : update ? "warn" : "";
  const late =
    update && selection && mission.estimate(s, selection).eta > s.deadline;
  const op = selection === active ? "维持" : "改派";
  el("go").textContent = {
    brief: ready ? "接收任务" : "地图加载中",
    pick: "确认派遣",
    outbound: "正在飞行",
    update: op + " " + selection + " 机" + (late ? "（超时）" : ""),
    final: "等待回传",
    done: "查看复盘",
  }[s.stage];
  el("go").disabled =
    !ready || moving || (picking && (!selection || Boolean(notice)));
  el("go").classList.toggle("caution", Boolean(late));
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
el("go").onclick = () => {
  if (state.stage === "done") return showReview();
  if (state.stage === "brief") mission.accept(state);
  else if (mission.deciding(state)) {
    if (!mission.confirm(state, selection)) {
      notice = mission.units[selection].thermal
        ? "往返续航不足，请重选。"
        : "派遣未生效。A 机缺少热成像载荷，请重选。";
    } else {
      notice = "";
      last = performance.now();
    }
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
  if (!mission.flying(state)) return;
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
  if (!document.hidden && !el("assumptions").open && mission.flying(state))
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
    requestAnimationFrame(animate);
  })
  .catch((error) => {
    console.error(error);
    el("message").textContent =
      "地图加载失败，请检查相邻 01-scene 目录和 WebGL 支持。";
  });
