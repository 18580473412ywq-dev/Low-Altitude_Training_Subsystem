// Each model owns a draft and named snapshots. Never serialize Three.js objects or proofs.
(() => {
  const { $, copy } = Lab;
  const prefix = "04.design.v1:" + location.pathname + ":";
  const records = new Map();
  const pick = $("planPick"), status = $("saveState"), dialog = $("planDialog");
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const labelOK = (v) =>
    typeof v === "string" && v.length <= 32 && v && !/[\x00-\x1f]/.test(v) && v === v.trim();
  let record, changing = false, editing, timer;
  const active = () => record.data.plans.find((p) => p.name === record.data.active);
  const baseline = () => Lab.params(Lab.base);
  const dirty = () => !same(record.data.draft, active()?.design || baseline());
  const name = () => (record.data.active || "未命名草稿") + (dirty() ? " · 已改" : "");

  // Imported limits must agree with the installed geometry before replacing the visible aircraft.
  function verified(raw) {
    const d = Lab.check(copy(raw));
    const m = buildAirframe(d.id, d);
    try {
      if (["length", "span"].some((k) => d.frame[k] !== m.structure.state[k]))
        throw Error("结构限位与设计不符");
    } finally {
      releaseAirframe(m);
    }
    return d;
  }
  function read(id) {
    if (records.has(id)) return records.get(id);
    const r = { id, key: prefix + id, data: { version: 1, active: null, draft: null, plans: [] } };
    records.set(id, r);
    try {
      r.raw = localStorage.getItem(r.key);
    } catch {
      r.block = "无法读取本地存储";
      return r;
    }
    if (r.raw === null) return r;
    try {
      const data = JSON.parse(r.raw);
      if (data.version !== 1 || !Array.isArray(data.plans) || data.draft?.id !== id ||
          !data.draft.requested) throw Error();
      const names = new Set();
      for (const p of data.plans) {
        if (!labelOK(p.name) || names.has(p.name) || p.design?.id !== id || !p.design.requested)
          throw Error();
        names.add(p.name);
        Lab.check(p.design);
      }
      if (data.active !== null && !names.has(data.active)) throw Error();
      verified(data.draft);
      r.data = data;
    } catch {
      // Preserve the original bytes. A damaged record must never trigger a stock autosave.
      r.block = "草稿或方案损坏，原记录已保留";
    }
    return r;
  }
  function showState() {
    const reason = record.block || record.error;
    status.classList.toggle("failed", !!reason);
    status.title = reason
      ? reason + "。当前编辑仍可用，请在设计指标或参数实验中导出 JSON。"
      : "仅保存到本浏览器当前路径，换设备或目录请先导出 JSON。";
    status.textContent = reason
      ? "未保存 · " + reason.split("，")[0] + "，请导出 JSON"
      : editing && editing.key !== Lab.key ? "编辑中" : record.pending ? "保存中…" : "已自动保存";
  }
  function options() {
    const a = active();
    pick.replaceChildren(new Option("未命名草稿", ""));
    pick.options[0].disabled = true;
    for (const p of record.data.plans) pick.add(new Option(p.name, p.name));
    pick.value = record.data.active || "";
    pick.selectedOptions[0].text = pick.title = name();
    $("planManage").disabled = !a;
    $("planSave").disabled = !!a && !dirty() && !record.error;
    $("planSave").title = a ? "更新已命名方案" : "将当前草稿保存为方案";
    if (!$("lab").hidden) $("labId").title = $("labId").textContent = record.id + "   /   " + name();
    showState();
  }
  function flush() {
    clearTimeout(timer);
    if (!record || changing || !record.pending) return;
    if (!record.block) {
      try {
        const value = JSON.stringify(record.data);
        if (localStorage.getItem(record.key) !== record.raw) {
          record.block = "其他页面已修改本机型";
        } else {
          localStorage.setItem(record.key, value);
          record.raw = value;
          localStorage.setItem(prefix + "last", record.id);
          record.pending = false;
          record.error = "";
        }
      } catch (e) {
        record.error = e.name === "QuotaExceededError" ? "空间不足" : "存储不可用";
      }
    }
    showState();
  }
  function save(now) {
    record.pending = true;
    options();
    if (now) return flush();
    clearTimeout(timer);
    timer = setTimeout(flush, 200);
  }
  function changed() {
    if (changing || !record) return;
    if (editing) return showState();
    if (!same(record.data.draft, Lab.params())) {
      record.data.draft = copy(Lab.params());
      save(false);
    }
  }
  // Live previews are reversible. Do not commit a transient value while the user types.
  document.addEventListener("input", (e) => {
    if (!editing && e.target.matches(".field input, .valueRow input[type=number], #solverRef"))
      editing = { element: e.target, key: Lab.key, proof: Lab.proof };
  }, true);
  function finish(e) {
    if (editing?.element !== e.target) return;
    editing = null;
    changed();
    if (!$("lab").hidden) Lab.status();
    showState();
  }
  document.addEventListener("focusout", finish);
  document.addEventListener("change", (e) => {
    if (e.target.matches("input[type=range]")) finish(e);
  });
  function leave() {
    if (editing) {
      editing.element.blur();
      if (editing) finish({ target: editing.element });
    }
    flush();
  }
  window.addEventListener("pagehide", leave);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) leave();
  });

  function install(item, design, nextName) {
    leave();
    changing = true;
    try {
      const next = read(item.id);
      const d = design || next.data.draft;
      if (d) Lab.apply(d);
      else if (item.id !== Lab.design.id) selectModel(item);
      record = next;
      if (nextName !== undefined) record.data.active = nextName;
      record.data.draft = copy(Lab.params());
      Lab.proof = null;
    } finally {
      changing = false;
    }
    save(true);
  }
  const select = (item) => install(item);
  function importDesign(raw) {
    const d = verified(raw);
    install(fleet.find((f) => f.id === d.id), d, null);
  }
  function ask(title, note, action, initial, confirm = "确认") {
    const input = $("planName"), manager = !action;
    $("planTitle").textContent = title;
    $("planNote").textContent = note;
    $("planError").textContent = "";
    $("planConfirm").hidden = manager;
    $("planConfirm").textContent = confirm;
    $("planOptions").hidden = !manager;
    input.hidden = initial === undefined;
    input.value = initial || "";
    $("planForm").onsubmit = (e) => {
      e.preventDefault();
      if (!action) return;
      try {
        const value = input.value.trim();
        if (!input.hidden) {
          if (!labelOK(value)) throw Error("请输入 1 至 32 字的方案名称");
          if (record.data.plans.some((p) => p.name === value)) throw Error("本机型已有同名方案");
        }
        action(value);
        dialog.close();
      } catch (error) {
        $("planError").textContent = error.message;
      }
    };
    if (!dialog.open) dialog.showModal();
    if (!input.hidden) {
      input.focus();
      input.select();
    } else (manager ? $("planReload") : $("planCancel")).focus();
  }
  $("planCancel").onclick = () => dialog.close();
  function loadPlan(p) {
    const run = () => {
      install(fleet.find((v) => v.id === record.id), verified(p.design), p.name);
      if (Lab.page === "experiment") Lab.open("experiment");
    };
    if (dirty()) ask("切换方案", "用「" + p.name + "」替换当前草稿？未另存的修改将丢失。", run);
    else {
      try {
        run();
        dialog.close();
      } catch (e) {
        record.block = "方案数据损坏";
        showState();
      }
    }
  }
  pick.onchange = () => {
    const p = record.data.plans.find((v) => v.name === pick.value);
    pick.value = record.data.active || "";
    if (p && p !== active()) loadPlan(p);
  };
  $("planManage").onclick = () => ask("管理方案", "「" + active().name + "」的已存版本。复制不包含之后的草稿改动。");
  $("planReload").onclick = () => loadPlan(active());
  $("planSaveAs").onclick = () => ask("另存方案", "保存当前设计和工况。之后的修改只更新草稿。", (value) => {
    record.data.plans.push({ name: value, design: copy(record.data.draft) });
    record.data.active = value;
    save(true);
  }, "", "保存");
  $("planSave").onclick = () => {
    const p = active();
    if (!p) return $("planSaveAs").click();
    ask("保存方案", "确认用当前草稿覆盖「" + p.name + "」的已存版本？", () => {
      p.design = copy(record.data.draft);
      save(true);
    }, undefined, "确认覆盖");
  };
  $("planCopy").onclick = () => {
    const p = active();
    ask("复制方案", "复制「" + p.name + "」的已存版本，当前草稿不变。", (value) => {
      record.data.plans.push({ name: value, design: copy(p.design) });
      save(true);
    }, p.name.slice(0, 27) + " 副本");
  };
  $("planRename").onclick = () => {
    const p = active();
    ask("方案改名", "保留原有参数和当前修改。", (value) => {
      p.name = record.data.active = value;
      save(true);
    }, p.name);
  };
  $("planDelete").onclick = () => {
    const p = active();
    ask("删除方案", "删除「" + p.name + "」的已存版本？当前设计将保留为未命名草稿。", () => {
      record.data.plans.splice(record.data.plans.indexOf(p), 1);
      record.data.active = null;
      save(true);
    }, undefined, "确认删除");
  };
  function reset() {
    const run = () => {
      install(fleet.find((v) => v.id === record.id), baseline(), null);
      Lab.open(Lab.page === "experiment" ? "experiment" : "fleet");
    };
    if (!same(record.data.draft, baseline()))
      ask("恢复基准", "重置本机型的结构、逐桨参数和工况？未另存的修改将丢失，命名方案和其他机型不受影响。", run, undefined, "恢复基准");
    else run();
  }
  $("baseline").onclick = reset;
  Lab.drafts = {
    select, reset, importDesign, changed, flush, leave, name,
    installing: () => changing,
    previewProof: (key) => editing?.key === key && editing.proof,
  };
  let id;
  try { id = localStorage.getItem(prefix + "last"); } catch { /* read() reports the error. */ }
  select(fleet.find((item) => item.id === id) || fleet[0]);
})();
