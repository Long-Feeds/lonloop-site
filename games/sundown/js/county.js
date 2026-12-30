// 落日狂飙 — 泰和县城地图：澄江镇城区 6.5 公里见方。路网、赣江、地形、楼栋位置来自真实数据（见 county-data.js），楼房外观在 city.js 里生成
import * as THREE from '../vendor/three.module.min.js';
import { ROADS, JUNC, RIVER, PONDS, TRACK, PLACES, DEM, CLS, BLD } from './county-data.js?v=9dfedc65';
import { makeNoise, rng, clamp, lerp, smoothstep } from './noise.js?v=9dfedc65';
import { buildCity, cityTrees } from './city.js?v=9dfedc65';

const HALF = 3250, N = makeNoise(20261231), bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const pairs = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };

// ---------- 高程：90 米格的平滑面。所有路面都取这一张面，路口自然同高 ----------
const G = new Int16Array(bytes(DEM.d).buffer), DH = (DEM.n - 1) * DEM.st / 2;
const cub = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return ((-t3 + 3 * t2 - 3 * t + 1) * a + (3 * t3 - 6 * t2 + 4) * b + (-3 * t3 + 3 * t2 + 3 * t + 1) * c + t3 * d) / 6; }; // B 样条，不会过冲
function roadH(x, z) {
  const n = DEM.n, u = clamp((x + DH) / DEM.st, 0, n - 1.001), v = clamp((z + DH) / DEM.st, 0, n - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, at = (a, b) => G[clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1)] / 10, r = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) r[k] = cub(at(i - 1, j + k - 1), at(i, j + k - 1), at(i + 1, j + k - 1), at(i + 2, j + k - 1), f); return cub(r[0], r[1], r[2], r[3], g);
}

// ---------- 赣江：到岸线的距离（水里为正） ----------
const inside = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const edge = (p, x, z) => { let m = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ax = p[j][0], az = p[j][1], dx = p[i][0] - ax, dz = p[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; };
const rings = RIVER.map(pairs), SD = 13, SN = HALF * 2 / SD + 1 | 0, sdf = new Float32Array(SN * SN);
for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) { const x = -HALF + i * SD, z = -HALF + j * SD; let d = 1e9, c = false; for (const p of rings) { d = Math.min(d, edge(p, x, z)); if (inside(p, x, z)) c = !c; } sdf[j * SN + i] = c ? d : -d; }
export function river(x, z) { const u = clamp((x + HALF) / SD, 0, SN - 1.001), v = clamp((z + HALF) / SD, 0, SN - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * SN + i; return (sdf[k] * (1 - f) + sdf[k + 1] * f) * (1 - g) + (sdf[k + SN] * (1 - f) + sdf[k + SN + 1] * f) * g; }

// ---------- 池塘、操场 ----------
const ponds = PONDS.map((a) => { const p = pairs(a), h = p.map(([x, z]) => roadH(x, z)).sort((q, w) => q - w); return { p, level: h[h.length >> 2] - 0.9, x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), z0: Math.min(...p.map((q) => q[1])), z1: Math.max(...p.map((q) => q[1])) }; });
export const tracks = TRACK.map(([x, z, a, w, h, blue]) => ({ x, z, a: a * Math.PI / 180, w, h, blue, y: roadH(x, z) + 0.1 }));
const cn = CLS.n, cls = new Uint8Array(cn * cn); { let k = 0; for (const b of bytes(CLS.d)) { const v = b >> 5, n = (b & 31) + 1; cls.fill(v, k, k + n); k += n; } }
export const kindAt = (x, z) => cls[clamp((z + HALF) / 20 | 0, 0, cn - 1) * cn + clamp((x + HALF) / 20 | 0, 0, cn - 1)];
const soft = (x, z) => kindAt(x + N.n2(x * 0.045, z * 0.045) * 15, z + N.n2(x * 0.045 + 9, z * 0.045) * 15); // 边界抖一抖，别露出方格
function rawHeight(x, z) {
  let h = roadH(x, z); const k = kindAt(x, z); if (k === 1) h += N.fbm(x * 0.012, z * 0.012, 3) * 3.2; else if (k !== 3) h += N.fbm(x * 0.014, z * 0.014, 2) * 0.7; else h -= 0.12;
  for (const t of tracks) { const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz); if (d < t.h + 60) h = lerp(t.y - 0.15, h, smoothstep(t.h + 8, t.h + 50, d)); }
  for (const w of ponds) { if (x < w.x0 - 22 || x > w.x1 + 22 || z < w.z0 - 22 || z > w.z1 + 22) continue; const d = edge(w.p, x, z); h = inside(w.p, x, z) ? w.level - Math.min(3.5, 0.4 + d * 0.16) : lerp(w.level + 0.6, h, smoothstep(2, 22, d)); }
  const s = river(x, z); if (s > 0) return -Math.min(5, 0.5 + s * 0.12); return s > -18 ? lerp(0.35, h, smoothstep(0, 18, -s)) : h;
}

