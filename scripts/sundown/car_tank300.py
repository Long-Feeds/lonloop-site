"""坦克 300：非承载式方盒子越野。车身一个隐式体，前后保险杠各自一个隐式体，轮眉 / 踏板 / 备胎为附加件。"""
from cars import *
import wheels as WH

SPEC = dict(L=4.760, W=1.930, H=1.903, wheelR=.390, zf=1.375, zr_=-1.375, archR=(.45, .45), track=(.80, .80), tw=(.250, .250),
            style=dict(paint=0xd9601a, metal=.15, accent=0x2f3235, rim=0x17181a, face=0xd2d5d9, caliper=0x33363a))

def params():
    # 引擎盖：中间平台略高，两侧棱线，再落到翼子板肩部
    hood = lambda y: [(0, y), (.40, y + .004), (.545, y + .012), (.60, y - .004), (.70, y - .018), (.82, y - .026), (.92, y - .05), (1.1, y - .12)]
    flat_ = [(0, 1.272), (.80, 1.272), (.92, 1.262), (1.1, 1.20)]
    side = [(.35, .035), (.46, .018), (.62, .007), (.80, .001), (.92, .0), (1.05, .003), (1.17, .011), (1.30, .025), (1.5, .06)]
    return dict(zr=(-2.17, 2.07), top_sm=(.05, .016),
      top={2.10: hood(1.055), 1.95: hood(1.092), 1.5: hood(1.165), 1.0: hood(1.232), .80: hood(1.255), .60: flat_, -2.2: flat_},
      ins={2.0: side, -2.2: side}, plan=[(-2.2, .892), (-1.4, .900), (0, .902), (1.4, .900), (2.1, .890)],
      nose=[(.3, 1.97), (.6, 2.03), (.80, 2.050), (.95, 2.055), (1.04, 2.045), (1.12, 2.00), (1.25, 1.88)],
      tail=[(.3, -2.12), (.8, -2.155), (1.1, -2.150), (1.3, -2.125), (1.6, -2.055), (1.80, -2.005), (1.9, -1.98)],
      sweepF=[(0, 0), (.4, .010), (.65, .035), (.78, .070), (.85, .115), (.89, .18), (.93, .30), (1.0, .6)],
      sweepR=[(0, 0), (.4, .006), (.65, .020), (.78, .045), (.85, .090), (.89, .15), (.93, .26), (1.0, .55)],
      bottom=[(-2.2, .66), (-1.80, .62), (-1.55, .46), (1.55, .46), (1.80, .62), (2.1, .66)],
      roof=[(1.3, .80), (.86, 1.268), (.68, 1.455), (.405, 1.735), (.32, 1.792), (.18, 1.815), (-.4, 1.835), (-1.2, 1.832), (-2.0, 1.806), (-2.3, 1.795)], roof_sm=.022,
      wrap=[(-2.2, 0), (-.2, 0), (.3, .12), (1.2, .12)], crown=[(-2.2, .045), (1.2, .045)],
      gw=[(-2.3, .868), (-1.4, .878), (.2, .880), (1.2, .872)], belt=[(-2.2, 1.27), (1.2, 1.27)], tum=(.20, .16),
      ks=[(-2.2, .05), (2.1, .06)], kg=[(-2.2, .09), (.1, .075), (.5, .05), (1.2, .05)], ku=[(-2.2, .03), (1.2, .03)], kf=.045, kr=.05)

# 轮眉外 / 内轮廓（z, y），从车头一侧绕到车尾一侧；从侧视照片量得
FO = [(1.905, .74), (1.895, .80), (1.775, 1.000), (1.735, 1.018), (1.225, 1.022), (1.130, .975), (.760, .455)]
FI = [(1.800, .74), (1.790, .77), (1.685, .885), (1.640, .905), (1.235, .905), (1.135, .855), (.905, .455)]
RO = [(-.750, .455), (-1.115, .965), (-1.235, 1.022), (-1.640, 1.022), (-1.745, .985), (-1.880, .78), (-1.885, .72)]
RI = [(-.925, .455), (-1.120, .855), (-1.225, .905), (-1.585, .905), (-1.660, .878), (-1.785, .755), (-1.790, .72)]

