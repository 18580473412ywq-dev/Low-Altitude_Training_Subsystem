(() => {
  const box = byId("podBox"),
    list = byId("podList"),
    axes = byId("podAxes");
  let draft;
  byId("editPod").onclick = () => {
    draft = structuredClone(plan.gimbal || { channels: [], pan: 0, tilt: 0 });
    const items = analysis.items.filter(Lab.canPan);
    list.replaceChildren(
      ...items.map(({ slot, device }) => {
        const row = node("label", ""),
          input = document.createElement("input");
        input.type = "checkbox";
        input.checked = draft.channels.includes(slot.id);
        input.value = slot.id;
        row.append(input, slot.id + " 位 · " + device.name);
        return row;
      }),
    );
    list.onchange = () => {
      draft.channels = [...list.querySelectorAll(":checked")].map(
        (i) => i.value,
      );
      axes.hidden = !draft.channels.length;
      byId("applyPod").textContent = axes.hidden ? "全部固定" : "应用到方案";
    };
    list.onchange();
    podControls(axes, draft, () => {});
    box.showModal();
  };
  byId("cancelPod").onclick = () => box.close();
  byId("applyPod").onclick = () => {
    if (draft.channels.length)
      plan.gimbal = Lab.validatePod(draft, analysis.items);
    else delete plan.gimbal;
    box.close();
    update(plan.gimbal ? "吊舱已应用，可进入感知预览" : "已恢复固定安装");
  };
})();
