"""落日狂飙车模工具箱：隐式曲面车身 → 等值面网格 → 按投影轮廓切分材质 → 简化 → 量化导出。

坐标：x 车右侧（只建 x>=0 半边，网页端镜像），y 向上（地面 0），z 车头方向（0 = 轴距中点），单位米。
"""
import json, struct
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d, gaussian_filter, map_coordinates
from skimage.measure import marching_cubes
import ctypes as C
import meshoptimizer as mo
from meshoptimizer._loader import lib as _lib
_lib.meshopt_simplifyWithAttributes.argtypes = [C.c_void_p, C.c_void_p, C.c_size_t, C.c_void_p, C.c_size_t, C.c_size_t, C.c_void_p, C.c_size_t, C.c_void_p, C.c_size_t, C.c_void_p, C.c_size_t, C.c_float, C.c_uint, C.c_void_p]
_lib.meshopt_simplifyWithAttributes.restype = C.c_size_t

# ---------- 曲线 / 表 ----------
class Curve:
    """过控制点的保形曲线，再做高斯平滑，保证高光连续。"""
    def __init__(s, pts, sm=0.05, ext=0.0):
        p = np.array(sorted(pts), float); s.a, s.b, s.h = p[0, 0] - .5, p[-1, 0] + .5, .004
        t = np.arange(s.a, s.b + s.h, s.h)
        f = PchipInterpolator(p[:, 0], p[:, 1], extrapolate=False)
        d0, d1 = f.derivative()(p[0, 0]), f.derivative()(p[-1, 0])
        v = f(np.clip(t, p[0, 0], p[-1, 0]))
        v = v + np.where(t < p[0, 0], (t - p[0, 0]) * d0, 0) + np.where(t > p[-1, 0], (t - p[-1, 0]) * d1, 0)
        s.v = gaussian_filter1d(v, sm / s.h, mode='nearest') if sm else v
        s.t = t; s.d = np.gradient(s.v, s.h)
    def __call__(s, x): return np.interp(x, s.t, s.v)
    def slope(s, x): return np.interp(x, s.t, s.d)

class Table:
    """二维表：若干站位 {u: [(v, 值)...]}，站位间保形插值。返回 f(u, v)。"""
    def __init__(s, st, urange, vrange, sm=(.06, .03), h=(.02, .01)):
        us = sorted(st); s.u0, s.v0, s.hu, s.hv = urange[0], vrange[0], *h
        s.u = np.arange(urange[0], urange[1] + h[0], h[0]); s.v = np.arange(vrange[0], vrange[1] + h[1], h[1])
        rows = np.array([Curve(st[k], 0)(s.v) for k in us])
        if len(us) == 1: T = np.repeat(rows, len(s.u), 0)
        else: T = PchipInterpolator(us, rows, axis=0)(np.clip(s.u, us[0], us[-1]))
        s.T = gaussian_filter(T, (sm[0] / h[0], sm[1] / h[1]), mode='nearest')
    def __call__(s, u, v):
        c = np.array([(np.ravel(u) - s.u0) / s.hu, (np.ravel(v) - s.v0) / s.hv])
        return map_coordinates(s.T, c, order=1, mode='nearest').reshape(np.shape(u))

def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / np.maximum(k, 1e-6)
    return np.maximum(a, b) + h ** 3 * k / 6
def smin(a, b, k): return -smax(-a, -b, k)
def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------- 轮廓 ----------
def path(pts, closed=True, n=10):
    """点 (a,b) 平滑，(a,b,1) 尖角；Catmull-Rom 采样。"""
    P = [np.array(p[:2], float) for p in pts]; C = [len(p) > 2 and p[2] for p in pts]; N = len(P); out = []
    for i in range(N if closed else N - 1):
        p1, p2 = P[i], P[(i + 1) % N]
        if C[i] and C[(i + 1) % N]: out.append(p1[None]); continue
        p0 = P[i - 1] if (closed or i > 0) else 2 * p1 - p2
        p3 = P[(i + 2) % N] if (closed or i + 2 < N) else 2 * p2 - p1
        m1 = (p2 - p1) if C[i] else (p2 - p0) * .5 * min(1, 2 * np.linalg.norm(p2 - p1) / (np.linalg.norm(p2 - p0) + 1e-9))
        m2 = (p2 - p1) if C[(i + 1) % N] else (p3 - p1) * .5 * min(1, 2 * np.linalg.norm(p2 - p1) / (np.linalg.norm(p3 - p1) + 1e-9))
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        out.append((2*t**3-3*t**2+1)*p1 + (t**3-2*t**2+t)*m1 + (-2*t**3+3*t**2)*p2 + (t**3-t**2)*m2)
    if not closed: out.append(P[-1][None])
    return np.concatenate(out)

