// 落日狂飙 — 车损：撞哪儿凹哪儿、掉漆露底、玻璃蛛网裂、车灯碎、掉碎片、冒烟；只影响外观（大灯碎了会变暗），不影响性能
import * as THREE from '../vendor/three.module.min.js';
import { clamp } from './noise.js?v=97aeb338';

const ND = 10, NC = 3; // 最多记几处凹痕 / 几处裂纹
const FRESH = Object.freeze({ dents: [], cracks: [], lights: [1, 1, 1, 1], hp: 100 }); // lights：左前 右前 左后 右后（+x 是左）
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- 凹陷：位移是「原始位置」的函数，重合的顶点永远一起动，零件之间不会裂缝 ----------
// out = [ux, uy, uz]；near 是和这次要更新的范围有关的凹痕
function field(x, y, z, near, K, out) {
  let ux = 0, uy = 0, uz = 0;
  for (const d of near) {
    const ax = x - d.x, ay = (y - d.y) * 0.85, az = z - d.z, q = (ax * ax + ay * ay + az * az) / (d.r * d.r); if (q >= 1) continue;
    const s = d.s, f = (1 - q) * (1 - q) * d.d, n = Math.sin(x * 8.3 + s) * Math.sin(y * 10.7 + s * 1.7) * Math.sin(z * 7.9 - s), m = Math.sin(x * 19 - s * 2) * Math.sin(y * 23 + s) * Math.sin(z * 17 + s * 3), a = f * (1 + n * 0.55 + m * 0.3);
    ux += d.nx * a; uz += d.nz * a; uy += f * (n * 0.3 + m * 0.18);
    if (d.end && y > d.y + 0.12) uy += f * 0.55 * smooth(d.y + 0.12, d.y + 0.4, y) * Math.max(0, 1 - Math.abs(Math.abs(az) - d.r * 0.45) / (d.r * 0.45)); // 正面撞：机盖拱起来
  }
  // 轮子周围不能往里缩，否则轮胎会从车身里戳出来；越往车里越硬
  const w = Math.min(Math.hypot(z - K.zf, y - K.R) - K.R, Math.hypot(z - K.zr, y - K.R) - K.R), k = smooth(0.02, 0.3, w);
  out[0] = K.mx * Math.tanh(ux * k / K.mx); out[1] = 0.12 * Math.tanh(uy * (0.3 + 0.7 * k) * smooth(0.24, 0.5, y) / 0.12); // 门槛底边不往上翘，免得看穿车底
  out[2] = K.mz * Math.tanh(uz * k / K.mz);
}

