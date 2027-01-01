// Free-flight hardware only. The real course entry calls standard() before capture.
flightDeck.admission = (() => {
  let sequence = 0;
  function cancel() {
    ++sequence;
    importing = false;
    $("loadSensors").disabled = false;
  }
  function ticket() {
    cancel();
    const id = sequence;
    return () => id === sequence && !flightDeck.lesson;
  }
  function prepare(packet, items = []) {
    if (!["EVT-01", "EVT-02"].includes(packet?.scenario_id))
      throw Error("01 仅接收已验证的 EVT-01、EVT-02，不支持 UAV");
    const template = Training04.template(packet);
    const r = template.response;
    const gear = {
      name: "04 常规", forward: r.speed, side: r.speed * 0.44,
      cruise: r.speed, vertical: r.vertical, accel: r.accel / r.inertia,
    };
    const m = Training04.model(packet);
    try {
      // The flight position denotes the Eve datum 1.79 m above the pad.
      // Keep the native mesh in metres. Instruments and cameras use the same offset.
      m.root.position.y = -1.79 - template.ground;
      const pods = [];
      for (const { slot, device } of items) {
        if (slot.internal) continue;
        const mount = new T.Group();
        mount.name = slot.id;
        SensorHardware.pod(mount, device.kind);
        m.root.add(mount);
        pods.push({ slot, mount });
      }
      return {
        m, template, gear, packet, pods, drift: new T.Vector3(),
        update(dt) {
          for (const rotor of m.rotors) {
            rotor.angle = (rotor.angle + dt * rpm * rotor.settings.rpm * Math.PI / 30) % (2 * Math.PI);
            rotor.node.quaternion.setFromAxisAngle(rotor.axis, rotor.sign * rotor.angle);
          }
          for (const { mount, slot } of pods)
            SensorHardware.position(mount, Lab.aimed(slot, flightDeck.sensors?.state.pod), template.scale);
        },
      };
    } catch (error) {
      releaseAirframe(m);
      throw error;
    }
  }
  function weatherFor(fit) {
    const { direction, wind: speed } = fit.packet.parameters.inputs;
    // 04 uses +X at +90°, 01 expects meteorological bearings.
    return { direction: (360 - direction) % 360, speed, gust: 0, assist: 0, fog: 0, drag: 8, t: 0 };
  }
  function install(fit) {
    if (fit) {
      aircraft.exterior.attach(fit.m.root, () => releaseAirframe(fit.m));
    } else aircraft.exterior.clear();
    flightDeck.retrofit = fit;
    $("retrofit").hidden = $("fitBadge").hidden = !fit;
    $("wind-speed").max = fit ? 30 : 12;
    $("wind-direction").max = fit ? 359 : 355;
    $("wind-direction").step = fit ? 1 : 5;
    if (!fit) return;
    const r = fit.template.response, d = fit.packet.parameters;
    $("fitBadge").textContent = d.id;
    $("fitName").textContent = d.id + " · 04 改装 · " + d.rotors.length +
      " 组桨 · 动力 " + d.inputs.drive + "%";
    const stats = [
      ["常规档", r.speed.toFixed(1) + " m/s"],
      ["爬升", r.vertical.toFixed(2) + " m/s"],
      ["水平加速", fit.gear.accel.toFixed(2) + " m/s²"],
      ["惯量比", r.inertia.toFixed(2)],
      ["风致加速", r.wind.toFixed(3) + " m/s²"],
      ["验证风速", d.inputs.wind + " m/s"],
    ];
    $("fitSummary").replaceChildren(...stats.map(([label, value]) => {
      const cell = document.createElement("span");
      const number = document.createElement("strong");
      number.textContent = value;
      cell.append(label, number);
      return cell;
    }));
  }
  function standard() {
    cancel();
    if (!aircraft.exterior.eve) {
      notice("请等待标准 Eve 加载后再开课");
      return false;
    }
    if (flightDeck.retrofit) flightDeck.unloadPlan();
    else aircraft.exterior.clear();
    return true;
  }
  addEventListener("pagehide", cancel);
  return { ticket, cancel, prepare, install, weatherFor, standard };
})();
