// 落日狂飙 — 世界：道路、地形、建筑、植被、可破坏物、坡道。地图有三张：鸣沙岛（虚构）、早住村（taihe.js）、泰和县城（county.js + city.js）
import * as THREE from '../vendor/three.module.min.js';
import { makeNoise, rng, clamp, lerp, smoothstep } from './noise.js?v=97aeb338';
import { TAIHE } from './taihe.js?v=97aeb338';
import { COUNTY } from './county.js?v=97aeb338';
import { planJunctions } from './city.js?v=97aeb338';
import { groundMaterial, createForest, createGrass } from './nature.js?v=97aeb338';

const ISLE_TOWN = { x: 300, z: 330, hw: 190, hh: 140, y: 12 };
const ISLE_DESERT = { x: -470, z: 430, r: 250 };
const ROAD_CELL = 20;

const N = makeNoise(20261221);

function islandR(a) {
  return 1000 + 110 * N.n2(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 + 5) + 45 * N.n2(Math.cos(a) * 3.1 - 2, Math.sin(a) * 3.1 + 8);
}
function townMask(x, z) {
  const dx = Math.max(0, Math.abs(x - ISLE_TOWN.x) - ISLE_TOWN.hw - 24), dz = Math.max(0, Math.abs(z - ISLE_TOWN.z) - ISLE_TOWN.hh - 24);
  return smoothstep(110, 0, Math.hypot(dx, dz));
}
function desertMask(x, z) { return smoothstep(ISLE_DESERT.r + 130, ISLE_DESERT.r - 40, Math.hypot(x - ISLE_DESERT.x, z - ISLE_DESERT.z)); }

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
  h = lerp(h, ISLE_TOWN.y, townMask(x, z));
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


function isleDefs() {
  const coastCtrl = [];
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2;
    const r = islandR(a) * 0.83;
    coastCtrl.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const defs = [];
  defs.push({ name: '环岛海岸公路', kind: 'coast', closed: true, width: 16, ctrl: coastCtrl, spacing: 3 });
  defs.push({ name: '港湾镇环路', kind: 'town', closed: true, width: 14, ctrl: roundedRect(ISLE_TOWN.x, ISLE_TOWN.z, ISLE_TOWN.hw, ISLE_TOWN.hh, 46), spacing: 3, flat: ISLE_TOWN.y });
  defs.push({ name: '中央大街', kind: 'town', closed: false, width: 13, ctrl: [[ISLE_TOWN.x, ISLE_TOWN.z - ISLE_TOWN.hh], [ISLE_TOWN.x, ISLE_TOWN.z + ISLE_TOWN.hh]], spacing: 3, flat: ISLE_TOWN.y });
  defs.push({ name: '灯塔路', kind: 'town', closed: false, width: 13, ctrl: [[ISLE_TOWN.x - ISLE_TOWN.hw, ISLE_TOWN.z], [ISLE_TOWN.x + ISLE_TOWN.hw, ISLE_TOWN.z]], spacing: 3, flat: ISLE_TOWN.y });
  const coastAt = (ang) => { const r = islandR(ang) * 0.83; return [Math.cos(ang) * r, Math.sin(ang) * r]; };
  defs.push({ name: '雪松岭山道', kind: 'pass', closed: false, width: 12, spacing: 3, hostStart: 0, hostEnd: 0,
    ctrl: [coastAt(-2.55), [-560, -430], [-400, -470], [-300, -600], [-150, -520], [-40, -650], [90, -560], [210, -640], [360, -520], [470, -470], coastAt(-0.62)] });
  defs.push({ name: '嘉年华大道', kind: 'coast', closed: false, width: 14, spacing: 3, hostStart: 1, hostEnd: 0,
    ctrl: [[ISLE_TOWN.x, ISLE_TOWN.z + ISLE_TOWN.hh], [ISLE_TOWN.x, ISLE_TOWN.z + ISLE_TOWN.hh + 90], [ISLE_TOWN.x + 30, ISLE_TOWN.z + ISLE_TOWN.hh + 200], coastAt(1.12)] });
  defs.push({ name: '盐滩公路', kind: 'coast', closed: false, width: 14, spacing: 3, hostStart: 1, hostEnd: 0,
    ctrl: [[ISLE_TOWN.x - ISLE_TOWN.hw, ISLE_TOWN.z], [ISLE_TOWN.x - ISLE_TOWN.hw - 90, ISLE_TOWN.z - 10], [-20, 260], [-250, 220], [-520, 170], coastAt(2.85)] });
  defs.push({ name: '松林北路', kind: 'coast', closed: false, width: 13, spacing: 3, hostStart: 1, hostEnd: 4,
    ctrl: [[ISLE_TOWN.x, ISLE_TOWN.z - ISLE_TOWN.hh], [ISLE_TOWN.x - 6, ISLE_TOWN.z - ISLE_TOWN.hh - 90], [250, 30], [180, -160], [150, -330], [110, -470]] });
  defs.push({ name: '东岬路', kind: 'coast', closed: false, width: 13, spacing: 3, hostStart: 1, hostEnd: 0,
    ctrl: [[ISLE_TOWN.x + ISLE_TOWN.hw, ISLE_TOWN.z], [ISLE_TOWN.x + ISLE_TOWN.hw + 90, ISLE_TOWN.z + 6], coastAt(0.42)] });

  return defs;
}
function isleColor(x, z, h, slope, nz, c) {
  const dw = desertMask(x, z), tw = townMask(x, z);
  if (h < 0.5) return c.setRGB(0.55, 0.5, 0.36).lerp(T1.setRGB(0.18, 0.3, 0.32), smoothstep(0.5, -8, h));
  if (h < 3.2) return c.setRGB(0.8, 0.71, 0.5);
  c.setRGB(0.25 + nz * 0.07, 0.37 + nz * 0.07, 0.15);
  if (h > 60) c.lerp(T1.setRGB(0.2, 0.3, 0.17), smoothstep(60, 110, h));
  if (slope > 0.5 || h > 130) c.lerp(T1.setRGB(0.42, 0.39, 0.36), Math.max(smoothstep(0.5, 0.85, slope), smoothstep(130, 160, h)));
  if (h > 165) c.lerp(T1.setRGB(0.95, 0.96, 0.98), smoothstep(165, 185, h));
  c.lerp(T1.setRGB(0.8 + nz * 0.05, 0.66 + nz * 0.05, 0.45), dw); return c.lerp(T1.setRGB(0.45, 0.45, 0.43), smoothstep(0.35, 0.8, tw));
}
const T1 = new THREE.Color();
const ISLE = {
  id: 'isle', name: '鸣沙岛', areas: [['港湾镇', 300, 330], ['雪松岭', -60, -640], ['盐滩', -470, 470], ['落日嘉年华', 330, 600]], half: 1300, seg: 360, town: ISLE_TOWN, desert: ISLE_DESERT, sea: true, rawHeight, get defs() { return isleDefs(); }, color: isleColor, minRoad: 3.2,
  treeStep: 14,
  treeAt(x, z, R, N) { const h = rawHeight(x, z); if (h < 3.5 || h > 160 || townMask(x, z) > 0.05 || Math.hypot(x, z) > 1150) return null; if (desertMask(x, z) > 0.4) return R() < 0.012 ? ['palm', 0.8 + R() * 0.4] : null; const d = N.fbm(x * 0.006 + 40, z * 0.006, 3); if (R() > (d < -0.12 ? 0.05 : 0.5)) return null; const s = 0.75 + R() * 0.6; return h < 9 && Math.hypot(x, z) > 650 ? ['palm', s] : h > 45 || z < -250 ? ['pine', s * 1.1] : [R() < 0.08 ? 'bamboo' : 'broad', s]; },
  shoulder: (x, z) => (townMask(x, z) > 0.5 ? null : 'rgba(118,100,74,.8)'),
  grass: (x, z, h) => (h > 4 && h < 120 && desertMask(x, z) < 0.3 && townMask(x, z) < 0.3 ? 1 : 0),
};