def segdist(q, A, B):
    best = np.full(len(q), 1e9)
    for a, b in zip(A, B):
        d = b - a; L = d @ d + 1e-12
        t = np.clip(((q - a) @ d) / L, 0, 1); e = q - a - t[:, None] * d
        best = np.minimum(best, (e * e).sum(1))
    return np.sqrt(best)

def poly_sdf(q, poly):
    A, B = poly, np.roll(poly, -1, 0)
    lo, hi = poly.min(0) - .12, poly.max(0) + .12
    out = np.maximum(np.maximum(lo - q, q - hi).max(1) + .12, .12)
    near = ((q > lo) & (q < hi)).all(1); p = q[near]
    if not len(p): return out
    d = segdist(p, A, B); ins = np.zeros(len(p), bool)
    for a, b in zip(A, B):
        c = (a[1] > p[:, 1]) != (b[1] > p[:, 1])
        with np.errstate(divide='ignore', invalid='ignore'):
            ins ^= c & (p[:, 0] < (b[0] - a[0]) * (p[:, 1] - a[1]) / (b[1] - a[1] + 1e-30) + a[0])
    out[near] = np.where(ins, -d, d); return out

Q = {'h': .014, 'ref': 2, 'seg': 1.}   # 网格密度：主模型 / 远景简模共用一套造型代码
VIEW = {'side': (2, 1), 'sidefull': (2, 1), 'front': (0, 1), 'rear': (0, 1), 'top': (0, 2)}

# ---------- 网格 ----------
class Part:
    def __init__(s, V, N, F): s.V, s.N, s.F = V, N, F
    def compact(s):
        u, inv = np.unique(s.F, return_inverse=True)
        return Part(s.V[u], s.N[u], inv.reshape(-1, 3))

def split(V, N, F, d):
    """按标量场 d 切三角形；返回 (V,N,F,inside)。"""
    s = d < 0; k = s[F].sum(1)
    keep = F[(k == 0) | (k == 3)]; kin = (k == 3)[(k == 0) | (k == 3)]
    cut = F[(k == 1) | (k == 2)]
    if not len(cut): return V, N, keep, kin
    sc = s[cut]; one = sc.sum(1) == 1
    lone = np.where(one, sc.argmax(1), (~sc).argmax(1))
    i = np.arange(len(cut)); a, b, c = cut[i, lone], cut[i, (lone + 1) % 3], cut[i, (lone + 2) % 3]
    E = np.concatenate([np.stack([a, b], 1), np.stack([a, c], 1)]); Es = np.sort(E, 1)
    u, inv = np.unique(Es, axis=0, return_inverse=True); inv = inv.ravel()
    t = np.clip(d[u[:, 0]] / (d[u[:, 0]] - d[u[:, 1]]), .0, 1.)[:, None]
    nv = V[u[:, 0]] * (1 - t) + V[u[:, 1]] * t; nn = N[u[:, 0]] * (1 - t) + N[u[:, 1]] * t
    nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
    m = len(a); ab, ac = inv[:m] + len(V), inv[m:] + len(V)
    T = np.concatenate([np.stack([a, ab, ac], 1), np.stack([ab, b, c], 1), np.stack([ab, c, ac], 1)])
    I = np.concatenate([one, ~one, ~one])
    return np.concatenate([V, nv]), np.concatenate([N, nn]), np.concatenate([keep, T]), np.concatenate([kin, I])

