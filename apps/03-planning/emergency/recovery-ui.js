// The emergency, the transfer and resuming patrol are separate decisions.
const recoveryUI = (() => {
  const model = recovery;
  const cfg = () => model.config(state);
  const exam = () => state.level === "exam";
  const coord = (p) => `(${p.join(", ")})`;
  const phase = {
    patrol: "巡检中",
    dispatch: "突发火情",
    emergency: "应急执行",
    recover: "接替调度",
    waiting: "等待释放",
    joining: "飞往断点",
    handover: "交接确认",
    resuming: "续巡中",
    done: "任务结束",
  };

  function brief() {
    for (const button of levelButtons)
      button.setAttribute("aria-pressed", button.dataset.level === state.level);
    const { due, deadline, release } = cfg();
    el("role").textContent = pairUI.levelName() + "　突发事件与任务恢复";
    el("dualGoal").innerHTML =
      `热像截止 <strong>${clock(due)}</strong>，巡检截止 <strong>${clock(deadline)}</strong>。4 个巡检点各完成一次，准时计入。`;
    el("payloadRule").textContent = "B 负责热成像，三架机均可巡检。";
    el("rangeRule").textContent =
      "接替要算到断点、剩余巡线和返航。悬停也耗电。";
    el("occupancyRule").textContent = release
      ? `A 的原任务至 ${clock(release)}，释放当秒可派。`
      : "同机时段不能重叠，接替机须先飞到断点。";
    el("guideTitle").textContent = exam() ? "独立考核" : "操作步骤";
    const guide = exam()
      ? [
          ["可用数据", "查看任务时限、机位、占用和续航预算。"],
          ["应急决策", "决策停表。核实仅模拟耗时，不增加信息。"],
          ["接替与续巡", "安排接替顺序，到达中断位置后确认续巡。"],
          ["达标条件", "热像准时、巡点无重漏、占用和续航合规、按时巡完。"],
        ]
      : [
          ["巡检遇险情", `${clock(model.incident)} 停表改派。核实仅模拟耗时。`],
          ["复核任务", "回传后试选 B，核对飞回断点续巡的电量。"],
          [
            "安排接替",
            release
              ? "比较立即出发与等待释放，释放后要重新选机。"
              : "选 A，确认接替并观察它飞向断点。",
          ],
          ["恢复巡检", "到断点后确认续巡。提前交卷会保留未巡点。"],
        ];
    el("dualGuide").innerHTML = guide
      .map(([h, t]) => `<li><b>${h}</b>${t}</li>`)
      .join("");
    el("distanceLabel").textContent = "起点（东、南 m）";
    el("parameters").innerHTML = mission.ids
      .map((id) => {
        const u = model.units[id];
        return `<tr><td>${id}</td><td>${coord(u.home)}</td><td>${model.speed} m/s</td><td>${id === "B" ? "热成像、巡检" : "巡检"}</td><td>${clock(u.endurance)}</td></tr>`;
      })
      .join("");
    el("recoveryParams").textContent =
      `巡检速度 ${model.patrolSpeed} m/s，原计划 ${clock(model.baseline)} 巡完。调机与返航按应急速度，航段取整到秒。飞行或悬停一秒消耗一秒续航，地面待命不耗电。到达末点时须留足直返起点的续航，未另计安全储备。`;
  }
  function select(id, delay = state.delay ?? 0) {
    if (state.stage === "dispatch") {
      if (id !== "B") {
        selection = null;
        notice = id + " 机没有热成像载荷。";
        refresh();
        return;
      }
      state.delay = delay;
    } else if (state.stage !== "recover") return;
    selection = id;
    notice = "";
    refresh();
  }
  function rows() {
    const s = state;
    if (s.stage === "dispatch") {
      return `<div class="responses">${[0, 60]
        .map((delay) => {
          const p = model.response(s, delay);
          return `<button data-response="${delay}" aria-pressed="${selection === "B" && s.delay === delay}">
          <b>${delay ? "悬停核实 60 秒再派" : "立即改派 B 机"}</b>
          <span>回传时刻　<strong>${clock(p.eta)}</strong></span>
          <span>扣除返航后余 ${clock(p.reserve)}</span>
        </button>`;
        })
        .join("")}</div>`;
    }
    if (s.stage === "recover") {
      const heading =
        '<div class="reliefRow reliefHead"><span>接替机</span><span>可用时刻</span><span>接入时刻</span><span>巡完时刻</span><span>返航后余</span></div>';
      return (
        heading +
        mission.ids
          .map((id) => {
            const p = model.estimate(s, id);
            const value =
              p.reserve < 0 ? "缺 " + clock(-p.reserve) : clock(p.reserve);
            return `<button class="reliefRow" data-relief="${id}" aria-pressed="${selection === id}">
          <b>${id} 机</b><span>${p.wait ? clock(p.available) + " 释放" : "现在"}</span>
          <span>${clock(p.join)}</span><span>${clock(p.finish)}</span>
          <span class="${p.reserve < 0 && !exam() ? "bad" : ""}">${value}</span>
        </button>`;
          })
          .join("")
      );
    }
    const who = s.replacement || "B";
    const info = s.stop
      ? `断点 ${coord(s.stop.point)}　${clock(s.stop.time)} 中断`
      : `B 机原计划 ${clock(model.baseline)} 巡完`;
    const active = s.stage === "waiting" ? "B" : who;
    const budget = clock(model.remaining(s, active));
    const back = clock(model.reserve(s, active));
    return `<div class="patrolStatus"><b>${info}</b>
      <div>${mission.ids
        .map((id) => {
          const leg = s.legs.find(
            (l) => l.id === id && l.start <= s.time && l.end > s.time,
          );
          const kind = {
            patrol: "巡检",
            busy: "原任务",
            hold: "悬停",
            dispatch: "应急",
            join: "赴断点",
            resume: "续巡",
            home: "返航",
          }[leg?.kind];
          return `<span><b>${id}</b>　${kind || (s.replacement === id ? "已到达" : "待命")}　${clock(model.remaining(s, id))}</span>`;
        })
        .join("")}</div>
      <span>${active} 机剩余 ${budget}，从当前位置直返后余 ${back}</span></div>`;
  }
  function coach() {
    const s = state,
      due = cfg().due;
    const countdown = clock(Math.ceil(s.until - s.time));
    switch (s.stage) {
      case "patrol":
        return [
          "执行原巡检",
          "B 机依次飞往 P1 至 P4。",
          "原计划 " + clock(model.baseline) + " 巡完。",
          "快进至突发事件",
        ];
      case "dispatch": {
        const stop = `断点 ${coord(s.stop.point)}，B 剩余 ${clock(s.stop.remaining)}。`;
        if (!selection)
          return [
            "选择应急响应",
            stop,
            notice ||
              (exam() ? "选择一种响应方式。" : "点 B 机可预览立即改派。"),
            "请选择响应方式",
            true,
          ];
        const p = model.response(s, s.delay);
        const timing = p.eta <= due ? "预计能按时回传。" : "预计热像超时。";
        return [
          "核对应急改派",
          stop,
          `P${s.stop.next} 起待巡。` + (exam() ? "确认后开始计时。" : timing),
          s.delay ? "确认核实 60 秒后改派 B" : "确认立即改派 B",
          p.reserve < 0,
        ];
      }
      case "emergency":
        return [
          "等待热像回传",
          `B 机预计 ${clock(s.until)} 回传。`,
          `巡检中断，P${s.stop.next} 起待巡。`,
          "快进至回传",
        ];
      case "recover": {
        if (!selection) {
          const released = s.events.at(-1).kind === "release";
          return [
            released ? "A 机已释放" : "安排巡检接替",
            `热像 ${clock(s.report.time)} 回传，P${s.stop.next} 起待巡。`,
            released
              ? "重新选机，确认后飞往断点。"
              : exam()
                ? "选机确认接替或等待释放。"
                : s.level === "basic"
                  ? "先选 B，检查返航余量。"
                  : s.time < cfg().release
                    ? "比较等待 A 与立即派 C 的巡完时刻。"
                    : "A 已释放，比较各机的巡完时刻。",
            "请选择接替机",
            true,
          ];
        }
        const p = model.estimate(s, selection);
        if (p.reserve < 0)
          return [
            "续航不足",
            `${selection} 剩余 ${clock(p.battery)}，共需 ${clock(p.needed)}。`,
            `调机需 ${clock(p.transit)}，续巡需 ${clock(p.patrol)}，${p.back ? "返航需 " + clock(p.back) : "终点即基地"}。缺 ${-p.reserve} 秒。`,
            "请重新选机",
            true,
          ];
        const timing = exam()
          ? ""
          : p.finish > cfg().deadline
            ? "预计巡检超时。"
            : "预计按时巡完。";
        if (p.wait)
          return [
            "等待原任务结束",
            `A 机 ${clock(p.available)} 释放，需等 ${clock(p.wait)}。`,
            `B 悬停后直返余 ${clock(model.reserve(s, "B") - p.wait)}，届时再选机。` +
              timing,
            "等待 A 机释放",
          ];
        return [
          `确认 ${selection} 机接替`,
          `调机用时 ${clock(p.transit)}，续巡用时 ${clock(p.patrol)}。`,
          `返航需 ${clock(p.back)}。` + timing,
          `派 ${selection} 机飞往断点`,
        ];
      }
      case "waiting":
        return [
          "等待 A 机释放",
          `距释放 ${countdown}。B 在现场悬停。`,
          "释放后确认接替机。",
          "快进至释放",
        ];
      case "joining":
        return [
          `${s.replacement} 机飞往断点`,
          `预计 ${clock(s.until)} 到达原中断位置。`,
          "到达后须确认恢复巡检。",
          "快进至断点",
        ];
      case "handover":
        return [
          "确认恢复巡检",
          `${s.replacement} 已抵达 B 机的原中断位置。`,
          `P1 已完成，下一点 P${s.stop.next}。`,
          "确认从断点续巡",
        ];
      case "resuming":
        return [
          "正在续巡",
          `${s.replacement} 正飞向 P${s.visits.length + 1}，预计 ${clock(s.until)} 巡完。`,
          `距巡完 ${countdown}。`,
          "快进至巡完",
        ];
      case "done":
        return [
          s.abandoned ? "未恢复巡检" : "巡检结束",
          `已巡 ${s.visits.length} 点。`,
          "查看时间线与分项成绩。",
          "查看复盘",
        ];
    }
  }
  function refreshPanel() {
    const s = state,
      c = cfg();
    el("phase").textContent = phase[s.stage];
    el("dualDeadline").innerHTML =
      `截止　<span>热像 <strong>${clock(c.due)}</strong></span><span>巡检 <strong>${clock(c.deadline)}</strong></span>`;
    el("patrolOwner").textContent = s.owner
      ? `巡检责任机　${s.owner}`
      : s.replacement
        ? `接替机　${s.replacement}`
        : "巡检中断";
    el("visitStrip").innerHTML = model.points
      .map((_, i) => {
        const v = s.visits.find((v) => v.index === i + 1);
        return `<span class="${v ? "visited" : i === s.visits.length ? "next" : ""}">${v ? "✓ " : ""}P${i + 1}</span>`;
      })
      .join("");
    el("abandon").hidden = !["recover", "handover"].includes(s.stage);
    el("restoreChoices").innerHTML = rows();
    const [title, message, hint, label, disabled] = coach();
    el("step").textContent = title;
    el("number").textContent = `已巡 ${s.visits.length}/4`;
    el("progress").style.width =
      (100 * s.visits.length) / model.points.length + "%";
    el("message").className = notice ? "warn" : "";
    el("message").textContent = message;
    el("preview").textContent = hint;
    el("go").classList.remove("caution");
    el("go").disabled = !!disabled;
    el("go").textContent = label;
  }
  function act() {
    const s = state;
    if (model.flying(s)) return advance(s.until - s.time);
    if (s.stage === "dispatch" && selection === "B") model.dispatch(s, s.delay);
    else if (s.stage === "recover" && selection) {
      if (model.estimate(s, selection).wait) model.waitForA(s);
      else if (!model.relieve(s, selection)) return;
    } else if (s.stage === "handover") model.resumePatrol(s);
    selection = null;
    notice = "";
    resume();
    refresh();
  }
  function review() {
    const s = state,
      c = cfg(),
      grade = model.assess(s);
    el("reviewTitle").textContent = "任务恢复　" + pairUI.levelName();
    el("result").className = grade.passed ? "ok" : "warn";
    el("result").textContent =
      (grade.passed ? "全部达标" : "未达标") + `　${grade.score} / 4 分`;
    el("impact").textContent = s.abandoned
      ? `未恢复巡检，交卷时已中断 ${clock(grade.interruption)}。未巡完，无法计算完工延误。`
      : `中断 ${clock(grade.interruption)}（${clock(s.stop.time)} 至 ${clock(s.restored)}），比原计划 ${clock(model.baseline)} 晚 ${clock(grade.delay)} 巡完。`;
    const decision = s.events.find((e) => e.kind === "relieve");
    const home = s.legs.find((l) => l.kind === "home");
    const wait = (home?.start ?? s.time) - s.report.time;
    const bReserve = home
      ? model.remaining(s, "B", home.end)
      : model.reserve(s, "B");
    const returnStatus = !home
      ? "若立即直返可余"
      : home.end > s.time
        ? "返航后预计余"
        : "返航后余";
    el("fuel").hidden = false;
    el("fuel").textContent =
      `B ${wait ? "回传后悬停 " + clock(wait) + "，" : ""}${returnStatus} ${clock(bReserve)}。` +
      (s.restored !== null
        ? `${decision.id} 巡完后直返预计余 ${clock(model.reserve(s, decision.id))}。`
        : decision
          ? `${decision.id} 已到断点，未确认续巡。`
          : "热像已回传，原巡检仍需接替。");
    const timing = (time, due) =>
      time === null
        ? "未完成"
        : `${clock(time)} / 截止 ${clock(due)}` +
          (time > due
            ? `　超时 ${time - due} 秒`
            : time === due
              ? "　准时"
              : `　提前 ${due - time} 秒`);
    el("events").innerHTML = [
      ["应急回传", timing(s.report.time, c.due)],
      [
        "巡检完整",
        s.visits.map((v) => `P${v.index} ${v.id}`).join("　") +
          (s.abandoned ? "　剩余未巡" : ""),
      ],
      [
        "资源约束",
        grade.checks[2] ? "占用无重叠，续航可返航" : "占用或续航冲突",
      ],
      ["巡检时限", timing(s.finished, c.deadline)],
    ]
      .map(
        ([name, note], i) =>
          `<li><strong>${name}</strong><span>${note}</span><b class="${grade.checks[i] ? "ok" : "bad"}">${Number(grade.checks[i])} 分</b></li>`,
      )
      .join("");
    el("backupRule").textContent = "";
    const lines = [];
    for (const e of s.events) {
      let note;
      switch (e.kind) {
        case "stop":
          note = `B 中断于 ${coord(e.point)}，剩余 ${clock(e.remaining)}，下一点 P${e.next}`;
          break;
        case "dispatch":
          note = e.delay ? `悬停核实 ${clock(e.delay)} 后改派` : "立即改派 B";
          break;
        case "report":
          note = "B 回传热像";
          break;
        case "wait":
          note = "等待 A 释放";
          break;
        case "release":
          note = "A 原任务结束";
          break;
        case "relieve":
          note = `派 ${e.id} 飞往断点，预计 ${clock(e.join)} 接入`;
          break;
        case "resume":
          note = `${e.id} 从断点续巡 P${e.next} 至 P4`;
          break;
        case "finish":
          note = `${e.id} 抵达 P4，巡检完成`;
          break;
        case "join":
          if (s.abandoned) note = `${e.id} 抵达断点`;
          else continue;
          break;
        case "abandon":
          note = "提前交卷，未恢复";
          break;
        default:
          continue;
      }
      const last = lines.at(-1);
      if (last?.time === e.time) last.note += "，" + note;
      else lines.push({ time: e.time, note });
    }
    el("decisions").innerHTML = lines
      .map(
        (e) => `<li><time>${clock(e.time)}</time><span>${e.note}</span></li>`,
      )
      .join("");
    el("review").showModal();
  }
  document.getElementById("compareRelief").onclick = () => {
    const plans = model.compare(state);
    if (!plans) return;
    const { a, c } = plans;
    const delay = state.events.find((e) => e.kind === "dispatch").delay;
    el("reliefContext").textContent =
      `保持本次响应（${delay ? "核实 " + delay + " 秒后改派" : "立即改派"}），从 ${clock(state.report.time)} 回传时重算。巡检截止 ${clock(cfg().deadline)}。`;
    const action = a.wait ? "等 A" : "立即派 A";
    el("reliefPlans").innerHTML = [a, c]
      .map((p) => {
        const margin = cfg().deadline - p.finish;
        return `<tr><th>${p === a ? action : "立即派 C"}</th>
        <td>${clock(p.wait)}</td><td>${clock(p.join)}</td>
        <td>${clock(p.finish)}<small class="${margin < 0 ? "warn" : "ok"}">${margin === 0 ? "准时" : (margin > 0 ? "早 " : "晚 ") + Math.abs(margin) + " 秒"}</small></td>
        <td>${clock(p.bReserve)}</td></tr>`;
      })
      .join("");
    const diff = a.finish - c.finish;
    const cost = c.bReserve - a.bReserve;
    el("reliefSummary").textContent = `${action}与立即派 C 同时巡完。`;
    if (diff)
      el("reliefSummary").textContent =
        `${action}比立即派 C ${diff < 0 ? "早" : "晚"} ${Math.abs(diff)} 秒巡完。`;
    el("reliefSummary").append(
      cost
        ? `B 多悬停 ${cost} 秒，返航余量减少 ${cost} 秒。`
        : "两种方案均无须等待，B 返航余量相同。",
    );
    el("review").close();
    el("reliefDialog").showModal();
  };
  document.getElementById("reliefDialog").onclose = () => {
    if (isRecovery() && state.stage === "done") el("review").showModal();
  };
  document.getElementById("restoreChoices").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.relief) select(b.dataset.relief);
    else select("B", Number(b.dataset.response));
  };
  document.getElementById("abandon").onclick = () => {
    if (!model.abandon(state)) return;
    selection = null;
    refresh();
    review();
  };
  return { brief, select, refreshPanel, act, review };
})();
