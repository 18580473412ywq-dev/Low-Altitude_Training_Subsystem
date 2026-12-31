// Named snapshots never change through autosave. A separate draft restores
// the current working copy, including unsaved fits and new device models.
function schemes() {
  const key = "02.sensors.plans.3",
    draftKey = key + ".draft",
    legacy = "02.sensors.scheme.1";
  let active = null,
    baseline = "",
    records = [],
    ready = false,
    available = true;
  function read() {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(data)) throw Error("无法打开方案库");
    return data;
  }
  function store(list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch {
      throw Error("无法写入本地方案库，请导出 JSON。");
    }
    records = list;
  }
  function summary() {
    const saved = records.find((p) => p.id === active);
    const text =
      (saved?.name || "未命名草稿") +
      (baseline !== JSON.stringify(plan) ? " · 已修改" : "");
    byId("scheme").textContent = available ? text : "仅内存 · 请导出 JSON";
    byId("scheme").title = text;
  }
  function remember() {
    if (!ready) return;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({ active, document: Lab.pack(plan) }),
      );
      available = true;
    } catch {
      available = false;
    }
    summary();
  }
  function start() {
    baseline = JSON.stringify(plan);
    let message = "";
    try {
      records = read();
      if (localStorage.getItem(key) === null && localStorage.getItem(legacy)) {
        const migrated = Lab.pack(
          Lab.load(JSON.parse(localStorage.getItem(legacy))),
        );
        store([{ name: "旧版方案", id: "legacy", document: migrated }]);
        message = "已迁移旧版方案，原存档保留";
      }
      const draft = JSON.parse(localStorage.getItem(draftKey));
      const saved = records.find(
        (r) => r.id === (draft ? draft.active : "legacy"),
      );
      if (saved) {
        active = saved.id;
        baseline = JSON.stringify(Lab.load(saved.document));
      }
      if (draft || saved) {
        plan = Lab.load((draft || saved).document);
        selected = Lab.frameOf(plan).slots[0].id;
        if (!message) message = "已恢复上次编辑草稿";
      }
    } catch {
      message = "本地存储不可用或数据异常，请检查方案库或导入 JSON。";
      available = false;
    }
    ready = true;
    if (message) show(message, !available);
  }
  function schemeContext(state) {
    const context = node("span", "", "savedContext");
    context.append(
      metric("机型", Lab.frameOf(state).name),
      metric("场景", Lab.environment(state).name),
    );
    return context;
  }
  function save(asCopy = false, renaming = null) {
    const current =
      renaming || (!asCopy && records.find((r) => r.id === active));
    const name = node("input", "");
    name.id = "schemeName";
    name.maxLength = 32;
    name.placeholder = "输入方案名称";
    name.value = current?.name || "";
    name.disabled = !!current && !renaming;
    const title = renaming
      ? "重命名方案"
      : current
        ? "确认覆盖已存方案"
        : "另存为新方案";
    const hint =
      current && !renaming
        ? "将覆盖「" + current.name + "」。保留原版请用「另存为」。"
        : "名称需唯一，最多 32 个字符。";
    confirmAction(
      title,
      [node("p", hint, current && !renaming ? "warn" : "muted"), name],
      renaming ? "确认改名" : current ? "确认覆盖" : "保存新方案",
      () => {
        const value = name.value.trim();
        if (!value) throw Error("请输入名称");
        const list = read();
        if (
          list.some(
            (r) =>
              r.id !== current?.id &&
              r.name.toLowerCase() === value.toLowerCase(),
          )
        )
          throw Error("名称已存在，请另取名称");
        const id = current?.id || crypto.randomUUID();
        const record = {
          id,
          name: value,
          document: renaming ? current.document : Lab.pack(plan),
        };
        if (current) {
          const i = list.findIndex((r) => r.id === id);
          if (i < 0 || JSON.stringify(list[i]) !== JSON.stringify(current))
            throw Error("原存档已变化，请重新打开方案库");
          list[i] = record;
        } else list.push(record);
        store(list);
        if (renaming) {
          displayList();
          summary();
        } else {
          active = id;
          baseline = JSON.stringify(plan);
          remember();
        }
        show((renaming ? "已改名 · " : "已保存 · ") + value);
      },
      !!renaming,
    );
    if (!name.disabled) {
      name.focus();
      name.select();
    }
  }
  function replace(state, action, id = null) {
    confirmAction(
      action,
      [
        node("p", "将替换当前草稿，未保存的变更会丢失。", "warn"),
        schemeContext(state),
      ],
      "确认" + (id ? "重载" : "替换"),
      () => {
        active = id;
        baseline = JSON.stringify(state);
        byId("libraryBox").close();
        apply(state, action + " · 已完成");
      },
    );
  }
  function displayList() {
    const list = byId("libraryList");
    list.replaceChildren();
    if (!records.length)
      list.append(node("p", "还没有命名方案。请先保存当前草稿。"));
    for (const item of records) {
      const row = node("div", "", "saved");
      const title = node(
        "div",
        item.name + (item.id === active ? " · 当前" : ""),
        item.id === active ? "ok" : "",
      );
      const load = node("button", "重载"),
        rename = node("button", "改名"),
        remove = node("button", "删除", "warn");
      try {
        title.append(schemeContext(Lab.load(item.document)));
      } catch {
        title.append(node("small", "记录无效"));
        load.disabled = true;
      }
      load.onclick = () =>
        replace(Lab.load(item.document), "重载「" + item.name + "」", item.id);
      rename.onclick = () => save(false, item);
      remove.onclick = () =>
        confirmAction(
          "删除「" + item.name + "」",
          [node("p", "删除后无法恢复此本地存档。当前编辑草稿会保留。", "warn")],
          "确认删除",
          () => {
            const fresh = read();
            if (
              JSON.stringify(fresh.find((r) => r.id === item.id)) !==
              JSON.stringify(item)
            )
              throw Error("存档已变化，请重新打开方案库");
            store(fresh.filter((r) => r.id !== item.id));
            if (active === item.id) active = null;
            remember();
            displayList();
          },
          true,
        );
      row.append(title, load, rename, remove);
      list.append(row);
    }
  }
  byId("manage").onclick = () => {
    try {
      records = read();
      displayList();
      byId("libraryBox").showModal();
    } catch {
      show("无法打开本地方案库，请导出 JSON", true);
    }
  };
  byId("closeLibrary").onclick = () => byId("libraryBox").close();
  byId("save").onclick = () => save();
  byId("saveAs").onclick = () => save(true);
  return { start, remember, replace };
}
