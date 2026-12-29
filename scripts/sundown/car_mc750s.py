"""迈凯伦 750S：按公开尺寸（长 4569、高 1196、轴距 2670）与展车照片手工定义。"""
import wheels as _w
from cars import *

SPEC = dict(L=4.57, W=1.98, H=1.194, wheelR=.337, R2=(.328, .346), zf=1.335, zr_=-1.335, archR=(.360, .378), track=(.842, .820), tw=(.245, .305),
            style=dict(paint=0xff7a00, metal=.12, rim=0x17181b, face=0x34373c, caliper=0xff7a00, seat=0x26282c))

def st_mc750s(rr, X):
    """五组细 V 形双辐（19/20 寸十辐锻造）"""
    rim, face = [], []
    for s in (-1, 1):
        a, f = spoke([.030, .075, .150, rr - .010], [s * .006, s * .018, s * .044, s * .083], [.0125, .0092, .0070, .0110], [X - .030, X - .020, X - .008, X - .001], .034); rim.append(a); face.append(f)
    return {'rim': [_w.around(rim, 5, 90), _w.hubcap(X - .024, .030), _w.lugs(X - .034, .052, 5, 54)], 'face': [_w.around(face, 5, 90)]}
spoke = _w.spoke; _w.STYLES['mc750s'] = st_mc750s

# ---------- 车身曲面 ----------
def params():
    return dict(zr=(-2.17, 2.40), top_sm=(.08, .04),
      top={2.45: [(0, .43), (.4, .42), (.7, .39), (.9, .35), (1.1, .28)], 2.25: [(0, .545), (.35, .535), (.6, .515), (.8, .485), (.95, .43), (1.1, .34)], 2.05: [(0, .612), (.35, .60), (.55, .592), (.74, .598), (.88, .555), (1.1, .42)],
           1.75: [(0, .682), (.35, .672), (.50, .668), (.76, .768), (.90, .715), (1.1, .55)], 1.4: [(0, .742), (.36, .738), (.50, .738), (.77, .842), (.92, .785), (1.1, .64)], 1.0: [(0, .775), (.5, .775), (.78, .822), (.91, .765), (1.1, .65)],
           .6: [(0, .80), (.6, .80), (.74, .800), (.84, .790), (.93, .735), (1.1, .65)], .1: [(0, .83), (.6, .83), (.72, .828), (.83, .832), (.93, .775), (1.1, .69)], -.5: [(0, .87), (.6, .868), (.70, .868), (.82, .912), (.93, .85), (1.1, .73)],
           -1.0: [(0, .885), (.5, .885), (.62, .888), (.78, .965), (.92, .892), (1.1, .75)], -1.4: [(0, .88), (.44, .88), (.55, .90), (.76, .982), (.92, .900), (1.1, .75)], -1.8: [(0, .862), (.36, .870), (.50, .920), (.76, .972), (.91, .888), (1.1, .73)],
           -2.2: [(0, .850), (.36, .860), (.47, .920), (.76, .952), (.90, .866), (1.1, .71)]},
      ins={2.1: [(.1, .05), (.25, .01), (.4, .0), (.6, .01), (.75, .05), (1.0, .14)], 1.335: [(.1, .05), (.25, .02), (.5, .0), (.68, .006), (.80, .035), (1.1, .12)], .4: [(.10, .075), (.22, .025), (.36, .0), (.50, .006), (.66, .010), (.76, .022), (.86, .055), (1.1, .14)],
           -.45: [(.10, .075), (.22, .035), (.40, .012), (.58, .0), (.72, .002), (.84, .025), (.94, .06), (1.1, .14)], -1.335: [(.1, .05), (.3, .015), (.55, .0), (.73, .006), (.86, .035), (.96, .08), (1.1, .14)], -2.0: [(.1, .06), (.25, .02), (.42, .0), (.58, .004), (.72, .025), (.84, .05), (.95, .09), (1.1, .14)]},
      plan=[(-2.2, .90), (-1.9, .950), (-1.6, .974), (-1.335, .978), (-1.0, .965), (-.6, .938), (0, .920), (.6, .925), (1.0, .943), (1.335, .960), (1.65, .950), (1.95, .905), (2.2, .82), (2.45, .72)],
      nose=[(.06, 2.27), (.13, 2.31), (.20, 2.275), (.27, 2.285), (.36, 2.335), (.44, 2.340), (.50, 2.315), (.57, 2.235), (.68, 2.06)],
      tail=[(.06, -1.80), (.16, -1.95), (.28, -2.045), (.42, -2.095), (.56, -2.115), (.64, -2.105), (.69, -2.065), (.77, -1.995), (.84, -1.975), (.90, -2.01), (.96, -2.04), (1.05, -2.05)],
      sweepF=[(0, 0), (.3, .025), (.5, .08), (.7, .19), (.82, .315), (.92, .47), (1.1, .82)], sweepR=[(0, 0), (.3, .014), (.5, .045), (.7, .115), (.85, .215), (.95, .34), (1.1, .62)],
      bottom=[(-2.2, .17), (-1.7, .13), (-1, .11), (1.5, .105), (2.2, .10), (2.45, .10)],
      roof=[(2.5, .0), (1.55, .55), (1.32, .675), (1.12, .780), (.88, .905), (.60, 1.032), (.35, 1.120), (.12, 1.172), (-.10, 1.193), (-.32, 1.187), (-.65, 1.140), (-1.0, 1.062), (-1.35, .968), (-1.65, .880), (-1.95, .785), (-2.4, .62)],
      wrap=[(-2.2, -.12), (-1.2, -.08), (-.4, 0), (.1, .10), (.6, .32), (1.1, .42)], crown=[(-2.0, .10), (-1.2, .16), (-.3, .19), (.3, .16), (1.0, .05)],
      gw=[(-2.2, .36), (-1.8, .46), (-1.4, .575), (-1.0, .675), (-.6, .745), (0, .775), (.4, .772), (.8, .735), (1.1, .65), (1.35, .55)], belt=[(-2.2, .90), (-.5, .89), (.6, .82), (1.2, .78)], tum=(.42, .55),
      ks=[(-2.2, .08), (-1.5, .15), (0, .11), (1.0, .14), (1.7, .16), (2.3, .11)], kg=[(-2.2, .08), (-1.2, .10), (0, .10), (.6, .09), (1.2, .07)], ku=[(-2.2, .05), (-1.5, .05), (-.6, .04), (0, .035), (.8, .04), (1.2, .07)],
      kf=.085, kr=.042, flares=[(1.335, .328, .375, .014, .09), (-1.335, .346, .395, .014, .12)])

