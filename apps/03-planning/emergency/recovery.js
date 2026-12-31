// The same legs drive the map, the clock, energy accounting and the review.
// Coordinates are local metres east/south. Flight and hover cost one second per second.
const recovery = ((base) => {
  const units = {
    A: { home: [-600, 150], endurance: 1140 },
    B: { home: base.units.B.home, endurance: 720 },
    C: { home: [600, 450], endurance: 1200 },
  };
  const points = [[-660, -495], ...base.patrol.slice(1)];
  const speed = 5,
    patrolSpeed = 2.5,
    incident = 60;
  const cases = {
    basic: { fire: [0, 0], release: 0, due: 240, deadline: 720 },
    advanced: { fire: [0, 0], release: 270, due: 240, deadline: 780 },
    exam: { fire: [60, 45], release: 450, due: 225, deadline: 900 },
    exam2: { fire: [60, 45], release: 360, due: 225, deadline: 870 },
  };
  const config = (s) => cases[s.variant === 2 ? "exam2" : s.level];
  const seconds = (a, b, v = speed) =>
    Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / v);
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const pathTime = (origin, route) =>
    route.reduce(
      (sum, p, i) => sum + seconds(i ? route[i - 1] : origin, p, patrolSpeed),
      0,
    );
  const baseline = pathTime(units.B.home, points);
  const flying = (s) =>
    ["patrol", "emergency", "waiting", "joining", "resuming"].includes(s.stage);

  function start(level, variant = 1) {
    return {
      exercise: "recovery",
      level: ["advanced", "exam"].includes(level) ? level : "basic",
      variant: level === "exam" && Number(variant) === 2 ? 2 : 1,
      stage: "brief",
      time: 0,
      until: 0,
      owner: "B",
      legs: [],
      visits: [],
      events: [],
      stop: null,
      report: null,
      replacement: null,
      restored: null,
      finished: null,
      abandoned: false,
    };
  }
  function position(s, id, time = s.time) {
    const leg = s.legs.findLast((l) => l.id === id && l.start <= time);
    return leg
      ? base.interpolate(
          leg.from,
          leg.to,
          (time - leg.start) / (leg.end - leg.start),
        )
      : units[id].home;
  }
  function remaining(s, id, time = s.time) {
    return (
      units[id].endurance -
      s.legs.reduce(
        (spent, l) =>
          spent +
          (l.id === id ? Math.max(0, Math.min(time, l.end) - l.start) : 0),
        0,
      )
    );
  }
  function reserve(s, id, time = s.time) {
    return (
      remaining(s, id, time) - seconds(position(s, id, time), units[id].home)
    );
  }
  function log(s, kind, info = {}) {
    s.events.push({ time: s.time, kind, ...info });
  }
  function move(s, stage, until) {
    s.stage = stage;
    s.until = until;
  }
  // Each plane has a single ordered sequence of half-open occupancy intervals.
  function leg(s, id, kind, start, to, duration, index) {
    const from = position(s, id, start);
    const last = s.legs.findLast((l) => l.id === id);
    const end = start + duration;
    if (
      duration <= 0 ||
      (last && last.end > start) ||
      remaining(s, id, start) < duration + seconds(to, units[id].home)
    )
      throw Error("Invalid flight segment: " + id + " " + kind);
    s.legs.push({ id, kind, start, end, from, to, index });
    return end;
  }
  function accept(s) {
    if (s.stage !== "brief") return false;
    const { release } = config(s);
    if (release) {
      const [x, y] = units.A.home;
      leg(s, "A", "busy", 0, [x + (speed * release) / 2, y], release / 2);
      leg(s, "A", "busy", release / 2, units.A.home, release / 2);
    }
    const first = leg(
      s,
      "B",
      "patrol",
      0,
      points[0],
      seconds(units.B.home, points[0], patrolSpeed),
      1,
    );
    const fraction =
      (incident - first) / seconds(points[0], points[1], patrolSpeed);
    leg(
      s,
      "B",
      "patrol",
      first,
      base.interpolate(points[0], points[1], fraction),
      incident - first,
    );
    move(s, "patrol", incident);
    return true;
  }
  function response(s, delay) {
    const { fire } = config(s);
    const duration = seconds(position(s, "B"), fire);
    const eta = s.time + delay + duration;
    const back = seconds(fire, units.B.home);
    return {
      delay,
      duration,
      eta,
      back,
      reserve: remaining(s, "B") - delay - duration - back,
    };
  }
  function dispatch(s, delay) {
    if (s.stage !== "dispatch" || ![0, 60].includes(delay)) return false;
    const plan = response(s, delay);
    if (plan.reserve < 0) return false;
    if (delay) leg(s, "B", "hold", s.time, s.stop.point, delay);
    leg(s, "B", "dispatch", s.time + delay, config(s).fire, plan.duration);
    log(s, "dispatch", plan);
    move(s, "emergency", plan.eta);
    return true;
  }
  // A forecast made while A is busy uses its release position and battery,
  // never its mid-flight position or an instantaneous cancellation.
  function estimate(s, id) {
    const available = id === "A" ? Math.max(s.time, config(s).release) : s.time;
    const wait = available - s.time;
    const origin = position(s, id, available);
    const transit = seconds(origin, s.stop.point);
    const route = points.slice(s.stop.next - 1);
    const patrol = pathTime(s.stop.point, route);
    const back = seconds(route.at(-1), units[id].home);
    const battery = remaining(s, id, available);
    const needed = transit + patrol + back;
    return {
      id,
      available,
      wait,
      origin,
      transit,
      patrol,
      back,
      battery,
      needed,
      reserve: battery - needed,
      join: available + transit,
      finish: available + transit + patrol,
    };
  }
  function waitForA(s) {
    if (s.stage !== "recover") return false;
    const { wait, available } = estimate(s, "A");
    if (!wait || reserve(s, "B") < wait) return false;
    leg(s, "B", "hold", s.time, position(s, "B"), wait);
    log(s, "wait", { available });
    move(s, "waiting", available);
    return true;
  }
  // Compare the two plans at the report, before any later waiting or flights.
  function compare(s) {
    if (s.finished === null) return null;
    const atReport = {
      ...s,
      time: s.report.time,
      legs: s.legs.filter((l) => l.kind === "busy" || l.end <= s.report.time),
    };
    const direct = reserve(atReport, "B");
    const plan = (id) => {
      const p = estimate(atReport, id);
      return { ...p, bReserve: direct - p.wait };
    };
    return { a: plan("A"), c: plan("C") };
  }
  function relieve(s, id) {
    if (s.stage !== "recover" || !Object.hasOwn(units, id)) return false;
    const plan = estimate(s, id);
    if (plan.wait || plan.reserve < 0) return false;
    s.replacement = id;
    leg(s, id, "join", s.time, s.stop.point, plan.transit);
    if (id !== "B")
      leg(
        s,
        "B",
        "home",
        s.time,
        units.B.home,
        seconds(position(s, "B"), units.B.home),
      );
    log(s, "relieve", plan);
    move(s, "joining", plan.join);
    return true;
  }
  function resumePatrol(s) {
    if (
      s.stage !== "handover" ||
      !same(position(s, s.replacement), s.stop.point)
    )
      return false;
    s.owner = s.replacement;
    s.restored = s.time;
    let t = s.time;
    for (let i = s.stop.next - 1; i < points.length; i++) {
      const duration = seconds(position(s, s.owner, t), points[i], patrolSpeed);
      t = leg(s, s.owner, "resume", t, points[i], duration, i + 1);
    }
    log(s, "resume", { id: s.owner, next: s.stop.next });
    move(s, "resuming", t);
    return true;
  }
  function abandon(s) {
    if (!["recover", "handover"].includes(s.stage)) return false;
    s.abandoned = true;
    log(s, "abandon");
    move(s, "done", s.time);
    return true;
  }
  function step(s, delta) {
    if (!flying(s) || !(delta > 0)) return;
    const target = Math.min(s.time + delta, s.until);
    // Close earlier work first, then record point arrivals/reports, then stop
    // for a new decision. This order also applies when fast-forwarding.
    const completed = s.legs
      .filter((l) => l.end > s.time && l.end <= target)
      .sort(
        (a, b) =>
          a.end - b.end ||
          Number(b.kind === "busy") - Number(a.kind === "busy"),
      );
    for (const l of completed) {
      s.time = l.end;
      if (l.kind === "busy" && l.end === config(s).release)
        log(s, "release", { id: l.id });
      if (l.kind === "home") log(s, "land", { id: l.id });
      if (l.index) {
        s.visits.push({ index: l.index, time: s.time, id: l.id });
        log(s, "point", { index: l.index, id: l.id });
      }
    }
    s.time = target;
    if (target < s.until) return;
    switch (s.stage) {
      case "patrol":
        s.stop = {
          id: s.owner,
          time: target,
          point: position(s, s.owner),
          next: s.visits.length + 1,
          remaining: remaining(s, s.owner),
        };
        s.owner = null;
        log(s, "stop", s.stop);
        s.stage = "dispatch";
        break;
      case "emergency":
        s.report = { id: "B", time: target };
        log(s, "report", {
          id: "B",
          remaining: remaining(s, "B"),
          reserve: reserve(s, "B"),
        });
        s.stage = "recover";
        break;
      case "waiting":
        s.stage = "recover";
        break;
      case "joining":
        log(s, "join", { id: s.replacement });
        s.stage = "handover";
        break;
      case "resuming":
        s.finished = target;
        log(s, "finish", { id: s.owner });
        s.stage = "done";
        break;
    }
  }
  function assess(s) {
    const { due, deadline } = config(s);
    const legal = base.ids.every((id) => {
      const legs = s.legs.filter((l) => l.id === id);
      return legs.every(
        (l, i) =>
          l.start < l.end &&
          (i === 0
            ? same(units[id].home, l.from)
            : legs[i - 1].end <= l.start && same(legs[i - 1].to, l.from)) &&
          remaining(s, id, l.end) >= seconds(l.to, units[id].home),
      );
    });
    const transfer = s.legs.find((l) => l.kind === "join");
    const resumed = s.legs.find((l) => l.kind === "resume");
    const complete =
      s.restored !== null &&
      transfer?.id === s.replacement &&
      transfer.end === s.restored &&
      same(transfer.to, s.stop.point) &&
      resumed?.start === s.restored &&
      same(resumed.from, s.stop.point) &&
      s.visits.length === points.length &&
      s.visits.every(
        (v, i) =>
          v.index === i + 1 &&
          v.id === (v.index < s.stop.next ? s.stop.id : s.replacement) &&
          s.legs.some(
            (l) => l.index === v.index && l.id === v.id && l.end === v.time,
          ) &&
          same(position(s, v.id, v.time), points[i]),
      );
    const checks = [
      !!s.report && s.report.time <= due,
      complete,
      legal,
      s.finished !== null && s.finished <= deadline,
    ];
    return {
      checks,
      score: checks.filter(Boolean).length,
      passed: checks.every(Boolean),
      interruption: s.stop ? (s.restored ?? s.time) - s.stop.time : null,
      delay: s.finished === null ? null : s.finished - baseline,
    };
  }
  return {
    units,
    points,
    speed,
    patrolSpeed,
    incident,
    baseline,
    config,
    start,
    accept,
    position,
    remaining,
    reserve,
    flying,
    response,
    dispatch,
    estimate,
    compare,
    waitForA,
    relieve,
    resumePatrol,
    abandon,
    step,
    assess,
  };
})(typeof module === "undefined" ? mission : require("./lesson.js"));
if (typeof module !== "undefined") module.exports = recovery;
