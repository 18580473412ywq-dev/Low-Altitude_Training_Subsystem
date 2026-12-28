// Shared H. Queue controls, timeline, map and review read the same simulation.
const slotsUI = (() => {
  const phaseName = (r) => (r.energy === null ? "出场" : "进场");
  const seconds = (n) => Math.max(0, Math.floor(n)) + " 秒";
  const high = () => state.level === "exam";
  const adjustable = (r) => state.stage === "plan" && r.entered === null;
  const order = (rows) => rows.map((r) => r.id).join(" → ");
  const energy = (r) =>
    r.remaining === null ? "—" : seconds(Math.ceil(r.remaining));

  function brief() {
    for (const b of levelButtons)
      b.setAttribute("aria-pressed", b.dataset.level === state.level);
    // Do not reveal the incoming request in the brief or the assumptions table.
    const known = slots.start(state.level);
    slots.accept(known);
    const [a, b] = slots.plan(known);
    el("role").textContent = pairUI.levelName() + "　集中起降排序";
    el("dualGoal").innerHTML =
      `安排 H 的使用顺序。A 出场最晚 <strong>${clock(a.latest)}</strong> 进入，B 进场占用 <strong>${seconds(b.duration)}</strong>，初始续航 <strong>${seconds(b.energy)}</strong>。`;
    el("guideTitle").textContent = high() ? "独立考核" : "操作步骤";
    const tips = [
      ["读取申请", "核对请求时刻、占用时长和最晚进入时刻。"],
      [
        "调整队列",
        high()
          ? "点选下一架使用 H 的飞机，保留原序也要选。"
          : "点机标或队列选机，用上下箭头调序。",
      ],
      [
        "确认执行",
        state.level === "basic"
          ? "比较两种顺序，先满足 A 的出场时限。"
          : "新申请到达时停表，复核队列再确认。",
      ],
      ["达标条件", "各机按时完成，起降位独占，续航不透支。"],
    ];
    el("dualGuide").innerHTML = tips
      .map(([h, t]) => `<li><b>${h}</b>${t}</li>`)
      .join("");
    el("slotParams").innerHTML = slots
      .plan(state.stage === "brief" ? known : state)
      .map(
        (r) =>
          `<tr><td>${r.id} ${phaseName(r)}</td><td>${clock(r.at)}</td><td>${seconds(r.duration)}</td><td>${r.energy === null ? "地面" : seconds(r.energy)}</td><td>${clock(r.latest)}</td></tr>`,
      )
      .join("");
  }
  function select(id) {
    const r = state.requests[id];
    if (!r || !adjustable(r)) return;
    if (high() && !slots.choose(state, id)) return;
    selection = id;
    refresh();
  }
  function button(id, dir, enabled) {
    const up = dir === "up";
    return `<button data-${dir}="${id}" aria-label="${up ? "上移" : "下移"} ${id} 机" ${enabled ? "" : "disabled"}>${up ? "↑" : "↓"}</button>`;
  }
  function queue(rows) {
    el("slotRows").innerHTML = rows
      .map((r, i) => {
        const active = r.entered !== null && r.released === null;
        const editable = adjustable(r);
        const status =
          r.released !== null
            ? "已释放"
            : active
              ? "占用中"
              : state.blocked
                ? "未准入"
                : r.energy === null
                  ? "地面等候"
                  : "空中等候";
        const arrows = editable
          ? button(r.id, "up", i > 0 && adjustable(rows[i - 1])) +
            button(r.id, "down", i + 1 < rows.length && adjustable(rows[i + 1]))
          : status;
        return `<div class="slotEntry ${active ? "using" : ""}">
        <button class="slotGrid" data-request="${r.id}" aria-pressed="${selection === r.id}" ${editable ? "" : "disabled"}>
          <span><b>${r.id}</b> ${phaseName(r)}${editable ? `<small>${r.energy === null ? "地面" : "空中"}</small>` : ""}</span>
          <span>${clock(r.at)}</span><span>${seconds(r.actualWait)}</span><span>${seconds(r.duration)}</span>
          <span>${clock(r.latest)}</span><span>${energy(r)}</span>
        </button>
        <div class="slotMove">${arrows}</div>
      </div>`;
      })
      .join("");
  }
  function timeline(rows) {
    const total = rows.at(-1).end;
    const track = el("slotTimeline");
    track.style.setProperty("--elapsed", (100 * state.time) / total + "%");
    track.innerHTML = rows
      .map((r) => {
        const status =
          r.released !== null
            ? "past"
            : r.entered !== null
              ? "inUse"
              : "future";
        return `<button data-slot="${r.id}" aria-pressed="${selection === r.id}" class="${status}"
        style="flex:${r.duration}" ${adjustable(r) ? "" : "disabled"}>
        <b>${r.id}</b> ${clock(r.start)}–${clock(r.end)}</button>`;
      })
      .join("");
    el("progress").style.width = (100 * state.time) / total + "%";
  }
  function coaching(rows) {
    const active = slots.current(state);
    const adjustment = !!state.requests.C;
    const chosen = rows.find((r) => r.id === selection);
    const lock = active
      ? `${active.id} 占用至 ${clock(active.entered + active.duration)}`
      : "H 空闲";
    const count = rows.filter((r) => r.released !== null).length;
    el("number").textContent = `已完成 ${count}/${rows.length}`;
    el("dualDeadline").innerHTML =
      `起降位 H　<strong>${active ? active.id + " 占用中" : "空闲"}</strong>`;
    if (state.stage === "done")
      return [
        "任务结束",
        state.blocked ? "已终止准入" : "起降结束",
        state.blocked ? "待排飞机未进入 H。" : "全部飞机已释放 H。",
        "查看实飞时刻与排程差异。",
        "查看复盘",
      ];
    if (state.stage === "run")
      return [
        "起降执行",
        `${active.id} 机${phaseName(active)}中`,
        `预计 ${clock(active.entered + active.duration)} 释放 H。`,
        rows
          .filter((r) => r.entered === null)
          .map((r) => r.id + " 已等 " + seconds(r.actualWait))
          .join("，") || "最后一架正在使用 H。",
        "快进至下一事件",
      ];
    const title = adjustment ? "新请求　C 进场" : "安排起降顺序";
    let detail = chosen
      ? `${chosen.id} 计划 ${clock(chosen.start)} 进入，${clock(chosen.end)} 释放。`
      : adjustment
        ? `${lock}，仅可调整待排飞机。`
        : "初始按机号排列，用 ↑ ↓ 调整顺序。";
    let hint = chosen
      ? chosen.energy === null
        ? "地面等待不耗电，核对出场时限。"
        : `当前续航 ${energy(chosen)}，进场需 ${seconds(chosen.duration)}。`
      : "确认前核对进入时刻和可等待时间。";
    if (high()) {
      if (!state.nextId) {
        if (!adjustment) detail = "当前按机号排列，保留原顺序也需选择。";
        hint = "点机标、时段或队列，将下一架排在首位。";
      }
    } else {
      const shortage = rows.find((r) => r.energy !== null && r.margin < 0);
      const late = rows.find((r) => r.energy === null && r.margin < 0);
      if (shortage)
        hint = `按此顺序，${shortage.id} 进场预计缺 ${seconds(-shortage.margin)}。`;
      else if (late)
        hint = `${late.id} 出场预计迟 ${seconds(-late.margin)}，仍可试行。`;
      else if (state.level === "basic")
        hint = "A 的时限更早。试着换序看时刻变化。";
      else if (adjustment) hint = "核对空中等待与进场耗电，余量可为零。";
    }
    const action = high()
      ? state.nextId
        ? `确认下一架为 ${state.nextId} 机`
        : "请点选下一架飞机"
      : adjustment
        ? "确认后续顺序"
        : "确认起降顺序";
    return [adjustment ? "复核排序" : "起降排序", title, detail, hint, action];
  }
  function refreshPanel() {
    const rows = slots.plan(state);
    const [phase, title, message, hint, action] = coaching(rows);
    el("phase").textContent = phase;
    el("slotTitle").textContent = state.blocked
      ? "H 占用计划（未准入为预测）"
      : state.stage === "done"
        ? "H 实际占用"
        : "H 占用计划";
    el("slotUnit").textContent = "时刻为分:秒　时长为秒";
    el("step").textContent = title;
    el("message").className = "";
    el("message").textContent = message;
    el("preview").textContent = hint;
    el("go").textContent = action;
    el("go").classList.remove("caution");
    el("go").disabled = high() && state.stage === "plan" && !state.nextId;
    timeline(rows);
    queue(rows);
  }
  function act() {
    if (slots.flying(state)) return advance(Infinity);
    if (!slots.commit(state)) return;
    selection = null;
    resume();
    refresh();
    if (state.stage === "done") showReview();
  }
  function review() {
    const { rows, score, max, legal, passed } = slots.assess(state);
    const stop = state.blocked;
    el("reviewTitle").textContent = "集中起降排序　" + pairUI.levelName();
    el("result").className = passed ? "ok" : "warn";
    el("result").textContent =
      (passed ? "全部达标" : stop ? "安全终止" : "未达标") +
      `　${score} / ${max} 分`;
    const replan = state.plans[1];
    const takeoff = rows.find((r) => r.energy === null);
    if (stop) {
      const failed = rows.find((r) => r.id === stop.id);
      el("impact").textContent =
        `${clock(state.time)} 终止准入。${failed.id} 预计 ${clock(failed.start)} 进入，最晚应在 ${clock(failed.latest)} 进入，续航缺 ${seconds(stop.deficit)}。`;
    } else if (
      replan &&
      replan.before.every((r) => r.energy === null || r.entered === null)
    ) {
      const air = replan.before.filter((r) => r.energy !== null);
      el("impact").textContent =
        `${clock(replan.time)} 复核时，` +
        air
          .map(
            (r) =>
              `${r.id} ${r.actualWait ? "已等 " + seconds(r.actualWait) + "，" : ""}还可等 ${seconds(r.latest - replan.time)}`,
          )
          .join("。") +
        "。";
    } else {
      el("impact").textContent =
        `${takeoff.id} 最晚 ${clock(takeoff.latest)} 出场，实际 ${clock(takeoff.entered)} 进入 H。地面等待不耗电，出场仍受时限约束。`;
    }
    el("fuel").hidden = false;
    el("fuel").textContent = legal
      ? "全部请求已完成，H 占用无重叠。　1 分"
      : "未完成全部合法起降，起降位使用项 0 分。";
    el("recordHeading").textContent = "实际记录　每机 1 分";
    const marks = rows.map((r) => {
      const outcome = !r.done
        ? r.energy === null
          ? `未准入${state.time > r.latest ? "，已迟 " + seconds(state.time - r.latest) : ""}`
          : `未准入，余 ${energy(r)}`
        : r.energy !== null
          ? `落地余 ${energy(r)}`
          : r.margin < 0
            ? `迟 ${seconds(-r.margin)}`
            : r.margin === 0
              ? "准时"
              : `提前 ${seconds(r.margin)}`;
      return `<li><strong>${r.id} ${phaseName(r)}</strong><span>${clock(r.at)}</span><span>${r.done ? clock(r.entered) + "–" + clock(r.released) : "—"}</span><span>${seconds(r.actualWait)}</span><span>${outcome}</span><b class="${r.met ? "ok" : "warn"}">${Number(r.met)} 分</b></li>`;
    });
    el("events").innerHTML =
      '<li class="slotLogHead"><span>请求</span><span>申请时刻</span><span>进入–释放</span><span>实等</span><span>实际结果</span><span>得分</span></li>' +
      marks.join("");
    el("decisionTitle").textContent = "提交方案对照";
    el("backupRule").textContent = "预计进入时刻，早晚相对调序前的计划";
    el("decisions").innerHTML = state.plans
      .map(({ time, before, after }, i) => {
        const changes = after
          .filter((r) => r.entered === null)
          .map((r) => {
            const prior = before.find((p) => p.id === r.id);
            const shift = r.start - prior.start;
            const why =
              shift === 0
                ? ""
                : `（${shift < 0 ? "早" : "晚"} ${Math.abs(shift)} 秒）`;
            return `${r.id} ${clock(r.start)} 进入${why}`;
          });
        const diff =
          order(before) === order(after)
            ? "保持 " + order(after)
            : order(before) + " 改为 " + order(after);
        return `<li><time>${clock(time)}</time><span>${i ? "新请求到达，" : "首轮，"}${diff}<small>${changes.join("　")}</small></span></li>`;
      })
      .join("");
    el("review").showModal();
  }
  document.getElementById("slotDesk").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const { up, down, request, slot } = b.dataset;
    if (up || down) {
      if (slots.move(state, up || down, up ? -1 : 1)) {
        selection = high() ? state.nextId : up || down;
        refresh();
      }
    } else select(request || slot);
  };
  return { brief, select, refreshPanel, act, review };
})();