HL = [(.455, .468, 1), (.56, .545), (.68, .622), (.78, .664), (.855, .672), (.900, .640), (.912, .575), (.895, .505), (.845, .455), (.75, .428), (.60, .430)]
DLO = [(.93, .815, 1), (.60, .835), (.20, .862), (-.20, .902), (-.55, .948), (-.80, .990, 1), (-.55, 1.064), (-.30, 1.108), (-.05, 1.124), (.20, 1.104), (.45, 1.045), (.70, .950)]

class Shell(Body):
    """Body 的两处改良：法线取稍宽的差分（表格是线性插值，太窄会把格子印在高光上）；漆面自己简化并把翻面的三角形转回来"""
    def grad(s, V, e=.010): return super().grad(V, e)
    def normal(s, V, e=.010):
        g = s.grad(V, e); return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-12)
    def keep(s, name, p):
        p = unfold(simplify(p, .00025 if Q['seg'] == 1 else .003))   # 不足 60 面的小块不会再被简化；重合顶点导出时合并
        for j in range(0, len(p.F), 55): s.add(name, Part(p.V, p.N, p.F[j:j + 55]).compact())
    def collect(s):
        out = super().collect(); full = Q['seg'] == 1; ps = out['paint']; m = s.lab == 0; p = unfold(simplify(Part(s.V, s.N, s.F[m]).compact(), .0007 if full else .004)); F = p.F
        out['paint'] = [Part(p.V, p.N, F[j:j + 55]).compact() for j in range(0, len(F), 55)] + ps[1:]; return out
