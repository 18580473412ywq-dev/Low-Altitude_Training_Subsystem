// Search each required capability on a distinct compatible mount. A spare
// mount can only improve these objectives by keeping its device or going empty.
function findPlans(state, lab) {
  const current = lab.evaluate(state);
  const { frame, env, library, fit, rated } = current;
  const needs = Object.entries(env.needs);
  const choices = needs.map(([kind, min]) => ({
    kind,
    min,
    slots: frame.slots.filter((s) => s.accept.includes(kind)),
    models: Object.entries(library).filter(
      ([, d]) => d.kind === kind && rated(d) && d.range >= min,
    ),
  }));
  // At most six mounts can now accept overlapping categories. Keep current
  // fits, but skip a replacement dominated in both budgets by another option.
  const installed = new Set(Object.values(fit));
  for (const choice of choices) {
    choice.models = choice.models.filter(
      ([key, d], i, models) =>
        installed.has(key) ||
        !models.some(
          ([, other], j) =>
            other.kg <= d.kg &&
            other.watts <= d.watts &&
            (other.kg < d.kg || other.watts < d.watts || j < i),
        ),
    );
  }
  const strategies = {
    fewest: ["changes", "crossKind", "kg", "watts"],
    light: ["kg", "watts", "changes"],
    power: ["watts", "kg", "changes"],
  };
  const best = {};
  const proposed = {};

  function record(kg, watts, changes) {
    const crossKind = frame.slots.filter(
      ({ id }) =>
        fit[id] &&
        proposed[id] &&
        library[fit[id]]?.kind !== library[proposed[id]].kind,
    ).length;
    const metrics = { kg, watts, changes, crossKind };
    for (const [key, order] of Object.entries(strategies)) {
      const prior = best[key];
      const field = prior && order.find((k) => metrics[k] !== prior[k]);
      if (!prior || (field && metrics[field] < prior[field]))
        best[key] = { ...metrics, fit: { ...proposed } };
    }
  }
  const round = (x) => Number(x.toFixed(10));
  function extras(i, mass, load, count) {
    const kg = round(mass),
      watts = round(load);
    if (kg > frame.kg || watts > frame.watts) return;
    if (i === frame.slots.length) return record(kg, watts, count);
    const { id } = frame.slots[i];
    if (Object.hasOwn(proposed, id)) return extras(i + 1, mass, load, count);
    const old = library[fit[id]];
    if (old && frame.slots[i].accept.includes(old.kind) && rated(old)) {
      proposed[id] = fit[id];
      extras(i + 1, mass + old.kg, load + old.watts, count);
    }
    proposed[id] = null;
    extras(i + 1, mass, load, count + Number(!!old));
    delete proposed[id];
  }
  function assign(i, used, mass, load, count) {
    if (round(mass) > frame.kg || round(load) > frame.watts) return;
    if (i === choices.length) return extras(0, mass, load, count);
    const { slots, models } = choices[i];
    for (const { id } of slots) {
      if (used.has(id)) continue;
      used.add(id);
      for (const [key, d] of models) {
        proposed[id] = key;
        assign(
          i + 1,
          used,
          mass + d.kg,
          load + d.watts,
          count + Number(fit[id] !== key),
        );
      }
      delete proposed[id];
      used.delete(id);
    }
  }
  // Hardware is ruled out only by an impossible assignment of slot types,
  // independently of our demo catalogue and its numerical ratings.
  function matches(i, used) {
    return (
      i === choices.length ||
      choices[i].slots.some(
        ({ id }) => !used.includes(id) && matches(i + 1, [...used, id]),
      )
    );
  }
  const layout = matches(0, []);
  if (layout) assign(0, new Set(), 0, 0, 0);
  const reasons = [];
  if (!layout) reasons.push("机型安装位限制：所需类别无法分配到独立兼容位。");
  else if (!best.fewest) {
    for (const { kind, min, models } of choices) {
      const name = lab.kinds[kind];
      if (!models.length) {
        reasons.push(
          "库中没有适用 " +
            env.temp +
            " °C" +
            (min ? " 且量程 ≥ " + min + " m" : "") +
            " 的" +
            name +
            "设备。",
        );
        continue;
      }
      for (const [field, label, unit] of [
        ["kg", "载荷", "kg"],
        ["watts", "供电", "W"],
      ]) {
        const d = models
          .map(([, d]) => d)
          .sort((a, b) => a[field] - b[field])[0];
        if (d[field] > frame[field])
          reasons.push(
            name +
              "候选中" +
              label +
              "需求最低的 " +
              d.name +
              " 仍需 " +
              d[field] +
              " " +
              unit +
              "，超过整机 " +
              frame[field] +
              " " +
              unit +
              "。",
          );
      }
    }
    if (!reasons.length)
      reasons.push("满足温度和量程的设备无法在整机载荷、供电预算内同时装入。");
  }
  return {
    best,
    reasons,
    status: !current.issues.length
      ? "当前达标"
      : best.fewest
        ? "调整可达标"
        : "现有库无解",
  };
}
if (typeof module !== "undefined") module.exports = findPlans;
