// Independent timing and score fixtures for the shared H training pad.
const assert = require("node:assert/strict");
const slots = require("./slots.js");

const ids = (rows) => rows.map((r) => r.id).join("");
const usage = (rows) =>
  rows.map(({ id, entered, released, actualWait, remaining }) => [
    id,
    entered,
    released,
    actualWait,
    remaining,
  ]);
const events = (s, kind) =>
  s.events.filter((e) => e.kind === kind).map((e) => [e.id, e.time]);

function frozen(s) {
  const saved = structuredClone(s);
  slots.step(s, 1e6);
  assert.deepEqual(s, saved);
  assert.ok(!slots.flying(s));
}

function requireChoice(s, unavailable) {
  assert.equal(s.nextId, null);
  const unselected = structuredClone(s);
  assert.ok(!slots.commit(s));
  assert.ok(!slots.choose(s, unavailable));
  assert.ok(!slots.commit(s));
  assert.deepEqual(s, unselected);
}

function advance(s, tick) {
  assert.equal(s.stage, "run");
  assert.ok(slots.flying(s));
  assert.ok(!slots.commit(s));
  assert.ok(!slots.move(s, s.order.at(-1), -1));
  do {
    const previous = s.time;
    slots.step(s, tick);
    assert.ok(s.time > previous && s.time <= 100);
    for (const row of slots.plan(s)) {
      // A has a dispatch deadline only. Airborne clocks run until release,
      // including both queueing and actual pad use.
      if (row.id === "A") {
        assert.equal(row.remaining, null);
      } else {
        assert.ok(row.remaining >= 0);
        const used = (row.released ?? s.time) - row.at;
        assert.ok(Math.abs(row.remaining - (row.energy - used)) < 1e-8);
      }
      const waited = (row.entered ?? s.time) - row.at;
      assert.ok(Math.abs(row.actualWait - waited) < 1e-8);
    }
  } while (slots.flying(s));
  frozen(s);
}

function begin(level, first) {
  const s = slots.start(level);
  assert.equal(s.exercise, "slots");
  assert.equal(s.level, level);
  assert.equal(s.stage, "brief");
  assert.equal(s.time, 0);
  assert.deepEqual(s.plans, []);
  assert.equal(s.blocked, null);
  frozen(s);
  assert.ok(slots.accept(s));
  assert.ok(!slots.accept(s));
  assert.equal(s.stage, "plan");
  frozen(s);
  assert.equal(s.requests.C, undefined);
  assert.deepEqual(events(s, "request"), [
    ["A", 0],
    ["B", 0],
  ]);
  const exam = level === "exam";
  const original = slots.plan(s);
  assert.deepEqual(
    original.map((r) => [r.id, r.at, r.duration, r.energy, r.latest]),
    [
      ["A", 0, 40, null, 10],
      exam ? ["B", 0, 20, 80, 60] : ["B", 0, 30, 110, 80],
    ],
  );
  assert.equal(s.plans.length, 0);
  assert.ok(!slots.move(s, "A", -1));
  assert.ok(!slots.move(s, "B", 1));
  assert.ok(!slots.move(s, "C", -1));
  if (exam) requireChoice(s, "C");
  if (first === "B") assert.ok(slots.move(s, "B", -1));
  else if (exam) assert.ok(slots.choose(s, "A"));
  if (exam) assert.equal(s.nextId, first);
  const proposed = slots.plan(s);
  assert.equal(ids(proposed), first === "A" ? "AB" : "BA");
  assert.equal(proposed[0].entered, null);
  assert.ok(slots.commit(s));
  if (exam) assert.equal(s.nextId, null);
  assert.equal(s.plans.length, 1);
  assert.equal(s.plans[0].time, 0);
  assert.deepEqual(s.plans[0].before, original);
  assert.deepEqual(s.plans[0].after, proposed);
  assert.deepEqual(events(s, "enter"), [[first, 0]]);
  return s;
}

