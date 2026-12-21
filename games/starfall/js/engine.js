// 星陨峡谷 — simulation: units, combat, minions, towers, jungle, economy.
'use strict';
(function (SR) {
  const { BLUE, RED, NEUTRAL } = SR;
  const hyp = Math.hypot;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  SR.clamp = clamp;
  let UID = 1;

  // ---------------- navigation grid (A*) ----------------
  const CELL = 100;
  const GN = Math.ceil(SR.MAP / CELL);
  const blocked = new Uint8Array(GN * GN);
  for (let gy = 0; gy < GN; gy++) for (let gx = 0; gx < GN; gx++) {
    const cx = gx * CELL + CELL / 2, cy = gy * CELL + CELL / 2;
    for (const o of SR.OBSTACLES) if (hyp(o.x - cx, o.y - cy) < o.r + 48) { blocked[gy * GN + gx] = 1; break; }
  }
  function losClear(ax, ay, bx, by, pad = 40) {
    for (const o of SR.OBSTACLES) if (SR.segDist(o.x, o.y, ax, ay, bx, by) < o.r + pad) return false;
    return true;
  }
  SR.losClear = losClear;
  function findPath(ax, ay, bx, by) {
    if (losClear(ax, ay, bx, by)) return [{ x: bx, y: by }];
    const sx = clamp((ax / CELL) | 0, 0, GN - 1), sy = clamp((ay / CELL) | 0, 0, GN - 1);
    let tx = clamp((bx / CELL) | 0, 0, GN - 1), ty = clamp((by / CELL) | 0, 0, GN - 1);
    const start = sy * GN + sx; let goal = ty * GN + tx;
    if (blocked[goal]) { // nearest free cell around the goal
      let best = -1, bd = 1e9;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const x = tx + dx, y = ty + dy; if (x < 0 || y < 0 || x >= GN || y >= GN) continue;
        const i = y * GN + x; if (!blocked[i] && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; }
      }
      if (best < 0) return [{ x: bx, y: by }];
      goal = best;
    }
    const g = new Float32Array(GN * GN).fill(1e9), came = new Int32Array(GN * GN).fill(-1), closed = new Uint8Array(GN * GN);
    const open = [start]; g[start] = 0;
    const h = (i) => { const x = i % GN, y = (i / GN) | 0; const gx = goal % GN, gy = (goal / GN) | 0; return Math.hypot(x - gx, y - gy); };
    const f = new Float32Array(GN * GN).fill(1e9); f[start] = h(start);
    let iter = 0;
    while (open.length && iter++ < 6000) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[bi]]) bi = i;
      const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (cur === goal) break;
      closed[cur] = 1;
      const cx = cur % GN, cy = (cur / GN) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= GN || ny >= GN) continue;
        const ni = ny * GN + nx; if (blocked[ni] || closed[ni]) continue;
        if (dx && dy && (blocked[cy * GN + nx] || blocked[ny * GN + cx])) continue;
        const ng = g[cur] + (dx && dy ? 1.414 : 1);
        if (ng < g[ni]) { g[ni] = ng; f[ni] = ng + h(ni); came[ni] = cur; if (!open.includes(ni)) open.push(ni); }
      }
    }
    if (came[goal] < 0 && goal !== start) return [{ x: bx, y: by }];
    const cells = []; for (let c = goal; c >= 0 && c !== start; c = came[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => ({ x: (c % GN) * CELL + CELL / 2, y: ((c / GN) | 0) * CELL + CELL / 2 }));
    pts.push({ x: bx, y: by });
    // string pulling
    const out = []; let ox = ax, oy = ay, i = 0;
    while (i < pts.length) {
      let j = pts.length - 1;
      while (j > i && !losClear(ox, oy, pts[j].x, pts[j].y, 36)) j--;
      out.push(pts[j]); ox = pts[j].x; oy = pts[j].y; i = j + 1;
    }
    return out;
  }
  SR.findPath = findPath;

  // ---------------- Game ----------------
  class Game {
    constructor(opts) {
      this.opts = opts;
      this.time = 0; this.units = []; this.projectiles = []; this.timers = [];
      this.kills = [0, 0]; this.towersDown = [0, 0];
      this.waveN = 0; this.nextWave = 12; this.over = false; this.winner = -1;
      this.firstBlood = false; this.teamBuff = [{}, {}];
      this.diff = opts.difficulty || 'normal';
      this.events = []; // for UI: announcements
      this.listeners = {};
      this.spawnStructures();
      this.spawnHeroes(opts.hero);
      for (const c of SR.CAMPS) this.spawnCamp(c, c.type === 'dragon' || c.type === 'golem' ? 75 : 0);
    }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    emit(ev, d) { const l = this.listeners[ev]; if (l) for (const f of l) f(d); }
    later(dt, fn) { this.timers.push({ t: this.time + dt, fn }); }

    add(u) {
      u.id = UID++; u.dead = false; u.effects = u.effects || []; u.face = u.face || 0;
      u.atkCd = 0; u.anim = { atk: 0, hit: 0, walk: Math.random() * 6, cast: 0 };
      u.vx = 0; u.vy = 0; u.shield = 0; u.lastDmgT = -99; u.revealT = -99;
      this.units.push(u); return u;
    }

    spawnStructures() {
      for (const team of [BLUE, RED]) {
        for (const t of SR.TOWERS[team]) {
          const hp = t.tier === 1 ? 5200 : t.tier === 2 ? 6200 : 7400;
          this.add({ kind: 'tower', team, x: t.x, y: t.y, r: 70, lane: t.lane, tier: t.tier, hp, maxHp: hp, atk: t.tier === 3 ? 420 : 340, armor: 160, as: 0.9, range: 820, streak: 0 });
        }
        const c = SR.CRYSTAL[team];
        this.add({ kind: 'crystal', team, x: c.x, y: c.y, r: 110, hp: 9000, maxHp: 9000, atk: 520, armor: 180, as: 1, range: 760, streak: 0 });
      }
    }

    pickTeam(playerHero) {
      const roles = ['top', 'jungle', 'mid', 'bot', 'support'];
      const used = new Set();
      const team = {};
      if (playerHero) { team[SR.PRIMARY_ROLE[playerHero]] = playerHero; used.add(playerHero); }
      for (const r of roles) {
        if (team[r]) continue;
        const prefs = SR.ROLE_PREFS[r].filter((h) => !used.has(h));
        const pool = prefs.length ? prefs : SR.HERO_ORDER.filter((h) => !used.has(h));
        const h = playerHero ? pool[0] : pool[(Math.random() * pool.length) | 0];
        team[r] = h; used.add(h);
      }
      return roles.map((r) => ({ role: r, hero: team[r] }));
    }

    spawnHeroes(playerHero) {
      const names = SR.BOT_NAMES.slice().sort(() => Math.random() - 0.5);
      const blue = this.pickTeam(playerHero), red = this.pickTeam(null);
      this.heroes = [];
      [blue, red].forEach((list, team) => list.forEach((slot, i) => {
        const d = SR.HEROES[slot.hero];
        const isPlayer = team === BLUE && slot.hero === playerHero;
        const f = SR.FOUNTAIN[team];
        const h = this.add({
          kind: 'hero', team, key: slot.hero, d, role: slot.role, lane: SR.ROLE_LANE[slot.role],
          x: f.x + (i - 2) * 60 * (team ? -1 : 1), y: f.y - (i - 2) * 60 * (team ? -1 : 1), r: 36,
          level: 1, xp: 0, gold: 300, items: [], cds: [0, 0, 0], spellCd: { flash: 0, heal: 0 },
          kda: [0, 0, 0], dmgDealt: 0, dmgTaken: 0, cs: 0, streak: 0, multi: 0, lastKillT: -99,
          respawnT: 0, recall: null, isPlayer, isBot: !isPlayer || !!this.opts.autoplay,
          pname: isPlayer ? '你' : names.pop(), hitBy: {}, totalGold: 300,
        });
        h.face = team === BLUE ? -Math.PI / 4 : (3 * Math.PI) / 4;
        this.recalc(h); h.hp = h.maxHp;
        if (h.isBot) SR.AI.init(this, h);
        if (isPlayer) this.player = h;
        this.heroes.push(h);
      }));
      if (!this.player) this.player = this.heroes[0];
    }

    // derived hero stats
    recalc(h) {
      const d = h.d, L = h.level - 1;
      let hp = d.hp + d.hpG * L, atk = d.atk + d.atkG * L, armor = d.armor + d.armorG * L;
      let as = d.as, crit = d.crit || 0, cdr = 0, ls = 0, ms = 0, regen = 0, heal = 0;
      for (const k of h.items) { const it = SR.ITEMS[k]; hp += it.hp || 0; atk += it.atk || 0; armor += it.armor || 0; as += (it.as || 0) * d.as; crit += it.crit || 0; cdr += it.cdr || 0; ls += it.ls || 0; ms += it.ms || 0; regen += it.regen || 0; heal += it.heal || 0; }
      const tb = this.teamBuff[h.team];
      if (tb.dragon > this.time) atk *= 1.12;
      for (const e of h.effects) {
        if (e.k === 'as') as += e.v * d.as;
        if (e.k === 'ls') ls += e.v;
        if (e.k === 'buffBlue') { cdr += 0.2; regen += 0.006; }
        if (e.k === 'buffRed') atk *= 1.08;
      }
      const old = h.maxHp || hp;
      h.maxHp = Math.round(hp); if (h.hp !== undefined) h.hp = Math.min(h.maxHp, h.hp + Math.max(0, h.maxHp - old));
      h.atk = atk; h.armor = armor; h.as = Math.min(2.5, as); h.crit = Math.min(1, crit); h.cdr = Math.min(0.4, cdr);
      h.ls = ls; h.baseSpeed = d.speed + ms; h.regen = regen; h.healPow = 1 + heal; h.range = d.range;
    }

    // ------------ waves ------------
    spawnWave() {
      this.waveN++;
      const n = this.waveN, siege = n % 3 === 0;
      const grow = 1 + n * 0.035;
      for (const team of [BLUE, RED]) for (const lane of SR.LANE_KEYS) {
        const path = team === BLUE ? SR.LANES[lane] : SR.LANES[lane].slice().reverse();
        const types = ['melee', 'melee', 'melee', 'caster', 'caster'];
        if (siege) types.push('siege');
        if (this.teamBuff[team].golem > this.time) types.push('golem');
        types.forEach((type, i) => this.later(i * 0.55, () => this.spawnMinion(team, lane, path, type, grow)));
      }
    }
    spawnMinion(team, lane, path, type, grow) {
      const S = {
        melee: { hp: 620, atk: 42, range: 110, as: 0.9, r: 24, speed: 300, armor: 40, gold: 42, xp: 60 },
        caster: { hp: 420, atk: 58, range: 470, as: 0.75, r: 22, speed: 300, armor: 20, gold: 38, xp: 55 },
        siege: { hp: 1300, atk: 95, range: 520, as: 0.6, r: 34, speed: 280, armor: 70, gold: 85, xp: 100 },
        golem: { hp: 3800, atk: 160, range: 150, as: 0.7, r: 46, speed: 300, armor: 120, gold: 120, xp: 120 },
      }[type];
      const p = path[0];
      const jitter = () => (Math.random() - 0.5) * 60;
      this.add({ kind: 'minion', type, team, lane, path, wp: 1, x: p.x + jitter(), y: p.y + jitter(), r: S.r,
        hp: S.hp * grow, maxHp: S.hp * grow, atk: S.atk * grow, range: S.range, as: S.as, speed: S.speed, baseSpeed: S.speed,
        armor: S.armor, gold: S.gold, xpv: S.xp, aggroT: 0 });
    }

    // ------------ jungle ------------
    spawnCamp(c, delay) {
      const make = () => {
        const defs = {
          buffBlue: [{ name: '灵泉守卫', hp: 3600, atk: 120, r: 50, look: 'spirit', gold: 110, xp: 160, buff: 'buffBlue' }],
          buffRed: [{ name: '炎核巨兽', hp: 3800, atk: 135, r: 52, look: 'magma', gold: 110, xp: 160, buff: 'buffRed' }],
          wolf: [{ name: '影狼', hp: 1500, atk: 70, r: 34, look: 'wolf', gold: 60, xp: 90 }, { name: '幼狼', hp: 700, atk: 40, r: 24, look: 'wolf', gold: 30, xp: 45, off: 1 }],
          dragon: [{ name: '炽翼龙', hp: 9000, atk: 260, r: 80, look: 'dragon', gold: 0, xp: 300, epic: 'dragon' }],
          golem: [{ name: '岩甲巨像', hp: 10000, atk: 240, r: 84, look: 'golem', gold: 0, xp: 300, epic: 'golem' }],
        }[c.type];
        const grow = 1 + Math.min(1.5, this.time / 600);
        c.alive = 0;
        defs.forEach((m, i) => {
          const ox = m.off ? 70 : 0, oy = m.off ? -40 : 0;
          c.alive++;
          this.add({ kind: 'monster', team: NEUTRAL, camp: c, ...m, x: c.x + ox, y: c.y + oy, homeX: c.x + ox, homeY: c.y + oy,
            hp: m.hp * grow, maxHp: m.hp * grow, atk: m.atk * grow, armor: 60 + this.time / 20, as: 0.8, range: m.r + 90,
            speed: 330, baseSpeed: 330, aggro: null, face: Math.PI / 2 });
        });
        this.emit('campSpawn', c);
      };
      if (delay > 0) { c.nextSpawn = this.time + delay; this.later(delay, make); } else make();
    }

    // ------------ queries ------------
    alive(u) { return u && !u.dead && !(u.kind === 'hero' && u.respawnT > 0); }
    targetable(u) { return this.alive(u) && !this.hasEff(u, 'invuln'); }
    structureVulnerable(s) {
      if (s.kind === 'tower') {
        if (s.tier === 1) return true;
        const teamTowers = this.units.filter((u) => u.kind === 'tower' && u.team === s.team && !u.dead);
        if (s.tier === 2) return !teamTowers.some((t) => t.lane === s.lane && t.tier === 1);
        return this.units.some((u) => u.kind === 'tower' && u.team === s.team && u.tier === 2 && u.dead);
      }
      if (s.kind === 'crystal') return !this.units.some((u) => u.kind === 'tower' && u.team === s.team && u.tier === 3 && !u.dead);
      return true;
    }
    canHit(src, t) {
      if (!this.targetable(t)) return false;
      if (t.team === src.team) return false;
      if ((t.kind === 'tower' || t.kind === 'crystal') && !this.structureVulnerable(t)) return false;
      return true;
    }
    visibleTo(u, team) {
      if (u.team === team || u.kind !== 'hero') return true;
      if (u.bush < 0 || u.revealT > this.time) return true;
      for (const o of this.heroes) if (o.team === team && this.alive(o) && (o.bush === u.bush || hyp(o.x - u.x, o.y - u.y) < 260)) return true;
      return false;
    }
    enemiesIn(team, x, y, r, opt = {}) {
      const out = [];
      for (const u of this.units) {
        if (u.team === team || !this.targetable(u)) continue;
        if (!opt.structures && (u.kind === 'tower' || u.kind === 'crystal')) continue;
        if (opt.heroes && u.kind !== 'hero') continue;
        if (hyp(u.x - x, u.y - y) <= r + u.r) out.push(u);
      }
      return out;
    }
    alliesIn(team, x, y, r, heroesOnly = true) {
      return this.units.filter((u) => u.team === team && this.alive(u) && (!heroesOnly || u.kind === 'hero') && hyp(u.x - x, u.y - y) <= r + u.r);
    }
    enemiesInLine(team, x1, y1, x2, y2, w) {
      return this.units.filter((u) => u.team !== team && this.targetable(u) && u.kind !== 'tower' && u.kind !== 'crystal' && SR.segDist(u.x, u.y, x1, y1, x2, y2) <= w / 2 + u.r);
    }

    // ------------ effects ------------
    addEff(u, e) {
      e.until = this.time + e.t;
      if (e.k === 'stun' || e.k === 'root') { u.recall = null; if (this.hasEff(u, 'unstoppable')) return; }
      if (e.k === 'slow' && this.hasEff(u, 'unstoppable')) return;
      const same = u.effects.find((x) => x.k === e.k && x.src === e.src);
      if (same && e.k !== 'burn') { same.until = Math.max(same.until, e.until); if (e.v !== undefined) same.v = Math.max(same.v, e.v); }
      else u.effects.push(e);
      if (u.kind === 'hero') this.recalc(u);
    }
    hasEff(u, k) { for (const e of u.effects) if (e.k === k) return e; return null; }
    speedOf(u) {
      let s = u.baseSpeed || u.speed, slow = 0, haste = 0;
      for (const e of u.effects) { if (e.k === 'slow') slow = Math.max(slow, e.v); if (e.k === 'haste') haste += e.v; }
      return s * (1 + haste) * (1 - slow);
    }
    canAct(u) { return !this.hasEff(u, 'stun') && !u.dash && !u.leap; }
    canMove(u) { return this.canAct(u) && !this.hasEff(u, 'root') && !u.channel; }

    shieldUnit(u, amt, dur, src) {
      amt *= src && src.healPow ? src.healPow : 1;
      u.shield = Math.max(u.shield, amt); u.shieldMax = Math.max(u.shield, u.shieldMax || 0); u.shieldUntil = this.time + dur;
      this.emit('shield', { u });
    }
    heal(src, u, amt) {
      if (!this.alive(u)) return;
      amt *= src && src.healPow ? src.healPow : 1;
      const before = u.hp; u.hp = Math.min(u.maxHp, u.hp + amt);
      const got = u.hp - before;
      if (got > 1) this.emit('heal', { u, amt: got });
    }

    // ------------ damage ------------
    dmg(src, t, amt, type = 'phys', o = {}) {
      if (!this.targetable(t) || this.over) return 0;
      if (src && src.team === t.team) return 0;
      if (t.kind === 'tower' || t.kind === 'crystal') {
        if (!this.structureVulnerable(t)) return 0;
        // backdoor protection: structures take less when no enemy minions are near
        const minionsNear = this.units.some((u) => u.kind === 'minion' && u.team !== t.team && !u.dead && hyp(u.x - t.x, u.y - t.y) < t.range);
        if (!minionsNear && src && src.kind === 'hero') amt *= 0.55;
        if (src && src.kind === 'minion' && src.type === 'siege') amt *= 2;
        if (o.skill) amt *= 0.4;
      }
      let crit = false;
      if (o.canCrit && src && src.crit && Math.random() < src.crit) { amt *= 1.75; crit = true; }
      if (o.forceCrit) { amt *= 1.75; crit = true; }
      if (src && src.kind === 'hero') {
        if (src.team === RED && !src.isPlayer) amt *= { easy: 0.8, normal: 0.95, hard: 1.12 }[this.diff];
        if (src.team === BLUE && t.kind === 'hero' && t.team === RED) amt *= { easy: 1.1, normal: 1, hard: 0.95 }[this.diff];
      }
      if (type !== 'true') {
        const armor = type === 'magic' ? t.armor * 0.75 : t.armor;
        amt *= 600 / (600 + Math.max(0, armor));
      }
      const dr = this.hasEff(t, 'dr'); if (dr) amt *= 1 - dr.v;
      amt = Math.max(1, Math.round(amt));
      let dealt = amt;
      if (t.shield > 0) { const a = Math.min(t.shield, amt); t.shield -= a; amt -= a; }
      t.hp -= amt;
      t.lastDmgT = this.time; t.anim.hit = 0.18;
      if (t.recall) { t.recall = null; this.emit('recallCancel', { u: t }); }
      if (src) {
        if (src.kind === 'hero') {
          src.dmgDealt += dealt; src.lastFightT = this.time; src.revealT = this.time + 1.2;
          if (t.kind === 'hero') { t.hitBy[src.id] = this.time; t.lastHeroHitT = this.time; }
          if (o.lifesteal !== false && src.ls) this.heal(null, src, dealt * src.ls * (o.skill ? 0.35 : 1));
          // tower aggro: hitting an enemy hero inside their tower's range draws its fire
          if (t.kind === 'hero') for (const tw of this.units) if ((tw.kind === 'tower' || tw.kind === 'crystal') && tw.team === t.team && !tw.dead && hyp(tw.x - src.x, tw.y - src.y) < tw.range) { tw.target = src; tw.aggroT = this.time + 2.5; }
        }
        if (t.kind === 'hero') t.dmgTaken += dealt;
        if (t.kind === 'monster' && (!t.aggro || !this.alive(t.aggro))) t.aggro = src;
        if (t.kind === 'minion' && src.kind === 'hero' && Math.random() < 0.3) { t.target = src; }
        t.lastAttacker = src;
      }
      this.emit('damage', { src, t, amt: dealt, type, crit });
      if (t.hp <= 0) this.kill(t, src);
      return dealt;
    }

    giveGold(h, g, show) { h.gold += g; h.totalGold += g; if (show) this.emit('gold', { u: h, g }); }
    giveXp(h, xp) {
      if (h.level >= SR.MAX_LEVEL) return;
      h.xp += xp;
      while (h.level < SR.MAX_LEVEL && h.xp >= SR.xpForLevel(h.level)) {
        h.xp -= SR.xpForLevel(h.level); h.level++;
        this.recalc(h); h.hp = Math.min(h.maxHp, h.hp + h.d.hpG);
        this.emit('levelup', { u: h });
      }
    }
    shareXp(team, x, y, xp, exclude) {
      const near = this.heroes.filter((h) => h.team === team && this.alive(h) && hyp(h.x - x, h.y - y) < 1300);
      for (const h of near) this.giveXp(h, (xp * (near.length > 1 ? 1.25 : 1)) / near.length);
      return near;
    }

    kill(t, src) {
      if (t.dead) return;
      t.hp = 0;
      const killerHero = src && src.kind === 'hero' ? src : null;
      const enemyTeam = t.team === BLUE ? RED : t.team === RED ? BLUE : (src ? src.team : -1);
      if (t.kind === 'hero') {
        t.respawnT = Math.min(32, 5 + t.level * 1.5 + this.time / 120);
        t.kda[1]++; t.streak = 0; t.recall = null; t.effects = t.effects.filter((e) => false); t.shield = 0; t.dash = null; t.leap = null; t.channel = null;
        this.kills[enemyTeam]++;
        // last hit credit: hero, or the most recent hero who hit them
        let k = killerHero;
        if (!k) { let best = -1; for (const id in t.hitBy) if (this.time - t.hitBy[id] < 10 && t.hitBy[id] > best) { best = t.hitBy[id]; k = this.units.find((u) => u.id == id); } }
        const assists = [];
        for (const id in t.hitBy) {
          if (this.time - t.hitBy[id] > 10) continue;
          const a = this.units.find((u) => u.id == id);
          if (a && a !== k && a.team !== t.team) assists.push(a);
        }
        // supports who healed/shielded nearby also assist
        for (const h of this.heroes) if (h.team === enemyTeam && h !== k && !assists.includes(h) && this.alive(h) && hyp(h.x - t.x, h.y - t.y) < 900) assists.push(h);
        if (k) {
          k.kda[0]++; k.streak++;
          k.multi = this.time - k.lastKillT < 12 ? k.multi + 1 : 1; k.lastKillT = this.time;
          this.giveGold(k, 220 + Math.min(300, t.streak * 40) + t.level * 8, true);
          // steal jungle buffs
          for (const b of ['buffRed', 'buffBlue']) { const e = this.hasEff(t, b); if (e) this.addEff(k, { k: b, t: e.until - this.time }); }
        }
        for (const a of assists) { a.kda[2]++; this.giveGold(a, 90, a.isPlayer); }
        this.shareXp(enemyTeam, t.x, t.y, 140 + t.level * 32);
        const fb = !this.firstBlood; this.firstBlood = true;
        this.emit('heroKill', { killer: k, victim: t, assists, firstBlood: fb });
        const allDead = this.heroes.filter((h) => h.team === t.team).every((h) => !this.alive(h) || h === t);
        if (allDead && k) this.emit('announce', { text: '团灭！', sub: `${SR.TEAM_NAME[k.team]}击败了全部敌方英雄`, team: k.team, big: true });
        return; // heroes are not removed
      }
      t.dead = true; t.deathT = this.time;
      if (t.kind === 'minion') {
        if (killerHero) { killerHero.cs++; this.giveGold(killerHero, t.gold, killerHero.isPlayer); }
        const near = this.shareXp(enemyTeam, t.x, t.y, t.xpv);
        if (!killerHero) for (const h of near) this.giveGold(h, Math.round((t.gold * 0.45) / near.length), false);
      } else if (t.kind === 'monster') {
        const c = t.camp;
        if (killerHero) {
          this.giveGold(killerHero, t.gold, killerHero.isPlayer);
          this.giveXp(killerHero, t.xp * 0.7); this.shareXp(killerHero.team, t.x, t.y, t.xp * 0.3);
          if (t.buff) this.addEff(killerHero, { k: t.buff, t: 75 });
          if (t.epic) {
            const team = killerHero.team;
            for (const h of this.heroes) if (h.team === team) this.giveGold(h, 140, h.isPlayer);
            if (t.epic === 'dragon') { this.teamBuff[team].dragon = this.time + 90; for (const h of this.heroes) if (h.team === team) this.recalc(h); }
            if (t.epic === 'golem') { this.teamBuff[team].golem = this.time + 120; }
            this.emit('announce', { text: t.epic === 'dragon' ? '炽翼龙已被击败' : '岩甲巨像已被击败', sub: t.epic === 'dragon' ? `${SR.TEAM_NAME[team]}全员 +140 金币，攻击提升 12%` : `${SR.TEAM_NAME[team]}三路将出现岩甲先锋`, team });
          }
        }
        c.alive--;
        if (c.alive <= 0) this.spawnCamp(c, t.epic ? 180 : t.buff ? 90 : 60);
      } else if (t.kind === 'tower') {
        this.towersDown[t.team]++;
        for (const h of this.heroes) if (h.team === enemyTeam) this.giveGold(h, 160, h.isPlayer);
        if (killerHero) this.giveGold(killerHero, 100, false);
        this.emit('towerDown', { t, killer: killerHero, team: enemyTeam });
      } else if (t.kind === 'crystal') {
        this.over = true; this.winner = enemyTeam;
        this.emit('crystalDown', { t });
        this.emit('gameOver', { winner: enemyTeam });
      }
      this.emit('death', { u: t, src });
    }

    // ------------ basic attacks ------------
    basicAttack(u, t) {
      u.atkCd = 1 / (u.as || 1);
      u.anim.atk = 0.28; u.face = Math.atan2(t.y - u.y, t.x - u.x);
      const ranged = u.range > 250;
      const doHit = () => {
        if (!this.alive(t) || !this.alive(u) && u.kind !== 'tower') return;
        let amt = u.atk;
        const o = { canCrit: u.kind === 'hero', basic: true };
        if (u.kind === 'hero') {
          const nc = this.hasEff(u, 'nextCrit'); if (nc) { o.forceCrit = true; u.effects.splice(u.effects.indexOf(nc), 1); }
          if (t.kind === 'monster') amt *= 1.15;
        }
        if (u.kind === 'tower' || u.kind === 'crystal') {
          if (t.kind === 'minion') amt = t.maxHp * (t.type === 'siege' ? 0.22 : t.type === 'golem' ? 0.12 : 0.46);
          else if (t.kind === 'hero') { amt *= 1 + Math.min(1.2, u.streak * 0.3); u.streak++; amt += this.time * 0.25; }
          this.dmg(u, t, amt, 'true'); return;
        }
        if (u.kind === 'minion' && t.kind === 'hero') amt *= 0.6;
        this.dmg(u, t, amt, u.d && u.d.magic ? 'magic' : 'phys', o);
        if (u.kind === 'hero' && this.hasEff(u, 'buffRed') && t.kind !== 'tower' && t.kind !== 'crystal') {
          this.addEff(t, { k: 'slow', v: 0.2, t: 1, src: 'redbuff' });
          this.addEff(t, { k: 'burn', t: 2, dps: 20 + u.level * 6, src: u, tick: 0 });
        }
        this.emit('hit', { u, t });
      };
      if (ranged) {
        const kind = u.kind === 'tower' || u.kind === 'crystal' ? 'towerShot' : u.kind === 'minion' ? (u.type === 'siege' ? 'siegeShot' : 'minionShot') : (u.d ? u.d.weapon : 'orb');
        this.projectiles.push({ kind, team: u.team, owner: u, x: u.x, y: u.y - (u.kind === 'tower' ? 150 : u.kind === 'crystal' ? 120 : 34), target: t, speed: u.kind === 'tower' || u.kind === 'crystal' ? 1300 : 1500, homing: true, onHit: doHit, t: 0 });
      } else {
        this.later(0.12, doHit);
      }
      this.emit('attack', { u, t });
    }

    // ------------ movement ------------
    moveToward(u, x, y, dt, stopDist = 0) {
      const dx = x - u.x, dy = y - u.y, d = hyp(dx, dy);
      if (d <= stopDist + 1) return true;
      const sp = this.speedOf(u) * dt;
      const step = Math.min(sp, d - stopDist);
      u.vx = (dx / d) * step / dt; u.vy = (dy / d) * step / dt;
      u.x += (dx / d) * step; u.y += (dy / d) * step;
      u.face = Math.atan2(dy, dx); u.moving = true;
      return false;
    }
    // AI-friendly: follows an A* path, recomputed when the goal moves
    navTo(u, x, y, dt, stopDist = 0) {
      if (!u.nav || hyp(u.nav.gx - x, u.nav.gy - y) > 120 || this.time > u.nav.t + 2) {
        u.nav = { gx: x, gy: y, t: this.time, pts: findPath(u.x, u.y, x, y) };
      }
      const pts = u.nav.pts;
      while (pts.length > 1 && hyp(pts[0].x - u.x, pts[0].y - u.y) < 40) pts.shift();
      const p = pts[0] || { x, y };
      const last = pts.length <= 1;
      return this.moveToward(u, p.x, p.y, dt, last ? stopDist : 0) && last;
    }
    resolveCollisions(dt) {
      const movers = this.units.filter((u) => this.alive(u) && (u.kind === 'hero' || u.kind === 'minion' || u.kind === 'monster'));
      for (const u of movers) {
        if (u.leap) continue;
        for (const o of SR.OBSTACLES) {
          const dx = u.x - o.x, dy = u.y - o.y, d = hyp(dx, dy), m = o.r + u.r * 0.7;
          if (d < m && d > 0.01) { u.x = o.x + (dx / d) * m; u.y = o.y + (dy / d) * m; }
        }
        // soft separation
        for (const o of movers) {
          if (o === u || o.leap || o.team !== u.team && u.kind === 'hero') continue;
          const dx = u.x - o.x, dy = u.y - o.y, d = hyp(dx, dy), m = (u.r + o.r) * 0.8;
          if (d < m && d > 0.01) { const push = ((m - d) / m) * 120 * dt; u.x += (dx / d) * push; u.y += (dy / d) * push; }
        }
        u.x = clamp(u.x, 90, SR.MAP - 90); u.y = clamp(u.y, 90, SR.MAP - 90);
        if (u.kind === 'hero') {
          u.bush = -1;
          for (const b of SR.BUSHES) if (hyp(b.x - u.x, b.y - u.y) < b.r) { u.bush = b.id; break; }
        }
      }
    }

    // ------------ main tick ------------
    update(dt) {
      if (this.over) { this.updateProjectiles(dt); return; }
      this.time += dt;
      // timers
      for (let i = this.timers.length - 1; i >= 0; i--) { const tm = this.timers[i]; if (this.time >= tm.t) { this.timers.splice(i, 1); tm.fn(); } }
      if (this.time >= this.nextWave) { this.spawnWave(); this.nextWave += 26; }
      // passive gold
      this.goldAcc = (this.goldAcc || 0) + dt;
      if (this.goldAcc >= 1) { this.goldAcc -= 1; for (const h of this.heroes) if (this.time > 15) this.giveGold(h, 4, false); }

      for (const u of this.units) {
        if (u.dead) continue;
        u.moving = false;
        for (const k in u.anim) if (k !== 'walk' && u.anim[k] > 0) u.anim[k] -= dt;
        // effects tick
        let changed = false;
        // burn ticks can kill, and a kill clears the array, so tick a snapshot
        for (const e of u.effects.slice()) {
          if (e.k === 'burn' && this.alive(u)) { e.tick = (e.tick || 0) + dt; if (e.tick >= 0.5) { e.tick -= 0.5; this.dmg(e.src && e.src.kind ? e.src : null, u, e.dps * 0.5, 'magic', { lifesteal: false }); } }
        }
        if (u.effects.some((e) => this.time >= e.until)) { u.effects = u.effects.filter((e) => this.time < e.until); changed = true; }
        if (changed && u.kind === 'hero') this.recalc(u);
        if (u.shield > 0 && this.time > u.shieldUntil) u.shield = 0;
        if (u.atkCd > 0) u.atkCd -= dt;
        if (u.kind === 'hero') this.updateHero(u, dt);
        else if (u.kind === 'minion') this.updateMinion(u, dt);
        else if (u.kind === 'tower' || u.kind === 'crystal') this.updateTower(u, dt);
        else if (u.kind === 'monster') this.updateMonster(u, dt);
        if (u.moving) u.anim.walk += dt * 9;
      }
      this.resolveCollisions(dt);
      this.updateProjectiles(dt);
      // cleanup
      if (this.units.length > 40) this.units = this.units.filter((u) => !u.dead || this.time - u.deathT < 1.2 || u.kind === 'tower' || u.kind === 'crystal');
    }

    updateHero(h, dt) {
      if (h.respawnT > 0) {
        h.respawnT -= dt;
        if (h.respawnT <= 0) {
          const f = SR.FOUNTAIN[h.team]; h.x = f.x; h.y = f.y; h.hp = h.maxHp; h.respawnT = 0; h.nav = null;
          this.emit('respawn', { u: h });
        }
        return;
      }
      for (let i = 0; i < 3; i++) if (h.cds[i] > 0) h.cds[i] -= dt;
      for (const k in h.spellCd) if (h.spellCd[k] > 0) h.spellCd[k] -= dt;
      // regen + fountain
      const f = SR.FOUNTAIN[h.team], ef = SR.FOUNTAIN[1 - h.team];
      const inBase = hyp(h.x - f.x, h.y - f.y) < 650;
      let reg = h.maxHp * (0.002 + h.regen) + (this.time - h.lastDmgT > 5 ? h.maxHp * 0.004 : 0);
      if (inBase) reg += h.maxHp * 0.16;
      if (h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + reg * dt);
      if (hyp(h.x - ef.x, h.y - ef.y) < 650) this.dmg(null, h, 1600 * dt, 'true');
      if (!this.alive(h)) return;
      // dash / leap
      if (h.dash) {
        const D = h.dash; const step = D.speed * dt; const dx = D.x - h.x, dy = D.y - h.y, d = hyp(dx, dy);
        if (d <= step) { h.x = D.x; h.y = D.y; h.dash = null; D.end && D.end(); }
        else { h.x += (dx / d) * step; h.y += (dy / d) * step; h.face = Math.atan2(dy, dx); D.tick && D.tick(); }
        for (const o of SR.OBSTACLES) if (h.dash && hyp(h.x - o.x, h.y - o.y) < o.r + h.r * 0.5) { const end = h.dash.end; h.dash = null; end && end(); }
        return;
      }
      if (h.leap) {
        const L = h.leap; L.t += dt; const k = Math.min(1, L.t / L.dur);
        h.x = L.sx + (L.x - L.sx) * k; h.y = L.sy + (L.y - L.sy) * k; h.z = Math.sin(k * Math.PI) * L.h;
        if (k >= 1) { h.leap = null; h.z = 0; L.end && L.end(); }
        return;
      }
      if (h.recall) {
        if (h.moving || this.time - h.lastDmgT < 0.1) h.recall = null;
        else if (this.time >= h.recall.until) { h.recall = null; h.x = f.x; h.y = f.y; h.nav = null; this.emit('recallDone', { u: h }); }
      }
      if (h.channel) { if (this.time >= h.channel.until) h.channel = null; else return; }
      if (h.isBot) SR.AI.update(this, h, dt);
      else this.updatePlayerHero(h, dt);
      // shop: bots buy anywhere
      if (h.isBot) this.autoBuy(h);
    }

    updatePlayerHero(h, dt) {
      const inp = this.input || {};
      if (!this.canAct(h)) return;
      if (inp.move && (inp.move.x || inp.move.y) && this.canMove(h)) {
        const m = inp.move; const len = Math.min(1, hyp(m.x, m.y));
        const sp = this.speedOf(h) * dt * len; const a = Math.atan2(m.y, m.x);
        h.x += Math.cos(a) * sp; h.y += Math.sin(a) * sp; h.face = a; h.moving = true; h.recall = null;
        h.attackTarget = null;
        if (!inp.attack) return;
      }
      if (inp.attack) {
        let t = h.attackTarget;
        if (!t || !this.canHit(h, t) || hyp(t.x - h.x, t.y - h.y) > h.range + 450 || !this.visibleTo(t, h.team)) t = this.autoTarget(h, h.range + 300, inp.attackMode);
        h.attackTarget = t;
      }
      const t = h.attackTarget;
      if (t && this.canHit(h, t) && this.visibleTo(t, h.team)) {
        const d = hyp(t.x - h.x, t.y - h.y) - t.r;
        if (d <= h.range) { if (h.atkCd <= 0) this.basicAttack(h, t); else h.face = Math.atan2(t.y - h.y, t.x - h.x); }
        else if (this.canMove(h) && inp.attack) this.moveToward(h, t.x, t.y, dt, h.range + t.r - 10);
      } else h.attackTarget = null;
      if (!inp.attack && h.atkCd <= 0) h.attackTarget = null;
    }

    autoTarget(h, range, mode) {
      let best = null, bs = 1e9;
      for (const u of this.units) {
        if (!this.canHit(h, u) || !this.visibleTo(u, h.team)) continue;
        const d = hyp(u.x - h.x, u.y - h.y) - u.r; if (d > range) continue;
        let s = d;
        if (mode === 'tower') { if (u.kind !== 'tower' && u.kind !== 'crystal') s += 3000; }
        else if (mode === 'minion') { if (u.kind === 'hero') s += 3000; if (u.kind === 'minion') s -= (1 - u.hp / u.maxHp) * 300; }
        else { if (u.kind === 'hero') s -= 400; if (u.kind === 'tower' || u.kind === 'crystal') s += 200; }
        if (s < bs) { bs = s; best = u; }
      }
      return best;
    }

    updateMinion(m, dt) {
      if (!this.canAct(m)) return;
      let t = m.target;
      if (t && (!this.canHit(m, t) || hyp(t.x - m.x, t.y - m.y) > 750 || (t.kind === 'hero' && !this.visibleTo(t, m.team)))) t = m.target = null;
      if (!t || this.time > m.aggroT) {
        // nearest enemy, minions first
        let best = null, bs = 1e9;
        for (const u of this.units) {
          if (!this.canHit(m, u)) continue;
          const d = hyp(u.x - m.x, u.y - m.y); if (d > 520) continue;
          if (u.kind === 'hero' && !this.visibleTo(u, m.team)) continue;
          const s = d + (u.kind === 'hero' ? 350 : 0) + (u.kind === 'monster' ? 5000 : 0);
          if (s < bs) { bs = s; best = u; }
        }
        if (best && best.kind === 'monster') best = null;
        if (best !== t) m.target = t = best;
        m.aggroT = this.time + 1;
      }
      if (t) {
        const d = hyp(t.x - m.x, t.y - m.y) - t.r;
        if (d <= m.range) { if (m.atkCd <= 0) this.basicAttack(m, t); m.face = Math.atan2(t.y - m.y, t.x - m.x); }
        else if (this.canMove(m)) this.moveToward(m, t.x, t.y, dt, m.range + t.r - 10);
        return;
      }
      if (!this.canMove(m)) return;
      const p = m.path[m.wp];
      if (!p) return;
      if (this.moveToward(m, p.x, p.y, dt, 30)) m.wp = Math.min(m.path.length - 1, m.wp + 1);
      if (m.wp === m.path.length - 1) { // final stretch: march on the crystal
        const c = SR.CRYSTAL[1 - m.team]; this.moveToward(m, c.x, c.y, dt, 200);
      }
    }

    updateTower(t, dt) {
      if (t.kind === 'crystal') t.anim.walk += dt;
      let tg = t.target;
      const inRange = (u) => this.canHit(t, u) && hyp(u.x - t.x, u.y - t.y) <= t.range + u.r && u.kind !== 'monster' && this.visibleTo(u, t.team);
      if (tg && (!inRange(tg) || (tg.kind === 'hero' && !(t.aggroT > this.time) && this.units.some((u) => u.kind === 'minion' && inRange(u))))) {
        if (!inRange(tg)) { tg = t.target = null; }
      }
      if (!tg) {
        t.streak = 0;
        let best = null, bs = 1e9;
        for (const u of this.units) {
          if (u.kind === 'tower' || u.kind === 'crystal' || !inRange(u)) continue;
          const s = hyp(u.x - t.x, u.y - t.y) + (u.kind === 'hero' ? 2000 : 0);
          if (s < bs) { bs = s; best = u; }
        }
        t.target = tg = best;
      }
      if (tg && tg.kind !== 'hero') t.streak = 0;
      if (tg && t.atkCd <= 0) { this.basicAttack(t, tg); t.atkCd = 1.1; }
    }

    updateMonster(m, dt) {
      const home = hyp(m.x - m.homeX, m.y - m.homeY);
      let t = m.aggro;
      if (t && (!this.alive(t) || home > 820 || hyp(t.x - m.homeX, t.y - m.homeY) > 900)) { m.aggro = t = null; m.returning = true; }
      if (m.returning) {
        m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.25 * dt);
        if (this.moveToward(m, m.homeX, m.homeY, dt, 5)) { m.returning = false; m.face = Math.PI / 2; }
        m.effects = m.effects.filter((e) => e.k !== 'burn');
        return;
      }
      if (!t) { if (home > 10) this.moveToward(m, m.homeX, m.homeY, dt, 5); else if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.1 * dt); return; }
      if (!this.canAct(m)) return;
      const d = hyp(t.x - m.x, t.y - m.y) - t.r;
      if (d <= m.range) {
        m.face = Math.atan2(t.y - m.y, t.x - m.x);
        if (m.atkCd <= 0) {
          m.atkCd = 1 / m.as; m.anim.atk = 0.45;
          this.later(0.3, () => {
            if (!this.alive(m) || !this.alive(t)) return;
            if (m.epic) { // epic monsters hit an area
              for (const u of this.enemiesIn(NEUTRAL, t.x, t.y, 160)) if (u.kind === 'hero' || u.kind === 'minion') this.dmg(m, u, m.atk, 'phys');
              this.emit('slam', { x: t.x, y: t.y, r: 160, epic: m.epic });
            } else this.dmg(m, t, m.atk, 'phys');
          });
        }
      } else if (this.canMove(m)) this.moveToward(m, t.x, t.y, dt, m.range + t.r - 10);
    }

    updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]; p.t += dt;
        if (p.homing) {
          const t = p.target;
          const tx = t.x, ty = t.y - (t.kind === 'hero' ? 30 : 10);
          const dx = tx - p.x, dy = ty - p.y, d = hyp(dx, dy), st = p.speed * dt;
          p.ang = Math.atan2(dy, dx);
          if (d <= st || p.t > 3) { this.projectiles.splice(i, 1); if (!t.dead) p.onHit(); this.emit('projHit', p); continue; }
          p.x += (dx / d) * st; p.y += (dy / d) * st;
        } else {
          const st = p.speed * dt; p.x += Math.cos(p.ang) * st; p.y += Math.sin(p.ang) * st; p.dist = (p.dist || 0) + st;
          let done = p.dist >= p.range;
          if (!done) {
            for (const u of this.units) {
              if (u.team === p.team || !this.targetable(u) || u.kind === 'tower' || u.kind === 'crystal') continue;
              if (p.hit && p.hit.has(u)) continue;
              if (hyp(u.x - p.x, u.y - p.y) <= u.r + p.radius) {
                if (p.heroesOnly && u.kind !== 'hero') continue;
                (p.hit = p.hit || new Set()).add(u);
                p.onHit && p.onHit(u, p);
                if (!p.pierce) { done = true; break; }
              }
            }
          }
          if (done) { this.projectiles.splice(i, 1); p.onEnd && p.onEnd(p); }
        }
      }
    }

    // ------------ player-facing actions ------------
    castSkill(h, i, aim) {
      const sk = SR.SKILLS[h.key][i];
      if (!this.alive(h) || h.cds[i] > 0 || !this.canAct(h) || this.over) return false;
      if (i === 2 && h.level < 4) return false;
      if (this.hasEff(h, 'stun')) return false;
      h.recall = null;
      const a = this.resolveAim(h, sk, aim);
      h.face = Math.atan2(a.y - h.y, a.x - h.x) || h.face;
      h.cds[i] = sk.cd * (1 - h.cdr);
      h.anim.cast = 0.35;
      sk.cast(this, h, a, sk);
      h.lastFightT = this.time;
      this.emit('cast', { u: h, sk, i, aim: a });
      return true;
    }
    // aim: {x,y} absolute world point (already chosen), or null => auto-aim
    resolveAim(h, sk, aim) {
      if (sk.aim === 'self') return { x: h.x, y: h.y };
      if (!aim) {
        const t = this.autoTarget(h, sk.range + 150, 'hero');
        if (t) aim = { x: t.x, y: t.y }; else aim = { x: h.x + Math.cos(h.face) * sk.range, y: h.y + Math.sin(h.face) * sk.range };
      }
      let dx = aim.x - h.x, dy = aim.y - h.y, d = hyp(dx, dy) || 1;
      if (sk.aim === 'dir') { return { x: h.x + (dx / d) * sk.range, y: h.y + (dy / d) * sk.range, dirX: dx / d, dirY: dy / d }; }
      const r = Math.min(d, sk.range);
      return { x: h.x + (dx / d) * r, y: h.y + (dy / d) * r, dirX: dx / d, dirY: dy / d };
    }
    flash(h, dir) {
      if (!this.alive(h) || h.spellCd.flash > 0 || !this.canAct(h) || this.hasEff(h, 'stun')) return false;
      let a = dir ? Math.atan2(dir.y, dir.x) : h.face;
      const from = { x: h.x, y: h.y };
      let dist = 380;
      let nx = h.x + Math.cos(a) * dist, ny = h.y + Math.sin(a) * dist;
      for (const o of SR.OBSTACLES) if (hyp(nx - o.x, ny - o.y) < o.r + h.r) { const dx = nx - o.x, dy = ny - o.y, d = hyp(dx, dy) || 1; nx = o.x + (dx / d) * (o.r + h.r + 2); ny = o.y + (dy / d) * (o.r + h.r + 2); }
      h.x = clamp(nx, 90, SR.MAP - 90); h.y = clamp(ny, 90, SR.MAP - 90); h.face = a; h.spellCd.flash = 90; h.recall = null; h.nav = null;
      this.emit('flash', { u: h, from });
      return true;
    }
    healSpell(h) {
      if (!this.alive(h) || h.spellCd.heal > 0) return false;
      h.spellCd.heal = 75;
      this.heal(null, h, h.maxHp * 0.15);
      this.addEff(h, { k: 'haste', v: 0.25, t: 2, src: 'heal' });
      this.later(1, () => this.heal(null, h, h.maxHp * 0.05));
      this.later(2, () => this.heal(null, h, h.maxHp * 0.05));
      this.emit('healSpell', { u: h });
      return true;
    }
    startRecall(h) {
      if (!this.alive(h) || h.recall || h.dash || h.leap) return false;
      const f = SR.FOUNTAIN[h.team]; if (hyp(h.x - f.x, h.y - f.y) < 500) return false;
      h.recall = { until: this.time + 6, start: this.time }; h.attackTarget = null;
      this.emit('recall', { u: h });
      return true;
    }
    nextItem(h) { return h.d.build.find((k) => !h.items.includes(k)); }
    buy(h, k) {
      const it = SR.ITEMS[k]; if (!it || h.gold < it.price || h.items.includes(k)) return false;
      if (h.items.length >= SR.MAX_ITEMS) {
        // replace a starter component if full
        const starter = h.items.findIndex((x) => SR.ITEMS[x].price <= 700 && x !== 'boots');
        if (starter < 0) return false;
        h.gold += Math.round(SR.ITEMS[h.items[starter]].price * 0.6); h.items.splice(starter, 1);
      }
      h.gold -= it.price; h.items.push(k); this.recalc(h);
      this.emit('buy', { u: h, k });
      return true;
    }
    sell(h, k) {
      const i = h.items.indexOf(k); if (i < 0) return false;
      h.items.splice(i, 1); h.gold += Math.round(SR.ITEMS[k].price * 0.6); this.recalc(h); return true;
    }
    autoBuy(h) {
      const k = this.nextItem(h);
      if (k && h.gold >= SR.ITEMS[k].price && h.items.length < SR.MAX_ITEMS) this.buy(h, k);
    }

    // helpers for skills
    dashTo(u, x, y, speed, o = {}) {
      x = clamp(x, 90, SR.MAP - 90); y = clamp(y, 90, SR.MAP - 90);
      const hit = new Set();
      u.dash = { x, y, speed, end: o.end, tick: o.onPass ? () => {
        for (const e of this.enemiesIn(u.team, u.x, u.y, o.width || 60)) if (!hit.has(e)) { hit.add(e); o.onPass(e); }
      } : null };
      u.recall = null; u.nav = null;
    }
    leapTo(u, x, y, dur, h, end) {
      x = clamp(x, 90, SR.MAP - 90); y = clamp(y, 90, SR.MAP - 90);
      for (const o of SR.OBSTACLES) if (hyp(x - o.x, y - o.y) < o.r + u.r) { const dx = x - o.x, dy = y - o.y, d = hyp(dx, dy) || 1; x = o.x + (dx / d) * (o.r + u.r + 2); y = o.y + (dy / d) * (o.r + u.r + 2); }
      u.leap = { sx: u.x, sy: u.y, x, y, t: 0, dur, h, end }; u.recall = null; u.nav = null;
    }
  }
  SR.Game = Game;
})(window.SR);
