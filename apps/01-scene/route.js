// Futian training track. The first leg runs north past the Ping An tower.
const futianGates = [
  [5272, 100, 2240],
  [5272, 100, 1980],
  [5272, 110, 1710],
  [5272, 120, 1470],
  [5272, 130, 1190],
  [5272, 130, 965],
  [5410, 130, 815],
  [5650, 118, 815],
  [5840, 100, 815],
  [5970, 100, 990],
  [5970, 100, 1230],
  [5970, 100, 1480],
  [5970, 110, 1740],
  [5970, 120, 1980],
  [5970, 120, 2220],
].map((p) => new T.Vector3(...p));
const advancedGates = [
  [6460, 116, 2520],
  [6460, 112, 2270],
  [6460, 108, 2020],
  [6460, 100, 1780],
  [6460, 100, 1540],
  [6460, 110, 1300],
  [6460, 118, 955],
  [6450, 122, 785],
  [6180, 116, 790],
  [5860, 108, 790],
  [5600, 104, 790],
  [5350, 114, 790],
  [5150, 122, 800],
  [5090, 125, 1010],
  [5090, 130, 1240],
  [5112, 135, 1450],
  [5110, 138, 1700],
  [4950, 135, 1930],
  [4740, 120, 2030],
  [4520, 112, 1990],
  [4400, 100, 1780],
  [4400, 100, 1530],
  [4190, 103, 1420],
  [3930, 110, 1420],
].map((p) => new T.Vector3(...p));
function buildTrack(id, name, gates, changes, par) {
  const staging = gates[0].clone();
  staging.z += 100;
  let distance = 0,
    limit = 40;
  const legs = gates.map((end, i) => {
    const g = leg(end, gates[i - 1] ?? staging);
    limit = changes[i] ?? limit;
    if (i) distance += end.distanceTo(g.start);
    return { ...g, limit, distance };
  });
  return { id, name, legs, staging, par, km: (distance / 1000).toFixed(2) };
}
const tracks05 = {
  basic: buildTrack(
    "basic",
    "福田基础",
    futianGates,
    { 2: 25, 5: 40, 9: 25, 11: 15, 13: 40 },
    160,
  ),
  advanced: buildTrack(
    "advanced",
    "福田进阶",
    advancedGates,
    { 3: 25, 7: 40, 12: 25, 15: 15, 17: 25, 19: 40 },
    250,
  ),
};
const gateWidth = 18,
  gateHeight = 12; // half extents around aircraft reference point
function leg(end, start) {
  const forward = end.clone().sub(start);
  forward.y = 0;
  forward.normalize();
  const right = new T.Vector3(-forward.z, 0, forward.x);
  const along = (p) => (p.x - end.x) * forward.x + (p.z - end.z) * forward.z;
  const side = (p) => (p.x - end.x) * right.x + (p.z - end.z) * right.z;
  return { start, end, forward, along, side };
}

// Intersect the movement segment with the gate plane. An aircraft facing
// backwards cannot collect a gate by reversing through it.
function gateCrossing(g, a, b, heading) {
  const u = g.along(a),
    v = g.along(b);
  if (u >= 0 || v < 0) return null;
  const p = a.clone().lerp(b, -u / (v - u));
  const lateral = Math.abs(g.side(p)),
    vertical = Math.abs(p.y - g.end.y);
  const facing =
    Math.sin(heading) * g.forward.x - Math.cos(heading) * g.forward.z;
  return {
    x: g.side(p),
    y: p.y - g.end.y,
    lateral,
    vertical,
    valid: lateral <= gateWidth && vertical <= gateHeight && facing > 0,
  };
}

