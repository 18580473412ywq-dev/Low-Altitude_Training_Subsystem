// Isolated fit and geometry preview. Only a confirmed change enters the draft.
(() => {
  const $ = byId,
    box = $("airBox"),
    stage = $("stage"),
    home = stage.parentElement;
  let frame, active, custom, original, removed;
  let mountedDevice;
  const trials = new Map();
  function refreshCoverage(xyz) {
    mountCoverage(
      xyz ? { ...slot(), xyz } : slot(),
      mountedDevice,
      analysis.env,
      plan.scenario === "fire",
    );
  }
  const rad = Math.PI / 180;
  const names = ["mountX", "mountY", "mountZ"];
  const number = (parent, id, label, min, max, step) => {
    const row = node("label", label),
      input = node("input", "");
    Object.assign(input, {
      type: "number",
      required: true,
      min,
      max,
      step: "any",
      id,
      title: min + " 至 " + max,
    });
    row.append(input);
    $(parent).append(row);
    // Arrow keys use metre and angle increments without restricting typed precision.
    input.addEventListener("keydown", (e) => {
      if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      input.value = +Math.max(
        +input.min,
        Math.min(
          +input.max,
          +input.value +
            (e.key === "ArrowUp" ? 1 : -1) * +(input.dataset.delta || step),
        ),
      ).toFixed(4);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  ["X 右 m", "Y 上 m", "Z 后 m"].forEach((label, i) =>
    number("coordinates", names[i], label, -12, 12, 0.05),
  );
  number("direction", "mountYaw", "右偏 °", -180, 180, 1);
  number("direction", "mountPitch", "仰角 °", -89, 89, 1);
  function tab(mount) {
    gizmo.show(mount);
    $("airProfile").hidden = mount;
    $("airMount").hidden = !mount;
    $("airTab").setAttribute("aria-pressed", !mount);
    $("slotTab").setAttribute("aria-pressed", mount);
  }
  $("airTab").onclick = () => tab(false);
  $("slotTab").onclick = () => tab(true);
  $("airHome").onclick = studioView.reset;
  const slot = () => frame?.slots.find((s) => s.id === active);
  const error = (t) => ($("airError").textContent = t);
  function types() {
    const s = slot();
    $("direction").hidden = !!s.internal;
    $("compatibleTypes").replaceChildren(
      ...Object.entries(Lab.kinds)
        .filter(([k]) => (k === "inertial") === !!s.internal)
        .map(([k, title]) => {
          const row = node("label", title),
            check = node("input", "");
          Object.assign(check, {
            type: "checkbox",
            value: k,
            checked: s.accept.includes(k),
            id: "accept-" + k,
            disabled: !!s.internal,
          });
          row.prepend(check);
          return row;
        }),
    );
  }
  function readSlot() {
    const s = slot();
    s.name = $("mountName").value;
    if (names.every((k) => $(k).validity.valid))
      s.xyz = names.map((k) => +$(k).value);
    const internal = $("mountType").value === "in";
    if (internal !== !!s.internal) {
      if (internal) {
        s.internal = true;
        delete s.axis;
        s.accept = ["inertial"];
      } else {
        delete s.internal;
        s.axis = [0, 0, -1];
        s.accept = ["rgb"];
        $("mountYaw").value = 0;
        $("mountPitch").value = 0;
      }
      types();
    }
    s.accept = [...$("compatibleTypes").querySelectorAll(":checked")].map(
      (el) => el.value,
    );
  }
  function readDirection() {
    if (slot().internal || $("direction").querySelector(":invalid")) return;
    const yaw = +$("mountYaw").value * rad,
      pitch = +$("mountPitch").value * rad;
    slot().axis = [
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    ];
  }
  function fitted() {
    return Object.fromEntries(
      frame.slots.map((s) => {
        const key = original[s.id];
        return [
          s.id,
          key &&
          !removed.has(s.id) &&
          s.accept.includes(analysis.library[key]?.kind)
            ? key
            : null,
        ];
      }),
    );
  }
  function impact() {
    const fit = fitted();
    const lost = Object.entries(original)
      .filter(([k, v]) => v && !fit[k])
      .map(([k, v]) => k + " · " + analysis.library[v].name);
    const temp = {
      ...plan,
      airframe: "draft",
      frames: { draft: frame },
      fits: { draft: fit },
    };
    const a = Lab.evaluate(temp);
    return { fit, lost, a };
  }
  function draw() {
    const { a, lost } = impact();

    const s = slot(),
      d = a.library[a.fit[active]];
    const trial = $("trial");
    trial.hidden = !!d || !!s.internal;
    const options = Object.entries(a.library).filter(([, v]) =>
      s.accept.includes(v.kind),
    );
    trial.replaceChildren(
      new Option("选设备试看", ""),
      ...options.map(([key, v]) => new Option("临时 · " + v.name, key)),
    );
    if (!trial.hidden && options.some(([id]) => id === trials.get(active)))
      trial.value = trials.get(active);
    const preview = trial.value;
    $("mountSummary").textContent =
      (s.name.trim() || "未命名") + " · " + (s.internal ? "内置" : "外置");
    mountedDevice = d || a.library[preview];
    studioView.update(
      preview ? { ...a, fit: { ...a.fit, [active]: preview } } : a,
      active,
    );
    refreshCoverage();
    $("airStats").replaceChildren(
      node(
        "strong",
        active + " 位 · " + (d?.name || (s.internal ? "内部空位" : "外部空位")),
      ),
      metric("载荷", a.kg + " kg"),
      metric("功耗", a.watts + " W"),
    );
    const status = $("airStatus");
    status.className = lost.length || a.issues.length ? "warn" : "ok";
    status.textContent = lost.length
      ? "将移除 " + lost.length + " 台设备"
      : a.issues.length
        ? a.issues[0]
        : "装配规格达标";
    status.title = [...lost, ...a.issues].join("\n");
  }
  function validSlot() {
    const invalid = $("airMount").querySelector(":invalid");
    if (invalid || !slot().name.trim() || !slot().accept.length) {
      tab(true);
      if (invalid?.closest("#precision")) $("precision").open = true;
      if (
        invalid?.closest("#mountProps") ||
        !slot().name.trim() ||
        !slot().accept.length
      )
        $("mountProps").open = true;
      invalid?.reportValidity();
      error("请填写有效名称、坐标和方向，至少勾选一种设备。");
      return false;
    }
    return true;
  }
  function pick(id) {
    if (!validSlot()) return;
    tab(true);
    populate(id);
  }
  function populate(id) {
    active = id;
    $("coverageInfo").open = false;
    error("");
    const s = slot(),
      limit = Lab.templateOf(frame).span;
    $("slotPicker").replaceChildren(
      ...frame.slots.map((v) => {
        const b = node("button", v.id);
        b.setAttribute("aria-pressed", v.id === id);
        b.title = v.name;
        b.onclick = () => pick(v.id);
        return b;
      }),
    );
    $("mountName").value = s.name;
    $("mountType").value = s.internal ? "in" : "out";
    names.forEach((k, i) =>
      Object.assign($(k), {
        min: -limit,
        max: limit,
        title: -limit + " 至 " + limit + " m",
        value: s.xyz[i],
      }),
    );
    for (const id of names)
      $(id).dataset.delta = frame.base === "UAV-01" ? "0.0005" : "0.05";
    const [x, y, z] = s.axis || [0, 0, -1];
    $("mountYaw").value = +(Math.atan2(x, -z) / rad).toFixed(2);
    $("mountPitch").value = +(Math.atan2(y, Math.hypot(x, z)) / rad).toFixed(2);
    types();
    $("removeMount").textContent = "移除 " + active + " 位";
    $("removeMount").disabled = frame.slots.length <= 1;
    $("addMount").disabled = frame.slots.length >= 6;
    draw();
  }
  $("airSide").oninput = (e) => {
    error("");
    if ($("airProfile").contains(e.target)) {
      frame.name = $("airName").value;
      frame.kg = +$("airKg").value;
      frame.watts = +$("airWatts").value;
    } else {
      checkpoint(["text", "number"].includes(e.target.type) ? e.target : null);
      readSlot();
      if ($("direction").contains(e.target)) readDirection();
    }
    draw();
  };
  const history = [];
  let lastField = null;
  $("airSide").addEventListener("focusout", () => (lastField = null));
  function checkpoint(input = null) {
    if (input && lastField === input) return;
    lastField = input;
    history.push(structuredClone({ slots: frame.slots, active, removed }));
    if (history.length > 40) history.shift();
    $("undoMount").disabled = false;
  }
  function revert() {
    const previous = history.pop();
    if (!previous) return;
    frame.slots = previous.slots;
    removed = previous.removed;
    lastField = null;
    $("undoMount").disabled = !history.length;
    gizmo.select("orbit");
    populate(previous.active);
  }
  function adjust(id, value) {
    $(id).value = value;
    if (names.includes(id)) slot().xyz = names.map((k) => +$(k).value);
    else readDirection();
    studioView.pose(slot());
    refreshCoverage();
  }
  function place(xyz) {
    if (frame.slots.length >= 6 || !validSlot()) return false;
    checkpoint();
    const id = [..."ABCDEF"].find((k) => !frame.slots.some((s) => s.id === k));
    const scale = Lab.templateOf(frame).scale;
    frame.slots.push({
      id,
      name: "扩展位 " + id,
      xyz: xyz || [
        +(scale * (frame.slots.length % 2 ? -1 : 1) * 1.6).toFixed(3),
        +(-scale * 0.65).toFixed(3),
        -scale,
      ],
      axis: [0, -0.15, -1],
      accept: ["rgb", "laser"],
    });
    populate(id);
    return true;
  }
  const gizmo = mountTools({
    slot,
    valid: validSlot,
    refreshCoverage,
    checkpoint,
    revert,
    adjust,
    place,
    relocate(xyz) {
      if (!validSlot()) return false;
      checkpoint();
      slot().xyz = xyz;
      populate(active);
      return true;
    },
  });
  $("trial").oninput = (e) => {
    e.stopPropagation();
    trials.set(active, e.target.value);
    draw();
  };
  $("autoMount").onclick = () => {
    if (place()) gizmo.select("move");
  };
  $("undoMount").onclick = revert;
  box.addEventListener("keydown", (e) => {
    if (
      !$("airMount").hidden &&
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "z" &&
      !e.target.matches("input,select,textarea")
    ) {
      e.preventDefault();
      revert();
    }
  });
  $("removeMount").onclick = () => {
    if (frame.slots.length <= 1) return;
    checkpoint();
    gizmo.select("orbit");
    trials.delete(active);
    removed.add(active);
    frame.slots = frame.slots.filter((s) => s.id !== active);
    populate(frame.slots[0].id);
  };
  function freeName(name) {
    const names = Object.values(Lab.frames(plan)).map((f) => f.name);
    let n = 1;
    while (names.includes(name.slice(0, 18) + " 改 " + n)) n++;
    return name.slice(0, 18) + " 改 " + n;
  }
  $("editAir").onclick = () => {
    custom = !!plan.frames?.[plan.airframe];
    const base = custom ? plan.frames[plan.airframe].base : plan.airframe;
    frame = Lab.validateFrame({
      ...analysis.frame,
      base,
    });
    if (!custom) frame.name = freeName(frame.name);
    original = { ...analysis.fit };
    trials.clear();
    removed = new Set();
    history.length = 0;
    lastField = null;
    active = selected;
    $("undoMount").disabled = true;
    $("airName").value = frame.name;
    $("airKg").value = frame.kg;
    $("airWatts").value = frame.watts;
    $("templateName").textContent = base === "eve" ? "Eve 模板" : "Kite 模板";
    $("mountProps").open = $("precision").open = false;
    $("airDescription").textContent =
      base === "eve" ? "沿用 Eve 外形与座舱。" : "沿用 Kite 外形，无座舱。";
    $("saveAir").textContent = custom ? "更新机型" : "创建并切换";
    $("dropAir").hidden = $("copyAir").hidden = !custom || !!frame.trials;
    if (frame.trials) {
      $("templateName").textContent = base + " · 04";
      $("airDescription").textContent =
        "安装位和设备限额仅用于感知教学。结构与动力沿用 04 验证记录。";
      $("saveAir").textContent = "应用安装位";
    }
    $("airStage").prepend(stage);
    box.showModal();
    tab(false);
    studioView.edit(pick, gizmo.render);
    populate(selected);
    studioView.reset();
    box.scrollTop = 0;
  };
  function close() {
    gizmo.show(false);
    home.prepend(stage);
    studioView.edit(null);
    studioView.update(analysis, selected);
    box.close();
  }
  box.oncancel = (e) => {
    e.preventDefault();
    if (!gizmo.escape()) close();
  };
  $("cancelAir").onclick = close;
  $("dropAir").onclick = () =>
    confirmAction(
      "删除机型",
      [
        node(
          "p",
          "从草稿移除「" + analysis.frame.name + "」和该机装配，返回原模板。",
          "warn",
        ),
      ],
      "确认删除",
      () => {
        close();
        delete plan.frames[plan.airframe];
        delete plan.fits[plan.airframe];
        if (!Object.keys(plan.frames).length) delete plan.frames;
        delete plan.gimbal;
        delete plan.faults;
        plan.airframe = frame.base;
        selected = Lab.frameOf(plan).slots[0].id;
        update("已返回模板");
      },
    );
  function save(copy) {
    if (copy && frame.trials) return;
    if (!validSlot()) return;
    const invalid = $("airProfile").querySelector(":invalid");
    if (invalid) {
      tab(false);
      invalid.reportValidity();
      return;
    }
    try {
      const data = Lab.validateFrame(frame);
      if (copy && custom && data.name === analysis.frame.name)
        data.name = freeName(data.name);
      if (
        Object.entries(Lab.frames(plan)).some(
          ([k, f]) => f.name === data.name && (copy || k !== plan.airframe),
        )
      )
        throw Error("机型名称已存在");
      if (copy && Object.keys(plan.frames || {}).length >= 20)
        throw Error("当前方案最多保存 20 个自定义机型");
      const { a, lost, fit } = impact(),
        limits = node("div", "", "planTotals"),
        lines = [node("strong", data.name), limits];
      limits.append(
        metric("安装位", data.slots.length + " 个"),
        metric("载荷上限", data.kg + " kg"),
        metric("供电上限", data.watts + " W"),
      );
      lines.push(
        ...coverageWarnings(
          analysis.frame,
          data,
          fit,
          a.library,
          a.env,
          plan.scenario === "fire",
        ),
      );
      for (const name of lost)
        lines.push(node("p", "新配置将移除 " + name, "warn"));
      const channels = [],
        faults = {};
      if (data.trials) {
        for (const id of plan.gimbal?.channels || []) {
          if (a.items.some((item) => item.slot.id === id && Lab.canPan(item)))
            channels.push(id);
          else lines.push(node("p", "将移除 " + id + " 位吊舱通道", "warn"));
        }
        for (const [id, fault] of Object.entries(plan.faults || {})) {
          if (fit[id] && fit[id] === original[id]) faults[id] = fault;
          else lines.push(node("p", "将移除 " + id + " 位故障设置", "warn"));
        }
      }
      for (const issue of a.issues) lines.push(node("p", issue, "warn"));
      if (!a.issues.length) lines.push(node("p", "装配规格达标", "ok"));
      lines.push(
        node(
          "p",
          copy ? "保留现有机型与装配。" : "将更新草稿中的机型和安装记录。",
          "muted",
        ),
      );
      confirmAction(
        copy ? "创建机型" : "核对机型变更",
        lines,
        "确认应用",
        () => {
          let id = plan.airframe;
          if (copy) {
            let stamp = Date.now();
            while (plan.frames?.["frame" + stamp]) stamp++;
            id = "frame" + stamp;
          }
          close();
          plan.frames = { ...plan.frames, [id]: data };
          plan.fits[id] = fit;
          if (channels.length) plan.gimbal = { ...plan.gimbal, channels };
          else delete plan.gimbal;
          if (Object.keys(faults).length) plan.faults = faults;
          else delete plan.faults;
          plan.airframe = id;
          selected = active;
          update("已应用 " + data.name);
        },
      );
    } catch (e) {
      error(e.message);
      if (e.message.includes("名称")) tab(false);
    }
  }
  $("copyAir").onclick = () => save(true);
  $("saveAir").onclick = () => save(!custom);
})();
