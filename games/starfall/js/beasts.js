// 星陨峡谷 — outlined, animated jungle monsters + detailed towers / crystals with destruction.
// Loaded after chars.js (helpers) and before polish.js (which wraps drawTower / drawMonster).
'use strict';
(function (SR) {
  const TAU = Math.PI * 2, P = SR.Renderer.prototype, FX = SR.FX;
  const { withFlash, fillOut, limb, grad, OUT } = SR.CH;
  const shade = SR.shade, rgba = SR.rgba, glow = SR.glow;
  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp01 = (k) => (k < 0 ? 0 : k > 1 ? 1 : k);
  const ease = (k) => 1 - Math.pow(1 - k, 3);
  const add = (c, img, x, y, w, h, a = 1) => { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= a; c.drawImage(img, x, y, w, h); c.restore(); };
  // attack curve shared by monsters: wind-up (0..0.45) → strike (0.45..0.65) → recover
  const strike = (a) => (a < 0 ? 0 : a < 0.45 ? -ease(a / 0.45) : a < 0.65 ? lerp(-1, 1, (a - 0.45) / 0.2) : 1 - ease((a - 0.65) / 0.35));

  // ---------------- monsters ----------------
  function wolf(c, m, t, a, walk) {
    const s = m.r / 34; c.scale(s, s);
    const k = strike(a), lunge = k < 0 ? k * 6 : k * 18, jaw = a >= 0 ? Math.max(0, -k) * 0.5 + Math.max(0, 1 - Math.abs(k - 0.6) * 2) * 0.3 : 0;
    const br = Math.sin(t * 3 + m.id) * 1.2, run = m.moving ? 1 : 0;
    c.translate(lunge, 0);
    const body = '#4e4664', dark = '#2c2640', belly = '#8a7ea8';
    // tail
    const ts = Math.sin(t * (run ? 9 : 3) + m.id) * 8;
    c.beginPath(); c.moveTo(-30, -44); c.quadraticCurveTo(-54, -52 + ts * 0.4, -66, -66 + ts); c.quadraticCurveTo(-52, -44 + ts * 0.3, -30, -34); c.closePath(); fillOut(c, dark, false, 2.2);
    // far legs
    const lg = (o) => Math.sin(walk + o) * 11 * run;
    limb(c, -20, -34, -20 - lg(Math.PI), -2, 9, shade(dark, -0.2)); limb(c, 18, -34, 18 - lg(0), -2, 9, shade(dark, -0.2));
    // body
    c.beginPath(); c.ellipse(0, -40 + br * 0.5, 36, 20 + br * 0.3, -0.05, 0, TAU); fillOut(c, grad(c, -58, -24, shade(body, 0.2), dark), false, 2.4);
    c.fillStyle = belly; c.globalAlpha *= 0.55; c.beginPath(); c.ellipse(4, -30, 22, 6, 0, 0, TAU); c.fill(); c.globalAlpha /= 0.55;
    // mane spikes
    c.beginPath(); c.moveTo(-18, -52); for (let i = 0; i < 6; i++) { const x = -14 + i * 7; c.lineTo(x, -66 - (i % 2) * 4 - (i > 3 ? 4 : 0)); c.lineTo(x + 4, -55); } c.lineTo(26, -50); c.closePath(); fillOut(c, '#3a3254', false, 2);
    // near legs
    limb(c, -14, -32, -14 + lg(0), 0, 10, body); limb(c, 22, -32, 22 + lg(Math.PI), 0, 10, body);
    c.fillStyle = OUT; for (const fx of [-14 + lg(0), 22 + lg(Math.PI)]) { c.beginPath(); c.ellipse(fx + 2, -1, 5, 3, 0, 0, TAU); c.fill(); }
    // head
    c.save(); c.translate(30, -52 + br * 0.4); c.rotate(-0.12 - (k < 0 ? -k * 0.15 : 0));
    c.beginPath(); c.moveTo(-4, -10); c.lineTo(4, -28); c.lineTo(12, -10); c.closePath(); fillOut(c, dark, false, 2); // ear
    c.fillStyle = '#c86a8a'; c.beginPath(); c.moveTo(1, -12); c.lineTo(4, -22); c.lineTo(8, -12); c.fill();
    // lower jaw (opens)
    c.save(); c.translate(10, 4); c.rotate(jaw); c.beginPath(); c.moveTo(-4, -2); c.lineTo(22, 0); c.lineTo(16, 6); c.lineTo(-4, 6); c.closePath(); fillOut(c, dark, false, 2); c.restore();
    c.beginPath(); c.moveTo(-14, -6); c.quadraticCurveTo(-6, -18, 10, -12); c.lineTo(30, -2); c.quadraticCurveTo(32, 4, 26, 5); c.lineTo(4, 6); c.quadraticCurveTo(-12, 8, -14, -6); c.closePath(); fillOut(c, grad(c, -18, 8, shade(body, 0.25), body), false, 2.2);
    c.fillStyle = OUT; c.beginPath(); c.arc(29, -1, 2.6, 0, TAU); c.fill();
    if (jaw > 0.15) { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(16, 4); c.lineTo(18, 9); c.lineTo(20, 4); c.fill(); }
    // eye
    c.fillStyle = '#ffe14a'; c.beginPath(); c.ellipse(9, -6, 3.6, 2.4, -0.3, 0, TAU); c.fill();
    add(c, glow('#ffd84a'), 1, -14, 16, 16, 0.8);
    c.restore();
  }

  function spirit(c, m, t, a) {
    const s = m.r / 50; c.scale(s, s);
    const k = strike(a), hov = Math.sin(t * 2 + m.id) * 6 - 26;
    // puddle
    if (!m.dead) {
    c.save(); c.globalAlpha *= 0.55; c.fillStyle = '#4ab8ff'; c.beginPath(); c.ellipse(0, 0, 46, 15, 0, 0, TAU); c.fill(); c.restore();
    c.save(); c.strokeStyle = 'rgba(200,240,255,0.7)'; c.lineWidth = 2; const rp = (t * 0.8 + m.id * 0.3) % 1; c.globalAlpha *= 1 - rp; c.beginPath(); c.ellipse(0, 0, 20 + rp * 36, (20 + rp * 36) * 0.33, 0, 0, TAU); c.stroke(); c.restore();
    }
    add(c, glow('#4ab8ff'), -80, -150 + hov, 160, 160, 0.7);
    c.translate(0, hov);
    // wispy tail
    const wv = Math.sin(t * 4 + m.id) * 6;
    c.beginPath(); c.moveTo(-34, -60); c.quadraticCurveTo(-40, -110, 0, -122); c.quadraticCurveTo(40, -110, 34, -60); c.quadraticCurveTo(24, -30, 6 + wv, -14); c.quadraticCurveTo(-2, -4, -6 + wv, -16); c.quadraticCurveTo(-28, -32, -34, -60); c.closePath();
    const bg = c.createLinearGradient(0, -122, 0, -10); bg.addColorStop(0, '#9ee6ff'); bg.addColorStop(0.5, '#3a8ed8'); bg.addColorStop(1, 'rgba(40,110,200,0.4)');
    fillOut(c, bg, false, 2.6);
    // inner swirl
    c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = 'rgba(200,245,255,0.55)'; c.lineWidth = 3; c.beginPath(); c.arc(0, -72, 16, t * 3, t * 3 + 4); c.stroke(); c.restore();
    // crown shards
    for (const [x, h, r] of [[-14, 22, -0.3], [0, 32, 0], [14, 22, 0.3]]) { c.save(); c.translate(x, -116); c.rotate(r); c.beginPath(); c.moveTo(0, -h); c.lineTo(6, 0); c.lineTo(-6, 0); c.closePath(); fillOut(c, grad(c, -h, 0, '#ffffff', '#7fd4ff'), false, 2); c.restore(); }
    // face
    c.fillStyle = '#eaffff'; c.beginPath(); c.ellipse(-11, -88, 5, 7, 0, 0, TAU); c.ellipse(13, -88, 5, 7, 0, 0, TAU); c.fill();
    c.fillStyle = '#1a4a8a'; c.beginPath(); c.arc(-9 + (a >= 0 ? 2 : 0), -87, 2.4, 0, TAU); c.arc(15 + (a >= 0 ? 2 : 0), -87, 2.4, 0, TAU); c.fill();
    // floating hands (front one thrusts on attack)
    const hx = 46 + Math.max(0, k) * 30 - Math.max(0, -k) * 14, hy = -70 + Math.sin(t * 3) * 5 - Math.max(0, -k) * 18;
    for (const [x, y, r] of [[-46, -66 + Math.sin(t * 3 + 1) * 5, 11], [hx, hy, 13]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); fillOut(c, grad(c, y - r, y + r, '#bff0ff', '#3a8ed8'), false, 2.2); add(c, glow('#9ee6ff'), x - r * 2, y - r * 2, r * 4, r * 4, 0.6); }
    if (k > 0.2) add(c, glow('#ffffff'), hx - 30, hy - 30, 60, 60, k);
    // orbiting droplets
    for (let i = 0; i < 3; i++) { const an = t * 2 + (i * TAU) / 3, x = Math.cos(an) * 62, y = -64 + Math.sin(an) * 18; if (Math.sin(an) < 0) continue; c.beginPath(); c.arc(x, y, 5, 0, TAU); fillOut(c, '#cff4ff', false, 1.5); }
  }

  function magma(c, m, t, a) {
    const s = m.r / 52; c.scale(s, s);
    const k = strike(a), br = Math.sin(t * 2.2 + m.id) * 1.5;
    const raise = k < 0 ? -k : 0, slam = k > 0 ? k : 0;
    const rock = '#4a3430', rock2 = '#6a4a40';
    // legs
    limb(c, -22, -30, -24, 0, 16, shade(rock, -0.1)); limb(c, 22, -30, 24, 0, 16, shade(rock, -0.1));
    // back fist (far)
    c.beginPath(); c.roundRect(-70, -84 + br, 26, 52, 10); fillOut(c, shade(rock, -0.15), false, 2.4);
    // torso: chunky plates
    c.save(); c.translate(0, br);
    c.beginPath(); c.moveTo(-46, -36); c.lineTo(-54, -84); c.lineTo(-30, -112); c.lineTo(8, -120); c.lineTo(44, -100); c.lineTo(52, -60); c.lineTo(40, -30); c.closePath(); fillOut(c, grad(c, -120, -30, rock2, rock), false, 2.8);
    // molten cracks
    const pulse = 0.65 + 0.35 * Math.sin(t * 4 + m.id);
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= pulse; c.strokeStyle = '#ff8a2a'; c.lineWidth = 4; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(-34, -96); c.lineTo(-18, -78); c.lineTo(-26, -54); c.lineTo(-12, -38); c.moveTo(14, -108); c.lineTo(6, -82); c.lineTo(26, -66); c.lineTo(18, -42); c.moveTo(-18, -78); c.lineTo(6, -82); c.stroke();
    c.strokeStyle = '#ffe08a'; c.lineWidth = 1.6; c.stroke();
    c.drawImage(glow('#ff6a1a'), -40, -100, 80, 80); c.restore();
    // head with horns
    c.beginPath(); c.moveTo(18, -112); c.lineTo(28, -136); c.lineTo(34, -110); c.closePath(); fillOut(c, '#2a1e1a', false, 2);
    c.beginPath(); c.moveTo(-6, -118); c.lineTo(-10, -140); c.lineTo(6, -118); c.closePath(); fillOut(c, '#2a1e1a', false, 2);
    c.beginPath(); c.roundRect(-4, -122, 40, 26, 9); fillOut(c, rock2, false, 2.4);
    c.fillStyle = '#ffd04a'; c.beginPath(); c.ellipse(14, -110, 4, 3, 0, 0, TAU); c.ellipse(28, -110, 4, 3, 0, 0, TAU); c.fill();
    add(c, glow('#ffb040'), 4, -122, 36, 24, 0.9);
    c.restore();
    // front fist: raise then slam
    const fx = 50 + slam * 18, fy = -92 - raise * 46 + slam * 50;
    limb(c, 30, -86 + br, fx, fy + 14, 16, rock);
    c.save(); c.translate(fx, fy); c.rotate(-raise * 0.5 + slam * 0.3);
    c.beginPath(); c.roundRect(-16, -6, 34, 40, 11); fillOut(c, grad(c, -6, 34, rock2, rock), false, 2.6);
    c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba('#ff8a2a', pulse); c.lineWidth = 3; c.beginPath(); c.moveTo(-8, 6); c.lineTo(4, 16); c.lineTo(-4, 28); c.stroke(); c.restore();
    c.restore();
    if (slam > 0.85 && !m._slamFx) { m._slamFx = true; FX.burst(m.x + 60 * s * (Math.cos(m.face) >= 0 ? 1 : -1), m.y, '#ff8a2a', 10, 260, 7, 0.45); }
    if (a < 0 || a < 0.4) m._slamFx = false;
    if (Math.random() < 0.08) FX.part({ x: m.x + (Math.random() - 0.5) * 60, y: m.y, z: 60 + Math.random() * 60, vx: 0, vy: 0, vz: 70, g: 0, life: 0.7, max: 0.7, size: 5, color: '#ff8a2a', glow: true });
  }

  function dragon(c, m, t, a) {
    const s = m.r / 80; c.scale(s, s);
    const k = strike(a), flap = Math.sin(t * 4.2 + m.id), br = Math.sin(t * 2) * 2;
    const red = '#c0401e', dark = '#7a2414', belly = '#f0a050';
    const neck = k < 0 ? k * 14 : k * 26;
    // far wing
    const wing = (sx, rot, col) => {
      c.save(); c.translate(sx, -96 + br); c.rotate(rot);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(-30, -70); c.lineTo(-96, -96); c.quadraticCurveTo(-88, -60, -110, -34); c.quadraticCurveTo(-80, -36, -76, -14); c.quadraticCurveTo(-50, -20, -40, 4); c.closePath();
      fillOut(c, col, false, 2.6);
      c.strokeStyle = shade(col, -0.35); c.lineWidth = 3; c.beginPath(); c.moveTo(-30, -70); c.lineTo(-110, -34); c.moveTo(-30, -70); c.lineTo(-76, -14); c.moveTo(-30, -70); c.lineTo(-40, 4); c.stroke();
      c.restore();
    };
    wing(-6, -0.25 - flap * 0.35, shade(red, -0.35));
    // tail
    const tw = Math.sin(t * 2.6 + m.id) * 10;
    c.beginPath(); c.moveTo(-40, -70); c.quadraticCurveTo(-96, -40, -126, -70 + tw); c.lineTo(-140, -66 + tw); c.lineTo(-124, -58 + tw); c.quadraticCurveTo(-92, -24, -34, -48); c.closePath(); fillOut(c, grad(c, -80, -30, red, dark), false, 2.6);
    for (let i = 0; i < 4; i++) { const x = -60 - i * 18, y = -60 - i * 2 + tw * (i / 4); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 4, y - 12); c.lineTo(x - 10, y + 1); fillOut(c, '#f0e0c0', false, 1.5); }
    // legs
    limb(c, -22, -50, -26, 0, 16, dark); limb(c, 20, -50, 22, 0, 16, dark);
    for (const fx of [-26, 22]) { c.beginPath(); c.ellipse(fx + 6, -2, 12, 5, 0, 0, TAU); fillOut(c, dark, false, 2); }
    // body
    c.beginPath(); c.ellipse(0, -74 + br, 52, 36, -0.08, 0, TAU); fillOut(c, grad(c, -110, -40, shade(red, 0.15), dark), false, 2.8);
    c.beginPath(); c.ellipse(10, -62 + br, 32, 20, -0.15, 0, TAU); fillOut(c, belly, false, 2);
    c.strokeStyle = shade(belly, -0.25); c.lineWidth = 2; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(10 + i * 10, -80 + br); c.quadraticCurveTo(14 + i * 10, -62 + br, 8 + i * 10, -44 + br); c.stroke(); }
    // neck + head
    const hx = 72 + neck, hy = -134 + br - Math.min(0, k) * 10 + Math.max(0, k) * 14;
    c.lineCap = 'round'; c.strokeStyle = OUT; c.lineWidth = 27; c.beginPath(); c.moveTo(30, -90 + br); c.quadraticCurveTo(56, -120, hx - 8, hy + 6); c.stroke();
    c.strokeStyle = red; c.lineWidth = 22; c.stroke();
    c.save(); c.translate(hx, hy); c.rotate(0.15 + Math.max(0, k) * 0.25);
    c.beginPath(); c.moveTo(-12, -24); c.lineTo(-30, -46); c.lineTo(-6, -22); c.closePath(); fillOut(c, '#f0e0c0', false, 2);
    c.beginPath(); c.moveTo(-2, -22); c.lineTo(-10, -44); c.lineTo(8, -20); c.closePath(); fillOut(c, '#f0e0c0', false, 2);
    const jaw = a >= 0 ? Math.max(0, k) * 0.55 + 0.08 : 0.05;
    c.save(); c.translate(-4, 6); c.rotate(jaw); c.beginPath(); c.moveTo(-10, -2); c.lineTo(36, 2); c.lineTo(28, 10); c.lineTo(-10, 10); c.closePath(); fillOut(c, dark, false, 2.2); c.restore();
    c.beginPath(); c.moveTo(-22, 0); c.quadraticCurveTo(-18, -24, 6, -22); c.lineTo(40, -6); c.quadraticCurveTo(44, 4, 36, 6); c.lineTo(-4, 8); c.quadraticCurveTo(-20, 12, -22, 0); c.closePath(); fillOut(c, grad(c, -24, 8, shade(red, 0.2), red), false, 2.4);
    c.fillStyle = '#ffd84a'; c.beginPath(); c.ellipse(10, -10, 5, 3.4, -0.2, 0, TAU); c.fill(); c.fillStyle = OUT; c.fillRect(9, -13, 2, 6);
    c.fillStyle = OUT; c.beginPath(); c.arc(36, -2, 2.4, 0, TAU); c.fill();
    if (k > 0.1) { add(c, glow('#ff8a2a'), 30, -40, 120, 80, k); add(c, glow('#fff0b0'), 34, -20, 50, 40, k); }
    else add(c, glow('#ff6a2a'), 30, -10, 20 + Math.sin(t * 6) * 4, 20, 0.5);
    c.restore();
    // near wing
    wing(10, 0.35 + flap * 0.4 + Math.PI * 0.05, red);
  }

  function golem(c, m, t, a) {
    const s = m.r / 84; c.scale(s, s);
    const k = strike(a), br = Math.sin(t * 1.6 + m.id) * 2;
    const raise = k < 0 ? -k : 0, slam = k > 0 ? k : 0;
    const st = '#7a7686', st2 = '#5a5666';
    // legs
    c.beginPath(); c.roundRect(-44, -50, 32, 50, 8); fillOut(c, grad(c, -50, 0, st, st2), false, 2.6);
    c.beginPath(); c.roundRect(12, -50, 32, 50, 8); fillOut(c, grad(c, -50, 0, st, st2), false, 2.6);
    // arms behind
    const ay = -150 - raise * 50 + slam * 40;
    c.beginPath(); c.roundRect(-100, ay + 14, 40, 96, 16); fillOut(c, grad(c, ay, ay + 110, st2, '#46424e'), false, 2.6);
    // torso
    c.save(); c.translate(0, br);
    c.beginPath(); c.moveTo(-62, -60); c.lineTo(-72, -146); c.quadraticCurveTo(0, -176, 72, -146); c.lineTo(62, -60); c.quadraticCurveTo(0, -40, -62, -60); c.closePath(); fillOut(c, grad(c, -170, -50, '#9a96a6', st2), false, 3);
    c.strokeStyle = rgba('#2a2632', 0.45); c.lineWidth = 2.4; c.beginPath(); c.moveTo(-66, -110); c.lineTo(66, -112); c.moveTo(-20, -152); c.lineTo(-24, -110); c.moveTo(30, -110); c.lineTo(26, -62); c.moveTo(-40, -110); c.lineTo(-36, -60); c.stroke();
    // moss on shoulders
    c.fillStyle = '#5a9a4a'; for (const sx of [-1, 1]) { c.beginPath(); c.ellipse(sx * 52, -150, 22, 9, sx * -0.2, 0, TAU); c.fill(); c.fillStyle = '#7ab85a'; c.beginPath(); c.ellipse(sx * 48, -154, 12, 5, 0, 0, TAU); c.fill(); c.fillStyle = '#5a9a4a'; }
    // runes
    const rg = 0.6 + 0.4 * Math.sin(t * 2 + m.id) + raise * 0.4;
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= Math.min(1, rg); c.strokeStyle = '#c08aff'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-28, -130); c.lineTo(0, -108); c.lineTo(28, -130); c.moveTo(0, -108); c.lineTo(0, -72); c.moveTo(-14, -86); c.lineTo(14, -86); c.stroke();
    c.drawImage(glow('#b07aff'), -40, -140, 80, 80); c.restore();
    // head
    c.beginPath(); c.roundRect(-26, -200, 52, 40, 12); fillOut(c, grad(c, -200, -160, '#a6a2b2', st), false, 2.6);
    c.fillStyle = '#2a2432'; c.fillRect(-18, -186, 36, 9);
    add(c, glow('#d0a0ff'), -24, -196, 48, 30, 0.9); c.fillStyle = '#f0e0ff'; c.fillRect(-14, -184, 8, 5); c.fillRect(6, -184, 8, 5);
    c.restore();
    // front arm
    c.beginPath(); c.roundRect(58, ay + 10, 44, 104, 18); fillOut(c, grad(c, ay, ay + 120, st, st2), false, 2.8);
    c.fillStyle = '#5a9a4a'; c.beginPath(); c.ellipse(80, ay + 14, 16, 6, 0, 0, TAU); c.fill();
    if (slam > 0.85 && !m._slamFx) { m._slamFx = true; FX.ring(m.x, m.y, 170, '#c08aff', 0.4, 8); FX.dust && FX.dust(m.x, m.y, 150); }
    if (a < 0.4) m._slamFx = false;
  }

  const LOOKS = { wolf, spirit, magma, dragon, golem };
  function monsterBody(c, m, X, Y) {
    const g = this.g, t = this.time;
    const right = Math.cos(m.face) >= 0 ? 1 : -1;
    const a = m.anim.atk > 0 ? 1 - m.anim.atk / 0.45 : -1;
    c.save(); c.translate(X, Y); c.scale(right, 1);
    if (m.dead) { const k = ease(clamp01((g.time - m.deathT) * 3)); c.translate(0, 6 * k); c.rotate(-0.9 * k); c.scale(1, 1 - 0.25 * k); }
    if (m.anim.hit > 0) c.translate(-4 * m.anim.hit / 0.18, 0);
    (LOOKS[m.look] || wolf)(c, m, t, a, m.moving ? m.anim.walk : 0);
    c.restore();
  }
  P.drawMonster = function (c, m) {
    const g = this.g, fade = m.dead ? Math.max(0, 1 - (g.time - m.deathT) / 0.6) : 1;
    const hover = m.look === 'spirit';
    this.shadow(c, m.x, m.y, m.r * (hover ? 0.9 : 1.2), (hover ? 0.22 : 0.35) * fade);
    c.globalAlpha = fade * (m.returning ? 0.75 : 1);
    if (!m.dead && m.anim.hit > 0) { const w = Math.max(220, m.r * 5), h = Math.max(200, m.r * 4.2); withFlash(c, m.x, m.y, w, h, m.anim.hit * 3, (o) => monsterBody.call(this, o, m, 0, 0)); }
    else monsterBody.call(this, c, m, m.x, m.y);
    c.globalAlpha = 1;
  };

  // ---------------- towers ----------------
  function towerShape(c, R, t, col, vuln) {
    const g = R.g, T = R.time;
    // platform
    c.beginPath(); for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU + TAU / 16; c.lineTo(Math.cos(an) * 86, Math.sin(an) * 44); } c.closePath(); fillOut(c, '#6a665e', false, 3);
    c.beginPath(); for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU + TAU / 16; c.lineTo(Math.cos(an) * 74, Math.sin(an) * 37 - 12); } c.closePath(); fillOut(c, grad(c, -50, 26, '#a49e92', '#7a766c'), false, 2.4);
    c.fillStyle = rgba(col, 0.75); for (let i = 0; i < 4; i++) { const an = (i / 4) * TAU + 0.4; c.beginPath(); c.arc(Math.cos(an) * 56, Math.sin(an) * 28 - 12, 4, 0, TAU); c.fill(); }
    // pillar
    c.beginPath(); c.moveTo(-42, -16); c.lineTo(-30, -186); c.lineTo(30, -186); c.lineTo(42, -16); c.closePath();
    const gr = c.createLinearGradient(-42, 0, 42, 0); gr.addColorStop(0, '#68645c'); gr.addColorStop(0.42, '#c4beb0'); gr.addColorStop(1, '#58544c');
    fillOut(c, gr, false, 3);
    c.save(); c.clip();
    c.strokeStyle = 'rgba(40,36,32,0.28)'; c.lineWidth = 2;
    for (let y = -30, r = 0; y > -186; y -= 22, r++) { c.beginPath(); c.moveTo(-50, y); c.lineTo(50, y); c.stroke(); for (let x = -40 + (r % 2) * 14; x < 44; x += 28) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 22); c.stroke(); } }
    c.fillStyle = 'rgba(100,150,80,0.55)'; c.beginPath(); c.ellipse(-30, -24, 16, 10, 0.3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(26, -40, 10, 6, -0.4, 0, TAU); c.fill();
    c.restore();
    // team bands with trim
    for (const [y, h] of [[-122, 13], [-62, 9]]) { c.beginPath(); c.rect(-38 + (y + 186) * 0.02, y, 76 - (y + 186) * 0.04, h); fillOut(c, grad(c, y, y + h, shade(col, 0.25), shade(col, -0.25)), false, 2); c.fillStyle = '#e8c870'; c.fillRect(-36, y + h - 2, 72, 2); }
    // cloth banners
    const wave = Math.sin(T * 3 + t.id) * 5;
    for (const sx of [-1, 1]) {
      c.beginPath(); c.moveTo(sx * 30, -178); c.quadraticCurveTo(sx * (46 + wave * 0.5), -150, sx * (52 + wave), -118); c.lineTo(sx * (40 + wave * 0.6), -126); c.lineTo(sx * (34 + wave * 0.3), -112); c.lineTo(sx * 30, -134); c.closePath();
      fillOut(c, grad(c, -178, -112, shade(col, 0.05), shade(col, -0.4)), false, 2);
    }
    // battlement cap
    c.beginPath(); c.ellipse(0, -188, 44, 16, 0, 0, TAU); fillOut(c, '#56524a', false, 2.6);
    for (let i = 0; i < 6; i++) { const an = Math.PI + (i / 5) * Math.PI; const x = Math.cos(an) * 40, y = -188 + Math.sin(an) * 14; c.beginPath(); c.rect(x - 6, y - 12, 12, 12); fillOut(c, '#7a766c', false, 1.8); }
    c.beginPath(); c.ellipse(0, -192, 30, 9, 0, 0, TAU); c.fillStyle = '#2a2622'; c.fill();
    add(c, glow(col), -30, -206, 60, 30, 0.8);
  }
  function drawTowerCrystal(c, R, t, col) {
    const fy = -232 + Math.sin(R.time * 2 + t.id) * 6, charging = t.target && t.atkCd < 0.4;
    add(c, glow(col), -52, fy - 52, 104, 104, charging ? 1 : 0.7);
    c.save(); c.translate(0, fy); c.rotate(Math.sin(R.time * 1.3 + t.id) * 0.12);
    c.beginPath(); c.moveTo(0, -36); c.lineTo(19, 0); c.lineTo(0, 32); c.lineTo(-19, 0); c.closePath(); fillOut(c, shade(col, 0.3), false, 2.4);
    c.fillStyle = shade(col, 0.75); c.beginPath(); c.moveTo(0, -36); c.lineTo(6, 0); c.lineTo(0, 32); c.lineTo(-19, 0); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); c.moveTo(-4, -26); c.lineTo(-10, -4); c.lineTo(-6, -4); c.closePath(); c.fill();
    c.restore();
    // orbiting rune stones
    for (let i = 0; i < 3; i++) { const an = R.time * 1.5 + (i * TAU) / 3 + t.id, x = Math.cos(an) * 34, y = fy + Math.sin(an) * 9; c.beginPath(); c.arc(x, y, 4.5, 0, TAU); fillOut(c, shade(col, 0.5), false, 1.4); }
    return fy;
  }
  P.drawTower = function (c, t) {
    const g = this.g, col = SR.TEAM_COLOR[t.team];
    const since = t.dead ? g.time - t.deathT : -1;
    if (t.dead) {
      // rubble
      const rk = clamp01(since / 0.9);
      c.save(); c.translate(t.x, t.y);
      for (let i = 0; i < 9; i++) { const an = i * 0.75 + t.id, rr = 34 + (i % 3) * 16; c.beginPath(); c.ellipse(Math.cos(an) * rr, Math.sin(an) * rr * 0.5 - 4, (16 + (i % 4) * 5) * rk, (10 + (i % 3) * 3) * rk, an, 0, TAU); fillOut(c, i % 2 ? '#6a665e' : '#8a867c', false, 2); }
      c.beginPath(); c.ellipse(0, 0, 58 * rk, 26 * rk, 0, 0, TAU); fillOut(c, '#4a4640', false, 2);
      if (rk >= 1) { c.fillStyle = rgba(col, 0.6); c.beginPath(); c.moveTo(-26, -8); c.lineTo(-6, -24); c.lineTo(18, -14); c.lineTo(10, -2); c.closePath(); c.fill(); }
      c.restore();
      // collapsing pillar
      if (since < 1.3) {
        const k = clamp01(since / 1.3), side = t.id % 2 ? 1 : -1;
        c.save(); c.translate(t.x, t.y); c.globalAlpha = 1 - ease(k);
        c.beginPath(); c.rect(-200, -400, 400, 400 + 6); c.clip();
        c.translate(0, ease(k) * 150); c.rotate(side * k * k * 0.35);
        towerShape(c, this, t, col, false);
        c.restore(); c.globalAlpha = 1;
        if (since < 0.05 && !t._crumbleFx) { t._crumbleFx = true; for (let i = 0; i < 18; i++) FX.part({ x: t.x + (Math.random() - 0.5) * 80, y: t.y, z: 40 + Math.random() * 160, vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.5) * 120, vz: 120 + Math.random() * 260, g: 900, life: 1.1, max: 1.1, size: 7 + Math.random() * 6, color: '#8a867c', smoke: true }); }
      }
      return;
    }
    const vuln = g.structureVulnerable(t);
    this.shadow(c, t.x + 10, t.y + 6, 92, 0.4);
    c.save(); c.translate(t.x, t.y);
    towerShape(c, this, t, col, vuln);
    if (t.anim.hit > 0) { c.save(); c.globalAlpha = Math.min(0.7, t.anim.hit * 3); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-42, -16); c.lineTo(-30, -186); c.lineTo(30, -186); c.lineTo(42, -16); c.closePath(); c.fill(); c.restore(); }
    const fy = drawTowerCrystal(c, this, t, col);
    if (!vuln) { c.strokeStyle = rgba('#ffffff', 0.22 + 0.06 * Math.sin(this.time * 3)); c.lineWidth = 4; c.beginPath(); c.ellipse(0, -112, 74, 152, 0, 0, TAU); c.stroke(); }
    c.restore();
    if (t.target && t.target.kind === 'hero' && g.alive(t.target)) { c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba(col, 0.35 + 0.2 * Math.sin(this.time * 20)); c.lineWidth = 5; c.beginPath(); c.moveTo(t.x, t.y + fy); c.lineTo(t.target.x, t.target.y - 40); c.stroke(); c.restore(); }
  };

  // ---------------- crystal: shatter on death ----------------
  const _crystal = P.drawCrystal;
  P.drawCrystal = function (c, u) {
    if (!u.dead) return _crystal.call(this, c, u);
    const since = this.g.time - u.deathT, col = SR.TEAM_COLOR[u.team];
    c.fillStyle = '#3a3a3a'; c.beginPath(); c.ellipse(u.x, u.y, 130, 70, 0, 0, TAU); c.fill();
    c.fillStyle = '#5a5650'; c.beginPath(); c.ellipse(u.x, u.y - 8, 100, 48, 0, 0, TAU); c.fill();
    if (since > 3) return;
    for (let i = 0; i < 14; i++) {
      const an = (i / 14) * TAU + u.id, sp = 160 + (i % 4) * 70, k = Math.min(since, 1.4);
      const x = u.x + Math.cos(an) * sp * k, y = u.y - 200 + Math.sin(an) * sp * 0.5 * k + 420 * k * k * 0.5 - 0 * k;
      const yy = Math.min(u.y + Math.sin(an) * 60, y);
      c.save(); c.translate(x, yy); c.rotate(since * (3 + i % 3) * (i % 2 ? 1 : -1)); c.globalAlpha = since < 2 ? 1 : 3 - since;
      c.beginPath(); c.moveTo(0, -16 - (i % 3) * 6); c.lineTo(9, 0); c.lineTo(0, 12); c.lineTo(-9, 0); c.closePath(); fillOut(c, shade(col, 0.2 + (i % 3) * 0.2), false, 2);
      c.restore();
    }
    c.globalAlpha = 1;
    if (since < 1) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - since; c.drawImage(glow('#ffffff'), u.x - 220, u.y - 420, 440, 440); c.restore(); }
  };
})(window.SR);
