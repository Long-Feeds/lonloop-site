// 落日狂飙 — 车型数据与低多边形车模
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeos } from './world.js?v=fbac7599';
import { buildModelCar } from './carmodel.js?v=fbac7599';

// 没有原厂色卡的原创车用这一组
export const COMMON_PAINTS = [['天空蓝', 0x3fb4ff], ['日落橙', 0xe0592a], ['赛道红', 0xd8262e], ['柠檬黄', 0xf6c83b], ['森林绿', 0x0d5a3a], ['霞光紫', 0x6b4f86], ['珍珠白', 0xf0f1f1], ['曜石黑', 0x0a0b0e]];
export const paintsOf = (key) => CARS[key].paints || COMMON_PAINTS;
// sim（真实手感用，单位质量）：pw 轮上功率 W/kg，a0 起步加速度上限，mu 横向附着系数，wf 前轴重量占比，drv 前轴动力占比，br 最大制动，df 下压力系数，soft 悬架软硬
// top: m/s, accel: m/s², grip: lateral grip, turn: max yaw rad/s at low speed, offroad: 0..1 (1 = no penalty)
export const CARS = {
  // ---- 真实车型（按公开尺寸与照片建模，非官方）----
  lynk03: {
    key: 'lynk03', model: 'lynk03', real: true, name: '领克 03+', en: 'LYNK & CO 03+', type: '性能轿车 · 燃油', color: 0xb7d400, plate: '03+',
    top: 68, accel: 11.8, grip: 10.0, turn: 2.0, drift: 1.05, offroad: 0.55, mass: 1.1, turbo: true, engine: 1.0,
    sim: { pw: 98, a0: 6.4, mu: 1.03, wf: 0.6, drv: 1, br: 11.2, soft: 1, gears: [13.5, 22.5, 32.5, 44, 57, 70], shift: 0.16 },
    desc: '2.0T 涡轮四缸，265 马力。车身轻、反应快，开局就能开。', info: '265 马力 · 0-100 km/h 5.7 秒 · 轴距 2730 mm',
    paints: [['炫光黄绿', 0xb7d400], ['水泥灰', 0x8d9296], ['赛道蓝', 0x0a8fe0], ['曜黑', 0x0b0c0f], ['冰川白', 0xeff1f2]],
    L: 4.68, W: 1.84, wheelR: 0.335, wheelX: 1.365, track: 0.8, ride: 0,
  },
  su7: {
    key: 'su7', model: 'su7', real: true, ev: true, name: '小米 SU7', en: 'XIAOMI SU7', type: '纯电轿跑', color: 0x21a5c4, plate: 'SU7',
    top: 74, accel: 13.8, grip: 9.8, turn: 1.95, drift: 1.0, offroad: 0.45, mass: 1.35,
    sim: { pw: 182, a0: 11.4, mu: 1.05, wf: 0.48, drv: 0.36, br: 11.6, hcg: 0.46, soft: 0.95 },
    desc: '低矮的溜背四门轿跑，电机响应没有延迟，高速很稳。', info: '长 4997 mm · 轴距 3000 mm · 纯电四驱',
    paints: [['海湾蓝', 0x21a5c4], ['橄榄绿', 0x6d7458], ['雅灰', 0x6b7078], ['霞光紫', 0x6b4f86], ['熔岩橙', 0xe2561b], ['珍珠白', 0xf0f1f1], ['曜石黑', 0x0a0b0e]],
    L: 5.0, W: 1.96, wheelR: 0.357, wheelX: 1.5, track: 0.85, ride: 0,
  },
  yu7gt: {
    key: 'yu7gt', model: 'yu7gt', real: true, ev: true, name: '小米 YU7 GT', en: 'XIAOMI YU7 GT', type: '纯电高性能 SUV', color: 0x7d0614, plate: 'YU7 GT',
    top: 83, accel: 15.6, grip: 10.3, turn: 1.85, drift: 1.0, offroad: 0.72, mass: 1.65,
    sim: { pw: 222, a0: 10.9, mu: 1.1, wf: 0.48, drv: 0.36, br: 11.8, hcg: 0.55, soft: 1.1 },
    desc: '1003 马力的溜背 SUV，车重大、不怕撞，下了公路也跑得动。', info: '1003 马力 · 0-100 km/h 2.92 秒 · 极速 300 km/h',
    paints: [['车厘子红', 0x7d0614], ['钛金属', 0x8f8b84], ['竞速绿', 0x0d5a3a], ['火山灰', 0x4a4d52], ['珍珠白', 0xf0f1f1], ['曜石黑', 0x0a0b0e]],
    L: 5.0, W: 2.0, wheelR: 0.372, wheelX: 1.5, track: 0.86, ride: 0,
  },
  gt3rs: {
    key: 'gt3rs', model: 'gt3rs', real: true, name: '保时捷 911 GT3 RS', en: 'PORSCHE 911 GT3 RS (992)', type: '赛道跑车 · 自吸', color: 0xf1f3f4, plate: 'GT3 RS',
    top: 82, accel: 15.2, grip: 13.0, turn: 2.15, drift: 0.95, offroad: 0.35, mass: 1.0, engine: 1.45,
    sim: { pw: 196, a0: 11.4, mu: 1.3, wf: 0.39, drv: 0, br: 13.6, hcg: 0.44, df: 0.0009, cd: 0.00034, soft: 0.5, gears: [22.5, 34, 46, 58.5, 71, 84], shift: 0.06 },
    desc: '4.0 升水平对置六缸，能拉到 9000 转。下压力大，全场弯道最快。', info: '525 马力 · 0-100 km/h 3.2 秒 · 极速 296 km/h',
    paints: [['白', 0xf1f3f4], ['巨蟒绿', 0x1fae2e], ['鲨鱼蓝', 0x1174c4], ['守卫红', 0xc4121a], ['竞速黄', 0xf2c200], ['白垩灰', 0xb4b3ab]],
    L: 4.57, W: 1.9, wheelR: 0.36, wheelX: 1.23, track: 0.81, ride: 0,
  },
  ultra: {
    key: 'ultra', model: 'ultra', real: true, ev: true, name: '小米 SU7 Ultra', en: 'XIAOMI SU7 ULTRA', type: '纯电性能旗舰', color: 0xffc400, plate: 'ULTRA',
    top: 97, accel: 19, grip: 11.6, turn: 1.95, drift: 0.95, offroad: 0.35, mass: 1.35,
    sim: { pw: 405, a0: 15.6, mu: 1.32, wf: 0.47, drv: 0.33, br: 12.9, hcg: 0.45, df: 0.00025, cd: 0.00026, soft: 0.65 },
    desc: '三电机 1548 马力，岛上最快的车。直线没有对手，弯前记得早点刹车。', info: '1548 马力 · 0-100 km/h 1.98 秒（不含起步）· 极速 350 km/h',
    paints: [['闪电黄', 0xffc400], ['曜石黑', 0x0a0b0e], ['太空银', 0xa9adb2], ['竞速绿', 0x0d5a3a], ['珍珠白', 0xf0f1f1]],
    L: 5.05, W: 1.97, wheelR: 0.357, wheelX: 1.5, track: 0.85, ride: 0,
  },
  u9: {
    key: 'u9', model: 'u9', real: true, ev: true, name: '仰望 U9', en: 'YANGWANG U9', type: '纯电超跑', color: 0xf2b705, plate: 'U9',
    top: 86, accel: 17.6, grip: 12.2, turn: 2.0, drift: 0.95, offroad: 0.35, mass: 1.3,
    sim: { pw: 345, a0: 14.4, mu: 1.28, wf: 0.47, drv: 0.42, br: 13, hcg: 0.42, df: 0.0003, cd: 0.00028, soft: 0.6 },
    desc: '四个电机各管一个轮子，剪刀门、贯穿大尾翼，过弯和加速都是岛上第一梯队。', info: '约 1300 马力 · 0-100 km/h 2.36 秒 · 极速 309 km/h',
    paints: [['日曜金', 0xf2b705], ['曜石黑', 0x0a0b0e], ['冰川白', 0xeef0f2], ['深空紫', 0x3d2b63], ['赛道红', 0xb3121d], ['银灰', 0x9ba0a6]],
    L: 4.97, W: 2.03, wheelR: 0.36, wheelX: 1.45, track: 0.86, ride: 0,
  },
  zeekr001: {
    key: 'zeekr001', model: 'zeekr001', real: true, ev: true, name: '极氪 001 FR', en: 'ZEEKR 001 FR', type: '纯电猎装车', color: 0xe8571c, plate: '001 FR',
    top: 78, accel: 18, grip: 11.2, turn: 1.9, drift: 1.0, offroad: 0.45, mass: 1.45,
    sim: { pw: 330, a0: 14.8, mu: 1.2, wf: 0.49, drv: 0.4, br: 12.4, hcg: 0.48, soft: 0.8 },
    desc: '五米长的猎装车，四电机起步凶猛，能装能跑。', info: '1265 马力 · 0-100 km/h 2.02 秒（不含起步）· 极速 280 km/h',
    paints: [['日落橙', 0xe8571c], ['极昼白', 0xeff1f2], ['极夜黑', 0x0b0c0f], ['水泥灰', 0x7f858a], ['竞速蓝', 0x1763c7], ['松林绿', 0x24483b]],
    L: 5.02, W: 2.0, wheelR: 0.372, wheelX: 1.5025, track: 0.86, ride: 0,
  },
  tank300: {
    key: 'tank300', model: 'tank300', real: true, name: '坦克 300', en: 'TANK 300', type: '硬派越野 · 燃油', color: 0xd9601a, plate: 'TANK',
    top: 49, accel: 9.6, grip: 8.6, turn: 1.75, drift: 1.0, offroad: 1.0, mass: 1.75, turbo: true,
    sim: { pw: 68, a0: 5.6, mu: 0.88, wf: 0.54, drv: 0.45, br: 9.6, hcg: 0.78, soft: 1.6, gears: [9, 15.5, 23, 31, 40, 50], shift: 0.2 },
    desc: '方盒子硬派越野，非承载车身、四驱，盐滩和土路才是它的主场。', info: '2.0T · 227 马力 · 轴距 2750 mm',
    paints: [['沙漠橙', 0xd9601a], ['丛林绿', 0x4a5a3c], ['石墨灰', 0x5b6066], ['雪域白', 0xeceeef], ['曜黑', 0x0c0d10], ['沙丘黄', 0xc6a873]],
    L: 4.76, W: 1.93, wheelR: 0.39, wheelX: 1.375, track: 0.8, ride: 0,
  },
  hongguang: {
    key: 'hongguang', model: 'hongguang', real: true, name: '五菱宏光 S', en: 'WULING HONGGUANG S', type: '山道神车 · 后驱', color: 0xc9ced3, plate: '秋名山',
    top: 57, accel: 11, grip: 9.2, turn: 2.05, drift: 1.35, offroad: 0.6, mass: 0.95,
    sim: { pw: 112, a0: 6.6, mu: 0.98, wf: 0.52, drv: 0, br: 10.6, hcg: 0.62, soft: 1.3, gears: [11, 18.5, 27, 36, 46, 58], shift: 0.15 },
    desc: '传说中的山道神车：前置后驱、车身轻，尾巴一甩就出来。岛上这台换了大马力发动机。', info: '1.5L · 99 马力 · 前置后驱 · 1230 kg',
    paints: [['星际银', 0xc9ced3], ['珍珠白', 0xf0f1f1], ['波尔多红', 0x7a1220], ['香槟金', 0xb79f78], ['深海蓝', 0x1d3f6e], ['曜黑', 0x0b0c0f]],
    L: 4.42, W: 1.69, wheelR: 0.3, wheelX: 1.36, track: 0.72, ride: 0,
  },
  // ---- 原创车型 ----
  lark: {
    key: 'lark', name: '云雀 S', en: 'LARK S', type: '小钢炮掀背', color: 0x3fb4ff,
    top: 54, accel: 10.5, grip: 9.5, turn: 2.0, drift: 1.0, offroad: 0.6, mass: 1.0,
    sim: { pw: 82, a0: 5.6, mu: 0.95, wf: 0.62, drv: 1, br: 10.5, soft: 1.2 },
    desc: '轻巧灵活的入门车，弯道里很好控制，适合熟悉岛上的路。',
    L: 4.0, W: 1.8, wheelR: 0.34, wheelX: 1.28, track: 0.8, ride: 0,
    body: [[-2.0, 0.3], [2.0, 0.3], [2.08, 0.62], [1.92, 0.84], [0.78, 0.96], [-1.95, 1.0], [-2.06, 0.7]],
    cabin: [[0.82, 0.95], [0.02, 1.47], [-1.62, 1.49], [-1.98, 0.99]], cabinW: 0.86,
  },
  bison: {
    key: 'bison', name: '野牛 4x4', en: 'BISON 4X4', type: '越野皮卡', color: 0xe0592a,
    top: 48, accel: 9.8, grip: 8.5, turn: 1.7, drift: 1.0, offroad: 1.0, mass: 1.6,
    sim: { pw: 80, a0: 6.2, mu: 0.86, wf: 0.54, drv: 0.45, br: 9.4, hcg: 0.8, soft: 1.7 },
    desc: '底盘高、轮胎大，离开公路也不怎么掉速，飞坡落地很稳。',
    L: 5.0, W: 2.05, wheelR: 0.52, wheelX: 1.62, track: 0.95, ride: 0.28,
    body: [[-2.5, 0.55], [2.5, 0.55], [2.58, 1.02], [2.38, 1.32], [1.0, 1.4], [-2.48, 1.4], [-2.56, 1.0]],
    cabin: [[1.02, 1.38], [0.42, 2.08], [-0.92, 2.1], [-1.02, 1.38]], cabinW: 0.9, rollbar: true,
  },
  falcon: {
    key: 'falcon', name: '赤隼 V8', en: 'FALCON V8', type: '肌肉车', color: 0xd8262e,
    top: 66, accel: 12.5, grip: 7.6, turn: 1.75, drift: 1.35, offroad: 0.55, mass: 1.3,
    sim: { pw: 150, a0: 8.4, mu: 0.95, wf: 0.54, drv: 0, br: 10.8, soft: 1.3 },
    desc: '大排量 V8，直线加速凶猛，尾巴很容易甩出来，漂移专家。',
    L: 4.8, W: 1.96, wheelR: 0.37, wheelX: 1.5, track: 0.86, ride: 0,
    body: [[-2.4, 0.28], [2.4, 0.28], [2.46, 0.68], [2.3, 0.86], [0.72, 0.93], [-2.35, 0.96], [-2.46, 0.68]],
    cabin: [[0.6, 0.92], [-0.18, 1.33], [-1.22, 1.33], [-1.92, 0.95]], cabinW: 0.84, scoop: true, spoiler: 'lip',
  },
  aurora: {
    key: 'aurora', name: '极光 R', en: 'AURORA R', type: '中置超跑', color: 0xf6c83b,
    top: 82, accel: 15, grip: 11.5, turn: 1.9, drift: 0.9, offroad: 0.4, mass: 1.1,
    sim: { pw: 215, a0: 11.2, mu: 1.2, wf: 0.42, drv: 0.2, br: 12.8, hcg: 0.42, df: 0.0004, soft: 0.6 },
    desc: '中置后驱，极速接近 300 km/h，过弯贴地，但别开进沙地。',
    L: 4.6, W: 2.0, wheelR: 0.36, wheelX: 1.45, track: 0.9, ride: -0.04,
    body: [[-2.3, 0.22], [2.3, 0.22], [2.4, 0.44], [1.6, 0.66], [0.8, 0.76], [-2.2, 0.86], [-2.36, 0.55]],
    cabin: [[0.92, 0.74], [0.05, 1.14], [-0.92, 1.14], [-1.92, 0.84]], cabinW: 0.78, spoiler: 'wing',
  },
};
// 警车：虚构涂装，不对应任何真实机构
export const POLICE = {
  key: 'police', model: 'police', police: true, name: '巡逻警车', top: 72, accel: 14, grip: 12, turn: 2.2, drift: 0.95, offroad: 0.85, mass: 1.4, color: 0x0d1016,
  L: 4.68, W: 1.84, wheelR: 0.335, wheelX: 1.365, track: 0.8, ride: 0,
};
export const POLICE_SUV = {
  key: 'policesuv', model: 'policesuv', police: true, suv: true, name: '重型拦截车', top: 72, accel: 13.5, grip: 10.8, turn: 1.95, drift: 0.95, offroad: 0.95, mass: 2.3, color: 0x0d1016,
  L: 5.0, W: 2.0, wheelR: 0.372, wheelX: 1.5, track: 0.86, ride: 0,
};
const SEDAN = { L: 4.5, W: 1.85, wheelR: 0.34, wheelX: 1.4, track: 0.8, ride: 0,
  body: [[-2.25, 0.3], [2.25, 0.3], [2.3, 0.64], [2.12, 0.82], [0.9, 0.9], [-2.2, 0.94], [-2.3, 0.66]],
  cabin: [[0.9, 0.88], [0.22, 1.4], [-1.25, 1.4], [-1.8, 0.93]], cabinW: 0.86 };