/** 一台车的凹陷：第一次挨撞才复制网格；far=true 的远景网格不动 */
export function createCrush(root) {
  const D = root.userData; let K = null, parts = null, plates = null, cur = []; const back = [];
  function prep() {
    const M = D.meta; if (!M) return false; K = { zf: M.zf, zr: M.zr_, R: M.wheelR, mx: 0.15, mz: 0.34, W: M.W, L: M.L }; parts = []; plates = []; const map = new Map();
    for (const o of D.body.children) {
      if (!o.isMesh || /^[iL]_/.test(o.name)) continue;
      if (o.name === 'plate') { back.push(o); continue; } // 牌照底板：撞歪以后藏起来，只留牌面
      if (o.geometry.type === 'PlaneGeometry') { plates.push({ o, p: o.position.clone() }); continue; }
      let g = map.get(o.geometry);
      if (!g) { const s = o.geometry; g = new THREE.BufferGeometry(); for (const k in s.attributes) g.setAttribute(k, k === 'position' || k === 'normal' ? s.attributes[k].clone() : s.attributes[k]); g.setIndex(s.index); g.boundingSphere = s.boundingSphere?.clone() || null; map.set(s, g); parts.push({ g, P: s.attributes.position.array, N: s.attributes.normal.array }); }
      o.geometry = g;
    }
    return true;
  }
  const u = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], E = 0.025;
  let job = null;
  /** 只重算 zones（新旧凹痕）盖到的顶点；顶点多，分几帧算完，撞车那一下不卡 */
  function step(until) {
    const { dents, zones } = job;
    for (; job.k < parts.length; job.k++, job.i = 0, job.hit = false) {
      const { g, P, N } = parts[job.k], p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = job.i; i < P.length; i += 3) {
        if (i % 1536 === 0 && performance.now() > until) { job.i = i; if (job.hit) g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; return false; }
        const x = P[i], y = P[i + 1], z = P[i + 2]; let inside = false;
        for (const d of zones) { const ax = x - d.x, ay = (y - d.y) * 0.85, az = z - d.z; if (ax * ax + ay * ay + az * az < (d.r + 0.04) * (d.r + 0.04)) { inside = true; break; } }
        if (!inside) continue; job.hit = true;
        if (!dents.length) { p[i] = x; p[i + 1] = y; p[i + 2] = z; n[i] = N[i]; n[i + 1] = N[i + 1]; n[i + 2] = N[i + 2]; continue; }
        field(x, y, z, dents, K, u); field(x + E, y, z, dents, K, a); field(x, y + E, z, dents, K, b); field(x, y, z + E, dents, K, c);
        p[i] = x + u[0]; p[i + 1] = y + u[1]; p[i + 2] = z + u[2];
        const X = N[i], Y = N[i + 1], Z = N[i + 2], dot = (v) => ((v[0] - u[0]) * X + (v[1] - u[1]) * Y + (v[2] - u[2]) * Z) / E; let nx = X - dot(a), ny = Y - dot(b), nz = Z - dot(c); const l = Math.hypot(nx, ny, nz) || 1;
        n[i] = nx / l; n[i + 1] = ny / l; n[i + 2] = nz / l;
      }
      if (job.hit) g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    }
    // 车牌是一块硬板：跟着最靠外的角走，撞歪一点
    for (const { o, p } of plates) { const f = Math.sign(p.z); let m = -9, l = 0; for (const sx of [-0.2, 0, 0.2]) for (const sy of [-0.05, 0.05]) { field(p.x + sx, p.y + sy, p.z, dents, K, u); m = Math.max(m, u[2] * f); l += u[2] * f * Math.sign(sx); } field(p.x, p.y, p.z, dents, K, u); o.position.set(p.x + u[0], p.y, p.z + (m < -0.001 ? m + 0.012 : 0) * f); o.rotation.z = clamp(l * 1.2, -0.22, 0.22); }
    for (const o of back) o.visible = !dents.length; job = null; return true;
  }
  const me = {
    get dents() { return cur; }, ready: () => !!(K || prep()),
    set(dents) { if (dents === cur || (!parts && !prep())) return; const zones = [...dents.filter((d) => !cur.includes(d)), ...cur.filter((d) => !dents.includes(d))]; cur = dents; if (!zones.length) return; job = { dents, zones: job ? [...job.zones, ...zones] : zones, k: 0, i: 0, hit: false }; jobs.add(me); },
    step, get busy() { return !!job; },
  };
  return me;
}
const jobs = new Set();
/** 每帧花几毫秒推进没算完的凹陷 */
export function pumpCrush(ms = 4) { if (!jobs.size) return; const t = performance.now() + ms; for (const j of jobs) { if (j.step(t)) jobs.delete(j); else return; } }

/** 世界坐标的碰撞 → 车身坐标里的一处凹痕。nx,nz 是把这台车推开的方向；off 是撞在前圈还是后圈 */
function locate(h, L, W, nx, nz, off, imp, soft) {
  const s = Math.sin(h), c = Math.cos(h), lx = nx * c - nz * s, lz = nx * s + nz * c, t = Math.min(W / 2 / Math.max(1e-4, Math.abs(lx)), (L / 2 + Math.sign(lz) * off) / Math.max(1e-4, Math.abs(lz)));
  const end = Math.abs(lz) * t + -Math.sign(lz) * off > L / 2 - 0.25 && Math.abs(lz) > 0.35;
  return { x: clamp(-lx * t, -W / 2, W / 2), y: 0.5 + Math.random() * 0.16, z: clamp(off - lz * t, -L / 2, L / 2), nx: lx, nz: lz, r: clamp(0.5 + imp * 0.022, 0.5, 1), d: clamp((imp - 2) * 0.017, 0.015, 0.3) * soft, s: Math.random() * 6.28, end };
}
/** 离得近的并成一处，攒多了并到最近的一处 */
function addDent(list, d) {
  let bi = -1, bd = 1e9; list.forEach((o, i) => { const q = Math.hypot(o.x - d.x, o.y - d.y, o.z - d.z); if (q < bd) { bd = q; bi = i; } });
  if (bi >= 0 && (bd < 0.32 || list.length >= ND)) { const o = list[bi], k = d.d / (o.d + d.d); return list.map((q, i) => (i === bi ? { ...o, x: o.x + (d.x - o.x) * k * 0.5, z: o.z + (d.z - o.z) * k * 0.5, r: Math.max(o.r, d.r), d: Math.min(0.34, Math.max(o.d, d.d) + Math.min(o.d, d.d) * 0.35) } : q)); }
  return [...list, d];
}
/** 别人的车：只凹，不掉漆 */
export function dentOther(mesh, h, nx, nz, off, imp) { const D = mesh.userData; if (imp < 3 || !D.meta) return; const C = (D.crush ||= createCrush(mesh)); if (C.ready()) C.set(addDent(C.dents, locate(h, D.meta.L, D.meta.W, nx, nz, off, imp * 1.25, 1))); }
export function healOther(mesh) { const C = mesh?.userData.crush; if (C && C.dents.length) C.set([]); }

