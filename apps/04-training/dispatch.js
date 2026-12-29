(() => {
  ui("tips").onclick = () => ui("manual").showModal();
  ui("manual").onclose = () => {
    last = performance.now();
  };
  const slot = ui("slot"),
    oldDraw = draw;
  const rx = receive04(
    (plane) => {
      const u = fleet().find((u) => u.id === slot.value);
      if (!u || u === units[0]) throw Error("请先选 F02 及以后机位");
      install(u, plane);
      return u.id + " · " + plane.design.id + " 已接入，点击自动分配任务";
    },
    () => !ready || locked,
  );
  function install(u, plane) {
    if (!u || u === units[0] || locked) return;
    if (u.plane) releaseAirframe(u.plane.m);
    u.plane = plane;
    u.model.children.forEach((c) => (c.visible = !plane));
    if (plane) {
      plane.m.root.scale.setScalar(3.5 / plane.m.span);
      u.model.add(plane.m.root);
    }
    selected = u;
    reset();
  }
  ui("unload").onclick = () => {
    if (!locked) {
      rx.cancel();
      install(
        fleet().find((u) => u.id === slot.value),
        null,
      );
      rx.report("恢复默认机位");
    }
  };
  function limits(u) {
    return u.plane?.response || { speed: 50, vertical: 50, minutes: Infinity };
  }
  function duration(u, a, b) {
    const { speed, vertical } = limits(u);
    return Math.max(a.distanceTo(b) / speed, Math.abs(a.y - b.y) / vertical);
  }
  function eta(u, points) {
    return points.reduce((sum, p, i) => sum + duration(u, i ? points[i - 1].v : u.origin, p.v), 0);
  }
  function excess(u) {
    return eta(u, route(u)) > limits(u).minutes * 60;
  }
  function describe(u) {
    const r = limits(u);
    return (
      `${r.speed.toFixed(1)} m/s · 预计 ${Math.ceil(eta(u, route(u)))} s` +
      (u.plane ? ` · 续航 ${r.minutes.toFixed(1)} min` : "")
    );
  }
  let currentSlot, wasLocked;
  draw = function () {
    oldDraw();
    if (slot.length !== n - 1) {
      const current = slot.value;
      slot.replaceChildren(
        ...fleet()
          .slice(1)
          .map((u) => new Option(u.id, u.id)),
      );
      if (fleet().some((u) => u.id === current)) slot.value = current;
    }
    if (selected.id && selected !== units[0]) slot.value = selected.id;
    if (slot.value !== currentSlot || locked !== wasLocked) {
      currentSlot = slot.value;
      wasLocked = locked;
      rx.cancel();
    }
    slot.disabled = ui("unload").disabled = locked;
    ui("receive").disabled = !ready || locked;
    fleet().forEach((u, i) => {
      const b = ui("fleet").children[i];
      b.title = describe(u);
      if (!u.plane) return;
      b.lastChild.textContent = u.id + "　" + u.plane.design.id;
      if (selected === u) ui("detail").querySelector("h3").textContent = b.lastChild.textContent;
    });
    if (selected.id)
      ui("detail").insertAdjacentHTML("afterbegin", `<small>${describe(selected)}</small>`);
    if (fleet().some(excess)) {
      ui("start").disabled = true;
      ui("state").textContent =
        fleet()
          .filter(excess)
          .map((u) => u.id)
          .join("、") + " 续航不足";
    }
    for (const el of ui("detail").querySelectorAll("input")) el.addEventListener("change", draw);
  };
  assign = function () {
    const list = fleet();
    for (const p of points) if (!p.manual) p.owner = null;
    for (const p of points)
      if (!p.manual) {
        let best = Infinity;
        for (const u of list) {
          const t = eta(
            u,
            points.filter((q) => q.owner === u || q === p),
          );
          if (t <= limits(u).minutes * 60 && t < best) {
            best = t;
            p.owner = u;
          }
        }
        p.owner ??= list[0];
      }
    reset();
  };
  ui("auto").onclick = assign;
  advance = function (dt) {
    if (ui("manual").open) return;
    elapsed += dt;
    for (const u of fleet()) {
      let remaining = dt;
      if (u.plane) turnProps(u.plane.m, dt);
      for (const p of route(u)) {
        if (p.done) continue;
        const t = duration(u, u.v, p.v);
        if (t > remaining) {
          u.v.lerp(p.v, remaining / t);
          break;
        }
        u.v.copy(p.v);
        remaining -= t;
        p.done = true;
      }
    }
    if (done() === points.length) {
      running = false;
      draw();
    } else progressUI();
  };
  slot.onchange = () => choose(fleet().find((u) => u.id === slot.value));
  function init() {
    if (!ready) return requestAnimationFrame(init);
    rx.report("保留 F01 标准 Eve · 请选接入机位");
    draw();
  }
  requestAnimationFrame(init);
})();
