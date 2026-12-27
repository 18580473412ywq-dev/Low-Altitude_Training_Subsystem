// Shared stage controls, map, clock and review dialog live in training.js.
const pairUI = (() => {
  function describe(id) {
    const u = mission.unit(state, id);
    return u.visible ? (u.thermal ? "双载荷" : "可见光") : "热成像";
  }
  function assign(key, id) {
    notice = dual.assign(state, key, id);
    refresh();
  }
  function chooseRow(key) {
    state.focus = key;
    notice = "";
    refresh();
  }
  function makeChoices() {
    const grid = el("choices");
    const head = document.createElement("div");
    head.className = "pairRow pairHead";
    head.innerHTML =
      "<span>事件 · 截止</span>" +
      mission.ids
        .map((id) => `<span><b>${id}</b>　${describe(id)}</span>`)
        .join("");
    grid.append(head);
    for (const key of dual.keys) {
      const row = document.createElement("div"),
        job = dual.jobs[key];
      row.className = "pairRow";
      row.dataset.job = key;
      const title = document.createElement("button");
      title.className = "jobTitle " + key + "Title";
      title.innerHTML = `<b>${job.name}</b><span>${job.payload} · ${clock(job.deadline)}</span>`;
      title.onclick = () => chooseRow(key);
      row.append(title);
      for (const id of mission.ids) {
        const btn = document.createElement("button");
        btn.dataset.plane = id;
        btn.onclick = () => assign(key, id);
        row.append(btn);
      }
      grid.append(row);
    }
  }
  function planning() {
    if (!el("choices").children.length) makeChoices();
    const assigned = dual.keys.filter((key) => state.plan[key]);
    const late = [];
    for (const key of dual.keys) {
      const row = el("choices").querySelector('[data-job="' + key + '"]');
      row.classList.toggle("focused", state.focus === key);
      for (const btn of row.querySelectorAll("[data-plane]")) {
        const id = btn.dataset.plane;
        const { issue, eta, onTime } = dual.estimate(state, key, id);
        const picked = state.plan[key] === id;
        if (picked && !onTime) late.push(key);
        const label = issue || clock(eta);
        btn.setAttribute("aria-pressed", picked);
        btn.setAttribute(
          "aria-label",
          dual.jobs[key].name + " " + id + " 机 " + label,
        );
        btn.className = issue ? "blocked" : onTime ? "ok" : "warn";
        btn.innerHTML = issue
          ? label
          : `<span class="eta">${clock(eta)}</span><span>${picked ? " ✓" : onTime ? "" : " 超时"}</span>`;
      }
    }
    const complete = dual.valid(state);
    const task = dual.jobs[state.focus];
    el("step").textContent = notice
      ? "分配未生效"
      : complete
        ? "核对两项分配"
        : "选择" + task.short + "执行机";
    el("number").textContent = assigned.length + " / 2";
    el("progress").style.width = assigned.length * 50 + "%";
    const conflict = notice.includes("已分配");
    el("message").textContent =
      notice ||
      (complete
        ? `火情 → ${state.plan.fire} 机　积水 → ${state.plan.road} 机`
        : "每行选一架飞机，时间为预计回传时刻。");
    el("message").className = notice ? "warn" : "";
    el("preview").textContent = conflict
      ? "点原任务中带 ✓ 的飞机取消分配。"
      : notice
        ? "请选择载荷相符的飞机。"
        : late.length
          ? "预计" + dual.jobs[late[0]].short + "超时，可换机或确认执行。"
          : complete
            ? "两项均可按时回传，确认后同时出发。"
            : "同一架飞机只能执行一项任务。";
    el("go").disabled = !complete;
    el("go").textContent =
      complete && notice
        ? "返回原方案"
        : complete
          ? late.length
            ? "确认执行（有超时）"
            : "确认执行"
          : "待分配 " + (2 - assigned.length) + " 项";
    el("go").classList.toggle("caution", complete && late.length > 0);
  }
  function watch() {
    const s = state,
      paused = s.stage === "report",
      done = s.stage === "done";
    const count = s.reports.length;
    const next = dual.pending(s)[0];
    el("watch").innerHTML = dual.keys
      .map((key) => {
        const job = dual.jobs[key],
          id = s.plan[key],
          received = dual.report(s, key);
        const { eta } = dual.estimate(s, key, id);
        const status = received
          ? received.onTime
            ? "已按时回传"
            : "已超时回传"
          : s.time >= job.deadline
            ? "已超时 · 飞行中"
            : "飞行中";
        return `<div class="lane"><div class="bar"><b>${job.name} · ${id} 机</b><span>${job.payload}　截止 ${clock(job.deadline)}</span><span>${received ? "实际" : "预计"} ${clock(received?.time ?? eta)}</span><b class="${received?.onTime ? "ok" : status.includes("超时") ? "bad" : ""}">${status}</b></div><div class="track"><div style="width:${Math.min(100, (s.time / eta) * 100)}%"></div></div></div>`;
      })
      .join("");
    el("number").textContent = count + " / 2";
    el("step").textContent = done
      ? "两项回传完成"
      : paused
        ? "首项已回传"
        : "等待" + dual.jobs[next.key].short + "回传";
    el("progress").style.width = count * 50 + "%";
    el("message").textContent = done
      ? "查看分项成绩或重试。"
      : paused
        ? `${dual.jobs[s.reports[0].key].short}已回传，继续执行${dual.jobs[next.key].short}任务。`
        : "距下次回传 " + clock(Math.ceil(next.eta - s.time));
    el("message").className = "";
    el("preview").textContent = dual.assigned(s, "B")
      ? "B 机暂停巡检，预计延误 3 分钟。"
      : "B 机继续巡检。";
    el("go").disabled = false;
    el("go").textContent = done
      ? "查看复盘"
      : paused
        ? "继续执行"
        : "快进至下次回传";
    el("go").classList.remove("caution");
  }
  function refreshPanel() {
    const picking = state.stage === "pick";
    el("phase").textContent = {
      pick: "任务分配 · 暂停",
      run: "执行中",
      report: "首项回传 · 暂停",
      done: "任务结束",
    }[state.stage];
    el("choices").hidden = !picking;
    el("watch").hidden = picking;
    if (picking) planning();
    else watch();
  }
  function act() {
    if (state.stage === "pick") {
      if (notice) {
        notice = "";
        refresh();
        return;
      }
      if (!dual.execute(state)) return;
      notice = "";
    } else if (state.stage === "report") state.stage = "run";
    else if (state.stage === "run")
      return advance(dual.pending(state)[0].eta - state.time);
    resume();
    refresh();
  }
  function review() {
    const score = state.reports.filter((r) => r.onTime).length;
    el("reviewTitle").textContent = "多任务调度 · V0.3";
    el("result").className = score === 2 ? "ok" : "warn";
    el("result").textContent =
      (score === 2 ? "两项达标" : "部分达标") + " · " + score + " / 2 分";
    el("impact").textContent = dual.assigned(state, "B")
      ? "B 机暂停巡检，预计延误 3 分钟。"
      : "B 机继续巡检。";
    el("fuel").hidden = false;
    el("fuel").textContent =
      score === 2
        ? "B 机能按时完成火情侦察，A 机恰好在积水任务截止时回传。"
        : "C 机到火场需 5 分钟，超过 04:00。改用 B 机侦察火情，A 机拍摄积水，两项均可按时完成。";
    el("events").replaceChildren(
      ...state.reports.map((r) => {
        const li = document.createElement("li"),
          job = dual.jobs[r.key],
          diff = job.deadline - r.time;
        li.innerHTML = `<time>${clock(r.time)}</time><span>${job.name} · ${r.id} 机 · ${job.payload}　截止 ${clock(job.deadline)}</span><b class="${r.onTime ? "ok" : "bad"}">${diff === 0 ? "准时" : (diff > 0 ? "提前 " : "超时 ") + clock(Math.abs(diff))}</b>`;
        return li;
      }),
    );
    el("review").showModal();
  }
  return { describe, assign, refreshPanel, act, review };
})();
