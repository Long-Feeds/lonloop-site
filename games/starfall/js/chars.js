// 星陨峡谷 — character art and animation: skeletal-ish poses (walk, idle, wind-up,
// strike, cast, hurt, stun, dash, leap, recall, death), outlined cel shading,
// secondary motion for hair / capes, and per-hero silhouettes.
'use strict';
(function (SR) {
  const TAU = Math.PI * 2;
  const shade = SR.shade, rgba = SR.rgba;
  const OUT = '#1d1626';
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (k) => 1 - Math.pow(1 - k, 3);
  const clamp01 = (k) => (k < 0 ? 0 : k > 1 ? 1 : k);

  // per-hero look on top of data.js colours
  const LOOK = {
    lingfeng: { hair: '#1c3346', hairStyle: 'pony', head: 'band', outfit: 'coat', cape: 'scarf', capeCol: '#e8fffb', skin: '#ffe0c8', build: 1 },
    chiyan: { hair: '#6a1c12', hairStyle: 'bob', head: 'witch', outfit: 'robe', cape: 'none', skin: '#ffe2cc', build: 0.96, ember: true },
    mingdi: { hair: '#7a4416', hairStyle: 'spiky', head: 'tails', outfit: 'light', cape: 'short', capeCol: '#b2731a', skin: '#ffd9bb', build: 1, quiver: true },
    panyue: { hair: '#3a2a1a', hairStyle: 'none', head: 'helm', outfit: 'plate', cape: 'long', capeCol: '#7a4a24', skin: '#f6d2b0', build: 1.14, shield: true },
    qingluo: { hair: '#2f7a46', hairStyle: 'long', head: 'flowers', outfit: 'dress', cape: 'none', skin: '#ffe6d4', build: 0.95, petals: true },
    liefeng: { hair: '#5a2412', hairStyle: 'wild', head: 'horns', outfit: 'barb', cape: 'fur', capeCol: '#8a6a4a', skin: '#f2c7a2', build: 1.08 },
  };
  SR.LOOK = LOOK;

  function hasEff(h, k) { if (!h.effects) return false; for (const e of h.effects) if (e.k === k) return true; return false; }

  // ---------------- pose solver ----------------
  function pose(h, t) {
    const st = h._pose || (h._pose = { t, sv: 0, lean: 0, land: 0, wasLeap: false, hurt: 0 });
    const dt = Math.min(0.1, Math.max(0, t - st.t)); st.t = t;
    const melee = h.d.range < 300, w = h.d.weapon;
    const p = { bob: 0, lean: 0, sx: 1, sy: 1, rot: 0, footF: [6, 0], footB: [-6, 0], handF: [16, -40], handB: [-12, -40], wAng: -0.7, head: 0, eyes: 'open', glowHands: 0, smear: -1, bowPull: 0, crouch: 0 };
    const moving = h.moving && !h.dash && !h.leap;
    st.sv = lerp(st.sv, moving ? 1 : 0, Math.min(1, dt * 8));
    const breath = Math.sin(t * 2.4 + (h.id || 0)) * 1;
    // walk / idle
    if (moving) {
      const ph = h.anim.walk;
      p.footF = [Math.sin(ph) * 10, -Math.max(0, Math.cos(ph)) * 6];
      p.footB = [-Math.sin(ph) * 10, -Math.max(0, -Math.cos(ph)) * 6];
      p.bob = -Math.abs(Math.cos(ph)) * 4;
      p.handF = [14 - Math.sin(ph) * 7, -38];
      p.handB = [-10 + Math.sin(ph) * 7, -38];
      p.lean = 0.08;
      p.wAng = 0.5 + Math.sin(ph) * 0.12;
    } else {
      p.bob = breath * 0.8; p.sy = 1 + breath * 0.012;
      p.wAng = 0.45 + Math.sin(t * 2.4 + (h.id || 0)) * 0.04;
    }
    // ranged idle stance
    if (!melee) { p.handF = [17, -44 + p.bob * 0.3]; p.wAng = w === 'bow' ? 1.1 : 0.12; }
    // basic attack
    const a = h.anim.atk > 0 ? 1 - h.anim.atk / 0.28 : -1;
    if (a >= 0) {
      if (melee) {
        if (a < 0.38) { const k = ease(a / 0.38); p.wAng = lerp(0.45, -1.3, k); p.lean = -0.16 * k; p.handF = [lerp(14, 4, k), lerp(-40, -58, k)]; p.crouch = 2 * k; }
        else if (a < 0.62) { const k = ease((a - 0.38) / 0.24); p.wAng = lerp(-1.3, 2.2, k); p.lean = lerp(-0.16, 0.28, k); p.handF = [lerp(4, 26, k), lerp(-58, -30, k)]; p.smear = k; p.footF = [14, 0]; }
        else { const k = ease((a - 0.62) / 0.38); p.wAng = lerp(2.2, 0.45, k); p.lean = lerp(0.28, 0.05, k); p.handF = [lerp(26, 14, k), lerp(-30, -40, k)]; p.footF = [lerp(14, 6, k), 0]; }
      } else if (w === 'bow') {
        if (a < 0.45) { const k = ease(a / 0.45); p.wAng = lerp(1.1, -0.05, k); p.bowPull = k; p.handF = [lerp(17, 24, k), -46]; }
        else { const k = (a - 0.45) / 0.55; p.wAng = lerp(-0.05, 0.7, ease(k)); p.bowPull = 0; p.handF = [24, -46]; p.handB = [lerp(-2, -12, k), -48]; p.lean = -0.06 * (1 - k); }
        if (a < 0.45) p.handB = [lerp(-10, -4, a / 0.45), -46];
      } else {
        if (a < 0.4) { const k = ease(a / 0.4); p.wAng = lerp(0.12, -0.35, k); p.handF = [lerp(17, 10, k), lerp(-44, -56, k)]; p.lean = -0.1 * k; p.glowHands = k; }
        else { const k = ease(clamp01((a - 0.4) / 0.3)); p.wAng = lerp(-0.35, 1.25, k); p.handF = [lerp(10, 28, k), lerp(-56, -44, k)]; p.lean = lerp(-0.1, 0.18, k); p.glowHands = 1 - (a - 0.4) / 0.6; }
      }
    }
    // spell cast: both hands up, little hop
    const c = h.anim.cast > 0 ? 1 - h.anim.cast / 0.35 : -1;
    if (c >= 0) {
      const k = Math.sin(c * Math.PI);
      p.bob -= 7 * k; p.handB = [-6, lerp(-40, -74, k)]; p.glowHands = Math.max(p.glowHands, k);
      if (!melee) { p.handF = [lerp(17, 12, k), lerp(-44, -76, k)]; p.wAng = lerp(0.12, -0.2, k); }
      else { p.handF = [lerp(14, 20, k), lerp(-40, -66, k)]; p.wAng = lerp(0.45, -0.7, k); }
    }
    // hurt recoil
    if (h.anim.hit > 0) { const k = h.anim.hit / 0.18; p.lean -= 0.22 * k; p.sx = 1 + 0.05 * k; p.sy = 1 - 0.05 * k; p.eyes = 'hurt'; }
    // stun wobble
    if (hasEff(h, 'stun')) { p.rot = Math.sin(t * 11) * 0.12; p.eyes = 'dizzy'; p.handF = [16, -32]; p.handB = [-12, -32]; p.wAng = 1.9; p.head = Math.sin(t * 7) * 0.15; }
    // dash
    if (h.dash) { p.lean = 0.5; p.footF = [14, -2]; p.footB = [-18, -6]; p.handB = [-22, -44]; p.handF = [22, -40]; p.wAng = 1.5; p.eyes = 'focus'; }
    // leap: crouch -> tuck -> stretch
    if (h.leap) {
      const k = h.leap.t / h.leap.dur;
      if (k < 0.15) { p.sy = 0.86; p.sx = 1.1; p.crouch = 6; }
      else if (k < 0.8) { p.footF = [8, -14]; p.footB = [-4, -12]; p.sy = 1.08; p.sx = 0.94; p.handF = [18, -70]; p.handB = [-14, -66]; p.wAng = -1.2; p.rot = (k - 0.15) * 0.4; }
      else { p.sy = 1.12; p.sx = 0.9; p.wAng = lerp(-1.2, 2.2, (k - 0.8) / 0.2); p.handF = [22, -36]; }
      p.eyes = 'focus';
    }
    if (st.wasLeap && !h.leap) st.land = 0.22;
    st.wasLeap = !!h.leap;
    if (st.land > 0) { st.land -= dt; const k = st.land / 0.22; p.sy *= 1 - 0.18 * k; p.sx *= 1 + 0.16 * k; p.crouch = 6 * k; }
    // recall: meditative float
    if (h.recall) { p.bob = -6 + Math.sin(t * 3) * 2; p.handF = [10, -50]; p.handB = [-2, -50]; p.eyes = 'closed'; p.wAng = 0; p.footF = [4, -3]; p.footB = [-4, -3]; }
    // death pose (snapshot only)
    if (h._deathK !== undefined) { const k = ease(clamp01(h._deathK * 1.6)); p.rot = -1.35 * k; p.eyes = 'closed'; p.handF = [20, -30]; p.handB = [-20, -36]; p.wAng = 2.4; p.bob = 0; }
    // blink
    if (p.eyes === 'open' && ((t + (h.id || 0) * 0.37) % 3.6) < 0.12) p.eyes = 'closed';
    p.sv = st.sv;
    return p;
  }
  SR.heroPose = pose;

  // ---------------- drawing helpers ----------------
  function limb(c, x1, y1, x2, y2, w, col, ghost) {
    c.lineCap = 'round';
    if (!ghost) { c.strokeStyle = OUT; c.lineWidth = w + 3.2; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
    c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  }
  // two-bone limb with a knee/elbow pushed sideways by `bend`
  function limb2(c, x1, y1, x2, y2, bend, w, col, ghost) {
    const mx = (x1 + x2) / 2 + bend, my = (y1 + y2) / 2;
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (!ghost) { c.strokeStyle = OUT; c.lineWidth = w + 3.2; c.beginPath(); c.moveTo(x1, y1); c.lineTo(mx, my); c.lineTo(x2, y2); c.stroke(); }
    c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(mx, my); c.lineTo(x2, y2); c.stroke();
  }
  function fillOut(c, fill, ghost, lw = 2.4) { c.fillStyle = fill; c.fill(); if (!ghost) { c.lineWidth = lw; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke(); } }
  function grad(c, y0, y1, a, b) { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; }

  // ---------------- hero ----------------
  function drawHero(c, h, x, y, ghost, gc, t) {
    const d = h.d, L = LOOK[h.key || Object.keys(SR.HEROES).find((k) => SR.HEROES[k] === d)] || LOOK.lingfeng;
    const p = pose(h, t);
    const s = (h.r / 36) * L.build;
    const right = Math.cos(h.face || 0) >= 0 ? 1 : -1;
    const back = Math.sin(h.face || 0) < -0.6 && h._deathK === undefined;
    const C = ghost ? () => gc : (v) => v;
    const main = C(d.color), dark = C(d.dark), light = C(d.light), skin = C(L.skin), hair = C(L.hair), team = C(SR.TEAM_COLOR[h.team]);
    c.save();
    c.translate(x, y); c.scale(right * s, s);
    c.rotate(p.rot);
    c.scale(p.sx, p.sy);
    const hipY = -24 + p.crouch;
    // ----- back leg -----
    limb2(c, -5, hipY + p.bob * 0.4, p.footB[0] - 3, p.footB[1], -3, 8, shade(d.dark, -0.25), ghost);
    if (!ghost) { c.fillStyle = '#3a2a24'; c.beginPath(); c.ellipse(p.footB[0], p.footB[1] - 1, 6.5, 4, 0, 0, TAU); c.fill(); }
    c.translate(0, p.bob);
    c.save(); c.translate(0, hipY); c.rotate(p.lean); c.translate(0, -hipY);
    const sh = { x: 0, y: -56 };
    // ----- cape / scarf (behind) -----
    const flow = p.sv * 10 + Math.sin(t * 6 + (h.id || 0)) * (2 + p.sv * 3);
    if (L.cape !== 'none') {
      c.beginPath();
      if (L.cape === 'scarf') { c.moveTo(-6, -64); c.bezierCurveTo(-22 - flow, -66, -32 - flow * 1.4, -60 + Math.sin(t * 9) * 4, -40 - flow * 1.6, -54 + Math.sin(t * 9 + 1) * 6); c.lineTo(-36 - flow * 1.5, -48); c.bezierCurveTo(-28 - flow, -56, -18, -58, -6, -58); }
      else if (L.cape === 'long') { c.moveTo(-14, -60); c.quadraticCurveTo(-30 - flow, -30, -26 - flow * 1.2, -4); c.lineTo(-2, -8); c.lineTo(4, -60); }
      else if (L.cape === 'fur') { c.moveTo(-16, -62); c.quadraticCurveTo(-26 - flow * 0.6, -40, -22 - flow * 0.8, -26); c.lineTo(-6, -30); c.lineTo(2, -62); }
      else { c.moveTo(-12, -60); c.quadraticCurveTo(-24 - flow, -44, -22 - flow, -28); c.lineTo(-4, -32); c.lineTo(2, -60); }
      c.closePath(); fillOut(c, ghost ? gc : L.cape === 'scarf' ? L.capeCol : grad(c, -62, -4, shade(L.capeCol || d.dark, 0.1), shade(L.capeCol || d.dark, -0.35)), ghost);
      if (!ghost && L.cape !== 'scarf') { c.strokeStyle = team; c.lineWidth = 3; c.beginPath(); c.moveTo(-12, -58); c.lineTo(0, -58); c.stroke(); }
    }
    // long hair behind
    if (L.hairStyle === 'long') { c.beginPath(); c.moveTo(-14, -92); c.quadraticCurveTo(-26 - flow * 0.5, -66, -20 - flow * 0.7, -40); c.lineTo(-4, -50); c.lineTo(6, -90); c.closePath(); fillOut(c, hair, ghost); }
    if (L.hairStyle === 'pony') { c.beginPath(); c.moveTo(-14, -94); c.bezierCurveTo(-30 - flow * 0.6, -96, -36 - flow, -80 + Math.sin(t * 7) * 3, -30 - flow * 1.1, -62); c.lineTo(-22 - flow * 0.6, -70); c.quadraticCurveTo(-22, -84, -10, -86); c.closePath(); fillOut(c, hair, ghost); if (!ghost) { c.fillStyle = light; c.beginPath(); c.arc(-15, -92, 3.5, 0, TAU); c.fill(); } }
    // ----- back arm -----
    limb2(c, -8, sh.y, p.handB[0], p.handB[1], -4, 7, shade(d.dark, -0.1), ghost);
    if (!ghost) { c.fillStyle = skin; c.beginPath(); c.arc(p.handB[0], p.handB[1], 4.2, 0, TAU); c.fill(); }
    // ----- front leg -----
    limb2(c, 5, hipY, p.footF[0] + 3, p.footF[1] - p.bob, 3, 8, shade(d.dark, -0.1), ghost);
    if (!ghost) { c.fillStyle = '#4a352c'; c.beginPath(); c.ellipse(p.footF[0] + 4, p.footF[1] - p.bob - 1, 7, 4.2, 0, 0, TAU); c.fill(); }
    // ----- torso -----
    drawTorso(c, L, d, main, dark, light, team, ghost, p, t);
    // ----- head -----
    c.save(); c.translate(2, -84); c.rotate(p.head + p.lean * -0.3);
    drawHead(c, L, d, skin, hair, main, dark, light, ghost, p, t, back);
    c.restore();
    // ----- front arm + weapon -----
    const weaponFirst = d.weapon === 'bow';
    if (weaponFirst) drawWeaponAt(c, h, d, p, ghost, gc, t);
    limb2(c, 8, sh.y, p.handF[0], p.handF[1], 4, 7, shade(d.color, -0.05), ghost);
    if (!ghost) { c.fillStyle = skin; c.beginPath(); c.arc(p.handF[0], p.handF[1], 4.4, 0, TAU); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.5; c.stroke(); }
    if (!weaponFirst) drawWeaponAt(c, h, d, p, ghost, gc, t);
    if (L.shield) drawShield(c, p, d, team, ghost, gc);
    // glowing hands while casting
    if (!ghost && p.glowHands > 0.05) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = p.glowHands;
      const g = SR.glow(d.color); c.drawImage(g, p.handF[0] - 18, p.handF[1] - 18, 36, 36); c.drawImage(g, p.handB[0] - 14, p.handB[1] - 14, 28, 28);
      c.restore();
    }
    // melee smear arc
    if (!ghost && p.smear >= 0) {
      c.save(); c.globalCompositeOperation = 'lighter';
      const r = d.weapon === 'hammer' ? 96 : 100, a0 = -1.3 - Math.PI / 2, a1 = lerp(-1.3, 2.2, p.smear) - Math.PI / 2;
      const g = c.createRadialGradient(8, -50, r * 0.45, 8, -50, r);
      g.addColorStop(0, rgba(d.light.startsWith('#') ? d.light : '#ffffff', 0)); g.addColorStop(0.7, rgba(d.light, 0.35)); g.addColorStop(1, rgba('#ffffff', 0.85));
      c.fillStyle = g; c.beginPath(); c.arc(8, -50, r, Math.max(a0, a1 - 1.6), a1); c.arc(8, -50, r * 0.5, a1, Math.max(a0, a1 - 1.6), true); c.closePath(); c.fill();
      c.restore();
    }
    c.restore(); // lean
    c.restore();
  }
  // white hit-flash that only touches the sprite: render into a scratch canvas,
  // tint it source-atop there, then blit back.
  const scratch = document.createElement('canvas'), sctx = scratch.getContext('2d');
  function withFlash(c, x, y, w, hgt, k, draw) {
    const m = c.getTransform(), sc = Math.min(4, Math.hypot(m.a, m.b) || 1);
    const W = Math.ceil(w * sc), H = Math.ceil(hgt * sc);
    if (scratch.width < W || scratch.height < H) { scratch.width = Math.max(W, scratch.width); scratch.height = Math.max(H, scratch.height); }
    sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, W, H);
    sctx.setTransform(sc, 0, 0, sc, (w / 2) * sc, (hgt - 24) * sc);
    sctx.globalAlpha = c.globalAlpha; draw(sctx);
    sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.globalAlpha = 1;
    sctx.globalCompositeOperation = 'source-atop'; sctx.fillStyle = `rgba(255,255,255,${Math.min(0.85, k)})`; sctx.fillRect(0, 0, W, H); sctx.globalCompositeOperation = 'source-over';
    const ga = c.globalAlpha; c.globalAlpha = 1;
    c.drawImage(scratch, 0, 0, W, H, x - w / 2, y - hgt + 24, w, hgt);
    c.globalAlpha = ga;
  }
  function drawHeroFx(c, h, x, y, ghost, gc, t) {
    if (!ghost && h.anim && h.anim.hit > 0) withFlash(c, x, y, 240, 230, h.anim.hit * 4, (o) => drawHero(o, h, 0, 0, ghost, gc, t));
    else drawHero(c, h, x, y, ghost, gc, t);
  }

  function drawTorso(c, L, d, main, dark, light, team, ghost, p, t) {
    switch (L.outfit) {
      case 'robe': // flowing mage robe flaring at the hem
        c.beginPath(); c.moveTo(-14, -64); c.lineTo(14, -64); c.quadraticCurveTo(20, -36, 22 + p.sv * 2, -12); c.quadraticCurveTo(0, -6 + Math.sin(t * 5) * 2, -22 - p.sv * 4, -12); c.quadraticCurveTo(-20, -36, -14, -64); c.closePath();
        fillOut(c, ghost ? main : grad(c, -64, -10, shade(d.color, 0.2), d.dark), ghost);
        if (!ghost) { c.strokeStyle = '#ffd070'; c.lineWidth = 3; c.beginPath(); c.moveTo(-21, -14); c.quadraticCurveTo(0, -8, 21, -14); c.stroke(); c.fillStyle = '#ffd070'; c.beginPath(); c.moveTo(0, -60); c.lineTo(5, -50); c.lineTo(0, -40); c.lineTo(-5, -50); c.closePath(); c.fill(); }
        break;
      case 'dress':
        c.beginPath(); c.moveTo(-12, -64); c.lineTo(12, -64); c.lineTo(10, -40); c.closePath(); fillOut(c, main, ghost);
        // leaf skirt
        for (let i = -2; i <= 2; i++) { c.beginPath(); const sw = Math.sin(t * 3 + i) * 2 + p.sv * 3; c.ellipse(i * 7 - sw * 0.3, -26, 7, 15, i * 0.22, 0, TAU); fillOut(c, ghost ? main : i % 2 ? shade(d.color, -0.15) : d.color, ghost, 1.8); }
        c.beginPath(); c.roundRect(-12, -64, 24, 26, 8); fillOut(c, ghost ? main : grad(c, -64, -38, shade(d.color, 0.3), d.color), ghost);
        if (!ghost) { c.fillStyle = '#ff9ad5'; c.beginPath(); c.arc(0, -56, 4, 0, TAU); c.fill(); }
        break;
      case 'plate': // bulky stone armour
        c.beginPath(); c.roundRect(-20, -66, 40, 46, 12); fillOut(c, ghost ? main : grad(c, -66, -20, '#b9b2a6', '#6a645c'), ghost);
        if (!ghost) { c.fillStyle = main; c.fillRect(-20, -40, 40, 8); c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -64); c.lineTo(0, -42); c.stroke(); c.fillStyle = team; c.beginPath(); c.arc(0, -54, 5, 0, TAU); c.fill(); }
        c.beginPath(); c.ellipse(-16, -62, 13, 9, -0.3, 0, TAU); fillOut(c, ghost ? main : '#a09a90', ghost); c.beginPath(); c.ellipse(16, -62, 13, 9, 0.3, 0, TAU); fillOut(c, ghost ? main : '#a09a90', ghost);
        break;
      case 'barb': // bare-chested with fur mantle and belt
        c.beginPath(); c.roundRect(-17, -64, 34, 44, 12); fillOut(c, ghost ? main : grad(c, -64, -20, shade(LOOK.liefeng.skin, 0.05), shade(LOOK.liefeng.skin, -0.18)), ghost);
        if (!ghost) { c.strokeStyle = 'rgba(120,60,40,0.35)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-8, -52); c.quadraticCurveTo(0, -48, 8, -52); c.moveTo(-6, -42); c.lineTo(6, -42); c.stroke(); c.strokeStyle = '#8a2414'; c.lineWidth = 3; c.beginPath(); c.moveTo(-12, -62); c.lineTo(10, -36); c.stroke(); }
        c.beginPath(); c.roundRect(-18, -30, 36, 10, 4); fillOut(c, ghost ? main : '#5a3a22', ghost);
        if (!ghost) { c.fillStyle = '#e0b040'; c.fillRect(-4, -29, 8, 8); }
        c.beginPath(); c.moveTo(-20, -60); c.quadraticCurveTo(0, -74, 20, -60); c.quadraticCurveTo(0, -64, -20, -60); for (let i = -18; i <= 18; i += 6) c.lineTo(i, -58 + (i % 12 ? 4 : 0)); fillOut(c, ghost ? main : '#9a7a5a', ghost, 1.8);
        c.beginPath(); c.roundRect(-14, -24, 28, 10, 3); fillOut(c, ghost ? main : d.dark, ghost);
        break;
      case 'light': // ranger leathers
        c.beginPath(); c.roundRect(-16, -64, 32, 42, 11); fillOut(c, ghost ? main : grad(c, -64, -22, shade(d.color, 0.25), d.dark), ghost);
        if (!ghost) { c.strokeStyle = '#6a4416'; c.lineWidth = 4; c.beginPath(); c.moveTo(-14, -62); c.lineTo(14, -30); c.stroke(); c.fillStyle = light; c.fillRect(-16, -30, 32, 5); }
        c.beginPath(); c.moveTo(-16, -28); c.lineTo(16, -28); c.lineTo(18, -16); c.lineTo(-18, -16); c.closePath(); fillOut(c, ghost ? main : d.dark, ghost, 1.8);
        if (L.quiver) { c.beginPath(); c.roundRect(-30, -74, 11, 40, 4); fillOut(c, ghost ? main : '#7a5228', ghost, 1.8); if (!ghost) { c.fillStyle = '#f2f2f2'; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-28 + i * 3.5, -74); c.lineTo(-26.5 + i * 3.5, -84); c.lineTo(-25 + i * 3.5, -74); c.fill(); } } }
        break;
      default: // coat
        c.beginPath(); c.moveTo(-15, -64); c.lineTo(15, -64); c.lineTo(17, -30); c.quadraticCurveTo(20 + p.sv * 3, -18, 18 + p.sv * 4, -10); c.lineTo(4, -16); c.lineTo(-4, -16); c.lineTo(-18 - p.sv * 6, -10); c.quadraticCurveTo(-18, -20, -17, -30); c.closePath();
        fillOut(c, ghost ? main : grad(c, -64, -10, shade(d.color, 0.2), d.dark), ghost);
        if (!ghost) { c.strokeStyle = light; c.lineWidth = 2.5; c.beginPath(); c.moveTo(0, -64); c.lineTo(0, -18); c.stroke(); c.fillStyle = '#20384a'; c.fillRect(-16, -36, 32, 6); c.fillStyle = '#e0c070'; c.fillRect(-3, -36, 6, 6); }
    }
  }

  function drawHead(c, L, d, skin, hair, main, dark, light, ghost, p, t, back) {
    // neck shadow
    c.beginPath(); c.arc(0, 0, 21, 0, TAU); fillOut(c, ghost ? skin : skin, ghost);
    if (!ghost) { c.fillStyle = 'rgba(160,90,70,0.12)'; c.beginPath(); c.arc(-4, 4, 17, 0, TAU); c.fill(); }
    // face
    if (!back && !ghost) {
      const ex = 9, ey = 1;
      c.fillStyle = '#2a2230';
      if (p.eyes === 'closed') { c.strokeStyle = '#2a2230'; c.lineWidth = 2; c.beginPath(); c.moveTo(ex - 3, ey); c.quadraticCurveTo(ex, ey + 2, ex + 3, ey); c.moveTo(ex + 7, ey); c.quadraticCurveTo(ex + 10, ey + 2, ex + 13, ey); c.stroke(); }
      else if (p.eyes === 'dizzy') { c.strokeStyle = '#2a2230'; c.lineWidth = 1.8; for (const ox of [ex, ex + 10]) { c.beginPath(); c.arc(ox, ey, 3.2, t * 10, t * 10 + 4.5); c.stroke(); } }
      else if (p.eyes === 'hurt') { c.strokeStyle = '#2a2230'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(ex - 3, ey - 3); c.lineTo(ex + 2, ey); c.lineTo(ex - 3, ey + 3); c.moveTo(ex + 13, ey - 3); c.lineTo(ex + 8, ey); c.lineTo(ex + 13, ey + 3); c.stroke(); }
      else {
        const hgt = p.eyes === 'focus' ? 3 : 4.6;
        c.beginPath(); c.ellipse(ex, ey, 2.8, hgt, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(ex + 10, ey, 2.6, hgt, 0, 0, TAU); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + 0.8, ey - 1.6, 1.1, 0, TAU); c.arc(ex + 10.8, ey - 1.6, 1, 0, TAU); c.fill();
        if (p.eyes === 'focus') { c.strokeStyle = '#2a2230'; c.lineWidth = 2; c.beginPath(); c.moveTo(ex - 4, ey - 6); c.lineTo(ex + 3, ey - 4); c.moveTo(ex + 7, ey - 4); c.lineTo(ex + 14, ey - 6); c.stroke(); }
      }
      c.fillStyle = 'rgba(255,110,110,0.32)'; c.beginPath(); c.ellipse(5, 8, 4.5, 2.6, 0, 0, TAU); c.ellipse(19, 8, 3.5, 2.4, 0, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(80,30,30,0.7)'; c.lineWidth = 1.6; c.beginPath(); if (p.eyes === 'hurt') c.arc(14, 12, 2.4, Math.PI * 1.1, Math.PI * 1.9); else c.arc(14, 9, 2.6, 0.3, Math.PI - 0.3); c.stroke();
    }
    // hair & headgear
    const H = (fn) => { c.beginPath(); fn(); fillOut(c, hair, ghost); };
    switch (L.hairStyle) {
      case 'pony': H(() => { c.moveTo(-21, 2); c.quadraticCurveTo(-24, -22, 0, -23); c.quadraticCurveTo(20, -24, 22, -4); c.quadraticCurveTo(14, -12, 8, -8); c.quadraticCurveTo(2, -16, -6, -10); c.quadraticCurveTo(-12, -4, -21, 2); }); break;
      case 'bob': H(() => { c.moveTo(-22, 8); c.quadraticCurveTo(-26, -24, 2, -23); c.quadraticCurveTo(24, -22, 22, 0); c.lineTo(16, -6); c.lineTo(6, -12); c.lineTo(-4, -6); c.lineTo(-12, 10); c.closePath(); }); break;
      case 'spiky': H(() => { c.moveTo(-21, 4); c.lineTo(-24, -10); c.lineTo(-16, -14); c.lineTo(-18, -26); c.lineTo(-6, -20); c.lineTo(0, -30); c.lineTo(8, -20); c.lineTo(20, -24); c.lineTo(16, -12); c.lineTo(23, -6); c.quadraticCurveTo(10, -12, 4, -8); c.quadraticCurveTo(-8, -10, -21, 4); }); break;
      case 'long': H(() => { c.moveTo(-22, 12); c.quadraticCurveTo(-26, -24, 2, -23); c.quadraticCurveTo(24, -22, 22, 2); c.quadraticCurveTo(14, -10, 4, -10); c.quadraticCurveTo(-8, -8, -14, 4); c.lineTo(-16, 18); c.closePath(); }); break;
      case 'wild': H(() => { c.moveTo(-22, 8); c.lineTo(-28, -4); c.lineTo(-22, -10); c.lineTo(-26, -20); c.lineTo(-12, -22); c.lineTo(0, -26); c.lineTo(14, -22); c.lineTo(22, -10); c.quadraticCurveTo(10, -12, 0, -10); c.quadraticCurveTo(-10, -6, -22, 8); }); break;
    }
    if (back && L.hairStyle !== 'none') { c.beginPath(); c.arc(0, -2, 20, 0, TAU); fillOut(c, hair, ghost); }
    switch (L.head) {
      case 'band': if (!ghost) { c.fillStyle = main; c.beginPath(); c.moveTo(-21, -8); c.quadraticCurveTo(0, -16, 21, -8); c.lineTo(21, -3); c.quadraticCurveTo(0, -11, -21, -3); c.fill(); } break;
      case 'tails': if (!ghost) { c.fillStyle = '#c23a2a'; c.beginPath(); c.moveTo(-21, -7); c.quadraticCurveTo(0, -15, 21, -7); c.lineTo(21, -2); c.quadraticCurveTo(0, -10, -21, -2); c.fill(); const f = Math.sin(t * 8) * 3 - p.sv * 6; c.beginPath(); c.moveTo(-20, -5); c.quadraticCurveTo(-30, -2 + f, -38 + f, 4); c.lineTo(-34, 8); c.quadraticCurveTo(-28, 2, -20, -1); c.fill(); } break;
      case 'witch': {
        c.beginPath(); c.ellipse(0, -14, 30, 8, -0.05, 0, TAU); fillOut(c, dark, ghost);
        const tip = Math.sin(t * 2.5) * 3 - p.sv * 6;
        c.beginPath(); c.moveTo(-17, -16); c.quadraticCurveTo(-4, -40, tip - 8, -58); c.quadraticCurveTo(8, -38, 17, -16); c.closePath(); fillOut(c, ghost ? main : grad(c, -58, -16, shade(d.color, 0.15), d.dark), ghost);
        if (!ghost) { c.fillStyle = '#ffd070'; c.fillRect(-16, -21, 32, 5); c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(SR.glow('#ff8a2a'), tip - 22, -72, 28, 28); c.restore(); }
        break;
      }
      case 'helm':
        c.beginPath(); c.arc(0, -2, 23, Math.PI * 1.02, Math.PI * 1.98); c.lineTo(23, 4); c.lineTo(10, 4); c.lineTo(10, -6); c.lineTo(-23, -6); c.closePath(); fillOut(c, ghost ? main : grad(c, -26, 4, '#d0cac0', '#77716a'), ghost);
        c.beginPath(); c.moveTo(-4, -24); c.quadraticCurveTo(-20 - p.sv * 6, -38, -30 - p.sv * 8, -28 + Math.sin(t * 6) * 2); c.quadraticCurveTo(-16, -30, -2, -20); fillOut(c, ghost ? main : '#c8402a', ghost, 1.8);
        break;
      case 'flowers':
        if (!ghost) for (let i = 0; i < 6; i++) { const a = Math.PI * (1.08 + i * 0.16); const fx = Math.cos(a) * 21, fy = Math.sin(a) * 21 - 2; c.fillStyle = ['#ff9ad5', '#ffe17a', '#ffffff'][i % 3]; for (let j = 0; j < 5; j++) { c.beginPath(); c.arc(fx + Math.cos(j * 1.26) * 3, fy + Math.sin(j * 1.26) * 3, 2.6, 0, TAU); c.fill(); } c.fillStyle = '#ffb040'; c.beginPath(); c.arc(fx, fy, 1.8, 0, TAU); c.fill(); }
        break;
      case 'horns':
        c.beginPath(); c.arc(0, -2, 22, Math.PI, TAU); c.closePath(); fillOut(c, ghost ? main : grad(c, -24, 0, '#8a7a6a', '#4a3e34'), ghost);
        for (const sgn of [-1, 1]) { c.beginPath(); c.moveTo(sgn * 14, -16); c.quadraticCurveTo(sgn * 34, -22, sgn * 30, -44); c.quadraticCurveTo(sgn * 24, -28, sgn * 8, -22); c.closePath(); fillOut(c, ghost ? main : '#f2e6cc', ghost, 1.8); }
        if (!ghost) { c.fillStyle = '#c8402a'; c.fillRect(-22, -6, 44, 4); }
        break;
    }
  }

  function drawShield(c, p, d, team, ghost, gc) {
    const x = p.handB[0] + 10, y = p.handB[1] - 4;
    c.save(); c.translate(x, y); c.rotate(-0.12);
    c.beginPath(); c.moveTo(-14, -24); c.lineTo(14, -24); c.lineTo(16, 6); c.quadraticCurveTo(0, 26, -16, 6); c.closePath();
    fillOut(c, ghost ? gc : grad(c, -24, 24, '#a07a54', '#5a3c22'), ghost);
    if (!ghost) { c.strokeStyle = '#e0b878'; c.lineWidth = 3; c.stroke(); c.fillStyle = team; c.beginPath(); c.arc(0, -2, 7, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(-10, -20, 4, 22); }
    c.restore();
  }

  function drawWeaponAt(c, h, d, p, ghost, gc, t) {
    c.save(); c.translate(p.handF[0], p.handF[1]); c.rotate(p.wAng);
    const G = (v) => (ghost ? gc : v);
    switch (d.weapon) {
      case 'sword': {
        c.beginPath(); c.rect(-2.5, -2, 5, 14); fillOut(c, G('#4a3020'), ghost, 1.5);
        c.beginPath(); c.roundRect(-9, -5, 18, 5, 2); fillOut(c, G('#e0b040'), ghost, 1.5);
        c.beginPath(); c.moveTo(-4, -5); c.lineTo(4, -5); c.lineTo(3, -70); c.lineTo(0, -82); c.lineTo(-3, -70); c.closePath(); fillOut(c, ghost ? gc : grad(c, -82, -5, '#ffffff', '#7ff0e0'), ghost, 1.6);
        if (!ghost) { c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, -8); c.lineTo(0, -74); c.stroke(); c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.45 + 0.15 * Math.sin(t * 5); c.drawImage(SR.glow('#5ff5e0'), -14, -88, 28, 88); c.restore(); }
        break;
      }
      case 'axe': {
        c.beginPath(); c.roundRect(-3.5, -86, 7, 100, 3); fillOut(c, G('#5a3a22'), ghost, 1.6);
        if (!ghost) { c.fillStyle = '#c8402a'; c.fillRect(-3.5, -10, 7, 6); c.fillRect(-3.5, -30, 7, 4); }
        c.beginPath(); c.moveTo(2, -86); c.quadraticCurveTo(44, -100, 42, -56); c.quadraticCurveTo(22, -64, 2, -58); c.closePath(); fillOut(c, ghost ? gc : grad(c, -100, -56, '#f4f4f4', '#8a8f9a'), ghost);
        c.beginPath(); c.moveTo(-2, -84); c.quadraticCurveTo(-28, -92, -26, -66); c.quadraticCurveTo(-14, -68, -2, -62); c.closePath(); fillOut(c, ghost ? gc : '#a0a6b0', ghost);
        if (!ghost) { c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(38, -92); c.quadraticCurveTo(44, -74, 40, -58); c.stroke(); }
        break;
      }
      case 'hammer': {
        c.beginPath(); c.roundRect(-3.5, -70, 7, 86, 3); fillOut(c, G('#5a3a22'), ghost, 1.6);
        c.beginPath(); c.roundRect(-24, -94, 48, 30, 7); fillOut(c, ghost ? gc : grad(c, -94, -64, '#c6c0b6', '#6a645c'), ghost);
        if (!ghost) { c.fillStyle = '#c08a5a'; c.fillRect(-24, -82, 48, 6); c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(-20, -91, 40, 3); }
        break;
      }
      case 'staff': {
        c.beginPath(); c.roundRect(-3, -76, 6, 104, 3); fillOut(c, G('#5a3420'), ghost, 1.6);
        c.beginPath(); c.moveTo(-8, -74); c.quadraticCurveTo(-12, -90, 0, -96); c.quadraticCurveTo(12, -90, 8, -74); fillOut(c, G('#d0a040'), ghost, 1.6);
        if (!ghost) {
          c.save(); c.globalCompositeOperation = 'lighter'; const pz = 1 + Math.sin(t * 7) * 0.12 + p.glowHands * 0.5;
          c.drawImage(SR.glow('#ff6a1a'), -26 * pz, -86 - 26 * pz, 52 * pz, 52 * pz); c.drawImage(SR.glow('#fff0b0'), -9, -95, 18, 18); c.restore();
          if (Math.random() < 0.25 && SR.FX && h.x !== undefined && !h._deathK) SR.FX.part({ x: h.x + (Math.random() - 0.5) * 20, y: h.y, z: 80 + Math.random() * 20, vx: (Math.random() - 0.5) * 30, vy: 0, vz: 60, g: 0, life: 0.6, max: 0.6, size: 4, color: '#ff8a2a', glow: true });
        }
        break;
      }
      case 'vine': {
        c.strokeStyle = ghost ? gc : OUT; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 26); c.quadraticCurveTo(8, -24, 0, -70); c.stroke();
        c.strokeStyle = G('#6a4a2a'); c.lineWidth = 5; c.stroke();
        if (!ghost) {
          c.strokeStyle = '#3fae4a'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(0, 20); for (let i = 0; i < 8; i++) c.lineTo(Math.sin(i * 1.4) * 5 + 2, 20 - i * 12); c.stroke();
          c.fillStyle = '#7fe07a'; for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(i % 2 ? 9 : -6, -16 - i * 14, 8, 3.6, i % 2 ? 0.6 : -0.6, 0, TAU); c.fill(); }
          c.save(); c.globalCompositeOperation = 'lighter'; const pz = 1 + Math.sin(t * 4) * 0.2 + p.glowHands * 0.4; c.drawImage(SR.glow('#7dffa0'), -20 * pz, -78 - 20 * pz, 40 * pz, 40 * pz); c.restore();
          c.fillStyle = '#ff9ad5'; for (let j = 0; j < 5; j++) { c.beginPath(); c.arc(Math.cos(j * 1.26 + t) * 5, -76 + Math.sin(j * 1.26 + t) * 5, 3.6, 0, TAU); c.fill(); } c.fillStyle = '#ffe17a'; c.beginPath(); c.arc(0, -76, 2.6, 0, TAU); c.fill();
        }
        break;
      }
      case 'bow': {
        // arrow axis = +x of the hand frame; string pulled back toward -x
        c.strokeStyle = ghost ? gc : OUT; c.lineWidth = 8.5; c.lineCap = 'round'; c.beginPath(); c.arc(-30, 0, 44, -1.0, 1.0); c.stroke();
        c.strokeStyle = G('#9a6220'); c.lineWidth = 5.5; c.stroke();
        if (!ghost) {
          c.strokeStyle = '#ffd23d'; c.lineWidth = 2; c.beginPath(); c.arc(-30, 0, 44, -0.25, 0.25); c.stroke();
          const tipA = [-30 + Math.cos(-1) * 44, Math.sin(-1) * 44], tipB = [-30 + Math.cos(1) * 44, Math.sin(1) * 44];
          const pull = -p.bowPull * 22;
          c.strokeStyle = '#f6ecc8'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(tipA[0], tipA[1]); c.lineTo(tipA[0] + pull, 0); c.lineTo(tipB[0], tipB[1]); c.stroke();
          if (p.bowPull > 0.05) { c.strokeStyle = '#e8d8a8'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(tipA[0] + pull, 0); c.lineTo(20, 0); c.stroke(); c.fillStyle = '#ffe46a'; c.beginPath(); c.moveTo(28, 0); c.lineTo(18, -5); c.lineTo(18, 5); c.fill(); if (p.bowPull > 0.7) { c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(SR.glow('#ffd23d'), 10, -14, 28, 28); c.restore(); } }
        }
        break;
      }
    }
    c.restore();
  }

  // install
  const P = SR.Renderer.prototype;
  P.drawHeroBody = function (c, h, x, y, ghost, gc) { drawHeroFx(c, h, x, y, ghost, gc, this.time || 0); };
  SR.drawHeroArt = drawHeroFx;
  SR.CH = { withFlash, fillOut, limb, limb2, grad, OUT };

  // ---------------- minions: outlined, animated ----------------
  P.drawMinion = function (c, m) {
    const g = this.g, fade = m.dead ? Math.max(0, 1 - (g.time - m.deathT) / 0.7) : 1;
    this.shadow(c, m.x, m.y, m.r * 1.1, 0.3 * fade);
    c.globalAlpha = fade;
    if (!m.dead && m.anim.hit > 0) withFlash(c, m.x, m.y, 200, 170, m.anim.hit * 4, (o) => minionBody.call(this, o, m, 0, 0));
    else minionBody.call(this, c, m, m.x, m.y);
    c.globalAlpha = 1;
  };
  function minionBody(c, m, X, Y) {
    const g = this.g, team = m.team, col = SR.TEAM_COLOR[team], t = this.time;
    const s = m.r / 24, right = Math.cos(m.face) >= 0 ? 1 : -1;
    const walk = m.moving ? m.anim.walk : 0, bob = m.moving ? -Math.abs(Math.cos(walk)) * 3 : Math.sin(t * 2 + m.id) * 0.8;
    const a = m.anim.atk > 0 ? 1 - m.anim.atk / 0.28 : -1;
    c.save(); c.translate(X, Y); c.scale(right * s, s);
    if (m.dead) { const k = Math.min(1, (g.time - m.deathT) * 3.5); c.rotate(-1.3 * ease(k)); c.translate(0, -4 * k); }
    if (m.anim.hit > 0) c.translate(-3 * m.anim.hit / 0.18, 0);
    if (m.type === 'siege') {
      c.beginPath(); c.roundRect(-30, -36, 60, 28, 6); fillOut(c, grad(c, -36, -8, '#7a5a40', '#4a3020'), false);
      c.fillStyle = col; c.fillRect(-30, -40, 60, 7);
      const recoil = a >= 0 ? Math.sin(a * Math.PI) * -8 : 0;
      c.save(); c.translate(recoil, 0); c.beginPath(); c.roundRect(-4, -58, 44, 16, 6); fillOut(c, grad(c, -58, -42, '#5a5a64', '#2a2a32'), false); c.fillStyle = '#111'; c.beginPath(); c.arc(40, -50, 5, 0, TAU); c.fill(); c.restore();
      if (a >= 0 && a < 0.35) { c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(SR.glow('#ffb040'), 34, -66, 32, 32); c.restore(); }
      for (const wx of [-20, 20]) { c.beginPath(); c.arc(wx, -8, 11, 0, TAU); fillOut(c, '#2a2a2a', false); c.strokeStyle = '#9a8a7a'; c.lineWidth = 3; c.beginPath(); c.moveTo(wx + Math.cos(walk) * 9, -8 + Math.sin(walk) * 9); c.lineTo(wx - Math.cos(walk) * 9, -8 - Math.sin(walk) * 9); c.moveTo(wx - Math.sin(walk) * 9, -8 + Math.cos(walk) * 9); c.lineTo(wx + Math.sin(walk) * 9, -8 - Math.cos(walk) * 9); c.stroke(); }
    } else if (m.type === 'golem') {
      const ak = a >= 0 ? Math.sin(a * Math.PI) : 0;
      limb(c, -12, -18, -12 + Math.sin(walk) * 6, 0, 12, '#4a4440');
      limb(c, 12, -18, 12 - Math.sin(walk) * 6, 0, 12, '#4a4440');
      c.translate(0, bob);
      c.beginPath(); c.roundRect(-26, -72, 52, 58, 14); fillOut(c, grad(c, -72, -14, '#8a847e', '#55504c'), false);
      c.beginPath(); c.arc(0, -84, 18, 0, TAU); fillOut(c, '#7a746e', false);
      c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(SR.glow(col), -16, -98, 32, 32); c.globalAlpha = 0.7; c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.moveTo(-14, -60); c.lineTo(0, -48); c.lineTo(14, -60); c.stroke(); c.restore();
      c.beginPath(); c.roundRect(-44, -66 + ak * 26, 18, 44, 7); fillOut(c, '#5e5854', false); c.beginPath(); c.roundRect(26, -66, 18, 44, 7); fillOut(c, '#5e5854', false);
    } else {
      // legs
      limb(c, -5, -14, -5 + Math.sin(walk) * 5, 0, 5, '#3a3530');
      limb(c, 5, -14, 5 - Math.sin(walk) * 5, 0, 5, '#3a3530');
      c.translate(0, bob);
      // body
      c.beginPath(); c.roundRect(-12, -40, 24, 28, 8); fillOut(c, grad(c, -40, -12, shade(col, 0.25), shade(col, -0.3)), false, 2);
      c.fillStyle = shade(col, -0.45); c.fillRect(-12, -22, 24, 4);
      // head + helmet
      c.beginPath(); c.arc(1, -48, 11, 0, TAU); fillOut(c, '#e8d4bc', false, 2);
      c.beginPath(); c.arc(1, -50, 12.5, Math.PI, TAU); c.lineTo(13.5, -47); c.lineTo(-11.5, -47); c.closePath(); fillOut(c, grad(c, -63, -47, shade(col, 0.1), shade(col, -0.35)), false, 2);
      if (m.type === 'melee') { c.fillStyle = '#e0c070'; c.beginPath(); c.moveTo(1, -63); c.lineTo(4, -70); c.lineTo(7, -62); c.fill(); }
      c.fillStyle = '#20242c'; c.fillRect(6, -48, 3, 4);
      if (m.type === 'melee') {
        const ang = a < 0 ? -0.5 : a < 0.4 ? lerp(-0.5, -2.2, a / 0.4) : lerp(-2.2, 0.9, Math.min(1, (a - 0.4) / 0.3));
        c.save(); c.translate(11, -30); c.rotate(ang); c.beginPath(); c.rect(-2, -30, 4, 30); fillOut(c, '#d0d4dc', false, 1.4); c.fillStyle = '#8a6a40'; c.fillRect(-6, -2, 12, 4); c.restore();
        c.beginPath(); c.arc(-11, -28, 10, 0, TAU); fillOut(c, grad(c, -38, -18, shade(col, 0.1), shade(col, -0.4)), false, 2); c.fillStyle = '#e0c070'; c.beginPath(); c.arc(-11, -28, 4, 0, TAU); c.fill();
      } else {
        const lift = a >= 0 ? Math.sin(a * Math.PI) * 10 : 0;
        c.strokeStyle = OUT; c.lineWidth = 5; c.beginPath(); c.moveTo(13, -8); c.lineTo(13, -52 - lift); c.stroke(); c.strokeStyle = '#7a5a3a'; c.lineWidth = 3; c.stroke();
        c.save(); c.globalCompositeOperation = 'lighter'; const pz = 1 + Math.sin(t * 5 + m.id) * 0.2 + (a >= 0 ? 0.6 * (1 - a) : 0); c.drawImage(SR.glow(team === 0 ? '#7fc0ff' : '#ff8a7a'), 13 - 13 * pz, -56 - lift - 13 * pz, 26 * pz, 26 * pz); c.restore();
      }
    }
    c.restore();
  }
})(window.SR);
