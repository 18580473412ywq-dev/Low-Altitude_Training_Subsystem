// Shared device geometry, projections and screen drawing for the cockpit and A/B bench.
const DeviceScreen = (() => {
  const rad = T.MathUtils.degToRad,
    clamp = T.MathUtils.clamp,
    vertical = new T.Vector3(0, 1, 0);
  function fixtures() {
    const group = new T.Group();
    scene.add(group);
    const body = new THREE.SphereGeometry(10, 24, 16);
    const band = new THREE.CylinderGeometry(10.1, 10.1, 5, 32);
    const paintOrange = new THREE.MeshStandardMaterial({
      color: 0xff6415,
      emissive: 0x512100,
    });
    const paintWhite = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x333333,
    });

    for (let i = 0; i < 4; i++) {
      const pod = new THREE.Mesh(body, paintOrange);
      pod.add(new THREE.Mesh(band, paintWhite));
      group.add(pod);
    }
    return group;
  }
  function place(group, targets) {
    group.children.forEach((pod, i) => {
      pod.visible = !!targets[i];
      if (pod.visible) pod.position.copy(targets[i]);
    });
  }
  function markers(container) {
    return Array.from({ length: 4 }, () => {
      const tag = document.createElement("span");
      tag.hidden = true;
      container.append(tag);
      return tag;
    });
  }
  function mount(slot, pos, yaw, targets) {
    const origin = new T.Vector3(...slot.xyz)
      .applyAxisAngle(vertical, -yaw)
      .add(pos);
    const axis = new T.Vector3(...slot.axis).applyAxisAngle(vertical, -yaw);
    return {
      origin,
      axis,
      points: targets.map((t) => Perception.relative(t, origin, axis)),
    };
  }
  function aim(probe, mount, fov, aspect) {
    probe.aspect = aspect;
    probe.fov = T.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(rad(fov / 2)) / aspect),
    );
    probe.updateProjectionMatrix();
    probe.position.copy(mount.origin);
    probe.lookAt(mount.axis.clone().add(mount.origin));
    probe.updateMatrixWorld();
  }
  // Use the actual sensor projection, including the vertical crop, for both the editor and the live image.
  function coverage(d, probe, points) {
    const v = new T.Vector3();
    return points.map((point) => {
      const far = point.distance > d.range;
      let outside;
      if (d.kind === "radar") outside = Math.abs(point.bearing) > d.fov / 2;
      else {
        v.copy(point).project(probe);
        outside = Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || Math.abs(v.z) > 1;
      }
      const miss = far
        ? outside
          ? "超距且在视场外"
          : "超出量程"
        : outside
          ? "视场外"
          : "";
      return { ...point, miss, u: (v.x + 1) / 2, v: (v.y + 1) / 2 };
    });
  }
  function image(d, probe, points, tags, w, h, uniforms, weather) {
    let reading, info;
    const check = coverage(d, probe, points);
    if (d.kind === "rgb" || d.kind === "laser") Sight.visibility(check, probe);
    const visible = check.filter((t) => !t.miss);
    function heat(d) {
      const sources = uniforms.sources.value;
      for (const source of sources) source.set(0, 0, 0, 0);
      for (const tag of tags) tag.hidden = true;
      reading = [];
      const placed = [];
      uniforms.imageAspect.value = w / h;
      for (const point of visible) {
        const t = Perception.thermal(d, point);
        reading.push(t);
        const { u: x, v: y } = point;
        const radius = 5 / (Math.tan(rad(probe.fov / 2)) * t.distance);
        sources[t.index].set(x, y, radius, t.level);
        const tag = tags[t.index];
        tag.hidden = false;
        tag.className = t.limit ? "alert" : "";
        tag.textContent =
          t.id + "  " + (t.limit || t.measured.toFixed(1) + "°C");
        // Stagger nearby labels in a wide field of view and keep them inside the pane.
        const left = clamp(x * w, 58, w - 58);
        const above = (1 - y - radius) * h - 5,
          below = (1 - y + radius) * h + 37;
        const top =
          [above, below, above - 36, below + 36, above - 72, below + 72].find(
            (v) =>
              v >= 36 &&
              v <= h - 42 &&
              !placed.some(
                (p) =>
                  Math.abs(left - p.left) < 116 && Math.abs(v - p.top) < 34,
              ),
          ) ?? clamp(above, 36, h - 42);
        placed.push({ left, top });
        tag.style.left = left + "px";
        tag.style.top = top + "px";
      }
      info = reading.length
        ? reading.length + " 个热源 · ±" + d.errorC + " °C"
        : "视场与量程内无热源";
    }

    if (d.kind === "rgb" || d.kind === "laser") {
      const ranging = d.kind === "laser";
      uniforms.nightSettings.value.set(
        ranging ? 1 : 2 ** d.ev,
        ranging ? 0.2 : d.saturation / 100,
        0,
        0,
      );
      if (!ranging) Sight.lens(d, probe, w, h, uniforms, check);
      const hits = ranging
        ? visible.map((t) => Perception.laser(d, t))
        : visible;
      reading = ranging ? { hits } : { targets: hits };
      for (const tag of tags) tag.hidden = true;
      const placed = [];
      for (const t of hits) {
        const tag = tags[t.index];
        tag.hidden = false;
        tag.className = ranging
          ? "rangeTag"
          : "detected" + (t.resolved ? "" : " soft");
        tag.textContent =
          t.id +
          (ranging
            ? "  " + t.measured.toFixed(1) + " m"
            : t.resolved
              ? ""
              : " · 细节不足");
        const left = clamp(t.u * w, ranging ? 61 : 16, w - (ranging ? 61 : 54));
        // Projection v starts at the bottom. HTML label coordinates start at the top.
        let top = (1 - t.v) * h;
        if (ranging) {
          const offset =
            (5 * h) / (Math.tan(rad(probe.fov / 2)) * t.distance) + 5;
          top =
            [
              -offset,
              offset + 32,
              -offset - 36,
              offset + 68,
              -offset - 72,
              offset + 104,
              -offset - 108,
            ]
              .map((d) => top + d)
              .find(
                (y) =>
                  y >= 36 &&
                  y <= h - 38 &&
                  placed.every(
                    (v) =>
                      Math.abs(left - v.left) > 118 || Math.abs(y - v.top) > 33,
                  ),
              ) ?? clamp(top, 36, h - 38);
          placed.push({ left, top });
        }
        tag.style.left = left + "px";
        tag.style.top = top + "px";
      }
      info =
        hits.length +
        " 个标靶 · " +
        (ranging ? "偏差 " + d.biasM + " m" : d.ev + " EV");
    } else if (d.kind === "thermal") heat(d);
    else {
      reading = Perception.night(d, uniforms.exposure.value, weather);
      reading.targets = visible;
      for (const tag of tags) tag.hidden = true;
      for (const t of reading.targets) {
        const tag = tags[t.index];
        tag.className = "detected";
        tag.hidden = false;
        tag.textContent = t.id;
        tag.style.left = t.u * w + "px";
        tag.style.top = (1 - t.v) * h + "px";
      }
      uniforms.nightSettings.value.set(
        reading.width / 2,
        reading.height / 2,
        (reading.light * reading.amplification) /
          (1 + (reading.light * reading.amplification) / 6),
        reading.grain,
      );
      info =
        d.gainDb +
        " dB · " +
        d.resolution +
        " · 设备噪声 " +
        d.noisePct +
        "% · " +
        reading.targets.length +
        " 个标靶";
    }

    return { reading, info, check };
  }
  function draw(
    g,
    d,
    reading,
    comparison = null,
    { compactRadar = false } = {},
  ) {
    let info;
    function label(text, x, y, color = "#cff7ff", size = 25) {
      g.fillStyle = color;
      g.font = "bold " + size + "px Consolas, Microsoft YaHei";
      g.fillText(text, x, y);
    }

    function radar() {
      g.fillStyle = "#041925";
      g.fillRect(0, 0, 960, 640);
      const half = rad(d.fov / 2),
        r = (472 * d.range) / (comparison || d.range);
      g.save();
      g.translate(480, 554);
      if (comparison && d.alertM) {
        g.fillStyle = "rgba(255,139,61,.17)";
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(
          0,
          0,
          (r * d.alertM) / d.range,
          -Math.PI / 2 - half,
          -Math.PI / 2 + half,
        );
        g.closePath();
        g.fill();
      }
      g.strokeStyle = "#2b6974";
      g.lineWidth = 2;
      for (let i = 1; i <= 4; i++) {
        g.beginPath();
        g.arc(0, 0, (r * i) / 4, -Math.PI / 2 - half, -Math.PI / 2 + half);
        g.stroke();
      }
      for (let i = -2; i <= 2; i++) {
        g.save();
        g.rotate((i * half) / 2);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -r);
        g.stroke();
        g.restore();
      }
      g.save();
      g.rotate(-Math.PI / 2 - half);
      const { hits, phase } = reading;
      const sweep = 2 * half * phase;
      for (let i = 0; i < 28; i++) {
        const a = Math.max(0, sweep - i * 0.009);
        g.fillStyle = "rgba(49,255,191," + (0.45 - i * 0.015) + ")";
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, r, Math.max(0, a - 0.009), a);
        g.fill();
      }
      g.restore();
      if (d.alertM) {
        g.strokeStyle = "#f99962";
        g.setLineDash([9, 8]);
        g.beginPath();
        g.arc(
          0,
          0,
          (r * d.alertM) / d.range,
          -Math.PI / 2 - half,
          -Math.PI / 2 + half,
        );
        g.stroke();
        g.setLineDash([]);
      }
      const labels = [];
      for (const hit of hits) {
        const length = r * Math.min(1, hit.measured / d.range);
        const x = length * Math.sin(rad(hit.bearing)),
          y = -length * Math.cos(rad(hit.bearing));
        g.fillStyle = hit.alert ? "#ff9959" : "#7dffd3";
        g.beginPath();
        g.arc(x, y, 8, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = g.fillStyle;
        g.globalAlpha = (1 - hit.age) ** 3;
        g.beginPath();
        g.arc(x, y, 13 + hit.age * 20, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
        const text =
          d.range > 3000
            ? hit.id
            : hit.id + "  " + hit.measured.toFixed(1) + " m";
        const width = compactRadar ? 233 : 155;
        const height = compactRadar ? 44 : 25;
        const tx = compactRadar
          ? x > 0
            ? x - width - 8
            : x + 14
          : x > 310
            ? x - 158
            : x + 12;
        let ty = y - 11;
        while (
          labels.some(
            (l) => Math.abs(tx - l.x) < width && Math.abs(ty - l.y) < height,
          )
        )
          ty += compactRadar && y < -260 ? height : -height - 1;
        labels.push({ x: tx, y: ty });
        if (compactRadar) {
          g.save();
          g.font = "bold 37px Consolas, monospace";
          g.strokeStyle = "#041925";
          g.lineWidth = 8;
          g.lineJoin = "round";
          g.strokeText(text, tx, ty);
          g.fillStyle = hit.alert ? "#ffbb80" : "#eeffff";
          g.fillText(text, tx, ty);
          g.restore();
          continue;
        }
        if (ty < y - 11) {
          g.beginPath();
          g.moveTo(x, y - 10);
          g.lineTo(tx + 3, ty + 5);
          g.stroke();
        }
        label(text, tx, ty, g.fillStyle, 21);
      }
      g.restore();
      if (compactRadar) {
        // The MFD already names the device and lists the nearest return.
        label(d.scanHz + " Hz", 24, 51, "#d1eaff", 40);
        label("告警 ≤ " + d.alertM + " m", 24, 614, "#ffbc82", 40);
        g.textAlign = "right";
        label(d.range + " m   " + d.fov + "°", 936, 51, "#d1eaff", 40);
        label(
          "告警 " + hits.filter((t) => t.alert).length,
          936,
          614,
          "#ffbc82",
          40,
        );
        g.textAlign = "left";
        return;
      }
      label(d.scanHz + " Hz", 36, 48);
      label("告警 ≤ " + d.alertM + " m", 35, 607, "#ffb47a");
      label(
        "回波 " +
          hits.length +
          "   /   告警 " +
          hits.filter((t) => t.alert).length,
        645,
        607,
      );
      info = hits.length + " 个模拟回波";
    }

    function inertial() {
      const { reference, measured, error } = reading;
      g.fillStyle = "#071a2a";
      g.fillRect(0, 0, 960, 640);
      g.fillStyle = "#10324a";
      g.fillRect(36, 92, 888, 165);
      g.textAlign = "center";
      const signed = (n) => (n > 0 ? "+" : "") + n.toFixed(3) + "°";
      for (
        let i = Math.floor(measured) - 21;
        i <= Math.ceil(measured) + 21;
        i++
      ) {
        const x = 480 + (i - measured) * 20;
        g.fillStyle = "#74b7d1";
        g.fillRect(x, 122, 2, i % 5 ? 16 : 35);
        if (!(i % 5)) label(((i + 360) % 360) + "°", x, 191);
      }
      label("▲", 480, 232, "#ffd270", 37);
      for (const [x, title, value, color] of [
        [258, "参考航向", reference, "#c4e4fc"],
        [702, "模拟航向", measured, "#64f6d3"],
      ]) {
        label(title, x, 333, color, 30);
        label(value.toFixed(3) + "°", x, 418, color, 62);
      }
      if (comparison) {
        // Shared, signed scale for a fixed 60-second run from reset.
        const value = Perception.inertial(d, reference, 60).error;
        const low = Math.min(0, ...comparison),
          high = Math.max(0, ...comparison);
        const at = (v) =>
          55 + (850 * (v - low)) / Math.max(0.000001, high - low);
        g.textAlign = "left";
        label("累计误差", 55, 502, "#ffd270", 32);
        label(signed(error), 210, 502, "#ffd270", 34);
        label("60 秒推演", 524, 502, "#b3cbdd", 30);
        label(signed(value), 699, 502, "#72f5dd", 32);
        g.fillStyle = "#193b54";
        g.fillRect(55, 541, 850, 21);
        g.fillStyle = "#5ee3cf";
        g.fillRect(at(0), 541, at(value) - at(0), 21);
        g.fillStyle = "#e6f3ff";
        g.fillRect(at(0) - 1, 535, 3, 33);
        label(low === 0 ? "0°" : signed(low), 55, 602, "#a4c4d9", 24);
        g.textAlign = "right";
        label(high === 0 ? "0°" : signed(high), 905, 602, "#a4c4d9", 24);
      } else {
        label("累计误差   " + signed(error), 480, 508, "#ffd270", 38);
        label(
          "计时  " + reading.seconds.toFixed(1) + " s",
          480,
          584,
          "#adcfe7",
          27,
        );
      }
      g.textAlign = "left";
      info = "零偏 " + d.bias + " °/s · 漂移 " + d.drift + " °/h";
    }

    if (d.kind === "radar") {
      radar();
      if (compactRadar) return reading.hits.length + " 个模拟回波";
    } else inertial();
    g.textAlign = "center";
    g.fillStyle = "#cff7ff";
    g.font = "bold 26px Microsoft YaHei";
    g.fillText(d.name, 480, 48, 380);
    g.textAlign = "left";
    if (d.range) label(d.range + " m  /  " + d.fov + "°", 690, 48);

    return info;
  }
  return {
    mode: (kind) => (kind === "night" ? 1 : kind === "thermal" ? 2 : 4),
    coverage,
    fixtures,
    place,
    markers,
    mount,
    aim,
    image,
    draw,
  };
})();
