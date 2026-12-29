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

- `js/world.js` 里的 `MAPS` 有两张：`isle`（鸣沙岛，虚构）和 `taihe`（早住村，见 `js/taihe.js`）。`?map=taihe` 直接进；存档字段是 `map`，成绩分开记在 `maps.taihe`。
- `js/taihe-data.js` 由 `python3 taihe.py osm.json dem.json ../../games/sundown/js/taihe-data.js` 生成：Overpass 的道路、铁路、高压线（ODbL，页面里要留署名）加 SRTM 高程。
- 村子、水塘、稻田、红土坡在 `taihe.js` 顶部，坐标是 1300 像素见方的影像像素，`s(px, py)` 换算成米（x 每像素 4.154，z 每像素 4.626）。
- 树、草、地面在 `js/nature.js`；泛光和调色在 `js/post.js`（低画质不用，`?nopost` 可关）。

## 玩法与天气模块（games/sundown/js）

- `play.js`：等级经验、发现道路、奖励牌（位置由种子随机，改生成条件会让老存档的编号对不上）、倒带、街头约车。
- `weather.js`：雨丝、水花、湿路面。水洼直接写在路面材质的着色器里，`world.grip` 控制抓地。
- `life.js`：村民、水牛、白鹭和海鸥，都是实例化绘制。`photo.js`：拍照模式。
- 测试用网址参数：`?wx=rain|clear|auto`、`?autoplay&speed=4`、`?map=taihe|isle`。
