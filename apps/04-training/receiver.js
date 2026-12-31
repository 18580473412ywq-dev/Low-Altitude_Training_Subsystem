// A file and an explicitly requested direct transfer enter the same verifier.
// Each new selection, cancellation or mode change invalidates outstanding reads.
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
  function apply(packet) {
    if (locked()) throw Error("当前模式已锁定");
    const plane = checkPacket(packet);
    try {
      report(accept(plane));
      return plane.design.id;
    } catch (e) {
      releaseAirframe(plane.m);
      throw e;
    }
  }
  function fail(e) {
    const message = e instanceof SyntaxError ? "文件格式错误" : e.message;
    report("未接入 · " + message, true);
    return message;
  }
  async function read(file) {
    const ticket = ++epoch;
    if (!file) return;
    try {
      if (locked()) throw Error("当前模式已锁定");
      if (file.size > 1000000) throw Error("请选择小于 1 MB 的验证 JSON");
      const text = await file.text();
      if (ticket === epoch && !locked()) apply(JSON.parse(text));
    } catch (e) {
      if (ticket === epoch) fail(e);
    }
  }
  // Do not expose a global message handler. Only the opener receives this port.
  function connect(target) {
    const params = new URLSearchParams(location.hash.slice(1)),
      request = params.get("from04");
    if (!opener || params.get("target") !== target || !request || !window.MessageChannel) return;
    const ticket = epoch,
      { port1, port2 } = new MessageChannel();
    let answered = false;
    const end = (result) => {
      port1.postMessage({ type: "04-result", target, request, ...result });
      port1.close();
    };
    port1.onmessage = ({ data }) => {
      if (
        answered ||
        data?.type !== "04-trials" ||
        data.target !== target ||
        data.request !== request
      )
        return;
      answered = true;
      if (ticket !== epoch) return end({ applied: false, reason: "接收状态已变化" });
      const applying = ++epoch;
      try {
        const model = apply(data.packet);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (applying !== epoch || locked()) end({ applied: false, reason: "接收状态已变化" });
            else end({ applied: true, model });
          }),
        );
      } catch (e) {
        end({ applied: false, reason: fail(e) });
      }
    };
    opener.postMessage({ type: "04-ready", version: "1.0", target, request }, "*", [port2]);
    window.addEventListener("pagehide", () => port1.close(), { once: true });
  }
  input.onchange = () => {
    read(input.files[0]);
    input.value = "";
  };
  input.addEventListener("cancel", cancel);
  input.addEventListener("click", () => ++epoch);
  window.addEventListener("pagehide", cancel);
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => {
    e.preventDefault();
    read(e.dataTransfer.files[0]);
  });
  document.addEventListener("keydown", (e) => {
    if (
      !e.defaultPrevented &&
      !e.target.closest?.("textarea,[contenteditable=true],input:not([type=file])") &&
      e.code === "KeyO" &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      if (locked()) report("当前模式已锁定", true);
      else input.click();
    }
  });
  cancel();
  return { cancel, read, report, connect };
}
function turnProps(m, dt) {
  for (const r of m.rotors) {
    r.angle = (r.angle + (dt * r.settings.rpm * Math.PI) / 30) % (Math.PI * 2);
    r.node.quaternion.setFromAxisAngle(r.axis, r.angle * r.sign);
  }
}