def unfold(p, lim=.6):
    """简化偶尔会留下立起来或翻面的细长三角形（看上去是一道黑缝）：和相邻三角形换一条对角线就平了"""
    F = [tuple(t) for t in p.F]; V, N = p.V, p.N
    def q(t):
        n = np.cross(V[t[1]] - V[t[0]], V[t[2]] - V[t[0]]); a = np.linalg.norm(n); m = N[list(t)].sum(0); return 1. if a < 1e-10 else float(n @ m / (a * np.linalg.norm(m) + 1e-12))
    for _ in range(6):
        E = {(t[i], t[(i + 1) % 3]): k for k, t in enumerate(F) for i in range(3)}; A = np.array(F); fn = np.cross(V[A[:, 1]] - V[A[:, 0]], V[A[:, 2]] - V[A[:, 0]]); m = N[A].sum(1)
        c = (fn * m).sum(1) / (np.linalg.norm(fn, axis=1) * np.linalg.norm(m, axis=1) + 1e-15); done = set(); hit = 0
        for k in np.where(c < lim)[0]:
            best = None
            for i in range(3):
                u, v, w = F[k][i], F[k][(i + 1) % 3], F[k][(i + 2) % 3]; j = E.get((v, u))
                if j is None or j in done or k in done or j == k: continue
                d = [x for x in F[j] if x not in (u, v)]
                if len(d) != 1 or (w, d[0]) in E or (d[0], w) in E: continue
                n = (w, u, d[0]), (d[0], v, w); g = min(q(n[0]), q(n[1])); o = min(q(F[k]), q(F[j]))
                if g > o + .02 and (best is None or g > best[0]): best = (g, j, n)
            if best: F[k], F[best[1]] = best[2]; done |= {k, best[1]}; hit += 1
        if not hit: break
    return Part(p.V, p.N, np.array(F))
def loft(G):
    """截面序列 [段, 点, 3] → 闭合体，两端封口朝向自动对齐"""
    G = np.array(G); n = G.shape[1]; g = grid_part(G, closev=True); m = (len(G) - 1) * n; e = {(t[i], t[(i + 1) % 3]) for t in g.F for i in range(3)}; F = [g.F]; T = np.array([(0, i, i + 1) for i in range(1, n - 1)])
    for k in (T, T + m): F.append(k[:, ::-1] if any((t[i], t[(i + 1) % 3]) in e for t in k for i in range(3)) else k)
    return crease(orient(Part(g.V, g.V * 0, np.concatenate(F))), 30)
