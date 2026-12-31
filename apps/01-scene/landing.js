// Manual landing. Distances use the aircraft reference at skid contact.
function createLanding(l, finish) {
  const d = flightDeck,
    { pad, id, safe: safeRadius } = l.site,
    teach = l.kind === "teach",
    exam = l.kind === "exam";
  // Conservative circular envelope around the airframe, including rotors.
  const height = () => pos.y - pad.y;
  const offset = () => Math.hypot(pos.x - pad.x, pos.z - pad.z);
  const horizontal = () => Math.hypot(velocity.x, velocity.z);
  const fault = "航线、返航、自动降落与对中失效";
  Object.assign(l, {
    landing: true,
    pad,
    safeRadius,
    offset,
    identified: false,
    landSeen: false,
    contact: null,
    goArounds: 0,
    lowSpeed: 0,
    lowOffset: 0,
  });
  pos.copy(pad);
  // Shallower approach keeps the H visible above the glareshield at entry.
  pos.z += l.site.elevated ? 54 : 30;
  pos.y += l.site.elevated ? 8 : 12;
  origin = pos.clone();
  grounded = false;
  power = motors = navLights = true;
  rpm = 1;
  d.reset(true);
  d.page = "5";
  d.alarm = fault;
  const checks = [
    ["9", "确认故障", () => d.ack, "按 9 确认告警，自动功能仍失效"],
    [
      "6",
      "识别 " + id,
      () => l.identified,
      "按 6 看 NAV，确认北侧 " + id + " 位置",
    ],
    ["7", "观察平台", () => l.landSeen, "按 7 看 LAND，白点为本机，绿圈为中心"],
    [
      "7",
      "水平进近",
      () => grounded || offset() <= 3,
      "北向上，W/S 前后，Z/X 横移。靠近绿圈松键",
    ],
    [
      "G",
      "精调对中",
      () => grounded || (fine && horizontal() <= 0.5),
      "按 G 精调，稳住白点。偏移不超过 3 m",
    ],
    ["ALT", "手动接地", () => grounded, "按住 Q 缓降，E 可复飞。下沉 ≤ 1 m/s"],
    ["M", "停止旋翼", () => !motors, "接地后按 M 停桨，等待转速归零"],
    ["RPM", "等待停转", () => rpm === 0, "等待八组旋翼完全停转"],
    ["P", "切断电源", () => !power, "按 P 关闭主电源，完成停机"],
  ];
  function current() {
    if (grounded) return motors ? 6 : rpm > 0 ? 7 : 8;
    const index = checks.slice(0, 6).findIndex((s) => !s[2]());
    return index === -1 ? 5 : index;
  }
  function reject(reason = "已接地，操纵锁定") {
    l.errors++;
    notice(reason);
    return true;
  }
  function intercept(k) {
    if (k === "9") {
      d.ack = true;
      notice("故障已确认，自动功能仍失效");
      return true;
    }
    if ("NRLT".includes(k)) return reject("自动程序失效，请手动操纵");
    if (k === "6" && d.ack) l.identified = true;
    if (k === "7" && l.identified) l.landSeen = true;
    if ("45678BFG".includes(k)) return false;
    if (k === "H" && !grounded) {
      keys.clear();
      mode = "H";
      return true; // Braking only, no lateral correction.
    }
    if (k === "M" && grounded && motors) {
      motors = false;
      d.page = "5";
      return true;
    }
    if (k === "P" && grounded && !motors && rpm === 0) {
      power = navLights = landingLight = fine = false;
      d.reset(false);
      finish("");
      return true;
    }
    return reject(
      !grounded
        ? "飞行中，动力与电源锁定"
        : rpm > 0
          ? "旋翼未停稳，电源锁定"
          : "本轮操作受限",
    );
  }
  let finalApproach = false;
  function step(dt) {
    if (l.completed) return;
    l.time += dt;
    if (grounded) return;
    flyManually(dt, axis("E", "Q") * (fine ? 0.7 : 3));
    const h = height(),
      r = offset(),
      v = horizontal(),
      sink = Math.max(0, -velocity.y);
    const hazard = siteHazard(l.site);
    if (hazard) return finish(hazard);
    if (r > 80 || h > 45) return finish("离开 " + id + " 训练区");
    if (h < 3) {
      finalApproach = true;
      l.lowSpeed = Math.max(l.lowSpeed, v);
      l.lowOffset = Math.max(l.lowOffset, r);
    } else if (finalApproach && h >= 5) {
      finalApproach = false;
      l.goArounds++;
      l.lowSpeed = l.lowOffset = 0;
      notice("复飞 · 已重新进入进近阶段");
    }
    if (h > 0) return;
    l.contact = { v, sink, r, hard: v > 0.6 || sink > 1 };
    if (r > safeRadius) return finish("机身超出平台边缘");
    if (sink > 2) return finish("下沉过快，接地失败");
    if (v > 1.5) return finish("水平速度过大，接地失败");
    if (!d.ack || !l.identified)
      return finish(exam ? "进近程序未完成" : "接地前未确认故障或识别 " + id);
    // Preserve the actual horizontal touchdown point. Only constrain the surface normal.
    pos.y = pad.y;
    grounded = true;
    level();
    mode = "H";
    notice(l.contact.hard ? "硬着陆 · 已接地" : "正常接地");
  }
  function draw() {
    if (l.completed) return;
    const i = current(),
      [key, label, , tip] = checks[i];
    const slowing = i === 4 && fine;
    d.highlight = teach ? (slowing ? "7" : key) : "";
    $("focus").textContent = teach
      ? i + 1 + " / 9　" + label
      : id + " 手动降落";
    $("instruction").textContent = teach
      ? slowing
        ? "松开平移键，等待地速降到 0.5 m/s 以内"
        : tip
      : grounded
        ? "已接地 · " + (l.contact.hard ? "硬着陆" : "正常着陆")
        : "手动着陆并停机　·　自动程序失效";
    if (teach) {
      const code =
        i === 3
          ? "W / S"
          : key === "ALT"
            ? "Q / E"
            : key === "RPM"
              ? ""
              : d.highlight;
      tutorial(i, checks.length, label, code, slowing ? "平台定位" : label);
    }
    $("readings").textContent = grounded
      ? (l.contact.hard ? "硬着陆" : "正常接地") +
        "　" +
        Math.round(rpm * 1800) +
        " RPM"
      : "离坪 " +
        height().toFixed(1) +
        " m　偏移 " +
        offset().toFixed(1) +
        " m";
    const risk =
      !grounded &&
      height() <= 5 &&
      (offset() > safeRadius
        ? "机身超出平台"
        : velocity.y < -1
          ? "下沉过快"
          : horizontal() > 0.6
            ? "地速偏高"
            : "");
    $("readings").classList.toggle("caution", !!risk);
    if (!grounded && l.site.elevated && !risk)
      $("readings").textContent += "　限 " + safeRadius + " m";
    if (risk) $("readings").textContent += "　" + risk;
    $("steady").hidden = exam;
    $("steady").max = checks.length;
    $("steady").value = i;
    $("elapsed").textContent = l.time.toFixed(1) + " s";
    $("fold").textContent = $("list").hidden ? "展开清单" : "收起清单";
    if (!$("list").hidden)
      for (const [j, b] of [...$("list").children].entries()) {
        const [key, label, done] = checks[j];
        b.className = done() ? "done" : teach && i === j ? "next" : "";
        b.textContent = (done() ? "✓ " : key + "  ") + label;
      }
  }
  return Object.assign(l, {
    intercept,
    step,
    draw,
    reject,
    checks: () => (exam ? [] : checks.map(([, name, test]) => [name, test()])),
    currentLabel: () => checks[current()][1],
  });
}
