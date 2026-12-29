// Independent reference schedule. All clocks and cutoffs are in seconds.
const assert = require("node:assert/strict");
const m = require("./duty.js");

// level, variant, fire due, medicine due, patrol due, unique full-credit path
const cases = [
  ["basic", 1, 90, null, 140, "A/direct/-/B"],
  ["advanced", 1, 90, 125, 145, "A/direct/bypass/B"],
  ["exam", 1, 82, 120, 167, "B/direct/queue/C"],
  ["exam", 2, 110, 100, 155, "B/bypass/queue/C"],
];

let completed = 0,
  abandoned = 0;
function decide(s, choice, allowed) {
  const before = structuredClone(s);
  assert.equal(s.choice, null);
  assert.deepEqual([...m.options(s)].sort(), [...allowed].sort());
  assert.equal(m.commit(s), false, "must actively select at every stop");
  assert.equal(m.select(s, "?"), false);
  m.step(s, Infinity);
  assert.deepEqual(s, before);
  for (const option of allowed) {
    assert.ok(m.select(s, option));
    m.preview(s);
    assert.deepEqual(s.legs, before.legs, "preview must not reserve a slot");
    assert.equal(s.time, before.time);
  }
  assert.ok(m.select(s, choice));
  assert.ok(m.commit(s));
  assert.equal(s.choice, null);
  assert.equal(s.time, before.time);
}

function quitAt(stop) {
  const s = structuredClone(stop);
  m.abandon(s);
  assert.equal(s.stage, "done");
  assert.equal(s.time, stop.time);
  assert.equal(s.med, stop.med);
  assert.equal(s.visits.length, 1, "no P2 before confirmation");
  const result = m.assess(s);
  assert.ok(m.assess(m.alternative(s)).passed);
  assert.equal(result.passed, false);
  assert.equal(result.checks[2], false);
  if (s.alert && s.med === null) assert.equal(result.checks[0], false);
  const frozen = structuredClone(s);
  m.step(s, Infinity);
  assert.deepEqual(s, frozen);
  abandoned++;
}

function run(params, pilot, route, traffic, relief, tick) {
  const [level, variant, heatDue, medDue, patrolDue] = params;
  const gate = pilot === "A" ? 40 : 30;
  const release = gate + (route === "direct" ? 40 : 65);
  const fire = release + 10;
  const rejected = traffic === "force";
  const entry = traffic === "queue" && route === "direct" ? release : 50;
  const med =
    !medDue || rejected ? null : entry + (traffic === "queue" ? 50 : 75);
  const join =
    relief === "C"
      ? Math.max(med, fire) + 10
      : fire + (relief === "A" ? 20 : 0);
  const step = { A: 25, B: 15, C: 12 }[relief];
  const finish = join + 3 * step;
  const standby = pilot === "A" ? "B" : "A";
  const s = m.start(level, variant);
  assert.ok(m.accept(s));
  assert.equal(s.time, 0);
  assert.deepEqual(s.visits, []);
  assert.ok(!s.alert);
  const visits = [
    ["P1", 10, "B"],
    ...[1, 2, 3].map((i) => ["P" + (i + 1), join + i * step, relief]),
  ];

  function reach(stage, until) {
    while (m.flying(s)) {
      const t = s.time;
      m.step(s, tick === "event" ? m.next(s) - t : tick);
      assert.ok(s.time > t && s.time <= until, "overran " + stage);
      assert.equal(!!s.alert, !!medDue && s.time >= 50);
      assert.equal(s.fire, s.time >= fire ? fire : null);
      assert.equal(s.med, med !== null && s.time >= med ? med : null);
      assert.equal(
        s.visits.length,
        visits.filter(([, at]) => at <= s.time).length,
      );
    }
    assert.equal(s.stage, stage);
    assert.equal(s.time, until);
    assert.deepEqual(
      s.visits.map(({ point, time, id }) => [point, time, id]),
      visits.filter(([, at]) => at <= s.time),
    );
  }

  reach("dispatch", 20);
  assert.equal(m.alternative(s), null);
  decide(s, pilot, ["A", "B"]);
  assert.equal(s.pilot, pilot);
  reach("route", gate);
  decide(s, route, ["direct", "bypass"]);
  if (medDue) {
    reach("traffic", 50);
    const locked = structuredClone(s.legs);
    const busy = route === "direct";
    assert.equal(m.occupied(s)?.id ?? null, busy ? pilot : null);
    decide(
      s,
      traffic,
      busy ? ["queue", "bypass", "force"] : ["queue", "bypass"],
    );
    for (const leg of locked)
      assert.ok(
        s.legs.some(
          (l) =>
            l.id === leg.id &&
            l.start === leg.start &&
            l.end === leg.end &&
            l.from === leg.from &&
            l.to === leg.to &&
            l.kind === leg.kind,
        ),
        "new request must leave earlier flights intact",
      );
    if (busy && traffic === "queue") {
      const edge = structuredClone(s);
      m.step(edge, release - edge.time - 0.25);
      assert.equal(m.occupied(edge).id, pilot);
      m.step(edge, 0.25);
      assert.equal(m.occupied(edge).id, "C", "same-second handover");
    }
  }
  reach("relief", fire);
  if (tick === "event" && relief === standby) quitAt(s);
  assert.equal(m.select(s, pilot), false, "primary aircraft is on watch");
  decide(s, relief, med === null ? [standby] : [standby, "C"]);
  assert.equal(s.relief, relief);
  reach("resume", join);
  if (tick === "event") quitAt(s);
  decide(s, "continue", ["continue"]);
  reach("done", Math.max(finish, med ?? 0));

  // Compare actual occupations and every aircraft's ordered, continuous path.
  const direct = s.legs.filter((l) => l.kind === "direct");
  const expected = [];
  if (route === "direct") expected.push([pilot, gate, release]);
  if (traffic === "queue") expected.push(["C", entry, entry + 40]);
  assert.deepEqual(
    direct
      .map(({ id, start, end }) => [id, start, end])
      .sort((a, b) => a[1] - b[1]),
    expected,
  );
  for (const id of ["A", "B", "C"]) {
    const rows = s.legs
      .filter((l) => l.id === id)
      .sort((a, b) => a.start - b.start);
    if (id === "C" && med === null) assert.equal(rows.length, 0);
    for (let i = 1; i < rows.length; i++) {
      assert.ok(rows[i - 1].end <= rows[i].start, "double booking " + id);
      assert.equal(rows[i - 1].to, rows[i].from, "teleport " + id);
    }
  }
  const checks = [
    fire <= heatDue && (!medDue || (med !== null && med <= medDue)),
    !rejected,
    finish <= patrolDue,
  ];
  const result = m.assess(s);
  assert.deepEqual(result.checks, checks);
  assert.equal(result.score, checks.filter(Boolean).length);
  assert.equal(result.passed, checks.every(Boolean));
  assert.equal(m.commit(s), false);
  return s;
}

