// 落日狂飙 — 路边的人和动物：走路的村民（车来了会躲）、水牛、白鹭 / 海鸥
import * as THREE from '../vendor/three.module.min.js';
import { M, HALF } from './world.js?v=9dfedc65';
import { rng, clamp } from './noise.js?v=9dfedc65';

const merge = (list) => { const P = [], Nn = [], C = [], I = []; let k = 0; for (const [g, c] of list) { P.push(...g.attributes.position.array); Nn.push(...g.attributes.normal.array); const q = new THREE.Color(c), n = g.attributes.position.count; for (let i = 0; i < n; i++) C.push(q.r, q.g, q.b); for (const i of g.index.array) I.push(i + k); k += n; } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); o.setIndex(I); return o; };
const ball = (x, y, z, a, b, c, s = 10) => new THREE.SphereGeometry(1, s, Math.max(5, s * 0.7 | 0)).scale(a, b, c).translate(x, y, z);
const stick = (p, q, r0, r1, s = 6) => { const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), g = new THREE.CylinderGeometry(r1, r0, d.length(), s).translate(0, d.length() / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return g.translate(...p); };

export function createLife({ G, scene, world, quality }) {
  const low = quality === 'low', NP = low ? 10 : M.city ? 40 : 26, R = Math.random, m4 = new THREE.Matrix4(), b4 = new THREE.Matrix4(), l4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color();
  // ---------- 村民：躯干、头、头发、手脚分开的实例，走路时手脚摆动 ----------
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), W = 0xffffff;
  // 躯干用旋成体压扁，肩宽腰收；小臂和手单独一件，跟肤色走
  const torso = (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 12).scale(1, 1, 0.62), flip = (g) => { const o = g.clone().scale(-1, 1, 1), i = o.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } return o; };
  const leg = merge([[stick([0, 0.03, 0], [0, -0.42, 0.015], 0.088, 0.064, 8), W], [stick([0, -0.41, 0.015], [0, -0.82, -0.01], 0.064, 0.052, 8), W], [ball(0, -0.85, 0.05, 0.05, 0.045, 0.125, 7), 0x333333]]);
  const sleeve = merge([[ball(0, 0, 0, 0.066, 0.062, 0.062, 8), W], [stick([0, 0, 0], [0.035, -0.27, 0], 0.06, 0.05, 8), W]]), fore = merge([[stick([0.032, -0.24, 0], [0.035, -0.52, 0.06], 0.037, 0.028, 7), W], [ball(0.035, -0.57, 0.072, 0.03, 0.05, 0.036, 7), W]]);
  const parts = [
    ['shirt', merge([[torso([[0.001, 0.8], [0.175, 0.8], [0.18, 0.92], [0.17, 1.06], [0.195, 1.24], [0.215, 1.36], [0.19, 1.43], [0.08, 1.475], [0.001, 1.48]]), W]]), [0, 0, 0]],
    ['skin', merge([[ball(0, 1.62, 0.005, 0.1, 0.125, 0.11, 12), W], [stick([0, 1.42, 0], [0, 1.55, 0], 0.055, 0.05, 8), W], [ball(0, 1.605, 0.115, 0.014, 0.022, 0.016, 6), W], [ball(0.037, 1.63, 0.101, 0.013, 0.013, 0.008, 6), 0x1a1414], [ball(-0.037, 1.63, 0.101, 0.013, 0.013, 0.008, 6), 0x1a1414], [ball(0.102, 1.61, 0, 0.012, 0.026, 0.018, 6), W], [ball(-0.102, 1.61, 0, 0.012, 0.026, 0.018, 6), W]]), [0, 0, 0]],
    ['hair', merge([[ball(0, 1.682, -0.02, 0.112, 0.098, 0.115, 12), W]]), [0, 0, 0]],
    ['pants', leg, [0.09, 0.86, 0], 1], ['pants', leg, [-0.09, 0.86, 0], -1],
    ['shirt', sleeve, [0.222, 1.37, 0], -0.8], ['shirt', flip(sleeve), [-0.222, 1.37, 0], 0.8],
    ['skin', fore, [0.222, 1.37, 0], -0.8], ['skin', flip(fore), [-0.222, 1.37, 0], 0.8],
  ];
  const ims = parts.map(([, g]) => { const im = new THREE.InstancedMesh(g, mat, NP); im.frustumCulled = false; im.castShadow = !low; for (let i = 0; i < NP; i++) { im.setMatrixAt(i, zero); im.setColorAt(i, col.setRGB(1, 1, 1)); } scene.add(im); return im; });
  const SH = [0xc8443a, 0x3e6ea8, 0xe9e6dc, 0x4b7a52, 0xd8a33a, 0x7b5a8c, 0x2f3a4a, 0xd98a9a, 0x8a9aa8], PT = [0x2b3240, 0x4a4a4e, 0x6a5a48, 0x25304a], SK = [0xf0c8a8, 0xe0b08c, 0xcf9a74], HR = [0x15110f, 0x1c1715, 0x8a8580, 0x9a958e];
  const folk = Array.from({ length: NP }, (_, i) => { const c = { shirt: SH[R() * SH.length | 0], pants: PT[R() * PT.length | 0], skin: SK[R() * SK.length | 0], hair: HR[R() * HR.length | 0] }; parts.forEach(([k], j) => ims[j].setColorAt(i, col.setHex(c[k]))); return { x: 1e6, z: 0, y: 0, on: false, s: 0.92 + R() * 0.12, ph: R() * 6, wait: R() * 2 }; });
  const roads = world.roads.filter((r) => r.kind !== 'expwy' && r.kind !== 'coast' && (M.sea ? r.kind === 'town' || r.name === '中央大街' : true)), spots = M.villages || [];
  function place(p, px, pz) {
    for (let t = 0; t < 6; t++) { const h = M.city && R() < 0.65 ? world.roadQuery(px, pz, 3) : null, r = h && h.road.n > 12 ? h.road : roads[R() * roads.length | 0], i = h && h.road === r ? clamp(h.i + (R() * 140 - 70 | 0), 3, r.n - 4) : 3 + (R() * (r.n - 6) | 0), d = Math.hypot(r.x[i] - px, r.z[i] - pz); if (d < 45 || d > 230) continue; if (!M.sea && !M.city && !spots.some((s) => Math.hypot(s.x - r.x[i], s.z - r.z[i]) < Math.max(s.hw, s.hh) + 70) && R() < 0.85) continue; const sd = R() < 0.5 ? 1 : -1, off = (r.width / 2 + 1.1 + R() * 0.9) * sd, x = r.x[i] - r.dz[i] * off, z = r.z[i] + r.dx[i] * off, o = world.roadQuery(x, z, 2); if (o && o.road !== r && o.dist < o.road.width / 2 + 0.6) continue; if (world.collide(x, z, 0.5, []).length) continue;
      Object.assign(p, { on: true, r, i, u: i, off, dir: R() < 0.5 ? 1 : -1, x, z, y: world.terrainH(x, z), h: 0, sp: 1 + R() * 0.7, jump: 0, jx: 0, jz: 0, lie: 0, stand: R() < 0.3 }); return; }
  }
  let scareT = 0;
  function people(dt, P) {
    const fx = P.vx, fz = P.vz, sp = Math.hypot(fx, fz); scareT -= dt;
    folk.forEach((p, i) => {
      const d = Math.hypot(p.x - P.x, p.z - P.z); if (!p.on || d > 290) { p.on = false; if ((p.wait -= dt) < 0) { p.wait = 0.4 + R(); place(p, P.x, P.z); } if (!p.on) { if (!p.hid) { p.hid = 1; ims.forEach((m) => m.setMatrixAt(i, zero)); } return; } } p.hid = 0;
      const r = p.r; let run = 0;
      if (p.jump > 0) { p.jump -= dt; p.x += p.jx * dt; p.z += p.jz * dt; run = 1; if (p.jump <= 0) p.back = 1.5 + R(); }
      else if (sp > 4 && d < 42) { // 预判：车会不会从身边擦过
        const rx = p.x - P.x, rz = p.z - P.z, al = (rx * fx + rz * fz) / sp, la = (rx * -fz + rz * fx) / sp; if (al > -2 && al < 4 + sp * 1.1 && Math.abs(la) < 2.3) { const s = la >= 0 ? 1 : -1; p.jump = 0.75; p.jx = -fz / sp * s * 5.2; p.jz = fx / sp * s * 5.2; p.h = Math.atan2(p.jx, p.jz); if (scareT < 0) { scareT = 1.2; G.audio.sfx('hey', clamp(1 - d / 45, 0.2, 1)); } } }
      if (d < 1.9) { const k = (1.95 - d) / (d || 1); p.x += (p.x - P.x) * k; p.z += (p.z - P.z) * k; p.jump = Math.max(p.jump, 0.4); if (!p.sc || p.sc < performance.now()) { p.sc = performance.now() + 6000; G.crime('scare'); G.audio.sfx('hey', 1); } }
      if (p.jump <= 0) { if (p.back > 0) { p.back -= dt; p.h = Math.atan2(P.x - p.x, P.z - p.z); } else if (!p.stand) { p.u += p.dir * p.sp * dt / 3; if (p.u < 3 || p.u > r.n - 4) { p.dir *= -1; p.u = clamp(p.u, 3, r.n - 4); } const a = p.u | 0, f = p.u - a, tx = r.x[a] + (r.x[a + 1] - r.x[a]) * f - r.dz[a] * p.off, tz = r.z[a] + (r.z[a + 1] - r.z[a]) * f + r.dx[a] * p.off, dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz), st = Math.min(l, p.sp * 1.6 * dt); if (l > 0.01) { p.x += dx / l * st; p.z += dz / l * st; } const hh = Math.atan2(r.dx[a] * p.dir, r.dz[a] * p.dir); p.h += Math.atan2(Math.sin(hh - p.h), Math.cos(hh - p.h)) * Math.min(1, dt * 6); } }
      if (d > 170) { if (p.vis) { p.vis = 0; ims.forEach((m) => m.setMatrixAt(i, zero)); } return; } p.vis = 1;
      p.y = world.groundY(p.x, p.z, p.y + 1); const walk = p.jump > 0 ? 1.5 : p.stand || p.back > 0 ? 0 : 0.52; p.ph += dt * (run ? 15 : p.sp * 4.6); const sw = Math.sin(p.ph) * walk * 0.75, hop = p.jump > 0 ? Math.sin(clamp(p.jump / 0.75, 0, 1) * 3.14) * 0.35 : Math.abs(Math.cos(p.ph)) * 0.02 * (walk ? 1 : 0);
      e.set(p.jump > 0 ? 0.35 : 0, p.h, 0, 'YXZ'); b4.compose(v.set(p.x, p.y + hop, p.z), q.setFromEuler(e), one.setScalar(p.s));
      parts.forEach(([, , o, k], j) => { if (k) { e.set(sw * k + (j > 4 && p.jump > 0 ? -1.9 : 0), 0, 0, 'XYZ'); l4.compose(v.set(...o), q.setFromEuler(e), one.setScalar(1)); m4.multiplyMatrices(b4, l4); ims[j].setMatrixAt(i, m4); } else ims[j].setMatrixAt(i, b4); });
    });
    for (const m of ims) m.instanceMatrix.needsUpdate = true;
  }

  // ---------- 水牛：在田里吃草 ----------
  const cows = []; let cowIm = null;
  if (!M.sea) {
    const D = 0x77706a, D2 = 0x514c48, g = merge([[ball(0, 1.12, 0, 0.46, 0.5, 0.95, 12), D], [ball(0, 1.2, 0.62, 0.38, 0.42, 0.42, 10), D], [ball(0, 1.18, -0.68, 0.4, 0.44, 0.38, 10), D], [stick([0, 1.2, 0.8], [0, 0.95, 1.35], 0.27, 0.19, 9), D], [ball(0, 0.86, 1.52, 0.16, 0.18, 0.32, 9), D], [ball(0, 0.78, 1.78, 0.12, 0.1, 0.1, 7), D2], ...[-1, 1].flatMap((s) => [[stick([s * 0.1, 1.02, 1.36], [s * 0.42, 1.16, 1.2], 0.05, 0.04), 0xa89c88], [stick([s * 0.42, 1.16, 1.2], [s * 0.55, 1.36, 0.98], 0.04, 0.012), 0xa89c88], [ball(s * 0.27, 0.95, 1.3, 0.14, 0.045, 0.07, 6), D]]), ...[[-0.24, 0.6], [0.24, 0.6], [-0.24, -0.66], [0.24, -0.66]].flatMap(([x, z]) => [[stick([x, 0.85, z], [x, 0.4, z + 0.02], 0.14, 0.085), D], [stick([x, 0.42, z + 0.02], [x, 0, z], 0.08, 0.075), D2]]), [stick([0, 1.35, -1], [0, 0.6, -1.12], 0.035, 0.02), D2]]);
    const r = rng(515); for (let t = 0; t < 900 && cows.length < 22; t++) { const x = (r() * 2 - 1) * (HALF - 150), z = (r() * 2 - 1) * (HALF - 150); if (M.grass(x, z) !== 2 && !(M.grass(x, z) === 1 && spots.some((s) => Math.hypot(s.x - x, s.z - z) < 190) && r() < 0.5)) continue; if (world.collide(x, z, 2, []).length) continue; const o = world.roadQuery(x, z, 3); if (o && o.dist < o.road.width / 2 + 4) continue; cows.push([x, world.terrainH(x, z), z, r() * 6.28, 0.9 + r() * 0.2]); world.addCollider({ x, z, r: 0.9, kind: 'cow' }); }
    cowIm = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), cows.length); cowIm.castShadow = !low; cows.forEach(([x, y, z, a, s], i) => cowIm.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromEuler(e.set(0, a, 0)), one.setScalar(s)))); scene.add(cowIm);
  }

  // ---------- 鸟：停在田里 / 海边，车近了成群飞起，过一会儿落到别处 ----------
  const NF = low ? 3 : 6, PF = 8, NB = NF * PF, wh = new THREE.MeshLambertMaterial({ color: 0xf6f6f2, side: THREE.DoubleSide, emissive: 0x333333 });
  const bodyG = merge([[ball(0, 0.42, 0, 0.09, 0.1, 0.24, 7), W], [stick([0, 0.46, 0.18], [0, 0.76, 0.26], 0.035, 0.022, 5), W], [ball(0, 0.78, 0.29, 0.035, 0.035, 0.06, 6), W], [stick([0, 0.77, 0.33], [0, 0.75, 0.46], 0.014, 0.004, 4), 0xd8a02a], [stick([0.03, 0.36, 0], [0.03, 0, 0], 0.01, 0.01, 4), 0x222222], [stick([-0.03, 0.36, 0], [-0.03, 0, 0], 0.01, 0.01, 4), 0x222222]]);
  const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.14, 0.42, 0.03, 0.12, 0.4, 0.03, -0.12, 0, 0, -0.14, 0.82, 0, -0.05], 3)); wingG.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2]); wingG.computeVertexNormals();
  wh.vertexColors = false; const bodyM = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a2a2a }), bi = [new THREE.InstancedMesh(bodyG, bodyM, NB), new THREE.InstancedMesh(wingG, wh, NB), new THREE.InstancedMesh(wingG.clone().scale(-1, 1, 1), wh, NB)]; for (const m of bi) { m.frustumCulled = false; for (let i = 0; i < NB; i++) m.setMatrixAt(i, zero); scene.add(m); }
  const flocks = Array.from({ length: NF }, () => ({ st: 'none', t: R() * 2, b: Array.from({ length: PF }, () => ({ dx: 0, dz: 0, h: 0, ph: R() * 6 })) }));
  function settle(f, px, pz) { for (let t = 0; t < 8; t++) { const a = R() * 6.28, d = 70 + R() * 180, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d; if (Math.abs(x) > HALF - 60 || Math.abs(z) > HALF - 60) continue; const y = world.terrainH(x, z), ok = M.sea ? y > 0.6 && y < 7 : M.grass(x, z) === 2; if (!ok) continue; const o = world.roadQuery(x, z, 3); if (o && o.dist < o.road.width / 2 + 7) continue; Object.assign(f, { st: 'sit', x, z, y, t: 0 }); for (const b of f.b) { b.dx = (R() - 0.5) * 16; b.dz = (R() - 0.5) * 16; b.h = R() * 6.28; b.y = world.terrainH(x + b.dx, z + b.dz); b.v = 0; } return; } f.t = 1.5; }
  function birds(dt, P) {
    let any = false;
    flocks.forEach((f, k) => {
      if (f.st === 'none') { if ((f.t -= dt) < 0) settle(f, P.x, P.z); if (f.st === 'none') return; }
      const d = Math.hypot(f.x - P.x, f.z - P.z); any = true;
      if (f.st === 'sit') { if (d > 320) { f.st = 'none'; f.t = 0.5; f.b.forEach((_, i) => bi.forEach((m) => m.setMatrixAt(k * PF + i, zero))); return; } if (d < 34 && P.speed > 5) { f.st = 'fly'; f.t = 0; f.h = Math.atan2(f.x - P.x, f.z - P.z) + (R() - 0.5) * 0.9; if (d < 60) G.audio.sfx('flap', clamp(1 - d / 60, 0.2, 1)); } }
      if (f.st === 'fly') { f.t += dt; if (f.t > 13) { f.st = 'none'; f.t = 1 + R() * 3; f.b.forEach((_, i) => bi.forEach((m) => m.setMatrixAt(k * PF + i, zero))); return; } }
      f.b.forEach((b, i) => {
        const id = k * PF + i, fly = f.st === 'fly' ? clamp((f.t - i * 0.09) * 1.6, 0, 1) : 0; let flap = 0;
        if (fly) { b.h += Math.atan2(Math.sin(f.h - b.h), Math.cos(f.h - b.h)) * Math.min(1, dt * 3); b.v += (8.5 - b.v) * Math.min(1, dt * 1.6); b.dx += Math.sin(b.h) * b.v * dt; b.dz += Math.cos(b.h) * b.v * dt; b.y += (f.t < 5 ? 3.1 : 0.5) * fly * dt; b.ph += dt * 13; flap = Math.sin(b.ph) * 0.85; }
        e.set(fly * 0.25 * -1, b.h, 0, 'YXZ'); b4.compose(v.set(f.x + b.dx, b.y, f.z + b.dz), q.setFromEuler(e), one.setScalar(1)); bi[0].setMatrixAt(id, b4);
        for (const s of [1, -1]) { e.set(0, s * (1 - fly) * 1.35, s * (fly ? flap : -1.1), 'YXZ'); l4.compose(v.set(s * 0.05, 0.48, 0), q.setFromEuler(e), one.setScalar(fly ? 1 : 0.5)); m4.multiplyMatrices(b4, l4); bi[s > 0 ? 1 : 2].setMatrixAt(id, m4); }
      });
    });
    if (any) for (const m of bi) m.instanceMatrix.needsUpdate = true;
  }
  return { folk, cows, flocks, update(dt, P) { people(dt, P); birds(dt, P); } };
}
