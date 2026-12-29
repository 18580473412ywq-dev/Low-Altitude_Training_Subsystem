const m = require("./corridor.js"),
  assert = require("node:assert/strict");

function decide(s, k) {
  const now = s.time;
  assert.equal(m.commit(s), false);
  assert.ok(m.select(s, k));
  const forecast = structuredClone(m.preview(s));
  assert.equal(s.time, now);
  assert.ok(m.commit(s));
  assert.equal(m.commit(s), false);
  assert.equal(s.choice, null);
  for (const [i, f] of s.flights.entries()) {
    for (const key of ["via", "entry", "end", "eta", "due"])
      assert.equal(f[key], forecast[i][key]);
  }
}
function play(level, first, change, tick, variant = 1) {
  const s = m.start(level, variant);
  assert.equal(m.select(s, first), false);
  assert.ok(m.accept(s));
  assert.equal(m.accept(s), false);
  assert.equal(m.select(s, "wait"), false);
  assert.equal(s.closure, null);
  assert.equal(s.choice, null);
  decide(s, first);
  while (m.flying(s)) {
    const now = s.time;
    const dt = tick === "next" ? m.next(s) - now : tick;
    m.step(s, dt);
    assert.ok(s.time > now);
    if (s.stage === "revise") {
      assert.equal(s.time, 20);
      assert.equal(m.occupied(s), first);
      assert.equal(s.choice, null);
      assert.equal(m.commit(s), false);
      if (level === "exam")
        assert.deepEqual(s.closure, variant === 2 ? [55, 90] : [50, 70]);
      const old = structuredClone(s.flights);
      m.step(s, Infinity);
      assert.equal(m.select(s, first), false);
      for (const key of m.options(s)) {
        assert.ok(m.select(s, key));
        assert.deepEqual(m.preview(s)[0], old[0]);
        assert.deepEqual(s.flights, old);
      }
      s.choice = null;
      decide(s, change);
    }
    if (m.closed(s)) assert.equal(m.occupied(s), null);
    assert.ok(
      s.flights.filter((f) => m.phase(f, s.time) === "direct").length <= 1,
    );
  }
  assert.equal(s.stage, "done");
  assert.equal(m.select(s, first), false);
  assert.equal(m.commit(s), false);
  return s;
}
let count = 0;
for (const [level, first, change, score, end, variant] of [
  ["basic", "A", null, 4, 100],
  ["basic", "B", null, 3, 100],
  ...["basic", "advanced", "exam"].map((l) => [l, "both", null, 1, 0]),
  ["advanced", "A", "keep", 2, 60],
  ["advanced", "A", "wait", 3, 140],
  ["advanced", "A", "bypass", 4, 115],
  ["advanced", "B", "keep", 2, 60],
  ["advanced", "B", "wait", 3, 140],
  ["advanced", "B", "bypass", 3, 115],
  ["exam", "B", "keep", 2, 60],
  ["exam", "B", "wait", 4, 130],
  ["exam", "B", "bypass", 3, 135],
  ["exam", "A", "keep", 2, 60],
  ["exam", "A", "wait", 3, 130],
  ["exam", "A", "bypass", 3, 135],
  ["exam", "both", null, 1, 0, 2],
  ["exam", "A", "keep", 2, 60, 2],
  ["exam", "A", "wait", 3, 150, 2],
  ["exam", "A", "bypass", 4, 110, 2],
  ["exam", "B", "keep", 2, 60, 2],
  ["exam", "B", "wait", 3, 150, 2],
  ["exam", "B", "bypass", 3, 110, 2],
]) {
  const s = play(level, first, change, Infinity, variant);
  assert.equal(s.time, end);
  assert.equal(m.assess(s).score, score);
  assert.equal(m.assess(s).passed, score === 4);
  assert.deepEqual(play(level, first, change, "next", variant), s);
  assert.deepEqual(play(level, first, change, 0.37, variant), s);
  if (first === "both") {
    assert.equal(s.closure, null);
    assert.equal(s.decisions.length, 1);
    assert.equal(m.occupied(s), null);
    assert.deepEqual(m.assess(s).checks, [false, true, false, false]);
  }
  if (change === "keep") assert.equal(m.phase(s.flights[1], s.time), "refused");
  count++;
}
const basic = play("basic", "A", null, "next");
const [a, b] = basic.flights;
assert.equal(m.occupied({ ...basic, time: 39.999 }), "A");
assert.equal(m.occupied({ ...basic, time: 40 }), "B");
assert.equal(m.occupied({ ...basic, time: 80 }), null);
assert.equal(m.phase(b, 99.99), "last");
assert.equal(m.phase(b, 100), "delivered");
assert.deepEqual(m.safety([a, b], [80, 90]), { conflict: false, blocked: [] });
assert.deepEqual(m.safety([a, b], [40, 41]).blocked, ["B"]);
assert.deepEqual(m.safety([a, b], [39, 41]).blocked, ["A", "B"]);
assert.ok(m.safety([a, { ...b, entry: 39.999 }], null).conflict);
const exam = play("exam", "B", "wait", "next");
assert.equal(m.closed({ ...exam, time: 50 }), true);
assert.equal(m.closed({ ...exam, time: 70 }), false);
assert.equal(m.occupied({ ...exam, time: 70 }), "A");
assert.equal(m.assess({ ...exam, time: 129.99 }).checks[2], false);
const second = play("exam", "A", "bypass", "next", 2);
assert.deepEqual(m.config(second).due, { A: 65, B: 110 });
assert.equal(second.flights[1].entry, 20);
assert.equal(second.flights[1].end, 90);
assert.equal(m.closed({ ...second, time: 55 }), true);
assert.equal(m.closed({ ...second, time: 90 }), false);
assert.deepEqual(m.assess({ ...second, time: 109.99 }).checks, [
  true,
  true,
  true,
  false,
]);
assert.deepEqual(m.start("exam", "2"), m.start("exam", 2));
assert.deepEqual(m.start("exam", "99"), m.start("exam", 1));
assert.deepEqual(m.start("advanced", 2), m.start("advanced"));
assert.equal(m.start("missing").level, "basic");
console.log(
  "PASS",
  count,
  "schedules, 0.37s / event / jump, exclusive admission, closure boundaries, deadline equality and refusals",
);