function replan(s, order, tick) {
  const initial = structuredClone(s.plans[0]);
  advance(s, tick);
  assert.equal(s.stage, "plan");
  assert.equal(s.time, 20);
  assert.deepEqual(events(s, "request"), [
    ["A", 0],
    ["B", 0],
    ["C", 20],
  ]);
  const exam = s.level === "exam";
  const original = slots.plan(s);
  assert.equal(ids(original), ids(initial.after) + "C");
  const first = original[0];
  const released = first.id === "B" && exam;
  assert.equal(first.entered, 0);
  assert.equal(first.released, released ? 20 : null);
  assert.deepEqual(events(s, "enter"), [[first.id, 0]]);
  assert.deepEqual(
    s.events
      .filter(
        (e) =>
          e.time === 20 && ["release", "request", "enter"].includes(e.kind),
      )
      .map((e) => e.kind),
    released ? ["release", "request"] : ["request"],
  );
  assert.equal(original[1].actualWait, 20);
  const b = original.find((r) => r.id === "B");
  assert.equal(b.remaining, exam ? 60 : 90);
  const c = original[2];
  assert.deepEqual(
    [c.at, c.duration, c.remaining, c.latest, c.actualWait],
    exam ? [20, 40, 85, 65, 0] : [20, 30, 50, 40, 0],
  );
  const paused = structuredClone(s);
  assert.ok(!slots.move(s, first.id, 1));
  assert.ok(!slots.move(s, original[1].id, -1));
  assert.deepEqual(s, paused);
  if (exam) requireChoice(s, first.id);
  // Trying both orders before confirming must not charge time or reset the wait.
  assert.ok(slots.move(s, "C", -1));
  if (exam) assert.equal(s.nextId, "C");
  assert.ok(slots.move(s, "C", 1));
  if (exam) assert.equal(s.nextId, original[1].id);
  assert.deepEqual(slots.plan(s), original);
  if (exam) {
    assert.ok(slots.choose(s, order[1]));
    assert.equal(s.nextId, order[1]);
  } else if (order[1] === "C") assert.ok(slots.move(s, "C", -1));
  const proposed = slots.plan(s);
  assert.equal(ids(proposed), order);
  assert.deepEqual(usage(proposed).sort(), usage(original).sort());
  assert.equal(s.time, 20);
  assert.ok(slots.commit(s));
  if (exam) assert.equal(s.nextId, null);
  assert.equal(s.plans.length, 2);
  assert.deepEqual(s.plans[0], initial);
  assert.equal(s.plans[1].time, 20);
  assert.deepEqual(s.plans[1].before, original);
  assert.deepEqual(s.plans[1].after, proposed);
  if (released)
    assert.deepEqual(events(s, "enter"), [
      ["B", 0],
      [order[1], 20],
    ]);
}

function run(level, order, tick) {
  const s = begin(level, order[0]);
  if (level !== "basic") replan(s, order, tick);
  advance(s, tick);
  assert.equal(s.stage, "done");
  assert.ok(!slots.commit(s));
  assert.ok(!slots.move(s, order.at(-1), -1));
  return s;
}

