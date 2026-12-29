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
  e: [84, 'M2 50H84V26Q84 0 58 0H26Q0 0 0 26V74Q0 100 26 100H80'], 蔚: [98, 'M4 6H94M32 -8V18M66 -8V18M12 26H54V44H12ZM12 44V70Q12 90 2 106M18 58H54M16 74H56M36 74V108M22 84L16 98M48 84L56 96M62 44H98M84 22V96Q84 108 72 104M66 60L74 78'], 来: [98, 'M10 14H88M49 -8V108M28 24L36 42M70 24L62 42M0 50H98M46 54L4 98M52 54L94 98'],
  a: [82, 'M4 0H54Q82 0 82 26V100H26Q0 100 0 76Q0 52 26 52H82'], m: [112, 'M0 100V26Q0 0 26 0H86Q112 0 112 26V100M56 36V100'], x: [84, 'M0 0L84 100M84 0L0 100'], i: [0, 'M0 0V100'],
  小: [92, 'M46 -8V96Q46 108 32 104M20 26L0 74M72 26L92 74'], 米: [96, 'M48 -8V108M0 46H96M16 4L32 30M80 4L64 30M44 50L4 98M52 50L92 98'],
  B: [86, 'M0 0V100H60Q86 100 86 75Q86 50 60 50H0M60 50Q80 50 80 25Q80 0 56 0H0'], M: [98, 'M0 100V0L49 62L98 0V100'], D: [86, 'M0 0V100H56Q86 100 86 70V30Q86 0 56 0Z'], V: [86, 'M0 0L43 100L86 0'], 五: [96, 'M6 4H90M0 100H96M46 4L34 100M14 48H78L72 100'], 菱: [96, 'M0 8H96M30 -8V22M66 -8V22M48 20V48M16 33H80M2 48H94M34 50L16 64M62 50L82 62M40 62Q32 78 8 86M36 71H74Q60 96 12 106M34 78Q54 98 90 106'], 宏: [96, 'M48 -8V10M4 34V12H92V34M14 44H84M46 24Q38 72 8 100M58 58L36 96H84M72 74L90 104'], 光: [96, 'M48 -6V42M16 6L28 32M80 6L68 32M0 44H96M36 44Q34 84 4 102M60 44V90Q60 100 72 100H94V82'],
  // 领克字标：Y 缺右臂、K 缺竖笔、末尾 O 向左开口
  ƴ: [46, 'M0 0L46 54V100'], ƙ: [84, 'M76 0L0 100M40 48L84 100'], ƈ: [88, 'M88 20Q72 0 48 0Q0 0 0 50Q0 100 48 100Q72 100 88 80'], Ɔ: [88, 'M22 0H40Q88 0 88 50Q88 100 40 100Q16 100 0 80'], 领: [98, 'M24 -8L0 32M24 -8L48 26M20 26L28 38M6 48H42L24 78M14 66L34 96M54 2H98M74 2L70 20M58 20H94V74M58 20V74M76 34V60Q74 90 50 106M78 82L96 104'],
  Z: [82, 'M0 0H80L2 100H82'], 1: [30, 'M0 18L30 0V100'], F: [76, 'M76 0H0V100M0 50H66'], 极: [98, 'M18 -8V108M0 22H38M18 30Q14 56 0 72M20 36L36 56M46 4H86L74 40H94Q84 84 44 106M60 4Q60 70 38 104M58 44Q68 84 98 104'], 氪: [98, 'M26 -8Q20 14 2 28M22 6H94M20 22H82M8 38H80V88Q82 104 96 96M20 54H66M43 44V68M28 68H60V84H28ZM36 84Q32 100 14 106M50 84V100Q50 106 66 102'],
};
G[6] = [84, 'M80 0H26Q0 0 0 26V74Q0 100 26 100H58Q84 100 84 72Q84 44 58 44H0']; G[5] = [84, 'M80 0H4V42H56Q84 42 84 71Q84 100 56 100H2']; G.O = G[0]; G.o = G[0];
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
const HORSE = 'M34 3L39 8Q50 10 56 20Q61 30 60 40Q68 48 71 58Q74 52 72 42Q70 28 79 18Q86 10 95 14Q87 17 86 25Q85 32 90 36Q83 37 84 45Q85 58 76 66Q80 74 76 82L82 92Q83 95 81 98L78 108L84 115L72 115L73 97L62 84Q59 81 58 77Q54 80 55 86L50 97L51 109L56 115L44 115L44 96L47 84Q45 74 48 66Q42 63 39 57Q36 63 30 65L22 74L26 81L18 80L14 73L25 60Q29 57 31 53Q22 51 16 46L9 53L12 60L4 57L3 50L14 38Q25 42 33 42Q38 34 36 26Q31 27 28 30L21 32L17 27L26 15Q30 9 34 9Z';
function cavallo(g, x, y, w, h, { bg = '#ffd200', fg = '#14110d', shield = false, stripe = true } = {}) {   // 手绘示意：黄底、三色条、跃马
  g.save(); g.translate(x, y); g.scale(w / 100, h / 125);
  if (bg) { g.fillStyle = bg; g.fillRect(-1, -1, 102, 127); }
  if (stripe) ['#0b8a43', '#f4f4f2', '#d0121b'].forEach((c, i) => { g.fillStyle = c; g.fillRect(-1, i * 4.4, 102, 4.6); });
  if (shield) { g.strokeStyle = '#14110d'; g.lineWidth = 4; g.stroke(new Path2D('M1 1Q50 14 99 1Q104 60 50 124Q-4 60 1 1Z')); }
  const k = shield ? 0.62 : bg ? 0.78 : 1; g.translate(50 - 50 * k, (shield ? 58 : 68) - 60 * k); g.scale(k, k); g.fillStyle = fg; g.fill(new Path2D(HORSE)); g.restore();
}
function ferrariScript(g, x, y, w, h) {   // 长横贯顶的小写字标；俯视贴花从车尾看，要倒过来画
  g.save(); g.translate(x + w, y + h); g.rotate(Math.PI); g.scale(w / 560, h / 105); g.strokeStyle = CHROME; g.lineWidth = 15; g.lineJoin = 'round';
  g.stroke(new Path2D('M20 96V14H360M20 54H62M4 96H38M96 70H142Q142 38 118 38Q94 38 94 68Q94 96 120 96Q136 96 144 86M182 38V96M168 40H182M168 96H200M182 56Q194 38 212 42M252 38V96M238 40H252M238 96H270M252 56Q264 38 282 42M318 46Q354 28 354 54V96H368M354 64Q314 62 314 80Q316 96 334 96Q348 94 354 84M412 38V96M398 40H412M398 96H430M412 56Q424 38 442 42M494 40V96M478 40H494M478 96H512M494 14V24')); g.restore();
}
function toro(g, x, y, w, h) {   // 黑底金边盾牌，中间一头低头冲刺的牛（手画简化）
  const p = new Path2D('M2 7Q50 -5 98 7Q99 66 82 88Q70 104 50 118Q30 104 18 88Q1 66 2 7Z');
  g.save(); g.translate(x, y); g.scale(w / 100, h / 120); g.fillStyle = '#d8b250'; g.fill(p); g.translate(50, 57); g.scale(0.9, 0.915); g.translate(-50, -57); g.fillStyle = '#0d0c0b'; g.fill(p);
  g.fillStyle = '#d8b250'; g.fill(new Path2D('M20 76L30 66L28 54Q34 42 50 42L60 34Q70 32 76 40L84 38L80 46L86 56L78 60L70 58L66 68L76 78L70 82L58 72L48 70L44 82L52 90L44 92L36 82L36 72L28 80L22 88Z')); g.fill(new Path2D('M28 54Q18 46 22 34L26 35Q24 44 33 50Z'));
  text(g, 'LAMBORGHINI', 12, 12, 76, 13, { color: '#d8b250', weight: 0.18, gap: 0.3 }); g.restore();
}
// 四环：四个等大的圆环左右相扣（奥迪）
function rings(g, x, y, w, h, { c = ['#f7f9fb', '#a4abb3', '#dfe3e8'], edge = '#15181c' } = {}) {
  const R = Math.min(w / 6.75, h / 2.35), lw = R * 0.23, d = R * 1.5, cy = y + h / 2, m = g.createLinearGradient(0, cy - R, 0, cy + R); m.addColorStop(0, c[0]); m.addColorStop(0.55, c[1]); m.addColorStop(1, c[2]);
  const arc = (i, a, b) => { const cx = x + w / 2 + (i - 1.5) * d; for (const [s, l] of [[edge, lw * 1.5], [m, lw]]) { g.beginPath(); g.arc(cx, cy, R, a, b); g.strokeStyle = s; g.lineWidth = l; g.stroke(); } };
  g.save(); g.lineCap = 'butt'; for (let i = 0; i < 4; i++) arc(i, 0, Math.PI * 2); for (let i = 0; i < 3; i++) arc(i, -1.05, -0.4); g.restore();   // 后画的环压住前一个，再补一段上弧，做出相扣
}
function rs6(g, x, y, w, h) {   // 红色斜菱形 + RS 6
  g.save(); g.translate(x, y); g.fillStyle = '#d8101c'; g.fill(new Path2D(`M${h * 0.42} ${h * 0.12}H${h * 0.98}L${h * 0.68} ${h * 0.88}H${h * 0.12}Z`)); text(g, 'RS 6', h * 0.86, 0, w - h * 0.9, h, { color: '#eef1f4', slant: 0.3, weight: 0.24, gap: 0.3 }); g.restore();
}
function nio(g, x, y, w, h, { fg = '#f1f3f5', edge = '#14171a', bg } = {}) {   // 上半一道拱（天空），下半一条伸向远方的路（手画简化）
  const arch = new Path2D('M5 51Q8 7 50 7Q92 7 95 51Q76 47 66 40Q58 31 50 31Q42 31 34 40Q24 47 5 51Z'), road = new Path2D('M50 41L58 50Q70 58 95 62Q90 82 73 93L57 69Q50 62 43 69L27 93Q10 82 5 62Q30 58 42 50Z');
  g.save(); g.translate(x, y); g.scale(w / 100, h / 100); if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(50, 50, 50, 0, 7); g.fill(); g.translate(14, 14); g.scale(0.72, 0.72); }
  const m = g.createLinearGradient(0, 0, 0, 100); m.addColorStop(0, fg); m.addColorStop(0.5, '#b4bac1'); m.addColorStop(1, fg); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = edge; g.fillStyle = m; for (const p of [arch, road]) { g.stroke(p); g.fill(p); } g.restore();
}
const SPEEDMARK = 'M0 66Q34 14 100 8Q116 42 74 96Q84 58 60 50Q34 44 0 66Z';
function mclaren(g, x, y, w, h, { fg = '#e4e7eb', mark = fg, bg } = {}) {   // 字标 + 右上角的飞梭；手画示意
  g.save(); if (bg) { g.fillStyle = bg; g.fillRect(x, y, w, h); } const k = Math.min((w * 0.9) / 560, (h * 0.86) / 124); g.translate(x + w / 2 - 280 * k, y + h / 2 - 56 * k); g.scale(k, k); g.save(); g.transform(1, 0, -0.16, 1, 16, 0);
  g.strokeStyle = fg; g.lineWidth = 17; g.lineJoin = 'round'; g.stroke(new Path2D('M0 108V12L40 72L80 12V108M156 46H122Q108 46 108 60V94Q108 108 122 108H156M182 12V108H236M260 46H290Q306 46 306 62V108H272Q256 108 256 92Q256 78 272 78H306M334 108V46H372M396 78H444V62Q444 46 430 46H410Q396 46 396 60V94Q396 108 410 108H442M472 108V46H506Q520 46 520 60V108')); g.restore();
  g.translate(520, -8); g.scale(0.56, 0.44); g.fillStyle = mark; g.fill(new Path2D(SPEEDMARK)); g.restore();
}
function speedmark(g, x, y, w, h) {   // 轮心盖：深色圆底 + 飞梭
  g.save(); g.translate(x, y); g.scale(w / 100, h / 100); g.fillStyle = '#c9cdd2'; g.beginPath(); g.arc(50, 50, 49, 0, 7); g.fill(); g.fillStyle = '#121316'; g.beginPath(); g.arc(50, 50, 44, 0, 7); g.fill();
  g.translate(20, 22); g.scale(0.58, 0.56); g.fillStyle = '#eef1f4'; g.fill(new Path2D(SPEEDMARK)); g.restore();
}
const SH = { shadowColor: 'rgba(8,10,12,.95)', shadowBlur: 5, shadowOffsetX: 4, shadowOffsetY: 5 };   // 镀铬字压在浅色漆面上时的暗边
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
  mc750s: { hood: (g, ...r) => mclaren(g, ...r, { bg: '#141518' }), tail: (g, ...r) => mclaren(g, ...r, { fg: '#17181b' }), side: word('750S', { color: '#17181b', weight: 0.17, slant: 0.12 }) },
  revuelto: { hood: toro, tail: word('LAMBORGHINI', { color: '#f4f6f8', slant: 0.28, weight: 0.18, gap: 0.3 }), side: word('REVUELTO', { color: '#aeb4bb', slant: 0.3, weight: 0.15, gap: 0.4 }) },
  sf90: { nose: (...a) => cavallo(...a), side: (g, ...r) => cavallo(g, ...r, { shield: true }), horse: (g, ...r) => cavallo(g, ...r, { bg: null, stripe: false, fg: '#eef1f4' }), script: ferrariScript },
  lynk07gt: { hood: lynk, tail: (g, ...r) => { g.save(); Object.assign(g, SH); text(g, 'LƴNƙ&ƈƆ', ...r, { color: '#f4f6f8', gap: 0.62, weight: 0.24 }); g.restore(); }, tailL: [(g, ...r) => { g.save(); Object.assign(g, SH); text(g, '领克', ...r, { color: '#f4f6f8', weight: 0.14, gap: 0.24 }); g.restore(); }, (g, x, y, w, h) => { g.save(); Object.assign(g, SH); text(g, '07', x, y, w * 0.46, h, { color: CHROME, weight: 0.27, gap: 0.42 }); text(g, 'GT', x + w * 0.42, y + h * 0.04, w * 0.58, h * 0.62, { color: CHROME, weight: 0.26, gap: 0.34, slant: 0.45 }); g.restore(); }] },
  et5t: { hood: nio, tail: nio, tailL: [(g, x, y, w, h) => { text(g, '蔚来', x, y, w * 0.8, h * 0.44, { color: CHROME, weight: 0.13, gap: 0.3 }); text(g, 'eT5', x, y + h * 0.46, w, h * 0.54, { color: CHROME, weight: 0.15, gap: 0.34 }); }, () => {}] },
  rs6: { rings: (...a) => rings(...a), ringsR: (...a) => rings(...a, { c: ['#4a4f56', '#17191c', '#2b2f34'], edge: '#0a0b0c' }), rs: [rs6, () => {}], tail: [rs6, () => {}] },
};
const CAPS = { lynk07gt: lynk, et5t: (g, ...r) => nio(g, ...r, { bg: '#15171a' }), mc750s: speedmark, revuelto: toro, su7: SETS.su7.hood, ultra: SETS.ultra.hood, yu7gt: SETS.yu7gt.hood, lynk03: lynk, sf90: (g, ...r) => cavallo(g, ...r, { stripe: false }), rs6: rings };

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
