// 星陨峡谷 — bot heroes: lane, jungle, roam, fight, retreat, recall, shop.
'use strict';
(function (SR) {
  const hyp = Math.hypot;
  const D = (a, b) => hyp(a.x - b.x, a.y - b.y);

  function laneProgress(team, lane, x, y) {
    // distance along the lane polyline from the team's own base
    const path = team === SR.BLUE ? SR.LANES[lane] : SR.LANES[lane].slice().reverse();
    let best = 1e9, acc = 0, prog = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], L = D(a, b);
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (L * L)));
      const px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t, d = hyp(x - px, y - py);
      if (d < best) { best = d; prog = acc + L * t; }
      acc += L;
    }
    return prog;
  }
  function pointAlong(team, lane, prog) {
    const path = team === SR.BLUE ? SR.LANES[lane] : SR.LANES[lane].slice().reverse();
    let acc = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], L = D(a, b);
      if (acc + L >= prog) { const t = (prog - acc) / L; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
      acc += L;
    }
    return path[path.length - 1];
  }
  SR.laneProgress = laneProgress; SR.pointAlong = pointAlong;

  const AI = {
    init(g, h) {
      const enemy = h.team === SR.RED;
      const diff = enemy ? g.diff : 'normal';
      h.ai = {
        think: Math.random() * 0.3, goal: null, target: null, retreat: false, campI: 0,
        react: { easy: 0.5, normal: 0.3, hard: 0.17 }[diff], aimErr: { easy: 140, normal: 70, hard: 25 }[diff],
        bold: { easy: 0.75, normal: 0.9, hard: 1.05 }[diff], skillUse: { easy: 0.55, normal: 0.8, hard: 1 }[diff],
        lastPos: { x: h.x, y: h.y }, stuckT: 0, roamT: 0,
      };
    },

    update(g, h, dt) {
      const ai = h.ai;
      ai.think -= dt;
      if (ai.think <= 0) { ai.think = ai.react * (0.8 + Math.random() * 0.4); this.decide(g, h); }
      this.act(g, h, dt);
      // stuck detection
      ai.stuckT += dt;
      if (ai.stuckT > 1.2) {
        if (ai.wantMove && D(h, ai.lastPos) < 25) { h.nav = null; ai.nudge = { a: Math.random() * Math.PI * 2, until: g.time + 0.5 }; }
        ai.lastPos = { x: h.x, y: h.y }; ai.stuckT = 0;
      }
    },

    enemyTowerThreat(g, h, x, y) {
      for (const t of g.units) {
        if ((t.kind !== 'tower' && t.kind !== 'crystal') || t.team === h.team || t.dead) continue;
        if (hyp(t.x - x, t.y - y) < t.range + 70) {
          const tanked = g.units.some((m) => m.kind === 'minion' && m.team === h.team && !m.dead && D(m, t) < t.range - 40);
          if (!tanked || t.target === h) return t;
        }
      }
      return null;
    },

    decide(g, h) {
      const ai = h.ai, hpR = h.hp / h.maxHp, f = SR.FOUNTAIN[h.team];
      ai.target = null; ai.goal = null; ai.mode = 'idle';
      const enemies = g.heroes.filter((e) => e.team !== h.team && g.alive(e) && g.visibleTo(e, h.team) && D(e, h) < 1300);
      const allies = g.heroes.filter((a) => a.team === h.team && a !== h && g.alive(a) && D(a, h) < 1100);
      const distBase = D(h, f);

      // ----- retreat / recall -----
      if (!ai.retreat && (hpR < 0.26 || (hpR < 0.42 && enemies.length > allies.length + 1))) ai.retreat = true;
      if (ai.retreat) {
        if (distBase < 500) { if (hpR > 0.93) ai.retreat = false; else { ai.mode = 'heal'; ai.goal = { x: f.x, y: f.y }; return; } }
        else {
          const close = enemies.filter((e) => D(e, h) < 900);
          if (hpR < 0.35 && h.spellCd.heal <= 0 && close.length) g.healSpell(h);
          if (close.length && hpR < 0.2 && h.spellCd.flash <= 0 && D(close[0], h) < 380) {
            const e = close[0]; g.flash(h, { x: h.x - e.x + (f.x - h.x) * 0.002, y: h.y - e.y + (f.y - h.y) * 0.002 });
          }
          if (!close.length && distBase > 1400) { if (!h.recall) g.startRecall(h); ai.mode = 'recall'; return; }
          ai.mode = 'flee'; ai.goal = { x: f.x, y: f.y }; return;
        }
      }
      if (h.recall) { ai.mode = 'recall'; return; }

      // ----- fight evaluation -----
      const power = (list) => list.reduce((s, u) => s + (u.hp / u.maxHp) * (0.6 + u.level * 0.1) * (1 + u.items.length * 0.12), 0);
      const nearE = enemies.filter((e) => D(e, h) < 1000);
      if (nearE.length) {
        const myP = power([h, ...allies.filter((a) => D(a, h) < 900)]) * ai.bold;
        const theirP = power(nearE);
        let best = null, bs = 1e9;
        for (const e of nearE) {
          const s = D(e, h) * 0.6 + (e.hp / e.maxHp) * 900 - (e.role === 'bot' || e.role === 'mid' ? 120 : 0);
          if (s < bs) { bs = s; best = e; }
        }
        const underTower = this.enemyTowerThreat(g, h, best.x, best.y);
        const kill = best.hp / best.maxHp < 0.3 && hpR > 0.35;
        const fight = (myP >= theirP * 0.9 || kill) && (!underTower || (kill && hpR > 0.6 && best.hp < h.atk * 4));
        if (fight) { ai.mode = 'fight'; ai.target = best; return; }
        if (theirP > myP * 1.3 && D(best, h) < 650) { ai.mode = 'kite'; ai.goal = { x: h.x + (h.x - best.x), y: h.y + (h.y - best.y) }; ai.goal = this.safeBack(g, h); return; }
      }

      // ----- help allies fighting nearby -----
      for (const a of g.heroes) {
        if (a.team !== h.team || a === h || !g.alive(a)) continue;
        const range = h.role === 'jungle' || h.role === 'support' ? 2200 : 1300;
        if (D(a, h) > range || g.time - (a.lastHeroHitT || -99) > 3) continue;
        const foe = g.heroes.find((e) => e.team !== h.team && g.alive(e) && g.visibleTo(e, h.team) && D(e, a) < 700);
        if (foe && hpR > 0.5 && !this.enemyTowerThreat(g, h, foe.x, foe.y)) { ai.mode = 'assist'; ai.goal = { x: foe.x, y: foe.y }; ai.target = D(foe, h) < 900 ? foe : null; return; }
      }

      // ----- role behaviour -----
      if (h.role === 'jungle') return this.jungle(g, h);
      if (h.role === 'support') {
        const carry = g.heroes.find((a) => a.team === h.team && a.role === 'bot' && g.alive(a) && !a.ai?.retreat);
        if (carry && g.time < 900) {
          ai.mode = 'follow';
          const back = { x: carry.x + (f.x - carry.x) * 0.06, y: carry.y + (f.y - carry.y) * 0.06 };
          ai.goal = back;
          const m = this.laneFarmTarget(g, h, 'bot', true);
          if (m && D(m, h) < h.range + 100) ai.target = m;
          return;
        }
      }
      // late game: group in mid when ahead / defend when towers fall
      const lane = g.time > 840 && h.role !== 'jungle' ? 'mid' : (h.lane === 'jungle' ? 'mid' : h.lane);
      this.laneFarm(g, h, lane);
    },

    safeBack(g, h) {
      const f = SR.FOUNTAIN[h.team];
      const dx = f.x - h.x, dy = f.y - h.y, d = hyp(dx, dy) || 1;
      return { x: h.x + (dx / d) * 500, y: h.y + (dy / d) * 500 };
    },

    laneFarmTarget(g, h, lane, harassOnly) {
      let best = null, bs = 1e9;
      for (const u of g.units) {
        if (u.kind !== 'minion' || u.team === h.team || !g.targetable(u)) continue;
        const d = D(u, h); if (d > h.range + 450) continue;
        if (this.enemyTowerThreat(g, h, u.x, u.y) && d > h.range) continue;
        const lastHit = u.hp < h.atk * 0.9;
        const s = d * 0.3 + (u.hp / u.maxHp) * 400 - (lastHit ? 600 : 0);
        if (s < bs) { bs = s; best = u; }
      }
      if (harassOnly && best && best.hp > h.atk * 1.2) return null;
      return best;
    },

    laneFarm(g, h, lane) {
      const ai = h.ai;
      ai.mode = 'lane';
      // front line: most advanced allied minion on this lane
      let front = null, fp = -1;
      for (const m of g.units) {
        if (m.kind !== 'minion' || m.team !== h.team || m.dead || m.lane !== lane) continue;
        const p = laneProgress(h.team, lane, m.x, m.y);
        if (p > fp) { fp = p; front = m; }
      }
      let anchor;
      if (front) anchor = pointAlong(h.team, lane, Math.max(0, fp - 180));
      else {
        // wait at the outermost own tower
        const towers = g.units.filter((t) => t.kind === 'tower' && t.team === h.team && !t.dead && t.lane === lane).sort((a, b) => a.tier - b.tier);
        const t = towers[0] || g.units.find((t) => t.kind === 'tower' && t.team === h.team && t.tier === 3 && !t.dead) || { x: SR.CRYSTAL[h.team].x, y: SR.CRYSTAL[h.team].y };
        const p = laneProgress(h.team, lane, t.x, t.y);
        anchor = pointAlong(h.team, lane, p + 120);
      }
      ai.goal = anchor;
      // attack minions / structures
      const m = this.laneFarmTarget(g, h, lane);
      if (m) { ai.target = m; return; }
      // siege: structure in range with allied minions tanking
      for (const t of g.units) {
        if ((t.kind !== 'tower' && t.kind !== 'crystal') || t.team === h.team || t.dead || !g.structureVulnerable(t)) continue;
        if (D(t, h) > h.range + 600) continue;
        const tanked = g.units.some((u) => u.kind === 'minion' && u.team === h.team && !u.dead && D(u, t) < t.range - 60);
        if (tanked && t.target !== h) { ai.target = t; return; }
      }
    },

    jungle(g, h) {
      const ai = h.ai;
      ai.mode = 'jungle';
      // epic objective once strong enough and allies are around
      const epics = g.units.filter((u) => u.kind === 'monster' && u.epic && !u.dead);
      for (const e of epics) {
        const helpers = g.heroes.filter((a) => a.team === h.team && g.alive(a) && D(a, e) < 1400).length;
        if (h.level >= 6 && (helpers >= 2 || h.level >= 10) && h.hp / h.maxHp > 0.6) { ai.target = e; return; }
      }
      // gank a lane where an enemy hero is low
      if (g.time > 90 && h.level >= 3 && h.hp / h.maxHp > 0.6 && (ai.roamT || 0) < g.time) {
        const prey = g.heroes.find((e) => e.team !== h.team && g.alive(e) && g.visibleTo(e, h.team) && e.hp / e.maxHp < 0.55 && D(e, h) < 2400 && !this.enemyTowerThreat(g, h, e.x, e.y));
        if (prey) { ai.goal = { x: prey.x, y: prey.y }; ai.mode = 'gank'; if (D(prey, h) < 800) ai.target = prey; return; }
      }
      // nearest living camp, own side first
      const camps = g.units.filter((u) => u.kind === 'monster' && !u.dead && !u.epic && (u.camp.side === h.team || g.time > 300));
      let best = null, bs = 1e9;
      for (const c of camps) {
        const s = D(c, h) + (c.camp.side === h.team ? 0 : 900) + (c.buff ? -200 : 0);
        if (s < bs) { bs = s; best = c; }
      }
      if (best) { ai.target = best; return; }
      ai.roamT = g.time + 20;
      this.laneFarm(g, h, 'mid');
    },

    // ---------- execution ----------
    act(g, h, dt) {
      const ai = h.ai;
      ai.wantMove = false;
      if (!g.canAct(h)) return;
      if (ai.mode === 'recall') return;
      if (ai.nudge && g.time < ai.nudge.until && g.canMove(h)) {
        g.moveToward(h, h.x + Math.cos(ai.nudge.a) * 100, h.y + Math.sin(ai.nudge.a) * 100, dt); return;
      }
      let t = ai.target;
      if (t && (!g.canHit(h, t) || !g.visibleTo(t, h.team))) t = ai.target = null;

      this.useSkills(g, h, t);
      if (!g.canAct(h) || h.dash || h.leap) return;

      if (t) {
        const d = D(t, h) - t.r;
        // stay out of enemy tower range when it would shoot us
        if (t.kind !== 'tower' && t.kind !== 'crystal' && ai.mode !== 'fight') {
          const tw = this.enemyTowerThreat(g, h, t.x, t.y);
          if (tw && d > h.range * 0.6) { ai.target = null; t = null; }
        }
        if (t) {
          if (d <= h.range) {
            if (h.atkCd <= 0) g.basicAttack(h, t);
            else if (h.range > 300 && t.kind === 'hero' && !t.d?.magic && t.range < 300 && D(t, h) < 260 && g.canMove(h)) {
              // kite melee heroes
              g.moveToward(h, h.x + (h.x - t.x), h.y + (h.y - t.y), dt); ai.wantMove = true;
            } else h.face = Math.atan2(t.y - h.y, t.x - h.x);
          } else if (g.canMove(h)) { ai.wantMove = true; g.navTo(h, t.x, t.y, dt, h.range + t.r - 15); }
          return;
        }
      }
      if (ai.goal && g.canMove(h)) {
        // never wander into an unguarded enemy tower
        const tw = this.enemyTowerThreat(g, h, ai.goal.x, ai.goal.y);
        let gx = ai.goal.x, gy = ai.goal.y;
        if (tw && ai.mode !== 'flee' && ai.mode !== 'heal') { const dx = gx - tw.x, dy = gy - tw.y, dd = hyp(dx, dy) || 1; gx = tw.x + (dx / dd) * (tw.range + 120); gy = tw.y + (dy / dd) * (tw.range + 120); }
        if (D({ x: gx, y: gy }, h) > 40) { ai.wantMove = true; g.navTo(h, gx, gy, dt, 20); }
      }
    },

    lead(g, h, t, speed) {
      const d = D(t, h);
      const tt = speed ? d / speed : 0.4;
      const err = h.ai.aimErr;
      return { x: t.x + (t.vx || 0) * tt * (t.moving ? 1 : 0) + (Math.random() - 0.5) * err, y: t.y + (t.vy || 0) * tt * (t.moving ? 1 : 0) + (Math.random() - 0.5) * err };
    },

    useSkills(g, h, t) {
      const ai = h.ai;
      if (Math.random() > ai.skillUse * 0.25) return; // reaction pacing
      const skills = SR.SKILLS[h.key];
      const hpR = h.hp / h.maxHp;
      const enemiesNear = (r) => g.enemiesIn(h.team, h.x, h.y, r, { heroes: true }).filter((e) => g.visibleTo(e, h.team));
      for (let i = 2; i >= 0; i--) {
        const sk = skills[i];
        if (h.cds[i] > 0 || (i === 2 && h.level < 4)) continue;
        const isHero = t && t.kind === 'hero';
        const isMon = t && t.kind === 'monster';
        const d = t ? D(t, h) : 1e9;
        // support utility
        if (h.key === 'qingluo' && i === 1) {
          const hurt = g.alliesIn(h.team, h.x, h.y, 500).some((a) => a.hp / a.maxHp < 0.6);
          if (hurt) { g.castSkill(h, i, null); return; }
          continue;
        }
        if (h.key === 'qingluo' && i === 2) {
          const fighting = g.alliesIn(h.team, h.x, h.y, 900).filter((a) => g.time - (a.lastHeroHitT || -99) < 2).length;
          if (fighting >= 2 || (fighting >= 1 && hpR < 0.5)) { g.castSkill(h, i, null); return; }
          continue;
        }
        if (sk.aim === 'self') {
          const near = enemiesNear(sk.radius || 300).length;
          if ((isHero && d < (sk.radius || 300) + 80) || (near > 0) || (isMon && d < 280 && i !== 2) || (h.key === 'liefeng' && i === 1 && t && d < 300)) { g.castSkill(h, i, null); return; }
          continue;
        }
        if (!t) continue;
        if (i === 2 && !isHero && !(isMon && t.epic)) continue; // save ultimates for heroes
        if (!isHero && !isMon) {
          // wave clear only for mages / when many minions
          const pack = g.enemiesIn(h.team, t.x, t.y, 220).length;
          if (pack < 3 || (h.key !== 'chiyan' && h.key !== 'mingdi' && h.key !== 'liefeng')) continue;
          if (this.enemyTowerThreat(g, h, t.x, t.y)) continue;
        }
        // mobility skills are engage tools: don't dash under towers
        if ((sk.name === '疾风斩' || sk.name === '裂地冲锋' || i === 2) && this.enemyTowerThreat(g, h, t.x, t.y) && !(t.hp / t.maxHp < 0.25 && hpR > 0.5)) continue;
        if (h.key === 'mingdi' && i === 1) { // tumble: use defensively or to reposition in fights
          if (isHero && d < 300) { const away = { x: h.x + (h.x - t.x), y: h.y + (h.y - t.y) }; g.castSkill(h, i, away); return; }
          if (isHero && d < h.range + 150) { g.castSkill(h, i, { x: t.x, y: t.y }); return; }
          continue;
        }
        const reach = sk.range + (sk.radius || 0) * 0.5;
        if (d <= reach * 0.95) {
          const speed = sk.name === '炎爆弹' ? 1250 : sk.name === '穿云箭' ? 2100 : sk.name === '藤缚' ? 1500 : 0;
          const aim = this.lead(g, h, t, speed);
          if (sk.name === '藤缚' && !isHero) continue;
          g.castSkill(h, i, aim);
          return;
        }
      }
    },
  };
  SR.AI = AI;
})(window.SR);
