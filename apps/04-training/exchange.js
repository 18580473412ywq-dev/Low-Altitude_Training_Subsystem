function checkDesign(d) {
  const fail = () => {
    throw Error("设计文件的机型、字段或范围不符合约定");
  };
  if (!d || typeof d.id !== "string" || !Object.hasOwn(airframes, d.id)) fail();
  const id = d.id,
    wing = id === "EVT-02",
    micro = id === "UAV-01";
  const exact = (o, keys) => {
    if (
      !o ||
      typeof o !== "object" ||
      Array.isArray(o) ||
      Object.keys(o).sort().join(",") !== keys.sort().join(",")
    )
      fail();
  };
  const range = (v, min, max, step = 1) => {
    if (
      !Number.isFinite(v) ||
      v < min ||
      v > max ||
      Math.abs(v / step - Math.round(v / step)) > 1e-6
    )
      fail();
  };
  if (!Object.hasOwn(d, "requested"))
    d.requested = { length: d.frame?.length, span: d.frame?.span };
  exact(d, ["id", "frame", "requested", "rotors", "inputs"]);
  exact(d.requested, ["length", "span"]);
  range(d.requested.length, micro ? 92 : wing ? 90 : 88, micro ? 130 : 125);
  range(d.requested.span, wing ? 95 : 100, wing ? 125 : 100);
  const f = d.frame;
  const choices = {
    battery: ["none", "standard", "large"],
    payload: ["none", "camera", "cargo"],
    shield: ["none", "guard", "duct"],
    support: ["stock", "brace"],
    tip: wing ? ["stock", "swept", "raised"] : ["stock"],
    foil: wing ? ["stock", "camber", "thin"] : ["stock"],
  };
  exact(f, [...Object.keys(choices), "length", "thickness", "span", "chord", "extension"]);
  for (const [k, list] of Object.entries(choices)) if (!list.includes(f[k])) fail();
  range(f.length, micro ? 92 : wing ? 90 : 88, micro ? 130 : 125);
  range(f.thickness, 75, wing ? 110 : 135);
  range(f.span, wing ? 95 : 100, wing ? 125 : 100);
  range(f.chord, wing ? 80 : 100, wing ? 125 : 100);
  range(f.extension, 0, wing ? 480 : 0, 10);
  if (!Array.isArray(d.rotors) || d.rotors.length !== (wing ? 9 : 4)) fail();
  const props = airframes[id].parts.filter((p) => p.rotor);
  d.rotors.forEach((s, i) => {
    const r = powerUnit(id, i + 1, {}, props[i].rotor);
    sourceProfile(r);
    exact(s, Object.keys(r.defaults));
    if (s.style !== null && !Object.keys(bladeStyles).includes(s.style)) fail();
    for (const [k, field] of Object.entries(fieldsFor(r, s.style))) range(s[k], ...field.slice(2));
  });
  const x = d.inputs;
  exact(x, Object.keys(aero.inputs(id)));
  for (const [k, field] of Object.entries(aero.fields))
    range(x[k], field[2], k === "load" && micro ? 0.1 : field[3], field[4]);
  if (
    !["estimate", "manual", "solver"].includes(x.source) ||
    (x.source === "estimate" && x.cd !== aero.presets[id].cd) ||
    typeof x.reference !== "string" ||
    x.reference.length > 80
  )
    fail();
  return d;
}
function runTrials(engine, stock, design) {
  const env = design.inputs,
    planes = [stock, design];
  const pair = planes.map((d) => engine.evaluate(d, env));
  for (const [i, m] of pair.entries())
    if (m.issues.length) throw Error((i ? "当前" : "原厂") + "无法试飞 · " + m.issues.join("、"));
  const side = planes.map((d) => engine.evaluate(d, { ...env, direction: 90 }));
  const datasets = [];
  function series(name, axis, measure, summary, unit, desc, xMax, fn, total) {
    const samples = Array.from({ length: 61 }, (_, i) => {
      const x = (i / 60) * xMax;
      return [x, ...pair.map((m, j) => fn(m, x, j))];
    });
    const values = total ? pair.map(total) : samples.at(-1).slice(1);
    if (![...samples.flat(), ...values].every(Number.isFinite)) throw Error("实验结果超出范围");
    datasets.push({ name, axis, measure, summary, unit, desc, samples, values });
  }
  series(
    "静推",
    "油门 %",
    "推力 N",
    "满油门",
    "N",
    "静止空气，升力桨推力按油门平方估算，不含尾推。",
    100,
    (m, x) => m.maxThrust * (x / 100) ** 2,
  );
  series(
    "悬停",
    "时间 s",
    "耗电 Wh",
    "60 秒耗电",
    "Wh",
    "静风定高，按桨盘诱导功率和经验效率估算。",
    60,
    (m, t) => (m.hover * t) / 3600,
  );
  series(
    "爬升",
    "时间 s",
    "高度 m",
    "15 秒高度",
    "m",
    "从静止满推爬升，按剩余推力与二次阻力估算，不含高度控制。",
    15,
    (m, t) => {
      const k = (0.5 * 1.225 * m.area * m.cd) / m.mass;
      return Math.log(Math.cosh(Math.sqrt(m.accel * k) * t)) / k;
    },
  );
  series(
    "风阻",
    "风速 m/s",
    "阻力 N",
    "设定风速",
    "N",
    "保持所选风向、迎角，风速由零升至设定值。",
    env.wind,
    (m, v) => 0.5 * 1.225 * m.area * m.cd * v * v,
  );
  series(
    "侧风",
    "时间 s",
    "漂移 m",
    "10 秒偏移",
    "m",
    "相同风速和迎角下，固定正侧风 90°，无横向位置控制。",
    10,
    (m, t, j) => {
      const k = (0.5 * 1.225 * side[j].area * m.cd) / m.mass;
      return env.wind * t - Math.log1p(k * env.wind * t) / k;
    },
  );
  series(
    "续航",
    "时间 min",
    "剩余电量 Wh",
    "可用时长",
    "min",
    "按当前风况定点抗风，预留 15% 电量。耗尽后曲线保持为零。",
    Math.max(...pair.map((m) => m.minutes)),
    (m, t) => Math.max(0, m.wh - (t * m.power) / 60),
    (m) => m.minutes,
  );
  // Curves alone cannot distinguish mirrored winds or a display-only RPM change.
  const { id, requested, frame, rotors, inputs } = design;
  const basis = {
    id,
    requested,
    frame,
    rotors,
    inputs,
    units: {
      diameter: "mm",
      width: "mm",
      pitch: "deg",
      rpm: "rpm",
      extension: "mm",
      load: "kg",
      wind: "m/s",
      direction: "deg",
      alpha: "deg",
      length: "%",
      thickness: "%",
      span: "%",
      chord: "%",
      drive: "%",
      offset: "%",
    },
  };
  return { method: "04-lumped-1", datasets, basis: JSON.parse(JSON.stringify(basis)) };
}
const modelVersion = "04-3f3912f";
function verifyRun(record, expected) {
  // Allow property reordering and last-bit transcendental differences across CPUs.
  function same(a, b) {
    if (a === b) return true;
    if (Number.isFinite(a) && Number.isFinite(b))
      return Math.abs(a - b) <= 1e-11 * Math.max(1, Math.abs(b));
    if (
      !a ||
      !b ||
      typeof a !== "object" ||
      typeof b !== "object" ||
      Array.isArray(a) !== Array.isArray(b)
    )
      return false;
    const keys = Object.keys(b);
    return (
      keys.length === Object.keys(a).length &&
      keys.every((k) => Object.hasOwn(a, k) && same(a[k], b[k]))
    );
  }
  if (!same(record, expected)) throw Error("记录缺失、过期或与重算不符");
}

