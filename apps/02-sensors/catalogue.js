// 02 catalogue. All dimensions, environmental ratings and limits are illustrative.
const Lab = (() => {
  const kinds = {
    night: "夜视",
    thermal: "热成像",
    radar: "雷达",
    inertial: "惯导",
    rgb: "可见光",
    laser: "激光测距",
  };
  const airframes = {
    eve: {
      name: "Eve · 载人 eVTOL",
      model: "eve",
      resource: "../01-scene/assets/eve.js",
      ground: -1.82,
      span: 11.7,
      scale: 1,
      kg: 12,
      watts: 190,
      display: "cockpit-mfd",
      slots: [
        {
          id: "A",
          name: "机鼻",
          xyz: [0, -1.09, -4.44],
          axis: [0, -0.12, -1],
          accept: ["night", "thermal", "rgb", "laser"],
          initial: "nv",
        },
        {
          id: "B",
          name: "前腹",
          xyz: [-0.46, -1.52, -2.7],
          axis: [-0.15, -0.205, -1],
          accept: ["thermal", "night", "laser", "rgb"],
          initial: "ir",
        },
        {
          id: "C",
          name: "后腹",
          xyz: [0.55, -1.4, -0.12],
          axis: [0.35, -0.15, -1],
          accept: ["radar"],
          initial: "rd",
        },
        {
          id: "D",
          name: "航电舱",
          xyz: [0, 0.12, -1.3],
          internal: true,
          accept: ["inertial"],
          initial: "imu",
        },
      ],
    },
    kite: {
      name: "Kite · 小型无人机",
      model: "quad",
      resource: "procedural:quad",
      ground: -0.3,
      span: 1.4,
      scale: 0.19,
      kg: 1.6,
      watts: 38,
      display: "editor",
      slots: [
        {
          id: "A",
          name: "机头",
          xyz: [0, -0.04, -0.27],
          axis: [0, -0.25, -1],
          accept: ["night", "thermal", "rgb", "laser"],
          initial: "mini",
        },
        {
          id: "B",
          name: "机腹",
          xyz: [0, -0.16, 0.05],
          axis: [0, -0.6, -1],
          accept: ["radar", "thermal"],
          initial: null,
        },
        {
          id: "C",
          name: "主板",
          internal: true,
          xyz: [0, 0.09, 0.08],
          accept: ["inertial"],
          initial: "micro",
        },
      ],
    },
  };
  // [label with unit, minimum or choices, maximum, default].
  const special = {
    rgb: {
      opticalZoom: ["光学变焦 ×", 1, 8, 1],
      resolution: [
        "分辨率 px",
        ["320×180", "640×360", "1280×720", "1920×1080"],
        null,
        "1280×720",
      ],
      focusM: ["对焦距离 m", 10, 10000, 500],
      ev: ["曝光补偿 EV", -3, 3, 0],
      saturation: ["饱和度 %", 0, 200, 100],
    },
    laser: {
      errorM: ["测距误差 ±m", 0, 100, 0.5],
      biasM: ["固定偏差 m", -50, 50, 0],
    },
    night: {
      resolution: [
        "分辨率 px",
        ["640×480", "1280×720", "1920×1080", "2560×1440"],
        null,
        "1280×720",
      ],
      gainDb: ["增益 dB", 0, 72, 28],
      noisePct: ["噪声 %", 0, 100, 4],
    },
    thermal: {
      targetMin: ["目标下限 °C", -273, 1999, -20],
      targetMax: ["目标上限 °C", -272, 2000, 550],
      errorC: ["测温精度 ±°C", 0.01, 50, 2],
    },
    radar: {
      scanHz: ["扫描频率 Hz", 0.1, 5, 0.4],
      errorM: ["测距误差 ±m", 0, 200, 2],
      alertM: ["告警距离 m", 0, 20000, 300],
    },
    inertial: {
      headingError: ["航向精度 ±°", 0.001, 180, 0.5],
      bias: ["零偏 °/s", -20, 20, 0.01],
      drift: ["漂移 °/h", 0, 360, 1],
    },
  };
  function fov(d) {
    if (d.kind !== "rgb" || !d.opticalZoom || d.opticalZoom === 1) return d.fov;
    return (
      (360 / Math.PI) *
      Math.atan(Math.tan((d.fov * Math.PI) / 360) / d.opticalZoom)
    );
  }
  function stockSnapshot(d) {
    const { opticalZoom, focusM, resolution, ...base } = d;
    return base;
  }
  function upgradeLens(raw) {
    if (raw?.kind !== "rgb") return raw;
    const { opticalZoom, resolution, focusM } = defaults("rgb");
    return { opticalZoom, resolution, focusM, ...raw };
  }
  function defaults(kind, range) {
    const values = Object.fromEntries(
      Object.entries(special[kind]).map(([key, s]) => [key, s[3]]),
    );
    if (kind === "radar") values.alertM = Math.min(values.alertM, range);
    return values;
  }
  function device(name, kind, kg, watts, low, high, range = 0, fov = 0) {
    return {
      name,
      kind,
      kg,
      watts,
      low,
      high,
      range,
      fov,
      ...defaults(kind, range),
    };
  }
  const stock = {
    nv: device("NV-4 微光", "night", 1.8, 22, -25, 75, 650, 62),
    mini: device("NV-S 轻型", "night", 0.38, 9, -15, 55, 320, 70),
    far: device("NV-9 远距", "night", 2.1, 32, -40, 80, 1200, 42),
    ir: device("IR-6 热像", "thermal", 2.6, 39, -20, 50, 800, 48),
    hot: device("IR-X 耐热", "thermal", 3.1, 55, -40, 95, 1100, 54),
    tiny: device("IR-S 轻型", "thermal", 0.65, 17, -30, 80, 520, 44),
    rd: device("R-12 扫描", "radar", 4, 68, -35, 80, 1200, 92),
    wide: device("R-24 远距", "radar", 5.8, 110, -40, 85, 2400, 110),
    short: device("R-S 近距", "radar", 0.82, 19, -25, 70, 600, 84),
    imu: device("IM-2 惯导", "inertial", 0.8, 12, -20, 75),
    ice: device("IM-A 耐寒", "inertial", 0.95, 14, -50, 85),
    color: device("VC-8 彩色", "rgb", 1.2, 19, -20, 65, 950, 68),
    compact: device("VC-S 微型", "rgb", 0.26, 6, -15, 50, 450, 85),
    laser: device("LR-2 测距", "laser", 1.5, 32, -35, 80, 1800, 45),
    pulse: device("LR-S 轻量", "laser", 0.46, 12, -20, 60, 700, 36),
    micro: device("IM-S 轻型", "inertial", 0.18, 5, -40, 80),
  };
  const missions = {
    routine: {
      name: "常规巡检",
      temp: 24,
      sky: "晴",
      hour: 16.5,
      task: "沿深圳湾检查航向与近距障碍。",
      needs: { inertial: 0, radar: 500 },
    },
    fire: {
      name: "火灾搜救",
      temp: 68,
      sky: "晴",
      hour: 14,
      task: "在高温环境中搜索异常热源。",
      needs: { thermal: 500, inertial: 0 },
    },
    cold: {
      name: "低温巡查",
      temp: -32,
      sky: "雪",
      hour: 9,
      task: "低温下保持航向参考与探障。",
      needs: { inertial: 0, radar: 600 },
    },
    night: {
      name: "夜间搜索",
      temp: 12,
      sky: "晴",
      hour: 21,
      task: "识别远处弱光目标并保持航向。",
      needs: { night: 900, inertial: 0 },
    },
    fog: {
      name: "浓雾避障",
      temp: 16,
      sky: "雾",
      hour: 9,
      task: "低能见度下扩大雷达探测范围。",
      needs: { radar: 1800, inertial: 0 },
    },
  };
  const sites = {
    air: "深圳湾 · 春笋",
    futian: "福田 · 平安中心",
    luohu: "罗湖 · 京基",
    park: "南山科技园",
    bayview: "大鹏湾",
  };
  const hours = [9, 12, 14, 16.5, 17.75, 21];
  const timeLabel = (hour) =>
    String(Math.floor(hour)).padStart(2, "0") +
    ":" +
    String((hour * 60) % 60).padStart(2, "0");
  const targetFields = {
    bearing: ["相对方位 °", -180, 180],
    distance: ["水平距离 m", 50, 5000],
    up: ["相对高度 m", -200, 500],
    temp: ["目标温度 °C", -100, 2000],
  };
  function validateScene(scene) {
    function integer(v, lo, hi, label) {
      if (!Number.isInteger(v) || v < lo || v > hi)
        throw Error(label + " 需为 " + lo + " 至 " + hi + " 的整数");
      return v;
    }
    function text(v, max, label) {
      if (
        typeof v !== "string" ||
        !v.trim() ||
        v.trim().length > max ||
        /[\x00-\x1f]/.test(v)
      )
        throw Error("请填写" + label + "（最多 " + max + " 字）");
      return v.trim();
    }
    const { name, task, site, sky, hour, temp, fog, needs, targets } = scene;
    if (
      typeof site !== "string" ||
      !Object.hasOwn(sites, site) ||
      !["晴", "雨", "雪", "雾"].includes(sky) ||
      !hours.includes(hour)
    )
      throw Error("观测点、天气或时刻无效");
    integer(temp, -100, 180, "环境温度");
    integer(fog, 0, 100, "附加雾强");
    if (!needs || typeof needs !== "object" || !Object.keys(needs).length)
      throw Error("请至少选择一项任务能力");
    for (const [key, v] of Object.entries(needs)) {
      if (!Object.hasOwn(kinds, key)) throw Error("任务类别无效");
      if (key === "inertial") integer(v, 0, 0, "惯导要求");
      else integer(v, 1, 20000, kinds[key] + "量程");
    }
    if (!Array.isArray(targets) || !targets.length || targets.length > 4)
      throw Error("请布置 1 至 4 个目标");
    return {
      name: text(name, 24, "场景名称"),
      task: text(task, 80, "任务说明"),
      site,
      sky,
      hour,
      temp,
      fog,
      needs: Object.fromEntries(
        Object.keys(kinds)
          .filter((k) => Object.hasOwn(needs, k))
          .map((k) => [k, needs[k]]),
      ),
      targets: targets.map((t) =>
        Object.fromEntries(
          Object.entries(targetFields).map(([k, [label, min, max]]) => [
            k,
            integer(t[k], min, max, label),
          ]),
        ),
      ),
    };
  }
  function requirement(env, d) {
    const min = env.needs?.[d.kind];
    const invalid = env.temp < d.low || env.temp > d.high;
    const short = d.range < min;
    const verdict = min === undefined ? "非必需" : short ? "量程不足" : "符合";
    return {
      label: min ? "任务 ≥ " + min + " m" : "任务要求",
      value: invalid ? "耐温越界" : verdict,
      warn: invalid || short,
    };
  }
  function environment(state) {
    return missions[state.scenario] ?? state.scenes?.[state.scenario];
  }
  const events = {
    mode: "sensor.mode",
    alert: "sensor.warning",
    ping: "sensor.echo",
    fit: "sensor.mount",
  };
  const slotsFor = (id) =>
    Object.fromEntries(airframes[id].slots.map((s) => [s.id, s.initial]));
  function initial() {
    return {
      airframe: "eve",
      scenario: "routine",
      custom: {},
      fits: Object.fromEntries(
        Object.keys(airframes).map((k) => [k, slotsFor(k)]),
      ),
    };
  }
  // Local templates supply geometry and cockpit capabilities. Imported data cannot supply code or resource paths.
  function validateFrame(raw) {
    const { base, name, origin, kg, watts, slots } = raw;
    const template = raw.trials
      ? Training04.template(raw.trials)
      : airframes[base];
    if (
      (raw.trials
        ? base !== template.model
        : !["eve", "kite"].includes(base)) ||
      (origin !== undefined && !["实机参考", "虚构"].includes(origin))
    )
      throw Error("机型模板或来源无效");
    const string = (v, n) =>
      typeof v === "string" &&
      v.trim() &&
      v.trim().length <= n &&
      !/[\x00-\x1f]/.test(v);
    if (!string(name, 24)) throw Error("请填写机型名称，最多 24 字");
    if (
      !Number.isFinite(kg) ||
      kg < 0.1 ||
      kg > 500 ||
      !Number.isFinite(watts) ||
      watts < 1 ||
      watts > 20000
    )
      throw Error("载荷或供电超出范围");
    if (!Array.isArray(slots) || slots.length < 1 || slots.length > 6)
      throw Error("请设置 1–6 个安装位");
    const ids = new Set();
    function vec(a, limit) {
      return (
        Array.isArray(a) &&
        a.length === 3 &&
        a.every((x) => Number.isFinite(x) && Math.abs(x) <= limit)
      );
    }
    const clean = slots.map(
      ({ id, name, xyz, internal = false, accept, axis }) => {
        if (
          typeof id !== "string" ||
          !/^[A-F]$/.test(id) ||
          ids.has(id) ||
          !string(name, 12)
        )
          throw Error("安装位编号或名称无效");
        ids.add(id);
        if (!vec(xyz, template.span) || typeof internal !== "boolean")
          throw Error(id + " 位坐标或类型无效");
        if (
          !Array.isArray(accept) ||
          !accept.length ||
          new Set(accept).size !== accept.length ||
          accept.some(
            (k) =>
              typeof k !== "string" ||
              !Object.hasOwn(kinds, k) ||
              (k === "inertial") !== internal,
          )
        )
          throw Error(id + " 位需选择兼容设备");
        if (
          internal
            ? axis !== undefined
            : !vec(axis, 1) ||
              Math.hypot(...axis) < 0.001 ||
              Math.hypot(axis[0], axis[2]) < 0.001
        )
          throw Error(id + " 位探测方向无效");
        return {
          id,
          name: name.trim(),
          xyz: [...xyz],
          accept: [...accept],
          ...(internal ? { internal: true } : { axis: [...axis] }),
        };
      },
    );
    // Only legacy frames carry provenance. Never infer it from the selected template.
    return {
      base,
      ...(raw.trials ? { trials: raw.trials } : {}),
      name: name.trim(),
      ...(origin === undefined ? {} : { origin }),
      kg,
      watts,
      slots: clean,
    };
  }
  const templateOf = (f) =>
    f.trials ? Training04.template(f.trials) : airframes[f.base];
  const supportsDevices = (f) =>
    ["cockpit-mfd", "remote-mfd"].includes(f.display);
  function frames(state) {
    const all = { ...airframes };
    for (const [id, f] of Object.entries(state.frames || {}))
      all[id] = { ...templateOf(f), ...f };
    return all;
  }
  const frameOf = (state) => frames(state)[state.airframe];
  function evaluate(state) {
    const frame = frameOf(state),
      env = environment(state),
      library = { ...stock, ...state.custom };
    const fit = state.fits[state.airframe];
    const items = frame.slots
      .map((slot) => ({
        slot,
        id: fit[slot.id],
        device: library[fit[slot.id]],
      }))
      .filter((i) => i.device);
    const rated = (d) => d.low <= env.temp && d.high >= env.temp;
    const sum = (k) =>
      Number(items.reduce((a, i) => a + i.device[k], 0).toFixed(10));
    const kg = sum("kg"),
      watts = sum("watts");
    const caps = Object.keys(kinds).filter((k) =>
      items.some((i) => i.device.kind === k && rated(i.device)),
    );
    const missing = Object.entries(env.needs).filter(
      ([k, r]) =>
        !items.some(
          (i) => i.device.kind === k && rated(i.device) && i.device.range >= r,
        ),
    );
    const issues = [];
    for (const slot of frame.slots) {
      const id = fit[slot.id];
      if (id !== null && !slot.accept.includes(library[id]?.kind))
        issues.push(slot.id + " · 安装位与型号不兼容");
    }

    const over = kg > frame.kg || watts > frame.watts;
    if (kg > frame.kg)
      issues.push("载荷超限 " + (kg - frame.kg).toFixed(2) + " kg");
    if (watts > frame.watts)
      issues.push("供电超限 " + (watts - frame.watts).toFixed(1) + " W");
    for (const { slot, device: d } of items)
      if (!rated(d)) issues.push(slot.id + " · " + d.name + " 温度越界");
    const deviceIssues = issues.slice();
    for (const [k, r] of missing)
      issues.push("缺少达标" + kinds[k] + (r ? " ≥ " + r + " m" : ""));
    return {
      env,
      frame,
      fit,
      items,
      kg,
      watts,
      caps,
      missing,
      deviceIssues,
      issues,
      library,
      over,
      rated,
    };
  }
  function faultModel() {
    return typeof FaultSim === "undefined" ? require("./faults.js") : FaultSim;
  }
  function canPan(item) {
    return (
      !item.slot.internal &&
      ["night", "rgb", "thermal", "laser"].includes(item.device.kind)
    );
  }
  function validatePod(p, items) {
    if (
      !p ||
      !Array.isArray(p.channels) ||
      !p.channels.length ||
      Object.keys(p).length !== 3 ||
      new Set(p.channels).size !== p.channels.length ||
      p.channels.some(
        (id) => !items.some((i) => i.slot.id === id && canPan(i)),
      ) ||
      !Number.isInteger(p.pan) ||
      Math.abs(p.pan) > 120 ||
      !Number.isInteger(p.tilt) ||
      p.tilt < -80 ||
      p.tilt > 30
    )
      throw Error("吊舱通道或角度无效");
    return { channels: [...p.channels], pan: p.pan, tilt: p.tilt };
  }
  // Body axes: right, up, aft. Shared boresight, individual optical centres.
  function aimed(slot, p) {
    if (!p?.channels.includes(slot.id)) return slot;
    const y = (p.pan * Math.PI) / 180,
      t = (p.tilt * Math.PI) / 180;
    return {
      ...slot,
      axis: [
        Math.sin(y) * Math.cos(t),
        Math.sin(t),
        -Math.cos(y) * Math.cos(t),
      ],
    };
  }
  function pack(state) {
    const a = evaluate(state);
    const mounts = a.frame.slots.map((slot) => {
      const device = a.library[a.fit[slot.id]];
      return {
        ...slot,
        initial: undefined,
        model_id: a.fit[slot.id],
        // Preserve the original 1.3 stock snapshot for readers without lens controls.
        device:
          device?.kind === "rgb" && stock[a.fit[slot.id]]
            ? stockSnapshot(device)
            : device || null,
        within_temperature: device ? a.rated(device) : null,
      };
    });
    const faults = state.faults
      ? faultModel().validate(state.faults, a.items)
      : undefined;
    const gimbal = state.gimbal
      ? validatePod(state.gimbal, a.items)
      : undefined;
    const extended =
      gimbal ||
      faults ||
      state.frames ||
      Object.values(state.custom).some((d) =>
        ["rgb", "laser"].includes(d.kind),
      ) ||
      Object.values(state.fits).some((f) =>
        Object.values(f).some((key) =>
          ["rgb", "laser"].includes(a.library[key]?.kind),
        ),
      ) ||
      Object.values(state.scenes || {}).some(
        (s) => s.needs.rgb || s.needs.laser,
      );
    // Older exchange snapshots describe only the four legacy categories.
    if (!extended)
      for (const m of mounts)
        m.accept = m.accept.filter((k) => k !== "rgb" && k !== "laser");
    return {
      schema_version: Object.values(state.frames || {}).some((f) => f.trials)
        ? "1.6"
        : gimbal
          ? "1.5"
          : faults
            ? "1.4"
            : extended
              ? "1.3"
              : state.scenes
                ? "1.2"
                : "1.1",
      module: "02-sensors",
      scenario_id: state.scenario,
      seed: 87,
      parameters: {
        ...(gimbal ? { gimbal } : {}),
        ...(faults ? { faults } : {}),
        aircraft_id: state.airframe,
        model: a.frame.model,
        resource: a.frame.resource,
        environment: a.env,
        limits: { kg: a.frame.kg, watts: a.frame.watts },
        mounts,
        capabilities: a.caps,
        checks: a.issues,
        display: {
          target: a.frame.display,
          pages: supportsDevices(a.frame)
            ? a.items.map((i) => ({ slot: i.slot.id, mode: i.device.kind }))
            : [],
        },
        sound_events: events,
        editor: {
          custom: state.custom,
          fits: state.fits,
          ...(state.frames ? { frames: state.frames } : {}),
          ...(state.scenes ? { scenes: state.scenes } : {}),
        },
      },
    };
  }
  const fields = {
    kg: ["重量 kg", 0.01, 200],
    watts: ["功耗 W", 0.1, 5000],
    low: ["工作下限 °C", -100, 180],
    high: ["工作上限 °C", -100, 180],
    range: ["量程 m", 1, 20000],
    fov: ["视场角 °", 5, 150],
  };
  function validate(d) {
    if (
      !d ||
      typeof d.name !== "string" ||
      !d.name.trim() ||
      d.name.length > 28 ||
      typeof d.kind !== "string" ||
      !Object.hasOwn(kinds, d.kind)
    )
      throw Error("型号名称或类别无效");
    for (const [k, [title, min, max]] of Object.entries(fields)) {
      const v = d[k];
      if (d.kind === "inertial" && ["range", "fov"].includes(k)) {
        if (v !== 0) throw Error("惯导无外部视场");
        continue;
      }
      if (!Number.isFinite(v) || v < min || v > max)
        throw Error(title + " 超出范围");
    }
    for (const [key, [title, min, max]] of Object.entries(special[d.kind])) {
      const v = d[key];
      if (
        Array.isArray(min)
          ? !min.includes(v)
          : !Number.isFinite(v) || v < min || v > max
      )
        throw Error(title + " 无效");
    }
    if (d.kind === "thermal" && d.targetMin >= d.targetMax)
      throw Object.assign(Error("目标测温下限须低于上限"), {
        field: "targetMin",
      });
    if (d.kind === "radar" && d.alertM > d.range)
      throw Object.assign(Error("告警距离不得大于雷达量程"), {
        field: "alertM",
      });
    if (d.low >= d.high)
      throw Object.assign(Error("最低温须低于最高温"), { field: "low" });
  }
  function readDevice(raw, legacy) {
    if (!raw || !Object.hasOwn(special, raw.kind)) throw Error("设备类型无效");
    const value = legacy
      ? { ...defaults(raw.kind, raw.range), ...raw }
      : upgradeLens(raw);
    validate(value);
    return Object.fromEntries(
      [
        "name",
        "kind",
        ...Object.keys(fields),
        ...Object.keys(special[value.kind]),
      ].map((k) => [k, value[k]]),
    );
  }
  function load(data) {
    if (
      !["1.0", "1.1", "1.2", "1.3", "1.4", "1.5", "1.6"].includes(
        data?.schema_version,
      ) ||
      data.module !== "02-sensors" ||
      typeof data.scenario_id !== "string" ||
      typeof data.parameters?.aircraft_id !== "string"
    )
      throw Error("不支持的方案、机型或场景");
    const legacy = data.schema_version === "1.0";
    const p = data.parameters,
      st = initial();
    const training = data.schema_version === "1.6";
    const extended =
      training || ["1.3", "1.4", "1.5"].includes(data.schema_version);
    if (p.editor.frames !== undefined) {
      const entries = Object.entries(p.editor.frames);
      if (!extended || !entries.length || entries.length > 20)
        throw Error("机型库无效");
      st.frames = {};
      const names = new Set(Object.values(airframes).map((f) => f.name));
      for (const [id, raw] of entries) {
        if (raw.trials && (!training || typeof Training04 === "undefined"))
          throw Error("此版本不支持改装机型");
        const frame = validateFrame(raw);
        if (
          (frame.trials ? id !== frame.base : !/^frame[0-9]{1,16}$/.test(id)) ||
          names.has(frame.name)
        )
          throw Error("机型编号或名称冲突");
        st.frames[id] = frame;
        names.add(frame.name);
        st.fits[id] = {};
      }
    }
    if (training && !Object.values(st.frames || {}).some((f) => f.trials))
      throw Error("缺少改装验证包");
    const fleet = frames(st);
    if (!Object.hasOwn(fleet, p.aircraft_id)) throw Error("机型不存在");
    if (
      data.schema_version === "1.2" ||
      (extended && p.editor.scenes !== undefined)
    ) {
      const entries = Object.entries(p.editor.scenes);
      if (!entries.length || entries.length > 30) throw Error("场景库数量无效");
      const names = new Set(Object.values(missions).map((m) => m.name));
      st.scenes = {};
      for (const [id, value] of entries) {
        const scene = validateScene(value);
        if (!/^scene[0-9]{1,16}$/.test(id) || names.has(scene.name))
          throw Error("场景编号或名称冲突");
        names.add(scene.name);
        st.scenes[id] = scene;
      }
    } else if (p.editor.scenes !== undefined)
      throw Error("自定义场景需要 1.2 方案");
    if (!Object.hasOwn(missions, data.scenario_id)) {
      if (
        !Object.hasOwn(st.scenes || {}, data.scenario_id) ||
        JSON.stringify(validateScene(p.environment)) !==
          JSON.stringify(st.scenes[data.scenario_id])
      )
        throw Error("场景或目标记录不一致");
    }
    st.airframe = p.aircraft_id;
    st.scenario = data.scenario_id;
    for (const [key, d] of Object.entries(p.editor.custom)) {
      if (!/^user[0-9]+$/.test(key) || Object.keys(st.custom).length >= 100)
        throw Error("自定义库无效");
      st.custom[key] = readDevice(d, legacy);
    }
    const lib = { ...stock, ...st.custom };
    for (const [id, f] of Object.entries(fleet))
      for (const s of f.slots) {
        const key = p.editor.fits[id][s.id];
        if (
          key !== null &&
          (typeof key !== "string" ||
            !Object.hasOwn(lib, key) ||
            !s.accept.includes(lib[key].kind))
        )
          throw Error("型号或安装位不兼容");
        st.fits[id][s.id] = key;
      }
    // The exchange snapshot and editable inventory must describe the same fit.
    const frame = fleet[st.airframe];
    if (
      !Array.isArray(p.mounts) ||
      p.mounts.length !== frame.slots.length ||
      data.seed !== 87
    )
      throw Error("方案字段无效");
    for (const slot of frame.slots) {
      const mount = p.mounts.find((m) => m.id === slot.id);
      const key = st.fits[st.airframe][slot.id];
      if (!mount || mount.model_id !== key) throw Error("安装记录不一致");
      if (
        extended &&
        (mount.name !== slot.name ||
          JSON.stringify(mount.xyz) !== JSON.stringify(slot.xyz) ||
          JSON.stringify(mount.axis) !== JSON.stringify(slot.axis) ||
          !!mount.internal !== !!slot.internal ||
          JSON.stringify(mount.accept) !== JSON.stringify(slot.accept))
      )
        throw Error("安装位置与机型不一致");
      const snapshot = key ? readDevice(mount.device, legacy) : null;
      if (
        !key
          ? mount.device !== null
          : Object.keys(lib[key]).some((k) => lib[key][k] !== snapshot[k])
      )
        throw Error("型号参数不一致");
    }
    if (
      extended &&
      (p.limits?.kg !== frame.kg ||
        p.limits?.watts !== frame.watts ||
        p.model !== frame.model ||
        p.resource !== frame.resource ||
        p.display?.target !== frame.display)
    )
      throw Error("机型快照不一致");
    const podVersion =
      data.schema_version === "1.5" || (training && Object.hasOwn(p, "gimbal"));
    if (podVersion) {
      if (!supportsDevices(frame)) throw Error("此机型不支持吊舱");
      st.gimbal = validatePod(p.gimbal, evaluate(st).items);
    } else if (Object.hasOwn(p, "gimbal")) throw Error("吊舱需要 1.5 方案");
    if (
      data.schema_version === "1.4" ||
      ((training || podVersion) && Object.hasOwn(p, "faults"))
    )
      st.faults = faultModel().validate(p.faults, evaluate(st).items);
    else if (Object.hasOwn(p, "faults")) throw Error("故障设置需要 1.4 方案");
    return st;
  }
  return {
    templateOf,
    supportsDevices,
    canPan,
    validatePod,
    aimed,
    airframes,
    frames,
    frameOf,
    validateFrame,
    kinds,
    missions,
    sites,
    hours,
    timeLabel,
    targetFields,
    validateScene,
    environment,
    requirement,
    stock,
    events,
    initial,
    evaluate,
    pack,
    load,
    fields,
    special,
    fov,
    upgradeLens,
    validate,
  };
})();
if (typeof module !== "undefined") module.exports = Lab;
