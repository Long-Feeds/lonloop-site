// 落日狂飙 — 车标与尾部字标：全部用画布现画，拼成一张贴图；网格由 scripts/sundown 贴合车身曲面切出
import * as THREE from '../vendor/three.module.min.js';

// 笔画字体：100 高的格子，[宽度, 路径]
const G = {
  X: [82, 'M0 0L82 100M82 0L0 100'], I: [0, 'M0 0V100'], S: [86, 'M84 0H24Q0 0 0 24Q0 49 24 49H62Q86 49 86 75Q86 100 62 100H2'], U: [86, 'M0 0V74Q0 100 26 100H60Q86 100 86 74V0'],
  7: [80, 'M0 0H80L32 100'], Y: [86, 'M0 0L43 52L86 0M43 52V100'], G: [92, 'M90 0H26Q0 0 0 26V74Q0 100 26 100H92V52H50'], T: [90, 'M0 0H90M45 0V100'], R: [88, 'M0 100V0H60Q86 0 86 26Q86 53 60 53H0M48 53L88 100'],
  3: [84, 'M2 0H58Q82 0 82 24Q82 48 58 48H20M58 48Q84 48 84 74Q84 100 58 100H0'], 0: [86, 'M26 0H60Q86 0 86 26V74Q86 100 60 100H26Q0 100 0 74V26Q0 0 26 0Z'], '+': [66, 'M0 54H66M33 21V87'], L: [68, 'M0 0V100H68'],
  N: [82, 'M0 100V0L82 100V0'], K: [82, 'M0 0V100M78 0L0 60M30 38L82 100'], C: [86, 'M86 0H26Q0 0 0 26V74Q0 100 26 100H86'], P: [84, 'M0 100V0H58Q84 0 84 28Q84 56 58 56H0'], E: [78, 'M78 0H0V100H78M0 50H70'], H: [84, 'M0 0V100M84 0V100M0 50H84'],
  A: [92, 'M0 100L46 0L92 100M18 66H74'], '&': [84, 'M84 100L20 30Q8 0 38 0Q64 0 56 25Q50 40 20 52Q-2 62 4 80Q10 100 38 100Q68 100 80 58'], ' ': [34, ''],
  9: [84, 'M84 40H26Q0 40 0 22Q0 0 26 0H58Q84 0 84 26V70Q84 100 56 100H8'], 仰: [98, 'M30 -8Q20 24 0 44M17 24V108M62 0L40 12V88L62 74M70 12H96V74Q96 86 80 82M70 12V108'], 望: [98, 'M28 -10V4M2 8H52M12 8V40H50M62 -4H94V46M62 -4V24Q62 40 52 52M62 12H94M62 28H94M10 60H90M18 82H82M0 106H98M50 60V106'],
  坦: [98, 'M0 36H38M19 4V84M0 92L40 78M52 6H92V72H52ZM52 39H92M42 98H98'], 克: [98, 'M4 14H94M49 -8V34M22 34H76V64H22ZM38 64Q34 94 2 104M60 64V90Q60 102 72 102H94V84'],
  // 小米字标里的小写圆角字形
  a: [82, 'M4 0H54Q82 0 82 26V100H26Q0 100 0 76Q0 52 26 52H82'], m: [112, 'M0 100V26Q0 0 26 0H86Q112 0 112 26V100M56 36V100'], x: [84, 'M0 0L84 100M84 0L0 100'], i: [0, 'M0 0V100'],
  小: [92, 'M46 -8V96Q46 108 32 104M20 26L0 74M72 26L92 74'], 米: [96, 'M48 -8V108M0 46H96M16 4L32 30M80 4L64 30M44 50L4 98M52 50L92 98'],
  D: [86, 'M0 0V100H56Q86 100 86 70V30Q86 0 56 0Z'], V: [86, 'M0 0L43 100L86 0'], 五: [96, 'M6 4H90M0 100H96M46 4L34 100M14 48H78L72 100'], 菱: [96, 'M0 8H96M30 -8V22M66 -8V22M48 20V48M16 33H80M2 48H94M34 50L16 64M62 50L82 62M40 62Q32 78 8 86M36 71H74Q60 96 12 106M34 78Q54 98 90 106'], 宏: [96, 'M48 -8V10M4 34V12H92V34M14 44H84M46 24Q38 72 8 100M58 58L36 96H84M72 74L90 104'], 光: [96, 'M48 -6V42M16 6L28 32M80 6L68 32M0 44H96M36 44Q34 84 4 102M60 44V90Q60 100 72 100H94V82'],
  Z: [82, 'M0 0H80L2 100H82'], 1: [30, 'M0 18L30 0V100'], F: [76, 'M76 0H0V100M0 50H66'], 极: [98, 'M18 -8V108M0 22H38M18 30Q14 56 0 72M20 36L36 56M46 4H86L74 40H94Q84 84 44 106M60 4Q60 70 38 104M58 44Q68 84 98 104'], 氪: [98, 'M26 -8Q20 14 2 28M22 6H94M20 22H82M8 38H80V88Q82 104 96 96M20 54H66M43 44V68M28 68H60V84H28ZM36 84Q32 100 14 106M50 84V100Q50 106 66 102'],
};
G.O = G[0]; G.o = G[0];
function text(g, str, x, y, w, h, { color = '#e6e9ed', weight = 0.2, gap = 0.36, slant = 0, colors } = {}) {
  const ch = [...str]; let W = 0; ch.forEach((c, i) => { W += G[c][0] + (i ? gap * 100 : 0); });
  const lw = weight * 100, k = Math.min((w * 0.94) / (W + lw + slant * 100), (h * 0.8) / (100 + lw));
  g.save(); g.translate(x + w / 2 - ((W + slant * 100) * k) / 2 + slant * 100 * k, y + h / 2 - 50 * k); g.transform(k, 0, -slant * k, k, 0, 0); g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'butt';
  ch.forEach((c, i) => { g.strokeStyle = colors?.[i] || color; g.stroke(new Path2D(G[c][1])); g.translate(G[c][0] + gap * 100, 0); });
  g.restore();
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
function mi(g, x, y, w, h, { bg = '#15171a', fg = '#e9ecef', rim = '#c4c8ce' } = {}) {
  rr(g, x, y, w, h, w * 0.3); g.fillStyle = rim; g.fill(); rr(g, x + w * 0.045, y + h * 0.045, w * 0.91, h * 0.91, w * 0.265); g.fillStyle = bg; g.fill();
  g.save(); g.translate(x + w * 0.225, y + h * 0.335); g.scale(w * 0.0033, h * 0.0033); g.strokeStyle = fg; g.lineWidth = 21; g.stroke(new Path2D('M10 100V10H66Q112 10 112 56V100M61 46V100M158 0V100')); g.restore();
}
function lynk(g, x, y, w, h) {
  rr(g, x, y, w, h, w * 0.1); g.fillStyle = '#c4c8ce'; g.fill(); rr(g, x + w * 0.05, y + h * 0.05, w * 0.9, h * 0.9, w * 0.07); g.fillStyle = '#0c0e11'; g.fill();
  g.save(); g.translate(x, y); g.scale(w / 100, h / 100); g.fillStyle = '#eef1f4';
  g.fill(new Path2D('M20 18H40V58L56 74V82H20Z')); g.fill(new Path2D('M80 82H60V42L44 26V18H80Z')); g.restore();
}
function crest(g, x, y, w, h) {
  const p = new Path2D('M6 8Q50 -4 94 8V58Q92 92 50 118Q8 92 6 58Z');
  g.save(); g.translate(x, y); g.scale(w / 100, h / 120); g.fillStyle = '#d9b45a'; g.fill(p); g.clip(p);
  g.fillStyle = '#a81720'; for (const [a, b] of [[50, 24], [0, 70]]) for (let i = 0; i < 3; i++) g.fillRect(a, b + i * 16, 50, 8);
  g.fillStyle = '#16130f'; for (const [a, b] of [[50, 32], [0, 78]]) for (let i = 0; i < 3; i++) g.fillRect(a, b + i * 16, 50, 8);
  g.strokeStyle = '#16130f'; g.lineWidth = 3.4; for (const [a, b] of [[12, 30], [56, 76]]) for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(a, b + 8 + i * 12); g.quadraticCurveTo(a + 18, b + i * 12 - 3, a + 32, b + 8 + i * 12); g.stroke(); }
  g.fillStyle = '#d9b45a'; g.fillRect(0, 0, 100, 23); g.fillStyle = '#d9b45a'; g.strokeStyle = '#16130f'; g.lineWidth = 2.4; const q = new Path2D('M32 42Q50 36 68 42V66Q66 80 50 90Q34 80 32 66Z'); g.fill(q); g.stroke(q);
  g.fillStyle = '#16130f'; g.fill(new Path2D('M46 46Q54 44 56 50L52 53Q58 60 56 68L60 80H56L52 70L46 72L48 82H44L41 70Q38 62 45 57Q42 52 46 46Z'));
  text(g, 'PORSCHE', 10, 5, 80, 17, { color: '#16130f', weight: 0.2, gap: 0.3 }); g.lineWidth = 5; g.strokeStyle = '#8f6f25'; g.stroke(p); g.restore();
}
function wuling(g, x, y, w, h) {   // 五个红色菱形拼成的 W，镀铬底
  g.save(); g.fillStyle = '#d5d8dc'; g.fillRect(x, y, w, h); g.translate(x + w / 2, y + h * 0.479); g.scale(w / 210, -h / 96); g.fillStyle = '#c8141d';
  for (const d of ['M-97 36L-56 41L-41 0L-69 0Z', 'M97 36L56 41L41 0L69 0Z', 'M-66 -5L-38 -9L-16 -39L-26 -46L-37 -46Z', 'M66 -5L38 -9L16 -39L26 -46L37 -46Z', 'M0 31L25 0L0 -7L-25 0Z']) g.fill(new Path2D(d));
  g.restore();
}
const CHROME = '#e4e7eb', DARK = '#16181b', RED = '#ff2a34', GOLD = '#d2ab62';
const word = (s, o) => (g, x, y, w, h) => text(g, s, x, y, w, h, o);
const MIW = 'xiaomi';
// 每个贴花 id → 画法；[左, 右] 按站在车外看过去的左右
const SETS = {
  su7: { hood: (g, ...r) => mi(g, ...r, { bg: '#e9ecef', fg: '#3b3f45', rim: '#b9bdc3' }), tail: word(MIW, { color: CHROME }), tailL: [word('小米', { color: CHROME, weight: 0.18, gap: 0.45 }), word('SU7', { color: CHROME })] },
  ultra: { hood: (g, ...r) => mi(g, ...r, { bg: '#17181a', fg: GOLD, rim: GOLD }), tail: word(MIW, { color: DARK }), tailL: [word('小米', { color: DARK, weight: 0.18, gap: 0.45 }), word('SU7 ULTRA', { color: DARK, slant: 0.18 })], side: word('ULTRA', { color: '#ffc400', slant: 0.3, weight: 0.18 }) },
  yu7gt: { hood: (g, ...r) => mi(g, ...r, { bg: '#17181a', fg: GOLD, rim: '#8d7442' }), tail: word(MIW, { color: CHROME }), tailL: [word('小米', { color: CHROME, weight: 0.18, gap: 0.45 }), word('YU7 GT', { color: CHROME, slant: 0.16, colors: [CHROME, CHROME, CHROME, CHROME, RED, RED] })] },
  gt3rs: { hood: crest, tail: word('GT3 RS', { color: '#d0121b', slant: 0.22 }), side: word('GT3 RS', { color: '#f6f7f8', slant: 0.3, weight: 0.18 }), end: word('RS', { color: '#f3f4f5', slant: 0.25 }) },
  lynk03: { hood: lynk, tail: word('LYNK&CO', { color: CHROME, gap: 0.6, weight: 0.16 }), tailL: [word('LYNK & CO', { color: DARK, weight: 0.16 }), word('03+', { color: DARK })] },
  // ↓ 每台车一行，键是 car_<key>.py 里 badge()/word() 的 id
  u9: { ...Object.fromEntries(['hood', 'tail'].map((k) => [k, (g, x, y, w, h) => { g.save(); g.translate(x, y); g.scale(w / 100, h / 100); g.fillStyle = '#eceef1'; g.fillRect(0, 0, 100, 100); g.strokeStyle = '#121417'; g.lineWidth = 9; g.stroke(new Path2D('M70 8Q36 22 47 44Q53 56 58 66Q64 84 30 94M47 44Q18 44 22 14M57 62Q84 60 80 88')); g.restore(); }])), tailL: [word('仰望', { color: CHROME, weight: 0.12, gap: 0.3 }), word('U9', { color: CHROME, weight: 0.14 })] },
  zeekr001: { hood: (g, x, y, w, h) => { g.save(); g.translate(x, y); g.scale(w / 100, h / 100); for (const [c, d, l] of [['#eef0f2', 3, 9], ['#22252a', 0, 9]]) { g.translate(d, d); g.strokeStyle = c; g.lineWidth = l; g.stroke(new Path2D('M36 10H10V88H48V50M64 88H90V10H52V50')); g.translate(-d, -d); } g.restore(); }, tail: word('ZEEKR', { color: '#f4f6f8', gap: 0.55, weight: 0.17 }), tailL: [word('极氪', { color: '#737a81', weight: 0.12, gap: 0.3 }), word('001 FR', { color: '#737a81', weight: 0.18 })] },
  tank300: { hood: (g, x, y, w, h) => { g.save(); g.translate(x, y); g.scale(w / 100, h / 126); const m = g.createLinearGradient(0, 0, 100, 126); m.addColorStop(0, '#f4f6f8'); m.addColorStop(0.45, '#a9afb6'); m.addColorStop(0.55, '#e3e6ea'); m.addColorStop(1, '#8d939a'); g.fillStyle = m; g.fillRect(-2, -2, 104, 130); g.fillStyle = '#101214'; g.fill(new Path2D('M16 40H37V112H24Z')); g.fill(new Path2D('M84 40H63V112H76Z')); g.fillRect(0, 22, 100, 5); g.restore(); }, tailU: [word('TANK', { color: CHROME, gap: 0.5, weight: 0.27 }), () => {}], tailL: [word('坦克 300', { color: CHROME, weight: 0.17, gap: 0.3 }), () => {}] },
  hongguang: { nose: (...a) => wuling(...a), tail: (...a) => wuling(...a), tailL: [word('五菱宏光', { color: DARK, weight: 0.11, gap: 0.3 }), word('S', { color: RED, slant: 0.2 })], side: word('DVVT', { color: DARK, slant: 0.2 }) },
  mc750s: {},
  revuelto: {},
  sf90: {},
  lynk07gt: {},
  et5t: {},
  rs6: {},
};
const CAPS = { su7: SETS.su7.hood, ultra: SETS.ultra.hood, yu7gt: SETS.yu7gt.hood, lynk03: lynk };