// ---------- 掉漆、裂纹、碎灯：画在玩家这台车自己的材质上 ----------
const NOISE = `
float wh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(wh(i), wh(i + vec3(1,0,0)), f.x), mix(wh(i + vec3(0,1,0)), wh(i + vec3(1,1,0)), f.x), f.y), mix(mix(wh(i + vec3(0,0,1)), wh(i + vec3(1,0,1)), f.x), mix(wh(i + vec3(0,1,1)), wh(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const VARY = (s) => { s.vertexShader = 'varying vec3 vWk;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWk = position;'); };
export function wreckMats(own) {
  const U = { dent: { value: Array.from({ length: ND }, () => new THREE.Vector4()) }, crk: { value: Array.from({ length: NC }, () => new THREE.Vector4()) }, cn: { value: Array.from({ length: NC }, () => new THREE.Vector3(0, 0, 1)) }, lit: { value: new THREE.Vector4(1, 1, 1, 1) }, on: { value: 0 } };
  own.paint.onBeforeCompile = (s) => {
    s.uniforms.uDent = U.dent; s.uniforms.uOn = U.on; VARY(s);
    s.fragmentShader = `varying vec3 vWk; uniform vec4 uDent[${ND}]; uniform float uOn; float wkE = 0.;\n${NOISE}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
 if (uOn > 0.) { float m = 0.; for (int i = 0; i < ${ND}; i++) { vec4 q = uDent[i]; if (q.w > 0.) m = max(m, q.w * (1. - smoothstep(.12, .62 + q.w * .3, distance(vWk, q.xyz)))); }
  if (m > .01) { float n = wn(vWk * 9.) * .6 + wn(vWk * 27.) * .4, st = wn(vec3(vWk.y * 70., (vWk.x + vWk.z) * 2.2, vWk.x * 3.)); // st：顺着车身的长划痕
   float a = smoothstep(.6, .64, m * .62 + n * .6 - .16), b = smoothstep(.7, .8, m * .62 + n * .62 - .15) * smoothstep(.35, .6, st), c = smoothstep(.62, .7, st) * smoothstep(.06, .4, m) * .8;
   vec3 primer = vec3(.19, .195, .2), steel = vec3(.34, .33, .32) * (.7 + .5 * st);
   diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .38 * m * n), primer, max(a, c)); diffuseColor.rgb = mix(diffuseColor.rgb, steel, b); wkE = max(max(a, c), m * .45); } }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .78, wkE);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= 1. - wkE;\n#endif');
  };
  own.glass.onBeforeCompile = (s) => {
    s.uniforms.uCrk = U.crk; s.uniforms.uCn = U.cn; VARY(s);
    s.fragmentShader = `varying vec3 vWk; uniform vec4 uCrk[${NC}]; uniform vec3 uCn[${NC}];\n${NOISE}\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
 float ck = 0.; for (int i = 0; i < ${NC}; i++) { vec4 q = uCrk[i]; if (q.w <= 0.) continue; vec3 d = vWk - q.xyz, n = uCn[i]; if (abs(dot(d, n)) > .5) continue;
  vec3 t = normalize(cross(vec3(0., 1., .01), n)), b = cross(n, t); vec2 p = vec2(dot(d, t), dot(d, b)); float r = length(p) + 1e-4; if (r > q.w) continue;
  float px = max(length(fwidth(p)) * .7, .0008), sd = q.x * 7. + q.z * 3., an = atan(p.y, p.x) * 2.3873 + (wn(vec3(p * 9., sd)) - .5) * .55, sec = floor(an), h = wh(vec3(mod(sec + 30., 15.), sd, 1.));
  float fade = 1. - smoothstep(q.w * (.35 + .6 * h), q.w * (.45 + .6 * h), r), w = .0013 * (1.3 - r / q.w), I = clamp(w * 2.6 / px, .3, 1.);
  float ray = (1. - smoothstep(w, w + px, abs(fract(an) - .5) * r / 2.3873)) * fade * I;
  float rr = pow(r / q.w, .62) * 6.5 + (h - .5) * .9, ring = (1. - smoothstep(w, w + px, abs(fract(rr) - .5) * q.w * .2)) * I * step(.42, wh(vec3(floor(rr), mod(sec + 30., 15.), sd))) * (1. - smoothstep(.45, .8, r / q.w));
  float core = (1. - smoothstep(.02, .085, r + (wn(vec3(p * 60., 2.)) - .5) * .05)) * .8; ck = max(ck, max(max(ray, ring * .8), core)); }
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .82, .85), ck * .9); diffuseColor.a = max(diffuseColor.a, ck * .9);`);
  };
  const lamp = (front) => (s) => { s.uniforms.uLit = U.lit; VARY(s); s.fragmentShader = 'varying vec3 vWk; uniform vec4 uLit;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n float wl = mix(uLit.${front ? 'y' : 'w'}, uLit.${front ? 'x' : 'z'}, smoothstep(-.06, .06, vWk.x)); totalEmissiveRadiance *= wl; diffuseColor.rgb *= .25 + .75 * wl;`); };
  own.drl.onBeforeCompile = lamp(true); own.tail.onBeforeCompile = lamp(false);
  return U;
}

