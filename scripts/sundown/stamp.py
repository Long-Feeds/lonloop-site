#!/usr/bin/env python3
"""给落日狂飙的 JS / CSS / 车模引用打内容哈希 ?v=，避免站点 4 小时缓存造成新旧文件混用。

改完 games/sundown 下任何 js / css / models 之后运行：python3 scripts/sundown/stamp.py（可重复运行）
"""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "games/sundown"
JS = ROOT / "js"


def digest(chunks):
    h = hashlib.sha1()
    for c in chunks:
        h.update(c)
    return h.hexdigest()[:8]


def clean(text):
    return re.sub(r"(\./[\w-]+\.js)\?v=\w+", r"\1", text)


files = sorted(JS.glob("*.js"))
models = digest(p.read_bytes() for p in [*sorted((ROOT / "models").iterdir()), *sorted((ROOT / "sounds").glob("*.bin"))])
texts = {}
for p in files:
    t = clean(p.read_text())
    if p.name == "carmodel.js":
        t, n = re.subn(r"MODEL_V = '\w+'", f"MODEL_V = '{models}'", t)
        assert n == 1, "carmodel.js 里没找到 MODEL_V"
    texts[p] = t
# 全部模块共用一个版本号：任何一个文件变了就整组换新，不会出现同一模块被两个地址各加载一次
v = digest(t.encode() for t in texts.values())
for p, t in texts.items():
    p.write_text(re.sub(r"(from '\./[\w-]+\.js)'", rf"\1?v={v}'", t))
html = ROOT / "index.html"
s = html.read_text()
css = digest([(ROOT / "style.css").read_bytes()])
s = re.sub(r"\./js/main\.js(\?v=\w+)?", f"./js/main.js?v={v}", s)
s = re.sub(r"\./style\.css(\?v=\w+)?", f"./style.css?v={css}", s)
html.write_text(s)
print("js", v, "css", css, "models", models)
