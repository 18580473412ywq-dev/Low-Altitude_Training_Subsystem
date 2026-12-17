# 01 场景 · 飞行器与城市开放模型候选

2026-12-17 查阅。仅做选型，本版离线包未包含下列模型。建议先保留自建交互座舱和飞行逻辑，单独测试外观、楼群和道路。这样换机模时不必重做驾驶舱拾取和转头视野。

## 飞行器

| 资源与作者 | 页面信息 | 对本项目的建议 |
|---|---|---|
| [BETA Alia VTOL Aircraft · rwy00](https://sketchfab.com/3d-models/beta-alia-vtol-aircraft-977a4c1b7cec4d3f919ee2ec237f82ec) | CC Attribution，约 2.26 万三角面，作者标注 1∶1 和烘焙 AO | 优先测试舱外跟随视角。先确认桨叶是否独立、轴心及起落架高度。外形与现有概念机有差异 |
| [VTOL Air Taxi · Annelida](https://sketchfab.com/3d-models/vtol-air-taxi-ecb6d12a90514aab9105061a34c7d604) | CC Attribution，约 44.06 万三角面，作者提及内部结构 | 适合近景细节对比。先检查能否拆出舱体、减面和烘焙，再评估是否值得替换。未确认内饰完整度 |
| [NASA 城市空中交通参考机型](https://www.nasa.gov/reference/uam-refs/) | Quadrotor、Lift + Cruise 等概念方案的设计文档及 OpenVSP 几何模型 | 适合核对构型和比例。没有确认各文件的再分发许可，不计入可直接打包素材 |

两条 Sketchfab 链接依据搜索收录的模型页信息整理，标有 Download 3D Model。未实际下载，原始文件格式、可用下载选项、分件和贴图状态仍待验证。

## 城市与街道

| 资源 | 内容与授权 | 使用位置 |
|---|---|---|
| [Low Poly City Kit · kayquer](https://github.com/kayquer/kit-cidade-lowpoly) | 207 个 CC0 低多边形模型，glTF / GLB，有模型目录及三角面信息 | 首选试验包。先从道路、街道家具、车辆、工业建筑挑几件，观察 H01 低空近景和离线加载开销 |
| [Quaternius · Ultimate Buildings Pack](https://quaternius.com/packs/ultimatetexturedbuildings.html) | 76 个 CC0 模型，FBX、OBJ、Blend，提供多套图集 | 建议从 Blend 导出 GLB，替换航线两侧近景楼群，远处继续使用现有实例化楼群 |
| [Kenney · Commercial](https://kenney.nl/assets/city-kit-commercial) 与 [Roads](https://kenney.nl/assets/city-kit-roads) | 同系列商业楼宇与道路，页面分别列出 50、90 个文件，CC0 | 适合快速铺设统一风格的街区、路口和标志 |
| [Quaternius · Downtown City MegaKit](https://quaternius.com/packs/downtowncitymegakit.html) | 页面列出 315 个模型及 glTF、FBX、Blend，CC0，只有部分内容免费下载 | 适合少量近景街角。建筑风格偏美国东岸，需筛选。不要按全部免费估算 |

## 授权与接入

- [CC0 说明](https://creativecommons.org/publicdomain/zero/1.0/deed.zh-hans)允许复制、修改和商业使用，不覆盖商标等其他权利。
- CC Attribution 资源应保留标题、作者、原页、实际许可版本及链接，记录减面、改色等修改。参阅 [CC BY 4.0 说明](https://creativecommons.org/licenses/by/4.0/deed.zh-hans)，实际版本以下载页和随包文件为准。
- 导入前核对具体资产及贴图许可。优先导出内嵌贴图的 GLB，检查朝向、米制比例、旋翼轴心和夜间材质。当前 Demo 双击走本地文件，需把模型数据打包为本地可读取资源并复测断网启动。未进行第三方模型导入或性能验证。
