// Teaching schedule in seconds. Occupation and closures are half-open [start,end).
const corridor = (() => {
  const crossing = 40,
    handoff = 20,
    bulletin = 20;
  const settings = {
    basic: { due: { A: 60, B: 100 } },
    advanced: { due: { A: 60, B: 120 }, closed: [40, 80], bypass: 75 },
    exam: { due: { A: 130, B: 60 }, closed: [50, 70], bypass: 95 },
  };
  const alternate = { due: { A: 65, B: 110 }, closed: [55, 90], bypass: 70 };
  const config = (s) =>
    s.level === "exam" && s.variant === 2 ? alternate : settings[s.level];
  const overlaps = ([a, b], [x, y]) => a < y && x < b;
  const flying = (s) => s.stage === "run";
  function start(level, variant) {
    return {
      exercise: "corridor",
      variant: level === "exam" ? (Number(variant) === 2 ? 2 : 1) : null,
      level: Object.hasOwn(settings, level) ? level : "basic",
      stage: "brief",
      time: 0,
      first: null,
      closure: null,
      choice: null,
      flights: [],
      decisions: [],
    };
  }
  function accept(s) {
    if (s.stage !== "brief") return false;
    s.stage = "order";
    return true;
  }
  const options = (s) =>
    s.stage === "order"
      ? ["A", "B", "both"]
      : s.stage === "revise"
        ? ["keep", "wait", "bypass"]
        : [];
  function select(s, choice) {
    if (!options(s).includes(choice)) return false;
    s.choice = choice;
    return true;
  }
  function leg(s, id, entry, via = "direct") {
    const end = entry + (via === "direct" ? crossing : config(s).bypass);
    return { id, via, entry, end, eta: end + handoff, due: config(s).due[id] };
  }
  // Previews never mutate a reservation or disclose a future closure.
  function preview(s, choice = s.choice) {
    if (!choice || !options(s).includes(choice)) return s.flights;
    if (s.stage === "order") {
      const a = choice === "B" ? "B" : "A";
      return [
        leg(s, a, 0),
        leg(s, a === "A" ? "B" : "A", choice === "both" ? 0 : crossing),
      ];
    }
    const [active, pending] = s.flights;
    return [
      active,
      choice === "bypass"
        ? leg(s, pending.id, s.time, "bypass")
        : choice === "wait"
          ? leg(s, pending.id, s.closure[1])
          : pending,
    ];
  }
  function safety(rows, closure) {
    const direct = rows.filter((f) => f.via === "direct");
    const range = (f) => [f.entry, f.end];
    const conflict = direct.length === 2 && overlaps(...direct.map(range));
    const blocked = closure
      ? direct.filter((f) => overlaps(range(f), closure)).map((f) => f.id)
      : [];
    return { conflict, blocked };
  }
  function commit(s) {
    if (!options(s).includes(s.choice)) return false;
    const rows = preview(s);
    const { conflict, blocked } = safety(rows, s.closure);
    if (s.stage === "order") s.first = s.choice;
    s.decisions.push({ time: s.time, choice: s.choice });
    s.flights = rows.map((f) => ({
      ...f,
      refused: conflict
        ? "conflict"
        : blocked.includes(f.id)
          ? "closure"
          : null,
    }));
    s.choice = null;
    s.stage = conflict ? "done" : "run";
    return true;
  }
  const awaitingBulletin = (s) => !!config(s).closed && !s.closure;
  function next(s) {
    if (!flying(s)) return s.time;
    if (awaitingBulletin(s)) return bulletin;
    const times = s.flights
      .filter((f) => !f.refused)
      .flatMap((f) => [f.entry, f.end, f.eta]);
    const last = Math.max(...times);
    return Math.min(
      ...times.concat(s.closure || []).filter((t) => t > s.time && t <= last),
    );
  }
  function step(s, seconds) {
    if (!flying(s) || !(seconds > 0)) return;
    if (awaitingBulletin(s) && s.time + seconds >= bulletin) {
      s.time = bulletin;
      s.closure = [...config(s).closed];
      s.stage = "revise";
      return;
    }
    const last = Math.max(
      ...s.flights.filter((f) => !f.refused).map((f) => f.eta),
    );
    s.time = Math.min(last, s.time + seconds);
    if (s.time === last) s.stage = "done";
  }
  function phase(f, t) {
    if (f.refused) return "refused";
    if (t < f.entry) return "waiting";
    if (t < f.end) return f.via;
    return t < f.eta ? "last" : "delivered";
  }
  function occupied(s) {
    return s.flights.find((f) => phase(f, s.time) === "direct")?.id || null;
  }
  const closed = (s) =>
    !!s.closure && s.time >= s.closure[0] && s.time < s.closure[1];
  // Recreate only alternatives the dispatcher could have seen at that stop.
  function comparison(s) {
    if (s.stage !== "done") return null;
    const order = { ...s, stage: "order", time: 0 };
    const first = preview(order, s.first);
    if (!s.closure) return { first, A: preview(order, "A"), B: preview(order, "B") };
    const revision = { ...s, time: s.decisions[1].time, stage: "revise", flights: first };
    const pending = first[1];
    return {
      first,
      wait: preview(revision, "wait")[1],
      bypass: preview(revision, "bypass")[1],
      overlap: overlaps([pending.entry, pending.end], s.closure)
        ? [Math.max(pending.entry, s.closure[0]), Math.min(pending.end, s.closure[1])]
        : null,
    };
  }
  function assess(s) {
    const { conflict, blocked } = safety(s.flights, s.closure);
    const checks = [
      !conflict,
      blocked.length === 0,
      ...["A", "B"].map((id) => {
        const f = s.flights.find((r) => r.id === id);
        return !!f && phase(f, s.time) === "delivered" && f.eta <= f.due;
      }),
    ];
    const score = checks.filter(Boolean).length;
    return { checks, score, passed: s.stage === "done" && score === 4 };
  }
  return {
    crossing,
    handoff,
    bulletin,
    config,
    start,
    accept,
    options,
    select,
    preview,
    safety,
    commit,
    next,
    step,
    flying,
    phase,
    occupied,
    closed,
    comparison,
    assess,
  };
})();
if (typeof module !== "undefined") module.exports = corridor;
