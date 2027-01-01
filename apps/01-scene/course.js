// Common training dynamics, independent of the free-flight minimum altitude.
function flyManually(dt, vertical, auto = false) {
  turnRate = T.MathUtils.damp(turnRate, axis("D", "A") * 0.56, 5, dt);
  yaw += turnRate * dt;
  desired
    .set(axis("X", "Z"), 0, -axis("W", "S"))
    .clampLength(0, 1)
    .multiplyScalar(fine ? 1 : 3)
    .applyAxisAngle(up, -yaw);
  if (flightDeck.lesson.hover || flightDeck.lesson.site?.elevated)
    wind.apply(desired, true);
  desired.y = vertical;
  // Soften the response to short key pulses during station keeping.
  velocity.lerp(
    desired,
    1 - Math.exp(-(flightDeck.lesson.hover ? 3 : 4.8) * dt),
  );
  if (!keys.size && !auto) mode = "H";
  pos.addScaledVector(velocity, dt);
  bank = T.MathUtils.damp(bank, -axis("X", "Z") * 0.085, 5, dt);
  nose = T.MathUtils.damp(nose, -axis("W", "S") * 0.085, 5, dt);
}

function setupCourses() {
  const d = flightDeck;
  const names = { teach: "引导教学", practice: "独立练习", exam: "考核" };
  const conditions = () => [weather, +$("vis").value, +$("time").value];
  const reference = () => d.lesson?.pad ?? pads[0];
  const h = () => pos.y - reference().y;
  const offset = () => Math.hypot(pos.x - reference().x, pos.z - reference().z);
  const inBand = () => Math.abs(h() - 15) <= 2;
  const steady = () => inBand() && offset() <= 3 && velocity.length() <= 0.5;
  const steps = [
    ["P", "接通主电源", () => power, "打开左侧主电源开关。"],
    ["U", "接通航电", () => d.av, "启动航电并等待系统自检"],
    ["SYS", "系统自检", () => d.test >= 2, "观察 SYS 页的自检进度"],
    ["Y", "检查电池", () => d.checked, "在 SYS 页核对 96% 电量后按 Y"],
    ["B", "打开航灯", () => navLights, "确认航灯状态条点亮"],
    ["I", "接通飞控", () => d.fc, "在左屏检查飞控状态"],
    ["K", "动力解锁", () => d.armed, "打开橙色保护盖，再按一次解锁"],
    ["M", "启动旋翼", () => motors, "启动八组升力旋翼"],
    ["RPM", "转速就绪", () => rpm >= 0.95, "在 SYS 页观察八组转速"],
    ["E", "垂直离地", () => !grounded, "按住 E 升高，或按 T 观看示范"],
    ["ALT", "离坪 15 m", inBand, "E 上升，Q 下降，接近 15 m 时松键"],
    [
      "H",
      "稳定悬停",
      () => d.lesson.stable >= 5,
      "偏移 ≤ 3 m，速度 ≤ 0.5 m/s，保持 5 s",
    ],
  ];
  function current() {
    const i = steps.findIndex((s) => !s[2]());
    return i < 0 ? 11 : i;
  }
  function engage(active) {
    document.body.classList.toggle("lesson", active);
    for (const id of ["start", "reset", "academy", "mapOpen"])
      $(id).disabled = active;
    $("station").hidden = true;
    $("readings").classList.remove("caution");
    $("windOptionsFree").hidden = active;
    $("coach").hidden = !active;
    $("list").hidden = true;
    $("list").replaceChildren();
    $("warning").hidden = true;
    keys.clear();
    drag = null;
    pressed = null;
    pressEnd = messageEnd = 0;
  }
  // Save values, not held inputs. Restored automatic routes continue;
  // manual motion coasts to a stop unless the pilot commands it again.
  function capture() {
    const flight = {
      power,
      motors,
      grounded,
      navLights,
      landingLight,
      fine,
      gear,
      mode,
      goal,
      rpm,
      turnRate,
      yaw,
      pitch,
      look,
      orbit,
      elevation,
      zoom,
      bank,
      nose,
    };
    const point = pos.clone(),
      speed = velocity.clone(),
      home = origin.clone();
    const env = [...conditions(), wind.snapshot()],
      start = $("start").value,
      pilot = inside;
    const deck = Object.fromEntries(
      [
        "av",
        "fc",
        "armed",
        "cover",
        "checked",
        "test",
        "wipe",
        "alarm",
        "ack",
        "page",
      ].map((k) => [k, d[k]]),
    );
    return () => {
      $("start").value = start;
      ({
        power,
        motors,
        grounded,
        navLights,
        landingLight,
        fine,
        gear,
        mode,
        goal,
        rpm,
        turnRate,
        yaw,
        pitch,
        look,
        orbit,
        elevation,
        zoom,
        bank,
        nose,
      } = flight);
      pos.copy(point);
      velocity.copy(speed);
      origin.copy(home);
      d.reset(false);
      Object.assign(d, deck);
      setView(pilot);
      preview(...env);
    };
  }
  d.captureFreeFlight = capture;
  // Only explicit navigation restores the saved free flight after a pass.
  function leave() {
    closeExtras();
    d.lesson?.cleanup?.();
    d.lesson = null;
    $("completion").hidden = true;
    $("tutorial").hidden = $("stepKey").hidden = true;
    document.body.classList.remove("completed");
    $("open").disabled = false;
    engage(false);
    d.highlight = "";
    clearHint();
  }
  function showList(l) {
    leave();
    l.restore();
    if (l.route) selectTrack(l.track.id);
    if (l.site) {
      siteChoice = l.site.elevated ? sites.indexOf(l.site) : 0;
      $("siteWind").value = l.env[3].speed ? "west" : "calm";
    }
    document.querySelector('[data-subject="' + l.subject + '"]').click();
    document.querySelector('[data-mode="' + l.kind + '"]').click();
    center.show();
  }
  function finish(reason) {
    const l = d.lesson;
    if (!l || l.completed || (l.crash && reason === "主动退出")) return;
    panel.close();
    closeExtras();
    if (reason) {
      if (l.route && !l.started) l.saveWeather();
      $("result").classList.toggle("failed", reason !== "主动退出");
      $("outcome").textContent =
        names[l.kind] +
        "　" +
        (reason === "主动退出" ? "已退出" : "本轮未通过");
      $("summary").textContent =
        reason +
        " · 未完成" +
        (l.kind === "exam"
          ? "科目"
          : "「" +
            (l.currentLabel ? l.currentLabel() : steps[current()][1]) +
            "」") +
        "　·　" +
        l.time.toFixed(1) +
        " s";
      if (l.crash)
        $("summary").textContent = reason + " · " + l.time.toFixed(1) + " s";
      if (l.contact)
        $("summary").textContent += " · " + contactStats(l.contact);
      $("lastTry").hidden = false;
      $("result").hidden = reason === "主动退出";
      if (l.route && reason !== "主动退出")
        $("summary").textContent = l.failure(reason);
      if (reason !== "主动退出") failureReport(l, reason);
      $("retry").onclick = () => {
        if (l.route) selectTrack(l.track.id);
        begin(l.kind, l.env, null, l.subject, l.site);
      };
      showList(l);
      return;
    }
    l.completed = true;
    l.cleanup?.();
    $("station").hidden = true;
    mode = "H";
    keys.clear();
    drag = null;
    velocity.setScalar(0);
    turnRate = 0;
    d.highlight = "";
    clearHint();
    $("coach").hidden = $("list").hidden = true;
    $("open").disabled = true;
    document.body.classList.add("completed");
    $("completedMode").textContent =
      (l.route ? "" : (l.site?.id ?? "H01") + "　/　") + names[l.kind];
    // Preserve the live stats element while replacing the previous report.
    $("completion").append($("completedStats"));
    $("completedStats").textContent = l.landing
      ? (l.contact.hard ? "硬着陆" : "正常着陆") +
        " · 已停机 · 复飞 " +
        l.goArounds +
        " 次\n" +
        contactStats(l.contact)
      : "离坪 " +
        h().toFixed(1) +
        " m　·　偏移 " +
        offset().toFixed(1) +
        " m　·　稳定 5 秒";
    if (l.hover)
      $("completedStats").textContent =
        (l.subject === "wind"
          ? "抗风悬停 · 峰值风 " +
            l.maxWind.toFixed(1) +
            " m/s · 辅助 " +
            wind.assist +
            "%"
          : "定点悬停 · 静风") +
        "\n连续 10 秒 · 平均偏移 " +
        (l.radiusSum / 10).toFixed(2) +
        " m · 中断 " +
        l.breaks +
        " 次";
    if (l.route) $("completedStats").textContent = l.stats();
    $("completionTitle").textContent = "训练完成";
    if (l.route) routeReport(l);
    else reportScore(l, h(), offset());
    $("crossTrain").hidden = !l.site?.elevated;
    if (l.site?.elevated)
      $("crossTrain").textContent =
        l.site.id + (l.landing ? " · 接练冷启动与起飞" : " · 接练手动降落");
    presentReport(l);
    $("independent").hidden = l.kind === "practice";
    setTimeout(() => {
      if (d.lesson === l) $("completion").hidden = false;
    }, 1000);
  }
  function choose(action) {
    const l = d.lesson;
    if (!l?.completed || $("completion").hidden) return;
    if (action === "returnList") return showList(l);
    leave();
    if (action === "crossTrain" && l.site?.elevated)
      return begin(
        l.kind,
        l.env,
        l.restore,
        l.landing ? "takeoff" : "landing",
        l.site,
      );
    if (action === "stay") {
      d.alarm = "";
      d.ack = false;
      if (l.route) {
        origin = pos.clone();
        city.starts.routeEnd = [
          pos.x,
          pos.y,
          pos.z,
          T.MathUtils.radToDeg(yaw),
          "福田 · 航线终点",
        ];
        if (!$("start").querySelector('[value="routeEnd"]'))
          $("start").add(new Option("福田 · 航线终点", "routeEnd"));
        $("start").value = "routeEnd";
      }
      if (l.site?.elevated) {
        origin = l.site.pad.clone();
        origin.y += 12;
        const { id, name } = l.site;
        if (!$("start").querySelector('[value="' + id + '"]')) {
          const item = new Option(id + " · " + name, id);
          item.hidden = true;
          $("start").add(item);
        }
        $("start").value = id;
      } else if (l.landing) {
        origin = pos.clone();
        origin.y += 12;
        if (!$("start").querySelector('[value="landed"]')) {
          const item = new Option("H02 落地点", "landed");
          item.hidden = true;
          $("start").add(item);
        }
        $("start").value = "landed";
      }
      return;
    }
    begin(
      action === "again" ? l.kind : "practice",
      l.env,
      l.restore,
      l.subject,
      l.site,
    );
  }
  for (const b of $("completion").querySelectorAll("button"))
    b.onclick = () => choose(b.id);
  function begin(
    kind,
    env,
    savedFlight,
    selected = subject,
    site = siteFor(selected),
  ) {
    if (d.lesson || (urban && !city.ready)) return;
    // Every subject, repeat and cross-training route enters here before capture.
    if (selected === "wind" && (env[3].speed < 2 || env[3].speed > 12)) {
      syncProfile();
      return;
    }
    if (!d.admission.standard()) return;
    center.close();
    panel.close();
    $("lastTry").hidden = $("result").hidden = true;
    const restore = savedFlight ?? capture();
    $("start").value = "ground";
    spawn();
    if (site?.elevated) {
      pos.copy(site.pad);
      origin = pos.clone();
      origin.y += 12;
    }
    setView(true);
    preview(...env);
    engage(true);
    const teach = kind === "teach",
      exam = kind === "exam";
    const siteLabel =
      (site?.id ?? "H01") + (site?.elevated && wind.speed ? " · 西风阵风" : "");
    $("tutorial").hidden = !(teach && selected !== "route");
    $("locate").textContent = selected === "route" ? "回正 NAV" : "定位操作件";
    $("locate").hidden = !teach;
    $("fold").hidden = exam;
    $("steady").hidden = false;
    $("steady").max = 5;
    if (selected !== "takeoff") {
      const factory =
        selected === "route"
          ? createRoute
          : selected === "landing"
            ? createLanding
            : createHover;
      const l = factory(
        {
          kind,
          env,
          restore,
          subject: selected,
          site,
          time: 0,
          errors: 0,
          completed: false,
        },
        finish,
      );
      d.lesson = l;
      if (site?.elevated) centerView();
      $("list").replaceChildren(
        ...l.checks().map(() => document.createElement("span")),
      );
      $("list").hidden = kind !== "practice";
      $("lessonName").textContent =
        (l.route ? l.track.name : siteLabel) + "    /    " + names[kind];
      l.draw();
      return;
    }
    if (!exam)
      $("list").replaceChildren(
        ...steps.map(() => document.createElement("span")),
      );
    $("list").hidden = kind !== "practice";
    $("lessonName").textContent = siteLabel + "    /    " + names[kind];
    function reject() {
      return d.refuse(
        exam ? "启动条件未满足" : "未就绪 · " + steps[current()][1],
      );
    }
    function intercept(k) {
      if (d.lesson.completed) return true;
      if (k === "9") return false;
      if ("NRL".includes(k) || (k === "T" && !teach))
        return d.refuse("本模式禁用自动程序");
      if ("45678FG".includes(k)) return false;
      if (k === "H" && !grounded) {
        keys.clear();
        mode = "H";
        return true;
      }
      const i = current();
      if (i === 9 && (k === "E" || k === "T")) {
        grounded = false;
        velocity.y = 0.18;
        mode = k === "T" ? "T" : "manual";
        d.page = "7";
        d.alarm = "";
        keys.clear();
        if (k === "E") keys.add("KeyE");
        return true;
      }
      if (!grounded || i >= 9 || steps[i][0] !== k) return reject();
      if (k === "Y" && d.page !== "5")
        return teach ? d.refuse("请切回 SYS 系统页") : reject();
      d.alarm = "";
      d.ack = false;
      return false;
    }
    function step(dt) {
      const l = d.lesson;
      if (l.completed) return;
      l.time += dt;
      if (grounded) return;
      const auto = mode === "T";
      const vertical = auto
        ? clamp((15 - h()) * 1.5, 0, 4)
        : axis("E", "Q") * (fine ? 1 : 3);
      flyManually(dt, vertical, auto);
      if (auto && h() >= 14.94) mode = "H";
      l.peak = Math.max(l.peak, h());
      l.drift = Math.max(l.drift, offset());
      const hazard = siteHazard(site);
      if (hazard) return finish(hazard);
      if (site.elevated && h() < 3 && offset() > site.safe)
        return finish("低空偏移超出安全范围");
      if (offset() > 20) return finish("水平偏移超过 20 m");
      if (h() > 40) return finish("离坪高度超过 40 m");
      if (h() <= 0) return finish("离地后重新触坪");
      l.stable = steady() ? l.stable + dt : 0;
      if (l.stable >= 5) finish("");
    }
    function draw() {
      if (d.lesson.completed) return;
      const l = d.lesson,
        i = current(),
        [k, name, , tip] = steps[i];
      d.highlight = teach
        ? [2, 3, 8].includes(i) && d.page !== "5"
          ? "5"
          : k
        : "";
      if (!teach) $("focus").textContent = "冷启动与定点悬停";
      $("instruction").textContent = teach
        ? k === "K" && d.cover
          ? "保护盖已开，再按 K 解锁"
          : tip
        : "离坪 15 ± 2 m　·　水平偏移 ≤ 3 m";
      if (teach) {
        const key =
          d.highlight === "ALT"
            ? "E / Q"
            : d.highlight === "SYS" || d.highlight === "RPM"
              ? ""
              : d.highlight;
        tutorial(
          i,
          steps.length,
          name,
          key,
          key === "5"
            ? "系统页"
            : k === "P"
              ? "主电源"
              : k === "ALT"
                ? "升降"
                : k === "H"
                  ? "制动悬停"
                  : name,
        );
      }
      $("readings").textContent =
        "离坪 " + h().toFixed(1) + " m　偏移 " + offset().toFixed(1) + " m";
      $("steady").value = l.stable;
      $("elapsed").textContent = l.stable.toFixed(1) + " / 5 s";
      $("fold").textContent = $("list").hidden ? "展开清单" : "收起清单";
      if (!$("list").hidden)
        for (const [j, b] of [...$("list").children].entries()) {
          const [code, label, done] = steps[j];
          b.className = done() ? "done" : teach && j === i ? "next" : "";
          b.textContent = (done() ? "✓ " : code + "  ") + label;
        }
    }
    d.lesson = {
      site,
      pad: site.pad,
      safeRadius: site.elevated ? site.safe : undefined,
      restore,
      subject: selected,
      errors: 0,
      peak: 0,
      drift: 0,
      env,
      kind,
      completed: false,
      time: 0,
      stable: 0,
      intercept,
      step,
      draw,
      reject,
      checks: () =>
        exam ? [] : steps.map(([, label, test]) => [label, test()]),
    };
    if (site.elevated) centerView();
    draw();
  }

  $("skyChoice").onchange = () => $("skyChoice").blur();
  $("begin").textContent = "开始训练";
  $("begin").disabled = false;
  $("begin").onclick = () => {
    if (subject === "route")
      return begin(courseMode, [
        "晴",
        6000,
        15.5,
        {
          ...wind.roundConfig(subject, courseMode),
          direction: 270,
          drag: 8,
          fog: 0,
        },
      ]);
    const w = $("skyChoice").value;
    const env =
      w === "沿用当前"
        ? conditions()
        : [
            w,
            { 晴: 6000, 阴: 4800, 雨: 2400, 雪: 1800, 雾: 900 }[w],
            +$("time").value,
          ];
    const field = wind.roundConfig(subject, courseMode);
    if (siteFor()?.elevated && $("siteWind").value === "west")
      Object.assign(field, { speed: 4, gust: 2, direction: 270, assist: 80 });
    if (w !== "沿用当前") field.fog = 0;
    begin(courseMode, [...env, field]);
  };
  $("exitCourse").onclick = () => finish("主动退出");
  $("fold").onclick = () => {
    $("list").hidden = !$("list").hidden;
  };
  $("locate").onclick = () => {
    setView(true);
    centerView();
    if (d.lesson.route) {
      d.page = "6";
      return;
    }
    if (d.lesson.hover) {
      d.page = "7";
      return;
    }
    if (d.lesson.landing) {
      if (d.highlight === "ALT") pitch = rad(-34);
      return;
    }
    if ([2, 3, 8].includes(current()) && power) d.page = "5";
    if (current() >= 9) {
      pitch = rad(-34);
      d.page = "7";
    }
  };
}
function contactStats(c) {
  return (
    "偏移 " +
    c.r.toFixed(1) +
    " m　水平 " +
    c.v.toFixed(2) +
    " m/s　下沉 " +
    c.sink.toFixed(2) +
    " m/s"
  );
}
// Demo weights in docs/assessment.md. A failed approach never receives a pass score.
function reportScore(l, height, offset) {
  const c = l.contact;
  const rows = l.hover
    ? [
        ["位置", 35, l.radiusSum * 1.2, "接近圆心时提前松键，减小平均偏移。"],
        ["高度", 20, l.heightSum * 1.1, "留意离坪高度，短按 E 或 Q 微调。"],
        [
          "平稳",
          25,
          Math.max(0, l.speedSum - 3) * 1.6,
          "减小单次修正幅度，避免反复穿过中心。",
        ],
        ["连续", 10, l.breaks * 2, "注意漂移趋势，出圈前提前修正。"],
        [
          "时间",
          10,
          Math.max(0, l.time - 25) / 6,
          "先稳住高度，再逐步修正水平位置。",
        ],
      ]
    : l.landing
      ? [
          [
            "流程",
            15,
            l.errors * 3 + (l.landSeen ? 0 : 3),
            "减少联锁误操作，使用 LAND 确认相对位置。",
          ],
          [
            "平稳",
            15,
            Math.max(0, l.lowSpeed - 0.5) * 6,
            "进入最后 3 m 前先稳住水平速度。",
          ],
          [
            "高度",
            15,
            Math.max(0, l.lowOffset - 3) * 1.5,
            "先对中，再进入最后 3 m。",
          ],
          ["位置", 25, c.r * 1.5, "用短促的横移修正中心偏差。"],
          [
            "接地",
            25,
            c.hard ? 15 : Math.max(0, c.sink - 0.7) * 10 + c.v * 6,
            "接地前用精调减小下沉和水平速度。",
          ],
          [
            "时间",
            5,
            Math.max(0, l.time - 90) / 10,
            "熟悉仪表切换，保留充分的减速时间。",
          ],
        ]
      : [
          ["流程", 40, l.errors * 4, "留意自检状态和动力联锁。"],
          [
            "平稳",
            20,
            Math.max(0, l.peak - 16) * 2 + l.drift,
            "减少爬升过冲和横移。",
          ],
          ["高度", 20, Math.abs(height - 15) * 5, "接近目标时切换精调。"],
          ["位置", 10, offset * 3, "对准起降坪中心。"],
          [
            "时间",
            10,
            Math.max(0, l.time - 60) / 5,
            "熟悉启动检查，等转速就绪再离地。",
          ],
        ];
  const grid = document.createElement("div"),
    total = document.createElement("b"),
    tip = document.createElement("small");
  grid.className = "points";
  let score = 0,
    loss = 0;
  tip.textContent = "本轮稳定，可尝试不同天气。";
  for (const [name, max, penalty, advice] of rows) {
    const points = clamp(Math.round(max - penalty), 0, max);
    const cell = document.createElement("div"),
      n = document.createElement("span");
    n.textContent = points + "/" + max;
    cell.append(name, n);
    grid.append(cell);
    score += points;
    if (max - points > loss) {
      loss = max - points;
      tip.textContent = advice;
    }
  }
  l.score = score;
  total.textContent =
    score + " / 100 分　·　" + l.env[0] + "　·　误操作 " + l.errors + " 次";
  $("scoreboard").replaceChildren(total, grid, tip);
}