class Body:
    def __init__(s, field, zr, h=None, xr=1.12, yr=(.05, 1.75)):
        s.field = field; h = h or Q['h']
        x = np.arange(-h * 2, xr, h); y = np.arange(yr[0], yr[1], h); z = np.arange(zr[0] - .1, zr[1] + .1, h)
        X, Y, Z = np.meshgrid(x, y, z, indexing='ij')
        V, F, _, _ = marching_cubes(field(np.abs(X), Y, Z).astype(np.float32), 0)
        V = V * h + np.array([x[0], y[0], z[0]])
        for _ in range(2): V = V - s.val(V)[:, None] * s.grad(V) / np.maximum((s.grad(V) ** 2).sum(1), .05)[:, None]
        N = s.normal(V)
        # 统一朝外
        fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
        if ((fn * N[F[:, 0]]).sum(1)).mean() < 0: F = F[:, ::-1]
        V[:, 0][np.abs(V[:, 0]) < 1e-4] = 0
        V, N, F, i = split(V, N, F, -V[:, 0] + 1e-7); F = F[i]
        p = Part(V, N, F).compact(); s.V, s.N, s.F = p.V, p.N, p.F
        s.V[:, 0] = np.maximum(s.V[:, 0], 0)
        s.lab = np.zeros(len(s.F), int); s.names = ['paint']; s.parts = {}
        s.full = Part(s.V, s.N, s.F)
    def val(s, V): return s.field(np.abs(V[:, 0]), V[:, 1], V[:, 2])
    def grad(s, V, e=.004):
        g = np.empty_like(V)
        for i in range(3):
            d = np.zeros(3); d[i] = e; g[:, i] = (s.val(V + d) - s.val(V - d)) / (2 * e)
        return g
    def normal(s, V):
        g = s.grad(V); return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-12)
    # 轮廓场：view + 轮廓点；cond(V,N) 返回附加标量场（<0 保留）
    @staticmethod
    def mask(V, N, view, pts, cond=None, closed=True, w=None):
        a, b = VIEW[view]; q = V[:, [a, b]]
        P = pts if isinstance(pts, np.ndarray) else path(pts, closed)
        d = poly_sdf(q, P) if closed else segdist(q, P[:-1], P[1:]) - (w or .003)
        lim = {'front': lambda: .6 - V[:, 2], 'rear': lambda: V[:, 2] + .6, 'side': lambda: .15 - V[:, 0], 'sidefull': lambda: 0 * V[:, 0] - 1, 'top': lambda: .1 - N[:, 1]}[view]()
        d = np.maximum(d, lim)
        if cond is not None: d = np.maximum(d, cond(V, N))
        return d
    def cut(s, name, view, pts, cond=None, on=('paint',), d=None, recess=0, wall=None, off=0):
        """把轮廓内的面改标为 name；recess>0 时内凹并补侧壁。"""
        if d is None: d = s.mask(s.V, s.N, view, pts, cond)
        if name not in s.names: s.names.append(name)
        ids = [s.names.index(o) for o in on if o in s.names]; sel = np.isin(s.lab, ids)
        F0, L0 = s.F[~sel], s.lab[~sel]; outF, outL, V, N = [F0], [L0], s.V, s.N; tgt = s.names.index(name); inside = []
        for i in ids:
            f = s.F[s.lab == i]; n0 = len(V)
            V, N, f2, ins = split(V, N, f, np.concatenate([d, np.zeros(len(V) - len(d))]) if len(V) > len(d) else d)
            outF.append(f2[~ins]); outL.append(np.full((~ins).sum(), i))
            if recess or off: inside.append(f2[ins])
            else: outF.append(f2[ins]); outL.append(np.full(ins.sum(), tgt))
        s.V, s.N, s.F, s.lab = V, N, np.concatenate(outF), np.concatenate(outL)
        if inside:
            f = np.concatenate(inside)
            if len(f):
                p = Part(s.V, s.N, f).compact(); dep = recess if recess else -off
                q = Part(p.V - p.N * dep, p.N, p.F); q.V[:, 0] = np.maximum(q.V[:, 0], 0)
                s.add(name, q); s.add(wall or name, skirt(p, dep))
    def line(s, view, pts, w=.0028, name='gap', cond=None, on=('paint',), closed=False):
        """缝线：沿曲线切出细条。按两侧等值线切，细条不受三角形大小限制。"""
        P = path(pts, closed)
        d = s.mask(s.V, s.N, view, pts, cond, closed=False) if False else None
        a, b = VIEW[view]; q = s.V[:, [a, b]]
        A, B = (P, np.roll(P, -1, 0)) if closed else (P[:-1], P[1:])
        lo, hi = P.min(0) - .05, P.max(0) + .05; near = ((q > lo) & (q < hi)).all(1)
        sd = np.full(len(q), 1.); p = q[near]
        if not len(p): return
        best = np.full(len(p), 1e9); sg = np.ones(len(p))
        for u, v in zip(A, B):
            e = v - u; L = e @ e + 1e-12; t = np.clip(((p - u) @ e) / L, 0, 1); r = p - u - t[:, None] * e
            dd = (r * r).sum(1); cr = e[0] * r[:, 1] - e[1] * r[:, 0]; m = dd < best - 1e-12
            best = np.where(m, dd, best); sg = np.where(m, np.sign(cr) + (cr == 0), sg)
        sd[near] = np.sqrt(best) * sg
        lim = {'front': .6 - s.V[:, 2], 'rear': s.V[:, 2] + .6, 'side': .15 - s.V[:, 0], 'top': .1 - s.N[:, 1]}[view]
        if cond is not None: lim = np.maximum(lim, cond(s.V, s.N))
        # 端点外的区域排除
        if name not in s.names: s.names.append(name)
        tgt = s.names.index(name); ids = [s.names.index(o) for o in on if o in s.names]
        ok = near & (lim < 0) & (np.sqrt(np.where(near, sd ** 2, 1)) < .045)
        for i in ids:
            m = (s.lab == i) & ok[s.F].all(1); f = s.F[m]; s.F = s.F[~m]; s.lab = s.lab[~m]
            if not len(f): continue
            V, N, f1, in1 = split(s.V, s.N, f, sd - w); g = f1[in1]; rest = [f1[~in1]]
            sd2 = np.full(len(V), 0.); sd2[:len(sd)] = sd; sd2[len(sd):] = w
            n1 = len(V); V, N, f2, in2 = split(V, N, g, sd2 + w); rest.append(f2[in2]); ln = f2[~in2]
            sd = np.concatenate([sd2, np.full(len(V) - n1, -w)]); ok = np.concatenate([ok, np.zeros(len(V) - len(ok), bool)])
            s.V, s.N = V, N
            s.F = np.concatenate([s.F, *rest, ln]); s.lab = np.concatenate([s.lab, np.full(sum(map(len, rest)), i), np.full(len(ln), tgt)])
    def patch(s, name, view, pts, off=0., cond=None, skirtd=0., d=None):
        """复制曲面上的一块，沿法线偏移（正=外凸），可带边沿。"""
        p = s.full
        if d is None:
            p = s.refine(p, lambda V, N: s.mask(V, N, view, pts, cond)); d = s.mask(p.V, p.N, view, pts, cond)
        V, N, F, i = split(p.V, p.N, p.F, d); q = Part(V, N, F[i])
        if not i.any(): print('  ! empty patch', name); return
        q = q.compact(); V2 = q.V + q.N * off; V2[:, 0] = np.maximum(V2[:, 0], 0); q = Part(V2, q.N, q.F)
        s.add(name, q)
        if skirtd: s.add(name, skirt(q, skirtd))
    def refine(s, p, fn, times=None, near=None):
        """轮廓附近的三角形一分四，细灯条边缘才不会锯齿。"""
        times = Q['ref'] if times is None else times; near = near or max(.02, Q['h'] * 1.4)
        d = fn(p.V, p.N); f = p.F[(d[p.F] < near).any(1)]
        if not len(f): return p
        q = Part(p.V, p.N, f).compact()
        for _ in range(times):
            E = np.sort(np.concatenate([q.F[:, [0, 1]], q.F[:, [1, 2]], q.F[:, [2, 0]]]), 1); u, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.ravel() + len(q.V); m = len(q.F)
            V = np.concatenate([q.V, q.V[u].mean(1)]); V = np.concatenate([q.V, V[len(q.V):]]); N = q.N[u].sum(1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
            a, b, c = inv[:m], inv[m:2 * m], inv[2 * m:]; F = q.F
            q = Part(V, np.concatenate([q.N, N]), np.concatenate([np.stack(t, 1) for t in ((F[:, 0], a, c), (a, F[:, 1], b), (c, b, F[:, 2]), (a, b, c))]))
            d = fn(q.V, q.N); q = Part(q.V, q.N, q.F[(d[q.F] < near).any(1)]).compact(); near /= 2
        return q
    def drop(s, name):
        if name in s.names: m = s.lab == s.names.index(name); s.F, s.lab = s.F[~m], s.lab[~m]
    def add(s, name, part): s.parts.setdefault(name, []).append(part)
    def collect(s):
        out = {}
        for i, n in enumerate(s.names):
            m = s.lab == i
            if m.any(): out.setdefault(n, []).append(Part(s.V, s.N, s.F[m]).compact())
        for n, ps in s.parts.items(): out.setdefault(n, []).extend(ps)
        return out

def border(F):
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); S = np.sort(E, 1)
    _, inv, c = np.unique(S, axis=0, return_inverse=True, return_counts=True); return E[c[inv.ravel()] == 1]