/** 玩家的车损：state 是不可变对象，倒带时直接换回旧的 */
export function createDamage({ scene, world, player, getMesh, puff, sfx, color, onChange }) {
  let st = FRESH, on = true, lastT = 0, smokeT = 0;
  const api = {
    get state() { return st; }, get on() { return on; }, set on(v) { on = v; if (!v) api.repair(); },
    /** 大灯还剩几成亮 */
    get beam() { const [l, r] = st.lights; return 0.12 + 0.44 * (l + r); }, get side() { const [l, r] = st.lights; return l === r ? 0 : l ? 0.6 : -0.6; },
    restore(s) { s = s || FRESH; if (s === st) return; st = s; show(); },
    repair() { const was = st !== FRESH; api.restore(FRESH); return was; },
    /** n：把玩家推开的方向；off：撞在车身中心前后多少米；narrow：树和灯杆只凹窄窄一条 */
    hit(imp, n, off = 0, narrow = false) {
      const C = crush(); if (!on || imp < 3.2 || !n || !C) return; const now = performance.now(); if (now - lastT < 90) return; lastT = now;
      const d = locate(player.heading, player.spec.L, player.spec.W, n.nx, n.nz, off, imp, narrow ? 1.3 : 1); if (narrow) { d.r = 0.5; d.x = clamp(n.lx || 0, -0.8, 0.8); }
      const lights = [...st.lights], cracks = [...st.cracks], front = d.z > 0; let broke = false;
      if (d.end && imp > 8) for (const [i, sx] of [[0, 1], [1, -1]]) { const k = i + (front ? 0 : 2); if (lights[k] && (d.x * sx > 0.18 || imp > 15)) { lights[k] = 0; broke = true; } }
      if (imp > (d.end ? 10.5 : 9)) { const g = pane(d); if (g && cracks.length < NC && !cracks.some((c) => Math.hypot(c.x - g.x, c.y - g.y, c.z - g.z) < 0.5)) { g.r = clamp(0.28 + imp * 0.017, 0.35, 0.75); cracks.push(g); broke = true; } }
      st = { dents: addDent(st.dents, d), cracks, lights, hp: Math.max(4, st.hp - (imp - 2.5) * (narrow ? 0.75 : 1.05)) }; show();
      if (broke) sfx('smash'); if (imp > 6) chips(d, Math.min(14, 2 + imp * 0.5 | 0), broke);
    },
    update(dt) { stepChips(dt); const M = getMesh(); if (st.hp > 34 || !M.userData.meta) return; if ((smokeT -= dt) < 0) { const h = player.heading, L = player.spec.L / 2 - 0.75, bad = st.hp < 16; smokeT = bad ? 0.07 : 0.14; puff(player.x + Math.sin(h) * L + (Math.random() - 0.5) * 0.5, player.y + 0.95, player.z + Math.cos(h) * L + (Math.random() - 0.5) * 0.5, bad ? 0x2c2c30 : 0xb4b8bd, bad ? 0.8 : 0.55, bad ? 1.5 : 1, bad ? 0.42 : 0.26); } },
  };
  function crush() { const M = getMesh(), C = (M.userData.crush ||= createCrush(M)); return C.ready() ? C : null; }
  function show() {
    const M = getMesh(), C = crush(), U = M.userData.wreckU; if (C) C.set(st.dents);
    if (U) {
      U.dent.value.forEach((v, i) => { const d = st.dents[i]; if (d) v.set(d.x, d.y, d.z, clamp(d.d * 4.2, 0.12, 1)); else v.set(0, 0, 0, 0); }); U.on.value = st.dents.length ? 1 : 0;
      U.crk.value.forEach((v, i) => { const c = st.cracks[i]; if (c) { v.set(c.x, c.y, c.z, c.r); U.cn.value[i].set(c.nx, c.ny, c.nz); } else v.set(0, 0, 0, 0); }); U.lit.value.set(...st.lights);
    }
    onChange?.(st);
  }
  /** 离撞击点最近的那块玻璃：前后挡取中间高度，侧窗取同侧 */
  function pane(d) {
    const g = getMesh().userData.body.children.find((o) => o.name === 'glass')?.geometry; if (!g) return null; const p = g.attributes.position.array, n = g.attributes.normal.array, L = [];
    let y0 = 9, y1 = 0; for (let i = 0; i < p.length; i += 3) { const f = d.end ? n[i + 2] * Math.sign(d.z) : n[i] * Math.sign(d.x); if (f < 0.25) continue; L.push(i); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    let best = -1, bd = 1e9; const ty = y0 + (y1 - y0) * (0.4 + Math.random() * 0.25); for (const i of L) { const q = (p[i] - d.x * 0.6) ** 2 + ((p[i + 1] - ty) * 1.6) ** 2 + (d.end ? 0 : (p[i + 2] - d.z) ** 2); if (q < bd) { bd = q; best = i; } }
    return best < 0 ? null : { x: p[best], y: p[best + 1], z: p[best + 2], nx: n[best], ny: n[best + 1], nz: n[best + 2] };
  }
  // ---- 碎片：塑料、漆皮、玻璃渣 ----
  const N = 36, im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.035, 0.17), new THREE.MeshStandardMaterial({ roughness: 0.5 }), N), Q = Array.from({ length: N }, () => ({ t: 99 })), zero = new THREE.Matrix4().makeScale(0, 0, 0), m4 = new THREE.Matrix4(), eu = new THREE.Euler(), qt = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(); let qi = 0;
  for (let i = 0; i < N; i++) { im.setMatrixAt(i, zero); im.setColorAt(i, col.setHex(0x111214)); } im.frustumCulled = false; im.visible = false; im.castShadow = false; scene.add(im);
  function chips(d, n, glass) {
    const h = player.heading, s = Math.sin(h), c = Math.cos(h), x = player.x + d.x * c + d.z * s, z = player.z - d.x * s + d.z * c; im.visible = true;
    while (n--) { const i = qi++ % N, o = Q[i], R = Math.random, k = R(), g = glass && k > 0.6; Object.assign(o, { t: 0, x, y: player.y + 0.35 + R() * 0.5, z, vx: player.vx * (0.3 + R() * 0.6) + (R() - 0.5) * 7, vy: 1.5 + R() * 4, vz: player.vz * (0.3 + R() * 0.6) + (R() - 0.5) * 7, a: R() * 6, b: R() * 6, w: (R() - 0.5) * 22, k: g ? 0.22 : 0.45 + R() * 0.75 }); im.setColorAt(i, col.setHex(g ? 0xbfd0d6 : k < 0.35 ? color() : 0x111214)); }
    im.instanceColor.needsUpdate = true;
  }
  function stepChips(dt) {
    if (!im.visible) return; let live = false;
    Q.forEach((o, i) => {
      if (o.t > 14) { im.setMatrixAt(i, zero); return; } o.t += dt; live = true;
      if (!o.rest || o.t < 0.1) { o.rest = false; o.vy -= 17 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.a += o.w * dt; const g = world.groundY(o.x, o.z, o.y + 0.6) + 0.03; if (o.y < g) { o.y = g; o.vy = -o.vy * 0.3; o.vx *= 0.6; o.vz *= 0.6; o.w *= 0.5; if (Math.hypot(o.vx, o.vz) < 0.4) { o.rest = true; o.a = Math.round(o.a / Math.PI) * Math.PI; } } }
      sc.setScalar(o.t > 13 ? Math.max(0, 14 - o.t) * o.k : o.k); eu.set(o.a, o.b, 0, 'YXZ'); im.setMatrixAt(i, m4.compose(v.set(o.x, o.y, o.z), qt.setFromEuler(eu), sc));
    });
    im.instanceMatrix.needsUpdate = true; if (!live) im.visible = false;
  }
  return api;
}