const cache = {};
/** 返回 { mat, uv:{id:[[u0,v0,u1,v1]左,右]}, cap }；所有字标共用一张 1024 贴图、一种材质 */
export function badgeSet(key, decals) {
  if (cache[key]) return cache[key]; const set = SETS[key]; if (!set) return null;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), uv = {}; let X = 4, Y = 4, row = 0;
  const put = (fn, asp) => { const h = Math.min(asp < 1.6 ? 168 : 110, 1000 / asp), w = h * asp; if (X + w > 1020) { X = 4; Y += row + 6; row = 0; } fn(g, X, Y, w, h); const r = [X / 1024, 1 - (Y + h) / 512, (X + w) / 1024, 1 - Y / 512]; X += w + 6; row = Math.max(row, h); return r; };
  for (const [id, d] of Object.entries(decals)) { const f = set[id]; if (!f) continue; const asp = (d[3] - d[1]) / (d[4] - d[2]); uv[id] = Array.isArray(f) ? f.map((q) => put(q, asp)) : (() => { const r = put(f, asp); return [r, r]; })(); }
  const cap = CAPS[key] ? put(CAPS[key], 1) : null, t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (cache[key] = { uv, cap, mat: new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.02, depthWrite: false, metalness: 0.3, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) });
}
/** 按投影矩形给贴花网格算 UV，合并成一个几何体 */
export function badgeGeometry(model, set) {
  if (model.badgeGeo) return model.badgeGeo; const P = [], N = [], T = [], I = [];
  for (const [id, d] of Object.entries(model.meta.decals || {})) {
    const src = model.geos['decal_' + id], uv = set.uv[id]; if (!src || !uv) continue;
    const [view, a0, b0, a1, b1, two] = d, p = src.attributes.position.array, n = src.attributes.normal.array, half = p.length / 6, base = P.length / 3;
    for (let i = 0; i < half * 2; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], left = i >= half, sgn = left ? -1 : 1; P.push(x, y, z); N.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      // 前视 / 俯视：x 向右；后视：x 向左；侧视：+x 侧车头朝左，-x 侧车头朝右
      let u, v, r; const center = a0 < 0;
      if (view === 'side') { u = (z - a0) / (a1 - a0); if (!left) u = 1 - u; v = (y - b0) / (b1 - b0); r = uv[0]; }
      else { const c = (a0 + a1) / 2, w = a1 - a0; u = center ? x / w + 0.5 : (x - sgn * c) / w + 0.5; if (view === 'rear') u = 1 - u; v = view === 'top' ? 1 - (z - b0) / (b1 - b0) : (y - b0) / (b1 - b0); r = uv[two ? ((view === 'rear') === !left ? 0 : 1) : 0]; }
      T.push(r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v);
    }
    for (const i of src.index.array) I.push(i + base);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
  return (model.badgeGeo = g);
}
/** 轮毂中心盖车标：贴在轮心最外沿 */
export function capGeometry(model, ax, r) {
  model.capGeo = model.capGeo || {}; if (model.capGeo[ax]) return model.capGeo[ax];
  const p = model.geos[`w_rim_${ax}`].attributes.position.array; let x = -1; for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i + 1], p[i + 2]) < 0.02) x = Math.max(x, p[i]);
  const g = new THREE.PlaneGeometry(0.044, 0.044).rotateY(Math.PI / 2).translate(x + 0.002, 0, 0), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + (r[2] - r[0]) * uv.getX(i), r[1] + (r[3] - r[1]) * uv.getY(i));
  return (model.capGeo[ax] = g);
}
