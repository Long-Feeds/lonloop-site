// 落日狂飙 — 鸣沙岛：地形、道路、城镇、植被、可破坏物、坡道
import * as THREE from '../vendor/three.module.min.js';
import { makeNoise, rng, clamp, lerp, smoothstep } from './noise.js?v=fbac7599';

export const HALF = 1300;
const SEG = 360;
const CELL = (HALF * 2) / SEG;
export const TOWN = { x: 300, z: 330, hw: 190, hh: 140, y: 12 };
export const DESERT = { x: -470, z: 430, r: 250 };
const ROAD_CELL = 20;

const N = makeNoise(20261221);

function islandR(a) {
  return 1000 + 110 * N.n2(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 + 5) + 45 * N.n2(Math.cos(a) * 3.1 - 2, Math.sin(a) * 3.1 + 8);
}
function townMask(x, z) {
  const dx = Math.max(0, Math.abs(x - TOWN.x) - TOWN.hw - 24), dz = Math.max(0, Math.abs(z - TOWN.z) - TOWN.hh - 24);
  return smoothstep(110, 0, Math.hypot(dx, dz));
}
function desertMask(x, z) { return smoothstep(DESERT.r + 130, DESERT.r - 40, Math.hypot(x - DESERT.x, z - DESERT.z)); }

function rawHeight(x, z) {
  const d = Math.hypot(x, z), a = Math.atan2(z, x);
  const t = d / islandR(a);
  const land = smoothstep(1.06, 0.86, t);
  let h = -22 + 28 * land;
  h += (N.fbm(x * 0.0022 + 11, z * 0.0022 - 7, 4) * 0.5 + 0.5) * 34 * land;
  const mw = smoothstep(-60, -480, z) * smoothstep(0.97, 0.62, t);
  h += mw * N.ridge(x * 0.0016 + 3, z * 0.0016 + 9, 5) * 230;
  const dw = desertMask(x, z) * land;
  h = lerp(h, 5 + 2.5 * N.fbm(x * 0.012, z * 0.012, 2) + 1.5, dw);
  h = lerp(h, TOWN.y, townMask(x, z));
  return h;
}

// ---------- splines ----------
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
export function splinePoints(ctrl, closed, spacing) {
  const dense = [];
  const n = ctrl.length;
  const segs = closed ? n : n - 1;
  for (let s = 0; s < segs; s++) {
    const g = (k) => closed ? ctrl[(k + n) % n] : ctrl[clamp(k, 0, n - 1)];
    const p0 = g(s - 1), p1 = g(s), p2 = g(s + 1), p3 = g(s + 2);
    const steps = 40;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      dense.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  if (!closed) dense.push(ctrl[n - 1].slice());
  // resample uniformly
  const out = [dense[0]];
  let acc = 0;
  const loop = closed ? dense.concat([dense[0]]) : dense;
  for (let i = 1; i < loop.length; i++) {
    let [ax, az] = loop[i - 1]; const [bx, bz] = loop[i];
    let segLen = Math.hypot(bx - ax, bz - az);
    while (acc + segLen >= spacing) {
      const k = (spacing - acc) / segLen;
      ax = ax + (bx - ax) * k; az = az + (bz - az) * k;
      out.push([ax, az]);
      segLen = Math.hypot(bx - ax, bz - az);
      acc = 0;
    }
    acc += segLen;
  }
  if (closed) { const l = out[out.length - 1]; if (Math.hypot(l[0] - out[0][0], l[1] - out[0][1]) < spacing * 0.5) out.pop(); }
  else out.push(loop[loop.length - 1].slice());
  return out;
}
function roundedRect(cx, cz, hw, hh, r) {
  const pts = [];
  const corner = (x, z, a0) => { for (let k = 0; k <= 6; k++) { const a = a0 + (k / 6) * Math.PI / 2; pts.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); } };
  corner(cx + hw - r, cz + hh - r, 0);
  corner(cx - hw + r, cz + hh - r, Math.PI / 2);
  corner(cx - hw + r, cz - hh + r, Math.PI);
  corner(cx + hw - r, cz - hh + r, Math.PI * 1.5);
  return pts;
}
function boxBlur(arr, radius, closed, passes) {
  const n = arr.length;
  let a = Float32Array.from(arr);
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = -radius; k <= radius; k++) {
        let j = i + k;
        if (closed) j = (j + n) % n; else j = clamp(j, 0, n - 1);
        s += a[j]; c++;
      }
      b[i] = s / c;
    }
    a = b;
  }
  return a;
}

// ---------- textures ----------
function roadTexture(kind) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = kind === 'town' ? '#5c5f66' : '#55585e'; g.fillRect(0, 0, 128, 256);
  const r = rng(kind === 'town' ? 7 : 3);
  for (let i = 0; i < 2600; i++) { const v = 70 + r() * 45 | 0; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(r() * 128, r() * 256, 1.5, 1.5); }
  g.fillStyle = '#e8e8e2'; g.fillRect(5, 0, 4, 256); g.fillRect(119, 0, 4, 256);
  if (kind === 'town') { g.fillStyle = '#f0f0ea'; g.fillRect(62, 0, 4, 120); }
  else if (kind === 'pass') { g.fillStyle = '#f2c230'; g.fillRect(59, 0, 3, 256); g.fillRect(66, 0, 3, 256); }
  else { g.fillStyle = '#f2c230'; g.fillRect(62, 0, 4, 150); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function windowTextures() {
  const mk = (lit) => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, 128, 128);
    const r = rng(lit ? 11 : 11);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const on = r() < 0.55;
      if (lit) g.fillStyle = on ? `hsl(${38 + r() * 14},90%,${60 + r() * 20}%)` : '#000';
      else g.fillStyle = '#5d6a7c';
      g.fillRect(x * 32 + 7, y * 32 + 8, 18, 16);
    }
    if (!lit) { g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, 128, 3); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  return { base: mk(false), lit: mk(true) };
}