// Projected start, projected margin (departure deadline or landing energy),
// actual termination time, score, aircraft whose *planned* landing is unsafe.
for (const [level, order, starts, margins, end, score, unsafe] of [
  ["basic", "AB", [0, 40], [10, 40], 70, 3],
  ["basic", "BA", [0, 30], [80, -20], 70, 2],
  ["advanced", "ABC", [0, 40, 70], [10, 40, -30], 40, 1, "C"],
  ["advanced", "ACB", [0, 40, 70], [10, 0, 10], 100, 4],
  ["advanced", "BAC", [0, 30, 70], [80, -20, -30], 30, 1, "C"],
  ["advanced", "BCA", [0, 30, 60], [80, 10, -50], 100, 3],
  ["exam", "ABC", [0, 40, 60], [10, 20, 5], 100, 4],
  ["exam", "ACB", [0, 40, 80], [10, 25, -20], 40, 1, "B"],
  ["exam", "BAC", [0, 20, 60], [60, -10, 5], 100, 3],
  ["exam", "BCA", [0, 20, 60], [60, 45, -50], 100, 3],
]) {
  const s = run(level, order, 1e6);
  assert.deepEqual(run(level, order, 0.37), s);
  assert.equal(s.time, end);
  const forecast = s.plans.at(-1).after;
  assert.equal(ids(forecast), order);
  assert.deepEqual(
    forecast.map((r) => r.start),
    starts,
  );
  assert.deepEqual(
    forecast.map((r) => r.margin),
    margins,
  );
  const flown = unsafe ? forecast.slice(0, 1) : forecast;
  const occupancy = s.events
    .filter((e) => ["enter", "release"].includes(e.kind))
    .map((e) => [e.kind, e.id, e.time]);
  assert.deepEqual(
    occupancy,
    flown.flatMap((r, i) => [
      ["enter", r.id, starts[i]],
      ["release", r.id, starts[i] + r.duration],
    ]),
  );
  const actual = slots.plan(s);
  assert.deepEqual(
    usage(actual),
    forecast.map((r, i) => {
      const entered = i < flown.length ? starts[i] : null;
      const released = entered === null ? null : entered + r.duration;
      const waited = (entered ?? end) - r.at;
      const remaining =
        r.id === "A" ? null : r.energy - ((released ?? end) - r.at);
      return [r.id, entered, released, waited, remaining];
    }),
  );
  if (unsafe) {
    assert.equal(s.blocked.id, unsafe);
    assert.equal(s.blocked.deficit, -margins.at(-1));
    assert.equal(s.events.find((e) => e.kind === "stop").time, end);
    assert.ok(actual.at(-1).remaining > 0);
  } else {
    assert.equal(s.blocked, null);
  }
  const grade = slots.assess(s);
  assert.equal(grade.max, order.length + 1);
  assert.equal(grade.legal, !unsafe);
  assert.deepEqual(
    grade.rows.map((r) => r.met),
    margins.map((m, i) => i < flown.length && m >= 0),
  );
  assert.equal(grade.score, score);
  assert.equal(grade.passed, score === grade.max);
}
console.log(
  "PASS: ten orders, 0.37s vs fast-forward, waiting and charge, late departures, zero margin and safe stops",
);

const boundary = begin("exam", "B");
slots.step(boundary, 19.75);
assert.equal(boundary.requests.C, undefined);
assert.equal(boundary.requests.B.released, null);
slots.step(boundary, 0.25);
assert.equal(boundary.time, 20);
assert.equal(boundary.stage, "plan");
assert.equal(boundary.requests.B.released, 20);
assert.equal(boundary.requests.C.at, 20);
assert.equal(boundary.requests.A.entered, null);
assert.ok(!slots.assess(boundary).passed);
requireChoice(boundary, "B");
assert.ok(slots.choose(boundary, "A"));
assert.ok(slots.commit(boundary));
assert.equal(boundary.requests.A.entered, 20);

// Even the unchanged, passing exam order needs two independent decisions.
const unchanged = begin("exam", "A");
advance(unchanged, 1e6);
requireChoice(unchanged, "A");
assert.ok(slots.choose(unchanged, "B"));
assert.ok(slots.commit(unchanged));
assert.deepEqual(unchanged.plans[1].before, unchanged.plans[1].after);
advance(unchanged, 1e6);
assert.ok(slots.assess(unchanged).passed);
console.log(
  "PASS: both exam decisions required, unchanged order, reordering, request visibility, release before admission, locked queue and saved plans",
);

const success = run("advanced", "ACB", 1e6);
for (const damage of [
  (s) => {
    // Shift the full C interval and matching events. Its duration and charge
    // still pass, but it enters H one second before A releases it.
    s.requests.C.entered -= 1;
    s.requests.C.released -= 1;
    for (const e of s.events)
      if (e.id === "C" && ["enter", "release"].includes(e.kind)) e.time--;
  },
  (s) => {
    s.events = s.events.filter((e) => !(e.id === "B" && e.kind === "release"));
  },
  (s) => {
    s.requests.C.released = null;
  },
  (s) => {
    s.requests.C.energy -= 1;
  },
]) {
  const copy = structuredClone(success);
  damage(copy);
  assert.ok(!slots.assess(copy).passed);
}
const retry = begin("advanced", "A");
assert.equal(retry.time, 0);
assert.equal(retry.requests.C, undefined);
assert.deepEqual(events(retry, "release"), []);
assert.ok(slots.assess(success).passed);
console.log(
  "PASS: overlapping use, missing release, insufficient landing energy and clean retry",
);
