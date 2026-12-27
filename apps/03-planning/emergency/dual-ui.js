// Shared stage controls, map, clock and review dialog live in training.js.
const pairUI = (() => {
  const names = { basic: "基础训练", advanced: "进阶训练", exam: "独立考核" };
  const levelName = () => names[state.level];
  const task = (key) => dual.job(state, key);
  const patrol = () =>
    dual.assigned(state, "B")
      ? "B 机暂停巡检，预计延误 3 分钟。"
      : "B 机继续巡检。";

  function describe(id) {
    const u = mission.unit(state, id);
    return u.visible ? (u.thermal ? "双载荷" : "可见光") : "热成像";
  }
  function brief() {
    for (const button of levelButtons)
      button.setAttribute("aria-pressed", button.dataset.level === state.level);
    const advanced = state.level === "advanced";
    const exam = state.level === "exam";
    const release = clock(task("fire").release);
    const due = dual.available(state).map((key) => {
      const j = task(key);
      return `${j.short}${j.payload}截止 <strong>${clock(j.deadline)}</strong>`;
    });
    if (due.length === 1)
      due.push(`下一项任务于 <strong>${release}</strong> 下发`);
    el("role").textContent =
      levelName() +
      "　" +
      {
        basic: "同时派出两架飞机",
        advanced: "分两次派遣，协调双载荷机",
        exam: "按时回传两处现场图像",
      }[state.level];
    el("dualGoal").innerHTML = due.join("，") + "。";
    el("payloadRule").textContent = "A 配可见光，C 配热成像，B 两种载荷都有。";
    el("guideTitle").textContent = exam ? "考核说明" : "操作步骤";
    const guide = exam
      ? [
          ["可用数据", "查看地图、载荷、预计回传时刻及模拟参数。"],
          ["独立提交", "每项选一架飞机，提交后同时起飞，不能改派。"],
          ["达标条件", "两项均按时回传，同机执行时段无重叠。"],
          ["查阅成绩", "首项回传后点继续执行。结束后查看分项与决策。"],
        ]
      : advanced
        ? [
            ["先派积水任务", "比较回传速度，考虑是否保留双载荷机。"],
            ["等待新任务", `${release} 停表。已派出的飞机在回传前不能再用。`],
            ["再次分配", "根据新地点、时限和可用飞机确认下一次派遣。"],
            ["复盘与重试", "按时回传一项得 1 分。换一种首派方案再试。"],
          ]
        : [
            ["查看任务", "每行一项任务，机号下方为预计回传时刻。"],
            ["分配飞机", "先派 B 侦察火情，再选积水执行机。点 ✓ 取消。"],
            ["确认执行", "两机同时出发，第一张图传回时停表。"],
            ["继续与复盘", "点继续执行，按时回传一项得 1 分。可重新分配。"],
          ];
    el("dualGuide").innerHTML = guide
      .map(([title, text]) => `<li><b>${title}</b>${text}</li>`)
      .join("");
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
  function makeChoices(keys) {
    const grid = el("choices");
    grid.replaceChildren();
    const head = document.createElement("div");
    head.className = "pairRow pairHead";
    head.innerHTML =
      "<span>任务</span>" +
      mission.ids
        .map((id) => `<span><b>${id}</b>　${describe(id)}</span>`)
        .join("");
    grid.append(head);
    for (const key of keys) {
      const row = document.createElement("div"),
        job = task(key);
      row.className = "pairRow";
      row.dataset.job = key;
      const title = document.createElement("button");
      title.className = "jobTitle";
      title.innerHTML = `<b>${job.name}</b><span>${job.payload}　截止 ${clock(job.deadline)}</span>`;
      title.onclick = () => chooseRow(key);
      row.append(title);
      const f = dual.flight(state, key);
      if (f) {
        title.disabled = true;
        const occupied = document.createElement("div");
        occupied.className = "occupied";
        occupied.innerHTML = `<b>${f.id} 机执行中</b><span>${clock(f.start)} 出发</span><span>预计 ${clock(f.eta)} 回传</span>`;
        row.append(occupied);
      } else {
        for (const id of mission.ids) {
          const btn = document.createElement("button");
          btn.dataset.plane = id;
          btn.onclick = () => assign(key, id);
          row.append(btn);
        }
      }
      grid.append(row);
    }
  }
  function planning() {
    const keys = dual.available(state);
    const exam = state.level === "exam";
    const advanced = state.level === "advanced";
    const first = keys.length === 1;
    const grid = el("choices");
    if (grid.querySelectorAll("[data-job]").length !== keys.length)
      makeChoices(keys);
    const count = keys.filter((key) => state.plan[key]).length;
    const late = [];
    for (const key of keys) {
      const row = grid.querySelector(`[data-job="${key}"]`);
      row.classList.toggle("focused", state.focus === key);
      for (const btn of row.querySelectorAll("[data-plane]")) {
        const id = btn.dataset.plane;
        const { issue, eta, onTime } = dual.estimate(state, key, id);
        const picked = state.plan[key] === id;
        if (picked && !exam && !onTime) late.push(key);
        const label = issue || clock(eta);
        btn.setAttribute("aria-pressed", picked);
        btn.setAttribute(
          "aria-label",
          task(key).name + " " + id + " 机 " + label,
        );
        btn.className = issue ? "blocked" : exam ? "" : onTime ? "ok" : "warn";
        btn.innerHTML = issue
          ? label
          : `<span class="eta">${clock(eta)}</span><span>${picked ? " ✓" : exam || onTime ? "" : " 超时"}</span>`;
      }
    }
    const complete = dual.valid(state);
    const focus = task(state.focus);
    const summary = keys
      .map((k) => `${task(k).short} → ${state.plan[k]} 机`)
      .join("　");
    el("step").textContent = notice
      ? "分配未生效"
      : complete
        ? first
          ? "核对首项分配"
          : "核对两项分配"
        : advanced && !first
          ? "新任务　街区火情"
          : "选择" + focus.short + "执行机";
    el("number").textContent = count + " / 2";
    el("progress").style.width = count * 50 + "%";

    let message = complete ? summary : "每行选一架飞机，时间为预计回传时刻。";
    let preview = "同机执行时段不得重叠。";
    if (notice) {
      message = notice;
      if (notice.includes("已分配"))
        preview = advanced
          ? "首派已锁定，请从其余飞机中选择。"
          : "点原任务中带 ✓ 的飞机取消分配。";
      else preview = "请核对载荷与往返续航。";
    } else if (exam) {
      preview = "提交后两机同时出发，不能改派。";
    } else if (late.length) {
      preview =
        `预计${task(late[0]).short}超时，` +
        (advanced && state.plan.road === "B"
          ? "B 机仍在执行积水任务。"
          : "可换机或确认执行。");
    } else if (first) {
      message = complete ? summary : "先处理道路积水，比较 A、B 的回传时刻。";
      preview = `${clock(task("fire").release)} 将收到新任务，首派后不能改派。`;
    } else if (advanced) {
      if (!complete)
        message = `${state.plan.road} 机正飞往积水现场，请另派一架侦察火情。`;
      preview = complete
        ? "两项均可按时回传，确认后继续计时。"
        : "预计回传时刻已按当前位置更新。";
    } else if (complete) {
      preview = "两项均可按时回传，确认后同时出发。";
    } else if (count === 0) {
      preview = "先在火情行选 B 机，查看虚线航线。";
    } else if (state.plan.fire === "B") {
      preview = "积水行选 A 机，准时回传也能得分。";
    }
    el("message").textContent = message;
    el("message").className = notice ? "warn" : "";
    el("preview").textContent = preview;
    el("go").disabled = !complete;
    el("go").textContent = !complete
      ? "待分配 " + (keys.length - count) + " 项"
      : notice
        ? "返回原方案"
        : exam
          ? "提交方案"
          : first
            ? "确认首派"
            : late.length
              ? "确认执行（有超时）"
              : "确认执行";
    el("go").classList.toggle(
      "caution",
      complete && late.length > 0 && !notice,
    );
  }

  function lane({ key, id, start, eta }) {
    const job = task(key);
    const received = dual.report(state, key);
    const status = received
      ? received.onTime
        ? "已按时回传"
        : "已超时回传"
      : state.time >= job.deadline
        ? "已超时，飞行中"
        : "飞行中";
    const color = received?.onTime
      ? "ok"
      : status.includes("超时")
        ? "bad"
        : "";
    const progress = Math.min(1, (state.time - start) / (eta - start));
    return `<div class="lane">
      <div class="bar">
        <b>${job.name}　${id} 机</b>
        <span>${job.payload}　截止 ${clock(job.deadline)}</span>
        <span>${received ? "实际" : "预计"} ${clock(received?.time ?? eta)}</span>
        <b class="${color}">${status}</b>
      </div>
      <div class="track"><div style="width:${progress * 100}%"></div></div>
    </div>`;
  }
  function watch() {
    const s = state;
    const paused = s.stage === "report",
      done = s.stage === "done";
    const count = s.reports.length;
    const next = dual.nextEvent(s);
    const incoming = next?.type === "release";
    el("watch").innerHTML = s.flights.map(lane).join("");
    el("number").textContent = count + " / 2";
    el("step").textContent = done
      ? "两项回传完成"
      : paused
        ? "首项已回传"
        : incoming
          ? "等待新任务"
          : "等待" + task(next.key).short + "回传";
    el("progress").style.width = count * 50 + "%";
    el("message").textContent = done
      ? "查看分项成绩或重试。"
      : paused
        ? `${task(s.reports[0].key).short}已回传，继续执行${task(next.key).short}任务。`
        : (incoming ? "距新任务下发 " : "距下次回传 ") +
          clock(Math.ceil(next.time - s.time));
    el("message").className = "";
    el("preview").textContent = patrol();
    el("go").disabled = false;
    el("go").textContent = done
      ? "查看复盘"
      : paused
        ? "继续执行"
        : incoming
          ? "快进至新任务"
          : "快进至下次回传";
    el("go").classList.remove("caution");
  }
  function refreshPanel() {
    const picking = state.stage === "pick";
    el("phase").textContent = {
      pick: "任务分配",
      run: "执行中",
      report: "首项回传",
      done: "任务结束",
    }[state.stage];
    el("dualDeadline").innerHTML =
      "回传截止　" +
      dual
        .available(state)
        .map(
          (k) =>
            `<span>${task(k).short} <strong>${clock(task(k).deadline)}</strong></span>`,
        )
        .join("");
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
    } else if (state.stage === "report") state.stage = "run";
    else if (state.stage === "run")
      return advance(dual.nextEvent(state).time - state.time);
    resume();
    refresh();
  }
  function feedback(passed) {
    const fire = dual.flight(state, "fire");
    const road = dual.flight(state, "road");
    const fireDue = task("fire").deadline;
    if (state.level === "advanced") {
      if (road.id === "B")
        return `首派 B 比 A 快 ${road.backup.eta - road.eta} 秒。火情下发时 B 仍在执行积水任务，只能派 C，热像超时 ${clock(fire.eta - fireDue)}。`;
      if (fire.id === "C")
        return `首派 A 保留了 B。火情下发时 B 可在 ${clock(fire.backup.eta)} 回传。选择 C 让巡检继续，但热像超时 ${clock(fire.eta - fireDue)}。`;
      return `首派 A 仍能准时拍回积水。火情下发时 B 可从巡检位置出发，热像提前 ${fireDue - fire.eta} 秒回传。`;
    }
    if (state.level === "exam") {
      if (passed)
        return "C 负责火情，B 负责积水。两机分开执行，均在截止前回传。";
      return fire.id === "B"
        ? `B 赴火场需要 ${clock(fire.eta)}，同时占用了唯一能按时交付积水照片的飞机。`
        : `C 按时传回热像。A 到积水现场需要 ${clock(road.eta)}，超过 ${clock(task("road").deadline)} 的时限。`;
    }
    return passed
      ? "B 机按时完成火情侦察，A 机恰好在积水截止时回传。"
      : `C 机 ${clock(fire.eta)} 到火场，超过 ${clock(fireDue)}。可改用 B 机侦察火情，A 机拍摄积水。`;
  }
  function review() {
    const { score, conflict, passed } = dual.assess(state);
    const verdict = passed
      ? "两项达标"
      : state.level === "exam" || !score || conflict
        ? "未达标"
        : "部分达标";
    el("reviewTitle").textContent = "多任务调度　" + levelName();
    el("result").className = passed ? "ok" : "warn";
    el("result").textContent = verdict + "　" + score + " / 2 分";
    el("impact").textContent =
      (conflict ? "同机占用冲突。" : "同机占用无重叠。") + patrol();
    el("fuel").hidden = false;
    el("fuel").textContent = conflict
      ? "同一架飞机的执行时段重叠，整关未达标。"
      : feedback(passed);
    el("events").innerHTML = state.reports
      .map((r) => {
        const job = task(r.key),
          diff = job.deadline - r.time;
        const timing =
          diff === 0
            ? "准时"
            : (diff > 0 ? "提前 " : "超时 ") + clock(Math.abs(diff));
        return `<li><time>${clock(r.time)} 回传</time><span>${job.short}　${r.id} 机　${job.payload}</span>
        <span>截止 ${clock(job.deadline)}</span>
        <b class="${r.onTime ? "ok" : "bad"}">${timing}　${r.onTime ? 1 : 0} 分</b></li>`;
      })
      .join("");
    el("decisions").innerHTML = state.flights
      .map((f) => {
        const end = dual.report(state, f.key).time;
        const action = f.key === "fire" ? "侦察火情" : "拍摄积水";
        const alternative = f.backup
          ? `备选 ${f.backup.id} 机 ${clock(f.backup.eta)}`
          : "无其他可用机";
        return `<li><time>${clock(f.start)}</time><span>派 ${f.id} 机${action}</span>
        <span>${alternative}</span><span>占用至 ${clock(end)}</span></li>`;
      })
      .join("");
    el("review").showModal();
  }
  return { describe, levelName, brief, assign, refreshPanel, act, review };
})();
