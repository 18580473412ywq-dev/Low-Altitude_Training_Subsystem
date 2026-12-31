// Bind once per set of controls. No global keyboard listeners.
function podControls(root, pod, changed) {
  root.replaceChildren();
  const inputs = [];
  for (const [key, name, min, max] of [
    ["pan", "转向", -120, 120],
    ["tilt", "俯仰", -80, 30],
  ]) {
    const label = document.createElement("label"),
      input = document.createElement("input"),
      out = document.createElement("output");
    input.type = "range";
    input.min = min;
    input.max = max;
    input.dataset.axis = key;
    input.setAttribute("aria-label", name);
    function sync() {
      input.value = pod[key];
      out.textContent = pod[key] + "°";
    }
    input.oninput = () => {
      pod[key] = Number(input.value);
      sync();
      changed();
    };
    inputs.push(sync);
    sync();
    label.append(name, input, out);
    root.append(label);
  }
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "回中";
  button.onclick = () => {
    pod.pan = pod.tilt = 0;
    inputs.forEach((fn) => fn());
    changed();
  };
  root.append(button);
  return () => inputs.forEach((fn) => fn());
}
