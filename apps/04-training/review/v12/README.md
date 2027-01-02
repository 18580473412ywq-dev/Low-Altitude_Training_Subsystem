# V0.12 复核记录

双击 [启动训练.cmd](../../启动训练.cmd) 或用 Edge 打开 [04](../../index.html)。页面与素材均在本地。浏览器配置、原始缓存和临时组合目录不参与交付。

## 风洞改动

对照[改前画面](mist-before.png)与[改后画面](mist-after.png)，或播放[改前短录屏](mist-before.webm)和[改后短录屏](mist-after.webm)。两段依次为迎风低雾、迎风高雾、侧风高雾、侧风低雾。短片由离线 Edge 窗口连续截图按时间戳编码，约 6.3 秒，1440×860，实解码检查通过。视频采集帧率与下面的独立渲染测速无关。

| 机型 | 0° / 25% | 0° / 90% | 90° / 25% | 90° / 90% | 静风下洗 |
|---|---|---|---|---|---|
| UAV-01 | [正低](mist-UAV-01-0-25.png) | [正高](mist-UAV-01-0-90.png) | [侧低](mist-UAV-01-90-25.png) | [侧高](mist-UAV-01-90-90.png) | [静风](mist-UAV-01-still.png) |
| EVT-01 | [正低](mist-EVT-01-0-25.png) | [正高](mist-EVT-01-0-90.png) | [侧低](mist-EVT-01-90-25.png) | [侧高](mist-EVT-01-90-90.png) | [静风](mist-EVT-01-still.png) |
| EVT-02 | [正低](mist-EVT-02-0-25.png) | [正高](mist-EVT-02-0-90.png) | [侧低](mist-EVT-02-90-25.png) | [侧高](mist-EVT-02-90-90.png) | [静风](mist-EVT-02-still.png) |

上述三组定格在同一仿真时刻，风速 9 m/s，迎角 0°，额外测试 ±25° 迎角。右侧改装采用 110% 动力及臂长，斜撑，升力桨直径依次 50、9950、2850 mm，复合翼翼展 115%。[小屏画面](mist-layout-960.png)可查看同一相机下的原厂、当前与控制区。水平输运在静风时停下，关闭动力后对应下洗也停止。机身绕流沿近似包围盒分开，尾迹沿来流渐扩。对 10 条来流中心线各取 73 点，受测方向未发现采样点进入机身包围盒。未检验每一条烟带边沿与所有三角面。尾推射流按原轴，教学示意，不作 CFD 或实机性能依据。

## 双机性能

Windows 本地离线 Edge 159.0.4402.78，Intel Iris Xe，1440×860 窗口，测速时两版均固定 960×540 WebGL 画布。EVT-02，原厂对照翼展 115%、臂长 110%、斜撑、动力 110% 的改装，保持原桨。来流 9 m/s、0°、迎角 0°、浓度 64%。每版预热后各 3 轮，每轮约 5 秒，先测后录。

| 实测 | 改前 | 改后 |
|---|---:|---:|
| 三轮帧率 FPS | 134.29 / 131.69 / 131.84 | 134.23 / 131.08 / 132.37 |
| 帧率中位数 FPS | 131.84 | 132.37 |
| 三轮 P95 帧间隔的中位数 ms | 8.1 | 8.0 |
| 最长帧间隔 ms | 24.3 | 27.5 |
| 超过 50 ms 的帧数 | 0 | 0 |
| 原厂 / 改装阻力 N | 149.6313 / 171.3278385 | 149.6313 / 171.3278385 |

[改前逐轮数据](mist-before.json)和[改后逐轮数据](mist-after.json)包含硬件、环境和参数。本次中位帧率接近，最长帧时间有所增加。记录为自动化浏览器渲染次数，不能推断显示器刷新率或其他设备表现。

在 04 目录使用 PowerShell 7 复测，依赖同仓库的 V0.11 历史及本地 Edge 和 playwright-core。

```powershell
New-Item -ItemType Directory -Force outputs | Out-Null
git show 4e936bd:apps/04-training/wind.js | Set-Content -Encoding utf8NoBOM outputs/wind-before.js
node test-mist-perf.cjs before 3 record
node test-mist-perf.cjs after 3 record
node test-lab.cjs mist layout
```

## 七页布局

同一分支从 402a674 到 V0.12 的原厂 UAV 布局对照。另见 [V0.11 长名称与异常状态](../v11/)、[载荷变化下的曲线读数](v07-cursor.png)和[小窗精细扫描](v09-optimized-small.png)。实测 960×540、1024×600、1280×720、1366×768、1440×860、1920×1080。控件真实点击、焦点和读数在相应专项中检查。

| 页面 | 960×540 | 1440×860 |
|---|---|---|
| 机型库 | [前](before/fleet-960.png) / [后](after/fleet-960.png) | [前](before/fleet-1440.png) / [后](after/fleet-1440.png) |
| 参数实验 | [前](before/experiment-960.png) / [后](after/experiment-960.png) | [前](before/experiment-1440.png) / [后](after/experiment-1440.png) |
| 设计指标 | [前](before/metrics-960.png) / [后](after/metrics-960.png) | [前](before/metrics-1440.png) / [后](after/metrics-1440.png) |
| 风洞 | [前](before/wind-960.png) / [后](after/wind-960.png) | [前](before/wind-1440.png) / [后](after/wind-1440.png) |
| 性能验证 | [前](before/tests-960.png) / [后](after/tests-960.png) | [前](before/tests-1440.png) / [后](after/tests-1440.png) |
| 系统接入 | [前](before/handoff-960.png) / [后](after/handoff-960.png) | [前](before/handoff-1440.png) / [后](after/handoff-1440.png) |
| 批量优化 | [前](before/scan-960.png) / [后](after/scan-960.png) | [前](before/scan-1440.png) / [后](after/scan-1440.png) |

### 窗口缩放与键盘

附加检查在 Edge 内把页面主体设为 110% 的 CSS 缩放。旧样式在 960×540 时产生 54 px 整页纵向溢出，1366×768 时为 77 px。改为根元素确定视口高度，主体按可用高度铺满。连续改变窗口时保留焦点还发现实验批跑按钮下沿被底栏挡住，已收紧中等高度下的组间距。两种窗口七页分别聚焦主操作，整页横纵溢出均为零，焦点及按钮中心命中均通过。极小窗口侧栏可内部滚动。此项是 CSS 缩放测试，未遍历 Windows 系统缩放比例。

### 数值与联动

- [03 巡检机队](../phase3/mixed-small.png)连续接收三个不同改装包，载荷全程固定。保留手动 P2 后重派，15 个航点在 57.53 模拟秒完成。超时检查见[续航不足](../phase3/range.png)。
- [02 同包再导入](../jan2/repeat-UAV-01.png)保留传感器装配。[01 飞行参数](../jan2/p2-EVT-02-parameters.png)供常规档对照。进入正式课程时切回标准 Eve。
- 运行六项验证后，在 960×540 逐个键盘切到六个标签并读取第 61 个样点。运行按钮纵坐标保持不变，改变工况及更换方案后验证须重算。批量优化中串并行逐行一致才开放「应用」。用例中 13,923 组有 11,107 组可用，76,725 组有 53,266 组可用。模拟与排名均用本机 Worker，吞吐随负载变化。
