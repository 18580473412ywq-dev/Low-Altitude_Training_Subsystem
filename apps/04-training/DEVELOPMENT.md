# 04 集群加速训练｜跨设备开发与评审交接

2026-12-28 · 分支 `work/04-training` · 基线 `f7c81f1` · 工作目录 `apps/04-training`

**首项任务是立即开发 V0.2 三机型模型库 Demo。** 用户已要求在 V0.1 上迭代，无需再次确认启动。交付后标为待评审，等待反馈。后续接手时先看 [HANDOFF.md](HANDOFF.md) 最后一条记录，避免重复开发已交付的版本。

## 两个窗口如何协作

- **04－集群加速训练 · 功能规划与评审** 负责讨论、拆分任务、收集评审意见。只读仓库，不写代码或改文件。在同一项目查找已有的 04 开发对话，没有则创建独立、用户可见的 Codex 对话。把下方任务发过去并启动工作，回报窗口链接。读取开发窗口的结果后向用户汇报。若当前客户端无法创建对话，给用户下方启动语，保留讨论窗口的分工。
- **04－集群加速训练 · Demo开发** 是唯一写入窗口。负责资源处理、实现、离线运行、测试、截图、交接、提交和分支推送。两个窗口都以仓库文件为准，无需旧账号聊天记录。

### 给开发窗口的首条消息

> 在 https://github.com/18580473412ywq-dev/Low-Altitude_Training_Subsystem.git 已有分支 work/04-training 工作。先检查工作区、远端和历史，读取 AGENTS.md、README.md、apps/04-training/HANDOFF.md 和 apps/04-training/DEVELOPMENT.md。按交接文档立即实现 V0.2 三机型模型库 Demo，先验证 NASA 两个模型的转换。只改 04，离线测试、截图、更新交接、单独提交并推送同名分支。报告实际结果和未完成项，待评审后再继续。不要改 main 或进入基础版。

## 另一台设备如何开始

新设备没有项目时，在项目父目录执行以下命令。已克隆时不要重复克隆。

```powershell
git clone --branch work/04-training https://github.com/18580473412ywq-dev/Low-Altitude_Training_Subsystem.git
Set-Location Low-Altitude_Training_Subsystem
```

已有项目先运行下列检查。确认远端指向上述仓库，远端名按实际情况替换。原设备使用 https-origin，普通克隆通常是 origin。

```powershell
git status --short
git log -5 --oneline
git branch -vv
git remote -v
git fetch origin
```

本地无该分支时用 `git switch --track origin/work/04-training`。已有时用 `git switch work/04-training`，确认上游后执行 `git pull --ff-only`。遇到未提交改动或分叉先保留现场，必要时另建工作树，不重置、不覆盖。切换后再次检查状态和最近五条提交，运行 `git log --oneline -- apps/04-training`，阅读 [AGENTS.md](../../AGENTS.md)、[README.md](../../README.md)、[模块交接](HANDOFF.md) 和本文。

仅在 04 目录工作，可读取现有 01 共用资源。原设备的 01、02 有尚未同步的改动，03 在独立分支开发。跨模块联调前协调最新版本，共享文件约定变更另行在根 README 记录。不要改动或推送 main、work/03-planning，不强推。新账号需具备仓库权限，认证走本机 Git 凭据管理，不在文档或聊天中传递密码、令牌。

## V0.2 的交付范围

1. 先启动 [原版页面](index.html)，检查结构编辑、气动参数、垂直模拟、JSON 往返及串并行批跑。保留这些功能，可将原参数化演示作为独立实验入口，不算第四架新增机型。
2. 获取下表三款真实源文件。优先验证两份 OpenVSP 工程能否读取、转换、拆分旋翼。记录工具版本、单位、坐标轴、尺寸、部件和旋转中心。把转换后的几何与官方参考图核对。若某个部件需重建，明确标注。无法转换时报告具体缺口，继续其他机型，禁止用占位物冒充原模型。
3. 复用离线 Three.js，选取适合本地 HTML 直接加载的资源封装。转换工具仅供开发使用。用户双击启动，无需服务、联网、登录、安装 OpenVSP 或 EXE。保留相邻的 01-scene/vendor 依赖。
4. 深色航空工程界面。顶部导航，左侧三机型选择，中央大幅三维视图，右侧名称、类型、来源和有依据的基础参数，底部视角复位及试转。模型有清晰材质、光照、阴影，切换时自动取景，保留真实尺度信息。支持旋转、平移、缩放、复位及旋翼启停。按部件组织模型，预留后续编辑能力。
5. 本轮不做完整部件编辑、风洞或跨系统改造。原有 Eve 留在 01 作为标准训练机。整个 V0.x 阶段只新增下列三架。

## 免登录模型清单

原设备已匿名获取并检查下列文件，未验证 NASA 模型转换、部件独立性或浏览器显示。此分支交接提交仅含文档，开发窗口自行取源。记录来源、作者、版本或提交、下载日期、许可、修改和转换方法。核实再分发条件后仅纳入运行必需资源。

