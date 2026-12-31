// Optional 01 equipment. The sensor viewer keeps the original instruments.
globalThis.flightDeck = (() => {
  const left = ["P", "U", "I", "K", "M"],
    right = ["9", "5", "6", "7", "8"];
  const pages = { 5: "SYS", 6: "NAV", 7: "LAND", 8: "CHK" };
  const bottom = ["Y", "4", "B", "F", "G", "T", "H", "N", "R", "L"];
  const equipment = [
    ["U", "航电"],
    ["I", "飞控"],
    ["K", "解锁"],
    ["Y", "验电"],
    ["4", "雨刷"],
    ["9", "确认"],
    ...Object.entries(pages),
  ];
  const d = { equipment, lesson: null, highlight: "", glass: null };
  function reset(on) {
    Object.assign(d, {
      av: on,
      fc: on,
      test: on ? 2 : 0,
      checked: on,
      armed: on,
      cover: false,
      wipe: false,
      page: on ? "6" : "5",
      alarm: "",
      ack: false,
      highlight: "",
    });
    d.glass?.reset();
  }
  reset(false);
  function refuse(reason) {
    if (d.lesson && !d.lesson.completed) d.lesson.errors++;
    d.alarm = reason;
    d.ack = false;
    notice(reason);
    return true;
  }
  function handle(k) {
    if (d.lesson?.completed) return true;
    d.audio?.cue("switch");
    if (d.lesson?.intercept(k)) return true;
    if (k === "9") {
      d.ack = true;
      if (d.alarm) notice("已读 · " + d.alarm);
      return true;
    }
    if (k === "P" && motors) return refuse("旋翼运行中，电源锁定");
    if (k === "P" && !motors) {
      reset(!power && !d.lesson);
      return false;
    }
    if (k === "M" && !grounded) return refuse("飞行中禁止关闭旋翼");
    if (!power) return refuse("主电源断开");
    if (pages[k]) {
      d.sensors?.leave();
      d.page = k;
      return true;
    }
    if (k === "4") {
      d.wipe = !d.wipe;
      return true;
    }
    if (k === "M" && !motors && !d.armed) return refuse("动力锁定");
    if (!["U", "I", "K", "Y"].includes(k)) return false;
    if (k === "Y") {
      if (d.test < 2 || d.page !== "5") return refuse("验电不可用");
      d.checked = true;
      notice("电池 96% · 电压正常");
    } else {
      if (motors) return refuse("旋翼运行中，系统锁定");
      if (k === "U") {
        if (d.fc) return refuse("飞控正在运行");
        d.av = !d.av;
        d.test = 0;
        d.checked = false;
      }
      if (k === "I") {
        if (d.armed || !d.checked || !d.av) return refuse("飞控联锁");
        d.fc = !d.fc;
      }
      if (k === "K") {
        if (!d.fc || !navLights) return refuse("动力联锁");
        if (!d.cover) {
          d.cover = true;
          notice("保护盖开启");
          return true;
        }
        d.armed = !d.armed;
        d.cover = false;
      }
    }
    d.alarm = "";
    return true;
  }
  function active() {
    return [
      power && !d.sensors?.active && d.page,
      d.av && "U",
      d.fc && "I",
      d.armed && "K",
      d.checked && "Y",
      d.wipe && "4",
      d.alarm && "9",
    ];
  }
  function install({ block, mesh, edge, dark, alloy, consoleGroup, sticks }) {
    for (const s of [-1, 1]) {
      block(s * 0.775, -0.025, -0.016, 0.15, 0.45, 0.08, edge, consoleGroup);
      block(s * 0.775, -0.025, 0.012, 0.143, 0.444, 0.04, dark, consoleGroup);
    }
    const cover = new T.Group();
    cover.position.set(-0.774, -0.07, 0.078);
    consoleGroup.add(cover);
    const shield = new T.MeshPhongMaterial({
      color: 0xe86427,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    block(0, -0.04, 0, 0.137, 0.08, 0.007, shield, cover);
    for (const s of [-1, 1])
      block(
        s * 0.065,
        -0.04,
        0,
        0.006,
        0.081,
        0.011,
        new T.MeshBasicMaterial({ color: 0xff9129 }),
        cover,
      );
    if (urban) {
      // Articulated grips in cabin space. The lower pedestals join the side consoles.
      const left = sticks[0],
        right = sticks[1];
      left.clear();
      right.clear();
      left.position.set(-0.708, -0.761, -0.58);
      left.scale.set(0.68, 0.91, 0.74);
      right.position.set(0.712, -0.813, -0.582);
      right.scale.set(0.78, 0.86, 0.83);
      const rubber = new T.MeshPhongMaterial({
        color: 0x19212b,
        specular: 0x323841,
        shininess: 18,
      });
      const ring = new T.MeshPhongMaterial({
        color: 0x37cbd2,
        emissive: 0x09555a,
      });
      const cylinder = (g, x, y, z, a, b, h, m, horizontal = false) => {
        const part = mesh(new T.CylinderGeometry(a, b, h, 32), m, x, y, z, g);
        if (horizontal) part.rotation.z = Math.PI / 2;
        return part;
      };
      for (const s of [-1, 1]) {
        block(s * 0.707, -0.926, -0.578, 0.238, 0.252, 0.363, dark);
        block(s * 0.707, -0.8, -0.578, 0.237, 0.018, 0.36, edge);
        block(s * 0.707, -0.789, -0.578, 0.198, 0.009, 0.32, rubber);
      }
      block(-0.708, -0.778, -0.58, 0.045, 0.025, 0.296, dark);
      for (let n = -3; n <= 3; n++)
        block(-0.634, -0.778, -0.58 + n * 0.038, 0.021, 0.004, 0.005, alloy);
      block(0, 0.027, 0, 0.042, 0.225, 0.043, edge, left);
      const grip = cylinder(left, 0, 0.15, 0, 0.049, 0.049, 0.17, rubber, true);
      for (const s of [-1, 1])
        cylinder(left, s * 0.086, 0.15, 0, 0.048, 0.048, 0.01, alloy, true);
      cylinder(left, -0.07, 0.15, 0, 0.05, 0.05, 0.009, ring, true);
      grip.onBeforeRender = () =>
        ring.emissive.setHex(
          ["E", "ALT"].includes(d.highlight) ? 0xff9200 : 0x09555a,
        );
      cylinder(right, 0, 0.03, 0, 0.08, 0.094, 0.033, rubber);
      cylinder(right, 0, 0.052, 0, 0.068, 0.068, 0.013, alloy);
      const profile = [
        [0.055, 0.052],
        [0.046, 0.071],
        [0.029, 0.097],
        [0.026, 0.152],
        [0.033, 0.199],
        [0.049, 0.23],
        [0.052, 0.262],
        [0.041, 0.28],
        [0.001, 0.29],
      ];
      mesh(
        new T.LatheGeometry(
          profile.map(([r, h]) => new T.Vector2(r, h)),
          36,
        ),
        rubber,
        0,
        0,
        0,
        right,
      );
      const hat = cylinder(
        right,
        -0.008,
        0.255,
        0.044,
        0.023,
        0.022,
        0.013,
        edge,
      );
      hat.rotation.x = 0.92;
      hat.rotation.z = 0.56;
      const trigger = cylinder(
        right,
        0.028,
        0.218,
        0.036,
        0.013,
        0.015,
        0.014,
        new T.MeshPhongMaterial({ color: 0xf13e26 }),
      );
      trigger.rotation.x = 0.92;
      trigger.rotation.z = 0.56;
      return cover;
    }
    const collective = sticks[0];
    collective.clear();
    block(0, 0.07, 0, 0.052, 0.15, 0.054, alloy, collective);
    block(0, 0.14, 0.045, 0.075, 0.072, 0.37, dark, collective);
    block(0, 0.15, -0.107, 0.095, 0.093, 0.118, edge, collective);
    const grip = block(
      0,
      0.19,
      -0.108,
      0.078,
      0.03,
      0.076,
      new T.MeshPhongMaterial({ color: 0x128797 }),
      collective,
    );
    grip.onBeforeRender = () =>
      grip.material.emissive.setHex(
        d.highlight === "E" || d.highlight === "ALT" ? 0xff9300 : 0,
      );
    for (let i = 0; i < 7; i++)
      block(0, 0.156, i * 0.026 - 0.021, 0.079, 0.049, 0.008, edge, collective);
    block(-0.49, -0.935, -0.55, 0.108, 0.05, 0.42, dark);
    block(0.49, -0.945, -0.58, 0.22, 0.055, 0.32, dark);
    return cover;
  }
  function place(k) {
    if (bottom.includes(k))
      return [(bottom.indexOf(k) - 4.5) * 0.137, -0.257, 1, 1];
    const list = left.includes(k) ? left : right;
    return [
      list === left ? -0.774 : 0.774,
      0.149 - list.indexOf(k) * 0.087,
      1,
      0.81,
    ];
  }
  function paint({ rect, label, line, arc, cyan, lime, white, amber }, nav) {
    const ok = (v) => (v ? lime : "#7b91a6");
    const a = nearest(),
      padPos = d.lesson?.pad ?? pads[d.lesson ? 0 : a.index],
      h = pos.y - padPos.y;
    const dx = pos.x - padPos.x,
      dz = pos.z - padPos.z;
    rect(0, 0, 640, 332, "#061522");
    if (d.page === "6") return nav();
    rect(0, 0, 640, 42, "#08192a");
    line(16, 43, 624, 43, cyan, 2);
    label(
      {
        5: "SYS   系统监控",
        7: "LAND   平台定位",
        8: d.lesson ? "CHK   检查单" : "CHK   起飞检查单",
      }[d.page],
      18,
      22,
      26,
      white,
      "left",
    );
    label(
      d.alarm
        ? (d.ack ? "已读 " : "告警 ") + d.alarm
        : d.page === "8"
          ? ""
          : "EVE   /   01",
      622,
      22,
      20,
      d.alarm ? amber : white,
      "right",
    );
    if (d.page === "5") {
      const items = [
        ["主电", power],
        ["航电", d.av],
        ["飞控", d.fc],
        ["解锁", d.armed],
      ];
      items.forEach(([name, on], i) => {
        rect(14 + 155 * i, 56, 145, 46, "#132f42", 5);
        label(name + (on ? " ON" : " OFF"), 86 + i * 155, 79, 23, ok(on));
      });
      rect(14, 113, 612, 48, d.highlight === "SYS" ? "#684817" : "#102438", 5);
      label(
        "电池 96%  " + (d.checked ? "已检" : "未检"),
        30,
        137,
        23,
        lime,
        "left",
      );
      label(
        !d.av
          ? "自检待机"
          : d.test === 2
            ? "自检通过"
            : "自检 " + Math.floor(50 * d.test) + "%",
        607,
        137,
        23,
        d.test === 2 ? lime : amber,
        "right",
      );
      label(
        "升力旋翼    " + (rpm >= 0.95 ? "就绪" : motors ? "加速中" : "停机"),
        18,
        187,
        22,
        d.highlight === "RPM" ? amber : white,
        "left",
      );
      label(Math.round(1800 * rpm) + " RPM", 620, 187, 24, cyan, "right");
      for (let i = 0; i < 8; i++) {
        const x = 18 + i * 77;
        rect(x, 209, 62, 78, "#163245", 4);
        rect(
          x,
          287 - rpm * 78,
          62,
          rpm * 78,
          rpm >= 0.95 ? "#16b996" : "#db9b47",
          4,
        );
        label("0" + (i + 1), x + 31, 308, 21);
      }
    } else if (d.page === "7") {
      const scale =
          118 /
          Math.max(
            6,
            d.lesson?.site?.elevated ? d.lesson.safeRadius : 0,
            Math.abs(dx),
            Math.abs(dz),
          ),
        x = 165 + dx * scale,
        z = 181 + dz * scale;
      for (const r of [60, 120]) arc(165, 181, r, 0, Math.PI * 2, "#315470");
      const radius = d.lesson?.safeRadius;
      if (radius && radius * scale <= 120)
        arc(165, 181, radius * scale, 0, Math.PI * 2, amber, 3);
      arc(
        165,
        181,
        (d.lesson?.hover ? 2.5 : 3) * scale,
        0,
        Math.PI * 2,
        lime,
        3,
      );
      line(35, 181, 295, 181, "#3a637b");
      line(165, 56, 165, 306, "#3a637b");
      line(x, z, x + velocity.x * scale, z + velocity.z * scale, amber, 4);
      if (radius)
        line(x, z, x + 22 * Math.sin(yaw), z - 22 * Math.cos(yaw), white, 4);
      arc(x, z, 8, 0, Math.PI * 2, white, 6);
      const warn = radius
        ? [
            false,
            false,
            Math.hypot(dx, dz) > radius,
            Math.hypot(velocity.x, velocity.z) > 0.6,
            velocity.y < -1,
          ]
        : [];
      [
        "H0" + (pads.indexOf(padPos) + 1) + "   北向上",
        "离坪   " + h.toFixed(1) + " m",
        "偏移   " + Math.hypot(dx, dz).toFixed(1) + " m",
        "地速   " + Math.hypot(velocity.x, velocity.z).toFixed(1) + " m/s",
        "升降   " + velocity.y.toFixed(1) + " m/s",
      ].forEach((v, i) =>
        label(
          v,
          331,
          81 + i * 51,
          25,
          warn[i] ? amber : i === 1 ? lime : white,
          "left",
        ),
      );
    } else {
      const checks = d.lesson?.checks() ?? [
        ["主电", power],
        ["航电", d.av],
        ["自检", d.test === 2],
        ["电池", d.checked],
        ["航灯", navLights],
        ["飞控", d.fc],
        ["动力解锁", d.armed],
        ["旋翼就绪", rpm >= 0.95],
      ];
      if (!checks.length) {
        label("考核期间检查单关闭", 320, 180, 26, amber);
        return;
      }
      const count = checks.filter(([, ok]) => ok).length;
      if (!d.alarm)
        label(
          pad(count) + " / " + pad(checks.length),
          615,
          22,
          27,
          white,
          "right",
        );
      const rows = Math.ceil(checks.length / 2),
        spacing = 211 / rows;
      checks.forEach(([name, on], i) => {
        const x = 40 + Math.floor(i / rows) * 306,
          y = 50 + ((i % rows) + 0.5) * spacing;
        if (on) {
          line(x, y, x + 7, y + 7, lime, 5);
          line(x + 6, y + 7, x + 21, y - 10, lime, 5);
        } else arc(x + 9, y, 8, 0, Math.PI * 2, "#91aabb", 2);
        const names = {
          主电: "主电源",
          航电: "航电系统",
          自检: "系统自检",
          电池: "电池检查",
          航灯: "航行灯",
          飞控: "飞控系统",
        };
        label(
          names[name] ?? name,
          x + 39,
          y,
          Math.min(28, spacing * 0.77, 232 / name.length),
          on ? white : "#a6c0d7",
          "left",
        );
      });
      line(18, 267, 622, 267, cyan, 1.6);
      label(
        count === checks.length
          ? d.lesson
            ? "检查完成"
            : "起飞准备完成"
          : "待完成 " + (checks.length - count) + " 项",
        320,
        300,
        28,
        count === checks.length ? white : cyan,
      );
    }
  }
  function pfd({ label, rect, line, cyan, lime, amber }) {
    label(
      "电量 96%  " + (d.fc ? "飞控 开" : "飞控 关"),
      620,
      309,
      19,
      d.fc ? lime : amber,
      "right",
    );
    if (d.lesson?.route) {
      rect(146, 232, 348, 45, "#081725de", 6);
      label(
        d.lesson.completed
          ? "航线完成"
          : d.lesson.currentLabel() + "  目标 " + d.lesson.gate.y + " m",
        320,
        255,
        24,
        cyan,
      );
      const y = clamp(167 + (pos.y - d.lesson.gate.y) * 1.9, 80, 250);
      line(513, y, 537, y, amber, 6);
      return;
    }
    if (d.lesson || nearest().distance <= 20) {
      const landing = d.lesson?.landing;
      const h =
        pos.y -
        (d.lesson?.pad?.y ?? (d.lesson ? touch : pads[nearest().index].y));
      rect(146, 232, 348, 45, "#081725de", 6);
      label(
        "离坪 " +
          h.toFixed(1) +
          " m" +
          (landing ? "  " + d.lesson.site.id : d.lesson ? "  目标 15 m" : ""),
        320,
        255,
        24,
        d.highlight === "ALT" ? amber : cyan,
      );
      if (d.lesson) {
        const y = clamp(167 + (h - (landing ? 0 : 15)) * 1.9, 80, 250);
        line(513, y, 537, y, amber, 6);
      }
    }
  }
  return Object.assign(d, {
    reset,
    handle,
    refuse,
    active,
    install,
    place,
    paint,
    pfd,
    tick(dt) {
      if (power && d.av) d.test = Math.min(2, d.test + dt);
    },
    signature() {
      return [
        d.page,
        d.av,
        d.fc,
        d.test,
        d.checked,
        d.armed,
        d.alarm,
        d.ack,
        d.highlight,
        Math.round(rpm * 1800),
        navLights,
        power,
        d.lesson?.kind,
        d.lesson?.index,
        d.lesson?.landing,
        d.lesson?.hover,
        d.lesson?.identified,
        d.lesson?.landSeen,
        d.lesson?.pad?.y,
        grounded,
        d.lesson?.stable >= 5,
      ].join(":");
    },
  });
})();
