// Optional retrofit support for the formal patrol page. The original fleet and
// the emergency exercises need no 04 scripts to start or run.
window.PatrolFleet = (() => {
  const defaults = { speed: 50, vertical: 50, minutes: Infinity };
  const limits = (u) => u.plane?.response ?? defaults;
  const hasFits = () => fleet().some((u) => u.plane);
  const atSlot = () => fleet().slice(1).find((u) => u.id === ui("slot").value);
  const routeName = (u) => u.plane?.design.id ?? (u === units[0] ? "EveAir" : "四旋翼");
  const seconds = (t) => t.toFixed(1) + " s";
  let follow, sequence = 0, busy = false, slotCount = 0;
  function leg(u, a, b) {
    const { speed, vertical } = limits(u);
    return Math.max(a.distanceTo(b) / speed, Math.abs(a.y - b.y) / vertical);
  }
  function eta(u, path = route(u)) {
    return path.reduce((total, p, i) =>
      total + leg(u, i ? path[i - 1].v : u.origin, p.v), 0);
  }
  function over(u, t = eta(u)) {
    return t > limits(u).minutes * 60 + 1e-8;
  }
  function distribute() {
    // Insert each new stop in sequence, including manual stops still ahead.
    const active = fleet();
    for (const p of points) if (!p.manual) p.owner = null;
    for (const p of points) {
      if (p.manual) continue;
      let best = Infinity;
      for (const u of active) {
        const t = eta(u, points.filter((q) => q === p || q.owner === u));
        if (t < best && !over(u, t)) {
          best = t;
          p.owner = u;
        }
      }
    }
  }
  function start() {
    if (!ready || running || done() === points.length || fleet().some((u) => over(u))) {
      refresh();
      return false;
    }
    cancel();
    return true;
  }
  function advance(dt) {
    if (!running || ui("manual").open || dt <= 0) return;
    for (const u of fleet()) {
      let remaining = dt;
      for (const p of route(u)) {
        if (p.done) continue;
        const t = leg(u, u.v, p.v);
        if (t > remaining + 1e-9) {
          u.v.lerp(p.v, remaining / t);
          remaining = 0;
          break;
        }
        u.v.copy(p.v);
        remaining = Math.max(0, remaining - t);
        p.done = true;
        p.arrival = elapsed + dt - remaining;
        u.finished = p.arrival;
      }
      const flying = dt - remaining;
      u.flown += flying;
      if (u.plane && flying) for (const r of u.plane.m.rotors) {
        r.angle = (r.angle + flying * r.settings.rpm * Math.PI / 30) % (2 * Math.PI);
        r.node.quaternion.setFromAxisAngle(r.axis, r.sign * r.angle);
      }
    }
    if (done() === points.length) {
      elapsed = Math.max(0, ...fleet().map((u) => u.flown));
      running = false;
      draw();
    } else {
      elapsed += dt;
      progressUI();
    }
  }
  function progress() {
    if (!selected?.id || !ui("flightUse")) return;
    const u = selected, r = limits(u);
    ui("flightUse").textContent = "已飞 " + seconds(u.flown) +
      (u.plane ? " · 剩余 " + Math.max(0, r.minutes - u.flown / 60).toFixed(2) + " min" : "");
  }
  function refresh() {
    const active = fleet(), fitted = hasFits(), input = ui("slot");
    if (n !== slotCount) {
      const old = input.value;
      input.replaceChildren(...active.slice(1).map((u) => new Option(u.id, u.id)));
      if (active.slice(1).some((u) => u.id === old)) input.value = old;
      slotCount = n;
    }
    for (const [i,u] of active.entries()) {
      if (i) input.options[i-1].text = u.id + (u.plane ? " ●" : "");
      const b = ui("fleet").children[i];
      b.classList.toggle("fitted", !!u.plane);
      b.dataset.model = routeName(u);
      b.lastChild.textContent = u.id + "　" + routeName(u);
      b.title = u.id + " · " + routeName(u) + " · " + seconds(eta(u));
    }
    input.disabled = ui("receive").disabled = ui("importPlane").disabled = !ready || locked;
    const bad = active.filter((u) => over(u));
    ui("excess").hidden = !bad.length;
    ui("excess").textContent = bad.map((u) => u.id + " 超出 " +
      seconds(eta(u) - limits(u).minutes * 60)).join("，") + " · 请改派";
    ui("start").disabled = !ready || running || done() === points.length || !!bad.length;
    if (bad.length) ui("state").textContent = "续航不足";
    else if (ui("state").textContent === "续航不足") progressUI();
    ui("missionTime").textContent = "预计 " + seconds(Math.max(...active.map((u) => eta(u)))) +
      (locked && done() === points.length ? " · 实际 " + seconds(elapsed) : "");
    ui("assignmentHint").firstElementChild.textContent = fitted
      ? "保留手动指派，按预计完成时间与续航分配。" : "保留手动指派，其他航点轮流分配。";
    ui("follow").hidden = !selected?.plane;
    if (!selected?.id) return;
    if (ui("flightUse")) return progress();
    const u = selected, r = limits(u);
    ui("detail").querySelector("h3").textContent = u.id + " · " + routeName(u);
    ui("route").insertAdjacentHTML("afterend", '<div id="budget"></div><div id="flightUse"></div>');
    ui("budget").textContent = r.speed.toFixed(2) + " m/s · 预计 " + seconds(eta(u));
    if (u.plane) {
      ui("budget").insertAdjacentHTML("beforeend", "<br>携载 " + u.plane.design.inputs.load +
        " kg · 续航 " + r.minutes.toFixed(2) + " min");
      ui("detail").insertAdjacentHTML("beforeend",
        '<small>载荷已计入速度和续航 · 教学估算</small><button id="unload">卸载 ' + u.id + ' 改装</button>');
      ui("unload").disabled = locked;
      ui("unload").onclick = () => {
        if (locked || selected !== u) return;
        cancel();
        detach(u);
        report(u.id + " 已恢复标准四旋翼");
        draw();
      };
    }
    progress();
  }
  function stopFollow() {
    follow = null;
    map.classList.remove("following");
    ui("follow").textContent = "跟随";
  }
  function select(item) {
    if (item === selected) return;
    if (busy) cancel();
    if (follow && item !== follow) home();
    if (item.id && item !== units[0]) {
      if (ui("slot").value !== item.id) cancel();
      ui("slot").value = item.id;
    }
  }
  function detach(u) {
    if (!u.plane) return;
    if (u === follow) home();
    releaseAirframe(u.plane.m);
    u.model.removeFromParent();
    u.model = u.standard;
    u.model.visible = true;
    u.plane = null;
  }
  function remove(u) {
    if (u.plane && !confirm("移除 " + u.id + " 并卸载该机改装？")) return false;
    detach(u);
    return true;
  }
  function clear() {
    if (hasFits() && !confirm("恢复初始航点并卸载全部改装机？")) return false;
    for (const u of units) detach(u);
    report("F01 保留 Eve · 04 验证 JSON");
    return true;
  }
  function track() {
    if (follow) pos.copy(follow.v);
  }
  function scaleModel(u) {
    const span = u === follow ? Math.min(108, 0.74 * zoom) : Math.min(0.18 * zoom, Math.max(90, 0.061 * zoom));
    u.model.scale.setScalar(span / u.plane.span);
  }
  function attach(u, plane) {
    if (follow) home();
    detach(u);
    u.standard = u.model;
    u.standard.visible = false;
    u.model = new T.Group();
    u.model.add(plane.m.root);
    scene.add(u.model);
    u.plane = plane;
    selected = u;
    ui("slot").value = u.id;
    draw();
  }
  function report(text, error = false) {
    ui("receipt").textContent = text;
    ui("receipt").classList.toggle("invalid", error);
  }
  function cancel() {
    ++sequence;
    if (busy) report("已取消，原机队保留");
    busy = false;
    ui("stopImport").hidden = true;
  }
  const scripts = new Map();
  async function loadAssets() {
    window.airframes ??= {};
    for (const name of [
      "models/UAV-01", "models/EVT-01", "models/EVT-02", "micro", "details",
      "source-blade", "blades", "fittings", "structure", "airframe", "engine", "exchange",
    ]) {
      if (!scripts.has(name)) scripts.set(name, new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "../04-training/" + name + ".js";
        script.onload = resolve;
        script.onerror = () => {
          scripts.delete(name);
          script.remove();
          reject(Error("缺少 04 离线资源 " + name));
        };
        document.head.append(script);
      }));
      await scripts.get(name);
    }
  }
  function rendered() {
    for (const u of fleet()) if (u.plane && u.model.visible && u.model.parent === scene &&
        u.plane.m.root.parent === u.model && u.plane.m.root.visible) u.plane.drawn = true;
  }
  async function receive(source, direct = false) {
    if (locked) return { reason: "巡检已锁定，请先重置" };
    const id = ++sequence;
    const target = atSlot();
    const signature = direct ? JSON.stringify(source) : null;
    const repeated = direct && signature && fleet().find((a) => a.plane?.signature === signature);
    const u = repeated || (direct && target?.plane ? fleet().slice(1).find((a) => !a.plane) : target);
    const valid = () => id === sequence && !locked && fleet().includes(u);
    let plane, attached = false;
    try {
      if (repeated && repeated.plane.drawn) {
        report(u.id + " · " + routeName(u) + " 已在机队");
        return { applied: true, model: routeName(u), slot: u.id };
      }
      if (!u || u === units[0]) throw Error("没有可用机位，请增加机位或先卸载");
      busy = true;
      ui("stopImport").hidden = false;
      report(u.id + " · 正在复核…");
      let packet = source;
      if (!direct) {
        if (!source || source.size > 1000000) throw Error("请选择小于 1 MB 的 JSON");
        packet = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await source.arrayBuffer()));
      }
      if (!valid()) return { reason: "已取消" };
      if (packet?.module !== "04-trials" || !["UAV-01","EVT-01","EVT-02"].includes(packet.scenario_id))
        throw Error("请选择 04 三机型性能验证包");
      await loadAssets();
      const start = performance.now();
      while (!ready && valid()) {
        if (performance.now() - start > 20000) throw Error("地图未就绪，请稍后重试");
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      if (!valid()) return { reason: "已取消" };
      plane = checkPacket(packet);
      plane.signature = JSON.stringify(packet);
      const bounds = new T.Box3().setFromObject(plane.m.root, true).getSize(new T.Vector3());
      plane.span = Math.max(...bounds.toArray());
      if (![plane.span, plane.response.speed, plane.response.vertical, plane.response.minutes]
        .every((x) => Number.isFinite(x) && x > 0)) throw Error("机型或性能数据异常");
      if (u.plane && (direct || !confirm("用 " + plane.design.id + " 替换 " +
          u.id + " 的 " + routeName(u) + "？其他机位及航点保持不变。"))) {
        report("已取消，保留 " + u.id + " 原机型");
        return { reason: "取消替换" };
      }
      if (!valid()) return { reason: "已取消" };
      busy = false;
      ui("stopImport").hidden = true;
      attach(u, plane);
      attached = true;
      report(u.id + " · " + plane.design.id + " 已载入");
      await new Promise(requestAnimationFrame);
      if (u.plane !== plane || !plane.drawn) return { reason: "机位已变化或未完成渲染" };
      return { applied: true, model: plane.design.id, slot: u.id };
    } catch (e) {
      const reason = e instanceof SyntaxError || e instanceof TypeError ? "验证文件格式错误" : e.message;
      if (id === sequence) report(reason, true);
      return { reason };
    } finally {
      if (plane && !attached) releaseAirframe(plane.m);
      if (id === sequence) {
        busy = false;
        ui("stopImport").hidden = true;
      }
    }
  }
  function connect() {
    const params = new URLSearchParams(location.hash.slice(1));
    const sender = window.opener, first = params.get("from04");
    if (params.get("target") !== "03" || !sender || !first) return;
    const seen = new Set();
    function invite(request) {
      if (typeof request !== "string" || !request || seen.has(request)) return;
      seen.add(request);
      const ticket = sequence, unavailable = busy || locked;
      const { port1, port2 } = new MessageChannel();
      const timer = setTimeout(() => port1.close(), 15000);
      port1.onmessage = async ({ data }) => {
        port1.onmessage = null;
        clearTimeout(timer);
        let result;
        if (data?.type !== "04-trials" || data.request !== request || data.target !== "03")
          result = { reason: "机队接入请求不匹配" };
        else if (ticket !== sequence || unavailable || busy || locked)
          result = { reason: "机队正在编辑或已锁定，请重试" };
        else result = await receive(data.packet, true);
        port1.postMessage({ type: "04-result", target: "03", request, ...result });
        port1.close();
      };
      sender.postMessage({ type: "04-ready", target: "03", version: "1.0", request, first }, "*", [port2]);
    }
    addEventListener("message", ({source, data}) => {
      if (source === sender && data?.type === "04-invite" && data.target === "03" && data.version === "1.0")
        invite(data.request);
    });
    window.opener = null;
    invite(first);
  }
  function init() {
    ui("slot").onchange = () => {
      cancel();
      const u = atSlot();
      if (u) choose(u);
    };
    ui("follow").onclick = () => {
      if (follow) return home();
      if (!selected?.plane) return;
      follow = selected;
      map.classList.add("following");
      zoom = 225;
      ui("follow").textContent = "退出跟随";
    };
    const file = ui("receive");
    ui("importPlane").onclick = () => {
      cancel();
      file.click();
    };
    file.onchange = () => {
      const f = file.files[0];
      file.value = "";
      if (f) receive(f);
    };
    file.oncancel = ui("stopImport").onclick = cancel;
    window.addEventListener("pagehide", cancel);
  }
  return { init, connect, select, cancel, remove, clear, start, refresh, distribute, progress,
    eta, leg, advance, stopFollow, track, scaleModel, rendered };
})();