// ---------- 祥和大道中间的澄江水渠：两条单行道的中线，过路口断开（走涵洞） ----------
const line = (i) => pairs(ROADS[i][5]);
const canal = [], median = []; const near = new Map(), ck = (x, z) => Math.floor((x + 4000) / 16) * 1000 + Math.floor((z + 4000) / 16);
{ const A = line(6), B = line(9), proj = (P, x, z) => { let b = null, bd = 1e18; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], dx = P[i][0] - ax, dz = P[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1), px = ax + dx * t, pz = az + dz * t, d = (x - px) ** 2 + (z - pz) ** 2; if (d < bd) { bd = d; b = [px, pz]; } } return [b, Math.sqrt(bd)]; }, others = ROADS.map((_, i) => i).filter((i) => i !== 6 && i !== 9 && i !== 10).map((i) => [line(i), ROADS[i][2]]);
  for (let i = 1; i < A.length; i++) { const d = Math.hypot(A[i][0] - A[i - 1][0], A[i][1] - A[i - 1][1]), n = Math.max(1, Math.round(d / 8)); for (let k = 0; k < n; k++) { const x = lerp(A[i - 1][0], A[i][0], k / n), z = lerp(A[i - 1][1], A[i][1], k / n), [q, w] = proj(B, x, z), cx = (x + q[0]) / 2, cz = (z + q[1]) / 2; if (w < 52 || Math.abs(cx) > HALF - 20) { canal.push(null); if (w > 26 && Math.abs(cx) < HALF - 20) median.push([cx, cz]); continue; } const cut = others.some(([P, rw]) => proj(P, cx, cz)[1] < rw / 2 + 10); canal.push(cut ? null : [cx, cz, roadH(cx, cz), Math.min(6.5, (w - 12) / 2 - 12)]); } }
  for (const c of canal) if (c) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const k = ck(c[0] + u * 16, c[1] + v * 16); near.has(k) ? near.get(k).push(c) : near.set(k, [c]); } }
/** 路基拉平之后再把渠挖出来 */
function ditch(hm, NV, CELL) { for (const c of canal) { if (!c) continue; const r = c[3] + 9, i0 = Math.ceil((c[0] - r + HALF) / CELL), i1 = Math.floor((c[0] + r + HALF) / CELL), j0 = Math.ceil((c[1] - r + HALF) / CELL), j1 = Math.floor((c[1] + r + HALF) / CELL); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { if (i < 0 || j < 0 || i >= NV || j >= NV) continue; const d = Math.hypot(-HALF + i * CELL - c[0], -HALF + j * CELL - c[1]); if (d < r) hm[j * NV + i] = Math.min(hm[j * NV + i], c[2] - 3.4 * smoothstep(r, c[3] - 2, d) - 0.3); } } }
function waterAt(x, z) {
  if (river(x, z) > 0) return 0; for (const w of ponds) if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && inside(w.p, x, z)) return w.level;
  for (const c of near.get(ck(x, z)) || []) if (Math.hypot(c[0] - x, c[1] - z) < c[3] + 2) return c[2] - 1.9; return -1e9;
}

