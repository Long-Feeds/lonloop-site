"""远景简模：把 <key>.lod.bin 再减到几千个三角形，存成 <key>.far.bin（社会车辆离得远时用）。
用法：uv run --with numpy,scipy,scikit-image,meshoptimizer python far.py ../../games/sundown/models [key ...]"""
import sys, glob, os, json, struct
import numpy as np, meshoptimizer as mo
from carkit import Part, export
out, keys = sys.argv[1], sys.argv[2:] or sorted(os.path.basename(f)[:-8] for f in glob.glob(sys.argv[1] + '/*.lod.bin'))
for k in keys:
    b = open(f'{out}/{k}.lod.bin', 'rb').read(); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); o = 8 + n; G = {}; tot = sum(p['ni'] for p in h['parts'].values()) // 3
    for name, p in h['parts'].items():
        V = np.frombuffer(b, np.int16, p['nv'] * 3, o + p['p']).reshape(-1, 3) * h['scale']; N = np.frombuffer(b, np.int8, p['nv'] * 3, o + p['n']).reshape(-1, 3) / 127.
        F = np.frombuffer(b, np.uint32 if p['w'] else np.uint16, p['ni'], o + p['i']).reshape(-1, 3).astype(int)
        wheel = name.startswith('w_')
        if wheel and name.split('_')[1] in ('disc',): continue
        q = np.round(V / .002).astype(int); _, idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); f = inv.ravel()[F].astype(np.uint32); v = V[idx].astype(np.float32)
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; T = f.ravel().copy(); dst = np.zeros_like(T)
        want = max(40 if not wheel else 70, int(len(f) * (.07 if wheel else 2300 / tot * 1.6))) * 3
        c = mo.simplify(dst, T, v, target_index_count=min(want, len(T)), target_error=.05); t = dst[:c].reshape(-1, 3).astype(int)
        # 法线：按面积加权重算，30 度以上断开
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); L = np.linalg.norm(fn, axis=1); t = t[L > 1e-9]; fn = fn[L > 1e-9]; u = fn / np.linalg.norm(fn, axis=1)[:, None]
        cv = t.ravel(); P = v[cv]; NN = np.zeros_like(P); by = {}
        for i, a in enumerate(cv): by.setdefault(a, []).append(i // 3)
        for i, a in enumerate(cv):
            fs = by[a]; me = u[i // 3]; s = sum(fn[j] for j in fs if u[j] @ me > .8); NN[i] = s / (np.linalg.norm(s) or 1)
        G[name] = Part(P, NN, np.arange(len(P)).reshape(-1, 3))
    c = export(f'{out}/{k}.far.bin', G, h['meta']); print(k, tot, '->', sum(c.values()), os.path.getsize(f'{out}/{k}.far.bin') // 1024, 'KB')