def skirt(p, dep, direction=None):
    E = border(p.F); E = E[~((p.V[E[:, 0], 0] < 1e-4) & (p.V[E[:, 1], 0] < 1e-4))]
    a, b = p.V[E[:, 0]], p.V[E[:, 1]]
    da = p.N[E[:, 0]] if direction is None else np.broadcast_to(np.array(direction, float), a.shape)
    db = p.N[E[:, 1]] if direction is None else da
    a2, b2 = a - da * dep, b - db * dep; n = np.cross(b - a, da); n = np.cross(da, b - a) if dep < 0 else n
    n = -n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
    m = len(a); V = np.concatenate([a, b, b2, a2]); N = np.concatenate([n] * 4); V[:, 0] = np.maximum(V[:, 0], 0); i = np.arange(m)
    F = np.concatenate([np.stack([i, i + m, i + 2 * m], 1), np.stack([i, i + 2 * m, i + 3 * m], 1)])
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fl = (fn * N[F[:, 0]]).sum(1) < 0
    F[fl] = F[fl][:, ::-1]; return Part(V, N, F)

# ---------- 附加件 ----------
def grid_part(P, flip=False, closeu=False, closev=False):
    """P[u,v,3] 曲面网格 → Part（平滑法线）。"""
    nu, nv = P.shape[:2]; iu = np.arange(nu if closeu else nu - 1); iv = np.arange(nv if closev else nv - 1)
    U, W = np.meshgrid(iu, iv, indexing='ij'); U1, W1 = (U + 1) % nu, (W + 1) % nv
    a, b, c, d = (U * nv + W).ravel(), (U1 * nv + W).ravel(), (U1 * nv + W1).ravel(), (U * nv + W1).ravel()
    F = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    if flip: F = F[:, ::-1]
    V = P.reshape(-1, 3); return Part(V, vnormals(V, F), F)