// ---------- 楼栋 ----------
const bd = bytes(BLD), bv = new DataView(bd.buffer);
export const buildings = Array.from({ length: bd.length / 10 }, (_, i) => { const o = i * 10, b = bd[o + 8]; return { x: bv.getInt16(o, true) / 8, z: bv.getInt16(o + 2, true) / 8, a: bd[o + 4] * 2 * Math.PI / 180, w: bd[o + 5] / 2, d: bd[o + 6] / 2, fl: bd[o + 7], style: b & 7, roof: b >> 3 & 3, side: b >> 5 & 3, shop: b >> 7, tint: bd[o + 9] }; });
for (const b of buildings) if (b.w === 60 && Math.hypot(b.x - 212.9, b.z - 803.2) < 1) { b.w = 44; b.x -= 7.9; b.z -= 1.4; } // 这栋的东头伸进了西昌巷二，截短
const occ = new Uint8Array(1300 * 1300); for (const b of buildings) { const c = Math.cos(b.a), s = Math.sin(b.a), R = Math.hypot(b.w, b.d) / 2 + 3; for (let z = b.z - R; z <= b.z + R; z += 5) for (let x = b.x - R; x <= b.x + R; x += 5) { const u = (x - b.x) * c + (z - b.z) * s, v = -(x - b.x) * s + (z - b.z) * c; if (Math.abs(u) < b.w / 2 + 3.5 && Math.abs(v) < b.d / 2 + 3.5) occ[clamp((z + HALF) / 5 | 0, 0, 1299) * 1300 + clamp((x + HALF) / 5 | 0, 0, 1299)] = 1; } }
export const occupied = (x, z) => occ[clamp((z + HALF) / 5 | 0, 0, 1299) * 1300 + clamp((x + HALF) / 5 | 0, 0, 1299)];
// 市民公园：中轴广场、圆形喷泉、弧形步道，照影像描的（影像局部坐标 → 米）
export const PARK = { k: 0.625, ox: 2120.8, oz: -525.8, cx: 608, cy: 480 };
const inPark = (x, z) => { const px = (x - PARK.ox) / PARK.k + PARK.cx, py = (z - PARK.oz) / PARK.k + PARK.cy; if (px < 190 || px > 1090 || py < 70 || py > 800) return 0; const u = (px - 663) * 0.93 + (py - 490) * 0.37, v = -(px - 663) * 0.37 + (py - 490) * 0.93; if (Math.abs(u) < 82 && v > -265 && v < 220) return 2; if (Math.hypot(px - 663, py - 490) < 95 || Math.hypot((px - 940) / 1, (py - 405) * 0.62) < 52 || Math.hypot(px - 505, py - 190) < 40 || Math.hypot(px - 385, py - 490) < 36) return 2; return 1; };
const onTrack = (x, z, m) => tracks.some((t) => { const dx = x - t.x, dz = z - t.z, s = Math.sin(t.a), c = Math.cos(t.a), v = dx * s + dz * c, u = dx * c - dz * s; return Math.abs(u) < t.w + m && Math.abs(v) < t.h + m; });

// ---------- 县城环线：钦顺路 → 澄江大道 → 白凤大道 → 工农兵大道，四条真实的街围一圈 ----------
const meet = (a, b) => JUNC.find((j) => j[2].includes(a) && j[2].includes(b));
function span(ri, p, q) { const L = line(ri), P = []; for (let i = 1; i < L.length; i++) { const n = Math.max(1, Math.round(Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]) / 6)); for (let k = 0; k < n; k++) P.push([lerp(L[i - 1][0], L[i][0], k / n), lerp(L[i - 1][1], L[i][1], k / n)]); } P.push(L[L.length - 1]); const at = (j) => { let b = 0, d = 1e18; P.forEach(([x, z], i) => { const e = (x - j[0]) ** 2 + (z - j[1]) ** 2; if (e < d) { d = e; b = i; } }); return b; }, i = at(p), k = at(q); return i < k ? P.slice(i, k) : P.slice(k + 1, i + 1).reverse(); }
const c1 = meet(8, 2), c2 = meet(2, 5), c3 = meet(5, 1), c4 = meet(1, 8);
const loop = [...span(2, c1, c2), ...span(5, c2, c3), ...span(1, c3, c4), ...span(8, c4, c1)];

