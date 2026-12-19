# 01 低空通用场景子系统

> 这个窗口负责低空通用场景子系统。请先读根目录 AGENTS.md、README.md 和 apps/01-scene/HANDOFF.md，检查 Git 和当前进度。首次只做可独立运行的 Windows 简易 Demo，测试并记录后提交，交给我评审。若已有 Demo，按最新评审状态续做，等我确认后再开发基础版。

## Demo 评审

Windows 离线运行，Three.js 本地打包，原创简易三维滨海地图。跑道、楼群、道路、岸线、水面、绿地和远山形成清楚的方位参照。默认从空中看向城区，首屏展示景观。提供可操控的简化飞行与复位，无需真实飞控。

演示时提供复位按钮，清楚标注模拟数据和简化效果。给出一分钟内可操作的演示步骤。

参考本地 local-references/01.png 至 06.png。图 1 的半透明天气窗用蓝色选中项、白字和滑杆，支持确定、取消并恢复。图 2、3 提取少量高度、速度、航向仪表。图 4 参考前视视角。图 5、6 用青色任务点与红色越界警告，距离随位置更新，返回自动解除。仪表和座舱可简化，图片中的重复占位内容无需照搬。

参考 [Cayley](https://threejs.cc/item/cayley-threejs/) 的训练条件和 [深圳城市探索](https://threejs.cc/item/gta-shenzhen-threejs/) 的道路、街区和昼夜氛围。无需复刻真实深圳。建议一分钟演示如下。

1. 空中开始，看到跑道、任务点和距离。切换跑道起点，再回到空中。
2. 打开训练条件，选晴、雨、雪或雾，调整能见度和时刻，观察光照、远景和粒子。取消可还原，确认后保持。
3. 飞向目标，观察距离变化。提供快速到达边界附近的方式，实际穿越边界触发告警，返回解除。复位恢复初始状态。

评审时确认场景精度、天气效果和操作流程。记录实测与截图，注明未覆盖的原始技术指标。

## 通过后

保存并重新打开场景配置，恢复天气和视图。

验收方法为用全新进程载入文件，核对天气、能见度和坐标。

首周暂缓真实 GIS、双精度大世界和气象物理。

## 交接记录

2026-12-17 · 用户确认用于项目验收，首版接受简易三维，替代二维计划。上面列出的起点、地貌和告警交互是从参考资料提炼的建议。尚未实现或测试，下一步只做 Demo。

### 2026-12-17 · Demo 待评审

- 完成原创海湾机场、前视飞行、三处起点、仪表和任务距离、四种天气与时刻预览、自动飞行和返回、实际越界告警及复位。评审步骤、实测和五张截图见 [README](README.md)。
- 本目录运行 .\启动场景.cmd 已打开 Windows Edge 对应窗口。开发测试执行 npm.cmd install --prefix . --no-save playwright-core@1.56.1 和 node test.cjs，最终离线回归输出 PASS，无页面异常，有 Three.js 经典脚本弃用提示。已检查日景、跑道、雪景、夜景和边界截图。分发为本地离线 ZIP，未封装 exe。
- 用户已确认验收用途及简易三维方向，本次成品尚无评审反馈。简化位移无碰撞检测，天气和仪表为模拟。GIS、双精度、气象物理、真实飞控和跨设备性能未验证。
- 下一步请评审地图精度、天气效果、操作流程。按反馈先修 Demo，明确通过后再做配置保存与重开。

### 2026-12-17 · 双视角 Demo 待评审

- 用户要求增加 eVTOL 带显示屏的舱内视角和舱外第三人称视角。新增固定前视座舱、实时飞行仪表与导航双屏、原创三维四旋翼模型和跟随镜头。位置与镜头分离，切换保留自动飞行、任务距离、天气和告警。操作及截图见 [README](README.md)。
- 本目录运行 .\启动场景.cmd，默认舱内，点击左上角或按 V 切换。舱外拖动环绕、滚轮缩放、双击回正。运行 node test.cjs，Edge 离线测试输出 PASS，无页面异常，Three.js 经典脚本仍打印弃用提示。覆盖按钮和按键切换、双屏图像变化、飞行中切换、环绕缩放回正、跑道起点、天气与昼夜、越界返回和复位。
- 当前为简化座舱，采用矢量窗框和动态双屏，旋钮无操作功能。机型外观和姿态为模拟，尚无碰撞或真实飞控。双视角改动未收到评审反馈。下一步确认机型外观、双屏可读性和跟随距离，待明确通过后再进入基础版。

### 2026-12-17 · 操纵、垂直起降与飞行员视野修改，Demo 待评审

- 用户肯定双视角方向，要求细化操纵与实体按键，改为直升机式起降点，修正固定仪表及过大仰俯范围，细化机型和城市。仍按 Demo 评审修改处理。
- 新增惯性和悬停、横移与精调、地面启停联锁、自动对中着陆及中止、H01 和 H02。仪表和十个可点按键置于三维机舱，转头独立于机身。原有 canopy.svg 资源不再加载。直接优化原创机模、机库、塔台、街区和滨海道路，未引入外部模型。
- 模块内运行 .\启动场景.cmd 已核对 Edge 窗口。测试依赖及一分钟演示见 [README](README.md)。node test.cjs 在离线 Edge 输出 PASS，覆盖视角、按键、飞行、H01 至 H02 航程、降落中止、天气和越界返回。之后将到达提示与 35 m 降落上限对齐，重打本地 dist/01-scene-demo.zip。解压至模块下 node_modules/pad-check 后执行 node test-limits.cjs node_modules/pad-check，通过 1280×720 十键命中、速度/高度/半径联锁、边缘对中、空中进近和低空复飞。Three.js 经典脚本有弃用提示。
- 操纵规则和视角限位仅为 Demo 设计，未按实机校准。无建筑避障、碰撞和外接手柄支持。新版尚无用户反馈，下一步请评审手感、落坪流程、座舱视野与模型精度，未通过前不进入基础版。

### 2026-12-17 · 座舱封边、巡图档位与资源调研，Demo 待评审

- 用户反馈左右转到极限会看到舱壁下方的外景，巡图耗时过长，并希望查找开放的飞行器和建筑资源。保持水平左右各 65° 和既有俯仰范围，补齐侧壁、门槛、前围、地板及后舱隔板。增加 1 常规、2 快速、3 巡图和对应按钮，保留 G 手动精调，N / R 巡航和制动按档位调整。
- 本目录双击 启动场景.cmd 或打开 index.html，空中按 3 后按住 W。node test.cjs 离线 Edge 回归输出 PASS。重打 dist/01-scene-demo.zip 后，node test-limits.cjs node_modules/tour-check 通过十键和降落联锁，node test-tour.cjs node_modules/tour-check 输出 PASS。检查左右极限截图，向下、后侧和顶部共 11217 个采样方向均命中舱内几何体。三档从静止直飞 1 km 分别耗时约 32.3、13.5、7.1 模拟秒。真实耗时受帧率影响。
- [开放模型清单](ASSETS.md)收录 VTOL 外观、概念构型及城市组件。只核对公开资料，未下载或替换模型。候选的实际分件、可下载格式和随包许可有待导入前核实。高速浏览仍无避障。新版待用户评审视野、档位和模型选择，不进入基础版。

### 2026-12-17 · 离线机模预览待评审，指定模型及地图待接入

- 用户选定 EveAir 的 EVETOL DESIGN 2022 和 Kin 的深圳全图。用户将在 Edge 登录，由开发方下载机模，另由用户提供可用的深圳原项目地图源文件。来源与许可记录在 [ASSETS.md](ASSETS.md)。
- 本目录双击 启动场景.cmd，按 O 选择单文件 GLB 或拖入场景，按 Shift + O 还原。新增同版 Three.js GLTFLoader 本地脚本和独立机身加载逻辑，读取内嵌贴图、适配接地高度、加载失败保留上一机型。仅本次页面有效，保留座舱和飞行状态。
- 将本地 dist/01-scene-demo.zip 解压至本目录 node_modules/exterior-check 后，分别执行 node test-model.cjs node_modules/exterior-check、node test-limits.cjs node_modules/exterior-check、node test-tour.cjs node_modules/exterior-check，再复制 test.cjs 到解压目录并在其中运行 node test.cjs。Edge 离线测试均通过，覆盖带内嵌贴图的测试模型、接地、文件选择、异常保留与还原、视野封闭、档位、双视角、起降与联锁、天气、越界返回。
- 当前仍为原创演示机与模拟海湾。Sketchfab 下载需要登录，尚未拿到机模和地图，未验证指定资产的性能。通用预览按 12 m 水平最大尺寸适配，不驱动外部模型旋翼。下一步在登录后下载校准机模、检查旋翼分件，在收到地图包后核对坐标和资源依赖并按原图接入。预览功能尚无用户评审反馈，继续限于 Demo。

### 2026-12-17 · Eve 舱外机模已接入，Demo 待评审

- 用户确认 Edge 已登录并要求继续。已通过 Sketchfab 的下载入口获取 EveAir 的 EVETOL DESIGN 2022，选择 2K GLB。原文件和下载页均标注 CC BY 4.0，署名、来源和改动见 [ASSETS.md](ASSETS.md) 及训练条件弹窗。未保存任何登录信息。
- 新增离线资源 assets/eve.js 和可复现分件脚本 prepare-eve.py。原文件没有动画，按几何连接关系拆出八组升力旋翼、两组推进桨，设置轴心并联动电机和前飞速度。按模型单位作为米适配，校正方向和滑橇接地，调整材质、航行灯、着陆灯及舱外近距离构图。沿用现有双屏座舱与控制逻辑。临时导入其他 GLB 后按 Shift + O 恢复 Eve。
- 本目录双击 启动场景.cmd，按 V、拖动环绕并用滚轮拉近查看[机模](review/eve.jpg)。选 H01，依次按 P、B、M，待起飞后按 T，按 N 前往 H02，悬停后按 L 降落。开发复现命令见 ASSETS.md，已核对重复转换的资源摘要一致。
- 本目录执行 node test-model.cjs 和 node test.cjs，离线 Edge 均输出 PASS。新截图覆盖环绕、地面、着陆、夜景等。已将含 assets 目录的 dist/01-scene-demo.zip 解压至 node_modules/eve-check，再运行 node test-model.cjs node_modules/eve-check、node test-limits.cjs node_modules/eve-check 和 node test-tour.cjs node_modules/eve-check，均通过。检查到机身贴图宽 2048，固定翼展约 11.41 m，接地最低点 0.60 m。覆盖十组桨、灯光、模型恢复、视野封闭、三档速度、起降及联锁，Three.js 经典脚本仍有弃用提示。
- 模拟旋翼转速、操纵和内饰均未按 Eve 实机标定。深圳原项目地图源文件尚未收到，当前保留海湾。下一步待用户评审 Eve 外观，并在用户提供地图后按原图接入。未进入基础版。

### 2026-12-17 · 深圳地图数据可行性抽样，方案待评审

- 用户未找到原项目源文件，询问通过 Blosm、OSM 独立生成和逆向原图的可行性。已用 [Geofabrik 广东数据](https://download.geofabrik.de/asia/china/guangdong.html) 2026-12-16 快照独立抽样，未访问原游戏资源文件。保留现有 01 飞行 Demo，未更换场景。
- 按首节点落入 OSM 深圳市边界关系 3464353 统计带 building 且值非 no 的闭合 way，82,740 个轮廓中 16,577 个带 height 或 building:levels。此口径未合并多边形关系，不能等同真实栋数。三个约 3 km 见方的窗口中心经纬度依次为深圳湾北岸 (113.9415, 22.5175)、南山科技园 (113.9415, 22.5445)、福田中心 (114.0555, 22.5365)，半宽 0.0145°、半高 0.0135°。对应高度或层数标注率分别为 495/730、448/886、396/1753。
- 本机临时分析命令为 python node_modules/full-sz.py、python node_modules/sample-geom.py、node node_modules/sample-build.cjs。脚本及数据只在本地，未入库。打开根目录 dist/shenzhen-sample.html 查看独立样例。离线 Edge 通过片区切换、俯视、回正、拖动与缩放检查。数据 © OpenStreetMap contributors，[ODbL](https://www.openstreetmap.org/copyright)。每层 3.2 m 和缺失高度的用途估值仅供演示，不用于净空判断。
- 建议先用深圳湾北岸验证 Three.js 分块渲染与起降点，再向南山和福田扩展。未实测全城性能，未收到选型反馈，尚未接入飞行 Demo。

### 2026-12-17 · 深圳全城轻量版 Demo 待评审

- 用户在三片区数据评估后要求开始制作。仅更新 01 Demo，默认进入深圳湾，保留起点菜单里的原海湾。未使用原游戏资产。使用本地广东 OSM 快照和 Mapzen 地形，按 2 km 分块生成地表、楼群、路网、湖泊、树木和夜间灯光。保留 82,252 个建筑轮廓，单独近似春笋、平安金融中心、京基 100、地王大厦。来源、许可、提取范围与复现见 ASSETS.md。
- 双击 启动场景.cmd，按 V 看舱外，J 打开全图，自选起点或选福田等预设。3 巡图、W 前进、R 返航。选 H01，P、B、M 后等待，按 T 起飞，N 前往 H02，悬停后 L 着陆。截图和操作见 README.md。H01、H02 为深圳湾模拟水上平台，间距 750 m。
- 本机执行 python prepare-city.py node_modules 生成离线资源。早期 Edge 测试发现生成大量贴图后 WebGL 上下文丢失，调整 Canvas 绘制方式后连续切区通过。node test-city.cjs 在离线 Edge 通过 14 个预设、自选地图点、昼夜和降雨、Eve 切换、边界返回、H01 至 H02 降落、超过 5.4 km 的跨区巡图及返航、海湾切换。长航段用固定物理步长加速复测。海湾副本内 node test.cjs 输出 PASS。
- 重打 dist/01-scene-demo.zip 并解压至本目录 node_modules/sz-final。分别执行 node test-city.cjs node_modules/sz-final、node test-model.cjs node_modules/sz-final、node test-limits.cjs node_modules/sz-final，在 node_modules/sz-bay-check 执行 node ../../test-tour.cjs ../sz-final，均通过。另校验包内 2865 个非空矢量区块的记录边界。没有逐街区比对或低端设备帧率测试。
- 本版为全域简化展示，地形平滑、楼高缺失处估算，部分地物稀疏。道路车辆为静态示意，未实现楼体碰撞、自动避障和真实飞控。未收到本版评审反馈，下一步评审深圳湾、福田和罗湖的辨识度、切区流畅度与巡图操作，再按反馈修改 Demo。

### 2026-12-18 · 全场景实时光影 Demo 待评审

- 用户提供深圳湾舱内、舱外两张参考图，希望给整个场景打光。本轮在 01 Demo 中实现可随视角、时刻、天气改变的光影。深圳和原海湾共用天空云层、方向光与环境补光。深圳近处的建筑和树木投射动态阴影，替换固定阴影贴图。水面用镜像相机、波纹和太阳反光，悬停时复用倒影。调整了玻璃建筑、树冠和夜间窗灯，Eve 机漆和舷窗增加高光，舱内窗框及仪表台采用机身坐标系光照，屏幕与按键文字独立显示。
- 双击 启动场景.cmd，已有页面刷新。默认晴天 14:00，V 切换，拖动环绕或转头，C 回正。在训练条件对比上午 9 时、正午、17:45 和 21 时，试切雨天后取消。截图见 review/sz-pilot.jpg、sz-sun.jpg、sz-sunset.jpg、sz-night.jpg。机头侧面图为起点向西约 330 m、高度 242 m、航向 074° 的测试取景，保留原启动位置和尾随视角。
- 本机离线 Edge 运行 node test-city.cjs，检查阴影贴图、转头光源方向不变、早晚换向、夜间灯光和取消雨天预览。初次切区断言早于新一帧建立加载队列，补充等待新帧后，14 个预设、落点自选、跨区巡航、边界、返航、降落及切图通过。node test.cjs 通过原海湾飞行流程，node test-tour.cjs 通过 11217 个座舱遮挡采样及三档速度与航线检查。
- 用 Compress-Archive 重打根目录 dist/01-scene-demo.zip，Expand-Archive 解压至 node_modules/light-check。包内 44 个文件与本地逐一比对 SHA-256 一致。node test-city.cjs node_modules/light-check、node test-model.cjs node_modules/light-check、node test-limits.cjs node_modules/light-check 均通过。
- 太阳轨迹和亮度按参考图调整，未按真实日照标定。倒影使用海平面近似和降采样，未包含机身，高处水面、贴岸时可能有偏差。阴影集中于周边，未测低端设备帧率。尚未收到本轮反馈，下一步请评审默认暖光强度、舱内可读性与巡航流畅度，继续停留在 Demo 阶段。

### 2026-12-19 · 共用深圳场景接口，Demo 待评审

- 按用户要求支持 02 独立离线复用，city.load(src) 分离地图读取与 01 界面初始化，world.js 提供 resizeScene(width, height)。保留 01 原路径、默认全屏及飞行入口。双击 启动场景.cmd。
- 以 2dd3cc1 的临时副本运行 node test-city.cjs 通过。修改后将 01 目录的 *.js、*.cjs、index.html、canopy.svg、vendor 和 assets 复制至 node_modules/sensor-regression，新建 review，在该副本依次执行 node test.cjs、node test-tour.cjs、node test-model.cjs、node test-limits.cjs、node test-city.cjs。离线 Edge 均退出 0，海湾流程、11217 个座舱采样、三档速度、Eve 与 GLB、操纵限制和深圳 14 个预设、返航、降落及切换均通过。02 目录 node test-sensors.cjs 通过。未覆盖低配性能。
- 未收到本轮评审反馈。下一步等待两个入口的评审意见，继续保留 Demo。