/** 当前地图：网址 ?map= 优先，其次是上次的选择 */
export const MAPS = { isle: ISLE, taihe: TAIHE, county: COUNTY };
const pick = (() => { try { return new URLSearchParams(location.search).get('map') || JSON.parse(localStorage.getItem('sundown-save-v1') || '{}').map; } catch (_) { return null; } })();
export const M = MAPS[pick] || ISLE;
export const HALF = M.half, TOWN = M.town, DESERT = M.desert;
const SEG = M.seg, CELL = (HALF * 2) / SEG;

/** 折线 → 等距点，再按 round 个点的窗口磨圆拐角 */
function smoothLine(P, closed, step, round) {
  const L = closed ? P.concat([P[0]]) : P, out = [L[0].slice()]; let acc = 0;
  for (let i = 1; i < L.length; i++) { let [ax, az] = L[i - 1]; const [bx, bz] = L[i]; let d = Math.hypot(bx - ax, bz - az); while (acc + d >= step) { const k = (step - acc) / d; ax += (bx - ax) * k; az += (bz - az) * k; out.push([ax, az]); d = Math.hypot(bx - ax, bz - az); acc = 0; } acc += d; }
  if (closed && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < step * 0.5) out.pop();
  const n = out.length; let a = out;
  for (let p = 0; p < 3; p++) a = a.map((_, i) => { let x = 0, z = 0; const r = closed ? round : Math.min(round, i, n - 1 - i); for (let k = -r; k <= r; k++) { const q = a[(i + k + n) % n]; x += q[0]; z += q[1]; } return [x / (2 * r + 1), z / (2 * r + 1)]; });
  return a;
}

