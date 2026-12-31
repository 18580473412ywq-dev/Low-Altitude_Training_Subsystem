// Named snapshots never change through autosave. A separate draft restores
// the current working copy, including unsaved fits and new device models.
function schemes() {
  const key = "02.sensors.plans.3",
    legacy = "02.sensors.scheme.1";
  const route = new URLSearchParams(location.hash.slice(1));
  const request = route.get("target") === "02" && route.get("from04");
  const tabKey = key + ".request." + request;
  const prefix = key + ".training.";
  const detached = tabKey + ".replacement";
  const draftStore = () =>
    draftKey === detached ? sessionStorage : localStorage;
  let draftKey = request ? null : key + ".draft";
  // Use the entire normalised design rather than a short hash or a changing popup ID.
  function trainingKey(packet) {
    return (
      prefix +
      packet.model_version +
      "." +
      JSON.stringify(packet.parameters, (_, v) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((k) => [k, v[k]]),
            )
          : v,
      )
    );
  }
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
    if (!draftKey) return summary();
    try {
      draftStore().setItem(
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
      if (request) {
        const pinned = sessionStorage.getItem(tabKey);
        if (pinned === detached || pinned?.startsWith(prefix))
          draftKey = pinned;
      }
      const draft = draftKey && JSON.parse(draftStore().getItem(draftKey));
      const saved = records.find(
        (r) => r.id === (draft ? draft.active : "legacy"),
      );
      if (saved) {
        active = saved.id;
        baseline = JSON.stringify(Lab.load(saved.document));
      }
      if (draft || saved) {
        const restored = Lab.load((draft || saved).document);
        if (
          request &&
          draftKey !== detached &&
          draft &&
          !Object.values(restored.frames || {}).some(
            (f) => f.trials && trainingKey(f.trials) === draftKey,
          )
        )
          throw Error("联调草稿与当前请求不匹配");
        plan = restored;
        selected = Lab.frameOf(plan).slots[0].id;
        if (!message) message = "已恢复上次编辑草稿";
      }
    } catch {
      message = "草稿读取失败，原存档已保留。可在内存编辑、另存或导入 JSON。";
      draftKey = null;
      active = null;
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
        // A different file or named plan opened inside a linked tab is a separate
        // edit. Keep it across refreshes without writing to either original draft.
        const source = state.frames?.[state.airframe]?.trials;
        if (request && (!source || trainingKey(source) !== draftKey)) {
          draftKey = detached;
          try {
            sessionStorage.setItem(tabKey, detached);
          } catch {
            draftKey = null;
            available = false;
          }
        }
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
  function receive(state) {
    const id = state.airframe,
      packet = state.frames[id].trials;
    const slot = trainingKey(packet);
    let raw;
    try {
      raw = localStorage.getItem(slot);
    } catch {
      available = false;
    }
    const draft = raw && JSON.parse(raw);
    if (draft) {
      const restored = Lab.load(draft.document);
      const existing = restored.frames?.[id]?.trials;
      if (!existing || trainingKey(existing) !== slot)
        throw Error("联调草稿已替换，请手动导入并核对");
      verifyRun(existing, packet);
      if (restored.airframe !== id) {
        restored.airframe = id;
        delete restored.gimbal;
        delete restored.faults;
      }
      restored.frames[id].trials = packet;
      state = restored;
    }
    const previous = { plan, active, baseline, selected, draftKey };
    try {
      const saved = records.find((r) => r.id === draft?.active);
      active = saved?.id || null;
      baseline = saved ? JSON.stringify(Lab.load(saved.document)) : "";
      draftKey = slot;
      apply(
        state,
        "已接收 " + id + (draft ? " · 已恢复本机装配" : " · 已重建改装模型"),
      );
      try {
        sessionStorage.setItem(tabKey, slot);
      } catch {
        available = false;
        summary();
      }
      return state;
    } catch (error) {
      ({ plan, active, baseline, selected, draftKey } = previous);
      render();
      throw error;
    }
  }
  return { start, remember, replace, receive };
}
