# 03 调度员训练 · 开发交接

当前版本为 [V0.7 综合任务与训练评估 Demo](docs/V0.7.md)，待评审。双击本目录 [启动规划.cmd](启动规划.cmd) 或 [启动应急.cmd](启动应急.cmd)，在两级训练中心左侧选模块、右侧选层级，点击「接受任务」。选「07 综合值班 → 进阶训练」可体验火情侦察、反向支援与断点接巡。详见 [最新交接](HANDOFF.md) 和 [累计路线图](docs/ROADMAP.md)。

## 获取与运行

首次在项目父目录执行以下命令。

```powershell
git clone --branch work/03-planning https://github.com/18580473412ywq-dev/Low-Altitude_Training_Subsystem.git
Set-Location Low-Altitude_Training_Subsystem
```

已有仓库先核对工作树及改动。在对应的干净工作树中执行以下命令，如分叉请先保留现场。

```powershell
git status -sb
git log -5 --oneline
git switch work/03-planning
git pull --ff-only origin work/03-planning
```

运行只需支持 WebGL 的浏览器和同分支相邻的 `apps/01-scene` 离线资源。无需服务器、网络或另拉 01 分支。修改前读根目录 AGENTS.md、README.md、本模块 HANDOFF.md 最新记录、路线图和对应版本演示。旧版交接包和增量补丁仅适用于其注明的历史基点。

- [01 协同巡检](index.html) 可选 5 机或 10 机，02 应急派遣保留基础派遣和续航约束。
- [03 多任务](docs/V0.3.md)、[04 任务恢复](docs/V0.4.md)、[05 起降排序](docs/V0.5.md)、[06 街区通行](docs/V0.6.md)、[07 综合值班](docs/V0.7.md) 均保留三层训练。当前页面内记忆选关与考核题号，重试清空本局记录。
- 仅修改 apps/03-planning。每轮评审修改和新 Demo 分别提交，按 AGENTS.md 追加交接。交付后等用户反馈。

## 串行回归

以下从仓库根目录用 PowerShell 7.7 执行。测试才需要 Node.js、Edge 和 playwright-core。首次若缺少依赖，可用 `npm.cmd install --prefix apps/01-scene --no-save --no-package-lock playwright-core@1.56.1` 安装到本地忽略目录。测试默认不加 `--shots`，巡检另用临时目录。需要新评审图时将 `PLAN03_SHOTS` 指向新建的空目录。

```powershell
$dir = 'apps/03-planning/emergency'
node "$dir/test-duty.cjs"
node "$dir/test-duty-ui.cjs" --realtime
node "$dir/test-corridor.cjs"
node "$dir/test-corridor-ui.cjs" --realtime
node "$dir/test-center.cjs"
node "$dir/test.cjs"
node "$dir/test-dispatch.cjs"
node "$dir/test-dual.cjs"
node "$dir/test-levels.cjs"
node "$dir/test-recovery.cjs"
node "$dir/test-recovery-ui.cjs" --realtime
node "$dir/test-slots.cjs"
node "$dir/test-slots-ui.cjs" --realtime
$entry = (Resolve-Path -LiteralPath 'apps/03-planning/test.cjs').Path
$temporary = [System.IO.Directory]::CreateTempSubdirectory('planning03-check-')
Push-Location -LiteralPath $temporary.FullName
try { node $entry } finally { Pop-Location }
```

## 04 联动版 · 协同巡检

本段只适用于 work/04-training。直接打开 [index.html](index.html)，选择 F02 或后续机位，点「载入机型」选择 04 的验证 JSON。也可在 04 运行六项验证后「应用到 03」，连续发送不同设计至同一巡检窗口。选择机位后点地图上的「跟随」，检查改装外形。选择「自动分配任务」再「开始」。任务锁定后请先重置再换机。超续航时改派航点或卸载。标准机不限制续航，地图机模按显示需要放大。
