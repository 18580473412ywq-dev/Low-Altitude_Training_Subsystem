// Training centre presentation. Keep the existing flight state and validation in course.js.
const courseNames = {
  takeoff: "冷启动与起飞",
  landing: "手动降落",
  hover: "定点悬停",
  wind: "抗风悬停",
  route: "福田楼间航线",
};
function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function showBrief() {
  const site = siteFor(),
    track = subject === "route" ? tracks05[trackId] : null;
  const name = site
    ? site.id + "  " + site.name
    : track
      ? track.name
      : "H01  起降场";
  $("courseName").textContent = courseNames[subject];
  $("siteImage").src =
    "previews/" +
    (!urban ? "bay" : (site?.id ?? track?.id ?? "hover")) +
    ".jpg";
  $("siteImage").alt = name;
  $("previewName").textContent = name;
  $("siteInfo").textContent = site?.elevated
    ? "坪高 " + Math.round(site.surface) + " m　安全半径 " + site.safe + " m"
    : "";
  const goals = {
    takeoff: [
      "在 " + site?.id + " 完成飞行器冷启动",
      "垂直起飞至离坪 15 ± 2 m",
      "偏移不超过 3 m，稳定悬停 5 秒",
    ],
    landing: [
      "确认自动程序失效，识别 " + site?.id,
      "手动进近，对准坪心并平稳接地",
      "停止旋翼，完成断电",
    ],
    hover: [
      "保持离坪 15 ± 1.5 m",
      "控制水平偏移在 2.5 m 内",
      "连续稳定悬停 10 秒",
    ],
    wind: [
      "观察风向，修正风致漂移",
      "保持离坪 15 ± 1.5 m，偏移不超过 2.5 m",
      "连续稳定悬停 10 秒",
    ],
    route: [
      "按序穿过 " + track?.legs.length + " 道航门，尽量对准靶心",
      "按区限速，保持建筑净距",
      "平稳飞行，缩短通关用时",
    ],
  };
  $("objective").replaceChildren(...goals[subject].map((t) => node("li", t)));
  updateEnvironment();
}
function updateEnvironment() {
  const route = subject === "route",
    elevated = siteFor()?.elevated;
  $("windPresets").hidden = !elevated;
  $("environment").disabled = route;
  const sky = $("skyChoice").value;
  const condition =
    subject === "wind"
      ? $("profile").selectedOptions[0].text.split(" ")[0]
      : elevated && $("siteWind").value === "west"
        ? "西风阵风"
        : "静风";
  $("envLabel").textContent = route
    ? "进入预备区后设置"
    : (sky === "沿用当前" ? "沿用当前" : sky + "天") + " · " + condition;
  if (subject === "wind" && $("begin").disabled)
    $("envLabel").textContent = "训练风速限 2–12 m/s，请重新选择";
  for (const b of document.querySelectorAll("#envPanel button[data-value]")) {
    const active = $(b.dataset.for).value === b.dataset.value;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", active);
  }
}
function setupAcademy() {
  const icons = {
    沿用当前: "M20 12a8 8 0 1 1-2.34-5.66L20 9M20 4v5h-5M12 8v4l3 2",
    晴: "M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0",
    阴: "M6 19a4.5 4.5 0 0 1-.4-9A6.5 6.5 0 0 1 18 9a5 5 0 0 1 0 10Z",
    雨: "M6 15a4 4 0 0 1-.4-8A6.5 6.5 0 0 1 18 6a4.5 4.5 0 0 1 0 9ZM8 18l-2 4m7-4-2 4m7-4-2 4",
    雪: "M12 1v22M9 3l3 3 3-3M9 21l3-3 3 3M2 6l20 12M2 18L22 6M6 4l1 5-5 1m16-6-1 5 5 1M2 14l5 1-1 5m16-6-5 1 1 5",
    雾: "M5 6h14M2 12h20M5 18h14",
  };
  for (const id of ["skyChoice", "siteWind"]) {
    for (const option of $(id).options) {
      const b = node(
        "button",
        id === "skyChoice"
          ? option.text
          : option.value === "west"
            ? "西风阵风"
            : "静风",
      );
      b.dataset.for = id;
      b.dataset.value = option.value;
      if (id === "skyChoice")
        b.insertAdjacentHTML(
          "afterbegin",
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
            icons[option.value] +
            '"/></svg>',
        );
      b.onclick = () => {
        $(id).value = option.value;
        updateEnvironment();
      };
      $(id === "skyChoice" ? "skyIcons" : "siteWindButtons").append(b);
    }
  }
  const fields = ["skyChoice", "siteWind", "profile", "support"];
  let initial;
  function restore(values) {
    fields.forEach((k, i) => ($(k).value = values[i]));
    manualSupport = values[4];
    syncProfile();
    updateEnvironment();
  }
  $("environment").onclick = () => {
    initial = [...fields.map((k) => $(k).value), manualSupport];
    $("envPanel").hidden = false;
    updateEnvironment();
    $("envCancel").focus();
  };
  $("defaults").onclick = () =>
    restore(["沿用当前", "calm", "west", "50", "50"]);
  function closeEnv(cancel) {
    if ($("envPanel").hidden) return;
    if (cancel) restore(initial);
    $("envPanel").hidden = true;
    updateEnvironment();
    if (center.open) $("environment").focus();
  }
  $("envCancel").onclick = () => closeEnv(true);
  $("envApply").onclick = () => closeEnv(false);
  center.addEventListener("close", () => {
    if (!center.open) {
      closeEnv(true);
      $("result").hidden = true;
    }
  });
  $("backToCourses").onclick = () => {
    $("result").hidden = true;
    $("lastTry").focus();
  };
  $("lastTry").onclick = () => $("retry").click();
  for (const b of $("subjects").children) {
    const n = b.textContent.slice(0, 2);
    b.replaceChildren(node("span", n), courseNames[b.dataset.subject]);
  }
  $("routeChoice").before(node("h3", "进阶训练"));
  $("routeChoice").previousSibling.hidden = !urban;
  showBrief();
}
function tutorial(index, total, name, key, text) {
  const l = flightDeck.lesson;
  $("stepTitle").textContent = l.hover
    ? courseNames[l.subject]
    : l.landing
      ? "降落教学"
      : "起飞教学";
  $("coach").classList.toggle(
    "holding",
    (l.hover || !l.landing) && index === total - 1,
  );
  $("stepKey").title = $("lessonName").textContent;
  $("coach").classList.toggle("onPad", grounded && !flightDeck.lesson.landing);
  $("stepIndex").textContent = pad(index + 1) + " / " + pad(total);
  $("stepProgress").max = total;
  $("stepProgress").value = index + 1;
  $("focus").textContent = name;
  const cap = $("stepKey");
  cap.hidden = !key;
  cap.firstChild.textContent = key;
  cap.lastChild.textContent = text;
}

