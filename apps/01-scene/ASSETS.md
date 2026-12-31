# 01 场景 · 飞行器与城市开放模型候选

## 本轮选择

- 飞行器采用 [EVETOL DESIGN 2022](https://sketchfab.com/3d-models/evetol-design-2022-bc66affb41cd48aa853d292ae89882a8)，作者 [EveAir](https://sketchfab.com/thiago.eveairmobility)，许可 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。模型页列出约 50.36 万三角面。仅替换舱外外观，保留独立交互驾驶舱和飞行逻辑。
- 已接入 Sketchfab 提供的 2K GLB，文件内署名 thiago.eveairmobility。保留原网格和贴图，将桨叶和桨尖按几何连接关系重新分组并设置十个转轴。运行时校正朝向、接地位置，调整漆面、玻璃和桨叶材质，增加灯光和旋转效果。原文件无动画。按模型单位作为米使用，固定翼展约 11.41 m，仅供场景适配。
- 唯一随包机模资源为 `assets/eve.js`，用 GZip 和 Base64 封装以支持本地双击。开发时可用 Python 3.12 运行 `python prepare-eve.py "路径/evetol_design_2022.glb"` 从同版源文件重新生成。脚本核对文件摘要以防将旧分件配置套用到其他版本。
- 深圳全图基于开放数据独立制作。[Kin 的 GTA Shenzhen](https://gtashenzhen.com/) 为用户提供的方向参考，没有复制原项目数据、模型或代码。

## 深圳离线地图数据与署名

- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。OSM 衍生数据库按 [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供，随包文件 `assets/shenzhen.js` 含完整的本版转换数据。下游分发时保留署名、许可及衍生数据库相应义务。采用 [Geofabrik 广东提取](https://download.geofabrik.de/asia/china/guangdong.html) 的 2026-12-16 快照，MD5 为 `0a6ae8818f3490957500749541758cf5`。
- 地形使用 [Mapzen Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/)，Terrarium 级别 10。Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. [地形署名说明](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)。
- 以 114°E、22.55°N 为局部原点。按建筑闭合路径首点落入 OSM 深圳市关系 3464353 选取，排除小于 10 平方米及只标注 0 层且未给高度的轮廓。本版 82,252 个轮廓，含四处单独造型的地标。该数值不等于实际栋数。路网和地表覆盖矩形范围并含周边地区。道路按类别简化并剔除隧道。地形重采样到 100 米网格，压平低地、平滑山体。演示范围、飞行参数及高度不用于真实导航或测绘。
- 运行无需下载数据。开发复现可在本模块用 Python 3.12 安装 osmium、numpy、shapely 和 Pillow，在独立缓存目录放入对应快照并命名为 `guangdong.osm.pbf`。执行 `python prepare-city.py 缓存目录` 会补取缺失的地形瓦片并覆盖地图资源。打包格式为 Base64 包装的 gzip 数据，依次为小端 uint16 高度网格、uint32 长度及 PNG 导航图、各个 2 km 区块的矢量数据。解析代码见 city.js。

- 下方为早期调研的备选清单，未用它们替换用户选定的资源。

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
- 导入前核对具体资产及贴图许可。优先导出内嵌贴图的 GLB，检查朝向、米制比例、旋翼轴心和夜间材质。当前 Demo 双击走本地文件，需把模型数据打包为本地可读取资源并复测断网启动。

## V0.6.1 离线预览

previews 目录的 9 张 JPEG 来自本程序实景渲染，涵盖海湾、深圳 H01 至 H05、悬停和福田双航线。机型和场景所用素材沿用上文来源和许可。深圳地理数据 © OpenStreetMap contributors，ODbL。设计参考图不随程序分发。
