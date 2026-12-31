// Reuse one modal for destructive actions. No mutation before acceptance.
function confirmAction(title, content, button, commit, returnToList = false) {
  const modal = byId("confirmBox");
  byId("confirmTitle").textContent = title;
  byId("detail").replaceChildren(...content);
  // Swap dialogs instead of piling a second modal over a scrollable form.
  const previous = document.querySelector("dialog:modal");
  const scroll = previous?.scrollTop;
  const active = document.activeElement;
  previous?.close();
  function finish(restore) {
    modal.close();
    if (restore && previous) {
      previous.showModal();
      previous.scrollTop = scroll;
      active?.focus({ preventScroll: true });
    }
  }
  modal.oncancel = (e) => {
    e.preventDefault();
    finish(true);
  };
  byId("cancel").onclick = () => finish(true);
  byId("confirm").textContent = button;
  byId("confirm").onclick = () => {
    try {
      if (commit() !== false) finish(returnToList);
    } catch (err) {
      let error = modal.querySelector(".formError");
      if (!error) {
        error = node("p", "", "warn formError");
        byId("detail").append(error);
      }
      error.textContent = err.message;
      error.scrollIntoView({ block: "nearest" });
    }
  };
  modal.showModal();
  modal.scrollTop = 0;
}
function decimal(v) {
  return String(Number(v.toFixed(8)));
}
function delta(from, to) {
  return (to > from ? "+" : "") + decimal(to - from);
}
function comparison(rows) {
  const table = node("table", "");
  for (const [i, values] of [["对比项", "当前", "拟修改"], ...rows].entries()) {
    const tr = node("tr", "", i && values[1] !== values[2] ? "changed" : "");
    if (i && !tr.className) tr.className = values[3] ? "required" : "unchanged";
    for (const text of values.slice(0, 3))
      tr.append(node(i ? "td" : "th", text));
    table.append(tr);
  }
  table.classList.toggle("same", !table.querySelector(".changed,.required"));
  return table;
}
function withFit(fit) {
  return { ...plan, fits: { ...plan.fits, [plan.airframe]: { ...fit } } };
}
function fitChanges(a, fit) {
  return a.frame.slots
    .filter((s) => a.fit[s.id] !== fit[s.id])
    .map(({ id, name }) => {
      const before = a.library[a.fit[id]],
        after = a.library[fit[id]];
      return {
        id,
        name,
        before,
        after,
        action: !after ? "拆卸" : before ? "替换" : "安装",
      };
    });
}
function operation(action, ids, text) {
  const line = node("div", "", "operation");
  line.append(node("span", action, action.endsWith("拆卸") ? "warn" : "muted"));
  const seats = node("span", "", "seats");
  for (const id of ids) seats.append(node("b", id));
  line.append(seats);
  if (text) line.append(node("span", text));
  return line;
}
function reviewFit(fit) {
  const old = analysis,
    next = withFit(fit),
    after = Lab.evaluate(next);
  const slots = fitChanges(old, fit);
  if (!slots.length) return;
  const resources = (a, k, unit) => {
    const left = a.frame[k] - a[k];
    return (
      decimal(a[k]) +
      " " +
      unit +
      "\n" +
      (left < 0 ? "超出 " : "余 ") +
      decimal(Math.abs(left)) +
      " " +
      unit
    );
  };
  const caps = (a) => a.caps.map((k) => Lab.kinds[k]).join("、") || "无";
  const task = (a) =>
    a.issues.length ? "未达标 · " + a.issues.length + " 项" : "达标";
  const toggle = node("button", "显示全部");
  toggle.id = "allRows";
  toggle.setAttribute("aria-pressed", "false");
  const heading = node(
    "h3",
    old.env.name +
      "　" +
      (!old.issues.length && !after.issues.length
        ? "仍达标"
        : task(old) + " → " + task(after)),
    after.issues.length ? "warn" : "ok",
  );
  heading.append(toggle);
  const body = [heading];
  const panels = [];
  for (const { id, name, before: a, after: b, action } of slots) {
    body.push(
      operation(
        b ? action : "待拆卸",
        [id],
        (a?.name || "空位") + " → " + (b?.name || "空位"),
      ),
    );
    const rows = [
      ["类别", Lab.kinds[a?.kind] || "—", Lab.kinds[b?.kind] || "—"],
    ];
    for (const [key, [label]] of Object.entries({
      ...Lab.fields,
      ...Lab.special[a?.kind],
      ...Lab.special[b?.kind],
    })) {
      if (!a?.[key] && !b?.[key] && ["range", "fov"].includes(key)) continue;
      rows.push([label, a?.[key] ?? "—", b?.[key] ?? "—"]);
    }
    const table = comparison(rows);
    const unchanged = table.classList.contains("same");
    const panel = node("div", "", "deviceDiff" + (unchanged ? " same" : ""));
    panel.append(node("strong", id + " · " + name + "参数"), table);
    // Single-sided changes already identify the device above the budget.
    if (!a || !b) {
      panel.classList.add("same", "singleSide");
      const col = a ? 2 : 1;
      for (const row of table.rows) row.deleteCell(col);
      table.rows[0].cells[1].textContent = a ? "拆卸前" : "安装后";
    }
    if (unchanged)
      body.push(node("p", id + " 位仅型号变化，参数一致。", "muted"));
    panels.push(panel);
  }
  const totals = comparison([
    [
      "载荷",
      resources(old, "kg", "kg"),
      resources(after, "kg", "kg"),
      after.kg > after.frame.kg,
    ],
    [
      "功耗",
      resources(old, "watts", "W"),
      resources(after, "watts", "W"),
      after.watts > after.frame.watts,
    ],
    ["可用能力", caps(old), caps(after)],
  ]);
  body.push(totals);
  toggle.onclick = () => {
    const all = toggle.getAttribute("aria-pressed") !== "true";
    toggle.setAttribute("aria-pressed", String(all));
    toggle.textContent = all ? "仅看变更" : "显示全部";
    for (const el of [totals, ...panels]) el.classList.toggle("showAll", all);
  };
  const changes = (before, now) => now.filter((v) => !before.includes(v));
  for (const [title, list, cls] of [
    ["新增能力", changes(old.caps, after.caps).map((k) => Lab.kinds[k]), "ok"],
    [
      "失去能力",
      changes(after.caps, old.caps).map((k) => Lab.kinds[k]),
      "warn",
    ],
    ["新增告警", changes(old.issues, after.issues), "warn"],
    ["解决告警", changes(after.issues, old.issues), "ok"],
    ["仍需处理", after.issues.filter((s) => old.issues.includes(s)), "warn"],
  ])
    if (list.length) {
      const line = node("div", "", "outcome " + cls);
      line.append(
        node("strong", title),
        node("span", list.join(title.includes("能力") ? "、" : "\n")),
      );
      body.push(line);
    }
  body.push(...panels);
  if (after.issues.length)
    body.splice(1, 0, node("p", "仅作试装，任务未达标。", "warn"));
  confirmAction(
    "核对装配变更 · " + old.frame.name,
    body,
    after.issues.length ? "确认试装" : "确认应用",
    () => {
      byId("planBox").close();
      if (plan.faults) {
        next.faults = { ...plan.faults };
        for (const s of slots) delete next.faults[s.id];
        if (!Object.keys(next.faults).length) delete next.faults;
      }
      if (plan.gimbal) {
        const channels = plan.gimbal.channels.filter((id) =>
          after.items.some((i) => i.slot.id === id && Lab.canPan(i)),
        );
        if (channels.length) next.gimbal = { ...plan.gimbal, channels };
        else delete next.gimbal;
      }
      plan = next;
      selected = slots[0].id;
      update("已更新 " + slots.length + " 个安装位，仅修改草稿");
    },
  );
}
function recommendations() {
  const a = analysis;
  const { best, status, reasons } = findPlans(plan, Lab);
  const panel = byId("suggest");
  panel.replaceChildren();
  const key = byId("strategy").value;
  const option = best[key];
  for (const id of ["feasible", "status"]) {
    byId(id).textContent = status;
    byId(id).className = a.issues.length ? "warn" : "ok";
  }
  byId("openPlan").textContent = !option
    ? "查看无解原因"
    : a.issues.length
      ? "查看调整方案"
      : "查看方案";
  byId("openPlan").classList.toggle("primary", !!a.issues.length);
  byId("solutions").hidden = !option;
  const summary = byId("bestPlan");
  summary.replaceChildren();
  if (!option) {
    for (const reason of reasons) panel.append(node("p", reason, "warn"));
    panel.append(node("p", "请切换机型，或在兼容位自定义型号。", "muted"));
    return;
  }
  const result = Lab.evaluate(withFit(option.fit));
  if (result.issues.length) throw Error("整机候选未通过复核");
  const apply = byId("propose");
  apply.hidden = !option.changes;
  apply.onclick = () => reviewFit(option.fit);
  if (!option.changes) {
    summary.replaceChildren(node("p", "无需改装", "ok"));
    return;
  }
  const totals = node("div", "", "planTotals");
  totals.append(
    node("strong", option.changes + " 处变更", "ok"),
    metric("调整后载荷", result.kg + " kg"),
    metric("功耗", result.watts + " W"),
  );
  summary.append(totals);
  const changes = fitChanges(a, option.fit);
  for (const action of ["拆卸", "替换", "安装"]) {
    const group = changes.filter((c) => c.action === action);
    if (!group.length) continue;
    if (action === "拆卸")
      summary.append(
        operation(
          action,
          group.map((c) => c.id),
        ),
      );
    else
      for (const { id, after } of group)
        summary.append(operation(action, [id], after.name));
  }
  const trials = node("details", "");
  trials.append(node("summary", "单项试算"));
  panel.append(trials);
  for (const { id, action, before, after } of changes) {
    const one = { ...a.fit, [id]: option.fit[id] };
    const outcome = Lab.evaluate(withFit(one));
    const btn = node("button", "");
    const cost = node("span", "", "cost");
    cost.append(
      metric("载荷", delta(a.kg, outcome.kg) + " kg"),
      metric("功耗", delta(a.watts, outcome.watts) + " W"),
    );
    btn.append(
      operation(action, [id], (after || before).name),
      cost,
      node(
        "small",
        outcome.issues.length
          ? "单改未达标\n" + outcome.issues.join("\n")
          : "单改后达标",
        outcome.issues.length ? "warn" : "ok",
      ),
    );
    btn.onclick = () => reviewFit(one);
    trials.append(btn);
  }
}
