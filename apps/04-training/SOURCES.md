# 三机型资源与几何复核

获取和检查日期为 2026-12-29。以下计数只含源模型表面。三维页面始终按米装配，在每次切换时调整相机。不同机型的屏幕大小不能直接比较，地面刻度仅辅助观察。

| 编号 | 来源零件组 | 三角面 | 初始姿态长 × 宽 × 高 | 旋转组 |
| --- | ---: | ---: | --- | --- |
| UAV-01 | 10 | 9,434 | 105.502 × 97.982 × 31.020 mm | 4 × 双叶 |
| EVT-01 | 16 | 17,040 | 22.196 × 22.196 × 5.432 m | 4 × 四叶 |
| EVT-02 | 37 | 29,600 | 10.085 × 15.392 × 4.278 m | 8 × 双叶，1 × 六叶 |

## Crazyflie 2

[Google DeepMind MuJoCo Menagerie 的固定版本](https://github.com/google-deepmind/mujoco_menagerie/tree/0b8773ab17a2472e819ac366cd9f73d4df352435/bitcraze_crazyflie_2) 源自 [whoenig 的 ROS 描述](https://github.com/whoenig/crazyflie_ros)。简化机型 © 2024 whoenig，按 MIT 许可随附 [完整版权和许可声明](models/Crazyflie-LICENSE.txt)。复制本机型时须保留声明。

- 按 cf2.xml 中 visual 的顺序和材质读取 assets/cf2_0.obj 至 cf2_6.obj 的三角面、法线，保留七种 RGBA，RGB 以 sRGB 显示。省略 32 个碰撞体。按 ROS 机体系解释 X 向前、Y 向左、Z 向上，映射到 Three.js 的 (−Y, Z, −X)。视觉网格无附加旋转或偏移。根节点 z = 0.1 m 是初始世界高度，居中预览时消去。质量来自 inertial 的 0.027 kg。
- cf2_0 依 XY 象限拆成四组，每组 792 面，检测无跨象限三角形。用 cf2_4 电机圆柱的去重 XY 顶点拟合中心，再用桨毂顶面外圈复核。最大偏差 0.00025 mm 以内。绕 +Z 转动，轴心高度取毂面 11.203 和 14.703 mm 的中点。四轴 XY 约为 (32.0171, 31.9540)、(−33.2985, 31.9540)、(−33.2986, −33.3619)、(32.0171, −33.3619) mm。对角轴距约 92.37 mm。扫掠直径由最远顶点到轴线距离的两倍求得。
- 对照同提交的 [cf2.png](https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/0b8773ab17a2472e819ac366cd9f73d4df352435/bitcraze_crazyflie_2/cf2.png)，核对板卡、排针、黑白机架、四台电机及桨叶。XML 用整机合力和力矩驱动，未单独指定四桨转向，网页的展示修正见下。

### UAV-01 展示修正与候选核验（2026-12-29）

- 比对 [Bitcraze crazyflie-simulation](https://github.com/bitcraze/crazyflie-simulation/tree/38388c9da728fa98a2f00f195d55eed484e85d11) 的 [MIT 声明](https://github.com/bitcraze/crazyflie-simulation/blob/38388c9da728fa98a2f00f195d55eed484e85d11/LICENSE)、[官方网格说明](https://www.bitcraze.io/documentation/repository/crazyflie-simulation/main/functional_areas/meshes/) 和 [装配照片](https://www.bitcraze.io/documentation/tutorials/getting-started-with-crazyflie-2-x/)。本地候选 ZIP SHA-256 为 `34BAF1BAF567340D4EB291A0947B50EA3CCFFB8A337646D34C82424633A4079C`。2.1 简化模型 cf2_assembly.stl 有 3,322 面，独立旋向桨各 278 面。SDF 安装点为 ±31 mm，对角距 87.68 mm。现用七个 OBJ 的轴距为 92.37 mm，每组桨 792 面，保留其机型和配合尺寸。未引入候选模型、照片、非商用机械文件或其他 CAD。
- 按 [官方 SDF](https://github.com/bitcraze/crazyflie-simulation/blob/38388c9da728fa98a2f00f195d55eed484e85d11/simulator_files/gazebo/crazyflie/model.sdf) 与 [桨叶安装图](https://www.bitcraze.io/images/getting-started/21-prop-placement.png) 作展示映射。机头沿 +X，俯视 01 左前 M4 顺、02 左后 M3 逆、03 右后 M2 顺、04 右前 M1 逆。源桨四组手性相同。[micro.js](micro.js) 只在加载时将 01、03 关于各自长轴与 +Z 张成的平面镜像，法线同步反射并交换三角面后两点。保留两叶本有的弯度、钝边与不对称。75% 半径垂直于叶片长轴切片，切向最外两点的连线相对运动方向向上约 12.02° 和 13.06°。这是一种视觉截面量法。
- 机臂白筋共面位置从 4.223 抬至 4.258 mm。调整显示色，并把电池开窗内原补绘的电路板改为包覆、电量和极性标识。线束、臂端焊盘、元件、灯、电机圈和轴帽为独立可关闭的教学补绘。整机结构的金色叠加使用未修正的源顶点和面序，恢复原厂取展示基准。`models/UAV-01.js` 与许可文件原样保留。

## NASA UAM 参考机型

几何来源为 [NASA UAM Reference Vehicles](https://www.nasa.gov/reference/uam-refs/)，网站更新于 2026-03-25。两包内 .vsp3 的 ZIP 时间为 2021-07-21，均为 Vsp_Geometry 格式版本 5。包内未列个人建模作者。以下 SHA-256 均与交接值一致。

| 上游包 | 采用工程 | ZIP SHA-256 |
| --- | --- | --- |
| [Quadrotor](https://www.nasa.gov/wp-content/uploads/2026/03/quadrotor-vsp.zip) | quadstiffrpm.vsp3 | `FDE6075E88C9706C7F46882A9FE9E05414C35929FE39218F61D72602B9FA0A4B` |
| [Lift + Cruise](https://www.nasa.gov/wp-content/uploads/2026/03/liftpcruisevsp.zip) | liftpcruise.vsp3 | `823F2AF6DA3E71F1C2AC21114131231FAB83890513BFB6875FFD29A43DB8B312` |

### 使用范围

根据 [NASA 媒体使用指南](https://www.nasa.gov/nasa-brand-center/images-and-media/) 对三维多边形数据、教学网页和图形模拟的说明，以及 [NASA 对公开三维模型的使用说明](https://www.nasa.gov/collaborating-with-nasa/strategic-partnerships/)，本非商业教学演示随网页嵌入必要的外表面网格，保留来源。核对包内文件和说明，未见额外许可条件、第三方版权标记、人物照片或品牌图样。工程提及 VR-12、SSC-A09 等翼型，未另行分发翼型资料、原工程、ZIP、论文图或 OpenVSP。

转换、配色、补绘件、动态效果和截图由本项目制作。NASA 未审核或背书本演示。上述使用依据限于本次展示，商业推广、商品化、使用标志、拆出模型另行分发或其他用途需另核条件。

### 尺寸和旋转中心

DXF、STEP、IGES、SVG 四处导出设置均为 LenUnit 4，对应 OpenVSP 的 LEN_FT。工程按英尺解释，与复合翼桨径和参考坐标一致。三角面和桨心统一乘 0.3048。源 X 向后、Y 向右、Z 向上，映射成 Three.js 的 (Y, Z, X)。右上角轴标跟随源坐标系。

桨心取 Propeller 的绝对 XForm，桨轴取同一旋转矩阵作用于局部 −X，转向读取 ReverseFlag。固定外壳的几何原点和桨心可能不同。下表以原始英尺表示，编号对应工程中的 Rotor 序号。

| 机型与序号 | (X, Y, Z) | 转轴方向 |
| --- | --- | --- |
| EVT-01 1、2 | (−20.894, ±20.894, 3.870) | +Z |
| EVT-01 3、4 | (20.894, ±20.894, 9.286) | +Z |
| EVT-02 1、7 | (5.07, ∓18.75, 6.73) | +Z |
| EVT-02 2、8 | (19.20, ∓18.75, 9.01) | +Z |
| EVT-02 3、4 | (4.63, −8.13, 7.04)、(18.76, −8.45, 9.30) | 由 +Z 向 −Y 倾 8° |
| EVT-02 5、6 | (4.63, 8.45, 7.04)、(18.76, 8.45, 9.30) | 由 +Z 向 +Y 倾 8° |
| EVT-02 9 | (31.94, 0, 7.79) | −X，尾推 |

- Quadrotor 包内 README 指明 quadstiffrpm 为转速控制、quadcollflap 为总距控制。选前者，标称桨径 30.954 ft。对照 [Silva 等 2018 图 2](https://www.nasa.gov/wp-content/uploads/2026/03/silva2018.pdf#page=4) 核对前低后高的四臂、机舱及滑橇。插图为三叶总距型，网页保留所选工程的四叶。
- Lift + Cruise 对照 [同文图 6](https://www.nasa.gov/wp-content/uploads/2026/03/silva2018.pdf#page=8) 和 [NASA 2023 图 2、表 1 和表 2](https://ntrs.nasa.gov/api/citations/20230004303/downloads/20230004303_Aviation_liftcruise_YL_update.pdf#page=6)，核对高翼、前下后上八桨、内侧外倾和六叶尾推。工程第 5 桨 Y 为 8.45 ft，论文为 8.13 ft。工程投影翼展 50.4992 ft，论文为 47.69 ft。按工程保留。升力桨、尾推标称直径各 10、9 ft，宽桨叶网格扫掠约 3.195、2.852 m。未按论文重塑桨叶。
- OpenVSP 读取复合翼时报告 BladePitch 的 Pitch1 至 Pitch3 输出不存在。XML 的联动参数引用已失效。只在对照副本中移除该联动，重导出的静态 STL 与原件逐字节相同，SHA-256 为 `331DFC572CC89F0FBF35243250BD92B53C8458DDCAA510D911C83F2F783A18DD`。交付使用原件的固定桨距表面，未修复变距功能。
- 对 13 组桨在 OpenVSP 内把 Rotate 增大 37° 后重新导出，再将初始顶点按网页采用的轴、中心、转向旋转 37°，比较最近顶点。最大距离约 3.01 × 10⁻¹⁰ m。这个数只衡量两种几何变换的一致性，网页会转为 Float32，实物精度未知。
- 原表面部分桨根或支架留有间隙。为便于观察，EVT-01 补绘 16 根桨根连接杆及前两根支撑轴，后桨毂已接触机臂。EVT-02 补绘 6 根尾推连接杆、4 根后桨支撑轴和 2 个主起落架接头。UAV-01 增加板卡、元件、电机饰环和轴帽示意，布局不代表电路设计。取消“显示教学补绘”可隐藏这些独立网格。颜色、舱罩色块、桨尖条纹、灯光和阴影为演示处理。未恢复乘员、内部结构或机械传动细节。

## V0.3 教学替换件

[blades.js](blades.js) 由本项目编写。原厂指上述来源的展示网格。新桨使用 41 道截面，每道 24 点，带弯度、厚度、扭转和封口。肩部按叶片角间隔限宽，后掠量计入扫掠直径。桨距为叶身 75% 处的截面角，叶宽是收尖和肩部限宽前的参考弦长。新桨绕源轴和桨心旋转，用独立的示意转速。Crazyflie 的桨毂和原桨同属一个 OBJ 部件，替换桨自带桨毂。两架 NASA 机保留原桨毂，替换时自动隐藏该桨的补绘根杆。

下列尺寸单位均为 mm。直径基准来自原网格扫掠值（微型机）或取整标称尺寸（载人机）。叶宽、调节范围和默认 9°、24 rpm 为教学预设，不代表源工程的试验数据、许可工况或飞行限制。

| 位置 | 基准直径 | 直径范围 | 直叶参考宽度 | 宽度范围 | 叶根起始半径 |
| --- | ---: | ---: | ---: | ---: | ---: |
| UAV-01 | 46.22 | 33–56 | 5.2 | 3.4–7.2 | 1.4 |
| EVT-01 | 9435 | 6700–12000 | 345 | 215–495 | 150 |
| EVT-02 升力 | 3048 | 2150–3100 | 235 | 150–335 | 265 |
| EVT-02 尾推 | 2743 | 1935–2790 | 166 | 106–238 | 160 |

可选 2–6 叶，桨距 0–15°，转速 0–120 rpm。全机修改尺寸时以选中桨的调整值除以对应基准，再乘目标桨基准，按目标步长取整并限幅。全机单独修改叶数、桨距或转速会同步该项，选择桨型同时同步其预设叶宽。原厂桨的叶宽和桨距显示替换预设，改几何后才装教学桨。恢复时取回原几何和材质。替换件没有使用额外外部模型。

## V0.4 整机结构的教学改动

本次仍使用上述三份原始展示模型及同一份 Three.js。改形算法、外加斜撑、保护罩、涵道、云台、货箱、外挂电池和尾推延长座由本项目用几何图元构造。所有百分比、造型和限位为演示设定。它们没有来源机型的性能保证。机型信息页显示原厂数据，改装尺寸看整机结构栏。

- UAV-01 以四桨中心均值为基点，沿各臂移动远端机座、电机和桨。粗细调节白色双筋的高度。外挂电池在机腹，保留 XML 原板卡与电池相关网格。
- EVT-01 支臂网格稀疏。在原三角面两侧距中线 1 和 5.8 m 处插入截面，保留舱侧接缝和端部轴座，中间段改变长度与截面。恢复时装回原几何。
- EVT-02 改臂长时沿 X 方向伸缩前后升力支架。翼展扩大时同一排的支架、桨心和补轴共同平移，缩短时只收窄绝对横坐标超过 6.51 m 的外翼。弦长绕各截面半弦处缩放。薄翼按原型截面弦线等比减薄，增弯按抛物线偏移中弧，翼尖可平滑上翘或后掠。尾推座沿机身后向延长，推桨仍绕原 −X 轴试转。没有替换为经风洞标定的翼型。
- 保护罩采用窄环，涵道采用有厚度和翻边的深环，两者互斥。它们以升力桨扫掠直径为基准，不跟随旋转。按最大升力桨外径给定展示间隔，必要时增大臂长或翼展并显示。并未对整机执行连续碰撞检测。
- 爆炸视图只是分层显示，自动停转。原厂叠加为未改装、静止姿态的金色网格，不含补绘。结构、动力分开复位，换机清除两类编辑。

## 开发复现

运行时只读相邻 [Three.js r160](../01-scene/vendor/THREE-LICENSE.txt) 及本模块文件，无网络取模、转换或动态模块导入。下列步骤仅供开发者在 Windows 重新生成三份模型。

1. 在 04 目录将上述两份 ZIP 按原文件名放入 outputs。按固定提交下载 cf2.xml、LICENSE 到 outputs/cf，七个 OBJ 到 outputs/cf/assets。脚本校验 ZIP 和 Crazyflie 输入内容。按 XML、LICENSE、0 至 6 号 OBJ 原字节依次拼接的 SHA-256 为 `585874FC3661CC1EFC7F54A7D0AF66F90D759CF4F8053C70E2B1894EAF2E16C4`。
2. 使用 Python 3.13.12、NumPy 2.4.4、SciPy 1.17.1 和 [OpenVSP 3.57.1 Win64 Python 3.13](https://openvsp.org/download.php)。本次工具包 SHA-256 为 `0DECCFE9403DD0A003B73649C3D46D0036DC63E588F7B648A314E5DB06BA652A`，解压到 outputs/vsp。
3. 在本目录的 PowerShell 中执行下列命令。脚本会重写 models 内的模型及 MIT 文本，在 outputs 留下对照文件。不要禁用 Python 断言。

```powershell
$env:PYTHONPATH = (Resolve-Path 'outputs/vsp/OpenVSP-3.57.1-win64/python/openvsp/openvsp').Path
python tools/convert.py
node test.cjs
```

[转换脚本](tools/convert.py) 通过 OpenVSP Python API 读取、更新并以 MultiSolid STL 导出实体曲面，滤去 Blank、Disk 和 FuelTank。按源部件名合并对称曲面和同轴桨叶，坐标取至小数点后 8 位米再合并重合顶点。模型文件按部件保存小端 Float32 顶点、Uint16 三角索引及桨轴元数据，OBJ 保留法线，NASA 表面在页面内计算顶点法线。仅用 Base64 封装这些二进制数组，由本地经典脚本加载。两次转换的模型文件和许可文本逐字节一致。
