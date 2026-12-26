# 03 任务规划与协同控制 V0.1 接手试跑

本轮在另一台 Windows 设备上跑通 V0.1，反馈可复现的问题。试跑报告发回委托人，后续开发以评审反馈为准。

## 获取完整仓库

在 Windows PowerShell 中执行。GitHub 已开放读取，完整克隆会获取远端分支和 03 所需的 01 共用资源。

```powershell
git clone --branch work/03-planning https://github.com/18580473412ywq-dev/Low-Altitude_Training_Subsystem.git
Set-Location Low-Altitude_Training_Subsystem
git branch -r
git status --short
git log -5 --oneline
```

先读根目录的 `AGENTS.md`、`README.md` 和本目录的 `HANDOFF.md`。如果本机已有这个仓库且工作区干净，可在原仓库中运行 `git fetch origin`，再用 `git switch --track origin/work/03-planning` 首次切换到交接分支。

## 在 Windows 跑通 Demo

1. 保持仓库目录结构，双击 `apps/03-planning/启动规划.cmd`。也可用 Microsoft Edge 打开同目录的 `index.html`。
2. 确认深圳湾三维地图、EveAir 机模和默认 5 架飞行器、15 个航点已加载。试一下缩放、拖动和「全局」视角。
3. 增机到 10 架，再减一架。新增航点，将它手动分配给 F03 并调整海拔。运行自动分配，检查手动归属仍在，航点归属没有重复或遗漏。
4. 恢复深圳湾预设并开始。暂停时观察飞行器位置是否保持，继续到 15 个航点全部完成，再重置。检查位置和进度复位，任务方案仍可编辑。
5. V0.1 使用匀速直线和轮流分配进行模拟。按上述流程评审操作和显示效果，避障及真实动力学留待后续版本。

## 自动化测试

需要 Node.js、npm 和已安装的 Microsoft Edge。先在仓库根目录安装测试依赖，再进入 03 运行。

```powershell
npm install --prefix apps/01-scene --no-save --no-package-lock playwright-core@1.56.1
Push-Location apps/03-planning
node test.cjs
Pop-Location
```

预期终端输出 `[ true, 5, true ]` 和 `PASS`。测试会更新本地的 `bay.jpg`、`flight.jpg`。按需留作反馈截图即可。

## 反馈给委托人

本轮只交一份试跑报告，保留当前 Demo 供评审。用下面的格式逐项记录，遇到阻塞时同时附上报错原文或截图。

```text
环境：Windows / Edge / Node.js 版本
测试提交：git rev-parse --short HEAD
手动试跑：启动 / 5～10 架 / 航点编辑和分配 / 暂停继续 / 完成重置，各项通过或失败
自动化：PASS 或失败步骤与报错
问题：每项写复现步骤、预期、实际、是否阻塞试跑
体验建议：如有，列最影响操作的 1～3 项
```
