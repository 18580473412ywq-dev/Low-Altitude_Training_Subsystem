// Runs only inside the native 02 preview after its payload has been verified.
function trainingPreview(frame, items, aircraft) {
  const packet = frame.trials,
    template = Training04.template(packet);
  const m = Training04.model(packet);
  const devices = new THREE.Group();
  const pods = [];
  for (const { slot, device } of items) {
    if (slot.internal) continue;
    const mount = new THREE.Group();
    mount.name = slot.id;
    SensorHardware.pod(mount, device.kind);
    pods.push({ slot, mount });
    devices.add(mount);
  }
  m.root.add(devices);
  aircraft.group.add(m.root);
  const remote = template.display === "remote-mfd";
  const perspective = document.getElementById("perspective");
  if (remote) perspective.options[0].textContent = "遥测台 · 机载视角";
  document.title = frame.name + " · 感知预览";
  function update(dt) {
    if (aircraft.exterior.eve) aircraft.exterior.eve.visible = false;
    for (const rotor of m.rotors) {
      rotor.angle = (rotor.angle + (rotor.settings.rpm * Math.PI * dt) / 30) % (2 * Math.PI);
      rotor.node.quaternion.setFromAxisAngle(rotor.axis, rotor.sign * rotor.angle);
    }
    for (const { slot, mount } of pods)
      SensorHardware.position(mount, Lab.aimed(slot, feeds.pod), template.scale);
  }
  addEventListener(
    "pagehide",
    (e) => {
      if (!e.persisted) releaseAirframe(m);
    },
    { once: true },
  );
  return { m, template, devices, update };
}
