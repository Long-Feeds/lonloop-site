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