// ---------- textures ----------
const ROAD_LEN = 28; // 一张路面贴图对应的长度（米）
function roadTexture(kind) {
  const W0 = kind === 'expwy' || kind === 'city4' ? 512 : 256, H0 = 512, c = document.createElement('canvas'); c.width = W0; c.height = H0; const g = c.getContext('2d'), r = rng(kind.length * 7 + 3), slab = kind === 'village';
  g.fillStyle = slab ? '#a39f95' : { town: '#4d4a45', pass: '#545049', county: '#5b574e', city4: '#4b4843', lane2: '#4b4843', lane: '#6b675e' }[kind] || '#494640'; g.fillRect(0, 0, W0, H0);
  for (let i = 0; i < 9000; i++) { const v = (slab ? 120 : 50) + r() * 70 | 0; g.fillStyle = `rgba(${v + 3},${v},${v - 5},.34)`; g.fillRect(r() * W0, r() * H0, 1 + r() * 1.4, 1 + r() * 1.4); }
  const lanes = kind === 'city4' ? [0.14, 0.37, 0.63, 0.86] : kind === 'expwy' ? [0.11, 0.235, 0.36, 0.64, 0.765, 0.89] : slab ? [0.5] : [0.27, 0.73];
  if (!slab) for (const l of lanes) for (const o of [-0.045, 0.045]) { const w = W0 * (kind === 'expwy' ? 0.03 : 0.07), x = (l + o * (kind === 'expwy' ? 0.55 : 1.5)) * W0, q = g.createLinearGradient(x - w, 0, x + w, 0); q.addColorStop(0, 'rgba(20,20,24,0)'); q.addColorStop(0.5, 'rgba(20,20,24,.3)'); q.addColorStop(1, 'rgba(20,20,24,0)'); g.fillStyle = q; g.fillRect(x - w, 0, w * 2, H0); }
  if (slab) { g.fillStyle = 'rgba(60,58,52,.55)'; for (let y = 0; y < H0; y += H0 / 7) g.fillRect(0, y, W0, 1.6); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(110,92,66,${0.05 + r() * 0.1})`; g.beginPath(); g.ellipse(r() * W0, r() * H0, 10 + r() * 34, 6 + r() * 22, r() * 3, 0, 7); g.fill(); } }
  g.strokeStyle = 'rgba(30,28,26,.3)'; g.lineWidth = 0.6; for (let i = 0; i < (kind === 'expwy' ? 2 : 5); i++) { let x = r() * W0, y = r() * H0; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r() - 0.5) * 34; y += r() * 26; g.lineTo(x, y); } g.stroke(); }
  if (!slab && kind !== 'expwy') for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(34,35,40,.42)'; g.fillRect(r() * W0 * 0.8, r() * H0, 20 + r() * 50, 30 + r() * 90); }
  const line = (x, w, col, y0 = 0, y1 = H0) => { g.fillStyle = col; g.globalAlpha = 0.9; g.fillRect(x * W0 - w / 2, y0, w, y1 - y0); g.globalAlpha = 1; }, wh = '#e6e6e0', ye = '#e0ae2c', dash = (x, w, col) => { line(x, w, col, 0, H0 * 0.2); line(x, w, col, H0 * 0.5, H0 * 0.7); };
  if (kind === 'expwy') { for (const x of [0.045, 0.422, 0.578, 0.955]) line(x, 5, wh); for (const x of [0.17, 0.298, 0.702, 0.83]) dash(x, 4, wh); g.fillStyle = '#4d5d33'; g.fillRect(0.45 * W0, 0, 0.1 * W0, H0); for (let i = 0; i < 700; i++) { g.fillStyle = `hsl(${80 + r() * 30},${30 + r() * 20}%,${18 + r() * 22}%)`; g.fillRect((0.452 + r() * 0.094) * W0, r() * H0, 3 + r() * 4, 3 + r() * 4); } line(0.447, 5, '#9a9a94'); line(0.553, 5, '#9a9a94'); }
  else if (kind === 'city4') { line(0.03, 6, wh); line(0.97, 6, wh); dash(0.255, 6, wh); dash(0.745, 6, wh); line(0.491, 5, ye); line(0.509, 5, ye); } else if (kind === 'lane2') { line(0.04, 6, wh); line(0.96, 6, wh); dash(0.5, 6, wh); } else if (kind === 'lane') { g.fillStyle = 'rgba(60,58,52,.4)'; for (let y = 0; y < H0; y += H0 / 6) g.fillRect(0, y, W0, 1.4); }
  else if (!slab) { line(0.045, 6, wh); line(0.955, 6, wh); if (kind === 'town') dash(0.5, 6, wh); else if (kind === 'county') dash(0.5, 6, ye); else if (kind === 'pass' || kind === 'g105') { line(0.483, 4.5, ye); line(0.517, 4.5, ye); } else dash(0.5, 6, ye); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 城镇楼房的贴图：upper 是标准层（4×4 格，每格一间），shop 是临街底商（4 间） */
function windowTextures() {
  const S = 512, C = S / 4, names = ['便利店', '海鲜大排档', '药 房', '奶茶', '五金建材', '理发', '粮油副食', '修车补胎'], signs = ['#b3261e', '#1f6f43', '#1d4f91', '#c2571a'];
  const mk = (kind, lit) => {
    const c = document.createElement('canvas'); c.width = S; c.height = kind === 'shop' ? C * 2 : S; const g = c.getContext('2d'), r = rng(11); g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, S, S);
    const glass = (x, y, w, h, on) => { if (lit) { if (on) { g.fillStyle = `hsl(${36 + r() * 14},85%,${56 + r() * 18}%)`; g.fillRect(x, y, w, h); } return; } const q = g.createLinearGradient(x, y, x + w * 0.6, y + h); q.addColorStop(0, '#8fa9b8'); q.addColorStop(0.45, '#3c4f5e'); q.addColorStop(1, '#5a7180'); g.fillStyle = q; g.fillRect(x, y, w, h); g.fillStyle = `rgba(235,225,205,${r() * 0.55})`; g.fillRect(x, y, w * (0.2 + r() * 0.3), h); };
    if (kind === 'shop') {
      for (let i = 0; i < 4; i++) { const x = i * C, y = C, on = r() < 0.75; if (!lit) { g.fillStyle = '#cfcac0'; g.fillRect(x, 0, C, C * 2); } glass(x + 8, 92, C - 16, C * 2 - 96, on); g.fillStyle = lit ? (on ? signs[i] : '#000') : signs[i]; g.fillRect(x + 4, 34, C - 8, 46); g.fillStyle = lit && !on ? '#000' : '#fff3d6'; g.font = '800 27px "PingFang SC","Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(names[i], x + C / 2, 58, C - 18); if (!lit) { g.fillStyle = '#e8e6e0'; g.fillRect(x + C / 2 - 2, 92, 4, C * 2); g.fillRect(x + 8, 92, C - 16, 3); g.fillStyle = '#8d877b'; g.fillRect(x, 0, 6, C * 2); g.fillRect(x, 0, C, 24); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 6, 80, C - 12, 12); } void y; }
    } else for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const X = x * C, Y = y * C, bal = (x + y * 2) % 4 === 1, on = r() < 0.5;
      if (!lit) { g.fillStyle = `rgba(90,80,64,${0.03 + r() * 0.06})`; g.fillRect(X, Y, C, C); for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(60,54,44,${r() * 0.07})`; g.fillRect(X + r() * C, Y + r() * 40, 2 + r() * 5, 40 + r() * 80); } g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(X, Y + C - 7, C, 4); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(X, Y + C - 11, C, 4); g.fillStyle = '#f4f2ec'; g.fillRect(X + 18, Y + 20, C - 36, bal ? 84 : 68); }
      glass(X + 22, Y + 24, C - 44, bal ? 78 : 60, on);
      if (!lit) { g.fillStyle = '#f4f2ec'; g.fillRect(X + C / 2 - 2, Y + 24, 4, bal ? 78 : 60); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(X + 14, Y + (bal ? 104 : 88), C - 28, 4); if (bal) { g.fillStyle = 'rgba(245,244,240,.95)'; g.fillRect(X + 10, Y + 66, C - 20, 5); for (let k = X + 12; k < X + C - 12; k += 8) g.fillRect(k, Y + 66, 2.4, 38); } else if (r() < 0.45) { g.fillStyle = '#dfe1df'; g.fillRect(X + 80, Y + 94, 30, 20); g.fillStyle = '#7b8084'; g.beginPath(); g.arc(X + 92, Y + 104, 7, 0, 7); g.fill(); } }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  return { upper: [mk('upper'), mk('upper', 1)], shop: [mk('shop'), mk('shop', 1)] };
}