def half(p):
    V, N, F, i = split(p.V, p.N, p.F, -p.V[:, 0]); q = Part(V, N, F[i]).compact(); q.V[:, 0] = np.maximum(q.V[:, 0], 0); return q
def toz(p, c, front=True):
    """lathe 件（轴向 x）转成朝车头 / 车尾"""
    R = rotm('y', -90 if front else 90); return Part(p.V @ R.T + np.array(c), p.N @ R.T, p.F)
def xat(S, y, z):
    y, z = np.broadcast_arrays(np.asarray(y, float), np.asarray(z, float)); xs = np.linspace(.4, 1.1, 141)
    f = np.array([S(np.full(y.size, x), y.ravel(), z.ravel()) for x in xs]); k = (f < 0).shape[0] - 1 - (f < 0)[::-1].argmax(0); k = np.minimum(k, 139); i = np.arange(y.size)
    a, b = f[k, i], f[k + 1, i]; return (xs[k] + (xs[1] - xs[0]) * a / (a - b)).reshape(y.shape)
def rounded(P, m, r=.03):
    """折线倒圆后重采样 m 点"""
    P = np.array(P, float); out = [P[0]]
    for a, b, c in zip(P[:-2], P[1:-1], P[2:]):
        u, v = a - b, c - b; lu, lv = np.linalg.norm(u), np.linalg.norm(v); d = min(r, lu * .45, lv * .45); p, q = b + u / lu * d, b + v / lv * d
        t = np.linspace(0, 1, 5)[:, None]; out += list((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q)
    out.append(P[-1]); return np.array(out)
def match(A, B, m):
    """两条同拓扑折线倒圆后按相同参数配对"""
    a, b = rounded(A, m, .05), rounded(B, m, .05); out = []
    for p in (a, b):
        q = [p[0]]
        for i in range(len(p) - 1):
            n = max(1, int(np.ceil(np.linalg.norm(a[i + 1] - a[i]) / m))); q += [p[i] + (p[i + 1] - p[i]) * k / n for k in range(1, n + 1)]
        out.append(np.array(q))
    return out
def tube(b, name, pts, r, sec=8, ry=None, up=(0, 1, 0)):
    P = [np.array(p, float) for p in pts]; t = np.linspace(0, 2 * np.pi, sec, endpoint=False) + np.pi / sec; k = 1 / np.cos(np.pi / sec); fr = []
    for i, q in enumerate(P):
        d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]; d /= np.linalg.norm(d); a = np.cross(up, d); a /= np.linalg.norm(a) + 1e-9; fr.append((q, a, np.cross(d, a), r * k, (ry or r) * k))
    b.add(name, sweep([(np.cos(a), np.sin(a)) for a in t], fr))

class Box(Shape):
    """和 Shape 相同，只是座舱侧面在腰线以下不再继续外扩，否则会从车门下半截鼓出来"""
    def __call__(s, x, y, z):
        T = s.deck(x, z); e = .02; sx = (s.deck(x + e, z) - s.deck(np.maximum(x - e, 0), z)) / (2 * e); sz = (s.deck(x, z + e) - s.deck(x, z - e)) / (2 * e)
        f = smax(x - s.side(y, z), (y - T) / np.sqrt(1 + np.minimum(sx * sx, .8) + sz * sz), s.ks(z)); zz = z + s.wrap(z) * x * x
        gy = (y - s.roof(zz) + s.crown(z) * x * x) / np.sqrt(1 + s.roof.slope(zz) ** 2); dy = np.maximum(y - s.belt(z), 0); gx = (x - s.gw(z) + s.tum[0] * dy + s.tum[1] * dy * dy) / np.sqrt(1 + s.tum[0] ** 2)
        f = smin(f, smax(gx, gy, s.kg(z)), s.ku(z))
        f = smax(f, (z - s.nose(y) + s.sf(x)) / np.sqrt(1 + np.minimum(s.nose.slope(y) ** 2 + s.sf.slope(x) ** 2, 3)), s.kf)
        f = smax(f, (s.tail(y) + s.sr(x) - z) / np.sqrt(1 + np.minimum(s.tail.slope(y) ** 2 + s.sr.slope(x) ** 2, 3)), s.kr); return smax(f, s.bot(z) - y, .03)

