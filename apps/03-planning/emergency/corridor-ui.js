const corridorUI = (() => {
  const m = corridor;
  const labels = {
    A: "A 先行",
    B: "B 先行",
    both: "同时进入",
    keep: "原时段",
    wait: "等开放",
    bypass: "立即绕行",
  };
  const phases = {
    waiting: "待放行",
    direct: "占用中",
    bypass: "绕行中",
    last: "配送中",
    delivered: "已送达",
    refused: "未准入",
  };
  const direction = (id) => (id === "A" ? "西 → 东" : "东 → 西");
  const interval = ([a, b]) => clock(a) + "–" + clock(b);
  const limits = () => m.config(state).due;
  const deadlines = () =>
    `A 截止 ${clock(limits().A)}，B 截止 ${clock(limits().B)}。`;
  function summary() {
    return [
      {
        basic: "东西双向配送",
        advanced: "临时关闭与绕行",
        exam: "独立安排通行时段",
      }[state.level],
      deadlines(),
      "共享段一次一机，通行 40 秒，出段后 20 秒交付。",
      state.level === "basic"
        ? "选择先行机，避免相向冲突并按时送达。"
        : "首机进入后不可改派。收到关闭通知时重排后机。",
    ];
  }
  function brief() {
    for (const b of levelButtons)
      b.setAttribute("aria-pressed", b.dataset.level === state.level);
    const basic = state.level === "basic";
    el("role").textContent = pairUI.levelName() + "　街区通行协调";
    el("dualGoal").textContent = deadlines() + "两机均须按时交付。";
    el("guideTitle").textContent =
      state.level === "exam" ? "考核说明" : "操作步骤";
    el("dualGuide").innerHTML = [
      ["安排时段", "点机标或方案，比较两机占用和送达时刻。"],
      ["提交排程", "确认后计时。对向重叠时两机均不放行。"],
      ...(basic
        ? []
        : [
            [
              "复核后机",
              "收到通知后停表。可保留原时段、等开放或绕行。占用跨入关闭期会被拒绝。",
            ],
          ]),
      ["评分", "无冲突、避开关闭各 1 分。两机按时交付各 1 分。满 4 分达标。"],
    ]
      .map(([h, t]) => `<li><b>${h}</b>${t}</li>`)
      .join("");
    el("passParams").textContent =
      deadlines() +
      "直行需 40 秒，末段配送需 20 秒。" +
      (state.closure
        ? `关闭 ${interval(state.closure)}，绕行至出口需 ${m.config(state).bypass} 秒。`
        : "当前没有关闭通知。");
  }
  function select(choice) {
    if (m.select(state, choice)) refresh();
  }
  document.getElementById("passOptions").onclick = (e) => {
    const b = e.target.closest("[data-pass]");
    if (b) select(b.dataset.pass);
  };
  function plan(rows) {
    const s = state,
      choosing = m.options(s).length > 0;
    el("passTitle").textContent = choosing
      ? "通行计划"
      : s.stage === "done"
        ? "通行记录"
        : "执行进度";
    el("restriction").textContent = s.closure
      ? "关闭 " + interval(s.closure)
      : "共享段 · 每次 40 秒";
    const row = (id) => {
      const f = rows.find((r) => r.id === id);
      const status = !f
        ? "待安排"
        : s.stage === "order" || (s.stage === "revise" && id !== s.first)
          ? f.via === "bypass"
            ? "绕行"
            : s.choice === "wait"
              ? "等开放"
              : "直行"
          : phases[m.phase(f, s.time)];
      const time = f ? interval([f.entry, f.end]) : "—";
      return `<div class="passLine" data-leg="${id}">
       <b>${id}　${direction(id)}</b><span>${status}</span>
       <span>${f?.refused ? "未执行" : time}</span>
       <strong>${f && !f.refused ? clock(f.eta) : "—"}</strong>
     </div>`;
    };
    el("reservations").innerHTML =
      '<div class="passLine headings"><span>方向</span><span>状态</span><span>入口至出口</span><span>送达</span></div>' +
      row("A") +
      row("B");
    el("passOptions").hidden = !choosing;
    el("passOptions").innerHTML = m
      .options(s)
      .map(
        (key) =>
          `<button data-pass="${key}" aria-pressed="${key === s.choice}">${labels[key]}</button>`,
      )
      .join("");
  }
  function guidance(rows) {
    const s = state,
      exam = s.level === "exam",
      revise = s.stage === "revise";
    if (s.stage === "done")
      return [
        "调度结束",
        "核对通行记录和交付时刻。",
        "可在复盘中重新练习。",
        "查看复盘",
      ];
    if (m.flying(s)) {
      const active = rows.find((f) => m.phase(f, s.time) === "direct");
      const deliveries = rows
        .filter((f) => !f.refused && f.eta > s.time)
        .map((f) => f.id + " " + clock(f.eta));
      return [
        active
          ? active.id + " 机通行中"
          : m.closed(s)
            ? "通道关闭中"
            : "配送执行中",
        active
          ? clock(active.end) + " 释放共享段。"
          : m.closed(s)
            ? clock(s.closure[1]) + " 恢复通行。"
            : "共享段已释放。",
        "预计送达　" + deliveries.join("　"),
        "快进至下一事件",
      ];
    }
    const later = rows[1];
    const title = revise ? "重排 " + later.id + " 机" : "安排通行顺序";
    const basic = "点机标或方案预览通行时段。";
    const hint = revise
      ? `绕行至出口 ${m.config(s).bypass} 秒，另加配送 20 秒。`
      : "出段后还需 20 秒送达。";
    if (!s.choice)
      return [
        title,
        revise
          ? `${s.first} 机占用至 ${clock(rows[0].end)}，仅调整后机。`
          : basic,
        hint,
        "请选择方案",
      ];
    let note = revise ? "核对关闭期与后机时段。" : "确认后开始计时。",
      warn = false;
    if (!exam) {
      const { conflict, blocked } = m.safety(rows, s.closure);
      const late = rows.find((f) => f.eta > f.due);
      if (conflict) note = "对向占用重叠，两机将被拦截。";
      else if (blocked.length) note = "时段与关闭期重叠，后机将被拦截。";
      else if (late)
        note = late.id + " 机预计晚 " + (late.eta - late.due) + " 秒送达。";
      else note = revise ? "两机均能按时送达。" : "当前排程可按时送达。";
      warn = !!(conflict || blocked.length || late);
    }
    return [
      title,
      note,
      hint,
      (exam ? "提交" : "确认") + " · " + labels[s.choice],
      warn,
    ];
  }
  function refreshPanel() {
    const s = state,
      rows = m.preview(s);
    el("phase").textContent = {
      order: "双向申请",
      run: "执行中",
      revise: "临时关闭通知",
      done: "任务结束",
    }[s.stage];
    el("dualDeadline").innerHTML =
      "交付截止　" +
      ["A", "B"]
        .map(
          (id) => `<span>${id} <strong>${clock(limits()[id])}</strong></span>`,
        )
        .join("");
    plan(rows);
    const [title, message, hint, action, warn] = guidance(rows);
    el("step").textContent = title;
    el("message").textContent = message;
    el("message").className = warn ? "warn" : "";
    el("preview").textContent = hint;
    el("number").textContent =
      "已送达 " +
      s.flights.filter((f) => m.phase(f, s.time) === "delivered").length +
      "/2";
    el("progress").style.width =
      (s.stage === "done"
        ? 100
        : (100 * s.time) / Math.max(1, ...s.flights.map((f) => f.eta))) + "%";
    el("go").disabled = m.options(s).length > 0 && !s.choice;
    el("go").classList.toggle("caution", !!warn);
    el("go").textContent = action;
  }
  function act() {
    if (m.flying(state)) return advance(m.next(state) - state.time);
    if (!m.commit(state)) return;
    resume();
    refresh();
    if (state.stage === "done") showReview();
  }
  function review() {
    const s = state,
      { checks, score, passed } = m.assess(s);
    el("reviewTitle").textContent = "街区通行协调　" + pairUI.levelName();
    el("result").className = passed ? "ok" : "warn";
    el("result").textContent =
      (passed ? "全部达标" : "未达标") + "　" + score + " / 4 分";
    el("impact").textContent = !checks[0]
      ? "同时进入会造成对向冲突，已拦截两机。"
      : !checks[1]
        ? "后机时段与关闭期重叠，已拒绝放行。"
        : passed
          ? "共享段使用合规，两机按时交付。"
          : "通行合规，仍有配送超时。";
    el("recordHeading").textContent = "分项成绩";
    const results = [
      [
        "独占",
        checks[0] ? "无对向冲突" : "两机均申请 " + interval([0, m.crossing]),
      ],
      [
        "关闭期",
        s.closure
          ? interval(s.closure) + (checks[1] ? "　已避开" : "　计划重叠")
          : "全程开放",
      ],
    ];
    for (const id of ["A", "B"]) {
      const f = s.flights.find((r) => r.id === id),
        delta = f.due - f.eta;
      const margin =
        delta === 0
          ? "准时"
          : (delta > 0 ? "提前 " : "超时 ") + Math.abs(delta) + " 秒";
      results.push([
        id + " 交付",
        f.refused
          ? "未准入，未交付"
          : clock(f.eta) + " / 截止 " + clock(f.due) + "　" + margin,
      ]);
    }
    el("events").innerHTML = results
      .map(
        ([k, v], i) =>
          `<li><strong>${k}</strong><span>${v}</span><b class="${checks[i] ? "ok" : "bad"}">${Number(checks[i])} 分</b></li>`,
      )
      .join("");
    el("fuel").hidden = false;
    if (s.closure) {
      const f = s.flights[1],
        due = f.due;
      const compare = (label, end) =>
        label + " " + clock(end) + (end > due ? " 超时" : " 达标");
      el("fuel").textContent =
        f.id +
        " 机送达对照　" +
        compare("等待", s.closure[1] + m.crossing + m.handoff) +
        "　" +
        compare("绕行", m.bulletin + m.config(s).bypass + m.handoff);
    } else
      el("fuel").textContent =
        "按当前开放条件分时通行，首机 01:00 送达，后机 01:40 送达。";
    el("decisionTitle").textContent = "通行记录";
    el("backupRule").textContent = "";
    el("decisions").innerHTML =
      s.decisions
        .map(
          (d) =>
            `<li><time>${clock(d.time)}</time><span>${labels[d.choice]}</span></li>`,
        )
        .join("") +
      s.flights
        .map(
          (f) =>
            `<li><time>${f.id} 机</time><span>${f.refused ? "申请被拒" : f.via === "direct" ? "实际占用" : "独立绕行"}　${interval([f.entry, f.end])}</span></li>`,
        )
        .join("");
    el("review").showModal();
  }
  return { summary, brief, select, refreshPanel, act, review };
})();
