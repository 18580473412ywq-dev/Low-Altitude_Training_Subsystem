// The editor uses the same body coordinates and detector projection as the cockpit.
function coverageMethod(d) {
  if (d.kind === "radar") return "按水平扇区和斜距估算，不考虑俯仰。";
  return (
    "按 3:2 画幅和斜距估算，画幅变化会影响边缘目标。" +
    (["rgb", "laser"].includes(d.kind) ? "未计遮挡，可在对比实验核对。" : "")
  );
}
function estimateMount(s, d, env, fire) {
  if (!d || s.internal || d.kind === "inertial") return null;
  const site = Math.max(0, Object.keys(Lab.sites).indexOf(env.site));
  const targets = Perception.targets([0, 0, 0, 0], site, fire, env.targets);
  if (!targets.length) return null;
  const mount = DeviceScreen.mount(s, new T.Vector3(), 0, targets);
  const probe = new T.PerspectiveCamera(60, 1, 0.6, 11000);
  DeviceScreen.aim(probe, mount, Lab.fov(d), 1.5);
  const checks = DeviceScreen.coverage(d, probe, mount.points);
  const hits = checks.filter((t) => !t.miss);
  const groups = new Map();
  for (const t of checks) {
    const why =
      t.miss || (d.kind === "thermal" && Perception.thermal(d, t).limit);
    if (!why) continue;
    if (!groups.has(why)) groups.set(why, []);
    groups.get(why).push(t.id);
  }

  const measured =
    d.kind === "thermal"
      ? hits.filter((t) => !Perception.thermal(d, t).limit).length
      : null;
  return {
    visible: hits.length,
    total: checks.length,
    measured,
    reason: [...groups]
      .map(([why, ids]) => ids.join("、") + " " + why)
      .join(" · "),
    checks,
  };
}
function mountCoverage(s, d, env, fire) {
  const panel = byId("mountCoverage"),
    detail = byId("coverageInfo");
  const result = estimateMount(s, d, env, fire);
  detail.hidden = !result;
  if (!result) {
    panel.textContent = !d
      ? "空位"
      : s.internal
        ? "惯导 · 无定向视场"
        : "场景无目标";
    return;
  }
  const { visible, total, measured, reason, checks } = result;
  panel.replaceChildren(
    node("span", Lab.kinds[d.kind]),
    node(
      "strong",
      "预计检出 " + visible + " / " + total,
      visible ? "ok" : "warn",
    ),
  );
  if (measured !== null)
    panel.append(
      node("strong", "可测温 " + measured, measured < visible ? "warn" : "ok"),
    );
  detail.querySelector("summary").textContent = reason
    ? "原因与估算"
    : "估算说明";
  byId("coverageNote").replaceChildren(
    node("strong", env.name),
    ...checks.map((t) => {
      const why =
        t.miss || (d.kind === "thermal" && Perception.thermal(d, t).limit);
      const line = node("div", "", "targetLine");
      line.append(
        node("b", t.id),
        node("span", "斜距 " + Math.round(t.distance) + " m"),
        node("span", why || "预计检出", why ? "warn" : "ok"),
      );
      return line;
    }),
    node("div", coverageMethod(d)),
  );
}
function coverageWarnings(previous, next, fit, library, env, fire) {
  const lines = [];
  for (const s of next.slots) {
    const d = library[fit[s.id]],
      prior = previous.slots.find((old) => old.id === s.id);
    if (
      !prior ||
      !d ||
      s.internal ||
      JSON.stringify([prior.xyz, prior.axis]) ===
        JSON.stringify([s.xyz, s.axis])
    )
      continue;
    const before = estimateMount(prior, d, env, fire),
      after = estimateMount(s, d, env, fire);
    if (!before || !after) continue;
    const visibility = before.visible > after.visible,
      heat = before.measured > after.measured;
    if (!visibility && !heat) continue;
    const block = node("details", "");
    block.className = "coverageWarning";
    const count = (r) => r.visible + "/" + r.total;
    block.append(
      node(
        "summary",
        s.id +
          " 位 · " +
          Lab.kinds[d.kind] +
          " " +
          count(before) +
          " → " +
          count(after) +
          (heat ? " · 可测温 " + before.measured + " → " + after.measured : ""),
        "warn",
      ),
      node("p", after.reason + "。" + coverageMethod(d)),
    );
    lines.push(block);
  }
  return lines;
}