function checkPacket(p) {
  if (
    p?.schema_version !== "1.0" ||
    p.module !== "04-trials" ||
    p.seed !== 404 ||
    p.model_version !== modelVersion ||
    Object.keys(p).length !== 7 ||
    p.scenario_id !== p.parameters?.id
  )
    throw Error("请选择 04 性能验证文件");
  if (!p.validation?.basis) throw Error("缺少验证时的参数与单位，请在 04 复核后重新导出");
  const d = checkDesign(p.parameters);
  const m = buildAirframe(d.id);
  try {
    m.structure = createStructure(m);
    const { overlay, exploded, ...factory } = m.structure.state;
    const stock = m.rotors.map((r) => ({ ...r.defaults }));
    const base = {
      id: d.id,
      frame: factory,
      stock,
      rotors: stock,
      inputs: aero.inputs(d.id),
      sweeps: m.rotors.map((r) => r.stock.sweep),
    };
    m.rotors.forEach((r, i) => installBlades(r, { ...d.rotors[i] }));
    m.structure.apply({ ...d.frame, ...d.requested });
    showFittings(m, true);
    if (Object.keys(d.frame).some((k) => d.frame[k] !== m.structure.state[k]))
      throw Error("结构限位与请求不符");
    const design = { ...d, stock, sweeps: m.rotors.map((r) => r.sweep) };
    verifyRun(p.validation, runTrials(aero, base, design));
    const result = aero.evaluate(design),
      preset = aero.presets[d.id];
    const massScale = result.mass / preset.mass;
    const factor = Math.sqrt(result.ratio / preset.ratio);
    const speed =
      preset.cruise *
      factor *
      Math.sqrt((preset.area * preset.cd) / (result.area * result.cd)) *
      Math.sqrt(result.tailScale);
    const vertical =
      (d.id === "UAV-01" ? 2 : 7) * Math.sqrt(result.accel / (9.81 * (preset.ratio - 1)));
    const response = {
      speed,
      vertical,
      accel: result.accel * 1.2,
      wind: result.drag / result.mass,
      inertia: massScale * (d.frame.length / 100) ** 2,
      minutes: result.minutes,
    };
    return { m, design, result, response };
  } catch (e) {
    releaseAirframe(m);
    throw e;
  }
}