function makePortals(legs) {
  const group = new T.Group(),
    box = new T.BoxGeometry();
  scene.add(group);
  const material = (color, opacity = 1) =>
    new T.MeshBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity === 1,
      toneMapped: false,
    });
  const ink = material(0x07374c),
    active = material(0x34fff0),
    finish = material(0xffcf53),
    future = material(0x94faff, 0.57),
    white = material(0xffffff);
  const trail = material(0x51fff2, 0.68);
  function bar(parent, mat, x, y, z, w, h, d, angle = 0) {
    const o = new T.Mesh(box, mat);
    o.scale.set(w, h, d);
    o.position.set(x, y, z);
    o.rotation.y = angle;
    parent.add(o);
  }
  function portal(main) {
    const frame = new T.Group();
    group.add(frame);
    for (const s of [-1, 1]) {
      for (const m of main ? [ink, active] : [future]) {
        const t = m === ink ? 1.32 : 0.84,
          d = m === ink ? 0.55 : 0.85;
        bar(frame, m, 0, s * (gateHeight + 0.65), 0, 38.6, t, d);
        bar(frame, m, s * (gateWidth + 0.65), 0, 0, t, 25.3, d);
      }
      if (main) {
        bar(frame, white, s * 17, 0, 0, 3.5, 0.55, 1);
        bar(frame, white, 0, s * 11.6, 0, 0.55, 3, 1);
        for (const t of [-1, 1]) {
          bar(frame, white, s * 18.65, t * 11, 0, 1.08, 3.7, 1);
          bar(frame, white, s * 17, t * 12.65, 0, 4, 1.08, 1);
        }
      }
    }
    return frame;
  }
  const frames = [portal(true), portal(false), portal(false)];
  const rings = aimBands.slice(0, 3).map(({ radius, color }) => {
    const r = new T.Mesh(
      new T.RingGeometry(radius - 0.058, radius + 0.058, 80),
      material(color, 0.85),
    );
    r.scale.set(2, 1.5, 1);
    r.material.side = T.DoubleSide;
    frames[0].add(r);
    return r;
  });
  function detail(distance) {
    for (const r of rings) {
      r.visible = distance < 190;
      r.material.opacity = 0.82 * clamp((190 - distance) / 70, 0, 1);
    }
  }
  const path = new T.Group();
  group.add(path);
  for (let i = 1; i <= 9; i++)
    for (const sign of [-1, 1])
      bar(path, trail, sign * 1.4, 0, 0, 1, 0.26, 4.4, sign * 0.78);
  function update(i) {
    frames.forEach((o, j) => {
      const g = legs[i + j];
      o.visible = !!g;
      if (!g) return;
      o.position.copy(g.end);
      o.rotation.y = -Math.atan2(g.forward.x, -g.forward.z);
      if (i === legs.length - 1)
        for (const part of o.children)
          if (part.material === active) part.material = finish;
    });
    const g = legs[i];
    path.rotation.y = frames[0].rotation.y;
    path.position.copy(g.end);
    path.children.forEach((o, j) => {
      const ratio = (1 + Math.floor(j / 2)) / 10;
      o.position.z = -g.along(g.start) * ratio;
      o.position.y = -9 + (g.start.y - g.end.y) * ratio;
    });
  }
  function dispose() {
    group.removeFromParent();
    box.dispose();
    for (const r of rings) {
      r.geometry.dispose();
      r.material.dispose();
    }
    for (const m of [ink, active, finish, future, white, trail]) m.dispose();
  }
  return { update, dispose, detail };
}

