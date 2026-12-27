// Local east/south coordinates in metres. All times are simulation seconds.
const mission = (() => {
  const fire = [0, 0];
  const units = {
    A: { home: [-320, 240], speed: 400 / 120, endurance: 480, thermal: false },
    B: { home: [-720, -540], speed: 5, endurance: 720, thermal: true },
    C: { home: [900, 480], speed: 3.4, endurance: 960, thermal: true },
  };
  const ids = Object.keys(units);
  const patrol = [units.B.home, [-360, -270], [-360, -540], units.B.home];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function interpolate(a, b, fraction) {
    const k = Math.max(0, Math.min(1, fraction));
    return a.map((x, i) => x + (b[i] - x) * k);
  }
  // B patrols at 2.5 m/s. After a minute it is 750 m from the incident.
  function patrolPosition(time) {
    let metres = time * 2.5;
    for (let i = 1; i < patrol.length; i++) {
      const length = dist(patrol[i - 1], patrol[i]);
      if (metres <= length)
        return interpolate(patrol[i - 1], patrol[i], metres / length);
      metres -= length;
    }
    return patrol.at(-1);
  }
  function start() {
    return {
      stage: "brief",
      time: 0,
      deadline: 360,
      first: null,
      second: null,
      due: null,
      events: [],
    };
  }
  const owner = (s) => s.second || s.first;
  const deciding = (s) => ["pick", "update"].includes(s.stage);
  const flying = (s) => ["outbound", "final"].includes(s.stage);
  const interrupted = (s) => s.first === "B" || s.second === "B";
  const changed = (s) => s.second && s.first !== s.second;
  function position(s, id) {
    const base = units[id].home;
    if (id === "A") return base;
    if (changed(s) && id === s.first) {
      if (id === "B" && s.time >= 120) return patrolPosition(s.time - 120);
      const turn = interpolate(
        base,
        fire,
        (60 * units[id].speed) / dist(base, fire),
      );
      return interpolate(turn, base, (s.time - 60) / 60);
    }
    if (id === owner(s)) {
      const start = changed(s) ? 60 : 0;
      const origin = id === "B" ? patrolPosition(start) : base;
      return interpolate(origin, fire, (s.time - start) / (s.due - start));
    }
    return id === "B" ? patrolPosition(s.time) : base;
  }
  function status(s, id) {
    if (id === owner(s)) return s.stage === "done" ? "已回传" : "赴火场";
    if (changed(s) && id === s.first && s.time < 120)
      return id === "C" ? "返回待命点" : "返回巡检线";
    if (id === "B") return "巡检中";
    return "空闲";
  }
  function estimate(s, id) {
    const u = units[id],
      here = position(s, id);
    const arrival = Math.round(s.time + dist(here, fire) / u.speed);
    const eta = u.thermal ? arrival : null;
    const needed = Math.round(
      (dist(here, fire) + dist(fire, u.home)) / u.speed,
    );
    const spent =
      id === "B"
        ? s.time
        : id === "C" && owner(s) === "C"
          ? s.time - (changed(s) ? 60 : 0)
          : id === "C" && s.first === "C"
            ? Math.min(s.time, 120)
            : 0;
    const remaining = Math.round(u.endurance - spent);
    return {
      arrival,
      eta,
      remaining,
      needed,
      eligible: u.thermal && remaining >= needed,
    };
  }
  const timely = (seconds, deadline) => seconds <= deadline;
  function log(s, note) {
    s.events.push({ time: s.time, note });
  }
  function accept(s) {
    if (s.stage !== "brief") return;
    s.stage = "pick";
    log(s, "接单，首帧回传截止 06:00。");
  }
  function confirm(s, id) {
    if (!deciding(s) || !ids.includes(id)) return false;
    const { eligible, eta } = estimate(s, id);
    if (!eligible) {
      log(
        s,
        id +
          " 机未派出，" +
          (units[id].thermal
            ? "往返续航不足。"
            : "仅有可见光，无法回传热成像。"),
      );
      return false;
    }
    if (s.stage === "pick") {
      s.first = id;
      log(
        s,
        id === "C"
          ? "首派 C，预计 05:00。按当时的 06:00 截止，按时且保留巡检，是优先方案。"
          : "首派 B，预计 03:00。满足当时的 06:00 截止，但 C 也能按时且不影响巡检。",
      );
      s.stage = "outbound";
    } else {
      s.second = id;
      log(
        s,
        id === "B"
          ? id === s.first
            ? "维持 B，03:00 仍达标，无需改派。"
            : "改派 B，03:30 能达标。暂停巡检，C 返回待命点。"
          : id === s.first
            ? "维持 C，预计 05:00，超过新截止。此时改派 B 可在 03:30 回传。"
            : "改派 C，预计 06:00，超过新截止。维持 B 本可达标，且巡检已中断。",
      );
      s.stage = "final";
    }
    s.due = eta;
    return true;
  }
  function step(s, seconds) {
    if (!flying(s) || seconds <= 0) return;
    const target = s.stage === "outbound" ? 60 : s.due;
    s.time = Math.min(target, s.time + seconds);
    if (s.time !== target) return;
    if (s.stage === "outbound") {
      s.stage = "update";
      s.deadline = 240;
      log(s, "现场更新，截止由 06:00 提前至 04:00，暂停复核。");
    } else {
      s.stage = "done";
      log(s, owner(s) + " 机首帧热成像已回传，训练结束。");
    }
  }
  return {
    start,
    owner,
    deciding,
    flying,
    interrupted,
    changed,
    position,
    status,
    estimate,
    accept,
    confirm,
    step,
    timely,
    units,
    ids,
    patrol,
    fire,
  };
})();
if (typeof module !== "undefined") module.exports = mission;
