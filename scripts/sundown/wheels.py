"""轮胎 / 轮毂 / 碟盘 / 卡钳。局部坐标：x 朝车外，轮心为原点，右侧车轮。"""
from carkit import *

def spoke(rs, ts, ws, xs, th=.03, ch=.35, side=0):
    """沿半径 rs：切向偏移 ts、半宽 ws、外表面 x 位置 xs。返回 (本体, 亮面)。"""
    rs, ts, ws, xs = [np.interp(np.linspace(0, 1, 11 if Q['seg'] == 1 else 4), np.linspace(0, 1, len(a)), a) for a in (rs, ts, ws, xs)]
    G, H = [], []
    dt = np.gradient(ts, rs)
    for r, t, w, x, k in zip(rs, ts, ws, xs, dt):
        l = np.sqrt(1 + k * k); u = np.array([-k / l, 1 / l])   # 垂直于辐条走向
        c = np.array([r, t]); P = lambda q, d: (d, *(c + u * q))
        G.append([P(-w, x - th), P(-w, x - th * ch), P(-w * .72, x), P(w * .72, x), P(w, x - th * ch), P(w, x - th)])
        H.append([P(-w * .70, x + .0006), P(w * .70, x + .0006)])
    G, H = np.array(G), np.array(H)
    f = lambda A, cl: grid_part(A[..., [0, 1, 2]], closev=cl)
    a = crease(orient(f(G, True)), 30); b = f(H, False)
    if b.N[:, 0].mean() < 0: b = Part(b.V, -b.N, b.F[:, ::-1])
    return a, b
def rot(p, ang):
    R = rotm('x', ang); return Part(p.V @ R.T, p.N @ R.T, p.F)
def around(ps, n, off=0): return merge([rot(p, off + 360 / n * i) for i in range(n) for p in ps])

def tire(R, rr, w):
    h, s = w / 2, R - rr
    pr = [(-h + .012, rr - .004), (-h + .002, rr + .006), (-h - .004, rr + s * .30), (-h - .003, rr + s * .55), (-h + .006, rr + s * .82), (-h + .018, R - .006), (-h + .032, R - .001)]
    tr = []
    for g in (-.55, -.18, .18, .55) if Q['seg'] == 1 else ():
        gx = g * h * .95; tr += [(gx - .005, R), (gx - .004, R - .007), (gx + .004, R - .007), (gx + .005, R)]
    pr = pr + tr + [(-x, r) for x, r in reversed(pr)]
    t = lathe(pr, 56, ang=40)
    bead = lathe([(h + .0035, rr + s * .40), (h + .0045, rr + s * .43), (h + .0035, rr + s * .46)], 56)
    return merge([t, bead])
def barrel(rr, w, lip=.012):
    h = w / 2
    out = lathe([(h - .006, rr + .001), (h + .002, rr - .001), (h + .002, rr - .006), (h - .006, rr - .012), (h - .020, rr - .015)], 56)
    inn = lathe([(h - .020, rr - .015), (h - .06, rr - .026), (-h + .01, rr - .026), (-h, rr - .004)], 40)
    # 内面朝轴心
    for p in (out, inn):
        rad = p.V.copy(); rad[:, 0] = 0
    fl = lambda p: Part(p.V, p.N, p.F) if (p.N[:, 1:] * p.V[:, 1:]).sum() < 0 else Part(p.V, -p.N, p.F[:, ::-1])
    return fl(out), fl(inn)
def backplate(rr, w): return lathe([(-w / 2 + .03, rr - .026), (-w / 2 + .03, .0001)], 32)
def hubcap(x, r=.034, dome=.006):
    return lathe([(x - .03, r + .012), (x - .004, r + .008), (x, r), (x + dome * .7, r * .6), (x + dome, .0001)], 24)
def lugs(x, r, n=5, off=0, s=.0085):
    c = lathe([(x - .02, s), (x + .004, s), (x + .006, s * .6), (x + .0062, .0001)], 8); c.V[:, 1] += r; return around([c], n, off)
def disc(r, x=-.012):
    return merge([lathe([(x - .017, r * .52), (x - .017, r), (x + .017, r), (x + .017, r * .60), (x + .018, r * .58)], 48), lathe([(x + .018, r * .58), (x + .045, r * .54), (x + .048, .03)], 32)])
def caliper(r, ang, x=-.012, span=56, h=.052):
    t = np.radians(np.linspace(-span / 2, span / 2, 9)); G = []
    for k, a in enumerate(t):
        e = 1 - .25 * abs(k - 4) ** 3 / 64; r0, r1 = r * .60, r * 1.075; m = (r0 + r1) / 2; r0, r1 = m - (m - r0) * e, m + (r1 - m) * e; c, s = np.cos(a), np.sin(a)
        sec = [(x - h, r0), (x + h * .82, r0), (x + h, r0 + .012), (x + h, r1 - .018), (x + h * .8, r1), (x - h, r1)]
        G.append([(q, b * c, b * s) for q, b in sec])
    g = grid_part(np.array(G), closev=True); n = 6; V = g.V; F = [g.F]; T = np.array([(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5)]); F += [T[:, ::-1], T + 8 * n]
    p = Part(V, V * 0, np.concatenate(F)); return rot(crease(orient(p), 30), ang)