function createRoute(l, finish) {
  const track = tracks05[trackId],
    { legs, staging } = track;
  const d = flightDeck,
    scan = routeField(),
    portals = makePortals(legs),
    n = legs.length;
  const previous = new T.Vector3(),
    future = new T.Vector3(),
    old = new T.Quaternion(),
    now = new T.Quaternion();
  const attitude = () => new T.Euler(nose, -yaw, bank, "YXZ");
  const isExam = l.kind === "exam",
    teach = l.kind === "teach";
  grounded = false;
  power = motors = navLights = true;
  rpm = 1;
  d.reset(true);
  pos.copy(staging);
  origin = pos.clone();
  yaw = 0;
  orbit = 0;
  elevation = 0.23;
  $("windOptionsFree").hidden = false;
  $("wind-assist").parentElement.hidden = true;
  $("gateGuide").hidden = false;
  $("steady").max = n;
  $("open").disabled = false;
  document.body.classList.add("corridor");
  Object.assign(l, {
    route: true,
    track,
    legs,
    speed: speedAccount(),
    perfect: 0,
    streak: 0,
    best: 0,
    clearance: 1,
    failure: (reason) =>
      track.name +
      " · " +
      reason +
      " · 向" +
      currentLabel() +
      " · 地速 " +
      (l.crash?.horizontal ?? groundSpeed()).toFixed(1) +
      " / " +
      legs[l.index].limit +
      " m/s · " +
      l.time.toFixed(1) +
      " s",
    started: false,
    index: 0,
    gate: legs[0].end,
    passed: [],
    minGap: Infinity,
    gap: 40,
    rough: 0,
    misses: 0,
    step,
    draw,
    shake,
    cleanup,
    checks,
    intercept,
    currentLabel,

    plot,
    stats,
    saveWeather,
  });
  installDrive(l);
  let retries = 0,
    flashUntil = 0,
    nextSound = 0,
    advance = "";
  const groundSpeed = () => Math.hypot(velocity.x, velocity.z);
  let controlled = false,
    disposed = false,
    warning = "",
    predictIn = 0,
    missed = false;
  portals.update(0);
  function label(i) {
    return i === 0 ? "起始门" : i === n - 1 ? "终点门" : pad(i + 1) + " 号门";
  }
  function currentLabel() {
    return label(Math.min(n - 1, l.index));
  }
  function checks() {
    return isExam
      ? []
      : legs.map((g, i) => [label(i) + "  " + g.end.y + " m", i < l.index]);
  }
  function saveWeather() {
    l.env = [
      weather,
      +$("vis").value,
      +$("time").value,
      { ...wind.snapshot(), assist: 0, t: 0 },
    ];
  }
  function intercept(k) {
    if (l.crash || l.completed) return true;
    if (k === "9" && d.alarm && !warning) {
      d.alarm = "";
      d.ack = false;
      return true;
    }
    if ("456789BFG".includes(k)) return false;
    if (k === "H") {
      mode = "H";
      keys.clear();
      return true;
    }
    if (warning) {
      l.errors++;
      notice("楼间训练 · 仅限手动飞行");
      return true;
    }
    return d.refuse("楼间训练 · 仅限手动飞行");
  }
  function cleanup() {
    if (disposed) return;
    disposed = true;
    portals.dispose();
    for (const id of ["drive", "overviewKey", "trackMap", "gateHit"])
      $(id).hidden = true;
    $("shiftLesson").close();
    $("fold").onclick = () => {
      $("list").hidden = !$("list").hidden;
    };
    $("trackMap").hidden = true;
    $("gateGuide").hidden = true;
    $("wind-assist").parentElement.hidden = false;
    $("exitCourse").disabled = false;
    document.body.classList.remove("corridor", "impact");
    d.alarm = "";
    d.ack = false;
    if (l.completed) bank = nose = 0;
  }
  function warn(text) {
    if (warning === text) return;
    if (text || d.alarm === warning) {
      d.alarm = text;
      d.ack = false;
    }
    warning = text;
  }
  function collision(hit) {
    panel.close();
    closeExtras();
    keys.clear();
    l.crash = {
      ...hit,
      horizontal: groundSpeed(),
      point: pos.clone(),
      speed: velocity.length(),
      age: 0,
    };
    motors = d.armed = d.fc = false;
    velocity.setScalar(0);
    turnRate = 0;
    $("exitCourse").disabled = $("open").disabled = true;
    document.body.classList.add("impact");
    warn(hit.hit + "碰撞 · 动力故障");
  }
  function shake() {
    if (!l.crash || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const t = l.crash.age,
      a = 0.06 * Math.exp(-3 * t);
    camera.rotateZ(a * Math.cos(t * 51));
    camera.rotateX(a * Math.sin(t * 39));
  }
  function fly(dt) {
    const side = axis("X", "Z"),
      forward = axis("W", "S");
    turnRate = T.MathUtils.damp(
      turnRate,
      axis("D", "A") * (fine ? 0.23 : l.gear === 0 ? 0.38 : 0.56),
      7,
      dt,
    );
    yaw += turnRate * dt;
    const max = manualLimit();
    desired
      .set(side * (fine ? 4 : [6, 10, 14][l.gear]), 0, -forward * max)
      .clampLength(0, max)
      .applyAxisAngle(up, -yaw);
    desired.y = axis("E", "Q") * (fine ? 2 : l.gear === 0 ? 4 : 7);
    wind.apply(desired, true);
    const change = desired.sub(velocity);
    velocity.y += clamp(change.y, -12 * dt, 12 * dt);
    change.y = 0;
    velocity.add(change.clampLength(0, dt * 15));
    pos.addScaledVector(velocity, dt);
    bank = T.MathUtils.damp(bank, -side * 0.1 - turnRate * 0.18, 5, dt);
    nose = T.MathUtils.damp(nose, -forward * 0.08, 5, dt);
    if (!keys.size) mode = "H";
  }
  function step(dt) {
    if (l.completed || l.teaching) return;
    if (l.crash) {
      const c = l.crash;
      c.age += dt;
      if (c.age >= 1.35)
        finish(
          c.hit +
            "碰撞 · 动力故障 · X " +
            Math.round(c.point.x) +
            " / Z " +
            Math.round(c.point.z) +
            " · 高度 " +
            c.point.y.toFixed(1) +
            " m · " +
            c.speed.toFixed(1) +
            " m/s · 已过 " +
            l.index +
            " 门",
        );
      return;
    }
    if (keys.size) controlled = true;
    if (!controlled) return;
    const g = legs[l.index];
    old.setFromEuler(attitude());
    previous.copy(pos);
    fly(dt);
    now.setFromEuler(attitude());
    if (l.started) {
      l.time += dt;
      l.rough +=
        dt *
        ((Math.abs(turnRate) * velocity.length()) / 32 +
          Math.abs(velocity.y) / 14);
    }
    const contact = scan(previous, pos, old, now);
    l.gap = contact.gap;
    if (contact.hit) return collision(contact);
    if (l.started) {
      l.minGap = Math.min(l.minGap, l.gap);
      l.clearance = Math.min(l.clearance, l.gap / (g.limit === 15 ? 12 : 20));
      const failure = l.speed.tick(dt, groundSpeed(), g.limit);
      if (failure) return finish(failure);
      if (l.speed.band >= 2 && l.time >= nextSound) {
        audio.cue(l.speed.band >= 3 ? "alert" : "panel");
        nextSound = l.time + 4;
      }
    }
    // Look ahead by reaction time plus braking distance at 15 m/s².
    predictIn -= dt;
    if (predictIn <= 0) {
      predictIn = 0.1;
      future.copy(pos).addScaledVector(velocity, 1.4 + velocity.length() / 30);
      const danger = scan(pos, future, now, now, 4);
      warn(
        danger.hit
          ? "建筑接近 · 立即制动"
          : l.gap < 10
            ? "建筑净距不足 10 m"
            : "",
      );
    }
    if (pos.y < city.height(pos.x, pos.z) + 6 || pos.y > 220)
      return finish("超出楼间训练高度");
    const along = g.along(pos);
    if (
      Math.abs(g.side(pos)) > 160 ||
      along > 140 ||
      along < g.along(g.start) - 160
    )
      return finish("偏离当前航段过远");
    const next = legs[l.index + 1];
    const braking = next
      ? Math.max(0, (groundSpeed() ** 2 - next.limit ** 2) / 30)
      : 0;
    const distance = Math.max(0, -along);
    const upcoming =
      next &&
      next.limit !== g.limit &&
      distance <= Math.max(12, 4.5 * groundSpeed() + braking);
    advance = upcoming
      ? Math.ceil(distance) +
        " m 后 · " +
        zones05[next.limit] +
        "限速 " +
        next.limit
      : "";
    if (
      teach &&
      l.started &&
      !l.taught &&
      upcoming &&
      next.limit === 25 &&
      along < 0
    )
      l.teach(1);
    const pass = gateCrossing(g, previous, pos, yaw);
    if (along < -25) missed = false;
    if (!pass) return;
    if (!pass.valid) {
      missed = true;
      l.misses++;
      retries++;
      l.streak = 0;
      return;
    }
    if (!l.started) {
      panel.close();
      saveWeather();
      $("open").disabled = true;
      l.started = true;
      l.minGap = l.gap;
    }
    missed = false;
    const { label: quality, points: raw } = hitBand(pass.x, pass.y);
    const points = l.index ? Math.max(0, raw - 20 * retries) : null;
    if (l.index) {
      if (points === 100) {
        l.perfect++;
        l.streak++;
        l.best = Math.max(l.best, l.streak);
      } else l.streak = 0;
      $("gateHit").textContent =
        (retries ? "补穿" : quality) +
        "　" +
        points +
        (l.streak > 1 ? "　× " + l.streak : "");
      flashUntil = l.time + 1.2;
    }
    l.passed.push({
      ...pass,
      label: quality,
      points,
      retries,
      speed: groundSpeed(),
      time: l.time,
      gap: l.gap,
    });
    retries = 0;
    advance = "";
    l.index++;
    if (l.index === n) return finish("");
    // Enforce the new zone at the crossing, before another control input.
    if (speedBand(groundSpeed(), next.limit) === 5) return finish("极端超速");
    l.gate = legs[l.index].end;
    portals.update(l.index);
    if (teach && l.taught === 1 && next.limit === 40 && g.limit === 25)
      l.teach(2);
    else audio.cue("click");
  }
  function plot(line, x, z) {
    for (const [i, g] of legs.entries())
      line(
        x(g.start.x),
        z(g.start.z),
        x(g.end.x),
        z(g.end.z),
        i < l.index ? "#b4deec80" : "#ffd285",
        4,
      );
  }
  function draw() {
    if (l.completed) return;
    const g = legs[l.index],
      dy = l.gate.y - pos.y,
      dist = pos.distanceTo(l.gate);
    portals.detail(dist);
    l.sync();
    if (!$("trackMap").hidden) {
      if (!$("list").hidden) $("trackMap").hidden = true;
      else drawTrack(l);
    }
    $("gateHit").hidden = l.time >= flashUntil || !!l.crash;
    $("groundRate").textContent =
      (fine ? "精调 · " : "") + groundSpeed().toFixed(1) + " m/s";
    $("roadLimit").textContent = zones05[g.limit] + "　限 " + g.limit;
    $("rate").dataset.band = l.speed.band;
    $("approach").textContent =
      [
        "",
        "轻微超限 · 容差中",
        "超速 · 请减速",
        "超速 · 加重扣分",
        "严重超速 · 立即制动",
      ][l.speed.band] || advance;
    // Once past a missed gate, point back to an approach point on its entry side.
    const aim = missed
      ? l.gate.clone().addScaledVector(g.forward, -40)
      : l.gate;
    const theta = Math.atan2(aim.x - pos.x, pos.z - aim.z) - yaw;
    const angle = Math.round(
      T.MathUtils.radToDeg(Math.atan2(Math.sin(theta), Math.cos(theta))),
    );
    $("gateArrow").style.transform = "rotate(" + angle + "deg)";
    $("gateTarget").textContent =
      (missed ? "重新进近" : currentLabel()) +
      "　" +
      Math.round(missed ? pos.distanceTo(aim) : dist) +
      " m";
    $("gateHeight").textContent =
      Math.abs(dy) < 1
        ? "高度对齐"
        : (dy > 0 ? "↑ " : "↓ ") + Math.abs(dy).toFixed(0) + " m";
    $("gateGuide").hidden = !!l.crash;
    $("focus").textContent = l.crash
      ? "碰撞 · 动力故障"
      : !l.started
        ? "预备区 · 未计时"
        : pad(l.index) + " / " + n + " 门　" + track.km + " km";
    let tip = !l.started
      ? "可调整天气，正向过门后锁定。"
      : "环境已锁定 · 按序正向穿门";
    if (teach && l.taught < 2) {
      const next = legs[l.index + 1];
      tip = !l.started
        ? "W 起步，按序对准靶心。守限速、留净距，尽快完成。"
        : Math.abs(angle) > 8
          ? (angle > 0 ? "D 右转 " : "A 左转 ") +
            Math.abs(angle) +
            "°，对准青色航门"
          : Math.abs(dy) > 2
            ? (dy > 0 ? "E 上升" : "Q 下降") + "至 " + l.gate.y + " m，提前松键"
            : next && g.forward.dot(next.forward) < 0.9
              ? "过门前请减速，留意下一航段"
              : "保持航向，Z / X 横移微调";
    }
    $("instruction").textContent = l.crash
      ? l.crash.hit + "受损 · 即将返回训练中心"
      : missed
        ? "漏门 · 返回来向后正向重穿"
        : tip;
    $("readings").classList.toggle("caution", l.gap < 10);
    $("readings").textContent =
      "净距 " +
      (l.gap >= 40 ? "≥40" : l.gap.toFixed(1)) +
      " m　" +
      (wind.instant
        ? wind.name(wind.direction) + "风 " + wind.instant.toFixed(1) + " m/s"
        : "静风") +
      "　" +
      weather;
    $("steady").value = l.index;
    $("elapsed").textContent = l.time.toFixed(1) + " s";
    $("fold").textContent = $("list").hidden ? "航门清单" : "收起清单";
    if (!$("list").hidden)
      checks().forEach(([text, done], i) => {
        const el = $("list").children[i];
        el.textContent = (done ? "✓ " : "") + text;
        el.className = done ? "done" : l.index === i ? "next" : "";
      });
  }
  function stats() {
    return (
      track.name +
      " · " +
      track.km +
      " km · " +
      n +
      " 门 · 超速 " +
      l.speed.over.toFixed(1) +
      " s\n完美 " +
      l.perfect +
      " / " +
      (n - 1) +
      " · 最长连击 " +
      l.best +
      " · 漏门 " +
      l.misses +
      " · 净距 " +
      l.minGap.toFixed(1) +
      " m"
    );
  }
  return l;
}
