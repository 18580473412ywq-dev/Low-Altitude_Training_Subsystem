// Pure V0.4 model checks. All fixtures use absolute simulation seconds.
const assert = require("node:assert/strict");
const r = require("./recovery.js");

function advance(s, tick) {
  assert.ok(r.flying(s));
  const until = s.until;
  do {
    const before = s.time;
    r.step(s, tick);
    assert.ok(s.time > before && s.time <= until);
  } while (r.flying(s));
  assert.equal(s.time, until);
  const frozen = structuredClone(s);
  r.step(s, 10000);
  assert.deepEqual(s, frozen);
}

function toReport(level, delay = 0, tick = 10000, variant = 1) {
  const s = r.start(level, variant);
  assert.ok(r.accept(s));
  assert.ok(!r.accept(s));
  advance(s, tick);
  assert.equal(s.stage, "dispatch");
  assert.deepEqual(s.stop, {
    id: "B",
    time: 60,
    point: [-600, -450],
    next: 2,
    remaining: 660,
  });
  assert.deepEqual(s.visits, [{ index: 1, time: 30, id: "B" }]);
  assert.equal(s.owner, null);
  assert.ok(!r.dispatch(s, -1));
  assert.ok(r.dispatch(s, delay));
  assert.ok(!r.dispatch(s, 0));
  assert.deepEqual(r.position(s, "B", 60 + delay), s.stop.point);
  assert.equal(r.remaining(s, "B", 60 + delay), 660 - delay);
  advance(s, tick);
  assert.equal(s.stage, "recover");
  assert.deepEqual(s.report, {
    id: "B",
    time: (level === "exam" ? 225 : 210) + delay,
  });
  assert.deepEqual(r.position(s, "B"), r.config(s).fire);
  assert.ok(!r.assess(s).passed);
  assert.equal(r.compare(s), null);
  return s;
}

function run({ level, delay, wait, id, variant }, tick) {
  const s = toReport(level, delay, tick, variant);
  if (wait) {
    const forecast = r.estimate(s, "A");
    const snapshot = structuredClone(s);
    assert.ok(!r.relieve(s, "A"));
    assert.deepEqual(s, snapshot);
    assert.ok(r.waitForA(s));
    assert.ok(!r.relieve(s, "C"));
    advance(s, tick);
    assert.equal(s.time, forecast.available);
    assert.deepEqual(r.position(s, "A"), forecast.origin);
    assert.equal(r.remaining(s, "A"), forecast.battery);
    assert.equal(r.estimate(s, "A").finish, forecast.finish);
    assert.equal(r.remaining(s, "B"), 720 - s.time);
    assert.ok(!r.waitForA(s));
  }
  const plan = r.estimate(s, id);
  const origin = r.position(s, id);
  assert.ok(r.relieve(s, id));
  assert.ok(!r.relieve(s, id));
  assert.ok(!r.resumePatrol(s));
  assert.deepEqual(r.position(s, id), origin);
  assert.deepEqual(
    r.position(s, id, s.time + plan.transit / 2),
    origin.map((value, i) => (value + s.stop.point[i]) / 2),
  );
  advance(s, tick);
  assert.equal(s.stage, "handover");
  assert.equal(s.time, plan.join);
  assert.equal(s.restored, null);
  assert.deepEqual(r.position(s, id), s.stop.point);
  assert.equal(s.visits.length, 1);
  assert.ok(r.resumePatrol(s));
  assert.ok(!r.resumePatrol(s));
  assert.equal(s.owner, id);
  assert.deepEqual(r.position(s, id), s.stop.point);
  advance(s, tick);
  assert.equal(s.stage, "done");
  assert.equal(s.finished, plan.finish);
  assert.deepEqual(
    s.events.filter((e) => e.kind === "finish"),
    [{ kind: "finish", time: s.finished, id }],
  );
  assert.equal(r.reserve(s, id), plan.reserve);
  assert.deepEqual(r.position(s, "B"), r.units.B.home);
  assert.ok(r.remaining(s, "B") >= 0);
  return s;
}

assert.equal(r.baseline, 432);
const report = toReport("basic");
assert.equal(r.remaining(report, "B"), 510);
assert.equal(r.reserve(report, "B"), 330);
assert.equal(r.estimate(report, "B").needed, 522);
assert.equal(r.estimate(report, "B").reserve, -12);
assert.ok(!r.relieve(report, "B"));
assert.ok(!r.waitForA(report));
assert.ok(r.abandon(report));
assert.deepEqual(r.assess(report).checks, [true, false, true, false]);
assert.equal(r.assess(report).delay, null);
assert.equal(r.compare(report), null);
const abandoned = toReport("advanced");
assert.deepEqual(r.position(abandoned, "A"), [-300, 150]);
assert.equal(r.estimate(abandoned, "A").wait, 60);
assert.ok(r.relieve(abandoned, "C"));
advance(abandoned, 10000);
assert.ok(r.abandon(abandoned));
assert.ok(!r.resumePatrol(abandoned));
assert.ok(!r.assess(abandoned).passed);
assert.equal(abandoned.visits.length, 1);
assert.equal(r.compare(abandoned), null);
assert.ok(!abandoned.events.some((e) => e.kind === "finish"));
console.log(
  "PASS: interruption, B recovery shortfall, direct return budget, abandon before and after join",
);

