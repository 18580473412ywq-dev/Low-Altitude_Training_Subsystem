// 01 owns flight, timing and audio. Fetch local scripts only on an explicit import.
(() => {
  const dock = $("sensorDock"),
    file = $("sensorFile"),
    select = $("sensorSelect"),
    canvas = $("sensorImage"),
    g = canvas.getContext("2d"),
    second = $("secondSelect"),
    g2 = $("secondImage").getContext("2d");
  let page = false,
    dual = false,
    revision = 0;
  const admission = flightDeck.admission;
  const loaded = new Map();
  let current = null, restore = null, graphics;
  async function scripts(folder, names) {
    for (const name of names) {
      const src = "../" + folder + "/" + name + ".js";
      if (!loaded.has(src)) loaded.set(src, new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.onload = resolve;
        script.onerror = () => {
          loaded.delete(src);
          script.remove();
          reject(Error("缺少离线资源 " + src));
        };
        document.head.append(script);
      }));
      await loaded.get(src);
    }
  }
  async function resources(data) {
    if (data?.module === "04-trials" || data?.schema_version === "1.6") {
      window.airframes ??= {};
      await scripts("04-training", [
        "models/UAV-01", "models/EVT-01", "models/EVT-02", "micro", "details",
        "source-blade", "blades", "fittings", "structure", "airframe",
        "engine", "exchange", "connect02",
      ]);
    }
    if (data?.module === "02-sensors") await scripts("02-sensors", [
      "faults", "catalogue", "hardware", "gimbal-ui", "perception",
      "device-screen", "optics", "sight",
    ]);
  }
  function validate(data) {
    if (!urban || !city.ready) throw Error("请先进入深圳并等待地图加载");
    if (!aircraft.exterior.eve || (!flightDeck.retrofit &&
        aircraft.exterior.model !== aircraft.exterior.eve))
      throw Error("请先恢复内置 Eve 外观");
    if (data.module === "04-trials") return null;
    const plan = Lab.load(data),
      a = Lab.evaluate(plan),
      p = data.parameters;
    if (a.frame.display !== "cockpit-mfd" ||
        (a.frame.trials ? !["EVT-01", "EVT-02"].includes(a.frame.model) : a.frame.model !== "eve"))
      throw Error("01 仅支持 Eve 和已验证的两款 EVT 座舱");
    if (!a.items.length) throw Error("方案没有已安装的设备");
    const site = a.env.site || "air";
    if (!Object.hasOwn(city.starts, site) || !Object.hasOwn(Lab.sites, site))
      throw Error("不支持此观测点");
    if ((a.env.fog || 0) > 80) throw Error("01 支持的附加雾强上限为 80%");
    const raw = p.environment;
    for (const key of ["name", "sky", "temp", "hour", "site", "fog", "task"])
      if (raw?.[key] !== a.env[key]) throw Error("环境快照不一致");
    if (
      !raw?.needs ||
      Object.keys(raw.needs).length !== Object.keys(a.env.needs).length ||
      Object.entries(a.env.needs).some(([k, v]) => raw.needs[k] !== v) ||
      (!a.env.targets && raw.targets !== undefined)
    )
      throw Error("任务或目标快照不一致");
    if (
      p.model !== a.frame.model ||
      p.resource !== a.frame.resource ||
      p.display?.target !== a.frame.display
    )
      throw Error("机型资源或显示类型不一致");
    const expected = Lab.pack(plan).parameters;
    const pages = p.display.pages;
    if (
      !Array.isArray(pages) ||
      pages.length !== a.items.length ||
      expected.display.pages.some(
        ({ slot, mode }) =>
          !pages.some((page) => page?.slot === slot && page.mode === mode),
      )
    )
      throw Error("显示页面与已装设备不一致");
    if (
      Object.entries(expected.sound_events).some(
        ([key, value]) => p.sound_events?.[key] !== value,
      )
    )
      throw Error("声音事件不匹配");
    if (p.limits?.kg !== a.frame.kg || p.limits?.watts !== a.frame.watts)
      throw Error("机型载荷或供电参数不一致");
    for (const slot of a.frame.slots) {
      const m = p.mounts.find((v) => v.id === slot.id);
      if (
        !!m.internal !== !!slot.internal ||
        ["xyz", "axis"].some(
          (k) => JSON.stringify(slot[k]) !== JSON.stringify(m[k]),
        )
      )
        throw Error("机位坐标不一致");
    }
    return { plan, a, site };
  }
  $("loadSensors").onclick = () => {
    if (flightDeck.lesson) return;
    admission.cancel();
    file.click();
  };
  function error(message) {
    $("sensorError").textContent = message;
    notice(message, 4500);
  }
  file.onchange = () => {
    const f = file.files[0];
    file.value = "";
    if (f) loadPlan(f, "home");
  };
  file.oncancel = admission.cancel;
  $("airframe-file").oncancel = admission.cancel;
  flightDeck.readPlan = (file) => loadPlan(file, "file");
  function apply(next, fit) {
    restore ??= flightDeck.captureFreeFlight();
    closeSettings();
    const modified = !!flightDeck.retrofit;
    admission.install(fit);
    if (fit) wind.set(admission.weatherFor(fit));
    else if (modified) wind.set();
    $("sensorError").textContent = "";
    current = next;
    flightDeck.sensors = next ? driver : null;
    dock.hidden = !next;
    if (!next) {
      $("start").value = "air";
      spawn();
      preview("晴", 6000, 14);
      setView(false);
      notice(fit.template.model + " 已应用 · V 切换座舱 · 首页可恢复 Eve", 3200);
      return;
    }
    const { a, plan } = next;
    $("targetMode").value = "course";
    select.replaceChildren(...a.items.map(
      (i) => new Option(i.slot.id + " 位 · " + i.device.name, i.slot.id),
    ));
    const configured = Object.keys(plan.faults || {});
    if (configured.length) select.value = configured[0];
    second.replaceChildren(...Array.from(select.options, (o) => new Option(o.text, o.value)));
    second.selectedIndex = select.selectedIndex === 0 ? 1 : 0;
    $("dualSensor").hidden = a.items.length < 2;
    $("sensorTitle").textContent = a.env.name + " · " + a.frame.name;
    $("sensorDetails").textContent = a.issues.join("\n");
    setView(true);
    driver.restartFlight();
    notice((fit ? fit.template.model + " · " : "") + "已载入 " + a.items.length +
      " 台模拟设备" + (a.issues.length ? "，存在 " + a.issues.length + " 项规格提示" : ""));
  }
  async function loadPlan(source, route, valid = admission.ticket()) {
    const direct = route === "01" || route === "02";
    if (!valid()) return { reason: "已取消或训练锁定标准 Eve" };
    $("loadSensors").disabled = true;
    try {
      let data;
      if (route === "01") data = source;
      else {
        if (source.size > 512000) throw Error("文件超过 512000 字节");
        data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await source.arrayBuffer()));
      }
      if (route === "01" ? data?.module !== "04-trials" :
          route === "02" ? data?.module !== "02-sensors" :
          !["04-trials", "02-sensors"].includes(data?.module))
        throw Error("需要 04 性能验证包或 02 感知方案");
      if (!valid()) return { reason: "接入已取消" };
      await resources(data);
      if (direct) {
        const start = performance.now();
        while (valid() && (!city.ready || !aircraft.exterior.eve)) {
          if (performance.now() - start > 30000)
            throw Error("地图或 Eve 尚未就绪，请手动载入 JSON");
          await new Promise((resolve) => setTimeout(resolve, 80));
        }
      }
      if (!valid()) return { reason: "接入已取消" };
      if (flightDeck.lesson || pausePanel.open ||
          (route === "home" ? !$("homePanel").open :
            document.querySelector("dialog[open]" + (direct ? "" : ":not(#homePanel)"))))
        throw Error("请在深圳自由飞行载入");
      const next = validate(data);
      const packet = next ? next.a.frame.trials : data;
      if (next) graphics ??= createDisplay();
      const fit = packet ? admission.prepare(packet, next?.a.items) : null;
      apply(next, fit);
      // Require a rendered flight frame, including the mounted hardware, before acknowledging.
      await new Promise(requestAnimationFrame);
      if (!valid() || next !== current || fit !== flightDeck.retrofit ||
          (fit && (!fit.drawn || aircraft.exterior.model !== fit.m.root ||
            fit.m.root.parent !== aircraft.group || !fit.m.root.visible ||
            fit.m.rotors.length !== packet.parameters.rotors.length)))
        return { reason: "飞行状态已变，请核对目标机型" };
      return { applied: true, model: fit?.template.model ?? "eve" };
    } catch (e) {
      const reason = e instanceof SyntaxError || e instanceof TypeError
        ? "请检查 UTF-8 JSON 结构" : e.message;
      if (valid()) error("方案未载入 · " + reason);
      return { reason };
    } finally {
      if (valid()) $("loadSensors").disabled = false;
    }
  }

  // file:// has opaque origins. Only the opener receives this single-use reply port.
  function connect() {
    const params = new URLSearchParams(location.hash.slice(1));
    const via02 = location.hash.startsWith("#sense-");
    if (!via02 && params.get("target") !== "01") return;
    const request = via02 ? location.hash.slice(7) : params.get("from04");
    if (!request || !opener) return error("请在飞行首页手动载入 JSON");
    if (via02) history.replaceState(null, "", location.href.split("#")[0]);
    const valid = admission.ticket();
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => {
      port1.close();
      if (valid()) error("方案传递中断，请在飞行首页手动载入 JSON");
    }, 15000);
    port1.onmessage = async ({ data }) => {
      clearTimeout(timer);
      port1.onmessage = null;
      let result;
      if (via02 && typeof data === "string")
        result = await loadPlan(new Blob([data]), "02", valid);
      else if (!via02 && data?.request === request && data.target === "01" && data.type === "04-trials")
        result = await loadPlan(data.packet, "01", valid);
      else result = { reason: "接入消息与请求不匹配" };
      port1.postMessage({
        type: via02 ? "02-result" : "04-result", request, target: "01", ...result,
      });
      port1.close();
    };
    opener.postMessage(via02 ? { request } :
      { type: "04-ready", version: "1.0", request, target: "01" }, "*", [port2]);
    window.opener = null;
  }
  connect();
  function settings(on) {
    $("sensorOptions").hidden = !on;
    $("sensorTools").setAttribute("aria-expanded", String(on));
  }
  const expanded = () => !dock.classList.contains("folded");
  function invalidate() {
    current.last = -Infinity;
    current.scan = {};
  }
  function controls() {
    const ids = [select.value, ...(dual ? [second.value] : [])];
    const pod = current.pod;
    const linked = ids.filter((id) => pod?.channels.includes(id));
    for (const [index, el] of [canvas, $("secondImage")].entries()) {
      const steer = linked.includes(ids[index]);
      el.classList.toggle("steerable", steer);
      el.title = steer ? "拖动画面控制吊舱" : "固定机位";
    }
    const zoomable = ids.filter((id) =>
      current.a.items.some((i) => i.slot.id === id && i.device.kind === "rgb"),
    );
    $("podPanel").hidden = !linked.length && !zoomable.length;
    $("podLabel").textContent = linked.length
      ? "吊舱 " + pod.channels.join("/") + " · 拖动画面"
      : "";
    $("podSteer").hidden = !linked.length;
    if (linked.length)
      syncSteer = podControls(
        $("podSteer"),
        pod,
        () => (current.last = -Infinity),
      );
    $("podZoom").hidden = !zoomable.length;
    if (zoomable.length) {
      const chooser = $("podZoomSeat"),
        lens = $("podMagnification");
      chooser.replaceChildren(
        ...zoomable.map((id) => new Option(id + " 位", id)),
      );
      chooser.onchange = () => {
        lens.value = current.zoom[chooser.value];
        $("podScale").value = lens.value + "×";
        chooser.blur();
      };
      chooser.onchange();
      lens.oninput = () => {
        current.zoom[chooser.value] = Number(lens.value);
        $("podScale").value = lens.value + "×";
        invalidate();
      };
      $("podZoom").firstChild.textContent =
        zoomable.length === 1 ? zoomable[0] + " 变焦 " : "变焦 ";
    }
    invalidate();
  }
  // Only the active sensor canvases capture a drag. The flight view keeps head-look.
  for (const el of [canvas, $("secondImage")]) {
    let start;
    el.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary || !el.classList.contains("steerable"))
        return;
      const item = el === canvas ? current.output : current.secondary;
      if (!item) return;
      el.setPointerCapture(e.pointerId);
      start = {
        x: e.clientX,
        y: e.clientY,
        pan: current.pod.pan,
        tilt: current.pod.tilt,
        scale: item.fov / el.clientWidth,
      };
    };
    el.onpointermove = (e) => {
      if (!start || !el.hasPointerCapture(e.pointerId)) return;
      const pod = current.pod;
      pod.pan = T.MathUtils.clamp(
        Math.round(start.pan + (e.clientX - start.x) * start.scale),
        -120,
        120,
      );
      pod.tilt = T.MathUtils.clamp(
        Math.round(start.tilt - (e.clientY - start.y) * start.scale),
        -80,
        30,
      );
      syncSteer();
      current.last = -Infinity;
    };
    el.onlostpointercapture = () => {
      start = null;
    };
  }
  let syncSteer;
  function pair(on) {
    dual = on && second.options.length > 1;
    $("dualSensor").setAttribute("aria-pressed", String(dual));
    dock.classList.toggle("dual", dual);
    $("secondFeed").hidden = !dual;
    if (!dual) {
      current.secondary = null;
      $("secondRead").replaceChildren();
      $("secondAlert").textContent = "";
      $("secondRestore").hidden = true;
      g2.clearRect(0, 0, 480, 320);
    }
    controls();
  }
  function fold(on) {
    settings(false);
    if (!on && flightDeck.lesson && !$("list").hidden) $("fold").click();
    dock.classList.toggle("folded", on);
    $("sensorFold").setAttribute("aria-expanded", String(!on));
    pair(false);
  }
  function show() {
    page = true;
    fold(false);
  }
  $("sensorTools").onclick = () => settings($("sensorOptions").hidden);
  $("sensorFold").onclick = show;
  $("closeSensor").onclick = () => fold(true);
  $("dualSensor").onclick = () => pair(!dual);
  $("fold").addEventListener("click", () => {
    if (current && !$("list").hidden) fold(true);
  });
  $("unloadSensors").onclick = $("restoreEve").onclick = flightDeck.unloadPlan = () => {
    if (!restore || flightDeck.lesson) return;
    admission.cancel();
    admission.install(null);
    current = null;
    flightDeck.sensors = null;
    dock.hidden = true;
    keys.clear();
    restore();
    restore = null;
    $("sensorError").textContent = "";
    notice("已卸载，恢复原自由飞行");
  };
  // Anchor once on entry. Neither turning nor replaying faults moves these fixtures.
  function placeTargets() {
    const { site, a, plan, anchor } = current;
    const course = anchor && $("targetMode").value === "course";
    const targets = Perception.targets(
      course ? anchor : city.starts[site],
      Object.keys(Lab.sites).indexOf(site),
      plan.scenario === "fire",
      a.env.targets,
    );
    let raised = 0;
    if (course) {
      for (const t of targets) {
        const floor = city.height(t.x, t.z) + 12;
        if (t.y < floor) {
          t.y = floor;
          raised++;
        }
      }
    }
    current.targets = targets;
    DeviceScreen.place(graphics.pods, targets);
    current.last = -Infinity;
    current.scan = {};
    $("targetHint").textContent =
      (course ? "固定于训练起点周围" : "固定于" + city.starts[site][4]) +
      " · " +
      targets.length +
      " 个标靶" +
      (raised ? "\n" + raised + " 个标靶抬至离地 12 m" : "");
  }
  $("targetMode").onchange = () => {
    $("targetMode").blur();
    placeTargets();
  };
  function startSession() {
    current.lesson = flightDeck.lesson;
    current.anchor = current.lesson
      ? [...pos.toArray(), T.MathUtils.radToDeg(yaw)]
      : null;
    placeTargets();
    reset();
    page = !current.lesson;
    fold(true);
  }
  function reset() {
    current.time = 0;
    current.last = -Infinity;
    current.lastAlarm = -Infinity;
    current.scan = {};
    current.timeline = FaultSim.timeline();
    current.config = { ...current.plan.faults };
    current.pod = structuredClone(current.plan.gimbal);
    current.zoom = Object.fromEntries(
      current.a.items
        .filter((i) => i.device.kind === "rgb")
        .map((i) => [i.slot.id, i.device.opticalZoom]),
    );
    current.secondary = null;
    controls();
    current.output = null;
    $("sensorRead").textContent = "等待采样";
    $("sensorAlert").textContent = "";
    g.clearRect(0, 0, 480, 320);
  }
  function restoreOne(id) {
    delete current.config[id];
    invalidate();
    notice(id + " 位已恢复");
  }
  $("restoreSlot").onclick = () => restoreOne(select.value);
  $("secondRestore").onclick = () => restoreOne(second.value);
  $("otherFault").onclick = () => {
    select.value = $("otherFault").dataset.slot;
    select.onchange();
  };
  $("recoverSensors").onclick = () => {
    current.config = {};
    invalidate();
    notice("已恢复全部设备，重置实验可重放");
  };
  $("resetSensors").onclick = reset;
  for (const [input, other] of [
    [select, second],
    [second, select],
  ])
    input.onchange = () => {
      if (other.value === input.value)
        other.selectedIndex = input.selectedIndex === 0 ? 1 : 0;
      input.blur();
      controls();
      audio.cue("switch");
    };
  // Keep the H02 navigation callout beside the sensor window.
  let bounds;
  new ResizeObserver(() => {
    bounds = dock.getBoundingClientRect();
  }).observe(dock);
  addEventListener("resize", () => {
    if (current) bounds = dock.getBoundingClientRect();
  });
  // Keep the radar values and their labels together on the panel and the MFD.
  function radarSummary(hits, points, range) {
    const near = hits.reduce(
      (a, b) => (!a || b.distance < a.distance ? b : a),
      null,
    );
    const rows = [["回波", hits.length + " 个"]];
    if (near) {
      rows.push(
        [near.id + " 方位", near.bearing.toFixed(1) + "°"],
        ["参考斜距", near.distance.toFixed(1) + " m"],
        ["设备测量", near.measured.toFixed(1) + " m"],
      );
    } else {
      rows.push([
        "",
        !points.length
          ? "无标靶"
          : points.every((t) => t.distance > range)
            ? "标靶超量程"
            : "量程内标靶在视场外",
      ]);
    }
    return rows;
  }
  function renderRadar(read, rows) {
    let grid = read.querySelector(".radarMetrics");
    if (!grid || grid.childElementCount !== rows.length) {
      grid = document.createElement("div");
      grid.className = "radarMetrics";
      for (const [label] of rows) {
        const item = document.createElement("div");
        if (label) item.append(document.createElement("span"));
        else item.className = "radarMiss";
        item.append(document.createElement("b"));
        grid.append(item);
      }
      read.replaceChildren(grid);
    }
    rows.forEach(([label, value], i) => {
      const item = grid.children[i];
      if (label && item.firstChild.textContent !== label)
        item.firstChild.textContent = label;
      if (item.lastChild.textContent !== value)
        item.lastChild.textContent = value;
    });
  }
  const driver = {
    markerX(x, y) {
      return bounds?.width &&
        y > bounds.top &&
        y < bounds.bottom + 110 &&
        x > bounds.left - 100
        ? Math.max(105, bounds.left - 100)
        : x;
    },
    get active() {
      return page;
    },
    get signature() {
      return page ? "S" + revision : "standard";
    },
    leave() {
      page = false;
      fold(true);
    },
    tap(code) {
      if (code === "SENS") return show();
      const n = select.options.length;
      select.selectedIndex =
        (select.selectedIndex + (code === "SENS-prev" ? n - 1 : 1)) % n;
      select.onchange();
    },
    paint(c, label, rect) {
      rect(0, 0, 640, 332, "#071622");
      rect(0, 0, 640, 51, "#133348");
      c.fillStyle = "#91feec";
      c.font = "bold 25px Microsoft YaHei";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("SENS   " + select.selectedOptions[0].text, 320, 25, 470);
      if (select.options.length > 1) {
        label("◀", 39, 26, 26, "#9adbff");
        label("▶", 600, 26, 26, "#9adbff");
      }
      c.drawImage(canvas, 6, 60, 392, 262);
      c.save();
      c.beginPath();
      c.rect(401, 53, 239, 278);
      c.clip();
      const rows = current.output?.radarRows;
      let y = 83;
      if (rows) {
        for (const [i, [key, value]] of rows.entries()) {
          c.textAlign = "left";
          c.font = 'bold 22px "Microsoft YaHei"';
          c.fillStyle = "#c4d9ee";
          c.fillText(key, 406, y, 96);
          c.textAlign = "right";
          c.font = 'bold 26px Consolas, "Microsoft YaHei"';
          c.fillStyle = i === 3 ? "#70ffcf" : "#ffffff";
          c.fillText(value, 632, y, key ? 128 : 226);
          y += 40;
        }
      } else {
        for (const row of $("sensorRead").textContent.split("\n").slice(0, 4)) {
          label(row, 412, y, 21, "#9aefdf", "left");
          y += 36;
        }
      }
      const fault = $("sensorAlert").textContent;
      if (fault) {
        c.font = "bold 19px Microsoft YaHei";
        c.fillStyle = "#ffd081";
        c.textAlign = "left";
        c.fillText(fault, 412, y, 218);
      }
      const pod = current.pod;
      if (pod?.channels.includes(select.value))
        label(
          "转 " + pod.pan + "°  仰 " + pod.tilt + "°",
          412,
          262,
          20,
          "#8bdeff",
          "left",
        );
      label("点击放大  ⛶", 412, 302, 21, "#c1daf0", "left");
      c.restore();
    },
    dismiss() {
      if (!expanded()) return false;
      if (!$("sensorOptions").hidden) settings(false);
      else fold(true);
      return true;
    },
    get state() {
      return current;
    },
    restartFlight() {
      const {
        site,
        a: { env },
      } = current;
      keys.clear();
      $("start").value = site;
      spawn();
      preview(
        env.sky,
        { 晴: 6000, 雾: 900, 雨: 2400, 雪: 1800 }[env.sky],
        env.hour,
        { ...wind.snapshot(), fog: env.fog || 0 },
      );
      startSession();
    },
    step(dt) {
      if (current.lesson !== flightDeck.lesson) startSession();
      if (current.lesson && current.lastPage !== flightDeck.page && page)
        this.leave();
      current.lastPage = flightDeck.page;
      if (!flightDeck.lesson?.completed) current.time += dt * 1000;
    },
    draw() {
      // Reuse the 3D render targets sequentially for both channels at one simulated instant.
      if (current.time - current.last < (dual ? 150 : 100)) return;
      current.last = current.time;
      try {
        update();
      } catch (e) {
        current.output = current.secondary = null;
        g2.clearRect(0, 0, 480, 320);
        $("secondRead").textContent = "采样失败";
        g.clearRect(0, 0, 480, 320);
        $("sensorRead").textContent = "采样失败，请重置实验";
        current.last = Infinity;
        console.error(e);
      }
    },
  };
  function update() {
    const { a, time, timeline, config, targets } = current;
    const { outputs, alarms } = timeline.tick(a.items, config, time, {
      sky: weather,
      temp: a.env.temp,
      fog: wind.fog,
    });
    const alert = () => {
      if (time - current.lastAlarm >= 650) {
        audio.cue("alert");
        current.lastAlarm = time;
      }
    };
    if (alarms.length) {
      alert();
      if (dock.classList.contains("folded") || !alarms.includes(select.value))
        notice(alarms.join("、") + " 位设备异常");
    }
    const id = select.value;
    const active = Object.keys(outputs).filter((k) => outputs[k].active);
    const others = active.filter(
      (k) => k !== id && (!dual || k !== second.value),
    );
    const nextSlot = others.find((k) => k > id) || others[0];
    const next = $("otherFault");
    next.hidden = !others.length;
    if (others.length) {
      next.dataset.slot = nextSlot;
      next.textContent = nextSlot + " 异常 ›";
    }
    for (const [i, { slot, device }] of a.items.entries()) {
      const option = select.options[i];
      const state = outputs[slot.id];
      const text =
        (state.invalid ? "× " : state.active ? "△ " : "") +
        slot.id +
        " 位 · " +
        device.name;
      if (option.text !== text) option.text = text;
      if (second.options[i].text !== text) second.options[i].text = text;
    }
    dock.classList.toggle("alarm", !!active.length);
    $("sensorTime").textContent = (time / 1000).toFixed(1) + " s";
    const title =
      "SENS " + (active.length ? "⚠ " + active.join("/") : "感知") + " ↗";
    if ($("sensorFold").textContent !== title)
      $("sensorFold").textContent = title;
    if (!$("sensorOptions").hidden) {
      const cleared =
        Object.keys(current.plan.faults || {}).length &&
        !Object.keys(config).length;
      $("sensorSchedule").classList.toggle("cleared", !!cleared);
      const lines = cleared
        ? "已恢复全部设备"
        : Object.entries(current.plan.faults || {})
            .map(([slot, job]) => {
              const state = outputs[slot];
              return (
                slot +
                " 位　" +
                FaultSim.labels[job.type] +
                "　" +
                (!config[slot]
                  ? "已恢复"
                  : state.active
                    ? "已触发"
                    : Math.ceil((job.at_ms - time) / 1000) + " s 后")
              );
            })
            .join("\n");
      if ($("sensorSchedule").textContent !== lines)
        $("sensorSchedule").textContent = lines;
    }
    $("recoverSensors").disabled = !Object.keys(config).length;
    revision++;
    if (!expanded() && (!page || !inside || !power)) {
      current.output = null;
      current.secondary = null;
      current.scan = {};
      return;
    }
    current.output = sample(
      id,
      g,
      $("sensorRead"),
      $("sensorAlert"),
      $("restoreSlot"),
    );
    if (dual)
      current.secondary = sample(
        second.value,
        g2,
        $("secondRead"),
        $("secondAlert"),
        $("secondRestore"),
      );
    function sample(id, g, read, status, recover) {
      const f = outputs[id],
        d =
          f.device.kind === "rgb"
            ? { ...f.device, opticalZoom: current.zoom[id] }
            : f.device;
      read.classList.toggle("radarRead", d.kind === "radar");
      read.parentNode.classList.toggle("offline", f.invalid);
      recover.hidden = !f.active;
      status.textContent = f.label;
      if (f.invalid) {
        g.fillStyle = "#201b26";
        g.fillRect(0, 0, 480, 320);
        g.fillStyle = "#ffb59f";
        g.font = "bold 34px Microsoft YaHei";
        g.textAlign = "center";
        g.fillText("信号中断", 240, 160);
        g.textAlign = "left";
        read.textContent = "无有效数据";
        delete current.scan[id];
        return null;
      }
      const slot = Lab.aimed(
        a.items.find((i) => i.slot.id === id).slot,
        current.pod,
      );
      const attitude = new T.Quaternion().setFromEuler(
        new T.Euler(nose, -yaw, bank, "YXZ"),
      );
      const origin = new T.Vector3(...slot.xyz)
        .add(flightDeck.retrofit?.m.root.position ?? zeroOffset)
        .applyQuaternion(attitude)
        .add(pos);
      const axis = new T.Vector3(...(slot.axis || [0, 0, -1])).normalize().applyQuaternion(
        attitude,
      );
      const points = targets.map((t) => Perception.relative(t, origin, axis));
      let r, text, radarRows;
      if (d.kind === "radar" || d.kind === "inertial") {
        if (d.kind === "radar") {
          r = Perception.radar(d, points, time / 1000, current.scan[id] ?? -1);
          const primaryRadar =
            outputs[select.value].device.kind === "radar" &&
            !outputs[select.value].invalid;
          if (
            (id === select.value || !primaryRadar) &&
            current.scan[id] !== undefined &&
            r.cue === "alert"
          )
            alert();
          current.scan[id] = r.cueScan;
          radarRows = radarSummary(r.hits, points, d.range);
        } else {
          r = Perception.inertial(d, T.MathUtils.radToDeg(yaw), time / 1000);
          text =
            "参考 " +
            r.reference.toFixed(2) +
            "°\n模拟 " +
            r.measured.toFixed(2) +
            "°";
        }
        g.save();
        g.scale(0.5, 0.5);
        DeviceScreen.draw(g, d, r, null, { compactRadar: true });
        g.restore();
      } else {
        const out = graphics.capture(
          g,
          d,
          { origin, axis, points },
          attitude,
          time,
        );
        r = out.reading;
        text = out.text;
      }
      if (radarRows) renderRadar(read, radarRows);
      else if (read.textContent !== text) {
        const rows = text.split("\n");
        read.replaceChildren(
          ...rows.map((value, index) => {
            const line = document.createElement("span");
            line.textContent = value + (index === rows.length - 1 ? "" : "\n");
            return line;
          }),
        );
      }
      return {
        id,
        reading: r,
        radarRows,
        axis,
        origin,
        points,
        time,
        weather,
        fov: Lab.fov(d),
      };
    }
  }
  function createDisplay() {
    const pods = DeviceScreen.fixtures(),
      tags = DeviceScreen.markers(document.createElement("div"));
    pods.visible = false;
    const w = 480,
      h = 320,
      probe = new T.PerspectiveCamera(60, 1.5, 0.6, 11000);
    probe.layers.enable(1);
    const image = new T.WebGLRenderTarget(w, h),
      result = new T.WebGLRenderTarget(w, h);
    const pixels = new Uint8Array(w * h * 4),
      frame = new ImageData(new Uint8ClampedArray(pixels.buffer), w, h);
    const uniforms = {
      ...Sight.uniforms(),
      sensorImage: { value: image.texture },
      deviceMode: { value: 1 },
      nightSettings: { value: new T.Vector4() },
      sources: { value: Array.from({ length: 4 }, () => new T.Vector4()) },
      imageAspect: { value: 1.5 },
      exposure: { value: 0 },
      simulate: { value: true },
      inCabin: { value: false },
      gain: { value: 1 },
      noise: { value: 0 },
      fog: { value: 0 },
      tick: { value: 0 },
    };
    const quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader:
          "varying vec2 st;void main(){st=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader: opticsShader,
      }),
    );
    const screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    screen.position.z = 1;
    function capture(g, d, m, attitude, time) {
      probe.up.set(0, 1, 0).applyQuaternion(attitude);
      DeviceScreen.aim(probe, m, Lab.fov(d), 1.5);
      const visible = aircraft.group.visible,
        old = renderer.getRenderTarget();
      try {
        aircraft.group.visible = false;
        pods.visible = true;
        if (d.kind === "rgb")
          Sight.renderScene(w, h, () => renderer.render(scene, probe));
        else {
          renderer.setRenderTarget(image);
          renderer.render(scene, probe);
        }
        uniforms.deviceMode.value = DeviceScreen.mode(d.kind);
        uniforms.tick.value = Math.floor(time * 0.015) % 4096;
        uniforms.exposure.value = Math.max(0, (sun.intensity - 0.035) / 3.65);
        const { reading, check } = DeviceScreen.image(
          d,
          probe,
          m.points,
          tags,
          w,
          h,
          uniforms,
          weather,
        );
        renderer.setRenderTarget(result);
        renderer.render(quad, screen);
        renderer.readRenderTargetPixels(result, 0, 0, w, h, pixels);
        g.putImageData(frame, 0, 0);
        const hits = check.filter((t) => !t.miss);
        for (const t of hits) {
          const x = t.u * w,
            y = (1 - t.v) * h;
          g.strokeStyle = "#67ffff";
          g.lineWidth = 2;
          g.strokeRect(x - 8, y - 8, 16, 16);
          g.font = "bold 19px Consolas";
          g.fillStyle = "white";
          g.fillText(t.id, x + 11, y - 7);
        }
        let text = hits.length + " / " + check.length + " 检出";
        if (d.kind === "night")
          text +=
            "\n增益 " +
            d.gainDb.toFixed(1) +
            " dB\n噪声 " +
            d.noisePct.toFixed(0) +
            "%";
        if (d.kind === "rgb")
          text +=
            "　" +
            d.opticalZoom +
            "×　可辨 " +
            hits.filter((t) => t.resolved).length;
        if (d.kind === "thermal")
          text +=
            "\n" +
            reading
              .map(
                (t) => t.id + " " + (t.limit || t.measured.toFixed(1) + " °C"),
              )
              .join("\n");
        if (d.kind === "laser") {
          reading.active = Sight.reading(Sight.trace(probe, 0.5, 0.5), d);
          g.fillStyle = "#ffcb72";
          g.fillText("+", w / 2 - 5, h / 2 + 6);
          text +=
            "\n中心 " +
            Sight.format(reading.active) +
            "\n" +
            reading.hits
              .map((t) => t.id + " " + t.measured.toFixed(1) + " m")
              .join("\n");
        }
        if (!hits.length) text += "　" + (check[0]?.miss || "");
        return { reading, text };
      } finally {
        pods.visible = false;
        aircraft.group.visible = visible;
        renderer.setRenderTarget(old);
      }
    }
    return { capture, pods };
  }
})();
