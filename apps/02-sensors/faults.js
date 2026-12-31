// Shared, deterministic experiment model. No wall clock, DOM or audio.
const FaultSim = (() => {
  const labels = {
    failed: "设备失效",
    loss: "间歇丢数",
    bias: "偏差与噪声",
    environment: "环境退化",
  };
  function validate(raw, items) {
    if (
      !raw ||
      typeof raw !== "object" ||
      Array.isArray(raw) ||
      !Object.keys(raw).length
    )
      throw Error("故障表无效");
    const result = {};
    for (const [id, f] of Object.entries(raw)) {
      if (
        !items.some((i) => i.slot.id === id) ||
        !f ||
        !Object.hasOwn(labels, f.type) ||
        typeof f.type !== "string" ||
        !Number.isInteger(f.at_ms) ||
        f.at_ms < 0 ||
        f.at_ms > 3600000 ||
        !Number.isInteger(f.level) ||
        f.level < 1 ||
        f.level > 100 ||
        Object.keys(f).length !== 3
      )
        throw Error("故障机位或参数无效");
      result[id] = { type: f.type, at_ms: f.at_ms, level: f.level };
    }
    return result;
  }
  function sample(device, f, ms, env = {}) {
    const idle = {
      device,
      active: false,
      invalid: false,
      label: "",
      severity: 0,
    };
    if (!f) return idle;
    const elapsed = ms - f.at_ms;
    if (elapsed < 0)
      return {
        ...idle,
        label:
          Math.ceil(-elapsed / 1000) +
          " s 后" +
          {
            failed: "失效",
            loss: "丢数",
            bias: "引入偏差",
            environment: "开始退化",
          }[f.type],
      };
    const invalid =
      f.type === "failed" || (f.type === "loss" && elapsed % 4000 < 2000);
    const stress = Math.min(
      1,
      0.2 +
        ({ 雨: 0.38, 雾: 0.65, 雪: 0.5, 阴: 0.1 }[env.sky] || 0) +
        (env.fog || 0) / 140 +
        Math.max(0, Math.abs((env.temp ?? 24) - 24) - 10) / 75,
    );
    const severity =
      (f.level / 100) *
      (f.type === "environment" ? stress * Math.min(1, elapsed / 10000) : 1);
    let label = labels[f.type];
    const d = { ...device };
    if (f.type === "loss") {
      const remaining = Math.ceil((2000 - (elapsed % 2000)) / 1000);
      label = invalid
        ? "丢数 · " + remaining + " s 后恢复"
        : "暂时恢复 · " + remaining + " s 后丢数";
    }
    if (f.type === "bias" || f.type === "environment") {
      const amount =
        { night: 36, rgb: 3, radar: 80, thermal: 25, laser: 45, inertial: 6 }[
          d.kind
        ] * severity;
      const unit =
        { night: "%", rgb: " EV", thermal: " °C", inertial: "°" }[d.kind] ||
        " m";
      label =
        (f.type === "environment"
          ? "环境退化 · "
          : d.kind === "night" || d.kind === "rgb"
            ? "偏差 · "
            : "") +
        (d.kind === "night"
          ? "噪声 +"
          : d.kind === "rgb"
            ? "曝光 −"
            : "偏差 +") +
        amount.toFixed(1) +
        unit;
      if (d.kind === "night") {
        d.noisePct += amount;
        d.gainDb -= 12 * severity;
      }
      if (d.kind === "rgb") {
        d.ev -= amount;
        d.saturation *= 1 - severity * 0.7;
      }
      if (d.kind === "laser") d.biasM += amount;
      if (d.kind === "radar") d.rangeOffset = amount;
      if (d.kind === "thermal") d.temperatureOffset = amount;
      if (d.kind === "inertial") d.headingOffset = amount;
      if (f.type === "environment" && d.range) d.range *= 1 - 0.65 * severity;
    }
    return { active: true, invalid, label, device: d, severity };
  }
  // Track transitions separately from measurement refresh, including loss windows.
  function timeline() {
    const notified = new Set();
    return {
      reset(id) {
        if (id) notified.delete(id);
        else notified.clear();
      },
      tick(items, configs, ms, env) {
        const outputs = {},
          alarms = [];
        for (const {
          slot: { id },
          device,
        } of items) {
          const result = (outputs[id] = sample(device, configs?.[id], ms, env));
          if (!result.active) notified.delete(id);
          else if (!notified.has(id)) {
            alarms.push(id);
            notified.add(id);
          }
        }
        return { outputs, alarms };
      },
    };
  }
  return { validate, sample, timeline, labels };
})();
if (typeof module !== "undefined") module.exports = FaultSim;