// ===================================================================
export function buildWorld(scene, quality) {
  const W = { roads: [], ramps: [], lampMats: [], roadMats: [], grip: 1, windowMat: null, map: M, txt: M.txt || ((s) => s), waterAt: M.waterAt || (() => 0) };
  const R = rng(4242);

  // ---------- roads (2D first) ----------
  const defs = M.defs;
  for (const d of defs) {
    const pts = d.pts ? smoothLine(d.pts, d.closed, d.spacing, d.round || 5) : splinePoints(d.ctrl, d.closed, d.spacing);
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
  if (M.loop) { const L = smoothLine(M.loop, true, 3, 5), n = L.length, o = { id: -1, name: '县城环线', kind: 'city4', closed: true, width: 15, n, x: Float32Array.from(L, (p) => p[0]), z: Float32Array.from(L, (p) => p[1]), y: Float32Array.from(L, (p) => M.roadH(p[0], p[1])), dx: new Float32Array(n), dz: new Float32Array(n), cum: new Float32Array(n), def: {} }; for (let i = 0; i < n; i++) { const a = (i - 1 + n) % n, b = (i + 1) % n, l = Math.hypot(o.x[b] - o.x[a], o.z[b] - o.z[a]) || 1; o.dx[i] = (o.x[b] - o.x[a]) / l; o.dz[i] = (o.z[b] - o.z[a]) / l; if (i) o.cum[i] = o.cum[i - 1] + Math.hypot(o.x[i] - o.x[i - 1], o.z[i] - o.z[i - 1]); } o.len = o.cum[n - 1] + Math.hypot(o.x[0] - o.x[n - 1], o.z[0] - o.z[n - 1]); W.loop = o; }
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
        const e = M.city ? Math.sqrt(d2) - road.width / 2 : d2; if (e < bd) { bd = e; best = [road, s]; }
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
  /** 离别的路（除 own 外）的路沿不到 m 米 */
  W.nearOther = (x, z, own, m) => { const cx = Math.floor(x / ROAD_CELL), cz = Math.floor(z / ROAD_CELL); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = rhash.get(hk(cx + i, cz + j)); if (!a) continue; for (let k = 0; k < a.length; k += 2) { const road = W.roads[a[k]]; if (road === own || (own?.deck && road.id === 0) || (road.deck && own?.id === 0)) continue; const s = a[k + 1], l = road.width / 2 + m; if ((x - road.x[s]) ** 2 + (z - road.z[s]) ** 2 < l * l) return true; } } return false; };
  W.nearAny = (x, z, m) => W.nearOther(x, z, null, m);
  /** 立交附近：按车所在高度选上层或下层的路 */
  function layerQuery(x, z, y) {
    let top = null; for (const b of W.bridges) { if (Math.abs(b.x - x) > 60 || Math.abs(b.z - z) > 60) continue; for (const r of [b.up, b.lo]) { const q = roadQuery(x, z, 1, r.id); if (q && q.dist < r.width / 2 + 0.6 && q.y < y + 2.6 && (!top || q.y > top.y)) top = q; } if (top) return top; const q = roadQuery(x, z, 1, b.lo.id); return q && q.y < y + 2.6 ? q : undefined; }
    return undefined;
  }

  /** 过江大桥：两岸之间按直线起拱，这一段不压地形 */
  function layDeck(road) { let a = -1, b = 0; for (let i = 0; i < road.n; i++) if (M.river(road.x[i], road.z[i]) > -26) { if (a < 0) a = i; b = i; } a -= 14; b += 14; const ya = road.y[a], yb = road.y[b]; for (let i = a; i <= b; i++) { const t = (i - a) / (b - a); road.y[i] = lerp(ya, yb, t) + 6.5 * smoothstep(0, 0.28, t) * smoothstep(1, 0.72, t); } road.deck = [a, b]; }
  // road heights
  for (const road of W.roads) {
    const d = road.def;
    if (d.flat !== undefined) { road.y.fill(d.flat); continue; }
    if (M.roadH) { for (let i = 0; i < road.n; i++) road.y[i] = Math.max(M.minRoad, M.roadH(road.x[i], road.z[i])); if (d.deck) layDeck(road); continue; }
    const raw = new Float32Array(road.n);
    for (let i = 0; i < road.n; i++) raw[i] = M.rawHeight(road.x[i], road.z[i]);
    let sm = boxBlur(raw, 18, road.closed, 3);
    for (let i = 0; i < road.n; i++) road.y[i] = Math.max(M.minRoad, sm[i]);
  }
  // 立交：上面那条路抬高，过去前后各 170 米缓坡
  W.bridges = [];
  for (const up of W.roads) for (const lowId of up.def.over || []) {
    const lo = W.roads[lowId]; let b = 1e9, bi = 0, bj = 0; for (let i = 0; i < up.n; i++) for (let j = 0; j < lo.n; j += 2) { const d = (up.x[i] - lo.x[j]) ** 2 + (up.z[i] - lo.z[j]) ** 2; if (d < b) { b = d; bi = i; bj = j; } }
    if (b > 100) continue; const need = lo.y[bj] + 7.4 - up.y[bi]; if (need > 0) for (let i = Math.max(0, bi - 58); i < Math.min(up.n, bi + 59); i++) up.y[i] += need * smoothstep(58, 8, Math.abs(i - bi));
    const span = Math.ceil((lo.width / 2 + 9) / 3); W.bridges.push({ up, lo, i: bi, j: bj, x: up.x[bi], z: up.z[bi], span });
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
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) hm[j * NV + i] = M.rawHeight(-HALF + i * CELL, -HALF + j * CELL);
  // 路基：每个路点往周围的格点写距离和高度，离路近的地面拉平到路面
  const rd = new Float32Array(NV * NV).fill(1e9), ry = new Float32Array(NV * NV), rw = new Float32Array(NV * NV), OUT = 24;
  const splat = (road, i0, i1, force) => { for (let i = i0; i <= i1; i++) { const R0 = road.width / 2 + CELL * 0.85, r = R0 + OUT, a = Math.max(0, Math.ceil((road.x[i] - r + HALF) / CELL)), b = Math.min(SEG, Math.floor((road.x[i] + r + HALF) / CELL)), c = Math.max(0, Math.ceil((road.z[i] - r + HALF) / CELL)), d = Math.min(SEG, Math.floor((road.z[i] + r + HALF) / CELL)); for (let v = c; v <= d; v++) for (let u = a; u <= b; u++) { const k = v * NV + u, e = Math.hypot(-HALF + u * CELL - road.x[i], -HALF + v * CELL - road.z[i]); if (force ? e < R0 + 5 && (rw[k] >= 0 || e < rd[k]) : e < rd[k]) { rd[k] = e; ry[k] = road.y[i]; rw[k] = force ? -R0 - 5 : R0; } } } };
  for (const road of W.roads) { if (road.deck) { let [a, b] = road.deck; const up = (i) => road.y[i] - M.rawHeight(road.x[i], road.z[i]) < 1.4; while (a < b && up(a)) a++; while (b > a && up(b)) b--; splat(road, 0, a); splat(road, b, road.n - 1); } else splat(road, 0, road.n - 1); }
  for (const b of W.bridges) splat(b.lo, Math.max(0, b.j - Math.ceil(b.up.width / 6) - 3), Math.min(b.lo.n - 1, b.j + Math.ceil(b.up.width / 6) + 3), true);
  for (let k = 0; k < hm.length; k++) if (rd[k] < 1e8) { const R0 = Math.abs(rw[k]); hm[k] = lerp(hm[k], ry[k] - 0.3, rw[k] < 0 ? 1 : smoothstep(R0 + OUT, R0, rd[k])); }
  M.ditch?.(hm, NV, CELL); if (M.junc) planJunctions(W, M);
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
    const la = road.kind === 'expwy' ? 7 : 0, ramp = { x: road.x[i] - road.dz[i] * la, z: road.z[i] + road.dx[i] * la, y: road.y[i], dx: road.dx[i], dz: road.dz[i], len: 16, w: Math.min(9, road.width - 1), h: 3.2, label, road: roadId, i };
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

  function groundInfo(x, z, y0) {
    let q; if (W.bridges.length && y0 !== undefined) q = layerQuery(x, z, y0); if (q === undefined) q = roadQuery(x, z, 1);
    let y, onRoad = false;
    if (q && q.dist < q.road.width / 2 + (M.city ? 0.15 : 0.6)) { y = q.y; onRoad = true; }
    else if (M.city && q && q.dist < q.road.width / 2 + q.road.walk + 0.3 && q.road.wk && q.road.wk[q.i * 2 + (q.side > 0 ? 0 : 1)]) { y = q.y + 0.16; onRoad = true; }
    else if (M.city && W.junctionAt(x, z)) { y = M.roadH(x, z); onRoad = true; }
    else y = terrainH(x, z);
    const r = W.ramps.length ? rampHeight(x, z) : null;
    if (r && Math.abs(r.ramp.y - y) < 4) y += r.h;
    return { y, onRoad, q, ramp: r ? r.ramp : null };
  }
  W.groundInfo = groundInfo;
  W.groundY = (x, z, y0) => groundInfo(x, z, y0).y;

  // ---------- 地面：底图画在一张大画布上，网格分块（看不见的块不画） ----------
  {
    const S0 = quality === 'low' ? 384 : 512, S = quality === 'low' ? 1024 : 2048, base = document.createElement('canvas'); base.width = base.height = S0; const bg = base.getContext('2d'), im = bg.createImageData(S0, S0), c = new THREE.Color();
    for (let y = 0; y < S0; y++) for (let x = 0; x < S0; x++) { const wx = -HALF + (x + 0.5) / S0 * HALF * 2, wz = -HALF + (y + 0.5) / S0 * HALF * 2, h = terrainH(wx, wz), sl = Math.hypot(terrainH(wx + CELL, wz) - h, terrainH(wx, wz + CELL) - h) / CELL; M.color(wx, wz, h, sl, N.n2(wx * 0.02, wz * 0.02) * 0.5 + 0.5, c); const o = (y * S0 + x) * 4; im.data[o] = clamp(c.r, 0, 1) * 255; im.data[o + 1] = clamp(c.g, 0, 1) * 255; im.data[o + 2] = clamp(c.b, 0, 1) * 255; im.data[o + 3] = 255; }
    bg.putImageData(im, 0, 0);
    const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(base, 0, 0, S, S); const k = S / (HALF * 2), X = (v) => (v + HALF) * k;
    M.paint?.(g, X, k, W); // 稻田、村子、红土、果园
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const road of W.roads) { const col = M.shoulder ? M.shoulder(road.x[road.n >> 1], road.z[road.n >> 1], road) : null; if (!col) continue; for (const [w, a] of [[7, 0.35], [3.4, 0.8]]) { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = (road.width + w) * k; g.beginPath(); for (let i = 0; i < road.n; i += 2) i ? g.lineTo(X(road.x[i]), X(road.z[i])) : g.moveTo(X(road.x[i]), X(road.z[i])); if (road.closed) g.closePath(); g.stroke(); } }
    g.globalAlpha = 1; W.groundCanvas = cv;
    const mat = groundMaterial(cv, HALF * 2), B = 12, Q = SEG / B, grp = new THREE.Group();
    for (let bj = 0; bj < B; bj++) for (let bi = 0; bi < B; bi++) {
      const m = Q + 1, pos = new Float32Array(m * m * 3), nor = new Float32Array(m * m * 3), uv = new Float32Array(m * m * 2), idx = new Uint16Array(Q * Q * 6); let p = 0;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const u = bi * Q + i, v = bj * Q + j, q = j * m + i, h = hm[v * NV + u], hx = hm[v * NV + Math.min(SEG, u + 1)] - hm[v * NV + Math.max(0, u - 1)], hz = hm[Math.min(SEG, v + 1) * NV + u] - hm[Math.max(0, v - 1) * NV + u], l = Math.hypot(hx, 2 * CELL, hz); pos.set([-HALF + u * CELL, h, -HALF + v * CELL], q * 3); nor.set([-hx / l, 2 * CELL / l, -hz / l], q * 3); uv.set([u / SEG, 1 - v / SEG], q * 2); }
      for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = j * m + i, b = a + 1, cc = a + m, d = cc + 1; idx[p++] = a; idx[p++] = cc; idx[p++] = b; idx[p++] = b; idx[p++] = cc; idx[p++] = d; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; grp.add(mesh);
    }
    scene.add(grp); W.terrainMesh = grp;
  }

  // ---------- sea ----------
  if (M.sea) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshStandardMaterial({ color: 0x1b5a80, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.88 }));
    sea.rotation.x = -Math.PI / 2; sea.position.y = 0;
    scene.add(sea); W.sea = sea;
  }

  // ---------- road meshes ----------
  const texCache = {}, matCache = {};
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
      const v = (k === segs && road.closed ? road.len : road.cum[i]) / ROAD_LEN;
      uv.set([0, v, 1, v], k * 4);
    }
    const idx = [];
    const hosts = [road.def.hostStart, road.def.hostEnd].filter((v) => v !== undefined).map((v) => W.roads[v]); // 接进别的路时不盖住人家的路面
    const hid = (k) => hosts.some((o) => { const q = roadQuery(road.x[k % n], road.z[k % n], 2, o.id); return q && q.dist < o.width / 2 - 1.6; });
    for (let k = 0; k < segs; k++) { if (hosts.length && !M.sea && (hid(k) && hid(k + 1))) continue; const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    // winding check: flip if facing down
    const lv = M.city ? { lane: 1, county: 2, town: 3, g105: 4, lane2: 5, city4: 6 }[kind] : ri;
    const mat = (M.city && matCache[kind]) || new THREE.MeshStandardMaterial({ map: tex, roughness: kind === 'village' ? 0.95 : 0.86, metalness: 0, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2 - lv, polygonOffsetUnits: -4 - lv * 2, side: THREE.DoubleSide });
    if (!M.city || !matCache[kind]) { matCache[kind] = mat; W.roadMats.push(mat); } const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    scene.add(mesh);
  });

  // ---------- 立交桥：桥面板、护栏、桥墩、桥头挡墙 ----------
  if (W.bridges.length && !M.city) {
    const con = new THREE.MeshLambertMaterial({ color: 0xa9a79f }), rail = new THREE.MeshLambertMaterial({ color: 0xc9ccce }), list = [];
    const box = (x, y, z, a, sx, sy, sz, m) => { const q = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); q.position.set(x, y, z); q.rotation.y = a; q.castShadow = q.receiveShadow = true; list.push(q); };
    for (const b of W.bridges) {
      const R0 = b.up, hw = R0.width / 2; for (let i = b.i - b.span; i < b.i + b.span; i++) { if (i < 0 || i >= R0.n) continue; const a = Math.atan2(R0.dx[i], R0.dz[i]), nx = -R0.dz[i], nz = R0.dx[i]; box(R0.x[i], R0.y[i] - 0.75, R0.z[i], a, R0.width + 0.8, 1.4, 3.15, con); for (const sd of [-1, 1]) box(R0.x[i] + nx * (hw + 0.2) * sd, R0.y[i] + 0.45, R0.z[i] + nz * (hw + 0.2) * sd, a, 0.3, 0.9, 3.15, rail); }
      for (const o of [-b.span, b.span]) { const i = clamp(b.i + o, 0, R0.n - 1), y0 = b.lo.y[b.j] - 1; box(R0.x[i], (R0.y[i] - 0.4 + y0) / 2, R0.z[i], Math.atan2(R0.dx[i], R0.dz[i]), R0.width + 0.8, R0.y[i] - 0.4 - y0, 2, con); }
      if (b.lo.width > 11) continue; // 窄路不立中墩
    }
    list.forEach((m) => scene.add(m));
  }

  // ---------- static colliders ----------
  const SC = 24, shash = new Map(), lazy = new Map(); // lazy：树太多，开到附近才登记碰撞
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
  W.collide = function (x, z, rad, out, y) {
    out.length = 0;
    const key = hk(Math.floor(x / SC), Math.floor(z / SC)), lz0 = lazy.get(key); if (lz0) { lazy.delete(key); lz0.forEach((f) => f()); }
    const a = shash.get(key);
    if (!a) return out;
    for (const o of a) {
      if (o.gone || y < o.y0 || y > o.y1) continue; // 桥上的栏杆和桥下的桥墩分层算
      if (o.r) {
        const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = rad + o.r;
        if (d < m && d > 1e-4) out.push({ nx: dx / d, nz: dz / d, pen: m - d, o });
      } else {
        if (o.a) { // 转过角度的房子：换到它自己的坐标里算
          const cs = Math.cos(o.a), sn = Math.sin(o.a), rx = x - o.x, rz = z - o.z, lx = rx * cs - rz * sn, lz = rx * sn + rz * cs, qx = clamp(lx, -o.hx, o.hx), qz = clamp(lz, -o.hz, o.hz); let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez), pen = rad - d; if (d >= rad) continue;
          if (d < 1e-4) { const px = o.hx - Math.abs(lx), pz = o.hz - Math.abs(lz); if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; pen = px + rad; } else { ex = 0; ez = Math.sign(lz) || 1; pen = pz + rad; } d = 1; }
          ex /= d; ez /= d; out.push({ nx: ex * cs + ez * sn, nz: -ex * sn + ez * cs, pen, o }); continue;
        }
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
  W.windowMat = new THREE.MeshLambertMaterial();
  if (M.sea) {
    const winTex = windowTextures(), buf = () => ({ P: [], N: [], U: [], C: [], I: [] }), up = buf(), shop = buf(), plain = buf(), col = new THREE.Color();
    const quad = (b, p, n, u, v, t, k = 1) => { const o = b.P.length / 3; for (let i = 0; i < 4; i++) { b.P.push(...p[i]); b.N.push(...n); b.C.push(t.r * k, t.g * k, t.b * k); } b.U.push(0, 0, u, 0, u, v, 0, v); b.I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const walls = (b, x0, x1, z0, z1, y0, y1, uv, t, k) => { for (const [p, q, n, l] of [[[x0, z1], [x1, z1], [0, 0, 1], x1 - x0], [[x1, z0], [x0, z0], [0, 0, -1], x1 - x0], [[x1, z1], [x1, z0], [1, 0, 0], z1 - z0], [[x0, z0], [x0, z1], [-1, 0, 0], z1 - z0]]) { const [u, v] = uv(l); quad(b, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], n, u, v, t, k); } };
    const top = (x0, x1, z0, z1, y, t, k) => quad(plain, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], 1, 1, t, k), white = new THREE.Color(1, 1, 1), grey = new THREE.Color(0.62, 0.61, 0.58);
    /** 一栋楼：底商（town 才有）+ 标准层 + 女儿墙 + 屋顶机房和水箱；小房子是坡屋顶 */
    function addBox(cx, cz, w, d, h, y0, tint, town) {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, one = () => [0, 0]; let y = y0; const cols = (l) => Math.max(1, Math.round(l / 4.6)) / 4;
      if (town) { walls(shop, x0, x1, z0, z1, y, y + 4.6, (l) => [Math.max(1, Math.round(l / 5.5)) / 4, 1], white); y += 4.6; walls(plain, x0 - 0.5, x1 + 0.5, z0 - 0.5, z1 + 0.5, y - 0.25, y + 0.15, one, tint, 0.8); top(x0 - 0.5, x1 + 0.5, z0 - 0.5, z1 + 0.5, y + 0.15, tint, 0.8); }
      const fl = Math.max(1, Math.round((y0 + h - y) / 3.5)), y1 = y + fl * 3.5; walls(up, x0, x1, z0, z1, y, y1, (l) => [cols(l), fl / 4], tint);
      if (town) {
        walls(plain, x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, y1, y1 + 1.1, one, tint, 0.9); walls(plain, x1 - 0.2, x0 + 0.2, z1 - 0.2, z0 + 0.2, y1 + 0.1, y1 + 1.1, one, tint, 0.6); top(x0, x1, z0, z1, y1 + 0.1, grey); const rw = Math.min(6, w * 0.35), rx = x0 + 2 + R() * Math.max(0.1, w - rw - 4), rz = z0 + 2 + R() * Math.max(0.1, d - 8);
        walls(plain, rx, rx + rw, rz, rz + 5, y1 + 0.1, y1 + 3.2, one, tint, 0.82); top(rx, rx + rw, rz, rz + 5, y1 + 3.2, grey, 1.1); if (R() < 0.6) { const tx = x1 - 3.4, tz = z1 - 3.6; walls(plain, tx, tx + 2, tz, tz + 2, y1 + 0.8, y1 + 2.8, one, new THREE.Color(0.55, 0.66, 0.72)); top(tx, tx + 2, tz, tz + 2, y1 + 2.8, new THREE.Color(0.6, 0.7, 0.75)); }
      } else {
        const o = 0.6, rh = d * 0.26, rc = new THREE.Color(...[[0.3, 0.09, 0.055], [0.11, 0.12, 0.14], [0.22, 0.12, 0.075]][R() * 3 | 0]), ln = Math.hypot(rh, d / 2), ny = d / 2 / ln, nz = rh / ln;
        quad(plain, [[x0 - o, y1 - 0.2, z1 + o], [x1 + o, y1 - 0.2, z1 + o], [x1 + o, y1 + rh, cz], [x0 - o, y1 + rh, cz]], [0, ny, nz], 1, 1, rc); quad(plain, [[x1 + o, y1 - 0.2, z0 - o], [x0 - o, y1 - 0.2, z0 - o], [x0 - o, y1 + rh, cz], [x1 + o, y1 + rh, cz]], [0, ny, -nz], 1, 1, rc);
        for (const [x, q] of [[x1, 1], [x0, -1]]) { const k = plain.P.length / 3; plain.P.push(x, y1, q > 0 ? z1 : z0, x, y1, q > 0 ? z0 : z1, x, y1 + rh * 0.97, cz); for (let i = 0; i < 3; i++) { plain.N.push(q, 0, 0); plain.C.push(tint.r * 0.9, tint.g * 0.9, tint.b * 0.9); plain.U.push(0, 0); } plain.I.push(k, k + 1, k + 2); }
      }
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
        addBox(cx, cz, w, d, h, TOWN.y - 0.5, col, true);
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
    const mats = [[up, winTex.upper], [shop, winTex.shop], [plain, null]].map(([b, t]) => {
      const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', b.P, 3], ['normal', b.N, 3], ['uv', b.U, 2], ['color', b.C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(b.I);
      const m = new THREE.MeshLambertMaterial(t ? { map: t[0], vertexColors: true, emissiveMap: t[1], emissive: 0xffffff, emissiveIntensity: 0 } : { vertexColors: true }), o = new THREE.Mesh(g, m); o.castShadow = quality !== 'low'; o.receiveShadow = true; scene.add(o); return m; });
    W.windowMat = { set emissiveIntensity(v) { mats[0].emissiveIntensity = mats[1].emissiveIntensity = v; } };
  }

  // ---------- 树林与草 ----------
  {
    const low = quality === 'low', F = (W.forest = createForest(scene, quality, HALF)), step = (M.treeStep || 13) * (low ? 1.45 : 1), span = HALF - 60;
    for (let gx = -span; gx < span; gx += step) for (let gz = -span; gz < span; gz += step) {
      const x = gx + R() * step, z = gz + R() * step, t = M.treeAt(x, z, R, N, W); if (!t) continue; const h = terrainH(x, z), q = roadQuery(x, z, 2); if (q && q.dist < q.road.width / 2 + 5) continue;
      if (Math.hypot(terrainH(x + 4, z) - h, terrainH(x, z + 4) - h) / 4 > 0.95) continue; if (M.sea && (h < 3.5 || h > 165)) continue;
      F.add(t[0], x, h, z, t[1], R() * 6.28, R());
    }
    M.trees?.(W, F, R, terrainH, low);
    F.build((v, im, i) => {
      const [x, y, z, s] = v, r = 0.55 * s, seen = new Set(), reg = () => { if (v[6]) return; v[6] = 1; part(fellable(x, y, z, 'tree', r, { min: 6, loss: 0.13 * s, c: 2.6 * s, lie: 0.9 * s }), im, i); };
      for (const ax of [-r, r]) for (const az of [-r, r]) { const k = hk(Math.floor((x + ax) / SC), Math.floor((z + az) / SC)); if (seen.has(k)) continue; seen.add(k); const L = lazy.get(k); L ? L.push(reg) : lazy.set(k, [reg]); }
    });
    W.treeCount = F.count;
    const grass = createGrass(scene, quality, (x, z) => { if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) return 0; const q = roadQuery(x, z, 1); if (q && q.dist < q.road.width / 2 + 1.3 + (q.road.walk || 0)) return 0; if (M.city && W.junctionAt(x, z)) return 0; return M.grass(x, z, terrainH(x, z)); }, terrainH);
    W.updateNature = (dt, cx, cz) => { F.update(dt, cx, cz); grass.update(cx, cz); };
  }
  if (M.build) M.build(W, { scene, quality, R, N, terrainH, roadQuery, addCollider, fellable, part, nearRoad, mergeGeos, hk });

  // ---------- rocks ----------
  if (M.sea) {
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
    const posts = [], lamps = [], blocked = (x, z, own, m) => W.roads.some((r) => { if (r === own) m = Math.min(m, 0.6); const lim = (r.width / 2 + m) ** 2; for (let i = 0; i < r.n; i++) if ((r.x[i] - x) ** 2 + (r.z[i] - z) ** 2 < lim) return true; return false; });
    if (!M.city) for (const road of W.roads) {
      if (road.kind === 'town') {
        for (let i = 0; i < road.n; i += 14) for (const sd of [1, -1]) {
          const off = road.width / 2 + 2.2;
          const x = road.x[i] - road.dz[i] * off * sd, z = road.z[i] + road.dx[i] * off * sd;
          if (blocked(x, z, road, 1.2)) continue;
          lamps.push([x, road.y[i], z, Math.atan2(road.dx[i], road.dz[i]) + (sd > 0 ? Math.PI / 2 : -Math.PI / 2)]);
        }
      } else {
        for (let i = 0; i < road.n; i += 9) for (const sd of [1, -1]) {
          const off = road.width / 2 + 1.4;
          const x = road.x[i] - road.dz[i] * off * sd, z = road.z[i] + road.dx[i] * off * sd;
          if (blocked(x, z, road, 1)) continue;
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
    if (lamps.length) W.lampMats.push(bulbMat);
    // light pools on the ground (cheap fake lighting at night)
    const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,210,140,1)'); gr.addColorStop(1, 'rgba(255,210,140,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    const poolIm = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2).translate(0, 0.12, 2.6), poolMat, lamps.length);
    lamps.forEach((l, i) => { e.set(0, l[3], 0); q4.setFromEuler(e); pv.set(l[0], l[1], l[2]); m4.compose(pv, q4, one); poolIm.setMatrixAt(i, m4); part(l[4], poolIm, i); });
    poolIm.renderOrder = 2;
    scene.add(poolIm);
    W.poolMat ||= poolMat;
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
      if (road.kind === 'town' || (M.city && road.kind !== 'county' && road.kind !== 'g105')) continue;
      for (let i = 12; i < road.n - 12; i += 6) {
        const a = Math.atan2(road.dz[i - 10], road.dx[i - 10]), b = Math.atan2(road.dz[i + 10], road.dx[i + 10]);
        let da = b - a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        if (Math.abs(da) > 0.55 && R() < 0.5) { addRow(road, i - 6, 12, da > 0 ? -1 : 1, 'fence'); i += 40; }
      }
    }
    // cones around town
    const town = W.roads[1];
    if (!M.city) for (let i = 0; i < town.n; i += 70) addRow(town, i, 5, 1, 'cone');
    for (const [ri, i0] of M.cones || []) addRow(W.roads[ri], i0, 6, 1, 'cone');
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
    const i = (W.hubIdx = M.hubIdx || 40);
    const hx = road.x[i], hz = road.z[i], hy = road.y[i];
    const ang = Math.atan2(road.dx[i], road.dz[i]);
    W.hub = { x: hx, z: hz, y: hy, heading: ang };
    if (M.sea) {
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
      const tent = new THREE.Group(), tm = new THREE.MeshLambertMaterial({ color: tentCols[k % tentCols.length], side: THREE.DoubleSide }), wm = new THREE.MeshLambertMaterial({ color: 0xf2efe8, side: THREE.DoubleSide });
      const canopy = new THREE.Mesh(new THREE.LatheGeometry([[0.05, 3.4], [0.35, 2.3], [1.1, 1.2], [2.6, 0.35], [4.7, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 4).rotateY(Math.PI / 4), k % 3 ? wm : tm), val = new THREE.Mesh(new THREE.CylinderGeometry(4.72, 4.72, 0.6, 4, 1, true).rotateY(Math.PI / 4).translate(0, -0.28, 0), tm), desk = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1, 0.9).translate(0, -2.4, 2.2), tm); canopy.castShadow = val.castShadow = true; tent.add(canopy, val, desk);
      for (const a of [-1, 1]) for (const b of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 6).translate(a * 3.28, -1.6, b * 3.28), wm); tent.add(p); }
      tent.position.set(lx, 3, lz);
      const wx = hx + Math.cos(ang) * lx + Math.sin(ang) * lz, wz = hz - Math.sin(ang) * lx + Math.cos(ang) * lz;
      tent.position.y = terrainH(wx, wz) - hy + 3;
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
  }

  // ---------- minimap base ----------
  {
    const S = M.city ? 2048 : 1024, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(W.groundCanvas, 0, 0, S, S);
    if (M.sea) { const s0 = 256, t = document.createElement('canvas'); t.width = t.height = s0; const tg = t.getContext('2d'), im = tg.createImageData(s0, s0); for (let y = 0; y < s0; y++) for (let x = 0; x < s0; x++) { const h = terrainH(-HALF + (x + 0.5) / s0 * HALF * 2, -HALF + (y + 0.5) / s0 * HALF * 2), o = (y * s0 + x) * 4; im.data.set([22, 60, 92, clamp((0.8 - h) * 160, 0, 255)], o); } tg.putImageData(im, 0, 0); g.drawImage(t, 0, 0, S, S); }
    M.mapExtra?.(g, (v) => ((v + HALF) / (HALF * 2)) * S, W);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const toM = (v) => ((v + HALF) / (HALF * 2)) * S;
    for (const pass of [0, 1]) for (const road of W.roads) {
      g.strokeStyle = pass ? (road.kind === 'pass' ? '#ffd27a' : '#f4f1ea') : 'rgba(20,20,30,.7)';
      g.lineWidth = (pass ? 4.4 : 8.8) * (road.kind === 'village' ? 0.55 : road.kind === 'expwy' ? 1.25 : 1) * (M.sea ? 1 : 0.8) * (M.city ? { city4: 1.75, lane2: 1.4, g105: 1.5, town: 1.05, county: 1 }[road.kind] || 0.6 : 1);
      g.beginPath();
      for (let i = 0; i < road.n; i += 2) { const X = toM(road.x[i]), Y = toM(road.z[i]); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }
      if (road.closed) g.closePath();
      g.stroke();
    }
    W.mapCanvas = c; W.mapScale = S / (HALF * 2);
  }

  W.addRamp = addRamp; W.addCollider = addCollider;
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