def wheel(ax, R, rim_r, w, style, disc_r, cal_ang, line=False):
    """返回 {part: Part}，名字带轴号后缀。"""
    rr = rim_r; o, i = barrel(rr, w); h = w / 2; X = h - .012; S = STYLES[style](rr, X)
    out = {'w_tire': tire(R, rr, w), 'w_rim': merge([o, *S['rim']]), 'w_barrel': merge([i, *[Part(p.V, np.tile([1., 0, 0], (len(p.V), 1)), np.concatenate([p.F, p.F[:, ::-1]])) for p in [backplate(rr, w)]]]), 'w_disc': disc(disc_r), 'w_caliper': caliper(disc_r, cal_ang)}
    if S.get('face'): out['w_face'] = merge(S['face'])
    if line: out['w_line'] = lathe([(h - .001, rr + .012), (h + .0032, rr + .0145), (h + .0045, rr + .018)], 56)
    return {f'{k}_{ax}': v for k, v in out.items()}

# ---------- 轮毂样式 ----------
def st_su7(rr, X):
    """五组 Y 形，辐面切削（SU7 / Max 20 寸风格）"""
    rim, face = [], []
    a, _ = spoke([.035, .10], [0, 0], [.026, .020], [X - .030, X - .016], .035); L = [a]
    for s in (-1, 1):
        b, f = spoke([.085, .15, rr - .012], [s * .004, s * .034, s * .062], [.012, .011, .013], [X - .018, X - .006, X - .001], .034); L.append(b); face.append(f)
        c, f2 = spoke([.17, rr - .012], [s * .044, s * .008 + s * .008], [.006, .008], [X - .008, X - .004], .02); L.append(c)
    return {'rim': [around(L, 5, 90), hubcap(X - .026), lugs(X - .03, .054, 5, 54)], 'face': [around(face, 5, 90)]}
def st_blade5(rr, X):
    """五辐星形切削面"""
    a, f = spoke([.035, .11, rr - .012], [0, 0, 0], [.024, .020, .030], [X - .03, X - .014, X - .001], .036)
    b, _ = spoke([.05, .13, rr - .012], [0, 0, 0], [.03, .032, .044], [X - .04, X - .024, X - .012], .03)
    return {'rim': [around([a, b], 5, 90), hubcap(X - .026), lugs(X - .036, .054, 5, 54)], 'face': [around([f], 5, 90)]}
def st_ultra(rr, X):
    """锻造五组双辐（全黑）"""
    L = [spoke([.03, .085], [0, 0], [.024, .022], [X - .036, X - .020], .035)[0]]
    for s in (-1, 1): L.append(spoke([.075, .13, rr - .012], [s * .008, s * .024, s * .034], [.012, .009, .0125], [X - .023, X - .008, X], .036)[0])
    for s in (-1, 1): L.append(spoke([.13, rr - .012], [s * .028, s * .085], [.0065, .010], [X - .010, X - .002], .030)[0])
    return {'rim': [around(L, 5, 90), hubcap(X - .030), lugs(X - .034, .054, 5, 54)]}
def st_turbine(rr, X):
    """六片旋刃（YU7 21 寸风格）"""
    a, f = spoke([.036, .11, rr - .012], [.0, .022, .070], [.022, .019, .026], [X - .030, X - .012, X - .001], .036)
    b, _ = spoke([.05, .13, rr - .012], [-.01, -.012, .02], [.018, .020, .034], [X - .042, X - .026, X - .014], .03)
    return {'rim': [around([a, b], 5, 90), hubcap(X - .026), lugs(X - .038, .056, 5, 54)], 'face': [around([f], 5, 90)]}
def st_gt10(rr, X):
    """五组双直辐，外端再分叉（YU7 GT 21 寸锻造）"""
    L, face = [spoke([.03, .075], [0, 0], [.026, .024], [X - .034, X - .022], .035)[0]], []
    for s in (-1, 1):
        b, f = spoke([.055, .13, rr - .010], [s * .013, s * .030, s * .056], [.015, .0125, .0150], [X - .026, X - .008, X], .038); L.append(b); face.append(f)
        c, f2 = spoke([.150, rr - .010], [s * .036, s * .112], [.0080, .0110], [X - .010, X - .001], .028); L.append(c); face.append(f2)
    return {'rim': [around(L, 5, 90), hubcap(X - .024, .030), lugs(X - .032, .052, 5, 54)], 'face': [around(face, 5, 90)]}
def st_gt3rs(rr, X):
    """中央锁止，七组 Y 形锻造"""
    L = [spoke([.03, .10], [0, 0], [.018, .013], [X - .055, X - .030], .035)[0]]
    for s in (-1, 1): L.append(spoke([.092, .15, rr - .010], [s * .003, s * .018, s * .044], [.0085, .0075, .0095], [X - .032, X - .014, X], .034)[0])
    nut = lathe([(X - .07, .046), (X - .022, .040), (X - .014, .034), (X - .014, .022), (X - .03, .018), (X - .03, .0001)], 20, ang=25)
    return {'rim': [around(L, 7, 90), nut]}
def st_mesh10(rr, X):
    """十组细密双辐，切削面（领克 03+ 19 寸风格）"""
    rim, face = [spoke([.03, .07], [0, 0], [.018, .015], [X - .034, X - .022], .03)[0]], []
    for s in (-1, 1):
        b, f = spoke([.055, .14, rr - .012], [s * .004, s * .016, s * .030], [.0075, .0062, .0080], [X - .024, X - .008, X - .001], .032); rim.append(b); face.append(f)
    return {'rim': [around(rim, 9, 90), hubcap(X - .024), lugs(X - .032, .054, 5, 54)], 'face': [around(face, 9, 90)]}
STYLES = {'su7': st_su7, 'blade5': st_blade5, 'ultra': st_ultra, 'turbine': st_turbine, 'gt10': st_gt10, 'gt3rs': st_gt3rs, 'mesh10': st_mesh10}
