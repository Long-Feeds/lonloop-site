"""车身隐式场：下车体（顶面/侧面/车头/车尾的光滑求交）与座舱（车顶线 + 收腰侧窗）光滑求并。"""
import numpy as np
from carkit import *

class Shape:
    def __init__(s, P):
        s.P = P; zr = s.zr = P['zr']; g = P.get
        s.top = Table(P['top'], (zr[0] - .3, zr[1] + .3), (0, 1.3), P.get('top_sm', (.10, .05)))
        s.ins = Table(P['ins'], (zr[0] - .3, zr[1] + .3), (0, 1.5), (.14, .025))
        s.plan = Curve(P['plan'], .09); s.nose = Curve(P['nose'], .025); s.tail = Curve(P['tail'], .02)
        s.sf = Curve(P['sweepF'], .05); s.sr = Curve(P['sweepR'], .05); s.bot = Curve(P['bottom'], .06)
        s.roof = Curve(P['roof'], P.get('roof_sm', .07)); s.gw = Curve(P['gw'], .08); s.wrap = Curve(P['wrap'], .15); s.belt = Curve(P['belt'], .1)
        s.crown = Curve(P['crown'], .1) ; s.tum = P['tum']
        s.ks = Curve(g('ks', [(zr[0], .12), (zr[1], .12)]), .1); s.kg = Curve(g('kg', [(zr[0], .12), (zr[1], .12)]), .1); s.ku = Curve(g('ku', [(zr[0], .06), (zr[1], .06)]), .1)
        s.kf, s.kr = g('kf', .10), g('kr', .07); s.fl = g('flares', []); s.extra = g('extra')
        sl = np.gradient(s.top.T, s.top.hu, axis=0); s.topn = 1
    def side(s, y, z):
        W = s.plan(z) - s.ins(z, y)
        for zw, yw, ra, a, sg in s.fl:
            r = np.hypot(z - zw, y - yw); W = W + a * np.where(r < ra, 1, np.exp(-((r - ra) / sg) ** 2)) * sstep(1.25, .75, y)
        return W
    def deck(s, x, z): return s.top(z, x)
    def __call__(s, x, y, z):
        W = s.side(y, z); fx = x - W
        T = s.deck(x, z); e = .02
        sx = (s.deck(x + e, z) - s.deck(np.maximum(x - e, 0), z)) / (2 * e); sz = (s.deck(x, z + e) - s.deck(x, z - e)) / (2 * e)
        fy = (y - T) / np.sqrt(1 + np.minimum(sx * sx, .8) + sz * sz)
        f = smax(fx, fy, s.ks(z))
        if s.extra: f = s.extra(s, f, x, y, z)
        zz = z + s.wrap(z) * x * x; r = s.roof(zz); c = s.crown(z) * x * x
        gy = (y - r + c) / np.sqrt(1 + s.roof.slope(zz) ** 2)
        dy = np.maximum(y - s.belt(z), -.3); gx = (x - s.gw(z) + s.tum[0] * dy + s.tum[1] * dy * np.abs(dy)) / np.sqrt(1 + s.tum[0] ** 2)
        G = smax(gx, gy, s.kg(z))
        f = smin(f, G, s.ku(z))
        ff = (z - s.nose(y) + s.sf(x)) / np.sqrt(1 + np.minimum(s.nose.slope(y) ** 2 + s.sf.slope(x) ** 2, 3))
        fr = (s.tail(y) + s.sr(x) - z) / np.sqrt(1 + np.minimum(s.tail.slope(y) ** 2 + s.sr.slope(x) ** 2, 3))
        f = smax(f, ff, s.kf); f = smax(f, fr, s.kr)
        return smax(f, s.bot(z) - y, .05)
    def x_at(s, y, z):
        """给定侧视位置，求表面 x（用于安放把手等）。"""
        xs = np.linspace(.3, 1.15, 400); v = s(xs, np.full(400, float(y)), np.full(400, float(z))); i = np.where(v < 0)[0]
        return xs[i[-1]] if len(i) else .8
    def y_at(s, x, z):
        ys = np.linspace(.3, 1.8, 600); v = s(np.full(600, float(x)), ys, np.full(600, float(z))); i = np.where(v < 0)[0]; return ys[i[-1]]
    def z_at(s, x, y, front=True):
        zs = np.linspace(0, s.zr[1] + .1 if front else s.zr[0] - .1, 900); v = s(np.full(900, float(x)), np.full(900, float(y)), zs); i = np.where(v < 0)[0]; return zs[i[-1]]