// ===================================================================
export function buildWorld(scene, quality) {
  const W = { roads: [], ramps: [], lampMats: [], windowMat: null };
  const R = rng(4242);

  // ---------- roads (2D first) ----------
  const coastCtrl = [];
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2;
    const r = islandR(a) * 0.83;
    coastCtrl.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const defs = [];
  defs.push({ name: '环岛海岸公路', kind: 'coast', closed: true, width: 16, ctrl: coastCtrl, spacing: 3 });
  defs.push({ name: '港湾镇环路', kind: 'town', closed: true, width: 14, ctrl: roundedRect(TOWN.x, TOWN.z, TOWN.hw, TOWN.hh, 46), spacing: 3, flat: TOWN.y });
  defs.push({ name: '中央大街', kind: 'town', closed: false, width: 13, ctrl: [[TOWN.x, TOWN.z - TOWN.hh], [TOWN.x, TOWN.z + TOWN.hh]], spacing: 3, flat: TOWN.y });
  defs.push({ name: '灯塔路', kind: 'town', closed: false, width: 13, ctrl: [[TOWN.x - TOWN.hw, TOWN.z], [TOWN.x + TOWN.hw, TOWN.z]], spacing: 3, flat: TOWN.y });
  const coastAt = (ang) => { const r = islandR(ang) * 0.83; return [Math.cos(ang) * r, Math.sin(ang) * r]; };
  defs.push({ name: '雪松岭山道', kind: 'pass', closed: false, width: 12, spacing: 3, hostStart: 0, hostEnd: 0,
    ctrl: [coastAt(-2.55), [-560, -430], [-400, -470], [-300, -600], [-150, -520], [-40, -650], [90, -560], [210, -640], [360, -520], [470, -470], coastAt(-0.62)] });
  defs.push({ name: '嘉年华大道', kind: 'coast', closed: false, width: 14, spacing: 3, hostStart: 1, hostEnd: 0,
    ctrl: [[TOWN.x, TOWN.z + TOWN.hh], [TOWN.x, TOWN.z + TOWN.hh + 90], [TOWN.x + 30, TOWN.z + TOWN.hh + 200], coastAt(1.12)] });
  defs.push({ name: '盐滩公路', kind: 'coast', closed: false, width: 14, spacing: 3, hostStart: 1, hostEnd: 0,
    ctrl: [[TOWN.x - TOWN.hw, TOWN.z], [TOWN.x - TOWN.hw - 90, TOWN.z - 10], [-20, 260], [-250, 220], [-520, 170], coastAt(2.85)] });
  defs.push({ name: '松林北路', kind: 'coast', closed: false, width: 13, spacing: 3, hostStart: 1, hostEnd: 4,
    ctrl: [[TOWN.x, TOWN.z - TOWN.hh], [TOWN.x - 6, TOWN.z - TOWN.hh - 90], [250, 30], [180, -160], [150, -330], [110, -470]] });
  defs.push({ name: '东岬路', kind: 'coast', closed: false, width: 13, spacing: 3, hostStart: 1, hostEnd: 0,
    ctrl: [[TOWN.x + TOWN.hw, TOWN.z], [TOWN.x + TOWN.hw + 90, TOWN.z + 6], coastAt(0.42)] });

  for (const d of defs) {
    const pts = splinePoints(d.ctrl, d.closed, d.spacing);
    const n = pts.length;
    const road = { id: W.roads.length, name: d.name, kind: d.kind, closed: d.closed, width: d.width, n,
      x: new Float32Array(n), z: new Float32Array(n), y: new Float32Array(n), dx: new Float32Array(n), dz: new Float32Array(n), cum: new Float32Array(n), def: d };
    for (let i = 0; i < n; i++) { road.x[i] = pts[i][0]; road.z[i] = pts[i][1]; }
    for (let i = 0; i < n; i++) {
      const a = d.closed ? (i - 1 + n) % n : Math.max(0, i - 1), b = d.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
      const ddx = road.x[b] - road.x[a], ddz = road.z[b] - road.z[a], l = Math.hypot(ddx, ddz) || 1;
      road.dx[i] = ddx / l; road.dz[i] = ddz / l;
      if (i > 0) road.cum[i] = road.cum[i - 1] + Math.hypot(road.x[i] - road.x[i - 1], road.z[i] - road.z[i - 1]);
    }
    road.len = road.cum[n - 1] + (d.closed ? Math.hypot(road.x[0] - road.x[n - 1], road.z[0] - road.z[n - 1]) : 0);
    W.roads.push(road);
  }
  // road spatial hash
  const rhash = new Map();
  const hk = (cx, cz) => cx * 100003 + cz;
  for (const road of W.roads) for (let i = 0; i < road.n; i++) {
    const k = hk(Math.floor(road.x[i] / ROAD_CELL), Math.floor(road.z[i] / ROAD_CELL));
    let a = rhash.get(k); if (!a) rhash.set(k, a = []); a.push(road.id, i);
  }
  function roadQuery(x, z, rad = 1, filter = -1) {
    const cx = Math.floor(x / ROAD_CELL), cz = Math.floor(z / ROAD_CELL);
    let best = null, bd = 1e18;
    for (let i = -rad; i <= rad; i++) for (let j = -rad; j <= rad; j++) {
      const a = rhash.get(hk(cx + i, cz + j)); if (!a) continue;
      for (let k = 0; k < a.length; k += 2) {
        if (filter >= 0 && a[k] !== filter) continue;
        const road = W.roads[a[k]], s = a[k + 1];
        const ddx = x - road.x[s], ddz = z - road.z[s], d2 = ddx * ddx + ddz * ddz;
        if (d2 < bd) { bd = d2; best = [road, s]; }
      }
    }
    if (!best) return null;
    const [road, s] = best;
    // project onto local segment
    const lx = x - road.x[s], lz = z - road.z[s];
    const along = lx * road.dx[s] + lz * road.dz[s];
    const side = lx * -road.dz[s] + lz * road.dx[s];
    let s2 = along >= 0 ? s + 1 : s - 1;
    if (road.closed) s2 = (s2 + road.n) % road.n; else s2 = clamp(s2, 0, road.n - 1);
    const segL = Math.hypot(road.x[s2] - road.x[s], road.z[s2] - road.z[s]) || 1;
    const f = clamp(Math.abs(along) / segL, 0, 1);
    const y = road.y[s] + (road.y[s2] - road.y[s]) * f;
    return { road, i: s, along, side, dist: Math.abs(side), y, dx: road.dx[s], dz: road.dz[s], s: road.cum[s] + along };
  }
  W.roadQuery = roadQuery;

  // road heights
  for (const road of W.roads) {
    const d = road.def;
    if (d.flat !== undefined) { road.y.fill(d.flat); continue; }
    const raw = new Float32Array(road.n);
    for (let i = 0; i < road.n; i++) raw[i] = rawHeight(road.x[i], road.z[i]);
    let sm = boxBlur(raw, 18, road.closed, 3);
    for (let i = 0; i < road.n; i++) road.y[i] = Math.max(3.2, sm[i]);
  }
  // junction blends (hosts resolved after host heights exist)
  for (const road of W.roads) {
    const d = road.def;
    if (d.flat !== undefined || road.closed) continue;
    const ends = [[0, d.hostStart], [road.n - 1, d.hostEnd]];
    for (const [idx, host] of ends) {
      if (host === undefined) continue;
      const q = roadQuery(road.x[idx], road.z[idx], 3, host);
      if (!q) continue;
      const hy = q.y, span = 40;
      for (let k = 0; k < span; k++) {
        const i = idx === 0 ? k : road.n - 1 - k;
        road.y[i] = lerp(hy, road.y[i], smoothstep(0, span, k));
      }
    }
  }

  // ---------- heightmap ----------
  const NV = SEG + 1;
  const hm = new Float32Array(NV * NV);
  const roadDistMap = new Float32Array(NV * NV);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
    const x = -HALF + i * CELL, z = -HALF + j * CELL;
    let h = rawHeight(x, z);
    const q = roadQuery(x, z, 2);
    let rd = 999;
    if (q) {
      rd = q.dist;
      const inner = q.road.width / 2 + 2.5, outer = inner + 24;
      const target = q.y - 0.3;
      if (q.dist < outer) h = lerp(h, target, smoothstep(outer, inner, q.dist));
    }
    hm[j * NV + i] = h; roadDistMap[j * NV + i] = rd;
  }
  function terrainH(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, SEG - 0.001), fz = clamp((z + HALF) / CELL, 0, SEG - 0.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
    const a = hm[j * NV + i], b = hm[j * NV + i + 1], c = hm[(j + 1) * NV + i], d = hm[(j + 1) * NV + i + 1];
    // match triangle split (a,c,b) / (b,c,d)
    if (u + v < 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  W.terrainH = terrainH;

  // ---------- ramps ----------
  function addRamp(roadId, s, label) {
    const road = W.roads[roadId];
    const i = Math.round(s / 3) % road.n;
    const ramp = { x: road.x[i], z: road.z[i], y: road.y[i], dx: road.dx[i], dz: road.dz[i], len: 16, w: 9, h: 3.2, label, road: roadId, i };
    W.ramps.push(ramp);
    return ramp;
  }
  function rampHeight(x, z) {
    for (const r of W.ramps) {
      const lx = x - r.x, lz = z - r.z;
      const u = lx * r.dx + lz * r.dz;
      if (u < -r.len / 2 || u > r.len / 2) continue;
      const v = lx * -r.dz + lz * r.dx;
      if (Math.abs(v) > r.w / 2) continue;
      const t = (u + r.len / 2) / r.len;
      return { h: r.h * t * t * 0.4 + r.h * t * 0.6, ramp: r };
    }
    return null;
  }
  W.rampHeight = rampHeight;

  function groundInfo(x, z) {
    const q = roadQuery(x, z, 1);
    let y, onRoad = false;
    if (q && q.dist < q.road.width / 2 + 0.6) { y = q.y; onRoad = true; }
    else y = terrainH(x, z);
    const r = W.ramps.length ? rampHeight(x, z) : null;
    if (r) y += r.h;
    return { y, onRoad, q, ramp: r ? r.ramp : null };
  }
  W.groundInfo = groundInfo;
  W.groundY = (x, z) => groundInfo(x, z).y;

  // ---------- terrain mesh ----------
  {
    const pos = new Float32Array(NV * NV * 3), col = new Float32Array(NV * NV * 3);
    const c = new THREE.Color();
    for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
      const k = j * NV + i, x = -HALF + i * CELL, z = -HALF + j * CELL, h = hm[k];
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      const hx = hm[j * NV + Math.min(NV - 1, i + 1)] - hm[j * NV + Math.max(0, i - 1)];
      const hz = hm[Math.min(NV - 1, j + 1) * NV + i] - hm[Math.max(0, j - 1) * NV + i];
      const slope = Math.hypot(hx, hz) / (2 * CELL);
      const nz = N.n2(x * 0.02, z * 0.02) * 0.5 + 0.5;
      const dw = desertMask(x, z), tw = townMask(x, z);
      if (h < 0.5) c.setRGB(0.55, 0.5, 0.36).lerp(new THREE.Color(0.18, 0.3, 0.32), smoothstep(0.5, -8, h));
      else if (h < 3.2) c.setRGB(0.86, 0.78, 0.56);
      else {
        c.setRGB(0.32 + nz * 0.1, 0.5 + nz * 0.1, 0.22);
        if (h > 60) c.lerp(new THREE.Color(0.26, 0.4, 0.24), smoothstep(60, 110, h));
        if (slope > 0.55 || h > 130) c.lerp(new THREE.Color(0.46, 0.43, 0.4), Math.max(smoothstep(0.55, 0.9, slope), smoothstep(130, 160, h)));
        if (h > 165) c.lerp(new THREE.Color(0.95, 0.96, 0.98), smoothstep(165, 185, h));
        c.lerp(new THREE.Color(0.88 + nz * 0.05, 0.74 + nz * 0.05, 0.52), dw);
        c.lerp(new THREE.Color(0.55, 0.55, 0.53), smoothstep(0.35, 0.8, tw));
      }
      const rd = roadDistMap[k];
      if (rd < 14 && h > 1 && tw < 0.5) c.lerp(new THREE.Color(0.52, 0.45, 0.35), smoothstep(14, 9, rd) * 0.7);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    const idx = new Uint32Array(SEG * SEG * 6);
    let p = 0;
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const a = j * NV + i, b = a + 1, cc = a + NV, d = cc + 1;
      idx[p++] = a; idx[p++] = cc; idx[p++] = b; idx[p++] = b; idx[p++] = cc; idx[p++] = d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.receiveShadow = true;
    scene.add(mesh);
    W.terrainMesh = mesh;
    W.terrainColors = col; W.NV = NV;
  }

  // ---------- sea ----------
  {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshStandardMaterial({ color: 0x1b5a80, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.88 }));
    sea.rotation.x = -Math.PI / 2; sea.position.y = 0;
    scene.add(sea); W.sea = sea;
  }

  // ---------- road meshes ----------
  const texCache = {};
  W.roads.forEach((road, ri) => {
    const kind = road.kind;
    const tex = texCache[kind] || (texCache[kind] = roadTexture(kind));
    const n = road.n, segs = road.closed ? n : n - 1;
    const verts = (segs + 1) * 2;
    const pos = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), nor = new Float32Array(verts * 3);
    for (let k = 0; k <= segs; k++) {
      const i = k % n, hw = road.width / 2;
      const lx = -road.dz[i], lz = road.dx[i];
      const y = road.y[i] + 0.04;
      pos.set([road.x[i] + lx * hw, y, road.z[i] + lz * hw, road.x[i] - lx * hw, y, road.z[i] - lz * hw], k * 6);
      nor.set([0, 1, 0, 0, 1, 0], k * 6);
      const v = (k === segs && road.closed ? road.len : road.cum[i]) / 14;
      uv.set([0, v, 1, v], k * 4);
    }
    const idx = [];
    for (let k = 0; k < segs; k++) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    // winding check: flip if facing down
    const mat = new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2 - ri, polygonOffsetUnits: -4 - ri * 2, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    scene.add(mesh);
  });

  // ---------- static colliders ----------
  const SC = 24, shash = new Map();
  function addCollider(o) {
    const r = o.r || Math.max(o.hx, o.hz) * 1.5;
    for (let cx = Math.floor((o.x - r) / SC); cx <= Math.floor((o.x + r) / SC); cx++)
      for (let cz = Math.floor((o.z - r) / SC); cz <= Math.floor((o.z + r) / SC); cz++) {
        const k = hk(cx, cz); let a = shash.get(k); if (!a) shash.set(k, a = []); a.push(o);
      }
  }
  // ---------- 能撞飞的东西：树、路灯、路边桩 ----------
  const falling = new Set(), fM = new THREE.Matrix4(), fT = new THREE.Matrix4(), fR = new THREE.Matrix4(), fAx = new THREE.Vector3();
  /** min 撞飞所需车速；loss 车速损失比例；c 重心高度 */
  const fellable = (x, y, z, kind, r, o) => { const f = { x, y, z, kind, parts: [], ...o }; addCollider({ x, z, r, kind, f, get gone() { return f.out; } }); return f; };
  const part = (f, im, idx) => { const m = new THREE.Matrix4(); im.getMatrixAt(idx, m); f.parts.push([im, idx, m]); };
  const place = (f, M) => { for (const [im, idx, m] of f.parts) { fM.copy(m); if (M) fM.premultiply(M); im.setMatrixAt(idx, fM); im.instanceMatrix.addUpdateRange(idx * 16, 16); im.instanceMatrix.needsUpdate = true; } };
  W.fell = (f, vx, vz) => {
    if (f.out) return; const v = Math.hypot(vx, vz) || 1, k = f.kind === 'tree' ? 0.62 : 0.85; f.out = true; f.t = 0; f.a = 0; f.rest = false; f.p = [f.x, f.y + f.c, f.z]; f.v = [vx * k + (Math.random() - 0.5) * 3, 3 + v * (f.kind === 'tree' ? 0.13 : 0.2), vz * k + (Math.random() - 0.5) * 3];
    f.ax = [-vz / v, vx / v]; f.w = 1.4 + v * 0.05 + Math.random(); f.yaw = 0; f.wy = (Math.random() - 0.5) * 2; falling.add(f);
  };
  W.updateFelled = (dt, px, pz) => {
    for (const f of falling) {
      f.t += dt; if (f.rest) { if (f.t > 20 && Math.hypot(f.x - px, f.z - pz) > 150) { f.out = false; falling.delete(f); place(f, null); } continue; }
      f.v[1] -= 20 * dt; for (let i = 0; i < 3; i++) f.p[i] += f.v[i] * dt; f.a += f.w * dt; f.yaw += f.wy * dt;
      const g = W.groundY(f.p[0], f.p[2]) + f.lie;
      if (f.p[1] < g) { f.p[1] = g; const fr = Math.exp(-3.2 * dt); f.v[0] *= fr; f.v[2] *= fr; f.v[1] = f.v[1] < -5 ? -f.v[1] * 0.25 : 0; f.wy *= fr; const lie = Math.round(f.a / Math.PI - 0.5) * Math.PI + Math.PI / 2; f.w = 0; f.a += (lie - f.a) * Math.min(1, dt * 7); if (Math.hypot(f.v[0], f.v[2]) < 0.3 && Math.abs(lie - f.a) < 0.02) { f.rest = true; f.t = 0; } }
      fM.identity(); fT.makeTranslation(f.p[0], f.p[1], f.p[2]).multiply(fR.makeRotationY(f.yaw)).multiply(fR.makeRotationAxis(fAx.set(f.ax[0], 0, f.ax[1]), f.a)).multiply(fR.makeTranslation(-f.x, -f.y - f.c, -f.z)); place(f, fT);
    }
  };
  W.collide = function (x, z, rad, out) {
    out.length = 0;
    const a = shash.get(hk(Math.floor(x / SC), Math.floor(z / SC)));
    if (!a) return out;
    for (const o of a) {
      if (o.gone) continue;
      if (o.r) {
        const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = rad + o.r;
        if (d < m && d > 1e-4) out.push({ nx: dx / d, nz: dz / d, pen: m - d, o });
      } else {
        const px = clamp(x, o.x - o.hx, o.x + o.hx), pz = clamp(z, o.z - o.hz, o.z + o.hz);
        const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
        if (d < rad) {
          if (d > 1e-4) out.push({ nx: dx / d, nz: dz / d, pen: rad - d, o });
          else { // inside: push out along shortest axis
            const ex = o.hx - Math.abs(x - o.x), ez = o.hz - Math.abs(z - o.z);
            if (ex < ez) out.push({ nx: Math.sign(x - o.x) || 1, nz: 0, pen: ex + rad, o }); else out.push({ nx: 0, nz: Math.sign(z - o.z) || 1, pen: ez + rad, o });
          }
        }
      }
    }
    return out;
  };
  const nearRoad = (x, z, m) => { const q = roadQuery(x, z, 2); return q && q.dist < q.road.width / 2 + m; };

  // ---------- town buildings ----------
  const winTex = windowTextures();
  {
    const P = [], NRM = [], UV = [], COL = [], IDX = [];
    const col = new THREE.Color();
    function addBox(cx, cz, w, d, h, y0, tint) {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
      const floors = Math.max(1, Math.round(h / 4.2)), cols = (len) => Math.max(1, Math.round(len / 5));
      const faces = [
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], cols(w)],
        [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], cols(w)],
        [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], cols(d)],
        [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], cols(d)],
      ];
      for (const f of faces) {
        const base = P.length / 3;
        for (let k = 0; k < 4; k++) { P.push(...f[k]); NRM.push(...f[4]); COL.push(tint.r, tint.g, tint.b); }
        const u = f[5] / 4, v = floors / 4;
        UV.push(0, 0, u, 0, u, v, 0, v);
        IDX.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const base = P.length / 3;
      P.push(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
      for (let k = 0; k < 4; k++) { NRM.push(0, 1, 0); COL.push(tint.r * 0.6, tint.g * 0.6, tint.b * 0.6); UV.push(0.01, 0.995); }
      IDX.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const blocks = [
      [TOWN.x - TOWN.hw, TOWN.x, TOWN.z - TOWN.hh, TOWN.z], [TOWN.x, TOWN.x + TOWN.hw, TOWN.z - TOWN.hh, TOWN.z],
      [TOWN.x - TOWN.hw, TOWN.x, TOWN.z, TOWN.z + TOWN.hh], [TOWN.x, TOWN.x + TOWN.hw, TOWN.z, TOWN.z + TOWN.hh],
    ];
    const palette = [[0.85, 0.78, 0.68], [0.7, 0.74, 0.8], [0.9, 0.86, 0.8], [0.78, 0.62, 0.52], [0.62, 0.68, 0.72], [0.95, 0.9, 0.78]];
    for (const [bx0, bx1, bz0, bz1] of blocks) {
      const ix0 = bx0 + 15, ix1 = bx1 - 15, iz0 = bz0 + 15, iz1 = bz1 - 15;
      const nx = Math.max(1, Math.round((ix1 - ix0) / 30)), nz = Math.max(1, Math.round((iz1 - iz0) / 30));
      const cw = (ix1 - ix0) / nx, cd = (iz1 - iz0) / nz;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        if (R() < 0.12) continue; // plaza / parking
        const cx = ix0 + (a + 0.5) * cw, cz = iz0 + (b + 0.5) * cd;
        // keep clear of rounded corners
        const w = cw - 5 - R() * 5, d = cd - 5 - R() * 5;
        const centrality = 1 - Math.hypot(cx - TOWN.x, cz - TOWN.z) / 260;
        const h = 9 + R() * 18 + Math.max(0, centrality) * R() * 55;
        const pc = palette[(R() * palette.length) | 0];
        col.setRGB(pc[0], pc[1], pc[2]);
        addBox(cx, cz, w, d, h, TOWN.y - 0.5, col);
        addCollider({ x: cx, z: cz, hx: w / 2, hz: d / 2, kind: 'building' });
      }
    }
    // suburbs: small houses scattered near connectors
    let houses = 0;
    for (let t = 0; t < 900 && houses < 90; t++) {
      const x = TOWN.x + (R() - 0.5) * 820, z = TOWN.z + (R() - 0.5) * 700;
      if (Math.abs(x - TOWN.x) < TOWN.hw + 20 && Math.abs(z - TOWN.z) < TOWN.hh + 20) continue;
      const h0 = terrainH(x, z);
      if (h0 < 4 || h0 > 60 || nearRoad(x, z, 9) || !nearRoad(x, z, 40)) continue;
      const w = 9 + R() * 6, d = 8 + R() * 6, h = 5 + R() * 5;
      const pc = palette[(R() * palette.length) | 0];
      col.setRGB(pc[0], pc[1] * 0.95, pc[2] * 0.9);
      addBox(x, z, w, d, h, h0 - 1, col);
      addCollider({ x, z, hx: w / 2, hz: d / 2, kind: 'building' });
      houses++;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(NRM, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(COL, 3));
    geo.setIndex(IDX);
    const mat = new THREE.MeshLambertMaterial({ map: winTex.base, vertexColors: true, emissiveMap: winTex.lit, emissive: 0xffffff, emissiveIntensity: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    W.windowMat = mat;
  }

  // ---------- trees ----------
  {
    const isMobile = quality === 'low';
    const target = isMobile ? 1700 : 3600;
    const pine = [], round = [], palm = [];
    for (let t = 0; t < target * 6 && pine.length + round.length + palm.length < target; t++) {
      const x = (R() * 2 - 1) * 1150, z = (R() * 2 - 1) * 1150;
      const h = terrainH(x, z);
      if (h < 3.5 || h > 160) continue;
      if (townMask(x, z) > 0.05) continue;
      const dw = desertMask(x, z);
      if (dw > 0.4 && R() > 0.04) continue;
      const dens = N.fbm(x * 0.006 + 40, z * 0.006, 3);
      if (dens < -0.15 && R() > 0.15) continue;
      const q = roadQuery(x, z, 2);
      if (q && q.dist < q.road.width / 2 + 5) continue;
      const hx = terrainH(x + 4, z) - h, hz = terrainH(x, z + 4) - h;
      if (Math.hypot(hx, hz) / 4 > 0.8) continue;
      const s = 0.75 + R() * 0.7;
      const T = [x, h, z, s, R() * 6.28, fellable(x, h, z, 'tree', 0.7 * s, { min: 6, loss: 0.13 * s, c: 2.6 * s, lie: 0.9 * s })];
      if (h < 9 && Math.hypot(x, z) > 650) palm.push(T);
      else if (h > 45 || z < -250) pine.push(T);
      else round.push(T);
    }
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    const c = new THREE.Color();
    function inst(geo, mat, list, sx, sy, oy, tintFn) {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => {
        e.set(0, t[4], 0); q4.setFromEuler(e); sv.set(t[3] * sx, t[3] * sy, t[3] * sx); pv.set(t[0], t[1] + oy * t[3], t[2]);
        m4.compose(pv, q4, sv); im.setMatrixAt(i, m4);
        if (tintFn) { tintFn(c, i); im.setColorAt(i, c); }
      });
      list.forEach((t, i) => part(t[5], im, i));
      im.castShadow = !isMobile; im.receiveShadow = false;
      scene.add(im); return im;
    }
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a33, flatShading: true });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const trunk = new THREE.CylinderGeometry(0.25, 0.4, 1, 5); trunk.translate(0, 0.5, 0);
    inst(trunk, trunkMat, pine.concat(round), 1, 3, -0.3);
    const cone = new THREE.ConeGeometry(2.4, 7, 6); cone.translate(0, 6, 0);
    inst(cone, leafMat, pine, 1, 1, 0, (cc) => cc.setRGB(0.16 + R() * 0.06, 0.34 + R() * 0.08, 0.2));
    const ball = new THREE.IcosahedronGeometry(2.8, 0); ball.translate(0, 4.6, 0);
    inst(ball, leafMat, round, 1, 1, 0, (cc) => cc.setHSL(0.22 + R() * 0.08, 0.5, 0.32 + R() * 0.1));
    const ptrunk = new THREE.CylinderGeometry(0.18, 0.3, 8, 5); ptrunk.translate(0, 4, 0);
    inst(ptrunk, trunkMat, palm, 1, 1, 0);
    const fronds = new THREE.BufferGeometry();
    {
      const g = [];
      for (let k = 0; k < 7; k++) {
        const b = new THREE.BoxGeometry(0.9, 0.08, 4.2); b.translate(0, 0, 2.1); b.rotateX(0.35); b.rotateY((k / 7) * Math.PI * 2); b.translate(0, 8, 0);
        g.push(b);
      }
      const merged = mergeGeos(g); fronds.copy(merged);
    }
    inst(fronds, leafMat, palm, 1, 1, 0, (cc) => cc.setHSL(0.27, 0.55, 0.3 + R() * 0.08));
    W.treeCount = pine.length + round.length + palm.length;
  }

  // ---------- rocks ----------
  {
    const list = [];
    for (let t = 0; t < 3000 && list.length < 260; t++) {
      const x = (R() * 2 - 1) * 1100, z = -200 - R() * 900;
      const h = terrainH(x, z); if (h < 20) continue;
      if (nearRoad(x, z, 6)) continue;
      list.push([x, h, z, 1 + R() * 3.5]);
    }
    const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x8a8580, flatShading: true }), list.length);
    const m4 = new THREE.Matrix4(), e = new THREE.Euler();
    list.forEach((r, i) => { e.set(R() * 3, R() * 3, R() * 3); m4.makeRotationFromEuler(e); m4.scale(new THREE.Vector3(r[3], r[3] * 0.7, r[3])); m4.setPosition(r[0], r[1], r[2]); im.setMatrixAt(i, m4); if (r[3] > 2.5) addCollider({ x: r[0], z: r[2], r: r[3] * 0.8, kind: 'rock' }); });
    im.castShadow = quality !== 'low';
    scene.add(im);
  }

  // ---------- roadside posts & lamps ----------
  {
    const posts = [], lamps = [];
    for (const road of W.roads) {
      if (road.kind === 'town') {
        for (let i = 0; i < road.n; i += 14) for (const sd of [1, -1]) {
          const off = road.width / 2 + 2.2;
          const x = road.x[i] - road.dz[i] * off * sd, z = road.z[i] + road.dx[i] * off * sd;
          if (nearRoad(x, z, 1.2) && roadQuery(x, z, 1).road !== road) continue;
          lamps.push([x, road.y[i], z, Math.atan2(road.dx[i], road.dz[i]) + (sd > 0 ? Math.PI / 2 : -Math.PI / 2)]);
        }
      } else {
        for (let i = 0; i < road.n; i += 9) for (const sd of [1, -1]) {
          const off = road.width / 2 + 1.4;
          const x = road.x[i] - road.dz[i] * off * sd, z = road.z[i] + road.dx[i] * off * sd;
          const q = roadQuery(x, z, 1);
          if (q && q.road !== road && q.dist < q.road.width / 2 + 1) continue;
          posts.push([x, road.y[i], z]);
        }
      }
    }
    const postIm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 1.1, 0.18).translate(0, 0.55, 0), new THREE.MeshLambertMaterial({ color: 0xf2f2ee }), posts.length);
    const refl = new THREE.MeshBasicMaterial({ color: 0xff5530 });
    const reflIm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.18, 0.2).translate(0, 0.95, 0), refl, posts.length);
    const m4 = new THREE.Matrix4();
    posts.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); postIm.setMatrixAt(i, m4); reflIm.setMatrixAt(i, m4); const f = fellable(p[0], p[1], p[2], 'post', 0.12, { min: 0, loss: 0.006, c: 0.5, lie: 0.1 }); part(f, postIm, i); part(f, reflIm, i); });
    scene.add(postIm, reflIm);

    const pole = new THREE.CylinderGeometry(0.15, 0.2, 9, 6).translate(0, 4.5, 0);
    const arm = new THREE.BoxGeometry(0.15, 0.15, 3).translate(0, 8.9, 1.4);
    const poleGeo = mergeGeos([pole, arm]);
    const lampIm = new THREE.InstancedMesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0x4a4f58 }), lamps.length);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0x777777 });
    const bulbIm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.2, 1.1).translate(0, 8.75, 2.6), bulbMat, lamps.length);
    const e = new THREE.Euler(), q4 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();
    lamps.forEach((l, i) => { e.set(0, l[3], 0); q4.setFromEuler(e); pv.set(l[0], l[1], l[2]); m4.compose(pv, q4, one); lampIm.setMatrixAt(i, m4); bulbIm.setMatrixAt(i, m4); const f = (l[4] = fellable(l[0], l[1], l[2], 'lamp', 0.35, { min: 6, loss: 0.09, c: 3.6, lie: 0.3 })); part(f, lampIm, i); part(f, bulbIm, i); });
    lampIm.castShadow = quality !== 'low';
    scene.add(lampIm, bulbIm);
    W.lampMats.push(bulbMat);
    // light pools on the ground (cheap fake lighting at night)
    const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,210,140,1)'); gr.addColorStop(1, 'rgba(255,210,140,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    const poolIm = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2).translate(0, 0.12, 2.6), poolMat, lamps.length);
    lamps.forEach((l, i) => { e.set(0, l[3], 0); q4.setFromEuler(e); pv.set(l[0], l[1], l[2]); m4.compose(pv, q4, one); poolIm.setMatrixAt(i, m4); part(l[4], poolIm, i); });
    poolIm.renderOrder = 2;
    scene.add(poolIm);
    W.poolMat = poolMat;
  }

  // ---------- breakables (fences & cones) ----------
  {
    const items = [];
    const addRow = (road, i0, count, side, kind) => {
      for (let k = 0; k < count; k++) {
        const i = (i0 + k * 1) % road.n;
        const off = road.width / 2 + 1.6;
        const x = road.x[i] - road.dz[i] * off * side, z = road.z[i] + road.dx[i] * off * side;
        items.push({ kind, x, y: road.y[i], z, rot: Math.atan2(road.dx[i], road.dz[i]), hx: x, hy: road.y[i], hz: z, hrot: 0, vx: 0, vy: 0, vz: 0, spin: 0, flying: false, t: 0 });
      }
    };
    // place fences on the outside of sharp bends
    for (const road of W.roads) {
      if (road.kind === 'town') continue;
      for (let i = 12; i < road.n - 12; i += 6) {
        const a = Math.atan2(road.dz[i - 10], road.dx[i - 10]), b = Math.atan2(road.dz[i + 10], road.dx[i + 10]);
        let da = b - a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        if (Math.abs(da) > 0.55 && R() < 0.5) { addRow(road, i - 6, 12, da > 0 ? -1 : 1, 'fence'); i += 40; }
      }
    }
    // cones around town
    const town = W.roads[1];
    for (let i = 0; i < town.n; i += 70) addRow(town, i, 5, 1, 'cone');
    items.forEach((it) => { it.hrot = it.rot; });
    const fenceGeo = mergeGeos([new THREE.BoxGeometry(0.12, 1.0, 0.12).translate(-1.3, 0.5, 0), new THREE.BoxGeometry(0.12, 1.0, 0.12).translate(1.3, 0.5, 0), new THREE.BoxGeometry(2.9, 0.22, 0.06).translate(0, 0.85, 0), new THREE.BoxGeometry(2.9, 0.22, 0.06).translate(0, 0.45, 0)]);
    fenceGeo.rotateY(Math.PI / 2);
    const coneGeo = new THREE.ConeGeometry(0.35, 0.9, 8).translate(0, 0.45, 0);
    const fences = items.filter((i) => i.kind === 'fence'), cones = items.filter((i) => i.kind === 'cone');
    const fIm = new THREE.InstancedMesh(fenceGeo, new THREE.MeshLambertMaterial({ color: 0xe8e2d2 }), fences.length);
    const cIm = new THREE.InstancedMesh(coneGeo, new THREE.MeshLambertMaterial({ color: 0xff6a1a }), cones.length);
    fIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    fences.forEach((f, i) => { f.im = fIm; f.idx = i; }); cones.forEach((f, i) => { f.im = cIm; f.idx = i; });
    scene.add(fIm, cIm);
    const bhash = new Map();
    for (const it of items) { const k = hk(Math.floor(it.hx / 12), Math.floor(it.hz / 12)); let a = bhash.get(k); if (!a) bhash.set(k, a = []); a.push(it); }
    const m4 = new THREE.Matrix4(), e = new THREE.Euler(), q4 = new THREE.Quaternion(), pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const writeM = (it) => { e.set(it.flying ? it.t * it.spin : (it.down ? Math.PI / 2 : 0), it.rot, it.flying ? it.t * it.spin * 0.6 : 0); q4.setFromEuler(e); pv.set(it.x, it.y, it.z); m4.compose(pv, q4, one); it.im.setMatrixAt(it.idx, m4); it.im.instanceMatrix.needsUpdate = true; };
    items.forEach(writeM);
    const flying = new Set();
    W.breakables = {
      items,
      hit(x, z, vx, vz, speed) {
        let n = 0;
        const a = bhash.get(hk(Math.floor(x / 12), Math.floor(z / 12)));
        const check = (arr) => { if (!arr) return; for (const it of arr) {
          if (it.flying || it.down) continue;
          if (Math.hypot(it.x - x, it.z - z) < 2.2) {
            it.flying = true; it.t = 0; it.vx = vx * 0.9 + (Math.random() - 0.5) * 4; it.vz = vz * 0.9 + (Math.random() - 0.5) * 4; it.vy = 4 + speed * 0.18; it.spin = (Math.random() - 0.5) * 12; flying.add(it); n++;
          }
        } };
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) check(bhash.get(hk(Math.floor(x / 12) + i, Math.floor(z / 12) + j)));
        void a;
        return n;
      },
      update(dt, px, pz) {
        for (const it of flying) {
          it.t += dt;
          if (it.flying) {
            it.vy -= 20 * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt; it.vx *= 0.99; it.vz *= 0.99;
            const gy = terrainH(it.x, it.z);
            const q = roadQuery(it.x, it.z, 1); const g2 = q && q.dist < q.road.width / 2 ? q.y : gy;
            if (it.y < g2 && it.vy < 0) { it.y = g2; it.flying = false; it.down = true; it.t = 0; }
            writeM(it);
          } else if (it.down) {
            if (it.t > 14 && Math.hypot(it.hx - px, it.hz - pz) > 120) { it.down = false; it.x = it.hx; it.y = it.hy; it.z = it.hz; it.rot = it.hrot; flying.delete(it); writeM(it); }
          }
        }
      },
    };
  }

  // ---------- festival hub ----------
  {
    const road = W.roads[5];
    const i = 40;
    const hx = road.x[i], hz = road.z[i], hy = road.y[i];
    const ang = Math.atan2(road.dx[i], road.dz[i]);
    W.hub = { x: hx, z: hz, y: hy, heading: ang };
    const g = new THREE.Group();
    g.position.set(hx, hy, hz); g.rotation.y = ang;
    // giant arch over the road
    const archMat = new THREE.MeshLambertMaterial({ color: 0xff7a2a });
    const pillarGeo = new THREE.BoxGeometry(1.6, 14, 1.6);
    const pl = new THREE.Mesh(pillarGeo, archMat); pl.position.set(-10, 7, 0);
    const pr = pl.clone(); pr.position.x = 10;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(22, 3.6, 1.4), new THREE.MeshLambertMaterial({ color: 0x241a3a }));
    beam.position.set(0, 14, 0);
    const signTex = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 84; const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 512, 0); gr.addColorStop(0, '#ff6a3d'); gr.addColorStop(0.5, '#ffc04a'); gr.addColorStop(1, '#ff4f8b'); x.fillStyle = '#1d1430'; x.fillRect(0, 0, 512, 84); x.fillStyle = gr; x.font = '900 36px "PingFang SC","Microsoft YaHei",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('落日嘉年华 · SUNDOWN FEST', 256, 44, 430); const t = new THREE.CanvasTexture(x.canvas); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(21, 3.4), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(0, 14, 0.75);
    const sign2 = sign.clone(); sign2.position.z = -0.75; sign2.rotation.y = Math.PI;
    g.add(pl, pr, beam, sign, sign2);
    addCollider({ x: hx + Math.cos(ang) * -10, z: hz - Math.sin(ang) * -10, r: 1.2, kind: 'arch' });
    addCollider({ x: hx + Math.cos(ang) * 10, z: hz - Math.sin(ang) * 10, r: 1.2, kind: 'arch' });
    // tents
    const tentCols = [0xff5d5d, 0xffb347, 0x5fc8ff, 0xb57bff, 0x6ee7a8, 0xffe066];
    for (let k = 0; k < 9; k++) {
      const side = k % 2 ? 1 : -1;
      const lx = side * (22 + (k % 3) * 9), lz = -30 + k * 9;
      const tent = new THREE.Mesh(new THREE.ConeGeometry(4.5, 6, 6), new THREE.MeshLambertMaterial({ color: tentCols[k % tentCols.length], flatShading: true }));
      tent.position.set(lx, 3, lz);
      const wx = hx + Math.cos(ang) * lx + Math.sin(ang) * lz, wz = hz - Math.sin(ang) * lx + Math.cos(ang) * lz;
      tent.position.y = terrainH(wx, wz) - hy + 3;
      tent.castShadow = true;
      g.add(tent);
      addCollider({ x: wx, z: wz, r: 3.6, kind: 'tent' });
    }
    // flags
    for (let k = 0; k < 16; k++) {
      const side = k % 2 ? 1 : -1, lz = -60 + Math.floor(k / 2) * 16;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 8), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
      pole.position.set(side * 10.5, 4, lz);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3), new THREE.MeshLambertMaterial({ color: tentCols[k % tentCols.length], side: THREE.DoubleSide }));
      flag.position.set(side * 10.5 + 1.1 * side, 7.2, lz);
      g.add(pole, flag);
    }
    scene.add(g);
  }

  // ---------- minimap base ----------
  {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const col = W.terrainColors;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const wx = -HALF + (x / S) * HALF * 2, wz = -HALF + (y / S) * HALF * 2;
      const i = clamp(Math.round((wx + HALF) / CELL), 0, SEG), j = clamp(Math.round((wz + HALF) / CELL), 0, SEG);
      const k = j * NV + i, h = hm[k], o = (y * S + x) * 4;
      if (h < 0.3) { img.data[o] = 22; img.data[o + 1] = 60; img.data[o + 2] = 92; }
      else { img.data[o] = col[k * 3] * 200; img.data[o + 1] = col[k * 3 + 1] * 200; img.data[o + 2] = col[k * 3 + 2] * 200; }
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const toM = (v) => ((v + HALF) / (HALF * 2)) * S;
    for (const pass of [0, 1]) for (const road of W.roads) {
      g.strokeStyle = pass ? (road.kind === 'pass' ? '#ffd27a' : '#f4f1ea') : 'rgba(20,20,30,.7)';
      g.lineWidth = pass ? 2.2 : 4.4;
      g.beginPath();
      for (let i = 0; i < road.n; i += 2) { const X = toM(road.x[i]), Y = toM(road.z[i]); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }
      if (road.closed) g.closePath();
      g.stroke();
    }
    W.mapCanvas = c; W.mapScale = S / (HALF * 2);
  }

  W.addRamp = addRamp;
  W.rng = R;
  return W;
}

export function mergeGeos(list) {
  const P = [], Nn = [], U = [], I = [];
  let base = 0;
  for (let g of list) {
    if (!g.index) g = g; // all three primitives are indexed
    const p = g.attributes.position.array, n = g.attributes.normal.array, uv = g.attributes.uv ? g.attributes.uv.array : null;
    for (let k = 0; k < p.length; k++) P.push(p[k]);
    for (let k = 0; k < n.length; k++) Nn.push(n[k]);
    for (let k = 0; k < p.length / 3; k++) U.push(uv ? uv[k * 2] : 0, uv ? uv[k * 2 + 1] : 0);
    const idx = g.index ? g.index.array : [...Array(p.length / 3).keys()];
    for (let k = 0; k < idx.length; k++) I.push(idx[k] + base);
    base += p.length / 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex(I);
  return geo;
}
