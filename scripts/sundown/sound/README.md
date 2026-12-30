# 真车录音 → 转速音库

`games/sundown/sounds/<声浪>.bin` 由授权录音加工而来。原始录音**不入库**，来源和署名见 `games/sundown/sounds/CREDITS.md`。

做法：从录音里挑一段油门连续拉升的，追踪点火频率 → 按相位对齐到每个发动机循环 → 在 13–15 个转速档各切一段整数循环，统一成每循环固定样本数。游戏里（`js/engine.js` 的 `Grains`）按当前转速读相邻两档，交叉淡化着往下接，所以转速连续、听不出循环。

1. 录音放进工作目录的 `raw/<名>.opus`，在工作目录里跑下面的命令（`uv run -q --with numpy,scipy,pillow python <本目录>/…`）。
2. `an.py ov.png 名…` 看总览；`zoom.py z.png 名,起,止,最高频率…` 放大，读出点火频率随时间的几个锚点。点火频率 = 转速 / 60 × 缸数 / 2；V 型机最强的常常是一半（单侧排气）或 1.5 倍那条线，别认错。
3. 写配置（见同目录 `*.json`）：`segs` 每段是 `[录音, 起, 止, [[时刻, 点火频率]…], 锁相用的谐波]`。`half` 取负值表示半阶谐波也算数，`lock` 是默认锁相谐波，`min` 丢掉一致度太低的档。
4. `bank.py 配置.json 输出.bin`，看每档「一致度」：0.5 以上是好的，0.3 以下多半是锚点或锁相谐波错了。
5. 放进 `games/sundown/sounds/`，把名字加进 `js/engine.js` 的 `REAL`，跑 `stamp.py`。
6. `node render.mjs <声浪> out.wav 1 steady|drive` 离线听（最后一个数字改成 0 是纯合成声）。
