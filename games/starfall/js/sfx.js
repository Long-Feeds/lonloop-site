// 星陨峡谷 — wires game events to the sound table, plus ambience beds and per-frame cues
// (footsteps, bushes, monster growls, tower alarm, low-hp heartbeat, skill-ready pings).
'use strict';
(function (SR) {
  const A = SR.Audio, P = SR.Renderer.prototype;
  const SWING = { sword: 'sw.sword', axe: 'sw.heavy', hammer: 'sw.heavy', staff: 'sw.staff', bow: 'sw.bow', vine: 'sw.vine' };
  const HIT = { sword: 'hit.blade', axe: 'hit.blade', hammer: 'hit.blunt', staff: 'hit.magic', bow: 'hit.arrow', vine: 'hit.vine' };
  const rand = (a, b) => a + Math.random() * (b - a);

  function swingFor(u) {
    if (u.kind === 'hero') return SWING[u.d.weapon] || 'sw.sword';
    if (u.kind === 'tower' || u.kind === 'crystal') return 'tower.fire';
    if (u.kind === 'minion') return u.type === 'siege' ? 'sw.siege' : u.type === 'caster' ? 'sw.caster' : u.type === 'golem' ? 'sw.heavy' : 'sw.minion';
    return null;
  }
  function hitFor(u) {
    if (u.kind === 'hero') return HIT[u.d.weapon] || 'hit.blade';
    if (u.kind === 'tower' || u.kind === 'crystal') return 'hit.tower';
    if (u.kind === 'minion') return u.type === 'siege' || u.type === 'golem' ? 'hit.blunt' : 'hit.small';
    return 'hit.small';
  }

  function hookGame(R) {
    const g = R.g, pl = g.player;
    const mine = (u) => u === pl;
    g.on('attack', ({ u, t }) => {
      const n = swingFor(u); if (!n) return;
      A.play(n, u, { vol: mine(u) || mine(t) ? 1 : u.kind === 'hero' ? 0.75 : 0.6 });
    });
    g.on('hit', ({ u, t }) => {
      const n = hitFor(u);
      A.play(n, t, { vol: mine(u) || mine(t) ? 1.1 : u.kind === 'hero' ? 0.75 : 0.55 });
    });
    g.on('damage', ({ src, t, crit }) => {
      if (crit && src && src.kind === 'hero') A.play('crit', t, { vol: mine(src) || mine(t) ? 1.1 : 0.7 });
      if (src && src.kind === 'monster') A.play('hit.monster', t);
      if (src === pl || t === pl) A.combat = Math.min(1.6, A.combat + 0.25);
    });
    g.on('death', ({ u }) => {
      if (u.kind === 'minion') A.play('minion.die', u);
      else if (u.kind === 'monster') { A.play('mon.die', u, { vol: u.epic ? 1.3 : 0.8 }); if (u.epic) A.play('mon.' + u.look, u, { vol: 1.2 }); }
      else if (u.kind === 'crystal') A.play('crystal.break', u, { force: true });
    });
    g.on('heroKill', ({ killer, firstBlood }) => {
      if (firstBlood) setTimeout(() => A.play('firstblood', null, { force: true }), 120);
      else if (killer && killer.multi >= 2) setTimeout(() => A.play('streak', null, { n: Math.min(5, killer.multi), force: true }), 120);
    });
    g.on('recall', ({ u }) => { if (mine(u)) A.play('recall', u); });
    g.on('recallCancel', ({ u }) => { if (mine(u)) A.play('recall.cancel'); });
    g.on('recallDone', ({ u }) => A.play('warp', u));
    g.on('respawn', ({ u }) => { if (mine(u)) A.play('respawn', null, { force: true }); else A.play('respawn', u, { vol: 0.6 }); });
    g.on('cast', (e) => { if (e && mine(e.u) && e.i === 2) A.play('ult', null, { force: true }); });
    g.on('gold', ({ u, g: amt }) => { if (mine(u) && amt > 0) A.play('gold', null, { vol: 0.35 }); });
    g.on('levelup', ({ u }) => { if (mine(u) && u.level === 4) setTimeout(() => A.play('ult.ready', null, { force: true }), 500); });
  }

  // ---------------- ambience beds ----------------
  let beds = null;
  function makeBeds() {
    const c = A.ctx; if (!c || !A.noiseBuf) return null;
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = A.noiseBuf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = c.createGain(); gn.gain.value = 0; s.connect(fl); fl.connect(gn); gn.connect(A.amb); s.start(); return { s, fl, gn }; };
    const wind = loop('lowpass', 420, 0.7), river = loop('bandpass', 750, 0.5), river2 = loop('highpass', 2600, 0.3);
    // slow wind gusts
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 220; lfo.connect(lg); lg.connect(wind.fl.frequency); lfo.start();
    return { wind, river, river2, birdT: 2 };
  }
  function updateBeds(R, dt) {
    if (!A.ctx || A.muted) return;
    if (!beds) { beds = makeBeds(); if (!beds) return; }
    const t = A.ctx.currentTime, cam = R.cam, MAP = SR.MAP;
    const mid = (cam.x + cam.y) / 2, rd = SR.riverDist(cam.x, cam.y);
    const nearRiver = mid > 800 && mid < MAP - 800 ? Math.max(0, 1 - Math.max(0, rd - 150) / 650) : 0;
    const jungle = Math.min(1, Math.max(0, (SR.laneDist(cam.x, cam.y) - 150) / 450));
    beds.wind.gn.gain.setTargetAtTime(0.16 + 0.1 * jungle, t, 0.5);
    beds.river.gn.gain.setTargetAtTime(0.42 * nearRiver, t, 0.4);
    beds.river2.gn.gain.setTargetAtTime(0.05 * nearRiver, t, 0.4);
    beds.birdT -= dt;
    if (beds.birdT <= 0) {
      beds.birdT = rand(1.8, 5.5) * (jungle > 0.4 ? 1 : 2.2);
      A.play('bird', { x: cam.x + rand(-700, 700), y: cam.y + rand(-400, 400) }, { bus: 'amb', vol: 0.5 + jungle * 0.5 });
    }
  }

  // ---------------- per-frame cues ----------------
  const st = { step: 0, bush: -1, hb: 0, cds: [0, 0, 0], towerT: null };
  function cues(R, dt) {
    const g = R.g, pl = g.player; if (!pl) return;
    const alive = g.alive(pl);
    // footsteps / splashes
    if (alive && pl.moving && !pl.leap && !pl.dash) {
      st.step -= dt * (pl.speed || 360) / 360;
      if (st.step <= 0) {
        st.step = 0.29;
        const mid = (pl.x + pl.y) / 2, wet = SR.riverDist(pl.x, pl.y) < 150 && mid > 900 && mid < SR.MAP - 900;
        A.play(wet ? 'splash' : 'step', null, { vol: wet ? 0.8 : 0.55 });
      }
    } else st.step = 0.05;
    // entering a bush
    const b = pl.bush == null ? -1 : pl.bush;
    if (alive && b >= 0 && st.bush < 0) A.play('rustle');
    st.bush = b;
    // enemy tower locks on
    let tgt = null; for (const t of g.units) if ((t.kind === 'tower' || t.kind === 'crystal') && !t.dead && t.team !== pl.team && t.target === pl) { tgt = t; break; }
    if (tgt && st.towerT !== tgt) A.play('alarm');
    st.towerT = tgt;
    // low hp heartbeat
    st.hb -= dt;
    if (alive && pl.hp / pl.maxHp < 0.25 && st.hb <= 0) { st.hb = 1.1; A.play('heartbeat'); }
    // skill ready pings
    for (let i = 0; i < 3; i++) {
      const cd = pl.cds ? pl.cds[i] : 0;
      if (st.cds[i] > 0.05 && cd <= 0 && !(i === 2 && pl.level < 4)) A.play('ready', null, { vol: i === 2 ? 1.3 : 0.8 });
      st.cds[i] = cd;
    }
    // monsters: growl on aggro, voice on attack wind-up
    for (const m of g.units) {
      if (m.kind !== 'monster' || m.dead) continue;
      if (!R.onScreen(m.x, m.y, 300)) { m._sAggro = !!m.aggro; continue; }
      if (m.aggro && !m._sAggro) A.play('mon.' + m.look, m, { vol: m.epic ? 1.2 : 0.8 });
      m._sAggro = !!m.aggro;
      const a = m.anim && m.anim.atk;
      if (a > 0.4 && !m._sAtk) { m._sAtk = true; A.play('mon.' + m.look, m, { vol: 0.6 }); }
      if (!a || a < 0.2) m._sAtk = false;
      if (m.look === 'wolf' && !m.aggro && Math.random() < dt * 0.02) A.play('mon.wolf.howl', m, { vol: 0.5 });
    }
  }

  let hooked = null;
  const _frame = P.frame;
  P.frame = function (dt, ui) {
    if (hooked !== this.g) { hooked = this.g; hookGame(this); }
    const r = _frame.call(this, dt, ui);
    if (dt > 0) { try { cues(this, dt); updateBeds(this, dt); } catch (e) { /* audio must never break a frame */ } }
    else if (beds && A.ctx) { const t = A.ctx.currentTime; beds.river.gn.gain.setTargetAtTime(0, t, 0.3); beds.river2.gn.gain.setTargetAtTime(0, t, 0.3); }
    return r;
  };
  SR.sfxHooks = { swingFor, hitFor };
})(window.SR);
