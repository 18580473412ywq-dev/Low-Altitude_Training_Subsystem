// Coordinates in metres (east, south). Releases, deadlines and ETAs share one clock.
const dual = ((base) => {
  const jobs = {
    fire: {
      name: "街区火情",
      short: "火情",
      payload: "热成像",
      sensor: "thermal",
      point: base.fire,
      release: 0,
      deadline: 240,
    },
    road: {
      name: "道路积水",
      short: "积水",
      payload: "可见光",
      sensor: "visible",
      point: [-720, -60],
      release: 0,
      deadline: 150,
    },
  };
  const levels = {
    basic: jobs,
    advanced: {
      road: jobs.road,
      fire: { ...jobs.fire, release: 60 },
    },
    exam: {
      fire: { ...jobs.fire, point: [390, 208], deadline: 180 },
      road: { ...jobs.road, point: [-720, -180], deadline: 90 },
    },
  };
  const secondExam = {
    fire: { ...jobs.fire, point: [-120, -90], deadline: 160 },
    road: { ...jobs.road, point: [-640, 0], deadline: 130 },
  };
  const keys = Object.keys(jobs);
  const job = (s, key) => (s.variant === 2 ? secondExam : levels[s.level])[key];
  const available = (s) =>
    Object.keys(levels[s.level]).filter((k) => job(s, k).release <= s.time);
  const assigned = (s, id) => keys.find((key) => s.plan[key] === id);
  const flight = (s, key) => s.flights.find((f) => f.key === key);
  const report = (s, key) => s.reports.find((r) => r.key === key);
  function start(level = "basic", variant = 1) {
    if (!Object.hasOwn(levels, level)) level = "basic";
    return {
      exercise: "multi",
      level,
      variant: level === "exam" && Number(variant) === 2 ? 2 : 1,
      stage: "brief",
      time: 0,
      focus: level === "advanced" ? "road" : "fire",
      plan: { fire: null, road: null },
      flights: [],
      reports: [],
    };
  }
  function accept(s) {
    if (s.stage === "brief") s.stage = "pick";
  }
  function position(s, id) {
    const f = s.flights.find((item) => item.id === id);
    if (!f)
      return id === "B" ? base.patrolPosition(s.time) : base.units[id].home;
    return base.interpolate(
      f.origin,
      job(s, f.key).point,
      (s.time - f.start) / (f.eta - f.start),
    );
  }
  function estimate(s, key, id) {
    const task = job(s, key),
      u = base.unit(s, id),
      origin = position(s, id);
    const { travel, needed } = base.trip(u, origin, task.point);
    const eta = Math.round(s.time + travel);
    // Before dispatch B is on patrol. A and C wait on the ground.
    const remaining = u.endurance - (id === "B" ? s.time : 0);
    const other = keys.find((k) => k !== key && s.plan[k] === id);
    let issue = "";
    if (task.release > s.time) issue = "任务尚未下发";
    else if (flight(s, key)) issue = "任务已执行";
    else if (!u[task.sensor]) issue = "缺少" + task.payload;
    else if (other) issue = "已分配给" + job(s, other).short;
    else if (remaining < needed) issue = "续航不足";
    return {
      origin,
      distance: Math.round(travel * u.speed),
      duration: Math.round(travel),
      eta,
      remaining,
      needed,
      issue,
      onTime: base.timely(eta, task.deadline),
    };
  }
  function assign(s, key, id) {
    if (s.stage !== "pick" || !keys.includes(key) || !base.ids.includes(id))
      return "无法更改任务";
    const { issue } = estimate(s, key, id);
    if (issue) return id + " 机" + issue;
    s.plan[key] = s.plan[key] === id ? null : id;
    s.focus = available(s).find((k) => !s.plan[k]) || key;
    return "";
  }
  // Occupancy is [dispatch, report). Adjacent intervals do not overlap.
  function overlaps(flights) {
    return flights.some((a, index) =>
      flights
        .slice(index + 1)
        .some((b) => a.id === b.id && a.start < b.eta && b.start < a.eta),
    );
  }
  function valid(s) {
    if (s.stage !== "pick") return false;
    const released = available(s);
    if (released.length <= s.flights.length) return false;
    return keys.every((key) => {
      const id = s.plan[key];
      if (!released.includes(key)) return !id;
      const f = flight(s, key);
      if (f) return f.id === id;
      return base.ids.includes(id) && !estimate(s, key, id).issue;
    });
  }
  function execute(s) {
    if (!valid(s)) return false;
    // Keep the actual origin and the estimate known at each decision.
    const batch = available(s)
      .filter((key) => !flight(s, key))
      .map((key) => {
        const id = s.plan[key];
        const { origin, eta } = estimate(s, key, id);
        const alternative = base.ids.find(
          (other) => other !== id && !estimate(s, key, other).issue,
        );
        const backup = alternative
          ? { id: alternative, eta: estimate(s, key, alternative).eta }
          : null;
        const busy = base.ids.find(
          (other) =>
            other !== id && estimate(s, key, other).issue.startsWith("已分配"),
        );
        const blocked = busy ? { id: busy, key: assigned(s, busy) } : null;
        return { key, id, start: s.time, origin, eta, backup, blocked };
      });
    if (overlaps([...s.flights, ...batch])) return false;
    s.flights.push(...batch);
    s.stage = "run";
    return true;
  }
  function pending(s) {
    return s.flights
      .filter((f) => !report(s, f.key))
      .sort((a, b) => a.eta - b.eta);
  }
  function nextEvent(s) {
    const release = Math.min(
      ...keys.map((k) => job(s, k).release).filter((t) => t > s.time),
    );
    const first = pending(s)[0];
    if (release < Infinity && (!first || release <= first.eta))
      return { type: "release", time: release };
    if (first) return { type: "report", time: first.eta, key: first.key };
    return null;
  }
  function step(s, seconds) {
    if (s.stage !== "run" || seconds <= 0) return;
    const next = nextEvent(s);
    s.time = Math.min(s.time + seconds, next.time);
    if (s.time < next.time) return;
    for (const { key, id, eta } of pending(s)) {
      if (eta > s.time) break;
      s.reports.push({
        key,
        id,
        time: eta,
        onTime: base.timely(eta, job(s, key).deadline),
      });
    }
    if (next.type === "release") {
      s.focus = available(s).find((k) => !s.plan[k]);
      s.stage = "pick";
    } else {
      s.stage = s.reports.length === keys.length ? "done" : "report";
    }
  }
  function assess(s) {
    const score = keys.filter((key) => report(s, key)?.onTime).length;
    const conflict = overlaps(s.flights);
    return { score, conflict, passed: score === keys.length && !conflict };
  }
  // Re-run feasible alternatives after the exercise. Never add later events
  // to the dispatch snapshots or reveal them to the learner before release.
  function comparisons(s) {
    if (s.stage !== "done") return [];
    const results = [];
    for (const road of base.ids) {
      for (const fire of base.ids) {
        const trial = start(s.level, s.variant);
        accept(trial);
        if (assign(trial, "road", road)) continue;
        if (!available(trial).includes("fire")) {
          execute(trial);
          step(trial, Infinity);
        }
        if (assign(trial, "fire", fire) || !execute(trial)) continue;
        step(trial, Infinity);
        if (trial.stage === "report") {
          trial.stage = "run";
          step(trial, Infinity);
        }
        results.push(trial);
      }
    }
    return results.sort(
      (a, b) => assess(b).score - assess(a).score || a.time - b.time,
    );
  }
  return {
    jobs,
    keys,
    job,
    available,
    start,
    accept,
    assigned,
    flight,
    report,
    estimate,
    assign,
    valid,
    execute,
    pending,
    nextEvent,
    step,
    position,
    assess,
    comparisons,
  };
})(typeof module === "undefined" ? mission : require("./lesson.js"));
if (typeof module !== "undefined") module.exports = dual;
