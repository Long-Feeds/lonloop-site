// 星陨峡谷 — polish layer: death falls, hit-stop, ambient life, trails, camera feel.
// Hooks into Renderer/Game without touching their core logic.
'use strict';
(function (SR) {
  const TAU = Math.PI * 2, FX = SR.FX, P = SR.Renderer.prototype;
  const rand = (a, b) => a + Math.random() * (b - a);
  const hyp = Math.hypot;

  // ---------------- hit-stop ----------------
  SR.hitStopUntil = 0;
  SR.hitStop = function (ms) { const until = performance.now() + ms; if (until > SR.hitStopUntil) SR.hitStopUntil = until; };
  SR.timeScale = function () { return performance.now() < SR.hitStopUntil ? 0.08 : 1; };

  // ---------------- ambient field (seeded, world space) ----------------
  const MAP = SR.MAP, CELL = 250, NC = Math.ceil(MAP / CELL);
  const tufts = Array.from({ length: NC * NC }, () => []);
  (function seedTufts() {
    const rnd = SR.rng(31);
    for (let i = 0; i < 3200; i++) {
      const x = rnd() * MAP, y = rnd() * MAP;
      if (SR.riverDist(x, y) < 215 && (x + y) / 2 > 800 && (x + y) / 2 < MAP - 800) continue;
      if (SR.laneDist(x, y) < SR.LANE_WIDTH / 2 - 20 && rnd() < 0.85) continue;
      if (SR.OBSTACLES.some((o) => hyp(o.x - x, o.y - y) < o.r + 20)) continue;
      const flower = rnd() < 0.16;
      tufts[Math.floor(y / CELL) * NC + Math.floor(x / CELL)].push({ x, y, s: 0.7 + rnd() * 0.6, ph: rnd() * TAU, flower, fc: ['#ffe27a', '#ff9ac0', '#bfe3ff', '#ffffff'][(rnd() * 4) | 0], bend: 0 });
    }
  })();

  // ambient critters live around the camera; recycled when they drift off view
  const fireflies = [], leaves = [], butterflies = [], ripples = [];
  const clouds = Array.from({ length: 5 }, (_, i) => ({ x: Math.random() * MAP, y: Math.random() * MAP, r: 500 + Math.random() * 500, sp: 22 + i * 6 }));
  const corpses = [];

  function inView(v, x, y, pad) { return x > v.x0 - pad && x < v.x1 + pad && y > v.y0 - pad && y < v.y1 + pad; }
  function spawnIn(v, pad = 0) { return { x: rand(v.x0 - pad, v.x1 + pad), y: rand(v.y0 - pad, v.y1 + pad) }; }

  function updateAmbient(R, dt) {
    const v = R.view; if (!v) return;
    const t = R.time;
    // fireflies glow more in the jungle
    while (fireflies.length < 26) { const p = spawnIn(v, 100); fireflies.push({ ...p, z: rand(20, 90), ph: Math.random() * TAU, sp: rand(14, 30) }); }
    for (const f of fireflies) {
      f.x += Math.cos(t * 0.7 + f.ph) * f.sp * dt; f.y += Math.sin(t * 0.9 + f.ph * 1.3) * f.sp * dt;
      if (!inView(v, f.x, f.y, 200)) Object.assign(f, spawnIn(v, 80));
    }
    while (leaves.length < 10) { const p = spawnIn(v, 200); leaves.push({ ...p, z: rand(160, 420), vx: rand(25, 50), vz: rand(-30, -18), rot: Math.random() * TAU, spin: rand(-3, 3), c: ['#d7a43a', '#a9c94a', '#c8703a', '#e0c060'][(Math.random() * 4) | 0] }); }
    for (const l of leaves) {
      l.x += (l.vx + Math.sin(t * 1.5 + l.rot) * 30) * dt; l.y += Math.cos(t + l.rot) * 10 * dt; l.z += l.vz * dt; l.rot += l.spin * dt;
      if (l.z < 0 || !inView(v, l.x, l.y, 260)) Object.assign(l, spawnIn(v, 120), { z: rand(260, 460) });
    }
    while (butterflies.length < 4) { const p = spawnIn(v, 0); butterflies.push({ ...p, tx: p.x, ty: p.y, z: rand(30, 70), ph: Math.random() * TAU, c: ['#ffd84a', '#8ad0ff', '#ff9ad0', '#ffffff'][(Math.random() * 4) | 0] }); }
    for (const b of butterflies) {
      if (hyp(b.tx - b.x, b.ty - b.y) < 20) { b.tx = b.x + rand(-260, 260); b.ty = b.y + rand(-200, 200); }
      const a = Math.atan2(b.ty - b.y, b.tx - b.x); b.x += Math.cos(a) * 70 * dt; b.y += Math.sin(a) * 70 * dt; b.face = Math.cos(a) >= 0 ? 1 : -1;
      if (!inView(v, b.x, b.y, 300)) Object.assign(b, spawnIn(v, 0));
    }
    for (const cl of clouds) { cl.x += cl.sp * dt; cl.y -= cl.sp * 0.4 * dt; if (cl.x - cl.r > MAP) { cl.x = -cl.r; cl.y = Math.random() * MAP; } if (cl.y + cl.r < 0) cl.y = MAP + cl.r; }
    // ripples / dust emitted by moving units
    const g = R.g;
    for (const u of g.units) {
      if (u.dead || !u.moving || (u.kind !== 'hero' && u.kind !== 'minion' && u.kind !== 'monster')) continue;
      if (!inView(v, u.x, u.y, 60)) continue;
      if (u.kind === 'hero' && !g.visibleTo(u, g.player.team)) continue;
      u._stepT = (u._stepT || 0) - dt;
      if (u._stepT > 0) continue;
      u._stepT = u.kind === 'hero' ? 0.24 : 0.4;
      const mid = (u.x + u.y) / 2, wet = SR.riverDist(u.x, u.y) < 150 && mid > 900 && mid < MAP - 900;
      if (wet) ripples.push({ x: u.x, y: u.y, t: 0, r: u.r * 0.9 });
      else if (u.kind === 'hero' || Math.random() < 0.3) FX.part({ x: u.x - Math.cos(u.face) * 14 + rand(-6, 6), y: u.y + rand(-3, 3), z: 4, vx: -Math.cos(u.face) * 30 + rand(-20, 20), vy: rand(-8, 8), vz: rand(20, 50), g: 60, life: 0.45, max: 0.45, size: u.kind === 'hero' ? 9 : 6, color: '#cdbe96', smoke: true });
    }
    for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > 0.9) ripples.splice(i, 1); }
    // grass bend toward 0, pushed by nearby units
    const x0 = Math.max(0, Math.floor((v.x0 - 50) / CELL)), x1 = Math.min(NC - 1, Math.floor((v.x1 + 50) / CELL));
    const y0 = Math.max(0, Math.floor((v.y0 - 50) / CELL)), y1 = Math.min(NC - 1, Math.floor((v.y1 + 120) / CELL));
    const movers = g.units.filter((u) => !u.dead && (u.kind === 'hero' || u.kind === 'minion' || u.kind === 'monster') && inView(v, u.x, u.y, 80));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) for (const tf of tufts[cy * NC + cx]) {
      let push = 0;
      for (const u of movers) { const dx = tf.x - u.x, dy = tf.y - u.y; if (Math.abs(dx) < 70 && Math.abs(dy) < 40) { const d = hyp(dx, dy * 1.6); if (d < 70) push += (dx >= 0 ? 1 : -1) * (1 - d / 70); } }
      tf.bend += (Math.max(-1.2, Math.min(1.2, push * 1.4)) - tf.bend) * Math.min(1, dt * 10);
    }
  }

  function drawGrass(R, c) {
    const v = R.view, t = R.time;
    const x0 = Math.max(0, Math.floor((v.x0 - 50) / CELL)), x1 = Math.min(NC - 1, Math.floor((v.x1 + 50) / CELL));
    const y0 = Math.max(0, Math.floor((v.y0 - 50) / CELL)), y1 = Math.min(NC - 1, Math.floor((v.y1 + 120) / CELL));
    c.save(); c.lineCap = 'round';
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) for (const tf of tufts[cy * NC + cx]) {
      const sway = Math.sin(t * 1.8 + tf.ph + tf.x * 0.002) * 0.16 + tf.bend;
      const h = 22 * tf.s;
      c.strokeStyle = '#3d7a30'; c.lineWidth = 3.2;
      c.beginPath();
      for (let k = -1; k <= 1; k++) { const bx = tf.x + k * 5 * tf.s; c.moveTo(bx, tf.y); c.quadraticCurveTo(bx + k * 3, tf.y - h * 0.6, bx + k * 7 * tf.s + sway * h, tf.y - h * (k === 0 ? 1.1 : 0.85)); }
      c.stroke();
      c.strokeStyle = '#78b450'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(tf.x, tf.y - 2); c.quadraticCurveTo(tf.x, tf.y - h * 0.6, tf.x + sway * h, tf.y - h * 1.1); c.stroke();
      if (tf.flower) { c.fillStyle = tf.fc; c.beginPath(); c.arc(tf.x + sway * h, tf.y - h * 1.15, 4 * tf.s, 0, TAU); c.fill(); c.fillStyle = '#e8a030'; c.beginPath(); c.arc(tf.x + sway * h, tf.y - h * 1.15, 1.6 * tf.s, 0, TAU); c.fill(); }
    }
    c.restore();
    // river ripples
    c.save(); c.strokeStyle = '#d8f4ff';
    for (const r of ripples) { const k = r.t / 0.9; c.globalAlpha = 0.55 * (1 - k); c.lineWidth = 3 * (1 - k) + 1; c.beginPath(); c.ellipse(r.x, r.y, r.r * (0.6 + k * 1.4), r.r * (0.6 + k * 1.4) * 0.42, 0, 0, TAU); c.stroke(); }
    c.restore();
  }

  function drawCorpses(R, c) {
    const now = R.g.time;
    for (let i = corpses.length - 1; i >= 0; i--) {
      const cp = corpses[i], k = now - cp.t0;
      if (k > 2.6 || k < 0) { corpses.splice(i, 1); continue; }
      if (!R.onScreen(cp.h.x, cp.h.y, 200)) continue;
      cp.h._deathK = k;
      const fade = k < 1.6 ? 1 : 1 - (k - 1.6);
      c.globalAlpha = Math.max(0, fade);
      R.shadow(c, cp.h.x, cp.h.y, cp.h.r * 1.4, 0.3 * fade);
      R.drawHeroBody(c, cp.h, cp.h.x, cp.h.y, false);
      c.globalAlpha = 1;
    }
  }
  function drawSouls(R, c) {
    const now = R.g.time;
    for (const cp of corpses) {
      const k = now - cp.t0; if (k < 0.45 || !R.onScreen(cp.h.x, cp.h.y, 300)) continue;
      const s = Math.min(1, (k - 0.45) / 1.8), a = s < 0.75 ? 1 : (1 - s) / 0.25;
      const x = cp.h.x + Math.sin(k * 5) * 14, y = cp.h.y - 50 - s * 230;
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.85 * a;
      const g = SR.glow(SR.TEAM_COLOR[cp.h.team]); c.drawImage(g, x - 34, y - 40, 68, 80); c.drawImage(SR.glow('#ffffff'), x - 12, y - 14, 24, 28);
      c.restore();
      if (Math.random() < 0.5) FX.part({ x, y: cp.h.y, z: cp.h.y - y, vx: rand(-20, 20), vy: 0, vz: 40, g: 0, life: 0.5, max: 0.5, size: 5, color: SR.TEAM_COLOR[cp.h.team], glow: true });
    }
  }

  function drawAmbientTop(R, c) {
    const t = R.time;
    // butterflies
    for (const b of butterflies) {
      const flap = Math.abs(Math.sin(t * 16 + b.ph));
      c.save(); c.translate(b.x, b.y - b.z - Math.sin(t * 3 + b.ph) * 8); c.scale(b.face || 1, 1);
      c.fillStyle = b.c; c.globalAlpha = 0.95;
      c.beginPath(); c.ellipse(-4, -2, 8 * flap + 1, 6, -0.5, 0, TAU); c.fill(); c.beginPath(); c.ellipse(4, -2, 8 * flap + 1, 6, 0.5, 0, TAU); c.fill();
      c.fillStyle = '#2a2018'; c.fillRect(-1.2, -6, 2.4, 10);
      c.restore();
    }
    // leaves
    for (const l of leaves) {
      c.save(); c.translate(l.x, l.y - l.z); c.rotate(l.rot); c.scale(1, Math.abs(Math.cos(l.rot * 1.7)) * 0.8 + 0.2);
      c.fillStyle = l.c; c.globalAlpha = 0.9; c.beginPath(); c.ellipse(0, 0, 9, 4.5, 0, 0, TAU); c.fill();
      c.restore();
    }
    // fireflies
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const f of fireflies) {
      const a = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.4 + f.ph * 3));
      const jungle = SR.laneDist(f.x, f.y) > 300 ? 1 : 0.45;
      c.globalAlpha = a * jungle; c.drawImage(SR.glow('#dfff8a'), f.x - 14, f.y - f.z - 14, 28, 28);
    }
    c.restore();
    // drifting cloud shadows
    c.save();
    for (const cl of clouds) {
      if (!inView(R.view, cl.x, cl.y, cl.r)) continue;
      const g = c.createRadialGradient(cl.x, cl.y, cl.r * 0.2, cl.x, cl.y, cl.r);
      g.addColorStop(0, 'rgba(10,20,40,0.14)'); g.addColorStop(1, 'rgba(10,20,40,0)');
      c.fillStyle = g; c.beginPath(); c.ellipse(cl.x, cl.y, cl.r, cl.r * 0.62, 0.3, 0, TAU); c.fill();
    }
    c.restore();
  }

  // ---------------- renderer hooks ----------------
  const _frame = P.frame;
  P.frame = function (dt, ui) {
    if (!this._polishHooked) { this._polishHooked = true; hookGame(this); this.lead = { x: 0, y: 0 }; this.punch = 0; }
    const g = this.g, pl = g.player;
    // camera lead toward movement + zoom punch on ult
    const want = pl && g.alive(pl) && pl.moving ? 70 : 0;
    const kk = 1 - Math.pow(0.02, dt);
    this.lead.x += (Math.cos(pl.face) * want - this.lead.x) * kk; this.lead.y += (Math.sin(pl.face) * want * 0.7 - this.lead.y) * kk;
    this.punch = Math.max(0, this.punch - dt * 1.6);
    const base = this.zoom; this.zoom = base * (1 + 0.07 * Math.sin(Math.min(1, this.punch) * Math.PI));
    try { _frame.call(this, dt, ui); } finally { this.zoom = base; }
    if (dt > 0) updateAmbient(this, dt);
  };
  const _marks = P.drawGroundMarks;
  P.drawGroundMarks = function (c, ui) { drawGrass(this, c); drawCorpses(this, c); return _marks.call(this, c, ui); };
  const _parts = P.drawParticles;
  P.drawParticles = function (c) { _parts.call(this, c); drawSouls(this, c); drawAmbientTop(this, c); };

  // projectile trails
  const TRAIL = { towerShot: null, minionShot: null, staff: '#ff8a3a', vine: '#7dffa0', bow: '#ffe7a0', bigArrow: '#ffe7a0', orb: '#c8b0ff', siegeShot: 'rgba(80,70,60,1)' };
  const _proj = P.drawProjectile;
  P.drawProjectile = function (c, p) {
    const col = p.kind === 'towerShot' ? SR.TEAM_COLOR[p.team] : p.kind === 'minionShot' ? (p.team === 0 ? '#7fc0ff' : '#ff8a7a') : TRAIL[p.kind] || '#ffffff';
    if (!(p.kind === 'vine' && !p.homing)) {
      const tr = p._trail || (p._trail = []);
      const last = tr[tr.length - 1];
      if (!last || hyp(last.x - p.x, last.y - p.y) > 8) { tr.push({ x: p.x, y: p.y }); if (tr.length > 9) tr.shift(); }
      if (tr.length > 1) {
        c.save(); c.globalCompositeOperation = p.kind === 'siegeShot' ? 'source-over' : 'lighter'; c.lineCap = 'round';
        const big = p.kind === 'towerShot' || p.kind === 'bigArrow' ? 1.8 : 1;
        for (let i = 1; i < tr.length; i++) {
          const k = i / tr.length;
          c.strokeStyle = col; c.globalAlpha = k * (p.kind === 'siegeShot' ? 0.25 : 0.55); c.lineWidth = (3 + 9 * k) * big;
          c.beginPath(); c.moveTo(tr[i - 1].x, tr[i - 1].y); c.lineTo(tr[i].x, tr[i].y); c.stroke();
        }
        c.restore();
      }
    }
    return _proj.call(this, c, p);
  };

  // tower charge-up: energy converging on the crystal just before a shot
  const _tower = P.drawTower;
  P.drawTower = function (c, t) {
    _tower.call(this, c, t);
    if (t.dead || !t.target || t.atkCd > 0.55) return;
    const k = 1 - Math.max(0, t.atkCd) / 0.55, col = SR.TEAM_COLOR[t.team];
    const fy = t.y - 232 + Math.sin(this.time * 2 + t.id) * 6;
    c.save(); c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.4 + 0.6 * k; c.drawImage(SR.glow(col), t.x - 60 * k - 20, fy - 60 * k - 20, 120 * k + 40, 120 * k + 40);
    c.strokeStyle = col; c.lineWidth = 3; c.globalAlpha = k;
    const r = 90 * (1 - k) + 22; c.beginPath(); c.arc(t.x, fy, r, 0, TAU); c.stroke();
    for (let i = 0; i < 6; i++) { const a = this.time * 4 + (i * TAU) / 6; c.drawImage(SR.glow('#ffffff'), t.x + Math.cos(a) * r - 6, fy + Math.sin(a) * r * 0.6 - 6, 12, 12); }
    c.restore();
  };

  // monsters breathe
  const _mon = P.drawMonster;
  P.drawMonster = function (c, m) {
    if (m.dead || m.moving) return _mon.call(this, c, m);
    const b = Math.sin(this.time * 2.2 + m.id) * 0.03;
    c.save(); c.translate(m.x, m.y); c.scale(1 - b * 0.5, 1 + b); c.translate(-m.x, -m.y);
    try { _mon.call(this, c, m); } finally { c.restore(); }
  };

  // minimap pings for allied structures under fire
  const pings = [];
  const _mini = P.drawMinimap;
  P.drawMinimap = function (mc, size) {
    _mini.call(this, mc, size);
    const now = this.g.time, k = size / MAP;
    for (let i = pings.length - 1; i >= 0; i--) {
      const p = pings[i], a = now - p.t; if (a > 2.4) { pings.splice(i, 1); continue; }
      for (let j = 0; j < 2; j++) {
        const q = ((a + j * 0.4) % 0.8) / 0.8;
        mc.strokeStyle = `rgba(${p.c},${(1 - q) * 0.95})`; mc.lineWidth = 2; mc.beginPath(); mc.arc(p.x * k, p.y * k, 4 + q * 14, 0, TAU); mc.stroke();
      }
    }
  };

  function hookGame(R) {
    const g = R.g;
    g.on('heroKill', ({ killer, victim }) => {
      const h = victim;
      corpses.push({ t0: g.time, h: { key: h.key, d: h.d, r: h.r, face: h.face, team: h.team, id: h.id, x: h.x, y: h.y, anim: { walk: 0, atk: 0, hit: 0, cast: 0 }, effects: [], moving: false } });
      const pl = g.player;
      if (killer === pl || victim === pl) SR.hitStop(130); else if (R.onScreen(h.x, h.y, 0)) SR.hitStop(60);
    });
    g.on('damage', ({ src, t, amt, crit }) => {
      const pl = g.player;
      if (src === pl && t.kind === 'hero' && (crit || amt > 260)) SR.hitStop(crit ? 70 : 50);
      if (t.team === pl.team && (t.kind === 'tower' || t.kind === 'crystal') && src && src.team !== pl.team) {
        if (!t._pingT || g.time - t._pingT > 7) { t._pingT = g.time; pings.push({ x: t.x, y: t.y, t: g.time, c: '255,80,80' }); }
      }
    });
    g.on('heroKill', ({ victim }) => { pings.push({ x: victim.x, y: victim.y, t: g.time, c: '255,220,120' }); });
    g.on('cast', (e) => { if (e && e.u === g.player && e.i === 2) R.punch = 1; });
  }
  SR.polish = { corpses, pings };
})(window.SR);