def dent(b, pts, depth, wall='gap', on=('paint', 'carbon', 'gap')):
    """侧面硬边凹坑：沿轮廓精确切开，内部按 depth(y,z) 向内压，边界补侧壁（比在隐式场里挖更利落）"""
    d = b.mask(b.V, b.N, 'side', pts); D0 = lambda P: depth(P[:, 1], P[:, 2]); e = .002
    for i in [b.names.index(o) for o in on if o in b.names]:
        m = b.lab == i; f = b.F[m]; dd = np.concatenate([d, np.zeros(len(b.V) - len(d))]) if len(b.V) > len(d) else d
        b.V, b.N, f2, ins = split(b.V, b.N, f, dd); rest = f2[~ins]; b.F = np.concatenate([b.F[~m], rest]); b.lab = np.concatenate([b.lab[~m], np.full(len(rest), i)])
        if not ins.any(): continue
        q = Part(b.V, b.N, f2[ins]).compact(); y, z = q.V[:, 1], q.V[:, 2]; q.N = b.normal(q.V, .016); k = np.maximum(q.N[:, 0], .2); t = depth(y, z)
        n = np.stack([np.ones_like(y), q.N[:, 1] / k + (depth(y + e, z) - depth(y - e, z)) / (2 * e), q.N[:, 2] / k + (depth(y, z + e) - depth(y, z - e)) / (2 * e)], 1); n /= np.linalg.norm(n, axis=1, keepdims=True)
        b.keep(b.names[i], Part(q.V - t[:, None] * [1, 0, 0], n, q.F))
        E = border(q.F); E = E[np.maximum(t[E[:, 0]], t[E[:, 1]]) > .003]
        if not len(E): continue
        A, B = q.V[E[:, 0]], q.V[E[:, 1]]; A2, B2 = A - t[E[:, 0]][:, None] * [1, 0, 0], B - t[E[:, 1]][:, None] * [1, 0, 0]
        n = np.cross(B - A, [1., 0, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        c = q.V[q.F].mean(1); key = {tuple(sorted(x)): j for j, tr in enumerate(q.F) for x in ((tr[0], tr[1]), (tr[1], tr[2]), (tr[2], tr[0]))}
        g = c[[key[tuple(sorted(x))] for x in E]] - A; fl = (n * g).sum(1) < 0; n[fl] *= -1; m_ = len(A); j = np.arange(m_)
        V = np.concatenate([A, B, B2, A2]); F = np.concatenate([np.stack([j, j + m_, j + 2 * m_], 1), np.stack([j, j + 2 * m_, j + 3 * m_], 1)]); N = np.concatenate([n] * 4)
        cr = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fl = (cr * N[F[:, 0]]).sum(1) < 0; F[fl] = F[fl][:, ::-1]; b.add(wall, Part(V, N, F))

CR = Curve([(1.0, .72), (.94, .665), (.86, .57), (.74, .475), (.56, .410), (.36, .385), (.1, .383), (-.2, .405), (-.6, .45)], .015)
def bowl(y, z):
    """车门下沿那道折线以上的凹面"""
    t = np.maximum(y - CR(z), 0); return .052 * np.exp(-(t / .21) ** 1.5) * sstep(.965, .84, z) * sstep(-.54, .25, z) * sstep(.84, .60, y)

def bar(b, name, xs, fn, sec):
    """沿 x 扫掠的条：fn(x) → (y, z)，sec 是 (dz, dy) 截面"""
    b.add(name, sweep(sec, [((x, *fn(x)), (0, 0, 1), (0, 1, 0), 1, 1) for x in xs]))
def hexes(b, S, poly, dep, w=.040, h=.026):
    """尾部蜂窝网：底色当筋，逐格贴黑色六边形"""
    if Q['seg'] < 1: return
    a = np.radians([0, 60, 120, 180, 240, 300]); hx = np.stack([np.cos(a) * w * .445, np.sin(a) * h / np.sqrt(3) * 2 * .43], 1); V, N, F = [], [], []
    for i in range(int(.9 / (w * .75))):
        for y in np.arange(.60, .86, h) + (h / 2 if i % 2 else 0):
            c = np.array([i * w * .75, y]); P = c + hx
            if poly_sdf(P * [1, 1], poly).max() > -.0015 or np.hypot(c[0] / .185, (y - .757) / .088) < 1: continue
            P = np.concatenate([[c], P]); P[:, 0] = np.maximum(P[:, 0], 0); k = len(V) * 7
            q = np.array([(x, yy, S.z_at(x, yy, False)) for x, yy in P]); n = b.normal(q); V.append(q - n * dep); N.append(n); F += [(k, k + 1 + (j + 1) % 6, k + 1 + j) for j in range(6)]
    V, N, F = np.concatenate(V), np.concatenate(N), np.array(F); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fl = (fn * N[F[:, 0]]).sum(1) < 0; F[fl] = F[fl][:, ::-1]
    F = F[np.linalg.norm(fn, axis=1) > 1e-9]; b.add('gap', Part(V, N, F))
def exhaust(b, _, y, z, rx=.128, ry=.056):
    """中央高位排气：黑色罩壳 + 金属椭圆口，内分左右两根管"""
    n = 26 if Q['seg'] == 1 else 11; a = np.linspace(-np.pi / 2, np.pi / 2, n); e = lambda c: np.sign(c) * np.abs(c) ** .62
    def ring(prof, name):
        G = np.array([[(max((rx + o) * e(np.cos(t)), 0), y + (ry + o) * e(np.sin(t)), z + w) for o, w in prof] for t in a]); p = grid_part(G)
        if (p.N[:len(prof), 1]).sum() > 0 and prof[0][0] > 0: p = Part(p.V, -p.N, p.F[:, ::-1])
        b.add(name, crease(p, 40))
    ring([(.034, .14), (.030, .035), (.022, .010), (.010, .004)], 'black'); ring([(.010, .004), (.006, -.008), (.000, -.010), (-.006, -.006), (-.010, .010), (-.012, .11)], 'housing')
    c = np.array([(max((rx - .010) * e(np.cos(t)), 0), y + (ry - .010) * e(np.sin(t)), z + .10) for t in a]); V = np.concatenate([[(0, y, z + .10)], c]); i = np.arange(1, n)
    F = np.stack([0 * i, i, i + 1], 1); F = F if np.cross(V[F[3, 1]] - V[0], V[F[3, 2]] - V[0])[2] < 0 else F[:, ::-1]; b.add('gap', Part(V, np.tile([0, 0, -1.], (len(V), 1)), F))
    b.add('housing', lathe_z(.060, y, z + .028, .044, .07)); b.add('trim', box((.006, y, z + .06), (.010, ry * 1.8, .06)))
def lathe_z(x, y, z, r, L):
    p = lathe([(0, r), (-.003, r - .003), (0, r - .006), (L, r - .008)], 24, ang=50); V = np.stack([p.V[:, 1] + x, p.V[:, 2] + y, p.V[:, 0] + z], 1); q = Part(V, vnormals(V, p.F), p.F)
    m = V[:, 2] > z + L * .5; s = ((q.V[m, :2] - [x, y]) * q.N[m, :2]).sum(); return q if s < 0 else Part(q.V, -q.N, q.F[:, ::-1])

def build():
    S = Shape(params()); sp = SPEC; b = Shell(S, S.zr, .0120 if Q['seg'] == 1 else None); m = (b.V[:, 2] > 1.7) & (b.V[:, 1] < .40); b.N[m] = b.normal(b.V[m], .024); arches(b, S, sp)
    # ---- 座舱 ----
    b.cut('glass', 'side', DLO, lambda V, N: .22 - N[:, 0])
    b.cut('black', 'side', [(-.255, 1.3, 1), (-.33, .8, 1), (-.40, .8, 1), (-.325, 1.3, 1)], on=('glass',))
    b.cut('glass', 'top', [(-.1, 1.275, 1), (.3, 1.235), (.50, 1.150), (.62, 1.04), (.645, .93), (.612, .70), (.565, .48), (.53, .36), (.46, .305), (.3, .315), (-.1, .330, 1)], lambda V, N: .72 - V[:, 1])
    g = Curve([(1.5, .70), (1.2, .745), (.95, .812), (.70, .925), (.45, 1.02), (.20, 1.08), (-.05, 1.10), (-.30, 1.08), (-.55, 1.03), (-.80, .965), (-1.0, .94)], .02)
    b.cut('glass', 'top', [(-.1, -.44, 1), (.34, -.45, 1), (.40, -.52), (.36, -1.05), (.33, -1.13, 1), (-.1, -1.15, 1)], lambda V, N: .9 - V[:, 1])
    b.cut('glass', 'top', [(.45, -.47, 1), (.555, -.50, 1), (.60, -.82), (.565, -1.08, 1), (.415, -1.10, 1), (.44, -.80)], lambda V, N: .925 - V[:, 1])
    V = b.V; d = np.maximum.reduce([g(V[:, 2]) - V[:, 1], V[:, 2] + .44 * V[:, 0] ** 2 - 1.315, -1.0 - V[:, 2], V[:, 0] - .78]); b.cut('black', 'top', None, d=d)
    COVER = [(-.1, -.95, 1), (.72, -.95, 1), (.64, -1.15), (.50, -1.45), (.38, -1.70), (.33, -1.90), (.33, -2.10, 1), (-.1, -2.10, 1)]
    b.cut('black', 'top', COVER, lambda V, N: np.maximum(.83 - V[:, 1], .35 - N[:, 1]))
    b.cut('gap', 'top', [(.752, -.46, 1), (.778, -.64), (.782, -.74), (.765, -.95), (.70, -1.25), (.60, -1.56, 1), (.570, -1.54), (.620, -1.20), (.66, -.92), (.700, -.70)], lambda V, N: .8 - V[:, 1], recess=.035, wall='black')
    # ---- 车侧 ----
    dent(b, [(.965, .70, 1)] + [(z, float(CR(z))) for z in np.linspace(.94, -.55, 22)] + [(-.55, .84, 1), (.965, .84, 1)], bowl, 'paint', on=('paint',))
    b.line('side', [(.66, .825), (.80, .775), (.90, .70), (.925, .60), (.955, .46), (.955, .20)])
    b.line('side', [(-.36, .925), (-.45, .82), (-.50, .66), (-.485, .45), (-.42, .20)])
    b.cut('black', 'side', [(1.20, .150, 1), (-1.20, .165, 1), (-1.20, 0, 1), (1.20, 0, 1)], lambda V, N: np.maximum(V[:, 2] - 1.15, -1.15 - V[:, 2]))
    b.cut('gap', 'side', [(-.46, .300, 1), (-.60, .285), (-.80, .185, 1), (-.62, .175), (-.50, .22)], recess=.05, wall='trim')
    # ---- 车头 ----
    b.cut('black', 'top', [(.500, 1.52), (.535, 1.495), (.562, 1.53), (.525, 1.67), (.460, 1.83), (.435, 1.81), (.470, 1.65)], lambda V, N: .5 - V[:, 1], recess=.018)
    b.line('top', [(-.1, 2.205, 1), (.18, 2.19), (.32, 2.10), (.40, 1.95), (.445, 1.81)], cond=lambda V, N: .4 - V[:, 1])
    b.line('top', [(.535, 1.50), (.60, 1.30), (.655, 1.06)], cond=lambda V, N: .4 - V[:, 1])
    cz = fwd(1.55)
    b.cut('trim', 'front', HL, cz, recess=.040, wall='black')
    led = [(.52, .474), (.66, .500), (.79, .535), (.885, .580)]
    b.patch('carbon', 'front', ribbon(led, [.020, .036, .040, .034]), -.012, cz, .03); b.patch('drl', 'front', ribbon(led, [.008, .014, .017, .013]), -.007 + .006 * (Q['seg'] < 1), cz, .006)
    b.patch('black', 'front', [(.62, .560, 1), (.72, .622), (.80, .648), (.855, .650), (.885, .622), (.875, .598), (.77, .573)], -.012, cz, .03)
    for x0, y0 in ((.715, .590), (.765, .603), (.815, .614)): b.patch('chrome', 'front', [(x0, y0, 1), (x0 + .034, y0 + .008, 1), (x0 + .034, y0 + .026, 1), (x0, y0 + .018, 1)], -.009, cz, .004)
    b.cut('gap', 'front', [(.555, .285, 1), (.66, .290), (.80, .245, 1), (.795, .215), (.68, .212)], fwd(1.6), recess=.05, wall='gap')
    b.cut('black', 'side', [(1.575, .612, 1), (1.655, .602, 1), (1.77, .47), (1.862, .335), (1.845, .295), (1.70, .290, 1), (1.62, .29, 1)], lambda V, N: .6 - V[:, 0], recess=.012)
    # 前唇
    ly = Curve([(0, .150), (.30, .145), (.52, .098), (.75, .092), (.92, .100), (1.2, .112), (1.6, .125)], .03); xs = np.linspace(0, .80, 22); P = [(x, S.z_at(x, .15)) for x in xs]
    P += [(S.x_at(.15, w), w) for w in np.linspace(P[-1][1] - .035, 1.712, 10)]; P = np.array(P); L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))]); L2 = np.linspace(0, L[-1], 40)
    P = np.stack([gaussian_filter1d(np.interp(L2, L, P[:, i]), 1.2, mode='nearest') for i in (0, 1)], 1); P[0, 0] = 0; d = np.gradient(P, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); N = np.stack([-d[:, 1], d[:, 0]], 1); N[0] = (0, 1); G = []
    for p, n, l in zip(P, N, L2):
        y = float(ly(l)); o = .058 - .046 * sstep(.62, 1.05, l); f = lambda k, h: (max(p[0] + n[0] * k, 0), h, p[1] + n[1] * k); G.append([f(o, y), f(o + .002, y + .014), f(-.010, y + .050), f(-.09, y + .050), f(-.09, y - .004)])
    b.add('paint', loft(G))
    front_lip(b, S, .116, out=.036, h=.018, depth=.2, name='trim', xmax=.43)
    plate(b, S, .400)
    # ---- 车尾 ----
    bl = back(-1.55)
    MESH = [(-.1, .668, 1), (.30, .672), (.52, .692), (.70, .738), (.860, .808, 1), (.70, .794), (.50, .794), (.30, .814, 1), (-.1, .818, 1)]
    b.cut('housing', 'rear', MESH, bl, recess=.020, wall='black'); hexes(b, S, path(MESH), .0150)
    b.cut('black', 'rear', [(.28, .822, 1), (.50, .803), (.70, .803), (.865, .816, 1), (.900, .862, 1), (.75, .858), (.55, .848), (.33, .840, 1), (.33, .96, 1), (-.1, .96, 1), (-.1, .818, 1)], bl)
    b.patch('redlens', 'rear', [(.34, .822, 1), (.52, .815), (.70, .818), (.862, .830, 1), (.880, .852, 1), (.75, .848), (.55, .838), (.34, .830, 1)], .010, bl, .010)
    b.patch('tail', 'rear', ribbon([(.35, .826), (.52, .826), (.70, .832), (.868, .843)], [.004, .008, .010, .008]), .013, bl, .003)
    b.cut('gap', 'rear', [(.45, .872, 1), (.60, .908), (.75, .922), (.850, .902, 1), (.80, .884), (.62, .872)], bl, recess=.035, wall='trim')
    exhaust(b, 0, .757, S.z_at(0, .70, False) - .012)
    LOW = [(-.1, .592, 1), (.27, .590), (.36, .560), (.62, .350), (.76, .235), (.90, .170, 1), (.90, 0, 1), (-.1, 0, 1)]
    b.cut('black', 'rear', LOW, bl, recess=.02)
    b.patch('gap', 'rear', [(-.1, .405, 1), (.46, .405, 1), (.60, .290, 1), (.70, .215, 1), (-.1, .215, 1)], -.018, bl)
    b.cut('black', 'rear', [(.735, .335, 1), (.80, .395), (.885, .425, 1), (.915, .29, 1), (.90, .255), (.75, .262)], bl, recess=.035, wall='trim')
    b.patch('tail', 'rear', [(.30, .480, 1), (.455, .473, 1), (.475, .448, 1), (.30, .452, 1)], -.010, bl, .012)
    zr = lambda x, y: S.z_at(x, max(y, .16), False)
    for y, x1 in ((.345, .53), (.285, .60)): bar(b, 'black', np.linspace(0, x1, 8), lambda x: (y, zr(x, y) + .026), [(.03, -.005), (-.022, -.004), (-.022, .004), (.03, .006)])
    lip = lambda x: (.182 + .016 * np.exp(-((x - .42) / .16) ** 2) - .016 * sstep(.6, .88, x), zr(x, .24) - .012 + .03 * sstep(.6, .88, x))
    bar(b, 'carbon', np.linspace(0, .88, 16), lip, [(.14, -.012), (-.02, -.006), (-.026, .004), (-.01, .010), (.14, .012)])
    for x, h in ((.13, .40), (.33, .40), (.53, .34)):
        z0 = zr(x, .3); b.add('black', prism([(z0 + .06, h), (z0 + .016, h), (z0 - .006, .21), (z0 + .004, .135), (z0 + .12, .135)], x - .006, x + .006, 'x', .0015))
    plate(b, S, .505, False)
    # ---- 尾翼 ----
    def fn(t): return ((.835 * t, 1.000 + .014 * np.sin(np.pi * min(t * 1.1, 1)) ** 2 + .020 * t * t - .050 * sstep(.80, 1.02, t), -2.045 + .035 * t ** 3), .25 + .05 * sstep(.1, .8, t) - .15 * sstep(.82, 1.02, t), -9 - 4 * t)
    wing(b, None, fn, 25, 'paint')
    b.add('black', prism(path([(-1.90, .84, 1), (-1.965, .965), (-2.00, 1.005, 1), (-2.09, .990, 1), (-2.03, .90), (-2.02, .84, 1)]), .265, .315, 'x', .004))
    # ---- 车标 / 字标 / 内饰 / 后视镜 / 车轮 ----
    badge(b, 'hood', 'top', (0, 2.155), .130, .030, .4, e=8.); word(b, 'tail', 'rear', (0, .635), .20, .036, back(-1.9)); word(b, 'side', 'side', (.865, .700), .105, .026, lambda V, N: .6 - V[:, 0])
    interior(b, S, dict(belt=.835, seat=.29, zs=-.22, dash=(.98, .48), hx=.36))
    mirror(b, (1.00, .925, .44), (.076, .052, .095), cap='black', base='black', stalk=(-.17, -.095, .06))
    wheels(b, sp, 'mc750s', sp['tw'], (.258, .272), (.195, .19)); return b, S, sp
