// Receiver pages run directly under file://. Transfer occurs by explicit file selection.
function receive04(accept, locked = () => false) {
  const input = document.getElementById("receive"),
    msg = document.getElementById("receipt");
  let epoch = 0;
  function report(message, error = false) {
    msg.textContent = message;
    msg.style.color = error ? "#ffa078" : "#75eaff";
    msg.title = message;
  }
  function cancel() {
    ++epoch;
    input.value = "";
    input.disabled = locked();
  }
  async function read(file) {
    if (!file) return;
    const ticket = ++epoch;
    try {
      if (locked()) throw Error("当前模式已锁定");
      if (file.size > 1000000) throw Error("请选择小于 1 MB 的验证 JSON");
      const text = await file.text();
      if (ticket !== epoch || locked()) return;
      const plane = checkPacket(JSON.parse(text));
      try {
        report(accept(plane));
      } catch (e) {
        releaseAirframe(plane.m);
        throw e;
      }
    } catch (e) {
      if (ticket === epoch)
        report("未接入 · " + (e instanceof SyntaxError ? "文件格式错误" : e.message), true);
    }
  }
  input.onchange = () => {
    read(input.files[0]);
    input.value = "";
  };
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => {
    e.preventDefault();
    read(e.dataTransfer.files[0]);
  });
  document.addEventListener("keydown", (e) => {
    if (e.code === "KeyO" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (locked()) report("当前模式已锁定", true);
      else input.click();
    }
  });
  cancel();
  return { cancel, read, report };
}
function turnProps(m, dt) {
  for (const r of m.rotors) {
    r.angle = (r.angle + (dt * r.settings.rpm * Math.PI) / 30) % (Math.PI * 2);
    r.node.quaternion.setFromAxisAngle(r.axis, r.angle * r.sign);
  }
}