for (const [level, delay, wait, id, join, finish, reserve, onTime, inTime] of [
  ["basic", 0, false, "A", 330, 702, 508, true, true],
  ["basic", 60, false, "A", 390, 762, 508, false, false],
  ["advanced", 0, true, "A", 390, 762, 238, true, true],
  ["advanced", 0, false, "C", 510, 882, 198, true, false],
  ["advanced", 0, true, "C", 570, 942, 198, true, false],
  ["advanced", 60, false, "A", 390, 762, 238, false, true],
  ["exam", 0, false, "C", 525, 897, 198, true, true],
  ["exam", 0, true, "A", 570, 942, 58, true, false],
]) {
  const fixture = { level, delay, wait, id };
  const s = run(fixture, 10000);
  assert.deepEqual(run(fixture, 0.37), s);
  assert.equal(s.restored, join);
  assert.equal(s.finished, finish);
  assert.equal(r.reserve(s, id), reserve);
  assert.deepEqual(
    s.visits.map((v) => [v.index, v.time, v.id]),
    [
      [1, 30, "B"],
      [2, join + 120, id],
      [3, join + 228, id],
      [4, finish, id],
    ],
  );
  assert.deepEqual(r.assess(s), {
    checks: [onTime, true, true, inTime],
    score: 2 + Number(onTime) + Number(inTime),
    passed: onTime && inTime,
    interruption: join - 60,
    delay: finish - 432,
  });
  if (level === "advanced" && delay === 60) {
    assert.deepEqual(
      s.events.filter((e) => e.time === 270).map((e) => e.kind),
      ["release", "report", "relieve"],
    );
    const busy = s.legs.findLast((l) => l.kind === "busy");
    assert.equal(busy.end, s.legs.find((l) => l.kind === "join").start);
  }
}
console.log(
  "PASS: 8 timelines, dispatch vs wait, simultaneous release, exam reversal, 0.37s ticks vs fast-forward",
);

// Recreate both routes from the moment of the report, including any prior hover.
// Switching exam questions or changing the emergency delay can reverse the winner.
for (const [
  level,
  variant,
  delay,
  release,
  due,
  finishA,
  finishC,
  fuelA,
  fuelC,
] of [
  ["advanced", 1, 0, 270, 780, 762, 882, 270, 330],
  ["advanced", 1, 60, 270, 780, 762, 942, 270, 270],
  ["exam", 1, 0, 450, 900, 942, 897, 75, 300],
  ["exam", 1, 60, 450, 900, 942, 957, 75, 240],
  ["exam", 2, 0, 360, 870, 852, 897, 165, 300],
  ["exam", 2, 60, 360, 870, 852, 957, 165, 240],
]) {
  const options = { level, variant, delay };
  const atReport = toReport(level, delay, 10000, variant);
  const wait = release > atReport.report.time;
  const a = run({ ...options, id: "A", wait }, 0.37);
  const c = run({ ...options, id: "C", wait: false }, 10000);
  assert.equal(r.config(a).release, release);
  assert.equal(r.config(a).deadline, due);
  if (level === "exam") {
    assert.equal(a.variant, variant);
    assert.equal(r.config(a).due, 225);
  }
  assert.equal(a.finished, finishA);
  assert.equal(c.finished, finishC);
  assert.equal(r.remaining(a, "B"), fuelA);
  assert.equal(r.remaining(c, "B"), fuelC);
  for (const s of [a, c]) {
    assert.equal(r.assess(s).passed, delay === 0 && s.finished <= due);
    const snapshot = structuredClone(s);
    const plans = r.compare(s);
    assert.deepEqual(s, snapshot);
    assert.deepEqual(
      [plans.a.finish, plans.c.finish, plans.a.bReserve, plans.c.bReserve],
      [finishA, finishC, fuelA, fuelC],
    );
    assert.equal(plans.a.wait, release - s.report.time);
    assert.equal(plans.c.wait, 0);
  }
}
console.log(
  "PASS: both exams and a delayed report, original and alternative finishes, B hover budget",
);

const completed = run(
  { level: "advanced", id: "A", delay: 0, wait: true },
  10000,
);
for (const damage of [
  (s) => s.visits.splice(1, 1),
  (s) => s.visits.push(s.visits[1]),
  (s) => s.visits.reverse(),
  (s) =>
    s.legs.splice(
      s.legs.findIndex((l) => l.kind === "join"),
      1,
    ),
  (s) => {
    s.legs.find((l) => l.kind === "resume").from = [0, 0];
  },
  (s) => {
    s.visits[1].id = "B";
  },
  (s) => {
    s.restored = null;
  },
]) {
  const copy = structuredClone(completed);
  damage(copy);
  assert.ok(!r.assess(copy).checks[1]);
  assert.ok(!r.assess(copy).passed);
}
const overlap = structuredClone(completed);
overlap.legs.find((l) => l.kind === "join").start -= 1;
assert.ok(!r.assess(overlap).checks[2]);
assert.ok(!r.assess(overlap).passed);
const fresh = r.start("advanced");
assert.deepEqual([fresh.time, fresh.stage, fresh.owner], [0, "brief", "B"]);
assert.deepEqual([fresh.visits, fresh.legs, fresh.events], [[], [], []]);
assert.deepEqual(
  [fresh.stop, fresh.report, fresh.restored, fresh.finished, fresh.replacement],
  [null, null, null, null, null],
);
assert.ok(r.assess(completed).passed);
console.log(
  "PASS: missing, repeated, reordered or misattributed visits, overlapping flights, clean restart",
);
