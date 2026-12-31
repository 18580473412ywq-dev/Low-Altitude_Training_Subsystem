// Teaching model. All absolute times and durations are in simulated seconds.
// H is exclusive over [entered, released). Ground delay and airborne reserve
// are different constraints. Only a published request can consume energy.
const slots = (() => {
  const arrival = 20;
  function start(level) {
    return {
      exercise: "slots",
      level: ["advanced", "exam"].includes(level) ? level : "basic",
      stage: "brief",
      time: 0,
      order: [],
      requests: {},
      events: [],
      plans: [],
      blocked: null,
      nextId: null,
    };
  }
  const flying = (s) => s.stage === "run";
  function event(s, kind, id) {
    s.events.push({ time: s.time, kind, id });
  }
  function request(s, id, duration, energy = null) {
    const at = s.time;
    s.requests[id] = {
      id,
      at,
      duration,
      energy,
      latest: at + (energy === null ? 10 : energy - duration),
      entered: null,
      released: null,
    };
    s.order.push(id);
    event(s, "request", id);
  }
  function accept(s) {
    if (s.stage !== "brief") return false;
    request(s, "A", 40);
    if (s.level === "exam") request(s, "B", 20, 80);
    else request(s, "B", 30, 110);
    s.stage = "plan";
    return true;
  }
  const firstPending = (s) =>
    s.order.find((id) => s.requests[id].entered === null);
  function choose(s, id) {
    if (s.stage !== "plan" || s.requests[id]?.entered !== null) return false;
    const i = s.order.indexOf(firstPending(s));
    s.order.splice(s.order.indexOf(id), 1);
    s.order.splice(i, 0, id);
    s.nextId = id;
    return true;
  }
  function move(s, id, direction) {
    if (s.stage !== "plan" || ![-1, 1].includes(direction)) return false;
    const i = s.order.indexOf(id),
      j = i + direction;
    if (
      i < 0 ||
      s.requests[id].entered !== null ||
      s.requests[s.order[j]]?.entered !== null
    )
      return false;
    [s.order[i], s.order[j]] = [s.order[j], s.order[i]];
    if (s.level === "exam") s.nextId = firstPending(s);
    return true;
  }
  // Only the forecast depends on the queue. Measured waits, battery and starts
  // always derive from the original request and actual clock, even after reordering.
  function plan(s, order = s.order) {
    let cursor = s.time;
    return order.map((id) => {
      const r = s.requests[id];
      const start = r.entered ?? cursor,
        end = r.released ?? start + r.duration;
      cursor = Math.max(cursor, end);
      return {
        ...r,
        start,
        end,
        actualWait: (r.entered ?? s.time) - r.at,
        remaining:
          r.energy === null ? null : r.energy - ((r.released ?? s.time) - r.at),
        margin: r.latest - start,
      };
    });
  }
  function current(s) {
    return Object.values(s.requests).find(
      (r) => r.entered !== null && r.released === null,
    );
  }
  // Test the *whole* pending queue before allowing another aircraft to enter.
  // A late ground departure can still fly. An infeasible landing cannot.
  function admit(s) {
    if (current(s)) return;
    const pending = plan(s).filter((r) => r.entered === null);
    const conflict = pending.find((r) => r.energy !== null && r.margin < 0);
    if (conflict) {
      s.blocked = { id: conflict.id, deficit: -conflict.margin };
      event(s, "stop", conflict.id);
      s.stage = "done";
    } else if (pending.length) {
      const { id } = pending[0];
      s.requests[id].entered = s.time;
      event(s, "enter", id);
    } else s.stage = "done";
  }
  function commit(s) {
    if (
      s.stage !== "plan" ||
      (s.level === "exam" && s.nextId !== firstPending(s))
    )
      return false;
    const prior = s.plans.at(-1)?.after.map((r) => r.id) ?? [];
    const before = [
      ...prior,
      ...Object.keys(s.requests).filter((id) => !prior.includes(id)),
    ];
    s.plans.push({ time: s.time, before: plan(s, before), after: plan(s) });
    s.nextId = null;
    s.stage = "run";
    admit(s);
    return true;
  }
  function step(s, delta) {
    if (!flying(s) || !(delta > 0)) return;
    const target = s.time + delta;
    while (flying(s) && s.time < target) {
      const active = current(s);
      const release = active.entered + active.duration;
      const incoming =
        s.level !== "basic" && !s.requests.C ? arrival : Infinity;
      s.time = Math.min(target, release, incoming);
      // Close a half-open interval first. Stop for a new request before
      // admitting anyone, even if a fast-forward crossed both events.
      if (s.time === release) {
        active.released = s.time;
        event(s, "release", active.id);
      }
      if (s.time === incoming) {
        if (s.level === "exam") request(s, "C", 40, 85);
        else request(s, "C", 30, 50);
        s.nextId = null;
        s.stage = "plan";
        return;
      }
      if (s.time === release) admit(s);
    }
  }
  function assess(s) {
    const rows = plan(s);
    const points = rows.map((r) => {
      const done =
        r.entered !== null &&
        r.released !== null &&
        r.released <= s.time &&
        r.entered >= r.at &&
        r.released - r.entered === r.duration;
      const met =
        done &&
        r.entered <= r.latest &&
        (r.remaining === null || r.remaining >= 0);
      return { ...r, done, met };
    });
    const expected = s.level === "basic" ? 2 : 3;
    const legal =
      !s.blocked &&
      points.length === expected &&
      new Set(s.order).size === expected &&
      points.every(
        (r, i) =>
          r.done &&
          (!i || points[i - 1].released <= r.entered) &&
          ["enter", "release"].every((kind) =>
            s.events.some(
              (e) =>
                e.id === r.id &&
                e.kind === kind &&
                e.time === (kind === "enter" ? r.entered : r.released),
            ),
          ),
      );
    const score = points.filter((r) => r.met).length + Number(legal);
    return {
      rows: points,
      legal,
      score,
      max: expected + 1,
      passed: score === expected + 1,
    };
  }
  return {
    start,
    accept,
    choose,
    move,
    plan,
    commit,
    current,
    step,
    flying,
    assess,
  };
})();
if (typeof module !== "undefined") module.exports = slots;