# ---------- 轮拱、轮眉 ----------
def flares(b, S):
    fine = Q['seg'] == 1
    for O, I in ((FO, FI), (RO, RI)):
        o, i = match(O, I, .035 if fine else .12)
        d = np.maximum(poly_sdf(b.V[:, [2, 1]], np.concatenate([i, [(i[-1][0], .30), (i[0][0], .30)]])) - .012, .5 - b.V[:, 0])
        b.cut('_hole', 'side', None, d=d); m = b.lab == b.names.index('_hole'); b.F, b.lab = b.F[~m], b.lab[~m]
        prof = [(0, -.012), (.0, .016), (.05, .030), (.18, .042), (.55, .056), (.90, .063), (.97, .061), (1., .052), (1.0, -.05)]
        G = []
        for v, h in prof:
            q = o + (i - o) * v; G.append(np.stack([xat(S, q[:, 1], q[:, 0]) + h, q[:, 1], q[:, 0]], 1))
        g = grid_part(np.array(G).transpose(1, 0, 2))
        if g.N[:, 0].mean() < 0: g = Part(g.V, -g.N, g.F[:, ::-1])
        b.add('accent', crease(g, 28))
        # 轮拱内衬
        e = 0 if I is FI else len(i); i = np.insert(i, e, (i[0 if e == 0 else -1][0], .43), 0)   # 内衬在保险杠一侧一直垂到底
        xo = np.where(i[:, 1] < .74, .90, xat(S, i[:, 1], i[:, 0]) - .03); L = np.array([[(x, max(y, .40), z) for x in (.55, xe)] for (z, y), xe in zip(i, xo)]); w = grid_part(L); c = np.array([0, .4, i[:, 0].mean()])
        if ((w.V - c) * w.N)[:, 1:].sum() > 0: w = Part(w.V, -w.N, w.F[:, ::-1])
        b.add('trim', crease(w, 50)); P = i; t = earclip(P); V = np.stack([np.full(len(P), .55), P[:, 1], P[:, 0]], 1); n = np.cross(V[t[0][1]] - V[t[0][0]], V[t[0][2]] - V[t[0][0]])
        b.add('trim', Part(V, np.tile([1., 0, 0], (len(V), 1)), t if n[0] > 0 else t[:, ::-1]))

# ---------- 保险杠 ----------
class Bump:
    def __init__(s, zf, prof, back_, top, bot, sg):
        s.zf, s.pr, s.back, s.top, s.bot, s.sg = Curve(zf, .02), Curve(prof, .01), back_, top, bot, sg
    def __call__(s, x, y, z):
        w = z * s.sg; f = smax(x - .957, (w - s.zf(x) - s.pr(y)) / np.sqrt(1 + np.minimum(s.zf.slope(x) ** 2, 4)), .05)
        f = smax(f, y - s.top(x), .025); f = smax(f, s.bot(x) - y, .03); return smax(f, s.back(y) - w, .01)
def bumper(b, kind):
    if kind == 'f':
        fld = Bump([(0, 2.200), (.50, 2.195), (.72, 2.150), (.85, 2.075), (.92, 1.985), (.97, 1.87)], [(.42, -.09), (.50, -.02), (.57, 0), (.69, 0), (.76, -.022), (.8, -.03)], lambda y: 1.80 - .15 * (y - .5), lambda x: .772 + 0 * x, lambda x: .452 + .05 * sstep(.6, .95, x), 1); q = Body(fld, (1.74, 2.2), xr=1.02, yr=(.38, .84))
    else:
        fld = Bump([(0, 2.285), (.62, 2.278), (.80, 2.235), (.89, 2.150), (.93, 2.06), (.97, 1.93)], [(.42, -.07), (.50, -.015), (.56, 0), (.69, 0), (.76, -.02), (.8, -.03)], lambda y: 1.80 + .25 * (.77 - y), lambda x: .772 + 0 * x, lambda x: .462 + .02 * sstep(.6, .95, x), -1); q = Body(fld, (-2.29, -1.74), xr=1.02, yr=(.38, .84))
    q.names[0] = 'accent'; q.S = fld; return q