function failureReport(l, reason) {
  const time = l.time.toFixed(1) + " s",
    route = l.route,
    c = l.contact;
  $("outcome").textContent = "训练未通过";
  $("failureCause").textContent = reason.split(" · ")[0];
  $("result").querySelector("details").open = false;
  const rows = route
    ? [
        ["当前航段", l.currentLabel()],
        ["区域限速", l.legs[l.index].limit + " m/s"],
        [
          "实际地速",
          (l.crash?.horizontal ?? Math.hypot(velocity.x, velocity.z)).toFixed(
            1,
          ) + " m/s",
        ],
      ]
    : c
      ? [
          ["接地偏移", c.r.toFixed(1) + " m"],
          ["水平速度", c.v.toFixed(2) + " m/s"],
          ["下沉速度", c.sink.toFixed(2) + " m/s"],
        ]
      : [
          ["训练科目", courseNames[l.subject]],
          ["本轮用时", time],
          ["离坪高度", (pos.y - l.pad.y).toFixed(1) + " m"],
        ];
  $("failureRows").replaceChildren(
    ...rows.map(([title, value]) => {
      const row = node("div", title);
      row.append(node("b", value));
      return row;
    }),
  );
  $("advice").textContent = route
    ? /超速|速度/.test(reason)
      ? "进入楼间前提前减速，按实际地速调整档位。"
      : l.crash
        ? "减速后再转向，沿航门中心飞行并留足建筑净距。"
        : "沿航门方向飞行，留意目标高度和横向偏移。"
    : /船桥|设备|风向袋|碰撞/.test(reason)
      ? "远离障碍物，保持进近高度并在坪心上方减速。"
      : /下沉|触坪/.test(reason)
        ? "留意离坪高度，减小垂直速度。"
        : /高度|离坪/.test(reason)
          ? "缩短升降按键时间，接近目标高度时提前松键。"
          : /程序|识别|故障/.test(reason)
            ? "请在引导教学中复习进近流程。"
            : l.hover
              ? "提前修正漂移，兼顾高度与水平速度。"
              : "先减速，再小幅修正水平偏移，保持在安全圈内。";
}
function presentReport(l) {
  const sec = Math.floor(l.time);
  $("completion").scrollTop = 0;
  $("completionTitle").textContent =
    l.grade === "不合格" ? "训练未通过" : "训练完成";
  $("courseTitle").textContent = l.route
    ? l.track.name + "航线"
    : courseNames[l.subject];
  $("markValue").textContent = l.score;
  $("grade").hidden = !l.grade;
  $("grade").textContent =
    { S: "S 卓越", A: "A 优秀", B: "B 良好", C: "C 合格" }[l.grade] ?? "不合格";
  $("completion").classList.toggle("below", l.grade === "不合格");
  $("statsLine").replaceChildren(
    node("b", "用时 " + pad(Math.floor(sec / 60)) + ":" + pad(sec % 60)),
    node(
      "b",
      l.route
        ? "完美通过 " + l.perfect + " 次"
        : l.landing
          ? "复飞 " + l.goArounds + " 次"
          : l.hover
            ? "中断 " + l.breaks + " 次"
            : "稳定悬停 5 秒",
    ),
  );
  const root = $("scoreboard");
  for (const row of root.querySelectorAll(".points>div")) {
    const fraction = row.querySelector("span");
    const [value, max] = fraction.textContent.split("/").map(Number);
    const meter = document.createElement("progress");
    meter.max = max;
    meter.value = value;
    row.insertBefore(meter, fraction);
  }
  const details =
    root.querySelector("details") ?? document.createElement("details");
  if (!details.firstChild) details.append(node("summary", "查看详情"));
  else details.firstChild.textContent = "查看详情 · 逐门记录";
  const anchor = details.firstChild;
  anchor.after(
    $("completedStats"),
    root.querySelector("b"),
    root.querySelector("small"),
  );
  root.append(details);
  details.ontoggle = () => {
    if (details.open) details.scrollIntoView({ block: "nearest" });
  };
}
