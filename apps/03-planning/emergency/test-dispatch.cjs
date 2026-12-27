// Offline model checks, including states that the normal UI prevents.
const assert = require("node:assert/strict");
const dual = require("./dual.js");
const mission = require("./lesson.js");

assert.deepEqual(dual.start("unknown"), dual.start("basic"));
for (const [level, variant, expected] of [
  ["basic", 1, ["BA:150,180:2", "CA:150,300:1", "CB:96,300:1"]],
  ["advanced", 1, ["BA:150,210:2", "CA:150,360:1", "CB:96,360:1"]],
  ["exam", 1, ["CB:72,170:2", "CA:170,174:1", "BA:174,268:0"]],
  ["exam", 2, ["BA:120,150:2", "CA:120,344:1", "CB:109,344:1"]],
]) {
  const s = dual.start(level, variant);
  dual.accept(s);
  assert.deepEqual(dual.comparisons(s), []);
  const options = dual.comparisons({ ...s, stage: "done" });
  assert.deepEqual(
    options.map(
      (o) =>
        o.plan.fire +
        o.plan.road +
        ":" +
        o.reports.map((r) => r.time).join(",") +
        ":" +
        dual.assess(o).score,
    ),
    expected,
  );
}
console.log(
  "PASS: nine original plans and three variant plans replayed after completion",
);
for (const [road, fire, first, last, score] of [
  ["B", "C", 96, 360, 1],
  ["A", "B", 150, 210, 2],
  ["A", "C", 150, 360, 1],
]) {
  const s = dual.start("advanced");
  dual.accept(s);
  assert.deepEqual(dual.available(s), ["road"]);
  assert.match(dual.assign(s, "fire", "B"), /未下发/);
  assert.equal(dual.assign(s, "road", road), "");
  assert.ok(!dual.execute({ ...s, plan: { road, fire } }));
  assert.ok(dual.execute(s));
  assert.deepEqual(dual.nextEvent(s), { type: "release", time: 60 });
  dual.step(s, 59.75);
  assert.equal(s.stage, "run");
  dual.step(s, 999);
  assert.equal(s.stage, "pick");
  assert.equal(s.time, 60);
  assert.equal(s.focus, "fire");
  assert.deepEqual(dual.available(s), ["road", "fire"]);
  const frozen = structuredClone(s);
  assert.ok(dual.assign(s, "road", road));
  assert.ok(dual.assign(s, "fire", road));
  assert.ok(!dual.execute(s));
  const duplicate = { ...s, plan: { road, fire: road } };
  assert.ok(!dual.valid(duplicate));
  assert.ok(!dual.execute(duplicate));
  dual.step(s, 180);
  assert.deepEqual(s, frozen);

  const original = dual.position(s, road);
  const origin = dual.position(s, fire);
  if (fire === "B") {
    const estimate = dual.estimate(s, "fire", fire);
    assert.deepEqual(origin, mission.patrolPosition(60));
    assert.equal(estimate.needed, 330);
    assert.equal(estimate.remaining, 660);
    assert.equal(estimate.distance, 750);
    assert.equal(estimate.duration, 150);
    assert.equal(estimate.eta, 210);
  }
  assert.equal(dual.assign(s, "fire", fire), "");
  assert.deepEqual(dual.position(s, fire), origin);
  assert.ok(dual.execute(s));
  assert.deepEqual(dual.position(s, road), original);
  assert.deepEqual(dual.position(s, fire), origin);
  assert.equal(dual.flight(s, "fire").start, 60);
  assert.deepEqual(
    dual.flight(s, "road").backup,
    road === "B" ? { id: "A", eta: 150 } : { id: "B", eta: 96 },
  );
  if (road === "B") assert.equal(dual.flight(s, "fire").backup, null);
  if (road === "A" && fire === "C")
    assert.deepEqual(dual.flight(s, "fire").backup, { id: "B", eta: 210 });
  dual.step(s, 999);
  assert.equal(s.time, first);
  assert.equal(s.stage, "report");
  assert.deepEqual(dual.position(s, road), dual.job(s, "road").point);
  assert.deepEqual(
    dual.position(s, fire),
    mission.interpolate(origin, mission.fire, (first - 60) / (last - 60)),
  );
  s.stage = "run";
  dual.step(s, 999);
  assert.equal(s.time, last);
  assert.equal(s.stage, "done");
  assert.deepEqual(dual.assess(s), {
    score,
    conflict: false,
    passed: score === 2,
  });
}
console.log(
  "PASS: timed release, first dispatch lock, current position, patrol endurance, all staggered plans",
);

for (const [road, fire, times, score] of [
  ["B", "C", [72, 170], 2],
  ["A", "C", [170, 174], 1],
  ["A", "B", [174, 268], 0],
]) {
  const s = dual.start("exam");
  dual.accept(s);
  for (const key of dual.keys) {
    assert.notDeepEqual(dual.job(s, key).point, dual.jobs[key].point);
    assert.notEqual(dual.job(s, key).deadline, dual.jobs[key].deadline);
  }
  assert.ok(!dual.execute({ ...s, plan: { fire: "B", road: "B" } }));
  assert.equal(dual.assign(s, "fire", fire), "");
  assert.equal(dual.assign(s, "road", road), "");
  assert.ok(dual.execute(s));
  dual.step(s, 999);
  assert.equal(s.stage, "report");
  s.stage = "run";
  dual.step(s, 999);
  assert.deepEqual(
    s.reports.map((r) => r.time),
    times,
  );
  assert.deepEqual(dual.assess(s), {
    score,
    conflict: false,
    passed: score === 2,
  });
  if (score === 2) {
    // Even two on-time reports cannot pass an overlapping assignment.
    const [long, short] = s.flights;
    long.id = short.id;
    assert.deepEqual(dual.assess(s), { score, conflict: true, passed: false });
    long.start = short.eta;
    assert.equal(dual.assess(s).conflict, false);
    long.start -= 1;
    assert.equal(dual.assess(s).conflict, true);
  }
}
console.log(
  "PASS: changed locations, all exam scores, overlap veto, touching intervals",
);
