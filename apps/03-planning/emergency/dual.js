// One clock, two assignments. Execute to the next report, then wait for acknowledgement.
const dual = ((base) => {
  const jobs = {
    fire: {
      name: "街区火情",
      short: "火情",
      payload: "热成像",
      sensor: "thermal",
      point: base.fire,
      deadline: 240,
    },
    road: {
      name: "道路积水",
      short: "积水",
      payload: "可见光",
      sensor: "visible",
      point: [-720, -60],
      deadline: 150,
    },
  };
  const keys = Object.keys(jobs);
  function start() {
    return {
      exercise: "multi",
      stage: "brief",
      time: 0,
      focus: "fire",
      plan: { fire: null, road: null },
      reports: [],
    };
  }
  function accept(s) {
    if (s.stage === "brief") s.stage = "pick";
  }
  const assigned = (s, id) => keys.find((key) => s.plan[key] === id);
  const report = (s, key) => s.reports.find((r) => r.key === key);
  function estimate(s, key, id) {
    const job = jobs[key],
      u = base.unit(s, id);
    const { travel, needed } = base.trip(u, u.home, job.point);
    const eta = Math.round(travel);
    const other = assigned(s, id);
    let issue = "";
    if (!u[job.sensor]) issue = "缺少" + job.payload;
    else if (u.endurance < needed) issue = "续航不足";
    else if (other && other !== key) issue = "已分配给" + jobs[other].short;
    return { eta, needed, issue, onTime: base.timely(eta, job.deadline) };
  }
  function assign(s, key, id) {
    if (s.stage !== "pick" || !keys.includes(key) || !base.ids.includes(id))
      return "无法更改任务";
    const { issue } = estimate(s, key, id);
    if (issue) return id + " 机" + issue;
    s.plan[key] = s.plan[key] === id ? null : id;
    s.focus = keys.find((k) => !s.plan[k]) || key;
    return "";
  }
  function valid(s) {
    return (
      new Set(Object.values(s.plan)).size === keys.length &&
      keys.every(
        (key) =>
          base.ids.includes(s.plan[key]) &&
          !estimate(s, key, s.plan[key]).issue,
      )
    );
  }
  function execute(s) {
    if (s.stage !== "pick" || !valid(s)) return false;
    s.stage = "run";
    return true;
  }
  function pending(s) {
    return keys
      .filter((key) => !report(s, key))
      .map((key) => {
        const id = s.plan[key];
        const { eta } = estimate(s, key, id);
        return { key, id, eta };
      })
      .sort((a, b) => a.eta - b.eta);
  }
  function step(s, seconds) {
    if (s.stage !== "run" || seconds <= 0) return;
    const next = pending(s);
    s.time = Math.min(s.time + seconds, next[0].eta);
    for (const { key, id, eta } of next) {
      if (eta > s.time) break;
      s.reports.push({
        key,
        id,
        time: eta,
        onTime: base.timely(eta, jobs[key].deadline),
      });
    }
    if (s.time === next[0].eta)
      s.stage = s.reports.length === keys.length ? "done" : "report";
  }
  function position(s, id) {
    const key = assigned(s, id),
      home = base.units[id].home;
    if (!key) return id === "B" ? base.patrolPosition(s.time) : home;
    return base.interpolate(
      home,
      jobs[key].point,
      s.time / estimate(s, key, id).eta,
    );
  }
  return {
    jobs,
    keys,
    start,
    accept,
    assigned,
    report,
    estimate,
    assign,
    valid,
    execute,
    pending,
    step,
    position,
  };
})(typeof module === "undefined" ? mission : require("./lesson.js"));
if (typeof module !== "undefined") module.exports = dual;