def vnormals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    # 重合点共享法线
    _, inv = np.unique(np.round(V, 5), axis=0, return_inverse=True); inv = inv.ravel(); A = np.zeros((inv.max() + 1, 3))
    for i in range(3): np.add.at(A, inv[F[:, i]], n)
    N = A[inv]; return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)
def flat(p):
    V = p.V[p.F].reshape(-1, 3); n = np.cross(V[1::3] - V[::3], V[2::3] - V[::3]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    return Part(V, np.repeat(n, 3, 0), np.arange(len(V)).reshape(-1, 3))
def crease(p, ang=35):
    """按夹角断开法线：硬边清晰、曲面平滑。"""
    V, F = p.V, p.F; n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); ar = np.linalg.norm(n, axis=1, keepdims=True)
    ok = ar[:, 0] > 1e-12; F, n, ar = F[ok], n[ok], ar[ok]; u = n / ar
    _, inv = np.unique(np.round(V, 5), axis=0, return_inverse=True); inv = inv.ravel(); c = np.cos(np.radians(ang))
    inc = {}
    for t, f in enumerate(F):
        for v in f: inc.setdefault(inv[v], []).append(t)
    VV = V[F].reshape(-1, 3); NN = np.empty_like(VV)
    for t, f in enumerate(F):
        for j, v in enumerate(f):
            ts = inc[inv[v]]; m = u[ts] @ u[t] > c; s = n[np.array(ts)[m]].sum(0); NN[t * 3 + j] = s / (np.linalg.norm(s) + 1e-12)
    key = np.round(np.concatenate([VV * 1e4, NN * 200], 1)).astype(int); _, idx, iv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return Part(VV[idx], NN[idx], iv.ravel().reshape(-1, 3))
