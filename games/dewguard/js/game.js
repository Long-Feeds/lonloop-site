/* 露珠庭院 — 游戏核心：状态、规则、渲染、输入 */
'use strict';
(function (DG) {
  const { W, H, COLS, ROWS, TW, TH, BX, BY, BR, PLANTS, BUGS } = DG;
  const Art = DG.art, AU = DG.audio;
  const rowY = DG.rowY, colX = DG.colX;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // UI 布局（逻辑坐标）
  const TRAY = { x: 10, y: 8, dewW: 92, cardW: 74, cardH: 96, gap: 6 };
  const cardX = i => TRAY.x + TRAY.dewW + 8 + i * (TRAY.cardW + TRAY.gap);
  const SHOVEL = { x: 0, y: TRAY.y + 6, w: 80, h: 84 }; // x 在 newGame 里按卡片数计算
  const BTN = { pause: { x: W - 66, y: 14, w: 54, h: 46 }, speed: { x: W - 128, y: 14, w: 54, h: 46 } };

  const G = DG.game = null;
  let game = null;

  function newGame(levelIdx, opts) {
    opts = opts || {};
    const L = levelIdx === 'endless' ? DG.ENDLESS : DG.LEVELS[levelIdx];
    const plants = L.plants || DG.PLANT_ORDER.slice();
    const g = {
      levelIdx, L, plants, t: 0, dew: L.startDew, speed: 1, paused: false, over: null,
      grid: Array.from({ length: ROWS }, () => Array(COLS).fill(null)),
      plantsList: [], bugs: [], shots: [], dews: [], fx: [], texts: [],
      wheels: ROWS > 0 ? Array.from({ length: ROWS }, (_, r) => ({ r, x: BX - 34, state: L.rows.includes(r) ? 'idle' : 'none', spin: 0 })) : [],
      cds: Object.fromEntries(plants.map(p => [p, PLANTS[p].first ? 0 : PLANTS[p].cd * 0.6])),
      sel: null, hover: null, mouse: { x: -99, y: -99 },
      wave: 0, waveT: L.endless ? 14 : (levelIdx === 0 ? 24 : 18), waveSpawned: [], waveHP: 0, waveStart: 0,
      banner: null, skyT: 3, shake: 0, autoCollect: !!opts.autoCollect, bot: !!opts.bot, demo: !!opts.demo,
      killed: 0, reward: null, bg: Art.buildBackground({ dusk: L.dusk, night: L.night }),
      introT: opts.demo ? 0 : 3.2,
    };
    SHOVEL.x = cardX(plants.length) + 10;
    game = g; DG.game = g;
    return g;
  }
  DG.newGame = newGame;

  // ============ 波次生成 ============
  function waveBudget(g, i) {
    const L = g.L;
    if (L.endless) { const base = 1 + i * 0.5 + Math.max(0, i - 20) * 0.3; return (i % 5 === 0) ? base * 2.1 + 1 : base; }
    const base = 1 + (i - 1) * L.scale;
    return L.flags.includes(i) ? base * 2.1 + 1 : base;
  }
  function isFlag(g, i) { return g.L.endless ? i % 5 === 0 : g.L.flags.includes(i); }
  function pickBug(g, budget, i) {
    const pool = Object.entries(g.L.pool).filter(([k]) => BUGS[k].cost <= budget);
    // 早期波次只出低费虫子
    const cap = g.L.endless ? 1 + i * 0.6 : 1 + i * 0.7;
    let list = pool.filter(([k]) => BUGS[k].cost <= cap);
    if (!list.length) list = pool.filter(([k]) => BUGS[k].cost <= 1);
    if (!list.length) return null;
    let tot = list.reduce((s, [, w]) => s + w, 0), r = Math.random() * tot;
    for (const [k, w] of list) { r -= w; if (r <= 0) return k; }
    return list[0][0];
  }
  function spawnWave(g) {
    g.wave++;
    const i = g.wave, flag = isFlag(g, i);
    let budget = waveBudget(g, i);
    const list = [];
    if (flag) list.push('herald');
    while (budget >= 1) { const k = pickBug(g, budget, i); if (!k) break; list.push(k); budget -= BUGS[k].cost; }
    if (!list.length) list.push('tick');
    g.waveSpawned = []; g.waveHP = 0; g.waveStart = g.t;
    list.forEach((k, n) => {
      const delay = flag ? n * 0.35 : n * rand(0.6, 2.2);
      g.fx.push({ kind: 'spawn', t: -delay, bug: k });
    });
    const last = !g.L.endless && i >= g.L.waves;
    if (flag) { g.banner = { text: last ? '最后一波！' : '一大波发条虫正在逼近！', t: 0, dur: 3.2, big: true }; AU.sfx('horn'); }
    else if (i === 1) { AU.sfx('wave'); }
  }
  DG._addBug = (g, type, row, x) => addBug(g, type, row, x);
  function addBug(g, type, row, x) {
    const d = BUGS[type];
    if (row == null) row = g.L.rows[Math.floor(Math.random() * g.L.rows.length)];
    const b = {
      type, row, x: x != null ? x : W + rand(10, 70), y: rowY(row), hp: d.hp, maxHp: d.hp,
      armor: d.armor || 0, armorMax: d.armor || 1, shield: d.shield || 0, shieldMax: d.shield || 1,
      speed: d.speed * rand(0.92, 1.08), t: rand(0, 5), walkT: rand(0, 5), eat: null, biteT: 0, slow: 0, flash: 0, stun: 0,
      spring: type === 'hopper', hopT: 0, hopY: 0, dying: 0, keySpin: rand(0, 6), key: true, crushT: 0, knock: 0,
    };
    g.bugs.push(b); g.waveSpawned.push(b); g.waveHP += d.hp + (d.armor || 0) + (d.shield || 0);
    return b;
  }

  // ============ 植物 ============
  function canPlant(g, type, r, c) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
    if (!g.L.rows.includes(r)) return false;
    return !g.grid[r][c];
  }
  function placePlant(g, type, r, c, free) {
    const d = PLANTS[type];
    if (!free) {
      if (g.dew < d.cost || g.cds[type] > 0 || !canPlant(g, type, r, c)) return false;
      g.dew -= d.cost; g.cds[type] = d.cd;
    }
    const p = { type, r, c, x: colX(c), y: rowY(r), hp: d.hp, maxHp: d.hp, t: rand(0, 3), timer: 0, fire: 0, blink: 0, pop: 0.25, born: g.t };
    if (type === 'dewcup') p.timer = rand(3, 8);
    if (type === 'spine' || type === 'frost') p.timer = 0.3;
    if (type === 'cone') p.timer = 0.6;
    if (type === 'berry') p.fuse = 0.001;
    if (type === 'gust') p.charge = 0.001;
    g.grid[r][c] = p; g.plantsList.push(p);
    AU.sfx('plant');
    for (let i = 0; i < 8; i++) g.fx.push({ kind: 'dirt', x: p.x + rand(-20, 20), y: p.y - 4, vx: rand(-60, 60), vy: rand(-140, -60), t: 0, dur: 0.5 });
    return true;
  }
  DG.placePlant = placePlant;
  function removePlant(g, p) {
    if (g.grid[p.r][p.c] === p) g.grid[p.r][p.c] = null;
    p.dead = true;
    g.plantsList = g.plantsList.filter(q => q !== p);
    g.bugs.forEach(b => { if (b.eat === p) b.eat = null; });
  }
  function bugsInRow(g, r) { return g.bugs.filter(b => b.row === r && !b.dying && b.x < W + 10); }

  function updatePlant(g, p, dt) {
    p.t += dt; p.pop = Math.max(0, p.pop - dt);
    if (p.flash > 0) p.flash -= dt;
    p.blink = (p.t % 4.2) > 4.05;
    if (p.fire > 0) p.fire = Math.max(0, p.fire - dt * 4);
    const ahead = () => bugsInRow(g, p.r).filter(b => b.x > p.x - 20 && b.x < W - 10);
    switch (p.type) {
      case 'dewcup':
        p.timer -= dt; p.glow = clamp(1 - p.timer / 2, 0, 1);
        if (p.timer <= 0) { p.timer = 24; spawnDew(g, p.x + 6, p.y - 60, p.y - rand(4, 20), 25, true); }
        break;
      case 'spine': case 'frost': {
        p.timer -= dt;
        if (p.timer <= 0 && ahead().length) {
          p.timer = 1.45; p.fire = 1;
          if (p.type === 'spine') { g.shots.push({ kind: 'thorn', r: p.r, x: p.x + 22, y: p.y - 46, vx: 430, dmg: 20 }); AU.sfx('shoot'); }
          else { g.shots.push({ kind: 'note', r: p.r, x: p.x + 30, y: p.y - 40, vx: 400, dmg: 20, t: 0 }); AU.sfx('frost'); }
        }
        break;
      }
      case 'cone': {
        p.timer -= dt;
        const tgt = ahead().sort((a, b) => a.x - b.x)[0];
        if (p.timer <= 0 && tgt) {
          p.timer = 2.4; p.fire = 1; p.empty = 0.6;
          const lead = tgt.x - tgt.speed * 0.9 * (tgt.slow > 0 ? 0.5 : 1);
          g.shots.push({ kind: 'cone', r: p.r, sx: p.x, sy: p.y - 76, tx: Math.max(p.x + 30, lead), ty: tgt.y - 40, t: 0, dur: 0.9, target: tgt, dmg: 40, x: p.x, y: p.y - 76 });
          AU.sfx('lob');
        }
        if (p.empty > 0) p.empty -= dt;
        break;
      }
      case 'berry':
        p.fuse += dt;
        if (p.fuse >= 1) { explode(g, p); removePlant(g, p); }
        break;
      case 'gust':
        p.charge += dt * 1.6;
        if (p.charge >= 1) { gustRow(g, p); removePlant(g, p); }
        break;
      case 'pitcher':
        if (p.gulp > 0) {
          p.gulp += dt * 2;
          if (p.gulp >= 0.5 && p.victim) { const v = p.victim; v.gone = true; g.bugs = g.bugs.filter(b => b !== v); g.killed++; p.victim = null; AU.sfx('gulp'); }
          if (p.gulp >= 1) { p.gulp = 0; p.chew = 30; }
        } else if (p.chew > 0) {
          p.chew -= dt; if (p.chew <= 0) p.chew = 0;
          if (Math.random() < dt * 0.8) AU.sfx('chomp');
        } else {
          const v = bugsInRow(g, p.r).filter(b => b.type !== 'dozer' && !b.hopT && b.x > p.x - 20 && b.x < p.x + TW * 1.25).sort((a, b) => a.x - b.x)[0];
          if (v) { p.gulp = 0.001; p.victim = v; v.stun = 9; v.eat = null; }
        }
        break;
    }
  }
  function explode(g, p) {
    AU.sfx('boom'); g.shake = 0.5;
    g.bugs.forEach(b => {
      if (b.dying) return;
      if (Math.abs(b.row - p.r) <= 1 && Math.abs(b.x - p.x) < TW * 1.5 + 10) { damage(g, b, 1800, 'blast'); b.charred = 1; }
    });
    g.fx.push({ kind: 'boom', x: p.x, y: p.y - 30, t: 0, dur: 0.7 });
    for (let i = 0; i < 26; i++) { const a = rand(0, Math.PI * 2), s = rand(120, 380); g.fx.push({ kind: 'spark', x: p.x, y: p.y - 30, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, dur: rand(0.3, 0.7), col: Math.random() < 0.5 ? '#fff36a' : '#c07ae8' }); }
  }
  function gustRow(g, p) {
    AU.sfx('gust');
    g.fx.push({ kind: 'gust', r: p.r, x: p.x, y: p.y - 40, t: 0, dur: 1.0 });
    bugsInRow(g, p.r).forEach(b => {
      if (b.x < p.x - 40) return;
      b.knock = b.type === 'dozer' ? 60 : 170; b.stun = 1.2; b.eat = null;
      if (b.type === 'cap' && b.armor > 0) { dropArmor(g, b, true); b.armor = 0; }
      if (b.type === 'hopper') b.hopT = 0, b.hopY = 0;
    });
    for (let i = 0; i < 30; i++) g.fx.push({ kind: 'fluff', x: p.x + rand(-10, 10), y: p.y - 52 + rand(-14, 14), vx: rand(300, 700), vy: rand(-40, 40), t: 0, dur: rand(0.8, 1.4), rot: rand(0, 6) });
  }
  function dropArmor(g, b, fly) {
    AU.sfx('break');
    g.fx.push({ kind: 'armor', type: b.type, x: b.x - 22, y: b.y - 40, vx: fly ? rand(300, 400) : rand(-40, 40), vy: fly ? -260 : -160, rot: 0, vr: rand(-8, 8), t: 0, dur: 1.2 });
  }

  // ============ 伤害 ============
  function damage(g, b, dmg, kind) {
    if (b.dying || b.gone) return;
    b.flash = 0.1;
    if (kind === 'straight' && b.shield > 0) {
      b.shield -= dmg; AU.sfx('shieldhit');
      if (b.shield <= 0) { b.shield = 0; AU.sfx('break'); g.fx.push({ kind: 'armor', type: 'shield', x: b.x - 40, y: b.y - 30, vx: -60, vy: -200, rot: 0, vr: 5, t: 0, dur: 1.2 }); }
      return;
    }
    if (kind === 'blast' && b.shield > 0) { b.shield = 0; }
    if (b.armor > 0) {
      b.armor -= dmg; AU.sfx('clank');
      if (b.armor <= 0) { const over = -b.armor; b.armor = 0; dropArmor(g, b); b.hp -= over; }
    } else { b.hp -= dmg; AU.sfx('hit'); }
    if (b.hp < b.maxHp * 0.35 && b.key) { b.key = false; g.fx.push({ kind: 'key', x: b.x + 18, y: b.y - 60, vx: rand(40, 120), vy: -220, rot: 0, vr: rand(6, 12), t: 0, dur: 1.1 }); }
    if (b.hp <= 0) killBug(g, b);
  }
  function killBug(g, b) {
    b.dying = 0.001; b.eat = null; g.killed++;
    AU.sfx('bugdie');
    for (let i = 0; i < 7; i++) g.fx.push({ kind: 'gear', x: b.x + rand(-14, 14), y: b.y - 24, vx: rand(-120, 120), vy: rand(-300, -120), rot: 0, vr: rand(-10, 10), t: 0, dur: 0.9, r: rand(3, 6) });
    // 最后一只：掉奖励
    if (!g.L.endless && g.wave >= g.L.waves && g.bugs.every(o => o.dying || o.gone) && !g.fx.some(f => f.kind === 'spawn')) {
      g.reward = { x: b.x, y: b.y - 40, ty: b.y - 30, t: 0, type: g.L.unlock };
    }
  }

  function spawnDew(g, x, y, ty, value, pop) {
    g.dews.push({ x, y, ty, vy: pop ? -160 : 0, vx: pop ? rand(-40, 40) : 0, value, life: 10, t: 0, falling: !pop, pop: !!pop, collected: false });
  }

  // ============ 发条虫 ============
  function updateBug(g, b, dt) {
    b.t += dt;
    if (b.flash > 0) b.flash -= dt;
    if (b.dying) { b.dying += dt; if (b.dying > 1.2) b.gone = true; return; }
    if (b.crushT) return;
    if (b.slow > 0) b.slow -= dt;
    const sf = b.slow > 0 ? 0.5 : 1;
    if (b.knock > 0) { const k = Math.min(b.knock, 420 * dt); b.x += k; b.knock -= k; }
    if (b.stun > 0) { b.stun -= dt; return; }
    b.keySpin += dt * (b.eat ? 2 : 4) * sf * (b.key ? 1 : 0);
    // 弹簧跳跃
    if (b.hopT > 0) {
      b.hopT += dt / 0.8;
      b.x -= (b.hopDist / 0.8) * dt;
      b.hopY = -Math.sin(Math.min(1, b.hopT) * Math.PI) * 70;
      if (b.hopT >= 1) { b.hopT = 0; b.hopY = 0; b.spring = false; b.speed = 18; }
      return;
    }
    // 是否被植物挡住
    if (b.eat && (b.eat.dead || b.eat.hp <= 0)) b.eat = null;
    if (!b.eat) {
      const p = g.plantsList.filter(p => p.r === b.row && !p.dead && p.type !== 'gust' && p.type !== 'berry' && b.x - p.x < 46 && b.x - p.x > 4).sort((a, c) => c.x - a.x)[0];
      if (p) {
        if (b.type === 'hopper' && b.spring) { b.hopT = 0.001; b.hopDist = b.x - (p.x - 62); AU.sfx('jump'); return; }
        if (b.type === 'dozer') { p.hp = 0; p.crushed = 0.001; AU.sfx('crush'); killPlant(g, p, true); }
        else b.eat = p;
      }
    }
    if (b.eat) {
      b.biteT -= dt * sf;
      if (b.biteT <= 0) { b.biteT = 0.5; b.eat.hp -= 50; b.eat.flash = 0.1; AU.sfx('chomp'); if (b.eat.hp <= 0) { killPlant(g, b.eat); b.eat = null; } }
    } else {
      b.x -= b.speed * sf * dt;
      b.walkT += dt * (b.speed / 19) * 3.2 * sf;
    }
    // 走到最左
    if (b.x < BX - 24) {
      const wh = g.wheels[b.row];
      if (wh && wh.state === 'idle') { wh.state = 'go'; AU.sfx('wheel'); }
    }
    if (b.x < 110 && !g.over) lose(g);
  }
  function killPlant(g, p, crushed) {
    AU.sfx(crushed ? 'crush' : 'plantdie');
    g.fx.push({ kind: 'poof', x: p.x, y: p.y - 24, t: 0, dur: 0.5 });
    for (let i = 0; i < 6; i++) g.fx.push({ kind: 'leaf', x: p.x + rand(-14, 14), y: p.y - 30, vx: rand(-80, 80), vy: rand(-200, -80), rot: 0, vr: rand(-8, 8), t: 0, dur: 0.9 });
    removePlant(g, p);
  }

  function lose(g) {
    g.over = 'lose'; g.overT = 0; AU.stopMusic(); AU.sfx('lose');
    DG.ui && DG.ui.onLose && setTimeout(() => DG.ui.onLose(g), 1600);
  }
  function win(g) {
    g.over = 'win'; g.overT = 0; AU.stopMusic(); AU.sfx('win');
    DG.ui && DG.ui.onWin && setTimeout(() => DG.ui.onWin(g), 1400);
  }

  // ============ 主更新 ============
  function update(g, dt) {
    if (g.paused || g.over === 'lose') { if (g.over) g.overT += dt; return; }
    if (g.over === 'win') { g.overT += dt; return; }
    if (g.introT > 0) { g.introT -= dt; if (g.introT <= 0 && !g.demo) AU.sfx('ready'); return; }
    g.t += dt;
    for (const k in g.cds) if (g.cds[k] > 0) g.cds[k] = Math.max(0, g.cds[k] - dt);
    // 天降露珠
    g.skyT -= dt;
    if (g.skyT <= 0 && !g.demo) { g.skyT = g.L.sky + rand(-1, 2); spawnDew(g, rand(BX + 40, BR - 40), -20, rand(BY + 40, BY + ROWS * TH - 30), 25, false); }
    // 波次
    const total = g.L.waves;
    if (g.wave < total) {
      g.waveT -= dt;
      const alive = g.waveSpawned.filter(b => !b.dying && !b.gone);
      const hpLeft = alive.reduce((s, b) => s + Math.max(0, b.hp) + b.armor + b.shield, 0);
      const nextFlag = isFlag(g, g.wave + 1);
      if (g.wave > 0 && g.t - g.waveStart > 6 && hpLeft < g.waveHP * 0.4 && g.waveT > (nextFlag ? 6 : 2) && !g.fx.some(f => f.kind === 'spawn')) g.waveT = nextFlag ? 6 : 2;
      if (nextFlag && g.waveT <= 3.2 && g.waveT + dt > 3.2) { /* 横幅在 spawnWave 里 */ }
      if (g.waveT <= 0) { spawnWave(g); g.waveT = g.L.endless ? 26 : 28; }
    }
    // 生成排队中的虫子
    g.fx.forEach(f => { if (f.kind === 'spawn') { f.t += dt; if (f.t >= 0 && !f.done) { f.done = true; addBug(g, f.bug); } } });
    g.fx = g.fx.filter(f => !(f.kind === 'spawn' && f.done));

    g.plantsList.slice().forEach(p => updatePlant(g, p, dt));
    g.bugs.forEach(b => updateBug(g, b, dt));
    g.bugs = g.bugs.filter(b => !b.gone);
    // 子弹
    g.shots.forEach(s => {
      if (s.kind === 'cone') {
        s.t += dt; const k = Math.min(1, s.t / s.dur);
        if (s.target && !s.target.dying && !s.target.gone) { s.tx = s.target.x - 4; }
        s.x = s.sx + (s.tx - s.sx) * k; s.y = s.sy + (s.ty - s.sy) * k - Math.sin(k * Math.PI) * 120;
        if (k >= 1) {
          s.dead = true;
          const hit = s.target && !s.target.dying && !s.target.gone && s.target.row === s.r ? s.target : bugsInRow(g, s.r).filter(b => Math.abs(b.x - s.tx) < 40).sort((a, b) => a.x - b.x)[0];
          if (hit) { damage(g, hit, s.dmg, 'lob'); AU.sfx('cone'); }
          for (let i = 0; i < 6; i++) g.fx.push({ kind: 'chip', x: s.x, y: s.y, vx: rand(-90, 90), vy: rand(-160, -40), t: 0, dur: 0.5 });
        }
        return;
      }
      s.x += s.vx * dt; if (s.t != null) s.t += dt;
      if (s.x > W + 20) { s.dead = true; return; }
      const hit = g.bugs.filter(b => b.row === s.r && !b.dying && !b.hopY && Math.abs(b.x - s.x + (b.shield > 0 ? 18 : 0)) < 22 + (b.type === 'dozer' ? 20 : 0)).sort((a, b) => a.x - b.x)[0];
      if (hit) {
        s.dead = true; damage(g, hit, s.dmg, 'straight');
        if (s.kind === 'note' && !(hit.shield > 0)) hit.slow = 10;
        g.fx.push({ kind: s.kind === 'note' ? 'icehit' : 'hit', x: s.x, y: s.y, t: 0, dur: 0.25 });
      }
    });
    g.shots = g.shots.filter(s => !s.dead);
    // 回旋叶
    g.wheels.forEach(w => {
      if (w.state !== 'go') return;
      w.x += 520 * dt; w.spin += dt * 20;
      g.bugs.forEach(b => { if (b.row === w.r && !b.dying && Math.abs(b.x - w.x) < 34) { b.hp = 0; b.armor = 0; b.shield = 0; killBug(g, b); } });
      if (w.x > W + 60) w.state = 'used';
    });
    // 露珠
    g.dews.forEach(d => {
      d.t += dt;
      if (d.collected) { d.x += (TRAY.x + 34 - d.x) * Math.min(1, dt * 7); d.y += (TRAY.y + 34 - d.y) * Math.min(1, dt * 7); if (Math.abs(d.x - TRAY.x - 34) < 10 && Math.abs(d.y - TRAY.y - 34) < 10) { d.dead = true; g.dew += d.value; } return; }
      if (d.falling) { if (d.y < d.ty) d.y += 60 * dt; else d.falling = false; }
      else if (d.pop) { d.vy += 500 * dt; d.x += d.vx * dt; d.y += d.vy * dt; if (d.y >= d.ty && d.vy > 0) { d.y = d.ty; d.pop = false; } }
      else { d.life -= dt; if (d.life <= 0) d.dead = true; }
      if ((g.autoCollect || g.bot) && !d.falling && !d.pop && d.t > 0.6) collectDew(g, d);
    });
    g.dews = g.dews.filter(d => !d.dead);
    // 特效
    g.fx.forEach(f => {
      if (f.kind === 'spawn') return;
      f.t += dt;
      if (f.vx != null) { f.x += f.vx * dt; f.y += f.vy * dt; if (['dirt', 'gear', 'leaf', 'armor', 'key', 'chip', 'spark'].includes(f.kind)) f.vy += 700 * dt; }
      if (f.vr) f.rot += f.vr * dt;
    });
    g.fx = g.fx.filter(f => f.kind === 'spawn' || f.t < f.dur);
    g.texts.forEach(t => t.t += dt); g.texts = g.texts.filter(t => t.t < 1);
    if (g.banner) { g.banner.t += dt; if (g.banner.t > g.banner.dur) g.banner = null; }
    if (g.shake > 0) g.shake = Math.max(0, g.shake - dt);
    // 奖励
    if (g.reward) { g.reward.t += dt; if (g.reward.y < g.reward.ty) g.reward.y += 40 * dt; if (g.bot && g.reward.t > 1) claimReward(g); }
    else if (!g.over && !g.L.endless && g.wave >= g.L.waves && !g.bugs.length && !g.fx.some(f => f.kind === 'spawn')) g.reward = { x: BR - 120, y: BY + 200, ty: BY + 220, t: 0, type: g.L.unlock };
    if (g.bot) DG.bot && DG.bot(g, dt);
  }
  DG.update = update;

  function collectDew(g, d) { if (d.collected) return; d.collected = true; AU.sfx('dew'); g.texts.push({ x: d.x, y: d.y - 20, text: '+' + d.value, t: 0 }); }
  function claimReward(g) { if (g.over) return; win(g); }

  // ============ 输入 ============
  function hitRect(r, x, y) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
  function tileAt(x, y) {
    if (x < BX || x >= BR || y < BY || y >= BY + ROWS * TH) return null;
    return { c: Math.floor((x - BX) / TW), r: Math.floor((y - BY) / TH) };
  }
  DG.pointerDown = function (x, y, button) {
    const g = game; if (!g || g.over || g.demo) return;
    AU.init();
    if (hitRect(BTN.pause, x, y)) { DG.ui.pause(); return; }
    if (hitRect(BTN.speed, x, y)) { g.speed = g.speed === 1 ? 2 : 1; AU.sfx('select'); return; }
    if (g.paused || g.introT > 0) return;
    if (button === 2) { g.sel = null; return; }
    // 奖励
    if (g.reward && Math.hypot(x - g.reward.x, y - g.reward.y) < 50) { claimReward(g); return; }
    // 露珠（优先）
    for (let i = g.dews.length - 1; i >= 0; i--) { const d = g.dews[i]; if (!d.collected && Math.hypot(x - d.x, y - d.y) < 34) { collectDew(g, d); return; } }
    // 卡片
    for (let i = 0; i < g.plants.length; i++) {
      if (hitRect({ x: cardX(i), y: TRAY.y, w: TRAY.cardW, h: TRAY.cardH }, x, y)) { selectCard(g, i); return; }
    }
    if (hitRect(SHOVEL, x, y)) { g.sel = g.sel === 'shovel' ? null : 'shovel'; AU.sfx('select'); return; }
    const tile = tileAt(x, y);
    if (tile && g.sel) {
      if (g.sel === 'shovel') { const p = g.grid[tile.r][tile.c]; if (p) { AU.sfx('shovel'); killPlant(g, p); g.sel = null; } return; }
      if (placePlant(g, g.sel, tile.r, tile.c)) g.sel = null; else AU.sfx('deny');
      return;
    }
    if (!tile) g.sel = null;
  };
  function selectCard(g, i) {
    const k = g.plants[i];
    if (g.sel === k) { g.sel = null; return; }
    if (g.cds[k] > 0 || g.dew < PLANTS[k].cost) { AU.sfx('deny'); return; }
    g.sel = k; AU.sfx('select');
  }
  DG.selectCard = i => game && !game.over && i < game.plants.length && selectCard(game, i);
  DG.pointerMove = function (x, y) { if (!game) return; game.mouse.x = x; game.mouse.y = y; game.hover = tileAt(x, y); };

  // ============ 渲染 ============
  let off = null, offc = null;
  function render(ctx, g) {
    ctx.save();
    if (g.shake > 0) ctx.translate(rand(-1, 1) * g.shake * 14, rand(-1, 1) * g.shake * 14);
    ctx.drawImage(g.bg, 0, 0);
    // 未启用的行（第 1 关）加泥土遮罩
    for (let r = 0; r < ROWS; r++) if (!g.L.rows.includes(r)) { ctx.fillStyle = 'rgba(110,80,40,.78)'; ctx.fillRect(BX, BY + r * TH, COLS * TW, TH); ctx.fillStyle = 'rgba(80,55,25,.5)'; for (let k = 0; k < 9; k++) ctx.fillRect(BX + k * TW + 10, BY + r * TH + 40, TW - 20, 4); }
    // 悬停格高亮
    if (g.sel && g.hover && !g.demo) {
      const { r, c } = g.hover;
      const ok = g.sel === 'shovel' ? !!g.grid[r][c] : canPlant(g, g.sel, r, c);
      ctx.fillStyle = ok ? 'rgba(255,255,255,.22)' : 'rgba(255,60,60,.18)';
      ctx.fillRect(BX + c * TW, BY + r * TH, TW, TH);
      if (ok && g.sel !== 'shovel') { ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(BX, BY + r * TH, COLS * TW, TH); }
    }
    // 回旋叶
    g.wheels.forEach(w => { if (w.state === 'idle' || w.state === 'go') drawWheel(ctx, w.x, rowY(w.r) - 8, w.spin); });
    // 按行从上到下画：植物、虫子
    for (let r = 0; r < ROWS; r++) {
      g.plantsList.filter(p => p.r === r).forEach(p => drawPlant(ctx, g, p));
      g.bugs.filter(b => b.row === r).sort((a, b) => b.x - a.x).forEach(b => drawBugFx(ctx, g, b));
    }
    // 子弹
    g.shots.forEach(s => {
      if (s.kind === 'thorn') Art.thorn(ctx, s.x, s.y);
      else if (s.kind === 'note') Art.note(ctx, s.x, s.y, s.t);
      else { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.t * 12); Art.cone(ctx, 0, 0, 1); ctx.restore(); }
    });
    // 特效
    g.fx.forEach(f => drawFx(ctx, g, f));
    // 鬼影：选中卡片跟随鼠标
    if (g.sel && g.sel !== 'shovel' && g.mouse.x > 0 && !g.demo) {
      if (g.hover && canPlant(g, g.sel, g.hover.r, g.hover.c)) { ctx.globalAlpha = 0.45; Art.plants[g.sel](ctx, colX(g.hover.c), rowY(g.hover.r), { t: g.t, hp: 1 }); ctx.globalAlpha = 1; }
      ctx.globalAlpha = 0.85; Art.plants[g.sel](ctx, g.mouse.x, g.mouse.y + 36, { t: g.t, hp: 1 }); ctx.globalAlpha = 1;
    }
    // 露珠
    g.dews.forEach(d => {
      const fade = d.life < 2 && !d.collected ? (Math.sin(d.t * 18) > 0 ? 0.4 : 1) : 1;
      ctx.globalAlpha = fade;
      const gl = ctx.createRadialGradient(d.x, d.y, 2, d.x, d.y, 30); gl.addColorStop(0, 'rgba(190,245,255,.75)'); gl.addColorStop(1, 'rgba(190,245,255,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(d.x, d.y, 30, 0, Math.PI * 2); ctx.fill();
      Art.dewDrop(ctx, d.x, d.y + 2, 13 + Math.sin(d.t * 4) * 0.8);
      ctx.globalAlpha = 1;
    });
    // 奖励
    if (g.reward) drawReward(ctx, g);
    ctx.restore();
    // 浮字
    g.texts.forEach(t => { ctx.globalAlpha = 1 - t.t; ctx.fillStyle = '#e8fbff'; ctx.strokeStyle = '#1a5a7a'; ctx.lineWidth = 3; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.strokeText(t.text, t.x, t.y - t.t * 30); ctx.fillText(t.text, t.x, t.y - t.t * 30); ctx.globalAlpha = 1; });
    if (!g.demo) drawHUD(ctx, g);
    if (g.night) {}
    // 横幅
    if (g.banner) drawBanner(ctx, g.banner);
    if (g.introT > 0 && !g.demo) drawIntro(ctx, g);
    if (g.over === 'lose') { ctx.fillStyle = `rgba(20,10,10,${Math.min(0.6, g.overT * 0.5)})`; ctx.fillRect(0, 0, W, H); bigText(ctx, '发条虫闯进了茶亭！', W / 2, H / 2, Math.min(1, g.overT * 2), '#ffb0a0'); }
    if (g.over === 'win') { ctx.fillStyle = `rgba(255,255,230,${Math.min(0.5, g.overT * 0.6)})`; ctx.fillRect(0, 0, W, H); }
  }
  DG.render = render;

  function drawWheel(ctx, x, y, spin) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(20,40,10,.3)'; ctx.beginPath(); ctx.ellipse(0, 8, 20, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(spin);
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.fillStyle = i % 2 ? '#7fd04a' : '#4ea33a'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(10, -6, 20, -2); ctx.quadraticCurveTo(10, 6, 0, 0); ctx.fill(); }
    ctx.fillStyle = '#c8962e'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawPlant(ctx, g, p) {
    const s = { t: p.t, fire: p.fire, hp: p.hp / p.maxHp, blink: p.blink, glow: p.glow, fuse: p.fuse, charge: p.charge, gulp: p.gulp, chew: p.chew, empty: p.empty > 0 };
    ctx.save();
    if (p.pop > 0) { const k = 1 - p.pop / 0.25; ctx.translate(p.x, p.y); ctx.scale(0.6 + k * 0.4 + Math.sin(k * Math.PI) * 0.15, 0.6 + k * 0.4 + Math.sin(k * Math.PI) * 0.1); ctx.translate(-p.x, -p.y); }
    if (p.flash > 0) {
      // 受击时整体提亮（只作用于本体：离屏绘制）
      tint(ctx, () => Art.plants[p.type](offc, p.x - (p.x - 60), p.y - (p.y - 100), s), p.x - 60, p.y - 100, 'rgba(255,255,255,.45)', () => Art.plants[p.type](ctx, p.x, p.y, s));
    } else Art.plants[p.type](ctx, p.x, p.y, s);
    ctx.restore();
    // 被啃时显示耐久条（苔岩龟除外由裂纹表示）
  }
  function ensureOff() { if (!off) { off = document.createElement('canvas'); off.width = 200; off.height = 200; offc = off.getContext('2d'); } }
  // 把一次绘制画进离屏、叠色后贴回，只染角色自身
  function tint(ctx, drawOff, ox, oy, col, fallback) {
    ensureOff();
    offc.setTransform(1, 0, 0, 1, 0, 0); offc.globalCompositeOperation = 'source-over'; offc.clearRect(0, 0, 200, 200);
    drawOff();
    offc.globalCompositeOperation = 'source-atop'; offc.fillStyle = col; offc.fillRect(0, 0, 200, 200); offc.globalCompositeOperation = 'source-over';
    ctx.drawImage(off, ox, oy);
  }
  function drawBugFx(ctx, g, b) {
    const ox = b.x - 100, oy = b.y - 150;
    const needTint = b.flash > 0 || b.slow > 0 || b.charred;
    if (!needTint) { Art.drawBug(ctx, b); }
    else {
      ensureOff();
      offc.setTransform(1, 0, 0, 1, 0, 0); offc.globalCompositeOperation = 'source-over'; offc.clearRect(0, 0, 200, 200);
      Art.drawBug(offc, Object.assign({}, b, { x: 100, y: 150 }));
      offc.globalCompositeOperation = 'source-atop';
      if (b.charred) { offc.fillStyle = 'rgba(30,20,20,.75)'; offc.fillRect(0, 0, 200, 200); }
      if (b.slow > 0) { offc.fillStyle = 'rgba(110,190,255,.38)'; offc.fillRect(0, 0, 200, 200); }
      if (b.flash > 0) { offc.fillStyle = 'rgba(255,255,255,.55)'; offc.fillRect(0, 0, 200, 200); }
      offc.globalCompositeOperation = 'source-over';
      ctx.drawImage(off, ox, oy);
    }
    if (b.stun > 0 && b.stun < 2 && !b.dying) { ctx.fillStyle = '#fff36a'; for (let i = 0; i < 3; i++) { const a = g.t * 6 + i * 2.1; ctx.beginPath(); ctx.arc(b.x - 14 + Math.cos(a) * 14, b.y - 56 + Math.sin(a) * 4, 2.5, 0, Math.PI * 2); ctx.fill(); } }
  }
  function drawFx(ctx, g, f) {
    const k = f.t / f.dur;
    switch (f.kind) {
      case 'dirt': ctx.fillStyle = `rgba(110,75,40,${1 - k})`; ctx.fillRect(f.x, f.y, 4, 4); break;
      case 'chip': ctx.fillStyle = `rgba(160,100,50,${1 - k})`; ctx.fillRect(f.x, f.y, 3, 3); break;
      case 'spark': ctx.fillStyle = f.col; ctx.globalAlpha = 1 - k; ctx.fillRect(f.x - 2, f.y - 2, 4, 4); ctx.globalAlpha = 1; break;
      case 'hit': ctx.fillStyle = `rgba(255,250,210,${1 - k})`; ctx.beginPath(); ctx.arc(f.x, f.y, 6 + k * 10, 0, Math.PI * 2); ctx.fill(); break;
      case 'icehit': ctx.strokeStyle = `rgba(200,240,255,${1 - k})`; ctx.lineWidth = 2; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(a) * (6 + k * 14), f.y + Math.sin(a) * (6 + k * 14)); ctx.stroke(); } break;
      case 'poof': ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - k)})`; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(f.x + Math.cos(i * 1.3) * k * 30, f.y + Math.sin(i * 1.3) * k * 20, 10 * (1 - k * 0.5), 0, Math.PI * 2); ctx.fill(); } break;
      case 'leaf': ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.globalAlpha = 1 - k; ctx.fillStyle = '#5bb33c'; ctx.beginPath(); ctx.ellipse(0, 0, 7, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); ctx.globalAlpha = 1; break;
      case 'gear': ctx.save(); ctx.globalAlpha = 1 - k * k; Art.gear(ctx, f.x, f.y, f.r, 6, '#8a95a4'); ctx.restore(); ctx.globalAlpha = 1; break;
      case 'key': ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.globalAlpha = 1 - k * k; ctx.fillStyle = '#e8b840'; ctx.beginPath(); ctx.ellipse(-6, 0, 6, 5, 0, 0, 7); ctx.ellipse(6, 0, 6, 5, 0, 0, 7); ctx.fill(); ctx.fillRect(-2, 0, 4, 10); ctx.restore(); ctx.globalAlpha = 1; break;
      case 'armor': {
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.globalAlpha = 1 - Math.max(0, k - 0.7) / 0.3;
        if (f.type === 'cap') { ctx.fillStyle = '#d8302a'; ctx.fillRect(-14, -9, 28, 10); }
        else if (f.type === 'can') { ctx.fillStyle = '#c0c8d0'; ctx.fillRect(-15, -26, 30, 28); ctx.fillStyle = '#2f7ac0'; ctx.fillRect(-15, -18, 30, 10); }
        else { ctx.fillStyle = '#b0b8c0'; ctx.beginPath(); ctx.ellipse(0, 0, 8, 22, 0, 0, 7); ctx.fill(); }
        ctx.restore(); ctx.globalAlpha = 1; break;
      }
      case 'boom': {
        const r = 30 + k * 130;
        const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        gr.addColorStop(0, `rgba(255,255,220,${1 - k})`); gr.addColorStop(0.4, `rgba(220,140,255,${0.8 * (1 - k)})`); gr.addColorStop(1, 'rgba(120,40,200,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(255,243,106,${1 - k})`; ctx.lineWidth = 3;
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + k; ctx.beginPath(); ctx.moveTo(f.x + Math.cos(a) * r * 0.3, f.y + Math.sin(a) * r * 0.3); ctx.lineTo(f.x + Math.cos(a + 0.2) * r * 0.6, f.y + Math.sin(a + 0.2) * r * 0.6); ctx.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r); ctx.stroke(); }
        break;
      }
      case 'gust': {
        ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; ctx.lineWidth = 3;
        for (let i = 0; i < 5; i++) { const yy = f.y - 30 + i * 15, x0 = f.x + k * 900 - 200 - i * 40; ctx.beginPath(); ctx.moveTo(x0, yy); ctx.bezierCurveTo(x0 + 60, yy - 12, x0 + 120, yy + 12, x0 + 200, yy); ctx.stroke(); }
        break;
      }
      case 'fluff': ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot + f.t * 3); for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(i * 1.26) * 5, Math.sin(i * 1.26) * 5); ctx.stroke(); } ctx.restore(); ctx.globalAlpha = 1; break;
    }
  }
  function drawReward(ctx, g) {
    const r = g.reward, bob = Math.sin(r.t * 3) * 4;
    const gl = ctx.createRadialGradient(r.x, r.y + bob, 4, r.x, r.y + bob, 70); gl.addColorStop(0, 'rgba(255,240,160,.9)'); gl.addColorStop(1, 'rgba(255,240,160,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(r.x, r.y + bob, 70, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(r.x, r.y + bob); ctx.rotate(Math.sin(r.t * 2) * 0.1);
    if (r.type) { cardBody(ctx, -37, -48, 74, 96, true); ctx.drawImage(Art.plantIcon(r.type, 70), -35, -44); }
    else { ctx.fillStyle = '#f2c46d'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? 16 : 36; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#8a5a1a'; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#5a3410'; ctx.lineWidth = 4; ctx.font = 'bold 18px "PingFang SC",sans-serif'; ctx.textAlign = 'center';
    ctx.strokeText('点我领取', r.x, r.y + 76 + bob); ctx.fillText('点我领取', r.x, r.y + 76 + bob);
  }
  function cardBody(ctx, x, y, w, h, on) {
    const gr = ctx.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, on ? '#fff6dc' : '#d8d0b8'); gr.addColorStop(1, on ? '#e8d29a' : '#b8ad90');
    ctx.fillStyle = gr; Art.rr(ctx, x, y, w, h, 8); ctx.fill();
    ctx.strokeStyle = on ? '#9a6a2a' : '#7a6a50'; ctx.lineWidth = 2; Art.rr(ctx, x + 1, y + 1, w - 2, h - 2, 7); ctx.stroke();
    ctx.fillStyle = on ? 'rgba(140,200,110,.35)' : 'rgba(120,120,100,.3)'; Art.rr(ctx, x + 5, y + 5, w - 10, h - 30, 5); ctx.fill();
  }
  function drawHUD(ctx, g) {
    // 托盘底板
    const trayW = SHOVEL.x + SHOVEL.w + 10 - TRAY.x;
    ctx.fillStyle = 'rgba(90,55,25,.92)'; Art.rr(ctx, TRAY.x - 4, TRAY.y - 4, trayW + 8, TRAY.cardH + 8, 12); ctx.fill();
    ctx.strokeStyle = '#c8964a'; ctx.lineWidth = 2; Art.rr(ctx, TRAY.x - 4, TRAY.y - 4, trayW + 8, TRAY.cardH + 8, 12); ctx.stroke();
    // 露珠计数
    ctx.fillStyle = 'rgba(40,25,10,.6)'; Art.rr(ctx, TRAY.x + 4, TRAY.y + 4, TRAY.dewW - 8, TRAY.cardH - 8, 8); ctx.fill();
    Art.dewDrop(ctx, TRAY.x + 46, TRAY.y + 38, 14);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 22px "PingFang SC",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(Math.floor(g.dew), TRAY.x + 46, TRAY.y + 78);
    // 卡片
    g.plants.forEach((k, i) => {
      const x = cardX(i), y = TRAY.y, d = PLANTS[k];
      const ok = g.dew >= d.cost && g.cds[k] <= 0;
      const lift = g.sel === k ? -6 : 0;
      cardBody(ctx, x, y + lift, TRAY.cardW, TRAY.cardH, ok);
      ctx.drawImage(Art.plantIcon(k, 64), x + 5, y + 4 + lift);
      ctx.fillStyle = ok ? '#3a2208' : '#6a604a'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(d.cost, x + TRAY.cardW / 2, y + TRAY.cardH - 13 + lift);
      if (g.cds[k] > 0) { const f = g.cds[k] / d.cd; ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(x, y + lift, TRAY.cardW, TRAY.cardH * f); }
      else if (!ok) { ctx.fillStyle = 'rgba(0,0,0,.28)'; Art.rr(ctx, x, y + lift, TRAY.cardW, TRAY.cardH, 8); ctx.fill(); }
      if (g.sel === k) { ctx.strokeStyle = '#fff36a'; ctx.lineWidth = 3; Art.rr(ctx, x - 1, y - 1 + lift, TRAY.cardW + 2, TRAY.cardH + 2, 9); ctx.stroke(); }
      if (!DG.isTouch) { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = 'bold 11px sans-serif'; ctx.fillText(i + 1, x + 10, y + 12 + lift); }
    });
    // 铲子
    ctx.fillStyle = g.sel === 'shovel' ? '#6a4a2a' : 'rgba(40,25,10,.6)'; Art.rr(ctx, SHOVEL.x, SHOVEL.y, SHOVEL.w, SHOVEL.h, 10); ctx.fill();
    if (g.sel === 'shovel') { ctx.strokeStyle = '#fff36a'; ctx.lineWidth = 3; Art.rr(ctx, SHOVEL.x, SHOVEL.y, SHOVEL.w, SHOVEL.h, 10); ctx.stroke(); }
    drawShovel(ctx, SHOVEL.x + 40, SHOVEL.y + 40, g.sel === 'shovel' ? -0.3 : 0.5);
    ctx.fillStyle = '#e8d29a'; ctx.font = '12px sans-serif'; ctx.fillText('铲子', SHOVEL.x + 40, SHOVEL.y + 74);
    if (g.sel === 'shovel' && g.mouse.x > 0) drawShovel(ctx, g.mouse.x + 10, g.mouse.y - 10, -0.6);
    // 右上按钮
    btn(ctx, BTN.pause, '❚❚');
    btn(ctx, BTN.speed, g.speed === 2 ? '×2' : '×1', g.speed === 2);
    // 关卡名
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(40,25,10,.8)'; ctx.lineWidth = 4; ctx.font = 'bold 18px "PingFang SC",sans-serif'; ctx.textAlign = 'right';
    const ln = (g.L.endless ? '' : `第 ${g.levelIdx + 1} 关 · `) + g.L.name;
    ctx.strokeText(ln, W - 142, 32); ctx.fillText(ln, W - 142, 32);
    // 进度条（底部）
    drawProgress(ctx, g);
  }
  function drawShovel(ctx, x, y, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = '#8a5a2a'; ctx.fillRect(-3, -26, 6, 30);
    ctx.fillStyle = '#c8962e'; ctx.fillRect(-9, -30, 18, 6);
    ctx.fillStyle = '#b8c4cc'; ctx.beginPath(); ctx.moveTo(-12, 4); ctx.lineTo(12, 4); ctx.lineTo(10, 18); ctx.quadraticCurveTo(0, 30, -10, 18); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function btn(ctx, b, label, on) {
    ctx.fillStyle = on ? 'rgba(200,140,50,.95)' : 'rgba(90,55,25,.9)'; Art.rr(ctx, b.x, b.y, b.w, b.h, 10); ctx.fill();
    ctx.strokeStyle = '#c8964a'; ctx.lineWidth = 2; Art.rr(ctx, b.x, b.y, b.w, b.h, 10); ctx.stroke();
    ctx.fillStyle = '#fff6dc'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  }
  function drawProgress(ctx, g) {
    const x = W - 300, y = H - 26, w = 270, h = 16;
    ctx.fillStyle = 'rgba(40,25,10,.75)'; Art.rr(ctx, x - 6, y - 6, w + 12, h + 12, 10); ctx.fill();
    if (g.L.endless) {
      ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`已抵挡 ${Math.max(0, g.wave - 1)} 波 · 第 ${g.wave || 1} 波`, x + w / 2, y + h / 2); return;
    }
    const total = g.L.waves, done = clamp((g.wave - 1 + (g.wave ? 1 - clamp(g.waveT / 28, 0, 1) : 0)) / (total - 1 || 1), 0, 1);
    ctx.fillStyle = '#3a2a12'; Art.rr(ctx, x, y, w, h, 8); ctx.fill();
    ctx.fillStyle = '#8fd055'; Art.rr(ctx, x + w * (1 - done), y, w * done, h, 8); ctx.fill();
    g.L.flags.forEach(fi => { const fx = x + w * (1 - (fi - 1) / (total - 1)); ctx.fillStyle = '#5a3a1a'; ctx.fillRect(fx - 1, y - 12, 2, 18); ctx.fillStyle = g.wave >= fi ? '#8a8a8a' : '#e8442e'; ctx.beginPath(); ctx.moveTo(fx + 1, y - 12); ctx.lineTo(fx + 13, y - 8); ctx.lineTo(fx + 1, y - 4); ctx.fill(); });
    // 虫头标记
    const hx = x + w * (1 - done);
    ctx.fillStyle = '#cfe0ec'; ctx.beginPath(); ctx.arc(hx, y + h / 2, 9, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#ffe26a'; ctx.beginPath(); ctx.arc(hx - 3, y + h / 2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8d29a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText('关卡进度', x - 12, y + h / 2);
  }
  function drawBanner(ctx, b) {
    const k = b.t / b.dur, a = k < 0.15 ? k / 0.15 : k > 0.85 ? (1 - k) / 0.15 : 1;
    const sc = 1 + Math.max(0, 0.15 - k) * 3;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, H / 2 - 20); ctx.scale(sc, sc);
    ctx.font = `900 ${b.big ? 46 : 36}px "PingFang SC","Microsoft YaHei",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 10; ctx.strokeStyle = '#4a1a0a'; ctx.strokeText(b.text, 0, 0); ctx.fillStyle = '#ff6a3a'; ctx.fillText(b.text, 0, 0);
    ctx.restore(); ctx.globalAlpha = 1;
  }
  function bigText(ctx, text, x, y, a, col) {
    ctx.save(); ctx.globalAlpha = a; ctx.font = '900 52px "PingFang SC","Microsoft YaHei",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 10; ctx.strokeStyle = '#2a0a0a'; ctx.strokeText(text, x, y); ctx.fillStyle = col; ctx.fillText(text, x, y); ctx.restore();
  }
  function drawIntro(ctx, g) {
    const k = 3.2 - g.introT;
    const word = k < 1 ? '预备…' : k < 2 ? '种下…' : '守住茶亭！';
    const sub = (k % 1);
    ctx.save(); ctx.globalAlpha = 1 - Math.max(0, sub - 0.8) * 5;
    ctx.translate(W / 2, H / 2); ctx.scale(1 + (1 - Math.min(1, sub * 4)) * 0.5, 1 + (1 - Math.min(1, sub * 4)) * 0.5);
    ctx.font = '900 64px "PingFang SC","Microsoft YaHei",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 12; ctx.strokeStyle = '#3a1a0a'; ctx.strokeText(word, 0, 0); ctx.fillStyle = k < 2 ? '#fff6dc' : '#ff6a3a'; ctx.fillText(word, 0, 0);
    ctx.restore();
  }
})(window.DG);
