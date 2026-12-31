# 01 实现与协作边界

- index.html 和启动场景.cmd 保持离线入口。flight.js 负责主循环和界面，controls.js 处理操纵，pilot.js 与 cockpit.js 提供座舱和双屏。world.js、city.js 等资源与其他入口存在共享关系，详见[根目录说明](../../../README.md)。
- 建议在 01 单独管理训练阶段、故障和权限。键盘、实体按键及界面按钮统一校验。所有仪表、灯光、教学提示与判定读取同一飞行状态。
- 分开仿真时间、界面焦点与训练计时。面板不暂停仿真，控件消费对应输入，失焦清除卡键。取消天气只恢复环境。自由飞行快照与本轮训练状态分离，恢复后立即更新。
- 当前手动飞行有约 5 m 下限，自动起飞约 12 m，自动着陆会对中停桨。分期增加训练专用离地和接地，避免改变其他入口默认行为。
- 共享约定变化同步根 README。回归 01 的 test.cjs、test-city.cjs、test-tour.cjs、test-limits.cjs、test-model.cjs。涉及共用逻辑时在 02、03 目录分别运行 node test-sensors.cjs、node test.cjs。
- 同一时刻一个窗口写 01。接手先读根 AGENTS.md、README.md、本模块 HANDOFF.md、需求、决策、当前版本任务，检查 git status --short、git log -5 --oneline 和 git log --oneline -- apps/01-scene。
