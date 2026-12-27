// Local east/south coordinates in metres. All times are simulation seconds.
const mission = (() => {
  const fire = [0, 0];
  const units = {
    A: { home: [-320, 240], speed: 400 / 120, endurance: 480, thermal: false },
    B: { home: [-720, -540], speed: 5, endurance: 720, thermal: true },
    C: { home: [900, 480], speed: 3.4, endurance: 960, thermal: true },
  };
  // All exercises share the same geometry, patrol and emergency speeds.
  const fleets = {
    standard: units,
    multi: {
      A: { ...units.A, visible: true },
      B: { ...units.B, visible: true },
      C: { ...units.C, visible: false },
    },
    endurance: {
      A: { ...units.A, thermal: true, endurance: 210 },
      B: { ...units.B, endurance: 390 },
      C: { ...units.C, endurance: 600 },
    },
  };
  const unit = (s, id) => fleets[s.exercise][id];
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
  function start(exercise = "standard") {
    return {
      exercise,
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
      return id === "B" ? "返回巡检线" : "返回待命点";
    if (id === "B") return "巡检中";
    return "空闲";
  }
  function trip(u, here, target) {
    const travel = dist(here, target) / u.speed;
    const back = dist(target, u.home) / u.speed;
    return {
      travel,
      returnTime: Math.round(back),
      needed: Math.round(travel + back),
    };
  }
  function estimate(s, id) {
    const u = unit(s, id),
      here = position(s, id);
    const { travel, needed, returnTime } = trip(u, here, fire);
    const arrival = Math.round(s.time + travel);
    const eta = u.thermal ? arrival : null;
    const spent =
      id === "B"
        ? s.time
        : owner(s) === id
          ? s.time - (changed(s) ? 60 : 0)
          : s.first === id
            ? Math.min(s.time, 120)
            : 0;
    const remaining = Math.round(u.endurance - spent);
    return {
      arrival,
      eta,
      remaining,
      needed,
      reserve: remaining - needed,
      returnTime,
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
    log(s, "接受任务，截止 06:00");
  }
  function confirm(s, id) {
    if (!deciding(s) || !ids.includes(id)) return false;
    const { eligible, eta, reserve } = estimate(s, id);
    if (!eligible) {
      log(
        s,
        id +
          " 未派出，" +
          (reserve < 0 ? "往返缺 " + -reserve + " 秒" : "缺少热成像"),
      );
      return false;
    }
    if (s.stage === "pick") {
      s.first = id;
      log(
        s,
        id === "C"
          ? "派出 C，预计 05:00，巡检继续"
          : "派出 B，巡检暂停，C 也能按时",
      );
      s.stage = "outbound";
    } else {
      s.second = id;
      log(
        s,
        id === "B"
          ? id === s.first
            ? "维持 B，仍能按时回传"
            : "改派 B 以赶上新时限，C 返航"
          : id === s.first
            ? "维持 C，备选 B 可在 03:30 回传"
            : "改派 C，B 原可按时回传",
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
      log(s, "截止提前至 04:00");
    } else {
      s.stage = "done";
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
    trip,
    interpolate,
    patrolPosition,
    units,
    unit,
    ids,
    patrol,
    fire,
  };
})();
if (typeof module !== "undefined") module.exports = mission;
