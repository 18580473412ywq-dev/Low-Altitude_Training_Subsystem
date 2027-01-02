const fleet = [
  {
    id: "UAV-01",
    name: "Crazyflie 2",
    type: "微型四旋翼 · 外壳版",
    origin: "MuJoCo Menagerie",
    format: "cf2.xml · 7 OBJ",
    specs: [
      ["升力旋翼", "4", "组"],
      ["每桨叶片", "2", "片"],
      ["模型质量", "27", "g"],
      ["对角轴距", "92.37", "mm"],
      ["扫掠直径", "46.22", "mm"],
      ["外壳版高度", "28.37", "mm"],
    ],
    detail: "27 g 为 XML 基准，展示外壳未另计重量。尺寸由可视网格测得。桨轴由电机外圆拟合。",
    note: "Bitcraze Crazyflie 2 的简化模型，源于 whoenig 的 ROS 描述。保留原始网格基准，展示配色另作处理，省略碰撞体。机头沿 +X。01 至 04 对应 M4、M3、M2、M1。按俯视旋向，01、03 使用镜像校正的顺时针展示桨，02、04 使用逆时针源桨。",
    license:
      '© 2024 whoenig · <a href="models/Crazyflie-LICENSE.txt" target="_blank">MIT 许可全文</a>',
  },
  {
    id: "EVT-01",
    name: "Quadrotor",
    type: "载人四旋翼",
    origin: "NASA UAM",
    format: "quadstiffrpm.vsp3",
    specs: [
      ["升力旋翼", "4", "组"],
      ["每桨叶片", "4", "片"],
      ["控制方式", "转速", ""],
      ["标称桨径", "9.435", "m"],
      ["左右轴距", "12.737", "m"],
      ["前后桨高度差", "1.651", "m"],
    ],
    detail: "转速控制型，后桨高于前桨。原工程桨根与桨毂间有间隙。",
    note: "按 OpenVSP 工程中的四叶配置和英尺尺寸转换。与部分论文插图中的三叶总距控制型不同。",
  },
  {
    id: "EVT-02",
    name: "Lift + Cruise",
    type: "载人复合翼",
    origin: "NASA UAM",
    format: "liftpcruise.vsp3",
    specs: [
      ["升力旋翼", "8", "组 × 2 叶"],
      ["尾部推进桨", "1", "组 × 6 叶"],
      ["投影翼展", "15.392", "m"],
      ["升力桨标称直径", "3.048", "m"],
      ["升力桨扫掠直径", "3.195", "m"],
      ["尾推标称直径", "2.743", "m"],
    ],
    detail: "内侧桨外倾 8°。源工程桨距联动失效，仅作固定桨距试转。",
    note: "保留原工程的桨心位置和宽桨叶。第 5 组横向位置和翼展与部分研究版本不同。已核对失效联动不改变本次静态导出。",
  },
];

