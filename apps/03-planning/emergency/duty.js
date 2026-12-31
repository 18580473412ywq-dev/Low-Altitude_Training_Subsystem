// One clock for the patrol, the emergency sorties and the shared passage.
// All times are simulated seconds. Legs reserve [start, end); a booking isn't
// evidence of a delivery. Only the arrival handler writes completion records.
const duty = (() => {
  const settings = {
    basic: { fire: 90, med: null, patrol: 140 },
    advanced: { fire: 90, med: 125, patrol: 145 },
    exam: { fire: 82, med: 120, patrol: 167 },
    exam2: { fire: 110, med: 100, patrol: 155 },
  };
  const config = (s) => settings[s.variant === 2 ? "exam2" : s.level];
  const alertAt = 50,
    crossing = 40,
    bypass = 65,
    lastMile = 10;
  const approach = { A: 20, B: 10 };
  const connect = { A: 20, B: 0, C: 10 };
  const interval = { A: 25, B: 15, C: 12 };
  const initial = { A: "H", B: "P0", C: "E" };
  const leg = (id, from, to, start, duration, kind) => ({
    id,
    from,
    to,
    start,
    end: start + duration,
    kind,
  });
  const flying = (s) => s.stage === "run";
  const live = (s, l) => l.start <= s.time && s.time < l.end;
  const occupied = (s) => s.legs.find((l) => l.kind === "direct" && live(s, l));
  const eta = (s, to) => s.legs.find((l) => l.to === to)?.end;
  const note = (s, text) => s.log.push({ time: s.time, text });
  function start(level, variant) {
    return {
      exercise: "duty",
      level: ["advanced", "exam"].includes(level) ? level : "basic",
      variant: level === "exam" ? (Number(variant) === 2 ? 2 : 1) : null,
      time: 0,
      stage: "brief",
      choice: null,
      pilot: null,
      relief: null,
      interrupt: null,
      alert: false,
      refused: null,
      fire: null,
      med: null,
      joined: null,
      resumed: null,
      abandoned: false,
      visits: [],
      legs: [],
      log: [],
      decisions: [],
    };
  }
  function accept(s) {
    if (s.stage !== "brief") return false;
    s.stage = "run";
    s.legs.push(
      leg("B", "P0", "P1", 0, 10, "patrol"),
      leg("B", "P1", "X", 10, 10, "patrol"),
    );
    note(s, "B 开始巡检");
    return true;
  }
  function position(s, id) {
    const active = s.legs.find((l) => l.id === id && live(s, l));
    if (active)
      return {
        from: active.from,
        to: active.to,
        t: (s.time - active.start) / (active.end - active.start),
      };
    const at =
      s.legs.findLast((l) => l.id === id && l.end <= s.time)?.to ?? initial[id];
    return { from: at, to: at, t: 0 };
  }
  function options(s) {
    switch (s.stage) {
      case "dispatch":
        return ["A", "B"];
      case "route":
        return ["direct", "bypass"];
      case "traffic":
        return occupied(s) ? ["queue", "bypass", "force"] : ["queue", "bypass"];
      case "relief":
        return [s.pilot === "A" ? "B" : "A", ...(eta(s, "M") ? ["C"] : [])];
      case "resume":
        return ["continue"];
      default:
        return [];
    }
  }
  function select(s, key) {
    if (!options(s).includes(key)) return false;
    s.choice = key;
    return true;
  }
  function preview(s, key = s.choice) {
    if (!options(s).includes(key)) return null;
    const t = s.time;
    if (s.stage === "dispatch") {
      const origin = position(s, key).to;
      const gate = t + approach[key];
      return {
        legs: [leg(key, origin, "W", t, approach[key], "approach")],
        gate,
        direct: gate + crossing + lastMile,
        bypass: gate + bypass + lastMile,
      };
    }
    if (s.stage === "route" || s.stage === "traffic") {
      const east = s.stage === "route",
        id = east ? s.pilot : "C";
      const from = east ? "W" : "E",
        to = east ? "E" : "W";
      const entry = key === "queue" ? (occupied(s)?.end ?? t) : t;
      const detour = key === "bypass";
      const lane = leg(
        id,
        from,
        to,
        entry,
        detour ? bypass : crossing,
        detour ? "bypass" : "direct",
      );
      const last = leg(
        id,
        to,
        east ? "F" : "M",
        lane.end,
        lastMile,
        east ? "fire" : "med",
      );
      return { legs: [lane, last], entry, exit: lane.end, eta: last.end };
    }
    const id = s.stage === "resume" ? s.relief : key;
    const from = id === "C" ? "M" : id === "A" ? "H" : "X";
    const depart = id === "C" ? Math.max(t, eta(s, "M")) : t;
    const join = s.stage === "resume" ? t : depart + connect[id];
    const finish = join + 3 * interval[id];
    const legs =
      s.stage === "resume"
        ? ["X", "P2", "P3"].map((p, i) =>
            leg(
              id,
              p,
              "P" + (i + 2),
              join + i * interval[id],
              interval[id],
              "patrol",
            ),
          )
        : connect[id]
          ? [leg(id, from, "X", depart, connect[id], "connect")]
          : [];
    return { legs, depart, join, finish };
  }

  const overlap = (a, b) => a.start < b.end && b.start < a.end;
  function clash(a, b) {
    return (
      (a.id === b.id || (a.kind === "direct" && b.kind === "direct")) &&
      overlap(a, b)
    );
  }
  function arrive(s) {
    s.joined = s.time;
    s.stage = "resume";
    note(s, s.relief + " 在断点 X 就位，等待确认");
  }
  function commit(s) {
    const action = s.choice,
      p = preview(s);
    if (!p) return false;
    const stage = s.stage;
    s.decisions.push({ stage, time: s.time, action });
    s.stage = "run";
    s.choice = null;
    const locked = occupied(s);
    if (locked && p.legs.some((l) => clash(l, locked))) {
      s.refused = { time: s.time, id: locked.id, until: locked.end };
      note(s, "C 申请立即直入被拒，未起飞");
      return true;
    }
    s.legs.push(...p.legs);
    if (stage === "dispatch") {
      s.pilot = action;
      note(s, action + " 赴西口，承担火情侦察");
    } else if (stage === "route" || stage === "traffic") {
      const lane = p.legs[0];
      if (lane.start > s.time)
        note(s, "C 排队等候 " + (lane.start - s.time) + " 秒");
      else
        note(
          s,
          lane.id + (lane.kind === "direct" ? " 进入共享段" : " 进入绕行线"),
        );
    } else if (stage === "relief") {
      s.relief = action;
      note(
        s,
        "指定 " +
          action +
          " 接巡" +
          (p.depart > s.time ? "，待药品交付后出发" : ""),
      );
      if (p.join === s.time) arrive(s);
    } else {
      s.resumed = s.time;
      note(s, s.relief + " 从 X 续巡，下一点 P2");
    }
    return true;
  }
  function abandon(s) {
    if (!["relief", "resume"].includes(s.stage)) return false;
    s.choice = null;
    s.abandoned = true;
    s.stage = "done";
    note(s, "提前交卷，未确认续巡");
    return true;
  }
  function next(s) {
    if (!flying(s)) return s.time;
    const times = s.legs.flatMap((l) => [l.start, l.end]);
    if (config(s).med && !s.alert) times.push(alertAt);
    return Math.min(...times.filter((t) => t > s.time));
  }
  function processEvent(s) {
    // Finish occupied segments first. A stop freezes the clock even if the
    // caller requested a jump past this decision.
    for (const l of s.legs) {
      if (l.end !== s.time) continue;
      if (l.kind === "direct") note(s, l.id + " 释放共享段");
      if (l.kind === "bypass") note(s, l.id + " 飞出绕行线");
      if (l.to === "W" && l.kind === "approach") {
        s.stage = "route";
        note(s, l.id + " 到达西口");
      } else if (l.to === "F") {
        s.fire = s.time;
        s.stage = "relief";
        note(s, l.id + " 回传热像，留守火点");
      } else if (l.to === "M") {
        s.med = s.time;
        note(s, "C 交付药品并释放");
      } else if (l.to === "X" && l.kind === "connect") arrive(s);
      else if (l.to === "X") {
        s.interrupt = { time: s.time, id: l.id, point: l.to, next: "P2" };
        s.stage = "dispatch";
        note(s, "火警，B 在 X 暂停巡检");
      } else if (l.kind === "patrol") {
        s.visits.push({ point: l.to, time: s.time, id: l.id });
        note(s, l.id + " 巡完 " + l.to);
      }
    }
    if (config(s).med && !s.alert && s.time === alertAt) {
      s.alert = true;
      s.stage = "traffic";
      note(s, "正式派单，C 从东口送药");
    }
    for (const l of s.legs) {
      if (l.start !== s.time) continue;
      if (l.kind === "direct") note(s, l.id + " 进入共享段");
      if (l.kind === "connect") note(s, l.id + " 从交付点飞往 X");
    }
    if (s.visits.at(-1)?.point === "P4" && !s.legs.some((l) => l.end > s.time))
      s.stage = "done";
  }
  function step(s, seconds) {
    const until = s.time + seconds;
    while (flying(s) && s.time < until) {
      const event = next(s);
      s.time = Math.min(until, event);
      if (event === s.time) processEvent(s);
    }
  }
  function assess(s) {
    const c = config(s);
    const delivered =
      s.fire != null &&
      s.fire <= s.time &&
      (!c.med || (s.med != null && s.med <= s.time));
    const safe =
      !s.refused &&
      !s.legs.some((a, i) => s.legs.slice(i + 1).some((b) => clash(a, b)));
    const visits = s.visits;
    const restored =
      s.resumed != null &&
      s.joined === s.resumed &&
      visits.length === 4 &&
      visits.every(
        (v, i) =>
          v.point === "P" + (i + 1) &&
          v.id === (i ? s.relief : "B") &&
          v.time <= s.time &&
          (!i || v.time > (i === 1 ? s.resumed : visits[i - 1].time)),
      );
    const checks = [
      delivered && s.fire <= c.fire && (!c.med || s.med <= c.med),
      delivered && safe,
      restored && visits[3].time <= c.patrol,
    ];
    const score = checks.filter(Boolean).length;
    return { checks, score, passed: s.stage === "done" && score === 3 };
  }
  // Post-flight comparison only. Replay the same rules from a fresh clock.
  // Keep the longest possible prefix of the trainee's actual decisions.
  function alternative(s) {
    if (s.stage !== "done") return null;
    const passed = assess(s).passed;
    const seed = start(s.level, s.variant);
    accept(seed);
    function explore(trial) {
      step(trial, Infinity);
      if (trial.stage === "done") {
        if (passed) return trial.relief !== s.relief ? trial : null;
        return assess(trial).passed ? trial : null;
      }
      const original = s.decisions[trial.decisions.length]?.action;
      const choices = options(trial);
      if (choices.includes(original)) {
        choices.splice(choices.indexOf(original), 1);
        choices.unshift(original);
      }
      for (const key of choices) {
        const branch = structuredClone(trial);
        select(branch, key);
        commit(branch);
        const result = explore(branch);
        if (result) return result;
      }
      return null;
    }
    return explore(seed);
  }
  return {
    alternative,
    start,
    config,
    accept,
    options,
    select,
    preview,
    commit,
    abandon,
    step,
    next,
    flying,
    occupied,
    position,
    assess,
    eta,
    alertAt,
    crossing,
    bypass,
    lastMile,
    approach,
    connect,
    interval,
  };
})();
if (typeof module !== "undefined") module.exports = duty;