def join(b, q):
    for n, ps in q.collect().items():
        for p in ps: b.add(n, p)

# ---------- 车轮 ----------
def tyre(R, rr, w):
    """全地形胎：胎冠四排花纹块 + 胎肩横向块"""
    if Q['seg'] < 1: return WH.tire(R, rr, w)
    h, s, g = w / 2, R - rr, .011; pr = [(-h + .012, rr - .004), (-h + .001, rr + .008), (-h - .004, rr + s * .34), (-h - .003, rr + s * .62), (-h + .004, rr + s * .84), (-h + .020, R - g), (-h * .3, R - g + .001)]
    ps = [lathe(pr + [(-x, r) for x, r in reversed(pr)], 56, ang=40)]; n = 30; B = []
    for x, wd, off, ln in ((-.090, .036, 0, .60), (-.033, .046, .5, .66), (.033, .046, 0, .66), (.090, .036, .5, .60)):
        q = box((x * w / .25, R - g * .5, 0), (wd * w / .25, g + .003, 2 * np.pi * R / n * ln), rotm('y', 14 * np.sign(x) * (1 if abs(x) < .05 else -1))); B.append(WH.rot(q, 360 / n * off))
    for sg in (-1, 1):
        q = box((sg * (h - .006), R - .024, 0), (.020, .034, 2 * np.pi * R / n * .52), rotm('z', sg * 24)); B.append(WH.rot(q, 180 / n * (sg > 0)))
    B = [Part(q.V, q.N, q.F[np.hypot(q.V[q.F][:, :, 1], q.V[q.F][:, :, 2]).max(1) > R - g + .001]).compact() for q in B]; ps.append(WH.around(B, n))
    ps.append(lathe([(h + .0035, rr + s * .40), (h + .0050, rr + s * .43), (h + .0050, rr + s * .52), (h + .0035, rr + s * .55)], 56)); return merge(ps)
def st_tank6(rr, X):
    """六组双肋宽辐"""
    L, F = [WH.spoke([.035, .09], [0, 0], [.028, .026], [X - .030, X - .020], .035)[0], WH.spoke([.07, .14, rr - .010], [0, 0, 0], [.026, .032, .046], [X - .032, X - .022, X - .012], .03)[0]], []
    for s in (-1, 1):
        a, f = WH.spoke([.062, .13, rr - .010], [s * .013, s * .021, s * .036], [.0110, .0135, .0190], [X - .020, X - .008, X - .001], .034); L.append(a); F.append(f)
    return {'rim': [WH.around(L, 6, 90), WH.hubcap(X - .016, .036), WH.lugs(X - .022, .056, 6, 60)], 'face': [WH.around(F, 6, 90)]}
WH.STYLES['tank6'] = st_tank6

def lamp(b, x, y, z):
    A = lambda n, prof, c=(0, 0), k=44: b.add(n, toz(lathe(prof, k), (x + c[0], y + c[1], z)))
    A('black', [(-.03, .124), (.014, .122), (.020, .116), (.016, .108), (-.012, .104)])
    A('housing', [(-.010, .108), (-.014, .070), (-.008, .0001)]); A('drl', [(-.010, .1035), (.004, .102), (.006, .098), (.004, .087), (-.010, .085)])
    A('chrome', [(-.012, .082), (-.002, .080), (-.002, .076), (-.012, .074)])
    for s in (-1, 1):
        b.add('chrome', ellipsoid((x, y + s * .040, z - .006), (.052, .024, .010), (.6, .6), 18, 8)); b.add('gap', ellipsoid((x, y + s * .040, z - .002), (.040, .015, .009), (.6, .6), 16, 8))
    A('lens', [(.008, .108), (.018, .090), (.024, .055), (.026, .0001)])

