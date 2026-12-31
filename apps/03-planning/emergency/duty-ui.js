// A duty decision uses only the current roster, clock and published forecast.
const dutyUI = (() => {
  const m = duty;
  const c = () => m.config(state);
  const timeRange = (a, b) => clock(a) + "–" + clock(b);
  const work = (id) => m.connect[id] + 3 * m.interval[id];
  const support = () =>
    !c().med
      ? "单次火警，回传后从 X 续巡 P2 至 P4。"
      : state.alert
        ? "正式派单　C 送药至西侧，药品截止 " +
          clock(c().med) +
          "，交付后可接巡。"
        : "预告 " +
          clock(m.alertAt) +
          " 东口或有反向支援，须在 " +
          clock(c().med) +
          " 前交付（含当秒）。";
  const objective = () =>
    "热像截止 " + clock(c().fire) + "，巡检截止 " + clock(c().patrol) + "。";
  function summary() {
    return [
      {
        basic: "火警与中断巡线",
        advanced: "反向支援与接替",
        exam: "深圳湾独立值班",
      }[state.level],
      objective(),
      support(),
      "首派机留守火点。完成全部交付且占用合规才得资源分。",
    ];
  }
  function brief() {
    for (const b of levelButtons)
      b.setAttribute("aria-pressed", b.dataset.level === state.level);
    el("role").textContent = "综合值班　" + pairUI.levelName();
    el("guideTitle").textContent =
      state.level === "exam" ? "考核说明" : "操作步骤";
    el("dualGoal").textContent = objective() + support();
    el("dualGuide").innerHTML = [
      ["派遣", "火警暂停巡线，点机标或卡片派一架赴西口。"],
      ["通行", "选择直行或绕行。收到新任务时停表，原机不改道。"],
      ["接巡", "回传后派接替机到断点，确认后依次巡完 P2 至 P4。"],
      ["评分", "应急按时、全部交付且占用合规、按时巡完各 1 分。满分达标。"],
    ]
      .map(([k, v]) => "<li><b>" + k + "</b>" + v + "</li>")
      .join("");
    el("dutyParams").innerHTML = [
      objective() + support(),
      "A 从基地到西口 20 秒，B 从 X 到西口 10 秒。直行 40 秒，双向共用。绕行 65 秒，分向独立。出段至交付均为 10 秒。",
      "接巡用时　A 调机 20 秒，余下每点 25 秒。B 在 X，每点 15 秒。" +
        (c().med ? "反向支援机交付后调机 10 秒，每点 12 秒。" : ""),
      "当前时刻按分秒显示。航段用时和位置为教学设定，不计算电量、风场、真实空域或避障。决策及查看规则时停表。",
    ]
      .map((t) => "<p>" + t + "</p>")
      .join("");
  }
  function select(key) {
    if (m.select(state, key)) refresh();
  }
  document.getElementById("dutyOptions").onclick = (e) => {
    const b = e.target.closest("[data-duty]");
    if (b) select(b.dataset.duty);
  };
  document.getElementById("endDuty").onclick = () => {
    if (!m.abandon(state)) return;
    refresh();
    showReview();
  };
  const title = {
    dispatch: "派遣侦察机",
    route: "安排去程",
    traffic: "调度反向支援",
    relief: "安排接巡",
    resume: "断点就位",
    run: "执行中",
    done: "值班结束",
  };
  function option(key) {
    const s = state,
      p = m.preview(s, key);
    if (s.stage === "dispatch") {
      const standby = key === "A" ? "B" : "A";
      return [
        key + " 赴火点",
        "直行 " + clock(p.direct) + " · 绕行 " + clock(p.bypass) + " 回传",
        "留 " + standby + " 接巡需 " + work(standby) + " 秒",
      ];
    }
    if (s.stage === "route" || s.stage === "traffic") {
      const label = {
        direct: "共享直行",
        bypass: "独立绕行",
        queue: "最早空档",
        force: "立即直入",
      }[key];
      return [
        label,
        timeRange(p.entry, p.exit),
        (key === "force" ? "假设获准 " : "预计 ") +
          clock(p.eta) +
          (s.stage === "route" ? " 回传" : " 交付"),
      ];
    }
    if (s.stage === "relief") {
      return [
        key + " 接巡",
        clock(p.depart) + " 出发 · " + clock(p.join) + " 到 X",
        "预计 " + clock(p.finish) + " 巡完",
      ];
    }
    return [
      s.relief + " 从 X 续巡",
      "P2 → P3 → P4",
      "预计 " + clock(p.finish) + " 巡完",
    ];
  }
  function info() {
    const s = state,
      guide = s.level === "basic";
    if (s.stage === "dispatch")
      return [
        "B 已在 X 暂停，回传机须留守。",
        guide ? "试派 A，保留 B 在原地接巡。" : "比较回传时刻和接巡用时。",
      ];
    if (s.stage === "route")
      return [
        s.pilot + " 已抵西口，出段后 10 秒回传。",
        guide ? "直行比绕行少用 25 秒。" : "确认后航线锁定。",
      ];
    if (s.stage === "traffic") {
      const l = m.occupied(s);
      return [
        l
          ? l.id + " 占用至 " + clock(l.end) + "，不可抢占。"
          : "共享段当前空闲。",
        "C 在东口，送药至西侧。",
      ];
    }
    if (s.stage === "relief")
      return [
        s.pilot + " 已回传并留守，不能接巡。",
        !s.alert
          ? "选待命机前往 X。"
          : s.refused
            ? "C 未获准入，留在东口。"
            : s.med != null
              ? "C 已释放，可立即出发。"
              : "C 须先完成交付，允许预约。",
      ];
    if (s.stage === "resume")
      return ["已巡 P1，下一点 P2。", "确认后才开始续巡。"];
    if (s.stage === "done")
      return [
        s.abandoned ? "提前交卷，未恢复巡线。" : "核对应急、通行及巡检记录。",
        "可从复盘重新练习。",
      ];
    if (!s.interrupt)
      return ["B 从西侧开始巡检。", "绿色表示已巡，虚线为待巡。"];
    if (s.resumed != null)
      return [s.relief + " 正按原顺序续巡。", "巡完 P4 后自动复盘。"];
    if (s.relief)
      return [
        s.relief + " 已接单，抵达 X 后停表。",
        "预计 " +
          clock(s.legs.find((l) => l.kind === "connect").end) +
          " 到达断点。",
      ];
    if (!m.eta(s, "F"))
      return [
        s.pilot + " 飞往西口。",
        "预计 " + clock(m.eta(s, "W")) + " 抵达后停表。",
      ];
    return [
      "热像预计 " + clock(m.eta(s, "F")) + " 回传。",
      s.refused ? "C 申请被拒，原机继续通行。" : "到达火点后调度接巡。",
    ];
  }
  function ribbon() {
    const s = state;
    if (!s.alert && c().med)
      return (
        "支援预告　" +
        clock(m.alertAt) +
        " 东口或有反向请求，截止 " +
        clock(c().med) +
        "。直行 50 秒，绕行 75 秒，交付后接巡需 46 秒。"
      );
    if (!s.alert)
      return s.interrupt
        ? "西口 → 火点　直行占用 40 秒，绕行 65 秒，出段再飞 10 秒。"
        : "西侧巡检　沿原巡线依序巡完四个点。";
    return (
      "东口 → 药品交付点　" +
      (s.refused
        ? "C 申请未准入"
        : s.med != null
          ? "C 已于 " + clock(s.med) + " 交付"
          : m.eta(s, "M")
            ? "C 预计 " + clock(m.eta(s, "M")) + " 交付"
            : "C 已就位，出段后 10 秒送达") +
      "。"
    );
  }
  function refreshPanel() {
    const s = state,
      choices = m.options(s);
    el("phase").textContent = title[s.stage];
    const deadlines = [
      ["热像", c().fire],
      ...(s.alert ? [["药品", c().med]] : []),
      ["巡检", c().patrol],
    ];
    el("dualDeadline").innerHTML =
      "截止　" +
      deadlines
        .map(([k, v]) => k + " <strong>" + clock(v) + "</strong>")
        .join("　");
    el("dutyStrip").innerHTML = ["P1", "P2", "P3", "P4"]
      .map(
        (p, i) =>
          '<span class="' +
          (s.visits[i] ? "checked" : "") +
          '">' +
          (s.visits[i] ? "✓ " : "") +
          p +
          "</span>",
      )
      .join("");
    el("endDuty").hidden = !["relief", "resume"].includes(s.stage);
    el("dutyBulletin").textContent = ribbon();
    el("dutyOptions").hidden = !choices.length;
    el("dutyOptions").innerHTML = choices
      .map((key) => {
        const [label, one, two] = option(key);
        return (
          '<button data-duty="' +
          key +
          '" aria-pressed="' +
          (s.choice === key) +
          '"><b>' +
          label +
          "</b><span>" +
          one +
          "</span><span>" +
          two +
          "</span></button>"
        );
      })
      .join("");
    el("dutyLive").hidden = !!choices.length;
    if (!choices.length) {
      el("dutyLive").replaceChildren(
        ...s.log.slice(-2).map(({ time, text }) => {
          const line = document.createElement("div");
          line.innerHTML = "<time>" + clock(time) + "</time> " + text;
          return line;
        }),
      );
    }
    el("step").textContent = m.flying(s)
      ? "任务动态"
      : s.stage === "done"
        ? "任务结果"
        : "调度决策";
    el("number").textContent = "已巡 " + s.visits.length + "/4";
    el("progress").style.width = 25 * s.visits.length + "%";
    const [msg, hint] = info();
    el("message").className = "";
    el("message").textContent = msg;
    el("preview").textContent = hint;
    el("go").disabled = !!choices.length && !s.choice;
    el("go").classList.remove("caution");
    el("go").textContent =
      s.stage === "done"
        ? "查看复盘"
        : m.flying(s)
          ? "快进至下一事件"
          : s.choice
            ? (s.level === "exam" ? "提交 · " : "确认 · ") + option(s.choice)[0]
            : "请选择方案";
  }
  function act() {
    if (m.flying(state)) return advance(m.next(state) - state.time);
    if (!m.commit(state)) return;
    resume();
    refresh();
  }
  function timing(actual, due) {
    if (actual == null) return "未完成";
    const margin = due - actual;
    return (
      clock(actual) +
      " / " +
      clock(due) +
      "　" +
      (margin === 0
        ? "准时"
        : (margin > 0 ? "提前 " : "超时 ") + Math.abs(margin) + " 秒")
    );
  }
  function comparison(s, passed) {
    const alt = m.alternative(s);
    if (!alt) return "本次无其他达标方案。";
    const actions = Object.fromEntries(
      alt.decisions.map((d) => [d.stage, d.action]),
    );
    const finish = alt.visits.at(-1).time;
    const delta = c().patrol - finish;
    const patrol =
      clock(finish) +
      " 巡完" +
      (delta === 0
        ? "，准时"
        : (delta > 0 ? "，提前 " : "，晚 ") + Math.abs(delta) + " 秒") +
      "。";
    const same =
      s.relief !== alt.relief &&
      ["dispatch", "route", "traffic"].every(
        (step) =>
          s.decisions.find((d) => d.stage === step)?.action === actions[step],
      );
    const prefix = passed ? "对照　" : "达标推演　";
    if (same)
      return (
        prefix +
        "首派与通行不变，" +
        (s.relief ? "改由 " : "由 ") +
        alt.relief +
        " 接巡，" +
        patrol
      );
    const fire =
      alt.pilot +
      (actions.route === "direct" ? " 直行" : " 绕行") +
      " " +
      clock(alt.fire) +
      " 回传";
    const med = alt.alert
      ? "，C " +
        (actions.traffic === "queue" ? "走最早空档" : "绕行") +
        " " +
        clock(alt.med) +
        " 交付"
      : "";
    let cost = "";
    if (s.alert && !passed) {
      const lane = s.legs.find((l) => l.id === s.pilot && l.kind === "direct");
      const earliest =
        Math.min((lane?.end ?? m.alertAt) + m.crossing, m.alertAt + m.bypass) +
        m.lastMile;
      if (earliest > c().med)
        cost =
          "原路线下 C 最早 " +
          clock(earliest) +
          " 交付，晚 " +
          (earliest - c().med) +
          " 秒。";
    }
    return cost + prefix + fire + med + "，" + alt.relief + " 接巡 " + patrol;
  }
  function review() {
    const s = state,
      { score, passed, checks } = m.assess(s);
    el("reviewTitle").textContent = "综合值班　" + pairUI.levelName();
    el("result").className = passed ? "ok" : "warn";
    el("result").textContent =
      (passed ? "全部达标" : "未达标") + "　" + score + " / 3 分";
    el("impact").textContent =
      s.pilot +
      " 回传后留守火点。" +
      (s.resumed != null
        ? s.relief +
          " 于 " +
          clock(s.resumed) +
          " 从 X 续巡，中断 " +
          (s.resumed - s.interrupt.time) +
          " 秒。"
        : s.joined != null
          ? s.relief + " 已到 X，未确认续巡即交卷。"
          : "未接回巡线，提前交卷。");
    const lanes = s.legs.filter(
      (l) => l.kind === "direct" && l.start <= s.time,
    );
    const usage = lanes
      .map(
        (l) =>
          l.id +
          " " +
          clock(l.start) +
          "–" +
          (s.time >= l.end ? clock(l.end) : "占用中"),
      )
      .join("　");
    const evidence = [
      [
        "应急时效",
        "热像 " +
          timing(s.fire, c().fire) +
          (s.alert ? "<br>药品 " + timing(s.med, c().med) : ""),
      ],
      [
        "资源占用",
        s.refused
          ? "C 在 " +
            clock(s.refused.time) +
            " 申请被拒，" +
            s.refused.id +
            " 占用至 " +
            clock(s.refused.until)
          : (!checks[1] ? "尚未交付完毕。" : "") +
            (usage ? "共享段　" + usage : "走独立绕行线"),
      ],
      [
        "巡检恢复",
        s.visits.length +
          "/4 点　" +
          (s.resumed == null
            ? "仅完成 P1，未续巡"
            : timing(s.visits.at(-1).time, c().patrol)),
      ],
    ];
    el("recordHeading").textContent = "分项成绩　·　实际 / 截止";
    el("events").innerHTML = evidence
      .map(
        ([name, text], i) =>
          "<li><strong>" +
          name +
          "</strong><span>" +
          text +
          '</span><b class="' +
          (checks[i] ? "ok" : "bad") +
          '">' +
          Number(checks[i]) +
          " 分</b></li>",
      )
      .join("");
    el("fuel").hidden = false;
    el("fuel").textContent = comparison(s, passed);
    el("decisionTitle").textContent = "值班记录";
    el("backupRule").textContent = "实际事件按时间排列";
    el("decisions").innerHTML = s.log
      .map(
        (e) =>
          "<li><time>" +
          clock(e.time) +
          "</time><span>" +
          e.text +
          "</span></li>",
      )
      .join("");
    el("review").showModal();
  }
  return { summary, brief, select, refreshPanel, act, review };
})();