| 编号与用途 | 来源及文件 | 处理要求 |
|---|---|---|
| UAV-01 Crazyflie 2，微型四旋翼 | [模型目录](https://github.com/google-deepmind/mujoco_menagerie/tree/main/bitcraze_crazyflie_2) · [cf2.xml](https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/main/bitcraze_crazyflie_2/cf2.xml) · [首个 OBJ](https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/main/bitcraze_crazyflie_2/assets/cf2_0.obj) | 同目录 cf2_0.obj 至 cf2_6.obj 共七个可视网格。按 XML 还原变换和材质，区分碰撞网格。保留 [MIT 许可及版权声明](https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/main/bitcraze_crazyflie_2/LICENSE)。不进入 01 载人操纵列表。 |
| EVT-01 NASA Quadrotor，载人四旋翼 | [官方 ZIP](https://www.nasa.gov/wp-content/uploads/2026/03/quadrotor-vsp.zip) | 读 README_Quadrotor_VSP.txt，优先 quadstiffrpm.vsp3 转速控制型，另有 quadcollflap.vsp3 总距控制型。 |
| EVT-02 NASA Lift + Cruise，载人复合翼 | [官方 ZIP](https://www.nasa.gov/wp-content/uploads/2026/03/liftpcruisevsp.zip) | 使用 liftpcruise.vsp3，保留机翼、升力旋翼与巡航推进器。使用主站直链，旧站链接可能要求登录。 |

[参考机型与图片](https://www.nasa.gov/reference/uam-refs/) · [NASA 使用指南](https://www.nasa.gov/nasa-brand-center/images-and-media/) · [OpenVSP](https://openvsp.org/)。注明 NASA 来源，检查第三方权利、标识和商业使用限制。公开下载不等同于取得任意再分发授权。若许可待核，先保留本地验证，说明分发缺口。

原设备记录的 ZIP SHA-256。若不同先核实官方版本变化。

- Quadrotor — `FDE6075E88C9706C7F46882A9FE9E05414C35929FE39218F61D72602B9FA0A4B`
- Lift + Cruise — `823F2AF6DA3E71F1C2AC21114131231FAB83890513BFB6875FFD29A43DB8B312`

## 验收与交接

在 apps/04-training 双击「启动训练.cmd」或 index.html。现有 `node test.cjs` 依赖 Edge 和 ../01-scene/node_modules/playwright-core。全新克隆可能缺少该目录，开发窗口自行准备本地测试依赖，记录可复现方法，不提交 node_modules。

- 断网启动，依次切换 UAV-01 → EVT-01 → EVT-02 → UAV-01。核对信息、大小、方向、材质、部件残留及控制台错误。逐架检查旋转、平移、缩放、复位，试转和停止，确认桨毂不偏移、机身不跟转。
- 回归 V0.1 的结构调整、阻力变化、异常输入、JSON 导出重载和串并行末值一致性。扩展自动化覆盖新增功能，提供三机型实测截图，未测、未通过、模拟部分分别列明。
- 每次在 HANDOFF.md 追加日期、状态、改动、运行与测试命令、实际结果、用户反馈、遗留问题和下一步。交付启动方式、演示步骤、截图、来源与限制、提交编号及远端核对结果。
- 每个可运行 Demo 和每轮评审修改分别提交，按 AGENTS.md 使用 `demo(scene): 简述`。逐文件暂存并审查差异，不提交凭据、私人数据、缓存、虚拟环境、构建产物或整套第三方仓库。推送前核对分支与远端，仅正常推送 work/04-training，核对远端提交。遇权限问题如实报告。
- 交付标记「待评审」。用户要求修改时先修改本轮 Demo。收到明确反馈再进入下一版本或基础版。

## 后续路线图（本轮不执行）

| 版本 | 交付重点 |
|---|---|
| V0.3 桨叶与动力组件 | 三维选中高亮与结构树联动。直叶、宽叶、窄叶、后掠桨替换，调整叶片数、直径、宽度、桨距和转速。单个、对称、全机同步及原厂恢复。 |
| V0.4 整机结构 | 机臂长度、粗细、支撑结构、涵道、保护罩、挂载、电池。复合翼另支持翼展、翼弦、翼型、翼尖及巡航推进器。爆炸视图与原厂叠加。 |
| V0.5 参数联动 | 显示质量、桨盘面积、推重比、迎风面积、阻力、功率与续航的原值、新值、差值和百分比。检查干涉、重心与动力不足，危险设计可存草稿，禁止试飞。区分几何计算、经验估算、手填和外部求解值。 |
| V0.6 虚拟风洞 | Three.js 白雾粒子、绕流、尾流、下洗、流线、受力箭头，调节风速、风向、迎角、烟雾浓度，双机同条件观察。明确标注近似流场。后续评估 OpenVSP、VSPAERO、OpenFOAM，未经求解不宣称 CFD 精度。 |
| V0.7 性能验证 | 静推、悬停、爬升、风阻、侧风及续航实验。原厂与改装同条件曲线对比，保存结果。 |
| V0.8 跨系统 | 统一机型编号、版本、结构、动力和验证记录，以 JSON 或本地文件包流转。两款通过验证的载人机型仅进 01 自由飞行，体现爬升、加速度、速度、惯性和风响应。正式训练强制恢复原 Eve 外观及标准参数，阻止外部替换，回归评分。三款均供 02 传感器适配、03 机队规划。 |
| V0.9 批量优化 | 扫描结构和动力组合、过滤冲突、并行仿真、排名和应用方案。区分单机 Worker 和多节点集群，报告实测吞吐。 |