const BASE = { city4: 13, town: 10, lane2: 16, lane: 7, county: 13, g105: 18 }, T = new THREE.Color();
const PLOT = ['150,146,136', '158,152,140', '140,138,130', '128,126,118'];
export const COUNTY = {
  id: 'county', name: '泰和县城', city: true, river, roadH, junc: JUNC, inPark, canal, median, ponds, tracks, kindAt, ditch, loop, credit: '道路、赣江、学校 © OpenStreetMap contributors (ODbL)；高程 NASA SRTM；8800 多栋楼的位置、朝向和层数按卫星影像判读，外观为推想；无名小街按社区名暂起。',
  tag: '真实地理 · 赣江 · 大桥 · 老城', areas: [...PLACES.filter((p) => !/上田$|澄江社区/.test(p[0])).map(([n, x, z]) => [n.replace('社区', ''), x, z]), ['市民公园', 2113, -573], ['赣江', 300, 2060], ['泰和大桥', -2230, 1980], ['泰和中学', -853, -980]],
  half: HALF, seg: 648, sea: false, minRoad: 0.5, rawHeight, waterAt, hubIdx: 40, treeStep: 12.5, straight: 90,
  town: { x: 0, z: 100, hw: 400, hh: 300, y: 0 }, desert: { x: 1560, z: 2760, r: 210 },
  get defs() { return ROADS.map(([name, kind, width, oneway, gen, p], i) => ({ name, kind, width, pts: pairs(p), closed: false, spacing: 3, round: kind === 'lane' ? 2 : 3, base: BASE[kind], oneway: !!oneway, gen: !!gen, over: i === 10 ? [0] : [], deck: i === 10 })); },
  color(x, z, h, slope, nz, c) {
    const k = soft(x, z), f = N.fbm(x * 0.006 + 9, z * 0.006, 3), m = N.n2(x * 0.03, z * 0.03) * 0.5 + 0.5; if (h < 0.6 && river(x, z) > -12) return c.setRGB(0.42, 0.37, 0.26).lerp(T.setRGB(0.12, 0.2, 0.16), smoothstep(0.4, -2.5, h));
    if (k === 3 || k === 7) c.setRGB(0.4, 0.39, 0.35).lerp(T.setRGB(0.2, 0.27, 0.12), smoothstep(0.45, 0.75, m + f * 0.5)); else if (k === 4) c.setRGB(0.5, 0.31, 0.19).lerp(T.setRGB(0.6, 0.44, 0.3), m); else if (k === 1) c.setRGB(0.12 + nz * 0.03, 0.19 + nz * 0.04, 0.07); else { c.setRGB(0.18 + nz * 0.05, 0.27 + nz * 0.05, 0.1); if (f > 0) c.lerp(T.setRGB(0.35, 0.35, 0.18), Math.min(0.6, f * 1.4)); }
    if (slope > 0.6 && k !== 3) c.lerp(T.setRGB(0.45, 0.3, 0.19), smoothstep(0.6, 0.95, slope) * 0.6); return c;
  },
  shoulder: (x, z, r) => (r.kind === 'county' || r.kind === 'g105' ? 'rgba(116,100,74,.8)' : r.kind === 'lane' ? 'rgba(140,136,126,.7)' : 'rgba(136,133,125,.85)'),
  paint(g, X, k) {
    const r = rng(29); // 田块：按影像里的田地类别铺，角度随大片区变
    for (let z = -HALF; z < HALF; z += 34) for (let x = -HALF; x < HALF; x += 46) { const px = x + r() * 12, pz = z + r() * 10; if (kindAt(px, pz) !== 2 || kindAt(px + 24, pz) !== 2) continue; const a = Math.round(N.n2(px * 0.0016, pz * 0.0016) * 5) * 0.32, q = r(); g.save(); g.translate(X(px), X(pz)); g.rotate(a); g.fillStyle = q < 0.45 ? `hsl(${74 + r() * 14},${30 + r() * 12}%,${24 + r() * 8}%)` : q < 0.8 ? `hsl(${44 + r() * 9},${28 + r() * 12}%,${36 + r() * 9}%)` : `hsl(${28 + r() * 8},${26 + r() * 8}%,${31 + r() * 8}%)`; g.fillRect(-23 * k, -17 * k, 45 * k, 33 * k); g.restore(); }
    for (const b of buildings) { g.save(); g.translate(X(b.x), X(b.z)); g.rotate(b.a); const m = b.style === 3 ? 16 : b.style === 0 ? 5 : 9; g.fillStyle = `rgba(${PLOT[b.tint >> 3 & 3]},.8)`; g.fillRect(-(b.w / 2 + m) * k, -(b.d / 2 + m) * k, (b.w + m * 2) * k, (b.d + m * 2) * k); g.restore(); }
    for (const w of ponds) { g.beginPath(); w.p.forEach(([x, z], i) => (i ? g.lineTo(X(x), X(z)) : g.moveTo(X(x), X(z)))); g.closePath(); g.strokeStyle = 'rgba(122,100,70,.7)'; g.lineWidth = 8 * k; g.stroke(); g.fillStyle = '#3c4a38'; g.fill(); }
  },
  mapExtra(g, X) {
    g.fillStyle = '#2f6f7e'; g.beginPath(); for (const p of rings) { p.forEach(([x, z], i) => (i ? g.lineTo(X(x), X(z)) : g.moveTo(X(x), X(z)))); g.closePath(); } g.fill('evenodd'); for (const w of ponds) { g.beginPath(); w.p.forEach(([x, z], i) => (i ? g.lineTo(X(x), X(z)) : g.moveTo(X(x), X(z)))); g.closePath(); g.fill(); }
    const k = X(1) - X(0); for (const b of buildings) { g.save(); g.translate(X(b.x), X(b.z)); g.rotate(b.a); g.fillStyle = b.fl > 9 ? '#f0e2c4' : b.roof === 1 ? '#c98f7c' : '#cfc6b4'; g.fillRect(-b.w / 2 * k, -b.d / 2 * k, b.w * k, b.d * k); g.restore(); }
  },
  grass(x, z) { if (occupied(x, z) || waterAt(x, z) > -1e8 || onTrack(x, z, 3) || inPark(x, z) === 2) return 0; const k = kindAt(x, z); return k === 2 ? 2 : k === 3 || k === 7 ? (N.n2(x * 0.2, z * 0.2) > 0.42 ? 1 : 0) : k === 4 ? (N.n2(x * 0.1, z * 0.1) > 0.5 ? 1 : 0) : 1; },
  treeAt(x, z, R) {
    const k = kindAt(x, z), q = R(); if (q > 0.86 || occupied(x, z) || Math.hypot(x - 1560, z - 2760) < 225 || onTrack(x, z, 4) || river(x, z) > -14 || waterAt(x, z) > -1e8) return null; const t = N.n2(x * 0.006 + 50, z * 0.006);
    if (k === 1) return [t > 0.35 ? 'bamboo' : t > -0.2 ? 'pine' : 'broad', 0.8 + R() * R() * 0.9]; if (k === 2) return q < 0.014 ? ['broad', 0.6 + R() * 0.5] : null; if (k === 3) return q < 0.1 ? [q < 0.008 ? 'bamboo' : 'broad', 0.5 + R() * 0.5] : null; if (k === 5 && inPark(x, z) === 2) return null; if (k === 5) return q < 0.36 ? [q < 0.02 ? 'palm' : 'broad', 0.6 + R() * 0.5] : null; if (k === 7) return q < 0.05 ? ['broad', 0.6 + R() * 0.3] : null; if (k === 4) return q < 0.01 ? ['pine', 0.5] : null; return q < 0.11 ? ['broad', 0.6 + R() * 0.6] : null;
  },
  trees: cityTrees, build: buildCity, occupied, buildingList: () => buildings,
  txt: (t) => { for (const [a, b] of TXT) t = t.split(a).join(b); return t; },
};
const TXT = [['沿着环岛海岸公路一路向东北，全程约 3.2 公里，有长直道也有临海急弯。', '从泰和大桥下出发，沿滨江大道一路向东，全程约 5 公里，左边是老城，右边是赣江。'], ['绕港湾镇环路跑 3 圈，四个直角弯，注意路边的锥桶和路灯。', '钦顺路、澄江大道、白凤大道、工农兵大道围成一圈，跑 2 圈，全是路口急弯，别管红绿灯。'], ['从西北海岸出发翻越雪松岭，连续发夹弯，最高点海拔一百多米。', '城北杏岭村外的山路，全程约 2.9 公里，连续弯，路窄树多。'], ['在西南的盐滩沙地上绕标志旗跑 2 圈，没有公路，越野车占优势。', '赣江南岸的稻田里绕标志旗跑 2 圈，没有路，越野车占优势。'], ['城市环道 · 3 圈', '城市环道 · 2 圈'], ['海岸公路赛', '滨江大道赛'], ['港湾镇环道赛', '县城环线赛'], ['雪松岭山道赛', '杏岭山路赛'], ['盐滩越野赛', '江南稻田赛'], ['五星全岛围堵', '五星全城围堵'], ['翻过雪松岭把一车豆花送到', '走杏岭山路把一车豆花送到'], ['一车豆花，下山送到海边', '一车豆花，送去山那头的早点铺'], ['正沿着海岸逃', '正沿着滨江大道逃'], ['往海岸公路跑了', '往滨江大道跑了'], ['下一单在灯塔那边', '下一单在解放路'], ['盐滩寻宝', '江南寻宝'], ['盐滩上散着', '江南的稻田里散着'], ['箱子就在盐滩上，风一大就埋了', '箱子就在田里，一会儿收割机就来了'], ['还有最后一站，松林那边', '还有最后一站，月池路那边'], ['在雪松岭的连续弯里', '在杏岭的连续弯里'], ['在海岸车流里', '在滨江大道的车流里'], ['环岛打卡', '县城打卡'], ['先去东岬', '先去市民公园'], ['下一个，海崖', '下一个，中山路江边'], ['去松林', '去泰和大桥'], ['最后一个，山顶', '最后一个，龙潭大道'], ['东海岸测速', '滨江大道西段测速'], ['西岸测速', '滨江大道中段测速'], ['松林测速', '龙潭大道测速'], ['海崖飞跃', '滨江飞跃'], ['盐滩飞跃', '祥和大道飞跃'], ['松林飞跃', '龙潭飞跃'], ['雪松岭漂移区', '杏岭漂移区'], ['港湾转角漂移区', '白凤路口漂移区'], ['嘉年华', '白凤大道'], ['全岛', '全城'], ['岛上', '县城里']];