const VAN = { L: 4.9, W: 1.95, wheelR: 0.36, wheelX: 1.6, track: 0.84, ride: 0.05,
  body: [[-2.45, 0.32], [2.45, 0.32], [2.5, 0.95], [2.0, 1.1], [1.6, 2.0], [-2.45, 2.05]],
  cabin: [[1.9, 1.15], [1.55, 1.85], [1.3, 1.85], [1.3, 1.15]], cabinW: 0.92 };

function extrude(pts, width, bevel) {
  const s = new THREE.Shape();
  pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 1 });
  g.rotateY(-Math.PI / 2);
  g.translate((width - bevel * 2) / 2, 0, 0);
  return g;
}
const darkMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.7 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x24344a, roughness: 0.12, metalness: 0.3 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.3, metalness: 0.8 });

// full-detail car for player / racers / police
export function buildCar(spec, colorOverride, opts = {}) {
  if (spec.model) return buildModelCar(spec, { color: colorOverride ?? spec.color, lod: spec.police ? 1 : 0, ...opts });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const paint = new THREE.MeshStandardMaterial({ color: colorOverride ?? spec.color, roughness: 0.3, metalness: 0.25 });
  const ride = spec.ride || 0;
  const b = new THREE.Mesh(extrude(spec.body, spec.W, 0.05), paint);
  b.position.y = ride; b.castShadow = true;
  body.add(b);
  // cabin in paint; side windows = shrunk profile, slightly wider; windshield/rear = grown profile, slightly narrower
  const cw = spec.W * spec.cabinW;
  const cx0 = spec.cabin.reduce((a, p) => a + p[0], 0) / spec.cabin.length, cy0 = spec.cabin.reduce((a, p) => a + p[1], 0) / spec.cabin.length;
  const scaleProf = (k, ky) => spec.cabin.map(([x, y]) => [cx0 + (x - cx0) * k, cy0 + (y - cy0) * ky]);
  const cab = new THREE.Mesh(extrude(spec.cabin, cw, 0.03), paint);
  cab.position.y = ride; cab.castShadow = true;
  const sideGlass = new THREE.Mesh(extrude(scaleProf(0.86, 0.72), cw + 0.05, 0), glassMat);
  sideGlass.position.y = ride + 0.03;
  const frontGlass = new THREE.Mesh(extrude(scaleProf(1.1, 1.06), cw - 0.14, 0), glassMat);
  frontGlass.position.y = ride - 0.01;
  body.add(cab, sideGlass, frontGlass);
  // trim: grille, rear diffuser, side skirts
  const fr = Math.max(...spec.body.map((p) => p[0])), bk = Math.min(...spec.body.map((p) => p[0])), by = spec.body[0][1];
  const grille = new THREE.Mesh(new THREE.BoxGeometry(spec.W * 0.42, 0.16, 0.05), darkMat); grille.position.set(0, by + 0.2 + ride, fr + 0.05);
  const diff = new THREE.Mesh(new THREE.BoxGeometry(spec.W * 0.8, 0.14, 0.06), darkMat); diff.position.set(0, by + 0.08 + ride, bk - 0.05);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.03), new THREE.MeshStandardMaterial({ color: 0xf2f0e6, roughness: 0.5 })); plate.position.set(0, by + 0.26 + ride, bk - 0.06);
  body.add(grille, diff, plate);
  for (const sx of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, (fr - bk) * 0.55), darkMat); sk.position.set(sx * (spec.W / 2 + 0.03), by + 0.08 + ride, 0); body.add(sk); }
  // roof panel in paint colour
  const ys = spec.cabin.map((p) => p[1]), top = Math.max(...ys);
  const roofPts = spec.cabin.filter((p) => p[1] > top - 0.05).map((p) => p[0]);
  const rl = Math.max(...roofPts) - Math.min(...roofPts);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(spec.W * spec.cabinW + 0.04, 0.06, rl + 0.1), paint);
  roof.position.set(0, top + ride + 0.02, (Math.max(...roofPts) + Math.min(...roofPts)) / 2);
  body.add(roof);
  if (spec.scoop) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.9), darkMat); s.position.set(0, 0.95, 1.4); body.add(s); }
  if (spec.spoiler === 'lip') { const s = new THREE.Mesh(new THREE.BoxGeometry(spec.W * 0.9, 0.06, 0.32), paint); s.position.set(0, 1.0, -2.25); s.rotation.x = -0.2; body.add(s); }
  if (spec.spoiler === 'wing') {
    const w = new THREE.Mesh(new THREE.BoxGeometry(spec.W * 0.95, 0.05, 0.42), darkMat); w.position.set(0, 1.18, -2.05); w.rotation.x = -0.12;
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.2), darkMat); p1.position.set(-0.6, 0.98, -2.05);
    const p2 = p1.clone(); p2.position.x = 0.6;
    body.add(w, p1, p2);
  }
  if (spec.rollbar) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(spec.W * 0.92, 0.1, 0.1), darkMat); bar.position.set(0, 2.25, 0.2);
    const lights = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2c0, emissiveIntensity: 0.4 }));
    lights.position.set(0, 2.36, 0.25);
    body.add(bar, lights);
  }
  // lights
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1c8, emissiveIntensity: 0.5 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a1a, emissiveIntensity: 0.35 });
  const front = Math.max(...spec.body.map((p) => p[0])) + 0.02, back = Math.min(...spec.body.map((p) => p[0])) - 0.02;
  const hy = spec.body[2][1] - 0.1 + ride;
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.06), headMat); h.position.set(sx * spec.W * 0.33, hy, front); body.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.06), tailMat); t.position.set(sx * spec.W * 0.33, hy + 0.04, back); body.add(t);
  }
  // wheels
  const wheels = [];
  const tire = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, 0.3, 14); tire.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(spec.wheelR * 0.6, spec.wheelR * 0.6, 0.32, 6); rim.rotateZ(Math.PI / 2);
  const tw = spec.W / 2 - 0.12;
  for (const [x, z] of [[-tw, spec.wheelX], [tw, spec.wheelX], [-tw, -spec.wheelX], [tw, -spec.wheelX]]) {
    const steerG = new THREE.Group(); steerG.position.set(x, spec.wheelR, z);
    const spin = new THREE.Group();
    const t = new THREE.Mesh(tire, darkMat); t.castShadow = true;
    const r = new THREE.Mesh(rim, rimMat);
    spin.add(t, r); steerG.add(spin);
    root.add(steerG);
    wheels.push({ steer: steerG, spin });
  }
  root.userData.wheels = wheels;
  root.userData.body = body;
  root.userData.tailMat = tailMat;
  root.userData.headMat = headMat;
  root.userData.paint = paint;
  return root;
}

