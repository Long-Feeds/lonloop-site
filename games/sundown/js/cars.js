// 落日狂飙 — 车型数据
import { buildModelCar, addFar } from './carmodel.js?v=fbac7599';

export const paintsOf = (key) => CARS[key].paints;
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
    L: 4.97, W: 2.03, wheelR: 0.36, wheelX: 1.45, track: 0.83, ride: 0,
  },
  zeekr001: {
    key: 'zeekr001', model: 'zeekr001', real: true, ev: true, name: '极氪 001 FR', en: 'ZEEKR 001 FR', type: '纯电猎装车', color: 0xe8571c, plate: '001 FR',
    top: 78, accel: 18, grip: 11.2, turn: 1.9, drift: 1.0, offroad: 0.45, mass: 1.45,
    sim: { pw: 330, a0: 14.8, mu: 1.2, wf: 0.49, drv: 0.4, br: 12.4, hcg: 0.48, soft: 0.8 },
    desc: '五米长的猎装车，四电机起步凶猛，能装能跑。', info: '1265 马力 · 0-100 km/h 2.02 秒（不含起步）· 极速 280 km/h',
    paints: [['日落橙', 0xe8571c], ['极昼白', 0xeff1f2], ['极夜黑', 0x0b0c0f], ['水泥灰', 0x7f858a], ['竞速蓝', 0x1763c7], ['松林绿', 0x24483b]],
    L: 5.018, W: 1.999, wheelR: 0.372, wheelX: 1.5025, track: 0.85, ride: 0,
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
export function buildCar(spec, colorOverride, opts = {}) {
  return buildModelCar(spec, { color: colorOverride ?? spec.color, lod: spec.police ? 1 : 0, ...opts });
}
/** 带远景简模的车：离镜头远时调用 mesh.userData.setFar(true) */
export const buildFarCar = (spec, color, opts) => addFar(buildCar(spec, color, opts), spec, color ?? spec.color);
