// A deterministic classroom model. No vendor performance data or certified limits.
function engineering() {
  const presets = {
    "UAV-01": {
      mass: 0.027,
      area: 0.0013,
      wh: 1,
      eff: 0.48,
      ratio: 2.05,
      cd: 1.05,
      span: 0.09237,
      cruise: 6,
    },
    "EVT-01": {
      mass: 1800,
      area: 4.5,
      wh: 113000,
      eff: 0.67,
      ratio: 1.72,
      cd: 0.72,
      span: 12.737,
      cruise: 32,
    },
    "EVT-02": {
      mass: 2100,
      area: 5.2,
      wh: 186000,
      eff: 0.72,
      ratio: 1.64,
      cd: 0.58,
      span: 15.392,
      cruise: 48,
    },
  };
  const fields = {
    wind: ["风速", "m/s", 0, 30, 1],
    direction: ["风向", "°", -180, 180, 1],
    alpha: ["迎角", "°", -25, 25, 1],
    drive: ["可用动力", "%", 0, 150, 1],
    load: ["额外载荷", "kg", 0, 3000, 0.001],
    offset: ["载荷偏心", "% 半跨", -100, 100, 1],
    cd: ["阻力系数", "", 0.05, 3, 0.01],
  };
  function inputs(id) {
    return {
      wind: 4,
      direction: 0,
      alpha: 0,
      drive: 100,
      load: 0,
      offset: 0,
      cd: presets[id].cd,
      source: "estimate",
      reference: "",
    };
  }
  const metrics = [
    ["mass", "总质量", "kg"],
    ["disk", "升力桨盘", "m²"],
    ["ratio", "推重比", "倍"],
    ["area", "迎风面积", "m²"],
    ["drag", "阻力", "N"],
    ["power", "需用功率", "W"],
    ["minutes", "预计续航", "min"],
  ];
  const rad = (x) => (x * Math.PI) / 180;
  function evaluate(d, env = d.inputs) {
    const { id, rotors, frame: f, inputs: x } = d,
      b = presets[id],
      micro = id === "UAV-01",
      wing = id === "EVT-02",
      n = wing ? 8 : 4;
    const lift = rotors.slice(0, n),
      issues = [];
    const guard = { none: 0, guard: 0.035, duct: 0.095 }[f.shield];
    const energy = { none: 0, standard: 0.22, large: 0.5 }[f.battery];
    const payload = { none: 0, camera: 0.05, cargo: 0.17 }[f.payload];
    const brace = f.support === "brace" ? 0.035 : 0;
    const foil = { stock: 1, camber: 1.05, thin: 0.91 }[f.foil];
    const wingScale = ((f.chord * f.span) / 1e4) * foil + (f.tip === "stock" ? 0 : 0.03);
    const boom = (f.length * f.thickness) / 1e4 - 1;
    let disk = 0,
      thrust = 0,
      imbalance = 0,
      installation = 0,
      section = 0;
    const arm = f.length / 100;
    const thrusts = lift.map((r, i) => {
      const a = d.stock[i],
        diam = r.diameter / a.diameter;
      const blades = ((r.count / a.count) * r.width) / a.width;
      const loading = diam ** 2 * Math.sqrt(blades) * (1 + (r.pitch - a.pitch) * 0.022);
      const factor = loading * ({ straight: 1, wide: 1.03, slim: 0.98, swept: 1.01 }[r.style] || 1);
      section += (blades * diam) / n;
      disk += Math.PI * (d.sweeps[i] / 2) ** 2;
      installation += (diam * blades - 1) / n;
      thrust += factor / n;
      return factor;
    });
    const tail = wing ? rotors[8] : null,
      tailScale = tail
        ? (tail.diameter / d.stock[8].diameter) *
          Math.sqrt((tail.count * tail.width) / (d.stock[8].count * d.stock[8].width)) *
          (1 + 0.018 * (tail.pitch - d.stock[8].pitch))
        : 1;
    const mass =
      b.mass *
        (1 +
          0.17 * boom +
          guard +
          energy * 0.43 +
          payload +
          brace +
          0.028 * installation +
          (wing
            ? 0.15 * (wingScale - 1) + (0.02 * f.extension) / 480 + 0.01 * (tailScale - 1)
            : 0)) +
      x.load;
    const cg =
      (x.load * x.offset +
        b.mass * (payload * 20 - energy * 3 + (wing ? f.extension * 0.003 : 0))) /
      mass;
    const weight = mass * 9.81;
    const maxThrust = (b.mass * 9.81 * b.ratio * thrust * x.drive) / 100;
    const ratio = maxThrust / weight;
    const yaw = rad(env.direction),
      alpha = rad(env.alpha);
    const area =
      b.area *
      (1 +
        0.29 * boom +
        0.88 * guard +
        brace +
        payload +
        0.16 * energy +
        0.035 * (section - 1) +
        (wing ? 0.54 * (wingScale - 1) + 0.04 * (tailScale - 1) + f.extension * 0.0001 : 0)) *
      (1 +
        (wing ? 0.55 : 0.32) * Math.sin(yaw) ** 2 +
        (wing ? 2 : 0.72) * Math.abs(Math.sin(alpha)));
    const cd = x.cd * (1 + guard + 0.16 * payload);
    const drag = 0.5 * 1.225 * env.wind ** 2 * area * cd;
    const hover =
      (weight ** 1.5 / (b.eff * Math.sqrt(2 * 1.225 * disk))) *
      (1 + 0.12 * Math.abs(section - 1) + 0.09 * Math.abs(thrust - 1));
    const power = hover + (drag * env.wind) / b.eff;
    const wh = b.wh * (1 + energy) * 0.85,
      minutes = (60 * wh) / power;
    const gap = micro
      ? 0.065315 * arm
      : wing
        ? Math.min(4.3 * arm, 3.14 * Math.max(1, f.span / 100))
        : 12.73698 * arm;
    const pad = guard ? (micro ? 0.004 : wing ? 0.2 : 0.5) : 0;
    // EVT-02 uses vertically staggered disks. Test nominal lateral station limits.
    const diameters = lift.map((r, i) => (wing ? r.diameter / 1000 : d.sweeps[i]));
    const pairs =
      micro || !wing
        ? [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 0],
          ]
        : [
            [0, 2],
            [1, 3],
            [4, 6],
            [5, 7],
          ];
    let clearance = Infinity;
    for (const [i, j] of pairs)
      clearance = Math.min(clearance, gap - (diameters[i] + diameters[j]) / 2 - pad);
    if (micro)
      clearance = Math.min(
        clearance,
        0.046185 * arm - Math.max(...d.sweeps) / 2 - 0.0195 - pad / 2,
      );
    if (clearance < 0) issues.push("桨盘或机体净距不足");
    if (Math.abs(cg) > 12) issues.push("载荷重心偏移超限");
    if (ratio < 1.1) issues.push("升力裕量不足");
    imbalance = (Math.max(...thrusts) - Math.min(...thrusts)) / Math.max(...thrusts);
    if (imbalance > 0.48) issues.push("各桨推力失衡");
    if (Math.hypot(weight, drag) > maxThrust && ratio >= 1.1) issues.push("当前风况下推力不足");
    if (x.source === "solver" && !x.reference.trim()) issues.push("外部系数缺少来源");
    const accel = Math.max(0, 9.81 * (ratio - 1));
    return {
      mass,
      disk,
      ratio,
      area,
      drag,
      power,
      minutes,
      wh,
      weight,
      maxThrust,
      hover,
      clearance,
      cg,
      imbalance,
      issues,
      accel,
      tailScale,
      cd,
    };
  }
  function delta(current, ref) {
    return ref === 0 ? null : ((current - ref) / Math.abs(ref)) * 100;
  }
  return { presets, metrics, fields, inputs, evaluate, delta };
}
const aero = engineering();