// cheap traffic car: 3 draw calls
const trafficGeoCache = {};
export function buildTraffic(kind, color) {
  const spec = kind === 'van' ? VAN : SEDAN;
  let geos = trafficGeoCache[kind];
  if (!geos) {
    const body = extrude(spec.body, spec.W, 0.04);
    const cab = extrude(spec.cabin, spec.W * spec.cabinW, 0.03);
    const tire = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, 0.3, 10); tire.rotateZ(Math.PI / 2);
    const tw = spec.W / 2 - 0.12;
    const wheels = [[-tw, spec.wheelX], [tw, spec.wheelX], [-tw, -spec.wheelX], [tw, -spec.wheelX]].map(([x, z]) => tire.clone().translate(x, spec.wheelR, z));
    const front = spec.body[1][0] + 0.03, back = spec.body[0][0] - 0.03, hy = spec.body[2][1] - 0.1;
    const lights = [];
    for (const sx of [-1, 1]) {
      lights.push(new THREE.BoxGeometry(0.4, 0.12, 0.06).translate(sx * spec.W * 0.33, hy, front));
      lights.push(new THREE.BoxGeometry(0.44, 0.12, 0.06).translate(sx * spec.W * 0.33, hy + 0.04, back));
    }
    // non-indexed ExtrudeGeometry -> convert via mergeGeos-compatible path
    geos = trafficGeoCache[kind] = { body, dark: mergeGeos([toIndexed(cab), ...wheels]), lights: mergeGeos(lights) };
  }
  const g = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color });
  const m1 = new THREE.Mesh(geos.body, paint); m1.castShadow = true;
  const m2 = new THREE.Mesh(geos.dark, darkMat);
  const m3 = new THREE.Mesh(geos.lights, trafficLightMat);
  g.add(m1, m2, m3);
  g.userData.radius = spec.L / 2;
  return g;
}
export const trafficLightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe0a0, emissiveIntensity: 0.3 });
function toIndexed(g) {
  if (g.index) return g;
  const n = g.attributes.position.count;
  g.setIndex([...Array(n).keys()]);
  return g;
}
