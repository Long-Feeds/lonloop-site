# 落日狂飙车模

`games/sundown/models/*.bin` 由这里的 Python 脚本生成，不是下载或扫描来的模型：按公开尺寸和照片手工定义曲面，marching cubes 出网格，再按轮廓切出玻璃、灯、饰条。

- `carkit.py` 工具（样条、网格切分、简化、打包）；`shape.py` 车身隐式曲面；`wheels.py` 轮毂轮胎；`cars.py` 各车定义。
- 重建：`uv run --with numpy,scipy,scikit-image,meshoptimizer python cars.py ../../games/sundown/models su7,ultra`
- 预览：仓库根目录起静态服务（8931 端口）后 `node shot.mjs out.jpg "car=su7&v=fl,side,front,rr"`；车库缩略图用 `v=th&w=480&h=220&cols=1&thumb=1` 导出 png 再转 webp。
- 改完 js / css / models 后必须跑 `python3 scripts/sundown/stamp.py`，给引用打版本号。

## 车标、内饰与贴花

- `cars.py` 的 `badge()` / `word()` / `quad()` 只切出贴合车身的网格（`decal_<id>`），投影矩形写进 `meta.decals`；图案由网页端 `js/badges.js` 用画布画，改字样不用重建模型。
- `interior()` 生成座椅、仪表台、方向盘和车手；`L_` 开头的部件不镜像（左舵在 +x 一侧）。
- 简模（`.lod.bin`）不带贴花和内饰。
- 每台新车一个 `car_<key>.py`，`cars.py` 会自动加载；`car_sf90.py`、`car_revuelto.py` 借用了 `car_u9.py` 里的几个工具函数。
- 远景简模（`.far.bin`，约 3000 面，路上的车和警车离远了用）：建完车再跑 `uv run --with numpy,scipy,scikit-image,meshoptimizer python far.py ../../games/sundown/models <key>`。

## 地图

- `js/world.js` 里的 `MAPS` 有三张：`isle`（鸣沙岛，虚构）、`taihe`（早住村，见 `js/taihe.js`）、`county`（泰和县城，见 `js/county.js` 和 `js/city.js`）。`?map=taihe` 直接进；存档字段是 `map`，成绩分开记在 `maps.taihe`。
- `js/taihe-data.js` 由 `python3 taihe.py osm.json dem.json ../../games/sundown/js/taihe-data.js` 生成：Overpass 的道路、铁路、高压线（ODbL，页面里要留署名）加 SRTM 高程。
- 早住村（105 国道西侧那个，和百度地图一致）单独按公开地图和卫星图摆：`ZZ` 是逐栋量的房子，其余按密度补；早住萧氏宗祠 `HALL` 的位置已确认（国道路口内的空坪边），样子是推想。
- 村子、水塘、稻田、红土坡在 `taihe.js` 顶部，坐标是 1300 像素见方的影像像素，`s(px, py)` 换算成米（x 每像素 4.154，z 每像素 4.626）。
- 县城：`county/` 目录是数据管线，在一个工作目录里放好 `osm.json`（Overpass，含道路、水系、学校、住宅区）、`dem.json`（SRTM，`dem.py`）、`sat.jpg`（3330 像素见方、2 米一像素的影像，只用来判读，**不入库**），然后依次跑 `strokes.py`（把 OSM 碎段拼成整条路）→ `gen.py`（路网、路口、江岸、地类；双向分幅合并也在这里）→ `bld.py`（按屋顶亮度和北侧影子找楼，约 1 分钟）→ `pick.py`（去重叠）→ `out.py ../../../games/sundown/js/county-data.js`（临街补楼、层数、朝向、精确避让路面）。用 `uv run --with numpy,scipy,shapely,pillow python X.py`。
- 县城哪些是真的：主路走向和路名、江岸、桥、水渠、公园布局、操场、学校和小区的名字与位置、楼的位置朝向。哪些是推想：无名路叫“地名 + 街/巷”，楼的外观和店名，层数（按影长估），快阁的准确位置，国道连接线。
- `js/city.js`：`planJunctions` 算路口外形、退让线和红绿灯相位（26 秒一轮），`road.stops` 给车流停车用，`road.wk` 是人行道掩码。祥和大道是两条单行道（路 6 向东、路 9 向西），间距大于 52 米的西段中间挖水渠，其余是绿化带。路序被任务取点引用（`missions.js` 的 `at(路号, 比例)`），重出数据后路序变了要一起改。
- 树、草、地面在 `js/nature.js`；泛光和调色在 `js/post.js`（低画质不用，`?nopost` 可关）。

## 玩法与天气模块（games/sundown/js）

- `play.js`：等级经验、发现道路、奖励牌（位置由种子随机，改生成条件会让老存档的编号对不上）、倒带、街头约车。
- `ghost.js`：影子计时赛。成绩在存档的 `tt`（键是 `赛道/车`，爽快手感加 `@a`），轨迹单独存 localStorage `sundown-ghost:*`，只留最近 24 条；奖牌门槛由 `pace()` 按走线和车的动力抓地推算，赛道长度变了旧成绩自动作废。`events.js` 的 `unfold()` 去掉路中心线在拐角处的折返。
- `damage.js`：车损，只影响外观（大灯碎了会变暗）。凹陷是「原始顶点位置」的函数，所以零件之间不会裂缝；第一次挨撞才复制网格，分几帧算完（`pumpCrush`）。掉漆、裂纹、碎灯只写在玩家车的材质里（`buildCar` 的 `wreck: true`）。`state` 不可变，倒带直接换回旧的。
- `weather.js`：晴 / 大雾 / 下雨 / 雷雨（`KINDS`）。`wet` 是雨，`road` 是路面湿度（雨停后约一分钟才干），`mist`、`storm` 各管各的；`world.grip` 控制抓地，`world.sight` 是警察视距倍数，`bonus` 是技巧分加成。计时赛用 `dry()` 马上变干。
- 湿路倒影：路面材质把湿度写进画面的透明度通道（1 是干的），`post.js` 的 `ssr` 半分辨率在深度图里找倒影。**画在路面上的叠加特效不要改透明度通道**（照 `halos.js` 的混合设置），不然那一块没有倒影。只有高画质有。
- `lightning.js`：闪电；`halos.js`：车流的灯光光晕。
- 声浪：`engine.js` 播放 `sounds/*.bin`（真车录音音库，制作方法见 `sound/README.md`，署名见 `games/sundown/sounds/CREDITS.md`），没下载好时用合成声。
- 坡度：`physics.js` 的 `grade` / `bank`，正数是上坡；变速箱、镜头、仪表都读它。
- `life.js`：村民、水牛、白鹭和海鸥，都是实例化绘制。`photo.js`：拍照模式。
- 测试用网址参数：`?wx=clear|fog|rain|storm|auto`、`?autoplay&speed=4`、`?map=taihe|isle|county`。