const byId = (id) => document.getElementById(id);
const info = byId("info");
function showInfo(title, paragraphs) {
  byId("title").textContent = title;
  byId("copy").innerHTML = paragraphs.map((p) => "<p>" + p + "</p>").join("");
  info.showModal();
}
byId("guide").onclick = () =>
  showInfo("操作指南", [
    "选择左侧机型，视角会自动复位。左键拖动旋转，右键或按住 Shift 拖动平移，滚轮缩放。双击模型任意部位可放大近看。",
    "使用俯视、正视或侧视检查布局。右上角显示源模型坐标轴。自由视角和视角复位都可返回初始构图。",
    "单击桨叶、桨毂或电机打开动力组件，也可从右栏按编号选桨。青色圈是当前桨，金色圈是同步目标，白色虚线是原始扫掠。橙点标出改动。近看后可点俯视、侧视检查同一桨，滚轮调倍率。",
    "直接调尺寸沿用原桨，改叶数会按参考叶重新排布。点选款式才换教学桨并套用叶宽、首次换型角度 9°。拖动和有效输入即时生效，回车完成，Esc 取消，撤销一次恢复整组。输入无效时回退本次编辑。原型以参考叶 75% 半径处的弦长与倾角为基准。UAV-01 原桨两片略有差异，单改直径保留差异，调叶宽或角度会逐片校准。教学桨的叶宽为收尖前参考值，角度取叶身 75%。左上角显示网格截面轮廓、截面弦长和设置角。多叶极值会自动限宽。NASA 原型直径是标称值，实际扫掠见画面。",
    "单个、左右对称或全机决定下次调整和恢复的范围。只同步本次改动的参数，选择桨型时会同时设置预设叶宽。全机含 9 号尾推，直径和叶宽按升力、尾推各自基准同比换算并限制在可调区间。尾推无对称桨。",
    "教学桨尺寸用于估算，试转转速只控制动画。恢复全机将停止试转，刷新后恢复本机型草稿。停止试转保留当前桨位。",
    "整机结构可调整机臂、防护和外挂部件。百分比相对原网格，臂长或翼展可能因桨径与防护自动增大。复合翼另可调翼型、翼尖、翼弦和尾推座。缩短翼展时只收窄外段，保留桨间距。点机腹近看可查看挂载。爆炸视图分开展示部件并暂停试转，金色线框对应原厂静止网格。",
    "恢复原厂结构保留动力调整。恢复全机原厂仅恢复各旋翼，左侧「恢复基准」重置当前机型的设计与工况，保留命名方案。",
    "有效修改自动保存到本浏览器当前路径。另存可保留多个版本，修改草稿不覆盖已命名方案。可在设计指标导出或导入 JSON，迁移设备、浏览器或目录。风洞与性能验证沿用当前风况。运行六项实验后，到系统接入打开正式入口。收到目标回执才算接入。无回执时可导出验证 JSON，在支持导入的正式页接收。旧版兼容页只作独立演示。",
    "批量优化比较结构、电池和动力。选方案后可在底栏撤销，修改设计后需重新验证。",
    "参数实验与机型库共用当前设计。若显示未保存，请导出 JSON。实验桨径统一调整全部升力桨，不含尾推。旧版 JSON 可单独复核数值。",
  ]);

function selectModel(item) {
  window.labState && (window.labState.switching = true);
  byId("inspect").textContent =
    "近看" + { "UAV-01": "机身外壳", "EVT-01": "前桨毂", "EVT-02": "尾推桨" }[item.id];
  viewer.show(item.id);
  editor.reset();
  assembly.reset();
  for (const card of byId("choices").children) {
    card.setAttribute("aria-pressed", card.dataset.id === item.id);
    card.querySelector("span").id = card.dataset.id === item.id ? "code" : "";
  }
  for (const key of ["name", "type"]) byId(key).textContent = item[key];
  byId("specTitle").textContent = item.id === "UAV-01" ? "外壳版基准" : "原厂参数";
  byId("specs").innerHTML = item.specs
    .map(
      ([label, value, unit]) =>
        `<div><dt>${label}</dt><dd>${value} <span>${unit}</span></dd></div>`,
    )
    .join("");
  byId("credits").onclick = () =>
    showInfo(item.name + " · 模型说明", [
      `<span id="origin">${item.origin}</span> / ${item.format}`,
      item.detail,
      item.note,
      ...(item.license
        ? ["上下壳、腰封和护臂为教学重建。原厂叠加也使用封闭机身。可隐藏电机饰环与轴帽。"]
        : [
            "原工程部分部件之间有间隙。可关闭补绘的桨根连接杆和支撑轴以检查原网格。桨尖色带与机身涂装仅用于区分部件。",
          ]),
      item.license ||
        "NASA UAM 参考几何，供非商业教学展示。模型转换、配色及试转由本项目完成。NASA 未审核或背书本演示。",
      '转换方法、归属与参考资料见 <a href="SOURCES.md" target="_blank">SOURCES.md</a>。',
    ]);
  if (window.labState) {
    window.labState.switching = false;
    window.labState.model();
  }
}
let viewer, editor, assembly;
try {
  viewer = createViewer(byId("viewport"), byId("axes"));
  editor = createEditor(viewer);
  assembly = createAssembly(viewer, editor);
  const cards = fleet.map((item) => {
    const card = document.createElement("button");
    card.className = "card";
    card.dataset.id = item.id;
    card.innerHTML = `<span>${item.id}</span><img alt="" draggable="false">
      <strong>${item.name}</strong>`;
    card.onclick = () => window.labState.choose(item);
    byId("choices").append(card);
    return { id: item.id, img: card.querySelector("img") };
  });
  viewer.thumbnails(cards);
  selectModel(fleet[0]);
} catch (error) {
  byId("error").hidden = false;
  console.error(error);
}