for (const params of cases) {
  const [level, variant, , medDue, , winner] = params;
  const winners = [];
  for (const pilot of ["A", "B"]) {
    for (const route of ["direct", "bypass"]) {
      const choices = medDue ? ["queue", "bypass"] : ["-"];
      if (medDue && route === "direct") choices.push("force");
      for (const traffic of choices) {
        const reliefs = [pilot === "A" ? "B" : "A"];
        if (medDue && traffic !== "force") reliefs.push("C");
        for (const relief of reliefs) {
          const path = [pilot, route, traffic, relief];
          const result = run(params, ...path, "event");
          for (const tick of [0.37, Infinity])
            assert.deepEqual(
              run(params, ...path, tick),
              result,
              level + " " + path,
            );
          const original = structuredClone(result);
          const comparison = m.alternative(result);
          assert.deepEqual(result, original);
          if (m.assess(result).passed) {
            winners.push(path.join("/"));
            assert.notEqual(comparison.relief, result.relief);
            assert.ok(!m.assess(comparison).passed);
            for (const mutate of [
              (s) => s.visits.pop(),
              (s) => (s.visits[2].point = "P2"),
              (s) => (s.visits[2].id = s.pilot),
              (s) => s.visits.reverse(),
            ]) {
              const invalid = structuredClone(result);
              mutate(invalid);
              assert.equal(m.assess(invalid).checks[2], false);
            }
            const conflict = structuredClone(result);
            conflict.legs.push({ ...conflict.legs[0] });
            assert.equal(m.assess(conflict).checks[1], false);
            const future = structuredClone(result);
            future.fire = future.time + 1;
            assert.deepEqual(m.assess(future).checks, [false, false, true]);
          } else {
            assert.ok(m.assess(comparison).passed);
          }
          completed++;
        }
      }
    }
  }
  assert.deepEqual(winners, [winner], level + " " + variant);
}
assert.equal(completed, 58);
assert.equal(abandoned, 92);
assert.deepEqual(m.start("exam", "2"), m.start("exam", 2));
assert.deepEqual(m.start("exam", "99"), m.start("exam", 1));
console.log(
  "PASS duty: 58 schedules × 3 clocks, 92 early stops, 4 distinct solutions",
);
