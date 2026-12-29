# 落日狂飙车模

`games/sundown/models/*.bin` 由这里的 Python 脚本生成，不是下载或扫描来的模型：按公开尺寸和照片手工定义曲面，marching cubes 出网格，再按轮廓切出玻璃、灯、饰条。

- `carkit.py` 工具（样条、网格切分、简化、打包）；`shape.py` 车身隐式曲面；`wheels.py` 轮毂轮胎；`cars.py` 各车定义。
- 重建：`uv run --with numpy,scipy,scikit-image,meshoptimizer python cars.py ../../games/sundown/models su7,ultra`
- 预览：仓库根目录起静态服务（8931 端口）后 `node shot.mjs out.jpg "car=su7&v=fl,side,front,rr"`；车库缩略图用 `v=th&w=480&h=220&cols=1&thumb=1` 导出 png 再转 webp。
- 改完 js / css / models 后必须跑 `python3 scripts/sundown/stamp.py`，给引用打版本号。
