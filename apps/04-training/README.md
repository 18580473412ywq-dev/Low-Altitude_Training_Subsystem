# 04 集群加速训练

双击 [启动训练.cmd](启动训练.cmd) 或用 Edge 打开 [index.html](index.html)。请保留相邻的 01-scene、02-sensors 和 03-planning 目录及原有资源。演示离线运行，无需服务、登录或 Node。模型来源与许可见 [SOURCES](SOURCES.md)，测试图证见 [HANDOFF](HANDOFF.md)。

## 一分钟演示

1. 在机型库点 UAV-01，打开动力组件，选全机，输入桨径 51 mm。检查近看时叶片跟随输入变化，Esc 退回。整机结构可选电池和保护罩。
2. 打开设计指标，对照七项原厂值、现值和差值。将动力改成 0% 可演示禁飞，草稿依然可存。恢复 100%，去风洞切换双机，用同一风速、方向和迎角观察雾迹与下洗。
3. 批量优化选择标准扫描和续航优先，点扫描并校验。在排名表点应用，查看机型库底栏的质量和推重比。底栏可撤销，批量优化页可恢复原厂并保留风况。
4. 性能验证运行六项。点爬升，鼠标移到曲线上查看同一时刻的高度差。改装或改变工况后需重跑，系统接入可导出最新验证。原 [V0.1 参数实验](experiment.html) 独立保留。

## 批量优化的读数

用当前桨叶、挂载和风况，离散扫描臂长、粗细、增配电池和可用动力。组合先过几何限位和初检，有效组再按 0.05 s 积分 15 s 满推爬升。排名可选长续航、低功率、高爬升。相同结构和电池只列一组，同分优先推重比和净距。当前恒定功率模型里动力只控制可用推力，续航同分时常选动力上限，不能据此推断电机效率。采样最优不代表实际最优。

一次点击分别以 1 个 Worker 和 2–4 个本机 Worker 运行同一网格。表内耗时含启动、计算与传输，逐行核对排除原因和每一项数值后排序。吞吐按含排除项的总组数除以各轮秒数，加速比取串行耗时除以并行耗时。短任务可能变慢。未接入多节点集群。风洞为教学近似流场，六项实验和优化均未经过 CFD 或实机校准。

## 三个接收页

在机型库选机和改装，打开设计指标检查工况，点性能验证 → 运行六项实验 → 系统接入 → 导出验证 JSON。打开对应接收页，点“接收 JSON”、按 O 或拖入文件。修改参数需重新验证。演示数据仅供本地教学。

- [01 自由飞行与训练](flight.html) 使用 01 的场景、Eve 和控制器。仅在自由模式接收两款 EVT。可用 P、M、等待旋翼就绪、T、等悬停后按 N、抵达 H02 停稳后按 L。手动用 W/S、Z/X、E/Q、A/D，H 悬停。水平限速按巡航基准、推重比、迎风阻力和尾推修正，手动爬升取决于推力余度，加速度随质量和臂长平方修正。风加速度按阻力除以质量估算，手动和悬停时积分一阶风响应，时间常数 2 s。自动航段视为完全补偿。自动起降沿用原控制器保护。切换模式重置飞机，正式训练只用标准 Eve 和常规档。01 无独立评分，04 接入页新增顺序评分，离地升至 11.95 m 加 30，抵达 H02 半径 14 m 内且高度 ≤35 m、速度 ≤2 m/s 加 40，H02 落地停桨加 30。
- [02 感知](sensor.html) 复用 02 的 sensor.js、optics.js。同一画面分屏，调天气和亮度后清除效果验证。舱外随机型取景，第一视角按机型调整相机位置、俯角、视场。UAV 无座舱，EVT 共用原示意座舱，安装位未经实机标定。
- [03 规划](planning.html) 复用本分支 03 V0.1 的 plan.js、地图、航点和时钟。在 F02 及之后选机位，可逐架导入。保留 F01 Eve。先指定手动航点再自动分配，其余按预计完成时间贪心分配，超续航禁启。按航段距离、速度和爬升时间较大值推进。未接入机位沿用 50 m/s，不限续航。无避障、返航电量或多机冲突解算。

## 文件约定

沿用根 README 的 UTF-8 JSON。schema_version 为 1.0，验证文件标明 model_version 为 04-3f3912f（机模基线），旧版无此字段时按同一基线复算，module 为 04-design（草稿）或 04-trials（验证），scenario_id 为机型，seed 为 404，parameters 含 id、frame、requested、rotors、inputs。长度和厚度等按原型百分数，桨径、弦宽和延伸量用 mm，角度用度，风速 m/s，载荷 kg。接收时按本地资产重建实际几何，校验请求值限位、逐叶参数范围及原厂和当前初检。validation.method 为 04-lumped-1，datasets 含六组原厂和当前样点与单位。实验横轴各自注明物理量和单位，未交换地图坐标或仿真时钟。重算一致表示本地教学模型可复现，不能证明文件签发身份或适航。

接入仅在 04 下的三个入口生效。原模块入口、公共文件与分支保持不变。依赖的 01、02 目录与 work/03-planning 的 8b1cf9b 相同，03 脚本最后修改为 34a5e81，另通过本地临时组合验证 8b1cf9b 的巡检脚本，未集成应急中心。

## 本地回归

在本目录使用 Node、playwright-core 和已安装的 Microsoft Edge。测试按 file:// 打开页面并禁用网络。以下命令只用于开发回归。

```powershell
node test-source.cjs
node test-blades.cjs
node test.cjs
node test-lab.cjs
```

最后一条也可指定版本号，例如 `node test-lab.cjs 5 7 9`。复核新版 03 巡检时，在同一目录用以下命令将该提交的脚本写到忽略目录，随后在临时页引用。需要本地已有该提交。

```powershell
New-Item -ItemType Directory -Force outputs | Out-Null
git show 8b1cf9b:apps/03-planning/plan.js | Set-Content -Encoding utf8NoBOM outputs/plan-8b.js
$previousReceiver=$env:TRAINING_RECEIVER
$previousPatrol=$env:PATROL_8B
$env:TRAINING_RECEIVER='planning'
$env:PATROL_8B='1'
try { node test-lab.cjs 8 } finally {
    $env:TRAINING_RECEIVER=$previousReceiver
    $env:PATROL_8B=$previousPatrol
}
```
