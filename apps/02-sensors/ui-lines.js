// Keep related labels and values together when the available width changes.
function displayParts(box, values) {
  const parts = values.filter(Boolean);
  if (
    box.childElementCount !== parts.length ||
    box.childNodes.length !== parts.length
  ) {
    box.replaceChildren(...parts.map(() => document.createElement("span")));
  }
  parts.forEach((value, i) => {
    const part = box.children[i];
    if (part.textContent !== value) part.textContent = value;
  });
}