def build():
    S = Box(params()); sp = SPEC; b = Body(S, S.zr, xr=1.0, yr=(.35, 1.93)); fine = Q['seg'] == 1; flares(b, S)
    b.cut('trim', 'side', None, d=np.maximum(b.V[:, 1] - .757, 1.70 - np.abs(b.V[:, 2])))
    # ---- 玻璃（先切黑色密封条，再切玻璃）----
    W3 = [[(.515, 1.302, 1), (.485, 1.355), (.272, 1.655), (.215, 1.692), (-.215, 1.706), (-.240, 1.690), (-.262, 1.310), (-.250, 1.298, 1)],
          [(-.375, 1.300, 1), (-.385, 1.315), (-.405, 1.690), (-.425, 1.706), (-1.045, 1.712), (-1.090, 1.690), (-1.128, 1.345), (-1.095, 1.300), (-1.04, 1.296, 1)],
          [(-1.300, 1.345), (-1.292, 1.670), (-1.330, 1.712), (-1.820, 1.706), (-1.866, 1.668), (-1.922, 1.352), (-1.890, 1.312), (-1.345, 1.306)]]
    side = lambda V, N: .25 - N[:, 0]
    for P in W3:
        p = path(P); b.cut('black', 'side', p, lambda V, N: side(V, N), d=np.maximum(b.mask(b.V, b.N, 'side', p, side) - .011, .15 - b.V[:, 0])); b.cut('glass', 'side', p, side, on=('black',))
    b.cut('black', 'side', [(-.905, 1.75, 1), (-.915, 1.28, 1), (-.945, 1.28, 1), (-.935, 1.75, 1)], on=('glass',))
    ws = path([(-.1, .815, 1), (.45, .792), (.74, .728), (.765, .700), (.745, .640), (.672, .400), (.640, .378), (.40, .418), (-.1, .438, 1)]); up = lambda V, N: 1.25 - V[:, 1]
    b.cut('black', 'top', ws, d=b.mask(b.V, b.N, 'top', ws, up) - .012); b.cut('glass', 'top', ws, up, on=('black',))
    bk = back(-1.9); rg = path([(-.1, 1.330, 1), (.66, 1.330), (.705, 1.350), (.712, 1.385), (.655, 1.665), (.625, 1.695), (-.1, 1.712, 1)])
    b.cut('black', 'rear', rg, d=b.mask(b.V, b.N, 'rear', rg, bk) - .010); b.cut('glass', 'rear', rg, bk, on=('black',))
    # ---- 缝线 ----
    lo = lambda V, N: .44 - V[:, 1]
    b.line('side', [(.292, 1.735), (.53, 1.415), (.675, 1.255), (.722, 1.15), (.735, .95), (.735, .45, 1)], .0035, cond=lo)
    b.line('side', [(-.318, 1.765), (-.318, 1.30), (-.312, .8), (-.310, .45, 1)], .0035, cond=lo); b.line('side', [(-1.165, 1.765), (-1.200, 1.33), (-1.205, 1.18), (-1.19, 1.0, 1)], .0035)
    b.line('side', [(.292, 1.735, 1), (.20, 1.764), (-.318, 1.768), (-1.165, 1.765, 1)], .0030)
    b.line('side', [(1.02, 1.270, 1), (1.02, 1.130), (1.08, 1.100), (1.50, 1.062), (1.90, 1.024), (2.0, 1.014)], .0035, cond=lambda V, N: .60 - N[:, 0])
    b.line('top', [(-.1, .985, 1), (.55, .965), (.70, .985), (.80, 1.010), (.94, 1.02, 1)], .0035, cond=lambda V, N: .60 - np.maximum(N[:, 1], .95 * (V[:, 0] < .5)))
    b.line('front', [(-.1, 1.074, 1), (.60, 1.073), (.78, 1.058), (.87, 1.022), (.93, 1.004)], .0032, cond=lambda V, N: np.maximum(1.8 - V[:, 2], N[:, 0] - .60))
    b.line('side', rrect(-1.665, 1.105, .235, .150, 6., 28), .0030, closed=True, cond=lambda V, N: .7 - V[:, 0])
    b.line('rear', [(-.1, 1.768, 1), (.60, 1.752), (.690, 1.715), (.728, 1.60), (.752, 1.33), (.752, .80, 1)], .0035, cond=back(-1.85))
    b.cut('black', 'top', path([(.08, .860, 1), (.56, .845, 1), (.57, .905, 1), (.08, .920, 1)]), lambda V, N: 1.0 - V[:, 1], recess=.008, wall='black')
    for z in (.872, .888, .904) if fine else (): tube(b, 'trim', [(.09, S.y_at(.09, z) - .004, z), (.32, S.y_at(.32, z) - .004, z - .004), (.555, S.y_at(.555, z) - .004, z - .012)], .003, 4)
    # ---- 前脸 ----
    c = fwd(1.7); face = path([(-.1, .812, 1), (.68, .812), (.762, .830), (.800, .880), (.808, .945), (.800, 1.005), (.770, 1.043), (.70, 1.056), (-.1, 1.060, 1)])
    b.cut('gap', 'front', face, c, recess=.040, wall='black'); rim = path([(-.1, .820, 1), (.68, .820), (.755, .836), (.792, .884), (.800, .945), (.792, 1.000), (.764, 1.036), (.70, 1.048), (-.1, 1.052, 1)], False)
    ref = Q['ref']; Q['ref'] = 1; b.patch('black', 'front', ribbon([tuple(p) for p in rim[:-1:4]] + [tuple(rim[-1])], .020), .008, c, .05); Q['ref'] = ref
    for y in (.862, .910, .958, 1.006): slat(b, S, y, .535, out=.004, h=.022, depth=.045, name='accent')
    z0 = float(S.z_at(.655, .936)); lamp(b, .660, .936, z0 - .010)
    # 横贯大灯、伸到车角的日行灯条
    xs = [.600, .70, .79, .850, .888, .912]; zs = [z0 + .026, z0 + .020, float(S.z_at(.79, .95)) + .020, float(S.z_at(.85, .95)) + .018, float(S.z_at(.88, .95)) + .008, 1.885]
    tube(b, 'chrome', [(x, .950, z - .005) for x, z in zip(xs, zs)], .013, 4, .0175); tube(b, 'drl', [(x, .950, z + .003) for x, z in zip(xs, zs)], .011, 4, .0110)
    sh = np.array([(-.056, 1.010), (.056, 1.010), (.052, .950), (.043, .868), (-.043, .868), (-.052, .950)]); b.patch('chrome', 'front', sh, .020, c, .05); decal(b, 'hood', 'front', (0, .939), .112, .142, c, .0212, shape=sh)
    # ---- 前保险杠 ----
    q = bumper(b, 'f'); F = q.S; fz = lambda x, y: F.zf(x) + F.pr(y)
    q.cut('black', 'front', path([(.665, .548, 1), (.905, .560, 1), (.905, .672, 1), (.665, .672, 1)]), c, on=('accent',), recess=.022, wall='trim')
    q.patch('accent', 'front', path([(.500, .470, 1), (.612, .470, 1), (.612, .755, 1), (.500, .755, 1)]), .014, c, .02)
    q.cut('trim', 'front', path([(-.1, .468, 1), (.44, .468, 1), (.44, .530, 1), (-.1, .530, 1)]), c, on=('accent',), recess=.014, wall='trim')
    q.line('front', [(-.1, .700, 1), (.49, .700, 1)], .003, 'gap', c, on=('accent',)); q.line('front', [(.625, .700, 1), (.95, .700, 1)], .003, 'gap', c, on=('accent',))
    join(b, q); fx, fy = .755, .610; z = float(fz(fx, fy)) - .012
    for n, pr in (('black', [(-.02, .044), (.012, .042), (.014, .036), (.0, .034)]), ('chrome', [(.0, .035), (-.006, .020), (-.002, .0001)]), ('lens', [(.006, .035), (.012, .02), (.013, .0001)])): b.add(n, toz(lathe(pr, 28), (fx, fy, z)))
    plate(b, S, .610, z=float(fz(0, .61)) + .010)
    # 拖车钩、护板
    tube(b, 'chrome', [(.375, .505, 2.12), (.375, .505, 2.180), (.390, .505, 2.200), (.425, .505, 2.200), (.440, .505, 2.180), (.440, .505, 2.12)], .0095, 6)
    b.add('trim', prism([(1.72, .30), (1.98, .335), (2.11, .46), (2.10, .50), (1.72, .50)], 0, .62, 'x')); b.add('chrome', prism([(1.985, .326), (2.128, .462), (2.120, .472), (1.975, .338)], 0, .34, 'x', .004))
    for x in (.09, .20) if fine else (): b.add('gap', prism([(2.020, .3545), (2.100, .4305), (2.096, .436), (2.014, .360)], x, x + .055, 'x'))
    # ---- 车底：大梁、车桥、踏板 ----
    b.add('trim', prism([(-2.10, .44), (-2.10, .52), (1.95, .52), (1.95, .32), (.90, .30), (-.85, .30), (-1.05, .42)], .38, .48, 'x')); b.add('trim', box((.25, .40, 0), (.50, .10, 1.7))); b.add('trim', box((.20, .47, -1.95), (.40, .12, .30)))
    for zc in (1.375, -1.375): p = lathe([(0, .045), (.60, .040), (.66, .06), (.67, .0001)], 16); b.add('trim', Part(p.V + np.array([0, .385, zc]), p.N, p.F)); b.add('trim', half(ellipsoid((.10, .385, zc), (.15, .13, .14), (.8, .8), 16, 10)))
    b.add('trim', prism([(-.92, .43), (-.92, .52), (.90, .52), (.90, .43)], .52, .87, 'x'))
    st = np.array([(.80, .735), (.930, .725), (.958, .690), (.958, -.690), (.930, -.725), (.80, -.735)]); b.add('accent', prism(st, .372, .425, 'y', .008))
    for x in (.835, .868, .901) if fine else (): b.add('trim', box((x, .4262, 0), (.012, .006, 1.32)))
    for z in (.45, -.45): b.add('trim', box((.70, .40, z), (.24, .035, .05)))
    # ---- 把手、后视镜、行李架 ----
    for z in (-.150, -1.040):
        x = float(xat(S, 1.120, z)); b.cut('black', 'side', rrect(z, 1.118, .150, .062, 4., 24), recess=.012, wall='black'); b.add('trim', ellipsoid((x + .020, 1.122, z), (.013, .016, .108), (.5, .35), 18, 9)); b.add('trim', box((x + .004, 1.122, z + .080), (.036, .022, .030))); b.add('trim', box((x + .004, 1.122, z - .080), (.036, .022, .030)))
    mc = np.array([1.045, 1.345, .600]); m = ellipsoid(mc, (.092, .118, .072), (.38, .42), 28, 16, rotm('y', 5), lambda X: np.stack([X[..., 0] * (1 - .16 * np.clip(X[..., 2] / .072, 0, 1)), X[..., 1] * (1 - .16 * np.clip(X[..., 2] / .072, 0, 1)), np.maximum(X[..., 2], -.042)], -1))
    b.add('trim', crease(m, 40)); b.add('chrome', ellipsoid(mc + [.002, 0, -.043], (.080, .104, .004), (.38, .42), 24, 7, rotm('y', 5)))
    b.add('trim', prism([(.545, 1.205), (.655, 1.205), (.640, 1.250), (.560, 1.250)], .86, 1.075, 'x', .008))
    rx = .672; ry = lambda z: float(S.y_at(rx, z)); R = [(.02, -.012), (-.06, .030), (-.16, .084), (-.28, .096), (-.90, .094), (-1.55, .096), (-1.67, .084), (-1.77, .030), (-1.85, -.012)]
    tube(b, 'trim', [(rx, ry(z) + d - .010, z) for z, d in R], .021, 6, .0150)
    for z in (-.10, -1.73): b.add('trim', prism([(z - .10, ry(z) - .02), (z - .06, ry(z) + .056), (z + .06, ry(z) + .056), (z + .10, ry(z) - .02)], rx - .014, rx + .014, 'x'))
    fin = ellipsoid((0, 1.822, -1.80), (.020, .050, .085), (.9, .9), 16, 10, None, lambda X: np.stack([X[..., 0], np.maximum(X[..., 1], -.015), X[..., 2] - X[..., 1] * .7], -1)); b.add('black', half(fin))
    for x0, x1 in ((.06, .64), ):   # 雨刷
        P = [(x0 + (x1 - x0) * t, z) for t, z in ((0, .800), (.35, .775), (.7, .742), (1, .705))]; tube(b, 'trim', [(x, float(S.y_at(x, z)) + .012, z) for x, z in P], .006, 5)
    # ---- 车尾 ----
    ct = back(-1.93); L = path([(.775, .905, 1), (.872, .905, 1), (.886, .930), (.886, 1.170), (.872, 1.195, 1), (.775, 1.195, 1)])
    ref = Q['ref']; Q['ref'] = 1
    L = rrect(.830, 1.045, .128, .300, 9., 44); b.patch('black', 'rear', L, .016, ct, .022)
    b.patch('redlens', 'rear', rrect(.826, 1.045, .098, .270, 9., 44), .019, ct, .006)
    for x in (.791, .8145, .838, .8615): b.patch('tail', 'rear', rrect(x, 1.045, .0165, .236, 9., 24), .0205, ct, .004)
    b.patch('tail', 'rear', rrect(.826, 1.045, .088, .0165, 9., 24), .0206, ct, .004)
    Q['ref'] = ref
    b.patch('redlens', 'rear', rrect(0, 1.740, .22, .022, 8.), .003, ct, .004)
    q = bumper(b, 'r'); F = q.S; q.cut('black', 'rear', path([(-.1, .640, 1), (.330, .640, 1), (.345, .555, 1), (-.1, .555, 1)]), back(-1.9), on=('accent',), recess=.010, wall='trim')
    q.line('rear', [(-.1, .705, 1), (.95, .705, 1)], .003, 'gap', back(-1.9), on=('accent',)); q.patch('black', 'rear', rrect(.740, .600, .062, .125, 8., 24), .003, back(-1.9), .006); q.patch('tail', 'rear', rrect(.740, .600, .044, .104, 8., 24), .005, back(-1.9), .003); q.line('rear', [(.62, .705, 1), (.62, .46, 1)], .003, 'gap', back(-1.9), on=('accent',)); join(b, q)
    plate(b, S, .600, False, z=-float(F.zf(0) + F.pr(.60)) - .008)
    # 备胎：轮胎 + 亮黑罩 + 支架
    sy, sz = 1.125, -2.432; T = toz(tyre(.368, .250, .235), (0, sy, sz), False); b.add('trim', half(T)); b.add('trim', half(toz(lathe([(.02, .262), (.095, .262), (.100, .10), (.100, .0001)], 40), (0, sy, sz))))
    b.add('black', half(toz(lathe([(.02, .262), (.112, .256), (.121, .246), (.121, .238), (.113, .232), (.122, .16), (.126, .08), (.127, .0001)], 56), (0, sy, sz), False)))
    b.add('chrome', half(toz(lathe([(.112, .2525), (.1235, .2475), (.1235, .2430), (.114, .2400)], 56), (0, sy, sz), False)))
    b.add('trim', prism([(-2.10, .92), (-2.10, 1.27), (-2.36, 1.20), (-2.36, 1.0)], 0, .15, 'x', .006))
    ze = lambda x, y: float(S.z_at(x, y, False))
    # 左侧竖把手（驾驶位一侧）、右侧两个铰链：只出现在一边
    z = ze(.50, 1.09); H = Body.__new__(Body); H.parts = {}; tube(H, 'L_handle', [(.500, .955, z + .01), (.500, .975, z - .026), (.500, 1.09, z - .034), (.500, 1.205, z - .026), (.500, 1.225, z + .01)], .013, 6, .017, up=(1, 0, 0)); b.add('L_handle', H.parts['L_handle'][0])
    for y in (1.235, .862): b.add('L_hinge', box((-.752, y, ze(.752, y) - .010), (.060, .050, .030), None, .005))
    b.add('trim', box((.10, 1.735, ze(.1, 1.70) - .012), (.20, .016, .020), None, .003))
    word(b, 'tailU', 'rear', (.555, 1.262), .230, .046, ct, two=True); word(b, 'tailL', 'rear', (.560, .858), .250, .056, ct, two=True)
    interior(b, S, dict(belt=1.285, seat=.88, zs=-.42, dash=(.78, .36), rear=-1.18, hx=.37))
    wheels(b, sp, 'tank6', sp['tw'], (.236, .236), (.165, .160))
    for ax in (0, 1): b.parts[f'w_tire_{ax}'] = [tyre(sp['wheelR'], .236, sp['tw'][ax])]
    return b, S, sp
