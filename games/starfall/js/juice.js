// 星陨峡谷 — feedback juice: ult cut-in, coins flying to the purse, recall/respawn light pillars,
// level-up sparkle, bush rustle. Loaded after polish.js, before ui.js.
'use strict';
(function (SR) {
  const TAU = Math.PI * 2, P = SR.Renderer.prototype, FX = SR.FX, glow = SR.glow;
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------------- light pillar fx ----------------
  function pillar(x, y, col, dur = 1.1, w = 110, down = false) {
    FX.add({
      layer: 'top', dur, draw(c, k) {
        const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        const H = 900, ww = w * (down ? 1 - k * 0.5 : 0.6 + k * 0.6);
        c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.max(0, a);
        const g = c.createLinearGradient(0, y - H, 0, y);
        g.addColorStop(0, SR.rgba(col, 0)); g.addColorStop(0.6, SR.rgba(col, 0.45)); g.addColorStop(1, SR.rgba('#ffffff', 0.85));
        c.fillStyle = g; c.fillRect(x - ww / 2, y - H, ww, H);
        c.fillStyle = SR.rgba('#ffffff', 0.6); c.fillRect(x - ww * 0.12, y - H, ww * 0.24, H);
        c.drawImage(glow(col), x - ww * 1.4, y - ww * 0.7, ww * 2.8, ww * 1.4);
        c.restore();
      },
    });
    for (let i = 0; i < 14; i++) FX.part({ x: x + rand(-w / 2, w / 2), y, z: rand(0, 120), vx: 0, vy: 0, vz: rand(260, 520), g: 0, life: 0.8, max: 0.8, size: rand(4, 7), color: col, glow: true });
  }
  SR.pillar = pillar;

  // recall: rotating rune circle under the hero
  const _drawHero = P.drawHero;
  P.drawHero = function (c, h) {
    if (h.recall && this.g.alive(h)) {
      h._recallFrom = { x: h.x, y: h.y };
      const k = Math.min(1, (this.g.time - h.recall.start) / 6), t = this.time;
      c.save(); c.translate(h.x, h.y); c.scale(1, 0.45);
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = 'rgba(150,210,255,0.85)'; c.lineWidth = 5;
      c.beginPath(); c.arc(0, 0, 86, 0, TAU); c.stroke();
      c.lineWidth = 3; c.setLineDash([18, 12]); c.rotate(t * 1.5); c.beginPath(); c.arc(0, 0, 70, 0, TAU); c.stroke(); c.setLineDash([]);
      c.rotate(-t * 3);
      for (let i = 0; i < 6; i++) { c.rotate(TAU / 6); c.fillStyle = 'rgba(200,235,255,0.9)'; c.beginPath(); c.moveTo(0, -94); c.lineTo(7, -82); c.lineTo(0, -76); c.lineTo(-7, -82); c.closePath(); c.fill(); }
      c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, 100, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke();
      c.restore();
    }
    return _drawHero.call(this, c, h);
  };

  // ---------------- bush rustle ----------------
  const _bush = P.drawBush;
  P.drawBush = function (c, b, pl) {
    const g = this.g;
    let moving = false;
    for (const h of g.heroes) if (h.bush === b.id && h.moving && g.alive(h) && (h.team === pl.team || g.visibleTo(h, pl.team))) { moving = true; break; }
    b._rustle = Math.max(moving ? 1 : 0, (b._rustle || 0) - 0.03);
    if (moving && Math.random() < 0.12) FX.part({ x: b.x + rand(-b.r * 0.6, b.r * 0.6), y: b.y + rand(-b.r * 0.3, b.r * 0.3), z: rand(30, 60), vx: rand(-60, 60), vy: rand(-20, 20), vz: rand(60, 140), g: 300, life: 0.7, max: 0.7, size: 5, color: '#4aa84a', smoke: true });
    return _bush.call(this, c, b, pl);
  };

  // ---------------- game hooks ----------------
  let hooked = null;
  const _frame = P.frame;
  P.frame = function (dt, ui) {
    if (hooked !== this.g) { hooked = this.g; hookGame(this); }
    return _frame.call(this, dt, ui);
  };
  function toScreen(R, x, y) { return { x: (x - R.cam.x) * R.zoom + R.W / 2, y: (y - R.cam.y) * R.zoom + R.H / 2 }; }

  let coinsLive = 0;
  function flyCoins(R, u, amount) {
    const dst = document.querySelector('#btn-shop .coin') || document.getElementById('gold'); if (!dst) return;
    const to = dst.getBoundingClientRect(), from = toScreen(R, u.x, u.y - 70);
    if (from.x < -50 || from.y < -50 || from.x > R.W + 50 || from.y > R.H + 50) return;
    const n = Math.min(5, Math.max(1, Math.round(amount / 30)));
    for (let i = 0; i < n && coinsLive < 14; i++) {
      coinsLive++;
      const el = document.createElement('div'); el.className = 'coinfly'; document.body.appendChild(el);
      const sx = from.x + rand(-18, 18), sy = from.y + rand(-10, 10), ex = to.left + to.width / 2, ey = to.top + to.height / 2;
      const mx = (sx + ex) / 2 + rand(-60, 60), my = Math.min(sy, ey) - rand(60, 140);
      const kf = []; for (let s = 0; s <= 10; s++) { const k = s / 10, x = (1 - k) * (1 - k) * sx + 2 * (1 - k) * k * mx + k * k * ex, y = (1 - k) * (1 - k) * sy + 2 * (1 - k) * k * my + k * k * ey; kf.push({ transform: `translate(${x - 9}px,${y - 9}px) scale(${1 - k * 0.35})`, opacity: s === 10 ? 0.6 : 1 }); }
      const an = el.animate(kf, { duration: 620 + i * 70, delay: i * 55, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'both' });
      const ci = i; an.onfinish = () => { el.remove(); coinsLive--; SR.Audio.play('coin', null, { n: ci, vol: 0.8 }); const b = document.getElementById('btn-shop'); if (b) { b.classList.remove('coinhit'); void b.offsetWidth; b.classList.add('coinhit'); } };
    }
  }

  const ta = (rgb, a) => rgb.replace('rgb(', 'rgba(').replace(')', `,${a})`);
  function cutIn(u, i) {
    const box = document.getElementById('cutin'); if (!box) return;
    const sk = SR.SKILLS[u.key][i];
    box.innerHTML = '';
    box.style.setProperty('--hc1', ta(SR.shade(u.d.color, -0.15), 0.95)); box.style.setProperty('--hc2', ta(SR.shade(u.d.color, -0.45), 0.9)); box.style.setProperty('--hc3', ta(SR.shade(u.d.dark, -0.5), 0.85));
    const band = document.createElement('div'); band.className = 'ci-band'; box.appendChild(band);
    const cv = document.createElement('canvas'); cv.width = 360; cv.height = 360; cv.className = 'ci-art';
    const c = cv.getContext('2d');
    const fh = { key: u.key, d: u.d, r: 36 * 2.4, face: 0, team: u.team, id: 1, anim: { walk: 0, atk: 0, hit: 0, cast: 0.2 }, effects: [], moving: false };
    try { c.save(); c.translate(0, 0); SR.drawHeroArt(c, fh, 176, 340, false, null, 0.3); c.restore(); } catch (e) { /* art is decorative */ }
    box.appendChild(cv);
    const txt = document.createElement('div'); txt.className = 'ci-txt'; txt.innerHTML = `<small>${u.d.name} · 大招</small><b>${sk.name}</b>`; box.appendChild(txt);
    box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
    clearTimeout(box._t); box._t = setTimeout(() => box.classList.remove('show'), 1200);
  }

  function hookGame(R) {
    const g = R.g;
    g.on('cast', (e) => { if (e && e.u === g.player && e.i === 2) cutIn(e.u, 2); });
    g.on('gold', ({ u, g: amount }) => { if (u.isPlayer && amount > 0) flyCoins(R, u, amount); });
    g.on('recallDone', ({ u }) => { if (u._recallFrom && R.onScreen(u._recallFrom.x, u._recallFrom.y, 200)) pillar(u._recallFrom.x, u._recallFrom.y, '#9ad0ff', 0.9, 120); if (R.onScreen(u.x, u.y, 200)) pillar(u.x, u.y, '#9ad0ff', 1.0, 120, true); u._recallFrom = null; });
    g.on('respawn', ({ u }) => { if (R.onScreen(u.x, u.y, 200)) pillar(u.x, u.y, SR.TEAM_COLOR[u.team], 1.2, 140, true); });
    g.on('levelup', ({ u }) => {
      if (!R.onScreen(u.x, u.y, 100)) return;
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; FX.part({ x: u.x + Math.cos(a) * 50, y: u.y + Math.sin(a) * 22, z: 6, vx: Math.cos(a) * 90, vy: Math.sin(a) * 40, vz: rand(160, 300), g: 300, life: 0.8, max: 0.8, size: 5, color: '#ffd84a', glow: true }); }
    });
  }
})(window.SR);
