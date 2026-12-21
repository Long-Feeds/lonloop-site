// 星陨峡谷 · Starfall Rift — static data: map geometry, items, hero stat blocks.
// An original MOBA. Every name, hero and drawing here is made for this game.
'use strict';
window.SR = window.SR || {};
(function (SR) {
  const S = 1.25; // design space is 4000×4000, the world is 5000×5000
  const P = (x, y) => ({ x: x * S, y: y * S });
  const T = (p) => ({ x: p.y, y: p.x }); // transpose: blue side <-> red side
  SR.P = P; SR.T = T;
  SR.MAP = 4000 * S;
  SR.BLUE = 0; SR.RED = 1; SR.NEUTRAL = 2;
  SR.TEAM_COLOR = ['#3f8cff', '#ff4d5e', '#c9a14a'];
  SR.TEAM_NAME = ['蓝方', '红方'];

  // Lanes, listed from the blue base to the red base. Each lane is its own
  // transpose, so the red team walks the same polyline reversed.
  SR.LANES = {
    top: [P(600, 3200), P(440, 2400), P(440, 800), P(800, 440), P(2400, 440), P(3200, 600)],
    mid: [P(720, 3280), P(2000, 2000), P(3280, 720)],
    bot: [P(800, 3400), P(1600, 3560), P(3200, 3560), P(3560, 3200), P(3560, 1600), P(3400, 800)],
  };
  SR.LANE_KEYS = ['top', 'mid', 'bot'];
  SR.LANE_WIDTH = 150 * S;

  SR.FOUNTAIN = [P(230, 3770), T(P(230, 3770))];
  SR.CRYSTAL = [P(520, 3480), T(P(520, 3480))];

  // Tower layout for blue; red mirrors it. tier: 1 outer, 2 inner, 3 base.
  const towersBlue = [
    { lane: 'top', tier: 1, ...P(440, 1550) },
    { lane: 'top', tier: 2, ...P(470, 2550) },
    { lane: 'mid', tier: 1, ...P(1550, 2450) },
    { lane: 'mid', tier: 2, ...P(1150, 2850) },
    { lane: 'bot', tier: 1, ...P(2450, 3560) },
    { lane: 'bot', tier: 2, ...P(1550, 3550) },
    { lane: 'base', tier: 3, ...P(820, 3180) },
  ];
  SR.TOWERS = [towersBlue, towersBlue.map((t) => ({ ...t, ...T(t) }))];

  // Jungle camps. side: which half they sit in (0 blue, 1 red).
  const campsBlue = [
    { type: 'buffBlue', ...P(860, 2080) },
    { type: 'wolf', ...P(1220, 1740) },
    { type: 'buffRed', ...P(1950, 3060) },
    { type: 'wolf', ...P(2560, 3150) },
  ];
  SR.CAMPS = [
    ...campsBlue.map((c) => ({ ...c, side: 0 })),
    ...campsBlue.map((c) => ({ ...c, ...T(c), side: 1 })),
    { type: 'dragon', ...P(1230, 1230), side: -1 },
    { type: 'golem', ...P(2770, 2770), side: -1 },
  ];

  const bushBlue = [P(650, 1900), P(1720, 2140), P(1150, 3300), P(1560, 1880), P(2380, 2760), P(960, 2480), P(2050, 3330)];
  SR.BUSHES = [...bushBlue, ...bushBlue.map(T)].map((p, i) => ({ ...p, r: 95 * S, id: i }));

  // Seeded RNG so every visitor gets the same map.
  SR.rng = function (seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    let t = ((px - ax) * dx + (py - ay) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    const x = ax + dx * t, y = ay + dy * t;
    return Math.hypot(px - x, py - y);
  }
  SR.segDist = segDist;
  SR.laneDist = function (x, y) {
    let best = 1e9;
    for (const k of SR.LANE_KEYS) {
      const L = SR.LANES[k];
      for (let i = 0; i < L.length - 1; i++) best = Math.min(best, segDist(x, y, L[i].x, L[i].y, L[i + 1].x, L[i + 1].y));
    }
    return best;
  };
  SR.riverDist = (x, y) => Math.abs(x - y) / Math.SQRT2;

  // Obstacles: trees and rocks scattered in the jungle, generated on the blue
  // half and mirrored, kept clear of lanes, river, camps, bushes and bases.
  (function genObstacles() {
    const rnd = SR.rng(20261221);
    const out = [];
    const ok = (x, y, r) => {
      if (x < 160 + r || y < 160 + r || x > SR.MAP - 160 - r || y > SR.MAP - 160 - r) return false;
      if (y < x + r + 60) return false; // blue half only (below the y=x diagonal)
      if (SR.laneDist(x, y) < SR.LANE_WIDTH / 2 + r + 70) return false;
      if (SR.riverDist(x, y) < 230 + r) return false;
      for (const c of SR.CAMPS) if (Math.hypot(c.x - x, c.y - y) < r + 260) return false;
      for (const b of SR.BUSHES) if (Math.hypot(b.x - x, b.y - y) < r + b.r + 40) return false;
      for (const f of SR.FOUNTAIN) if (Math.hypot(f.x - x, f.y - y) < 1150) return false;
      for (const o of out) if (Math.hypot(o.x - x, o.y - y) < o.r + r + 110) return false;
      return true;
    };
    for (let tries = 0; tries < 4000 && out.length < 46; tries++) {
      const x = rnd() * SR.MAP, y = rnd() * SR.MAP;
      const r = 55 + rnd() * 75;
      if (ok(x, y, r)) out.push({ x, y, r, kind: rnd() < 0.72 ? 'tree' : 'rock', seed: rnd() });
    }
    SR.OBSTACLES = [...out, ...out.map((o) => ({ ...o, x: o.y, y: o.x, seed: (o.seed * 7.13) % 1 }))];
  })();

  // ---------- items ----------
  SR.ITEMS = {
    boots: { name: '疾行之靴', price: 400, ms: 45, desc: '+45 移速', glyph: '靴', c: '#6fbf73' },
    blade: { name: '锋钢长剑', price: 700, atk: 40, desc: '+40 攻击', glyph: '剑', c: '#e0a35c' },
    bow: { name: '疾风短弓', price: 700, as: 0.25, desc: '+25% 攻速', glyph: '弓', c: '#d6c35a' },
    vest: { name: '守心铠', price: 700, armor: 100, desc: '+100 护甲', glyph: '铠', c: '#8aa2b8' },
    gem: { name: '生命宝石', price: 700, hp: 650, desc: '+650 生命', glyph: '石', c: '#e05a6d' },
    tome: { name: '星辉法典', price: 1900, atk: 110, cdr: 0.1, desc: '+110 攻击 · +10% 冷却缩减', glyph: '典', c: '#a77cff' },
    edge: { name: '裂空战刃', price: 2100, atk: 110, crit: 0.2, desc: '+110 攻击 · +20% 暴击', glyph: '刃', c: '#ff8a4a' },
    shadowbow: { name: '逐影疾弓', price: 1900, as: 0.35, crit: 0.15, ms: 20, desc: '+35% 攻速 · +15% 暴击 · +20 移速', glyph: '影', c: '#f2d14b' },
    plate: { name: '磐石重铠', price: 1800, hp: 1200, armor: 90, desc: '+1200 生命 · +90 护甲', glyph: '磐', c: '#9aa7b5' },
    scythe: { name: '血契之镰', price: 1800, atk: 70, ls: 0.15, desc: '+70 攻击 · +15% 吸血', glyph: '镰', c: '#d9405a' },
    frost: { name: '寒霜之心', price: 2000, hp: 900, armor: 80, cdr: 0.1, desc: '+900 生命 · +80 护甲 · +10% 冷却缩减', glyph: '霜', c: '#7fd3ff' },
    aegis: { name: '不灭之盾', price: 2300, hp: 1400, armor: 60, regen: 0.01, desc: '+1400 生命 · +60 护甲 · 每秒回复 1% 生命', glyph: '盾', c: '#ffd36e' },
    staff: { name: '灵枢权杖', price: 2100, atk: 140, hp: 400, desc: '+140 攻击 · +400 生命', glyph: '杖', c: '#ff6ad5' },
    bell: { name: '翠语之铃', price: 1600, hp: 500, cdr: 0.15, heal: 0.25, desc: '+500 生命 · +15% 冷却缩减 · 治疗与护盾 +25%', glyph: '铃', c: '#5be0a0' },
  };
  SR.MAX_ITEMS = 6;

  // ---------- heroes ----------
  // Base stats at level 1 plus per-level growth (G). Skills live in heroes.js.
  SR.HEROES = {
    lingfeng: {
      name: '凌风', title: '踏雪剑客', role: '刺客', difficulty: 3,
      color: '#3dd6c6', dark: '#127a70', light: '#d8fff9', weapon: 'sword',
      hp: 2900, hpG: 210, atk: 178, atkG: 13, armor: 85, armorG: 7, as: 1.0, range: 150, speed: 375, crit: 0.15,
      build: ['boots', 'blade', 'edge', 'scythe', 'shadowbow', 'plate'],
      blurb: '高机动的近战刺客。突进、旋斩、再从天而降补上致命一剑。',
    },
    chiyan: {
      name: '赤焰', title: '流火术士', role: '法师', difficulty: 2, magic: true,
      color: '#ff7a3d', dark: '#a8331a', light: '#ffe2c4', weapon: 'staff',
      hp: 2600, hpG: 180, atk: 165, atkG: 14, armor: 70, armorG: 6, as: 0.85, range: 560, speed: 355,
      build: ['boots', 'tome', 'staff', 'frost', 'edge', 'aegis'],
      blurb: '远程法术爆发。火球开路，炎环控场，大招召下一片流星。',
    },
    mingdi: {
      name: '鸣镝', title: '逐日射手', role: '射手', difficulty: 2,
      color: '#ffc93d', dark: '#9a6a10', light: '#fff3c9', weapon: 'bow',
      hp: 2650, hpG: 185, atk: 172, atkG: 14, armor: 70, armorG: 6, as: 1.1, range: 620, speed: 360,
      build: ['boots', 'bow', 'shadowbow', 'edge', 'scythe', 'plate'],
      blurb: '后期核心输出。穿云一箭破阵，疾影步拉开距离，箭雨封锁战场。',
    },
    panyue: {
      name: '磐岳', title: '镇山石卫', role: '坦克', difficulty: 1,
      color: '#c08a5a', dark: '#6b4527', light: '#f3dcc4', weapon: 'hammer',
      hp: 3600, hpG: 260, atk: 160, atkG: 10, armor: 110, armorG: 9, as: 0.85, range: 165, speed: 360,
      build: ['boots', 'plate', 'frost', 'aegis', 'gem', 'vest'],
      blurb: '最硬的前排。冲锋撞晕、岩甲护体，山崩一跃掀翻整支队伍。',
    },
    qingluo: {
      name: '青萝', title: '春藤巫女', role: '辅助', difficulty: 1, magic: true,
      color: '#6fe07a', dark: '#2a7a34', light: '#e6ffe0', weapon: 'vine',
      hp: 2750, hpG: 195, atk: 150, atkG: 11, armor: 80, armorG: 7, as: 0.9, range: 520, speed: 360,
      build: ['boots', 'bell', 'frost', 'aegis', 'plate', 'tome'],
      blurb: '治疗与控制兼备。藤蔓定身、春泉回复，大招给全队套上护盾。',
    },
    liefeng: {
      name: '烈锋', title: '断岳狂战', role: '战士', difficulty: 2,
      color: '#e8563a', dark: '#8a2414', light: '#ffd8c8', weapon: 'axe',
      hp: 3250, hpG: 235, atk: 176, atkG: 13, armor: 95, armorG: 8, as: 0.95, range: 165, speed: 365,
      build: ['boots', 'scythe', 'plate', 'frost', 'edge', 'aegis'],
      blurb: '越战越勇的上路战士。横扫减速，战意吸血，千军破砸进人堆。',
    },
  };
  SR.HERO_ORDER = ['lingfeng', 'chiyan', 'mingdi', 'panyue', 'qingluo', 'liefeng'];
  SR.ROLE_PREFS = {
    top: ['liefeng', 'panyue'],
    jungle: ['lingfeng', 'liefeng'],
    mid: ['chiyan'],
    bot: ['mingdi'],
    support: ['qingluo', 'panyue'],
  };
  SR.PRIMARY_ROLE = { lingfeng: 'jungle', chiyan: 'mid', mingdi: 'bot', panyue: 'support', qingluo: 'support', liefeng: 'top' };
  SR.ROLE_LANE = { top: 'top', jungle: 'jungle', mid: 'mid', bot: 'bot', support: 'bot' };
  SR.ROLE_NAME = { top: '对抗路', jungle: '打野', mid: '中路', bot: '发育路', support: '游走' };

  SR.BOT_NAMES = ['云深不知处', '夜航船', '橘子汽水', '北极星', '山海旅人', '一只咸鱼', '风起时', '小满', '白鹭', '青团', '星河漫步', '临渊'];

  SR.xpForLevel = (L) => 160 + L * 110; // xp needed to go from L to L+1
  SR.MAX_LEVEL = 15;
})(window.SR);