def orient(p):
    c = (p.V[p.F].mean(1) - p.V.mean(0)); n = np.cross(p.V[p.F[:, 1]] - p.V[p.F[:, 0]], p.V[p.F[:, 2]] - p.V[p.F[:, 0]])
    vol = (p.V[p.F[:, 0]] * n).sum(); return Part(p.V, p.N, p.F[:, ::-1]) if vol < 0 else p
def prism(poly, w0, w1, axis='x', bevel=0.):
    """把二维轮廓（对应 axis 的另外两轴）拉伸成体。axis x: (z,y)，y: (x,z)，z: (x,y)"""
    P = np.array(poly, float) if not isinstance(poly, np.ndarray) else poly
    n = len(P); lay = []
    if bevel:
        c = P.mean(0); d = P - c; L = np.linalg.norm(d, axis=1, keepdims=True); Q = c + d * (1 - bevel / np.maximum(L, bevel * 1.5)); lay = [(Q, w0), (P, w0 + bevel), (P, w1 - bevel), (Q, w1)]
    else: lay = [(P, w0), (P, w1)]
    def to3(q, w):
        o = np.empty((n, 3)); i, j, k = {'x': (2, 1, 0), 'y': (0, 2, 1), 'z': (0, 1, 2)}[axis]; o[:, i], o[:, j], o[:, k] = q[:, 0], q[:, 1], w; return o
    G = np.array([to3(q, w) for q, w in lay]); g = grid_part(G, closev=True); F = [g.F]; m = len(lay)
    tri = earclip(lay[0][0]); F += [tri, tri[:, ::-1] + (m - 1) * n]
    V = G.reshape(-1, 3); F = np.concatenate(F)
    # 修正三面朝向一致
    p = Part(V, V * 0, F); side = Part(V, V * 0, g.F)
    e = {}
    for t in g.F:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): e[(a, b)] = 1
    fix = []
    for T, base in ((tri, 0), (tri + (m - 1) * n, 1)):
        bad = any((a, b) in e for t in T for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))); fix.append(T[:, ::-1] if bad else T)
    return crease(orient(Part(V, V * 0, np.concatenate([g.F, *fix]))))
def earclip(P):
    n = len(P); idx = list(range(n)); ar = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    if ar < 0: idx.reverse()
    T = []
    def cr(a, b, c): return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    g = 0
    while len(idx) > 3 and g < 5000:
        for k in range(len(idx)):
            g += 1; i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]; a, b, c = P[i], P[j], P[l]
            if cr(a, b, c) <= 1e-12: continue
            if any(cr(a, b, P[q]) >= 0 and cr(b, c, P[q]) >= 0 and cr(c, a, P[q]) >= 0 for q in idx if q not in (i, j, l)): continue
            T.append((i, j, l)); idx.pop(k); break
        else: idx.pop(0)
    if len(idx) == 3: T.append(tuple(idx))
    return np.array(T)
def sweep(sec, frames):
    """sec: [n,2] 截面；frames: [(origin, ax_a, ax_b, scale_a, scale_b)]，两端封口。"""
    G = np.array([[np.array(o) + a * np.array(A) * sa + b * np.array(B) * sb for a, b in sec] for o, A, B, sa, sb in frames])
    n = len(sec); g = grid_part(G, closev=True); V = G.reshape(-1, 3); tri = earclip(np.array(sec, float)); m = len(frames) - 1
    e = {(t[i], t[(i + 1) % 3]) for t in g.F for i in range(3)}; F = [g.F]
    for T in (tri, tri + m * n):
        bad = any((t[i], t[(i + 1) % 3]) in e for t in T for i in range(3)); F.append(T[:, ::-1] if bad else T)
    return crease(orient(Part(V, V * 0, np.concatenate(F))))
