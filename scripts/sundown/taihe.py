"""早住村地图的真实数据：OpenStreetMap 道路 / 铁路 / 高压线塔 + SRTM 高程 → games/sundown/js/taihe-data.js

用法：python3 taihe.py osm.json dem.json ../../games/sundown/js/taihe-data.js
osm.json：Overpass 接口取 (26.893,114.908) 半径 5.5 公里、带 geometry 的结果；dem.json：Open Topo Data srtm30m，61×61、间隔 90 米。
坐标：原点 26.8890N 114.9100E，x 向东、z 向南，单位米。
"""
import json
import math
import sys

osm, dem = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
LAT, LON = dem["lat"], dem["lon"]
KX, KY = 111320 * math.cos(math.radians(LAT)), 110574
xz = lambda p: (round((p["lon"] - LON) * KX), round(-(p["lat"] - LAT) * KY))
W = {w["id"]: [xz(p) for p in w["geometry"]] for w in osm["elements"] if w.get("geometry")}
LIM = 2640


def chain(*ids):
    """负数 = 反向"""
    out = []
    for i in ids:
        for p in W[i] if i > 0 else W[-i][::-1]:
            if not out or math.dist(out[-1], p) > 4:
                out.append(p)
    return out


def clip(pts):
    out = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.dist(a, b) // 40))
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    out = [p for p in out + [pts[-1]] if abs(p[0]) <= LIM and abs(p[1]) <= LIM]
    return simp(out)


def simp(p, eps=1.2):
    if len(p) < 3:
        return p
    (ax, az), (bx, bz) = p[0], p[-1]
    L = math.hypot(bx - ax, bz - az) or 1
    d = [abs((q[0] - ax) * (bz - az) - (q[1] - az) * (bx - ax)) / L for q in p]
    k = max(range(len(p)), key=d.__getitem__)
    return [p[0], p[-1]] if d[k] < eps else simp(p[: k + 1], eps)[:-1] + simp(p[k:], eps)


near = lambda pts, q: min(range(len(pts)), key=lambda i: math.dist(pts[i], q))
g72 = chain(426385490, 426385497, 273014338, 666082581, 666082578, 536799384, 1389216367, 666082566, 666082565, 536799385, 1034022706, 1034022707, 666082575, 666082572, 666082571)
g105n = chain(1381923723, 395047287)
sw = chain(1381923720)
k = near(sw, (-230, 1723))
th = chain(1381923722)
j = near(th, (250, 1608))
conn = chain(1381923724)
s = lambda px, py: (round((px - 650) * 4.154), round((py - 650) * 4.626))  # 对照影像手工描的村道
v = lambda px, py: (round(-800 + px * 1.077), round(-500 + (py - 650) * 1.1995))
roads = {
    "g72": clip(g72),
    "tri": sw[: k + 1] + conn[1:-1] + th[: j + 1][::-1],
    "datang": [v(*p) for p in [(592, 520), (500, 512), (400, 515), (318, 552), (345, 610), (390, 665), (440, 715), (485, 762), (528, 768)]],
    "east": [v(*p) for p in [(703, 294), (760, 303), (880, 325), (925, 360), (960, 405), (1000, 440), (1035, 500), (1065, 545), (1105, 560), (1122, 520), (1100, 440), (1052, 380), (1040, 290), (1036, 235), (1010, 205), (965, 150), (925, 115), (860, 90), (803, 55)]],
    "x800": clip(chain(1381923734)),
    "g105n": clip(g105n),
    "park": [(352, 1800)] + clip(chain(971921502)[::-1]),
    "hill": [s(*p) for p in [(608, 516), (560, 512), (520, 512), (492, 492), (468, 470), (440, 432), (420, 400), (392, 378), (352, 352), (322, 368), (300, 384), (262, 396), (232, 410), (180, 405), (130, 402), (92, 424), (58, 440), (30, 462), (8, 482)]],
    "g1517": clip([W[1034024732][0]] + chain(1034024732, 666082564, 666082563, 666082562 * -1, 1389216364 * -1, -814768250)),
    "dongtang": W[536799395] + [s(*p) for p in [(792, 650), (812, 640), (850, 622), (880, 600), (910, 592), (950, 600), (985, 565), (1010, 540)]],
    "avenue": clip(th[j:] + chain(-971894232)[1:]),
    "g105sw": clip(sw[k:]),
    "ramp": [(1015, 1098)] + chain(-1034022709, -1389216366),
    "nanjiang": W[536799394][::-1] + [s(*p) for p in [(590, 893), (560, 902), (520, 893), (470, 885), (430, 868), (395, 850), (365, 832), (345, 812)]],
    "ximen": [s(*p) for p in [(602, 682), (560, 678), (532, 672), (500, 655), (470, 648), (440, 640), (415, 632), (385, 625), (360, 606)]],
}
rail = clip([(865, -2867), (1055, -2558), (1148, -2415), (1262, -2235), (1337, -2125), (1448, -1951), (1744, -1470), (1890, -1199), (2150, -619), (2218, -445), (2672, 777)])  # 京港高速线，两股道取一股
towers = [xz(e) for e in osm["elements"] if e.get("tags", {}).get("power") == "tower" and "lat" in e]
towers = [p for p in towers if max(map(abs, p)) < LIM]
lines = [[q for q in w if max(map(abs, q)) < LIM + 400] for i, w in W.items() if any(e["id"] == i and e.get("tags", {}).get("power") == "line" for e in osm["elements"])]
lines = [l for l in lines if len(l) > 1]
r = lambda ps: [[round(a), round(b)] for a, b in ps]
J = lambda o: json.dumps(o, separators=(",", ":"))
with open(sys.argv[3], "w") as f:
    f.write("// 由 scripts/sundown/taihe.py 生成。道路、铁路、高压线 © OpenStreetMap contributors（ODbL）；高程 NASA SRTM\n")
    f.write("export const DEM = { n: %d, st: %d, e: %s };\n" % (dem["n"], dem["st"], J([round(e) for e in dem["e"]])))
    f.write("export const LINES = {\n" + "".join("  %s: %s,\n" % (a, J(r(b))) for a, b in roads.items()) + "};\n")
    f.write("export const RAIL = %s;\nexport const POWER = %s;\n" % (J(r(rail)), J([r(l) for l in lines])))
for a, b in roads.items():
    print(a, len(b), round(sum(math.dist(p, q) for p, q in zip(b, b[1:]))), [round(x) for x in b[0]], [round(x) for x in b[-1]])
print("rail", len(rail), rail[0], rail[-1], "lines", len(lines), "towers", len(towers))
