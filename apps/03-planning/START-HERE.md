# 03 调度员训练开发交接

已完成 V0.4 评审修订，[V0.5 集中起降排序](docs/V0.5.md) 三层 Demo 待评审。双击「启动规划.cmd」，简报选「05 集中起降排序」，核对共享起降位 H 的使用、00:20 重排和两个决策点的考核主动选机。见 [最新交接](HANDOFF.md) 和 V0.5 一分钟演示。V0.6 以后仍为规划。下文保留首轮开发依据。

## 取得代码

若收到开发交接 ZIP，先完整解压，在 bundle 所在目录用 PowerShell 执行以下命令。该方式保留所有本地提交，无需叠加补丁。

```powershell
git clone --branch work/03-planning .\03-planning.bundle 03-planning-work
Set-Location .\03-planning-work
git status -sb
git log -7 --oneline
```

用 bundle 克隆时 origin 默认指向本地文件。需同步 GitHub 时按包内说明设置地址，再 fetch 对比历史。只有评审 ZIP 时可完整解压后点「启动评审.cmd」离线体验。若选用 GitHub 源码和补丁，在空目录执行以下命令。

```powershell
git clone --branch work/03-planning https://github.com/18580473412ywq-dev/Low-Altitude_Training_Subsystem.git
Set-Location Low-Altitude_Training_Subsystem
```

已有旧版时先检查 git status --short。工作区干净且 origin 指向上述仓库时执行以下命令。有本地改动或分支分叉时请另选空目录克隆，保留原工作。

```powershell
git fetch origin
git switch work/03-planning
git pull --ff-only origin work/03-planning
```

读根目录 AGENTS.md、README.md、本目录 [HANDOFF.md](HANDOFF.md) 最新记录、[路线图](docs/ROADMAP.md)、[V0.3 演示](docs/V0.3.md)、[V0.4 演示](docs/V0.4.md) 和 [V0.5 演示](docs/V0.5.md)。运行 git status --short、git log -7 --oneline、git log --oneline -- apps/03-planning。远端若仍在 dcb4013，请在干净的对应基点用 git am 应用本版完整补丁。已有 035928d 时只应用本轮增量补丁。其他基点建议用开发包另建目录。不要将两份补丁重复应用。根 README 的首周表和早期交接记录供追溯。

## 首轮开发与验收

双击本目录「启动规划.cmd」或「启动应急.cmd」，进入「03 多任务调度」。保留相邻 01-scene 的离线资源。学员在深圳三维总控台调度机队，按决策时已知信息复盘。改动限定在 apps/03-planning，沿用 emergency 目录下的页面、时钟与任务逻辑。

1. 单独提交 V0.3 界面整改。顶栏显示「时间 00:00」「任务分配」，移除阶段旁的分隔点与暂停字样，分配期间仍停表。左下列头用「任务」，两张事件卡去掉侧边色条，底色表示选中。事件名独占一行，下行如「热成像　截止 04:00」。两个截止时间均可读。对照原版截图检查小窗口下的遮挡和按钮操作。
2. 再单独交付可选择的基础、进阶、考核样关。基础沿用同时到达的火情与积水，带学员完成分配。B 派火情、A 派积水应得 2 分，积水 02:30 准时也算达标。
3. 进阶让两起事件错时到达。让先派双载荷机和保留双载荷机产生可比较的后果，按时间记录占用和回传。验证两种选择，复盘说明哪项决定影响后续任务。
4. 考核更换位置和时限，开场展示目标、可用数据和达标条件，学员独立决定。两项均按时回传且同机执行时段无重叠才达标。提交后逐项展示结果和关键决策，可重试。用可达标、超时、重复占用和重试清空状态的用例验证。新增数值作为教学参数写入交接，待评审确认。

保留「接受任务」「重新接受任务」「操作规则」及精简决策记录。保留原巡检、基础派遣和续航约束。V0.1～V0.7 每版均按路线图设置三层训练。首轮评审后再推广到其他版本，后续依次为任务恢复、集中起降排序、街区通行和综合评估。

## 回归与交付

需要 Node.js、npm 和 Edge。从仓库根目录执行。最后一项在依赖目录输出巡检截图，避免覆盖仓库中的样图。

```powershell
npm.cmd install --prefix apps/01-scene --no-save --no-package-lock playwright-core@1.56.1
node apps/03-planning/emergency/test-dispatch.cjs
node apps/03-planning/emergency/test-dual.cjs
node apps/03-planning/emergency/test-levels.cjs
node apps/03-planning/emergency/test-recovery.cjs
node apps/03-planning/emergency/test-recovery-ui.cjs --realtime
node apps/03-planning/emergency/test-slots.cjs
node apps/03-planning/emergency/test-slots-ui.cjs --realtime
node apps/03-planning/emergency/test.cjs
Push-Location apps/01-scene/node_modules
node ../../03-planning/test.cjs
Pop-Location
```

开发前后记录结果。按 AGENTS.md 更新 HANDOFF.md，附启动方式、一分钟演示、整改前后截图、测试命令与实测、模拟限制及待确认项。每个可运行版本单独提交，标题用 demo(scene): 简述。核对分支与远端，有写权限时推送 work/03-planning 并回传提交号。只有读取权限时，记下开发前的提交号，用 git format-patch --binary 开发前提交号..HEAD 导出补丁交回。主分支由委托人集成。