def ellipsoid(c, r, p=(1., 1.), nu=20, nv=14, rot=None, shear=None):
    """超椭球。"""
    nu, nv = max(8, int(nu * Q['seg'])), max(6, int(nv * Q['seg'])); u = np.linspace(0, 2 * np.pi, nu, endpoint=False); v = np.linspace(-np.pi / 2, np.pi / 2, nv)
    sp = lambda a, e: np.sign(a) * np.abs(a) ** e; U, W = np.meshgrid(u, v)
    X = np.stack([sp(np.cos(W), p[0]) * sp(np.cos(U), p[1]), sp(np.sin(W), p[0]), sp(np.cos(W), p[0]) * sp(np.sin(U), p[1])], -1) * np.array(r)
    if shear is not None: X = shear(X)
    if rot is not None: X = X @ np.array(rot).T
    q = grid_part(X + np.array(c), closev=True); q = orient(q); q.N = vnormals(q.V, q.F); return q
def rotm(ax, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax])
def box(c, s, rot=None, bevel=0.):
    x, y, z = np.array(s) / 2; q = prism([(-z, -y), (z, -y), (z, y), (-z, y)], -x, x, 'x', bevel)
    if rot is not None: q.V = q.V @ np.array(rot).T; q.N = q.N @ np.array(rot).T
    q.V = q.V + np.array(c); return q
def lathe(prof, n=48, axis='x', ang=35):
    n = max(6, int(n * Q['seg'])); t = np.linspace(0, 2 * np.pi, n, endpoint=False); P = np.array(prof, float)
    G = np.array([[(x, r * np.cos(a), r * np.sin(a)) for x, r in P] for a in t]); q = grid_part(G, closeu=True)
    return crease(q, ang)
AIRFOIL = [(-.5, .0), (-.47, .045), (-.36, .085), (-.15, .10), (.12, .075), (.36, .03), (.5, .0), (.36, -.012), (.1, -.03), (-.2, -.045), (-.4, -.035), (-.48, -.018)]

# ---------- 简化 / 导出 ----------
def simplify(p, err, lock=True, ratio=.02):
    if len(p.F) < 60: return p
    V = p.V.astype(np.float32); F = np.ascontiguousarray(p.F.astype(np.uint32).ravel()); dst = np.zeros_like(F)
    at = (p.N * 1).astype(np.float32)
    ext = float((V.max(0) - V.min(0)).max())
    k = mo.simplify_with_attributes(dst, F, V, at, np.array([.35, .35, .35], np.float32), None, target_index_count=max(12, int(len(F) * ratio)) // 3 * 3, target_error=err / ext, options=mo.SIMPLIFY_LOCK_BORDER if lock else 0)
    return Part(p.V, p.N, dst[:k].reshape(-1, 3).astype(int)).compact()
def merge(ps):
    o, V, N, F = 0, [], [], []
    for p in ps: V.append(p.V); N.append(p.N); F.append(p.F + o); o += len(p.V)
    return Part(np.concatenate(V), np.concatenate(N), np.concatenate(F))

SCALE = 3.2 / 32767
def export(fn, groups, meta):
    """groups: {name: Part}。头部 JSON + int16 位置 + int8 法线 + uint16/32 索引（4 字节对齐）。"""
    head, blob = {'scale': SCALE, 'meta': meta, 'parts': {}}, b''
    def push(a):
        nonlocal blob
        while len(blob) % 4: blob += b'\0'
        o = len(blob); blob += a.tobytes(); return o
    for n, p in groups.items():
        q = np.round(p.V / SCALE).astype(np.int16); nn = np.round(np.clip(p.N, -1, 1) * 127).astype(np.int8)
        key = np.concatenate([q, nn.astype(np.int16)], 1); _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        F = inv.ravel()[p.F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        f2 = np.zeros(F.size, np.uint32); mo.optimize_vertex_cache(f2, np.ascontiguousarray(F.astype(np.uint32).ravel()), index_count=F.size, vertex_count=len(idx))
        order = np.unique(f2, return_index=True)[1].argsort(); used = np.unique(f2)[order]; rm = np.zeros(len(idx), int); rm[used] = np.arange(len(used))
        f3 = rm[f2]; q, nn = q[idx][used], nn[idx][used]; wide = len(q) > 65535
        head['parts'][n] = {'nv': len(q), 'ni': len(f3), 'p': push(q), 'n': push(nn), 'i': push(f3.astype(np.uint32 if wide else np.uint16)), 'w': int(wide)}
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-(len(h)) % 4)
    open(fn, 'wb').write(b'SDCM' + struct.pack('<I', len(h)) + h + blob)
    return {n: v['ni'] // 3 for n, v in head['parts'].items()}