function mountTools({
  slot,
  valid,
  refreshCoverage,
  checkpoint,
  revert,
  adjust,
  place,
  relocate,
}) {
  const $ = byId,
    stage = $("stage"),
    readout = $("mountReadout"),
    tools = $("mountTools");
  const root = node("div", "");
  root.id = "gizmo";
  root.hidden = true;
  stage.append(root);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  root.append(svg);
  const clamp = T.MathUtils.clamp;
  const axes = [
    ["mountX", "X", "#ff8981"],
    ["mountY", "Y", "#76f2b2"],
    ["mountZ", "Z", "#7ebcff"],
    ["mountYaw", "↔", "#ffca69"],
    ["mountPitch", "↕", "#74eaff"],
  ];
  let tool = "orbit",
    drag = null,
    waiting = null;
  const buttons = axes.map(([id, text, color], i) => {
    const button = node("button", text);
    button.id = "handle-" + id;
    button.title = [
      "X 右",
      "Y 上",
      "Z 后",
      "左右拖动调整右偏",
      "上下拖动调整仰角",
    ][i];
    button.style.setProperty("--axis", color);
    root.append(button);
    button.onpointerdown = (e) => {
      if (drag || !e.isPrimary || e.button !== 0 || !valid()) return;
      e.preventDefault();
      e.stopPropagation();
      button.setPointerCapture(e.pointerId);
      drag = {
        id: e.pointerId,
        key: id,
        x: e.clientX,
        y: e.clientY,
        start: +$(id).value,
        vector: button.vector,
        moved: false,
        fine: e.shiftKey,
      };
      render();
    };
    button.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      const [vx, vy] = drag.vector;
      const delta = (dx * vx + dy * vy) / (vx * vx + vy * vy);
      if (!drag.moved && Math.hypot(dx, dy) < 2) return;
      if (!drag.moved) {
        checkpoint();
        drag.moved = true;
      }
      const val = clamp(
        drag.start + delta * (drag.fine ? 0.1 : 1),
        +$(id).min,
        +$(id).max,
      );
      adjust(id, +val.toFixed(i < 3 ? 4 : 1));
    };
    button.onlostpointercapture = () => {
      drag = null;
      render();
    };
    button.onpointercancel = () => cancelDrag();
    button.onkeydown = (e) => {
      const sign = { ArrowUp: 1, ArrowRight: 1, ArrowLeft: -1, ArrowDown: -1 }[
        e.key
      ];
      if (!sign || !valid()) return;
      e.preventDefault();
      checkpoint();
      adjust(
        id,
        +clamp(
          +$(id).value + sign * (i < 3 ? +$(id).dataset.delta : 1),
          +$(id).min,
          +$(id).max,
        ).toFixed(4),
      );
    };
    return button;
  });
  function cancelDrag() {
    const changed = drag?.moved;
    drag = null;
    if (changed) revert();
    else render();
  }
  const landing = node("div", "");
  landing.id = "landing";
  landing.hidden = true;
  landing.setAttribute("aria-hidden", "true");
  stage.append(landing);
  const picking = () => tool === "place" || tool === "relocate";
  const action = () =>
    tool === "place" ? "新增安装点" : "重选 " + slot().id + " 位";
  function clearLanding() {
    if (!landing.hidden && tool === "relocate") refreshCoverage();
    landing.hidden = true;
    readout.classList.remove("ready", "miss");
    if (picking()) readout.textContent = action() + " · 点选机体";
  }
  function preview(e) {
    const { clientX: x, clientY: y } = e;
    const r = stage.getBoundingClientRect();
    const xyz =
      x >= r.left && x < r.right && y >= r.top && y < r.bottom
        ? studioView.surface(x, y)
        : null;
    if (!xyz) {
      clearLanding();
      return null;
    }
    if (tool === "relocate") refreshCoverage(xyz);
    landing.style.left = x - r.left + "px";
    landing.style.top = y - r.top + "px";
    const touch = e.pointerType === "touch";
    landing.classList.toggle("touch", touch);
    landing.hidden = false;
    readout.classList.remove("miss");
    readout.classList.add("ready");
    const hint = action() + (touch ? " · 松手定位" : " · 点击定位");
    if (readout.textContent !== hint) readout.textContent = hint;
    return xyz;
  }
  function select(next) {
    const wasPicking = picking();
    if (waiting && stage.hasPointerCapture(waiting.id))
      stage.releasePointerCapture(waiting.id);
    waiting = null;
    clearLanding();
    tool = next;
    for (const mode of ["move", "turn", "orbit"])
      $(mode + "Tool").setAttribute("aria-pressed", mode === next);
    const placing = picking();
    stage.classList.toggle("placing", placing);
    $("addMount").textContent = placing ? "取消选点" : "新增安装点";
    $("addMount").disabled = !placing && $("slotPicker").childElementCount >= 6;
    $("relocate").hidden = placing;
    $("autoMount").hidden = next !== "place";
    $("removeMount").hidden = placing;
    if (placing) {
      $("mountProps").open =
        $("precision").open =
        $("coverageInfo").open =
          false;
      $("airBox").scrollTop = 0;
    }
    if (wasPicking !== placing) studioView.redraw();
    else render();
  }
  function render() {
    const s = slot();
    if (!s) return;
    $("turnTool").disabled = !!s.internal;
    if (s.internal && tool === "turn") return select("move");
    readout.hidden = tools.hidden || tool === "orbit";
    stage.classList.toggle("dragAxis", !!drag);
    buttons.forEach((b, i) =>
      b.classList.toggle("hot", axes[i][0] === drag?.key),
    );
    root.hidden = readout.hidden || stage.classList.contains("placing");
    if (readout.hidden) return;
    if (picking()) {
      clearLanding();
      return;
    }
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    const project = (v) => {
      const p = v.clone().project(studioView.camera);
      return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2, p.z];
    };
    const pos = new T.Vector3(...s.xyz),
      [x, y, z] = project(pos);
    if (z > 1 || z < -1 || x < 0 || x > w || y < 0 || y > h) {
      root.hidden = true;
      readout.textContent = "安装点在视野外 · 回正或缩小";
      return;
    }
    const r = w < 460 ? 49 : 81;
    const paths = [];
    function path(points, color, opacity = 1) {
      paths.push(
        '<polyline fill="none" stroke="' +
          color +
          '" stroke-width="2.5" opacity="' +
          opacity +
          '" points="' +
          points.map((p) => p[0] + "," + p[1]).join(" ") +
          '"/>',
      );
    }
    const marker = $("markers").querySelector('button[aria-pressed="true"]');
    const taken =
      marker && !marker.hidden
        ? [[parseFloat(marker.style.left), parseFloat(marker.style.top)]]
        : [];
    function handle(i, dx, dy, vector) {
      const b = buttons[i];
      b.vector = vector;
      let best = -Infinity,
        p;
      for (const sign of [1, -1]) {
        for (const scale of [1, 1.45, 0.72]) {
          const u = x + dx * sign * scale,
            v = y + dy * sign * scale;
          const a = clamp(u, 19, w - 19),
            c = clamp(v, 62, h - 43);
          const free = Math.min(
            Math.hypot(a - x, c - y),
            ...taken.map(([ox, oy]) => Math.hypot(a - ox, c - oy)),
          );
          const score =
            Math.min(42, free) -
            (Math.abs(a - u) + Math.abs(c - v)) * 0.3 -
            Math.abs(1 - scale) * 8 +
            (sign > 0 ? 2 : 0);
          if (score > best) {
            best = score;
            p = [a, c];
          }
        }
      }
      taken.push(p);
      path([[x, y], p], axes[i][2]);
      b.style.left = p[0] + "px";
      b.style.top = p[1] + "px";
    }
    const move = tool === "move";
    buttons.forEach((b, i) => (b.hidden = move !== i < 3));
    if (move) {
      for (let i = 0; i < 3; i++) {
        const v = pos.clone();
        v.setComponent(i, v.getComponent(i) + 0.001);
        const [u, vv] = project(v);
        let dx = (u - x) * 1000,
          dy = (vv - y) * 1000;
        const len = Math.hypot(dx, dy);
        if (len < 2) {
          dx = 40;
          dy = -40;
        }
        const unit = Math.hypot(dx, dy);
        handle(i, (r * dx) / unit, (r * dy) / unit, [dx, dy]);
      }
      readout.textContent = drag
        ? drag.key.slice(-1) + "  " + $(drag.key).value + " m"
        : "拖动 X / Y / Z · 空白处环视";
    } else {
      const yaw = +$("mountYaw").value,
        pitch = +$("mountPitch").value;
      const rad = Math.PI / 180;
      const scale =
        (studioView.camera.position.distanceTo(pos) *
          2 *
          Math.tan((studioView.camera.fov * rad) / 2) *
          r) /
        (h * studioView.camera.zoom);
      const point = (az, el) =>
        project(
          new T.Vector3(
            Math.sin(az * rad) * Math.cos(el * rad),
            Math.sin(el * rad),
            -Math.cos(az * rad) * Math.cos(el * rad),
          )
            .multiplyScalar(scale)
            .add(pos),
        );
      path(
        Array.from({ length: 73 }, (_, i) => point(i * 5, 0)),
        axes[3][2],
        0.8,
      );
      path(
        Array.from({ length: 37 }, (_, i) => point(yaw, i * 5 - 90)),
        axes[4][2],
        0.9,
      );
      path([[x, y], point(yaw, pitch)], "#fff");
      handle(3, r, 0, [1, 0]);
      handle(4, 0, -r, [0, -1]);
      readout.textContent = "↔ 左右转向 " + yaw + "°　↕ 俯仰 " + pitch + "°";
    }
    if (drag) {
      const unit = move ? " m" : "°",
        value = +$(drag.key).value;
      const diff = +(value - drag.start).toFixed(move ? 4 : 2);
      readout.textContent =
        (move
          ? drag.key.slice(-1)
          : drag.key === "mountYaw"
            ? "左右转向"
            : "俯仰") +
        " " +
        value +
        unit +
        "　Δ " +
        (diff > 0 ? "+" : "") +
        diff +
        unit +
        (drag.fine ? " · 微调" : "");
    }
    svg.innerHTML =
      paths.join("") +
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="4" fill="white" stroke="#091b31"/>';
  }
  for (const mode of ["orbit", "move", "turn"])
    $(mode + "Tool").onclick = () => select(mode);
  $("relocate").onclick = () => {
    if (valid()) select("relocate");
  };
  $("addMount").onclick = () => {
    if (stage.classList.contains("placing")) select("orbit");
    else if (valid()) select("place");
  };
  // The canvas retains its orbit gesture. Once the threshold is crossed,
  // even dragging back to the starting pixel must not place a mount.
  stage.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !picking() ||
        !e.isPrimary ||
        e.button !== 0 ||
        e.target.tagName !== "CANVAS"
      )
        return;
      waiting = { id: e.pointerId, x: e.clientX, y: e.clientY, orbit: false };
      preview(e);
    },
    true,
  );
  stage.addEventListener(
    "pointermove",
    (e) => {
      if (!picking() || !e.isPrimary) return;
      if (waiting) {
        if (waiting.id !== e.pointerId) return;
        if (Math.hypot(e.clientX - waiting.x, e.clientY - waiting.y) > 6)
          waiting.orbit = true;
        if (waiting.orbit) {
          clearLanding();
          return;
        }
        e.stopImmediatePropagation();
      } else if (e.target.tagName !== "CANVAS" || e.buttons) return;
      preview(e);
    },
    true,
  );
  stage.addEventListener("pointerleave", () => {
    if (!picking()) return;
    if (waiting) waiting.orbit = true;
    clearLanding();
  });
  function abort(e) {
    if (waiting?.id !== e.pointerId) return;
    waiting = null;
    clearLanding();
  }
  stage.addEventListener("pointercancel", abort);
  stage.addEventListener("lostpointercapture", abort);
  stage.addEventListener("pointerup", (e) => {
    if (waiting?.id !== e.pointerId) return;
    const { x, y, orbit } = waiting;
    waiting = null;
    if (orbit || Math.hypot(x - e.clientX, y - e.clientY) > 6) {
      clearLanding();
      return;
    }
    const xyz = preview(e);
    if (!xyz) {
      readout.classList.add("miss");
      readout.textContent = action() + " · 未选中机体";
      return;
    }
    const moving = tool === "relocate";
    if (moving ? relocate(xyz) : place(xyz)) {
      select("move");
      readout.textContent =
        slot().id + " 位已" + (moving ? "重新定位" : "添加") + " · 拖动轴微调";
    }
  });
  stage.addEventListener(
    "wheel",
    (e) => {
      if (drag) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { capture: true, passive: false },
  );
  return {
    render,
    select,
    show(on) {
      tools.hidden = !on;
      select("orbit");
    },
    escape() {
      if (drag) {
        cancelDrag();
        return true;
      }
      if (stage.classList.contains("placing")) {
        select("orbit");
        return true;
      }
      return false;
    },
  };
}
