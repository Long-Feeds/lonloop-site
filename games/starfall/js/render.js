// 星陨峡谷 — renderer: terrain, characters, structures, effects, overlays.
'use strict';
(function (SR) {
  const TAU = Math.PI * 2;
  const hyp = Math.hypot;
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------------- glow sprites ----------------
  const glowCache = {};
  function glow(color) {
    if (glowCache[color]) return glowCache[color];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, color); gr.addColorStop(0.35, color + 'aa'); gr.addColorStop(1, color + '00');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return (glowCache[color] = c);
  }
  // hex '#rrggbb' -> rgba string
  function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
  function shade(hex, f) { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; if (f > 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; } return `rgb(${r | 0},${g | 0},${b | 0})`; }
  SR.rgba = rgba; SR.shade = shade;

  // ---------------- FX system ----------------
  const FX = {
    list: [], parts: [], nums: [], shakeT: 0, shakeA: 0, game: null,
    add(o) { o.t = 0; o.layer = o.layer || 'top'; this.list.push(o); return o; },
    part(p) { if (this.parts.length < 900) this.parts.push(p); },
    shake(a, near) { const pl = this.game && this.game.player; if (near && pl && hyp(near.x - pl.x, near.y - pl.y) > 1300) return; this.shakeA = Math.max(this.shakeA, a); this.shakeT = 0.35; },
    burst(x, y, color, n = 14, speed = 300, size = 7, life = 0.6, z = 30) {
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = speed * rand(0.3, 1); this.part({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7, vz: rand(50, 260), g: 600, life: life * rand(0.6, 1.2), max: life, size: size * rand(0.6, 1.3), color, glow: true }); }
    },
    sparks(x, y, color, n = 6) { this.burst(x, y, color, n, 380, 4, 0.3, 40); },
    smoke(x, y, n = 8, color = '#9a8d7a', size = 30) {
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU; this.part({ x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20, z: 5, vx: Math.cos(a) * rand(40, 140), vy: Math.sin(a) * rand(30, 90), vz: rand(10, 60), g: 0, life: rand(0.5, 1.1), max: 1, size: size * rand(0.6, 1.4), color, smoke: true }); }
    },
    ring(x, y, r, color, dur = 0.5, w = 10) {
      this.add({ layer: 'ground', dur, draw(c, k) { c.globalAlpha = 1 - k; c.strokeStyle = color; c.lineWidth = w * (1 - k * 0.6); c.beginPath(); c.ellipse(x, y, r * (0.3 + k * 0.7), r * (0.3 + k * 0.7) * 0.92, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; } });
    },
    telegraph(x, y, r, color, dur, danger) {
      this.add({ layer: 'ground', dur, draw(c, k) {
        c.fillStyle = rgba(color, 0.14); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
        c.fillStyle = rgba(color, 0.28); c.beginPath(); c.arc(x, y, r * k, 0, TAU); c.fill();
        c.strokeStyle = rgba(color, 0.85); c.lineWidth = 6; c.setLineDash(danger ? [26, 16] : []); c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); c.setLineDash([]);
      } });
    },
    explosion(x, y, r, color) {
      this.add({ layer: 'top', dur: 0.45, draw(c, k) {
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = (1 - k) * 0.9; c.drawImage(glow(color), x - r * (0.6 + k), y - r * (0.6 + k) - 30, r * 2 * (0.6 + k), r * 2 * (0.6 + k));
        c.globalAlpha = (1 - k); c.drawImage(glow('#fff1c4'), x - r * 0.5 * (1 - k), y - r * 0.5 * (1 - k) - 30, r * (1 - k), r * (1 - k));
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      } });
      this.ring(x, y, r * 1.1, color, 0.4, 12);
      this.burst(x, y, color, 22, 420, 9, 0.7);
      this.burst(x, y, '#ffe9a8', 10, 260, 6, 0.5);
      this.smoke(x, y, 6, '#5a4a40', 40);
      this.scorch(x, y, r * 0.8);
    },
    scorch(x, y, r) { this.add({ layer: 'ground', dur: 3, draw(c, k) { c.globalAlpha = 0.35 * (1 - k); c.fillStyle = '#1a120c'; c.beginPath(); c.ellipse(x, y, r, r * 0.8, 0, 0, TAU); c.fill(); c.globalAlpha = 1; } }); },
    slashAt(x, y, ang, color) {
      this.add({ layer: 'top', dur: 0.22, draw(c, k) {
        c.save(); c.translate(x, y - 35); c.rotate(ang + Math.PI / 2); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - k;
        c.strokeStyle = color; c.lineWidth = 10 * (1 - k); c.beginPath(); c.moveTo(-70, -20); c.quadraticCurveTo(0, 25, 70, -20); c.stroke();
        c.restore(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      } });
      this.sparks(x, y, color, 5);
    },
    crossSlash(x, y, r, color) {
      this.add({ layer: 'top', dur: 0.45, draw(c, k) {
        c.save(); c.translate(x, y - 30); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - k; c.strokeStyle = color; c.lineCap = 'round';
        for (let i = 0; i < 3; i++) { c.rotate(TAU / 6 + i * 0.4); c.lineWidth = (16 - i * 4) * (1 - k); const L = r * (0.6 + k * 0.6); c.beginPath(); c.moveTo(-L, 0); c.lineTo(L, 0); c.stroke(); }
        c.restore(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      } });
    },
    spin(h, r, color) {
      this.add({ layer: 'top', dur: 0.4, draw(c, k) {
        c.save(); c.translate(h.x, h.y - 30); c.scale(1, 0.55); c.rotate(k * TAU * 1.6); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - k * 0.8;
        for (let i = 0; i < 3; i++) { c.rotate(TAU / 3); c.strokeStyle = color; c.lineWidth = 14 * (1 - k); c.beginPath(); c.arc(0, 0, r * (0.5 + k * 0.5), 0, 1.4); c.stroke(); }
        c.restore(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      } });
      this.ring(h.x, h.y, r, color, 0.4, 8);
    },
    cleave(h, ang, r, color) {
      this.add({ layer: 'top', dur: 0.3, draw(c, k) {
        c.save(); c.translate(h.x, h.y - 25); c.scale(1, 0.7); c.globalCompositeOperation = 'lighter'; c.globalAlpha = (1 - k) * 0.85;
        const g = c.createRadialGradient(0, 0, r * 0.3, 0, 0, r); g.addColorStop(0, rgba(color, 0)); g.addColorStop(0.8, rgba(color, 0.7)); g.addColorStop(1, rgba('#ffffff', 0.9));
        c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); const a0 = ang - 0.95, sweep = 1.9 * Math.min(1, k * 2.2); c.arc(0, 0, r, a0, a0 + sweep); c.closePath(); c.fill();
        c.restore(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      } });
    },
    afterimage(h, color, dur) {
      let last = 0;
      this.add({ layer: 'top', dur, draw(c, k, R) {
        if (k - last > 0.05) { last = k; const x = h.x, y = h.y, z = h.z || 0, face = h.face; FX.add({ layer: 'top', dur: 0.3, draw(c2, k2) { c2.globalAlpha = 0.4 * (1 - k2); c2.save(); R.drawHeroBody(c2, h, x, y - z, true, color); c2.restore(); c2.globalAlpha = 1; } }); }
      } });
    },
    muzzle(h, ang, color) { this.burst(h.x + Math.cos(ang) * 40, h.y + Math.sin(ang) * 40, color, 8, 200, 6, 0.3); },
    firePillar(x, y, r) {
      this.add({ layer: 'top', dur: 0.7, draw(c, k) {
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + k * 2; const px = x + Math.cos(a) * r * 0.8, py = y + Math.sin(a) * r * 0.7; const hgt = 140 * Math.sin(Math.min(1, k * 2) * Math.PI) ; c.globalAlpha = (1 - k); c.drawImage(glow('#ff6a2a'), px - 40, py - hgt - 40, 80, hgt + 60); }
        c.globalAlpha = (1 - k) * 0.8; c.drawImage(glow('#ffb04a'), x - r, y - r * 0.9, r * 2, r * 1.8);
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      } });
      this.ring(x, y, r, '#ffb04a', 0.5, 16); this.burst(x, y, '#ff8a3a', 26, 380, 8, 0.8); this.scorch(x, y, r * 0.9);
    },
    meteor(x, y, dur) {
      this.add({ layer: 'top', dur, draw(c, k) {
        const h = 900 * (1 - k), ox = -360 * (1 - k);
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 6; i++) { const kk = Math.max(0, k - i * 0.04); const hh = 900 * (1 - kk), oo = -360 * (1 - kk); c.globalAlpha = 0.6 - i * 0.09; c.drawImage(glow('#ff7a2a'), x + oo - 50 + i * 4, y - hh - 50, 100 - i * 10, 100 - i * 10); }
        c.globalAlpha = 1; c.drawImage(glow('#fff0b0'), x + ox - 34, y - h - 34, 68, 68);
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 0.25 + k * 0.4; c.fillStyle = '#000'; c.beginPath(); c.ellipse(x, y, 60 * k + 20, 30 * k + 10, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
      } });
    },
    arrowRain(x, y, r, dur) {
      this.add({ layer: 'ground', dur, draw(c, k) { c.fillStyle = rgba('#ffd23d', 0.12 * (1 - k)); c.strokeStyle = rgba('#ffd23d', 0.6 * (1 - k)); c.lineWidth = 5; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.stroke(); } });
      this.add({ layer: 'top', dur, acc: 0, draw(c, k, R, dt) {
        this.acc += dt; while (this.acc > 0.03 && k < 0.92) { this.acc -= 0.03; const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * r; FX.add({ layer: 'top', dur: 0.25, px: x + Math.cos(a) * rr, py: y + Math.sin(a) * rr, draw(c2, k2) { const hh = 500 * (1 - k2); c2.strokeStyle = '#fff2b0'; c2.lineWidth = 5; c2.globalAlpha = 0.9; c2.beginPath(); c2.moveTo(this.px - hh * 0.3, this.py - hh - 60); c2.lineTo(this.px - hh * 0.3 + 18, this.py - hh); c2.stroke(); c2.globalAlpha = 1; if (k2 > 0.9 && !this.s) { this.s = 1; FX.sparks(this.px, this.py, '#ffe58a', 2); } } }); }
      } });
    },
    dust(x, y, r) { this.smoke(x, y, 10, '#b8a07a', r * 0.4); },
    quake(x, y, r, color = '#ffb060') {
      this.ring(x, y, r, color, 0.55, 22); this.ring(x, y, r * 0.6, '#ffffff', 0.35, 10);
      this.smoke(x, y, 16, '#8a7458', 50); this.burst(x, y, '#c8a67a', 18, 420, 10, 0.8, 5);
      this.add({ layer: 'ground', dur: 2.5, draw(c, k) {
        c.globalAlpha = 0.6 * (1 - k); c.strokeStyle = '#2a1d10'; c.lineWidth = 7; c.lineCap = 'round';
        for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.3; c.beginPath(); c.moveTo(x + Math.cos(a) * 30, y + Math.sin(a) * 24); c.lineTo(x + Math.cos(a + 0.15) * r * 0.55, y + Math.sin(a + 0.15) * r * 0.45); c.lineTo(x + Math.cos(a - 0.1) * r * 0.95, y + Math.sin(a - 0.1) * r * 0.8); c.stroke(); }
        c.globalAlpha = 1;
      } });
    },
    vineBind(u, dur) {
      this.add({ layer: 'top', dur, draw(c, k) {
        if (u.dead) return; c.save(); c.translate(u.x, u.y); c.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
        c.strokeStyle = '#3fae4a'; c.lineWidth = 7; c.lineCap = 'round';
        for (let i = 0; i < 4; i++) { const a = i * 1.6 + k * 2; c.beginPath(); c.moveTo(Math.cos(a) * 46, 6); c.bezierCurveTo(Math.cos(a + 1) * 50, -30, Math.cos(a + 2) * 40, -50, Math.cos(a + 2.5) * 20, -70); c.stroke(); }
        c.fillStyle = '#7fe07a'; for (let i = 0; i < 5; i++) { const a = i * 1.3 + k; c.beginPath(); c.ellipse(Math.cos(a) * 36, -20 - i * 10, 9, 5, a, 0, TAU); c.fill(); }
        c.restore(); c.globalAlpha = 1;
      } });
    },
    healBurst(u) {
      for (let i = 0; i < 10; i++) this.part({ x: u.x + rand(-30, 30), y: u.y + rand(-10, 10), z: rand(0, 40), vx: 0, vy: 0, vz: rand(80, 160), g: 0, life: rand(0.6, 1), max: 1, size: rand(6, 11), color: '#7dffa0', glow: true, plus: true });
      this.ring(u.x, u.y, 90, '#7dffa0', 0.5, 6);
    },
    leafShield(u) { this.ring(u.x, u.y, 110, '#9dffb0', 0.6, 8); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; this.part({ x: u.x + Math.cos(a) * 70, y: u.y + Math.sin(a) * 50, z: 40, vx: -Math.sin(a) * 120, vy: Math.cos(a) * 80, vz: 60, g: 0, life: 0.8, max: 0.8, size: 9, color: '#7fe07a', glow: true }); } },
    bloom(x, y, r) {
      this.add({ layer: 'ground', dur: 0.9, draw(c, k) { c.globalAlpha = 0.5 * (1 - k); const g = c.createRadialGradient(x, y, 0, x, y, r * k); g.addColorStop(0, 'rgba(125,255,160,0)'); g.addColorStop(0.85, 'rgba(125,255,160,0.25)'); g.addColorStop(1, 'rgba(200,255,210,0.8)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * k, 0, TAU); c.fill(); c.globalAlpha = 1; } });
      for (let i = 0; i < 30; i++) { const a = Math.random() * TAU, rr = Math.random() * r; this.part({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr, z: 0, vx: 0, vy: 0, vz: rand(60, 140), g: 0, life: rand(0.6, 1.2), max: 1, size: rand(5, 10), color: ['#ff9ad5', '#ffe17a', '#7dffa0'][i % 3], glow: true }); }
    },
    aura(h, color, dur) {
      this.add({ layer: 'ground', dur, draw(c, k) { if (!FX.game.alive(h)) return; const p = 0.5 + 0.5 * Math.sin(k * 40); c.globalAlpha = 0.35 + p * 0.2; c.strokeStyle = color; c.lineWidth = 6; c.beginPath(); c.ellipse(h.x, h.y, 60, 40, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; if (Math.random() < 0.3) FX.part({ x: h.x + rand(-30, 30), y: h.y, z: rand(10, 60), vx: 0, vy: 0, vz: 140, g: 0, life: 0.5, max: 0.5, size: 7, color, glow: true }); } });
    },
    num(x, y, text, color, size, kind) { if (this.nums.length < 120) this.nums.push({ x: x + rand(-18, 18), y, text, color, size, t: 0, kind, vx: rand(-40, 40) }); },
    update(dt) {
      for (let i = this.list.length - 1; i >= 0; i--) { const f = this.list[i]; f.t += dt; if (f.t >= f.dur) this.list.splice(i, 1); }
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i]; p.life -= dt; if (p.life <= 0) { this.parts.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= (p.g || 0) * dt; if (p.z < 0) { p.z = 0; p.vz *= -0.3; p.vx *= 0.6; p.vy *= 0.6; }
        if (p.smoke) { p.vx *= 0.96; p.vy *= 0.96; p.size *= 1 + dt * 0.8; }
      }
      for (let i = this.nums.length - 1; i >= 0; i--) { const n = this.nums[i]; n.t += dt; if (n.t > 1.1) this.nums.splice(i, 1); }
      if (this.shakeT > 0) { this.shakeT -= dt; if (this.shakeT <= 0) this.shakeA = 0; }
    },
  };
  SR.FX = FX;

  // ---------------- Renderer ----------------
  class Renderer {
    constructor(canvas, game) {
      this.c = canvas; this.ctx = canvas.getContext('2d'); this.g = game; FX.game = game;
      FX.list = []; FX.parts = []; FX.nums = [];
      this.cam = { x: game.player.x, y: game.player.y }; this.time = 0;
      this.resize();
      this.buildTerrain();
      this.hookEvents();
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = window.innerWidth, H = window.innerHeight;
      this.c.width = Math.round(W * dpr); this.c.height = Math.round(H * dpr); this.c.style.width = W + 'px'; this.c.style.height = H + 'px';
      this.W = W; this.H = H; this.dpr = dpr;
      const portrait = H > W;
      this.zoom = portrait ? W / 1000 : Math.min(H / (H < 500 ? 760 : 900), W / 1500);
      if (this.terrain) this.vignette = null;
    }

    buildTerrain() {
      const MAP = SR.MAP;
      const ts = Math.min(0.6, Math.max(0.4, this.zoom * this.dpr));
      const N = Math.round(MAP * ts);
      const cv = document.createElement('canvas'); cv.width = cv.height = N;
      const c = cv.getContext('2d');
      c.scale(ts, ts);
      const rnd = SR.rng(7);
      // grass base
      const base = c.createLinearGradient(0, MAP, MAP, 0);
      base.addColorStop(0, '#3e7a3a'); base.addColorStop(0.5, '#4d8a3c'); base.addColorStop(1, '#5a7f36');
      c.fillStyle = base; c.fillRect(0, 0, MAP, MAP);
      const greens = ['#2f5f2c', '#5f9a45', '#6aa84a', '#3a6d33', '#7ab356', '#44803a'];
      for (let i = 0; i < 9000; i++) { c.globalAlpha = 0.08 + rnd() * 0.1; c.fillStyle = greens[(rnd() * greens.length) | 0]; const r = 10 + rnd() * 60; c.beginPath(); c.ellipse(rnd() * MAP, rnd() * MAP, r, r * 0.6, rnd() * 3, 0, TAU); c.fill(); }
      c.globalAlpha = 1;
      // jungle shade: darker away from lanes
      for (let i = 0; i < 700; i++) {
        const x = rnd() * MAP, y = rnd() * MAP; const ld = SR.laneDist(x, y);
        if (ld < 260) continue;
        c.globalAlpha = Math.min(0.22, (ld - 260) / 1800); c.fillStyle = '#1f3d1e'; const r = 120 + rnd() * 220; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      }
      c.globalAlpha = 1;
      // river
      const r0 = 700 * 1.25, r1 = MAP - r0, hw = 190;
      const pts = []; for (let t = 0; t <= 1.0001; t += 0.02) pts.push(r0 + (r1 - r0) * t);
      const edge = (s, side) => { const w = hw + Math.sin(s / 140) * 18 + Math.sin(s / 53) * 8; return { x: s + side * w / Math.SQRT2, y: s - side * w / Math.SQRT2 }; };
      const river = (pad) => { c.beginPath(); pts.forEach((s, i) => { const p = edge(s, 1); const q = { x: p.x + pad / Math.SQRT2, y: p.y - pad / Math.SQRT2 }; i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y); }); for (let i = pts.length - 1; i >= 0; i--) { const p = edge(pts[i], -1); c.lineTo(p.x - pad / Math.SQRT2, p.y + pad / Math.SQRT2); } c.closePath(); };
      // pools at both ends
      c.fillStyle = '#c9b585'; river(34); c.fill();
      for (const s of [r0, r1]) { c.beginPath(); c.arc(s, s, hw + 60, 0, TAU); c.fill(); }
      const wg = c.createLinearGradient(MAP / 2 - 150, MAP / 2 + 150, MAP / 2 + 150, MAP / 2 - 150);
      wg.addColorStop(0, '#1d6f8a'); wg.addColorStop(0.5, '#2a9db5'); wg.addColorStop(1, '#1d6f8a');
      c.fillStyle = wg; river(0); c.fill();
      for (const s of [r0, r1]) { c.beginPath(); c.arc(s, s, hw + 26, 0, TAU); c.fill(); }
      c.globalAlpha = 0.25; c.fillStyle = '#7fe3f0'; river(-90); c.fill(); c.globalAlpha = 1;
      this.riverPath = { r0, r1, hw };
      // river stones and lily pads
      for (let i = 0; i < 70; i++) { const s = r0 + rnd() * (r1 - r0); const side = rnd() < 0.5 ? 1 : -1; const w = hw * (0.75 + rnd() * 0.35); const x = s + side * w / Math.SQRT2, y = s - side * w / Math.SQRT2; c.fillStyle = rnd() < 0.5 ? '#8a8a80' : '#6f7268'; c.beginPath(); c.ellipse(x, y, 14 + rnd() * 20, 10 + rnd() * 12, rnd() * 3, 0, TAU); c.fill(); }
      for (let i = 0; i < 26; i++) { const s = r0 + rnd() * (r1 - r0); const off = (rnd() - 0.5) * hw; const x = s + off / Math.SQRT2, y = s - off / Math.SQRT2; c.fillStyle = '#3f8f4a'; c.beginPath(); c.arc(x, y, 16 + rnd() * 10, 0.4, TAU - 0.2); c.lineTo(x, y); c.fill(); if (rnd() < 0.4) { c.fillStyle = '#ff9ad5'; c.beginPath(); c.arc(x + 4, y - 3, 6, 0, TAU); c.fill(); } }
      // lanes
      const lane = (w, color) => { c.strokeStyle = color; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round'; for (const k of SR.LANE_KEYS) { const L = SR.LANES[k]; c.beginPath(); L.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); } };
      lane(SR.LANE_WIDTH + 70, 'rgba(60,48,28,0.35)');
      lane(SR.LANE_WIDTH + 30, '#8c7650');
      lane(SR.LANE_WIDTH, '#b8a175');
      lane(SR.LANE_WIDTH * 0.55, 'rgba(210,192,150,0.45)');
      // paving stones along lanes
      for (const k of SR.LANE_KEYS) {
        const L = SR.LANES[k];
        for (let i = 0; i < L.length - 1; i++) {
          const a = L[i], b = L[i + 1], len = hyp(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
          for (let d = 0; d < len; d += 34) for (let j = -2; j <= 2; j++) {
            if (rnd() < 0.35) continue;
            const off = j * 34 + (rnd() - 0.5) * 12;
            const x = a.x + Math.cos(ang) * d - Math.sin(ang) * off, y = a.y + Math.sin(ang) * d + Math.cos(ang) * off;
            c.fillStyle = ['#a8936a', '#c2ad82', '#9c8860', '#b5a078'][(rnd() * 4) | 0];
            c.save(); c.translate(x, y); c.rotate(ang + (rnd() - 0.5) * 0.3); c.beginPath(); c.roundRect ? c.roundRect(-14, -13, 28, 26, 6) : c.rect(-14, -13, 28, 26); c.fill(); c.restore();
          }
        }
      }
      // mid-lane bridge over river
      { const m = SR.P(2000, 2000); c.save(); c.translate(m.x, m.y); c.rotate(-Math.PI / 4); c.fillStyle = '#6b4a2a'; c.fillRect(-300, -SR.LANE_WIDTH / 2 - 14, 600, SR.LANE_WIDTH + 28); c.fillStyle = '#9a6e40'; for (let x = -290; x < 290; x += 30) c.fillRect(x, -SR.LANE_WIDTH / 2 - 8, 24, SR.LANE_WIDTH + 16); c.fillStyle = '#4a321c'; c.fillRect(-300, -SR.LANE_WIDTH / 2 - 22, 600, 12); c.fillRect(-300, SR.LANE_WIDTH / 2 + 10, 600, 12); c.restore(); }
      // bases
      for (const team of [0, 1]) {
        const cr = SR.CRYSTAL[team], f = SR.FOUNTAIN[team], col = SR.TEAM_COLOR[team];
        c.fillStyle = '#7d7a72'; c.beginPath(); c.arc((cr.x + f.x) / 2, (cr.y + f.y) / 2, 640, 0, TAU); c.fill();
        c.fillStyle = '#958f82'; c.beginPath(); c.arc((cr.x + f.x) / 2, (cr.y + f.y) / 2, 600, 0, TAU); c.fill();
        for (let rr = 120; rr < 600; rr += 70) { c.strokeStyle = 'rgba(60,55,48,0.5)'; c.lineWidth = 4; c.beginPath(); c.arc((cr.x + f.x) / 2, (cr.y + f.y) / 2, rr, 0, TAU); c.stroke(); }
        for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; c.strokeStyle = 'rgba(60,55,48,0.4)'; c.beginPath(); c.moveTo((cr.x + f.x) / 2 + Math.cos(a) * 120, (cr.y + f.y) / 2 + Math.sin(a) * 120); c.lineTo((cr.x + f.x) / 2 + Math.cos(a) * 600, (cr.y + f.y) / 2 + Math.sin(a) * 600); c.stroke(); }
        // rune circle under crystal
        c.strokeStyle = rgba(col, 0.75); c.lineWidth = 10; c.beginPath(); c.arc(cr.x, cr.y, 200, 0, TAU); c.stroke();
        c.lineWidth = 4; c.beginPath(); c.arc(cr.x, cr.y, 240, 0, TAU); c.stroke();
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; c.fillStyle = rgba(col, 0.7); c.beginPath(); c.arc(cr.x + Math.cos(a) * 220, cr.y + Math.sin(a) * 220, 12, 0, TAU); c.fill(); }
        // fountain pool
        const fg = c.createRadialGradient(f.x, f.y, 20, f.x, f.y, 260); fg.addColorStop(0, shade(col, 0.6)); fg.addColorStop(0.6, rgba(col, 0.7)); fg.addColorStop(1, rgba(col, 0));
        c.fillStyle = fg; c.beginPath(); c.arc(f.x, f.y, 260, 0, TAU); c.fill();
      }
      // camps: clearings
      for (const cp of SR.CAMPS) {
        const big = cp.type === 'dragon' || cp.type === 'golem';
        const R = big ? 300 : 190;
        const g = c.createRadialGradient(cp.x, cp.y, 10, cp.x, cp.y, R); g.addColorStop(0, big ? '#4a3d36' : '#6d5a3c'); g.addColorStop(0.7, big ? 'rgba(60,48,40,0.8)' : 'rgba(109,90,60,0.6)'); g.addColorStop(1, 'rgba(80,70,50,0)');
        c.fillStyle = g; c.beginPath(); c.arc(cp.x, cp.y, R, 0, TAU); c.fill();
        if (big) { c.strokeStyle = 'rgba(30,24,20,0.6)'; c.lineWidth = 16; c.beginPath(); c.arc(cp.x, cp.y, 250, 0, TAU); c.stroke(); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; c.fillStyle = '#6c6760'; c.beginPath(); c.ellipse(cp.x + Math.cos(a) * 262, cp.y + Math.sin(a) * 262, 26, 18, a, 0, TAU); c.fill(); } }
      }
      // tree shadows
      for (const o of SR.OBSTACLES) { c.fillStyle = 'rgba(10,25,10,0.35)'; c.beginPath(); c.ellipse(o.x + 22, o.y + 16, o.r * 1.1, o.r * 0.75, 0, 0, TAU); c.fill(); }
      // flowers / pebbles
      for (let i = 0; i < 1600; i++) {
        const x = rnd() * MAP, y = rnd() * MAP;
        if (SR.laneDist(x, y) < SR.LANE_WIDTH / 2 + 10 || SR.riverDist(x, y) < 230) continue;
        if (rnd() < 0.6) { c.strokeStyle = ['#2c5a28', '#6aa84a', '#86c25e'][(rnd() * 3) | 0]; c.lineWidth = 3; c.beginPath(); for (let b = 0; b < 3; b++) { c.moveTo(x + b * 5, y); c.lineTo(x + b * 5 + (rnd() - 0.5) * 8, y - 12 - rnd() * 8); } c.stroke(); }
        else { c.fillStyle = ['#ffe17a', '#ff9ad5', '#ffffff', '#b5a0ff'][(rnd() * 4) | 0]; c.beginPath(); c.arc(x, y, 4 + rnd() * 3, 0, TAU); c.fill(); }
      }
      // forest border
      for (let i = 0; i < 520; i++) {
        const side = i % 4; const t = rnd() * MAP; const d = rnd() * 170;
        const x = side === 0 ? d : side === 1 ? MAP - d : t, y = side === 2 ? d : side === 3 ? MAP - d : t;
        const r = 60 + rnd() * 70;
        c.fillStyle = 'rgba(8,20,8,0.4)'; c.beginPath(); c.arc(x + 14, y + 12, r, 0, TAU); c.fill();
        c.fillStyle = ['#1e4a22', '#275a2a', '#2f6a30', '#1a3f1e'][(rnd() * 4) | 0]; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
        c.fillStyle = 'rgba(140,200,110,0.15)'; c.beginPath(); c.arc(x - r * 0.25, y - r * 0.3, r * 0.5, 0, TAU); c.fill();
      }
      this.terrain = cv; this.ts = ts;
      // minimap base
      const mm = document.createElement('canvas'); mm.width = mm.height = 220;
      const mc = mm.getContext('2d'); mc.drawImage(cv, 0, 0, 220, 220);
      mc.fillStyle = 'rgba(0,10,20,0.25)'; mc.fillRect(0, 0, 220, 220);
      this.minimapBase = mm;
    }

    hookEvents() {
      const g = this.g;
      g.on('damage', ({ src, t, amt, type, crit }) => {
        const pl = g.player; const involved = src === pl || t === pl;
        if (!this.onScreen(t.x, t.y, 100)) return;
        if (!involved && t.kind !== 'hero' && !(src && src.kind === 'hero' && src.team === pl.team)) return;
        const color = t === pl ? '#ff5a5a' : crit ? '#ffcf3a' : type === 'magic' ? '#c78bff' : type === 'true' ? '#ffffff' : '#ffffff';
        FX.num(t.x, t.y - (t.kind === 'tower' ? 160 : 90), crit ? `${Math.round(amt)}!` : `${Math.round(amt)}`, color, crit ? 34 : involved ? 25 : 18, crit ? 'crit' : '');
      });
      g.on('heal', ({ u, amt }) => { if (amt > 30 && this.onScreen(u.x, u.y, 100)) FX.num(u.x, u.y - 90, `+${Math.round(amt)}`, '#6dff8f', 22); });
      g.on('gold', ({ u, g: gold }) => { if (u.isPlayer) FX.num(u.x + 30, u.y - 60, `+${gold}`, '#ffd34a', 20, 'gold'); });
      g.on('hit', ({ u, t }) => { if (this.onScreen(t.x, t.y, 50)) FX.sparks(t.x, t.y, u.kind === 'hero' ? (u.d.light || '#fff') : u.team === 0 ? '#9cc8ff' : '#ffb0a8', u.kind === 'hero' ? 6 : 3); });
      g.on('death', ({ u }) => {
        if (u.kind === 'tower') { FX.explosion(u.x, u.y - 60, 260, '#ffa040'); FX.smoke(u.x, u.y, 24, '#5a5048', 70); FX.burst(u.x, u.y, '#9a8f80', 30, 500, 14, 1.2, 80); FX.shake(16, u); SR.Audio.play('collapse', u); }
        else if (u.kind === 'crystal') { for (let i = 0; i < 6; i++) setTimeout(() => FX.explosion(u.x + rand(-120, 120), u.y + rand(-100, 100) - 80, 260, i % 2 ? SR.TEAM_COLOR[u.team] : '#ffffff'), i * 180); FX.shake(24, u); SR.Audio.play('collapse', u); }
        else if (u.kind === 'monster' && u.epic) { FX.explosion(u.x, u.y, 220, '#ffcf6a'); FX.shake(10, u); }
        else if (this.onScreen(u.x, u.y, 60)) FX.burst(u.x, u.y, u.team === 0 ? '#7fb2ff' : u.team === 1 ? '#ff8a8a' : '#c9b37a', 10, 220, 6, 0.5);
      });
      g.on('heroKill', ({ victim }) => { FX.burst(victim.x, victim.y, SR.TEAM_COLOR[victim.team], 30, 420, 9, 1); FX.ring(victim.x, victim.y, 200, '#ffffff', 0.5, 8); });
      g.on('levelup', ({ u }) => { if (!this.onScreen(u.x, u.y, 100)) return; FX.add({ layer: 'top', dur: 0.9, draw(c, k) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - k; c.drawImage(glow('#ffd84a'), u.x - 70, u.y - 220 * k - 60, 140, 200); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; } }); FX.ring(u.x, u.y, 130, '#ffd84a', 0.6, 8); if (u.isPlayer) FX.num(u.x, u.y - 140, '等级提升', '#ffd84a', 26, 'gold'); });
      g.on('flash', ({ u, from }) => { FX.burst(from.x, from.y, '#e9f4ff', 16, 240, 7, 0.5); FX.burst(u.x, u.y, '#ffffff', 16, 240, 7, 0.5); FX.ring(u.x, u.y, 90, '#cfe6ff', 0.35, 6); SR.Audio.play('flash', u); });
      g.on('healSpell', ({ u }) => FX.healBurst(u));
      g.on('recallDone', ({ u }) => { FX.ring(u.x, u.y, 160, '#9ad0ff', 0.6, 10); FX.burst(u.x, u.y, '#bfe3ff', 20, 260, 7, 0.7); });
      g.on('respawn', ({ u }) => FX.ring(u.x, u.y, 160, '#ffffff', 0.6, 8));
      g.on('slam', ({ x, y, r }) => { FX.ring(x, y, r, '#ff9a4a', 0.4, 10); FX.dust(x, y, r); });
      g.on('projHit', (p) => {
        if (p.kind === 'towerShot') { FX.burst(p.x, p.y + 30, SR.TEAM_COLOR[p.team], 10, 260, 7, 0.4); if (p.target === g.player) FX.shake(5); }
        else if (p.kind === 'staff') FX.burst(p.x, p.y + 30, '#ff8a3a', 6, 200, 6, 0.3);
        else if (p.kind === 'vine') FX.burst(p.x, p.y + 30, '#7fe07a', 6, 200, 6, 0.3);
      });
      g.on('cast', ({ u }) => { if (this.onScreen(u.x, u.y, 80)) FX.burst(u.x, u.y - 40, u.d.color, 8, 160, 6, 0.35); });
    }

    onScreen(x, y, pad = 0) {
      const z = this.zoom; const hw = this.W / 2 / z + pad, hh = this.H / 2 / z + pad + 200;
      return Math.abs(x - this.cam.x) < hw && Math.abs(y - this.cam.y) < hh;
    }

    // ---------------- per-frame ----------------
    frame(dt, ui) {
      const g = this.g, c = this.ctx, z = this.zoom, dpr = this.dpr;
      this.time += dt;
      FX.update(dt);
      const pl = g.player;
      // camera
      let tx = pl.x, ty = pl.y;
      if (!g.alive(pl) && ui && ui.deadCam) { tx = ui.deadCam.x; ty = ui.deadCam.y; }
      if (ui && ui.aim && ui.aim.active && ui.aim.pt) { tx += (ui.aim.pt.x - pl.x) * 0.25; ty += (ui.aim.pt.y - pl.y) * 0.25; }
      ty -= 40;
      if (this.lead && g.alive(pl)) { tx += this.lead.x; ty += this.lead.y; }
      const k = 1 - Math.pow(0.0005, dt);
      this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k;
      let sx = 0, sy = 0;
      if (FX.shakeT > 0) { const a = FX.shakeA * (FX.shakeT / 0.35); sx = rand(-a, a); sy = rand(-a, a); }
      const cx = this.cam.x + sx, cy = this.cam.y + sy;
      const K = z * dpr;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = '#10200f'; c.fillRect(0, 0, this.c.width, this.c.height);
      c.setTransform(K, 0, 0, K, this.c.width / 2 - cx * K, this.c.height / 2 - cy * K);
      this.view = { x0: cx - this.W / 2 / z, y0: cy - this.H / 2 / z, x1: cx + this.W / 2 / z, y1: cy + this.H / 2 / z };
      const v = this.view;
      // terrain
      const ts = this.ts, sx0 = Math.max(0, v.x0), sy0 = Math.max(0, v.y0), sx1 = Math.min(SR.MAP, v.x1), sy1 = Math.min(SR.MAP, v.y1);
      if (sx1 > sx0 && sy1 > sy0) c.drawImage(this.terrain, sx0 * ts, sy0 * ts, (sx1 - sx0) * ts, (sy1 - sy0) * ts, sx0, sy0, sx1 - sx0, sy1 - sy0);
      this.drawWater(c);
      // ground fx
      for (const f of FX.list) if (f.layer === 'ground') f.draw(c, f.t / f.dur, this, dt);
      this.drawGroundMarks(c, ui);
      // sortables
      const items = [];
      for (const u of g.units) {
        if (u.kind === 'hero' && !g.alive(u)) continue;
        if (u.dead && (u.kind !== 'tower' && u.kind !== 'crystal') && g.time - u.deathT > 0.6) continue;
        if (!this.onScreen(u.x, u.y, 250)) continue;
        if (u.kind === 'hero' && !g.visibleTo(u, pl.team)) continue;
        items.push({ y: u.y, u });
      }
      for (const o of SR.OBSTACLES) if (this.onScreen(o.x, o.y, o.r + 100)) items.push({ y: o.y, o });
      for (const b of SR.BUSHES) if (this.onScreen(b.x, b.y, b.r + 60)) items.push({ y: b.y + b.r * 0.3, b });
      items.sort((a, b) => a.y - b.y);
      for (const it of items) {
        if (it.u) this.drawUnit(c, it.u);
        else if (it.o) this.drawObstacle(c, it.o, pl);
        else this.drawBush(c, it.b, pl);
      }
      // projectiles
      for (const p of g.projectiles) if (this.onScreen(p.x, p.y, 100)) this.drawProjectile(c, p);
      // top fx
      for (const f of FX.list) if (f.layer === 'top') f.draw(c, f.t / f.dur, this, dt);
      this.drawParticles(c);
      // overlays in screen space
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const toS = (x, y) => ({ x: (x - cx) * z + this.W / 2, y: (y - cy) * z + this.H / 2 });
      for (const it of items) if (it.u) this.drawBars(c, it.u, toS);
      this.drawNums(c, toS);
      this.drawVignette(c);
    }

    drawWater(c) {
      const { r0, r1, hw } = this.riverPath, t = this.time, v = this.view;
      c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = 'rgba(160,235,255,0.16)'; c.lineWidth = 6; c.lineCap = 'round';
      for (let s = r0 + 40; s < r1 - 40; s += 70) {
        if (s < Math.min(v.x0, v.y0) - 300 || s > Math.max(v.x1, v.y1) + 300) continue;
        for (let j = -1; j <= 1; j++) {
          const off = j * hw * 0.5 + Math.sin(t * 0.8 + s * 0.05 + j) * 30;
          const x = s + off / Math.SQRT2 + ((t * 40 + j * 30) % 70), y = s - off / Math.SQRT2 + ((t * 40 + j * 30) % 70);
          c.globalAlpha = 0.5 + 0.5 * Math.sin(t * 2 + s + j * 2);
          c.beginPath(); c.moveTo(x - 18, y - 18); c.quadraticCurveTo(x, y - 8, x + 18, y + 18); c.stroke();
        }
      }
      c.restore();
    }

    drawGroundMarks(c, ui) {
      const g = this.g, pl = g.player;
      // team rings & buffs under units drawn in drawUnit; here: tower range warnings, aim indicators
      if (g.alive(pl)) {
        for (const t of g.units) {
          if ((t.kind !== 'tower' && t.kind !== 'crystal') || t.dead || t.team === pl.team) continue;
          const d = hyp(t.x - pl.x, t.y - pl.y);
          if (d > t.range + 260) continue;
          const targeting = t.target === pl;
          c.strokeStyle = targeting ? 'rgba(255,60,60,0.9)' : 'rgba(255,120,120,0.45)'; c.lineWidth = targeting ? 10 : 6;
          c.setLineDash([30, 18]); c.lineDashOffset = -this.time * 40; c.beginPath(); c.arc(t.x, t.y, t.range, 0, TAU); c.stroke(); c.setLineDash([]);
          if (targeting) { c.fillStyle = 'rgba(255,40,40,0.06)'; c.beginPath(); c.arc(t.x, t.y, t.range, 0, TAU); c.fill(); }
        }
        for (const t of g.units) {
          if ((t.kind !== 'tower' && t.kind !== 'crystal') || t.dead || t.team !== pl.team) continue;
          if (hyp(t.x - pl.x, t.y - pl.y) < t.range + 60) { c.strokeStyle = 'rgba(120,180,255,0.25)'; c.lineWidth = 5; c.beginPath(); c.arc(t.x, t.y, t.range, 0, TAU); c.stroke(); }
        }
      }
      // attack target marker
      if (pl.attackTarget && g.alive(pl.attackTarget)) { const t = pl.attackTarget; c.strokeStyle = 'rgba(255,80,60,0.9)'; c.lineWidth = 6; c.beginPath(); c.ellipse(t.x, t.y, t.r + 18, (t.r + 18) * 0.6, 0, 0, TAU); c.stroke(); }
      // skill aim
      const aim = ui && ui.aim;
      if (aim && aim.active && g.alive(pl)) {
        const sk = aim.sk, cancel = aim.cancel;
        const col = cancel ? 'rgba(255,70,70,' : 'rgba(140,220,255,';
        c.lineWidth = 5; c.strokeStyle = col + '0.5)'; c.beginPath(); c.arc(pl.x, pl.y, sk.range || 300, 0, TAU); c.stroke();
        c.fillStyle = col + '0.06)'; c.fill();
        const a = aim.pt;
        if (sk.aim === 'dir' && a) {
          const ang = Math.atan2(a.y - pl.y, a.x - pl.x);
          c.save(); c.translate(pl.x, pl.y); c.rotate(ang);
          if (sk.cone) { c.fillStyle = col + '0.28)'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, sk.range, -sk.cone / 2, sk.cone / 2); c.closePath(); c.fill(); c.strokeStyle = col + '0.9)'; c.stroke(); }
          else {
            const w = sk.width || 80;
            const gr = c.createLinearGradient(0, 0, sk.range, 0); gr.addColorStop(0, col + '0.1)'); gr.addColorStop(1, col + '0.45)');
            c.fillStyle = gr; c.fillRect(0, -w / 2, sk.range, w);
            c.strokeStyle = col + '0.9)'; c.lineWidth = 4; c.strokeRect(0, -w / 2, sk.range, w);
            c.fillStyle = col + '0.9)'; c.beginPath(); c.moveTo(sk.range + 30, 0); c.lineTo(sk.range - 10, -w / 2 - 14); c.lineTo(sk.range - 10, w / 2 + 14); c.closePath(); c.fill();
          }
          c.restore();
        } else if (sk.aim === 'point' && a) {
          c.fillStyle = col + '0.25)'; c.strokeStyle = col + '0.9)'; c.lineWidth = 5; c.beginPath(); c.arc(a.x, a.y, sk.radius || 150, 0, TAU); c.fill(); c.stroke();
          c.beginPath(); c.moveTo(pl.x, pl.y); c.lineTo(a.x, a.y); c.setLineDash([16, 12]); c.stroke(); c.setLineDash([]);
        } else if (sk.aim === 'self') {
          c.fillStyle = col + '0.2)'; c.beginPath(); c.arc(pl.x, pl.y, sk.radius || 200, 0, TAU); c.fill();
        }
      }
    }

    // ---------------- obstacles / bushes ----------------
    drawObstacle(c, o, pl) {
      const t = this.time;
      if (o.kind === 'rock') {
        c.save(); c.translate(o.x, o.y);
        const r = o.r; const n = 7;
        c.fillStyle = '#5d5d58'; c.beginPath();
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU, rr = r * (0.85 + ((o.seed * 997 * (i + 1)) % 1) * 0.25); i ? c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.75 - r * 0.35) : c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.75 - r * 0.35); }
        c.closePath(); c.fill();
        const gr = c.createLinearGradient(-r, -r, r, r * 0.3); gr.addColorStop(0, '#a4a49a'); gr.addColorStop(1, '#55554f');
        c.fillStyle = gr; c.scale(0.86, 0.8); c.translate(-r * 0.05, -r * 0.18); c.fill();
        c.fillStyle = 'rgba(110,160,80,0.8)'; c.beginPath(); c.ellipse(-r * 0.1, -r * 0.7, r * 0.45, r * 0.16, -0.2, 0, TAU); c.fill();
        c.restore();
        return;
      }
      // tree
      const near = pl && hyp(pl.x - o.x, pl.y - (o.y - o.r)) < o.r + 70 && pl.y < o.y;
      c.save(); c.translate(o.x, o.y);
      c.fillStyle = '#5a3a20'; c.fillRect(-o.r * 0.14, -o.r * 0.5, o.r * 0.28, o.r * 0.6);
      const sway = Math.sin(t * 1.2 + o.seed * 10) * 4;
      c.globalAlpha = near ? 0.45 : 1;
      const blobs = [[0, -o.r * 1.05, o.r * 0.95, '#245c2a'], [-o.r * 0.45, -o.r * 0.85, o.r * 0.6, '#2c6d31'], [o.r * 0.45, -o.r * 0.9, o.r * 0.62, '#2a6630'], [0, -o.r * 1.4, o.r * 0.6, '#3a823c']];
      for (const [bx, by, br, col] of blobs) {
        const gr = c.createRadialGradient(bx + sway - br * 0.3, by - br * 0.4, br * 0.1, bx + sway, by, br);
        gr.addColorStop(0, shade(col, 0.35)); gr.addColorStop(0.7, col); gr.addColorStop(1, shade(col, -0.3));
        c.fillStyle = gr; c.beginPath(); c.arc(bx + sway, by, br, 0, TAU); c.fill();
      }
      if (o.seed > 0.6) { c.fillStyle = '#ff8a6a'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(Math.cos(i * 2 + o.seed * 9) * o.r * 0.5 + sway, -o.r * 1.1 + Math.sin(i * 3) * o.r * 0.4, 6, 0, TAU); c.fill(); } }
      c.restore(); c.globalAlpha = 1;
    }
    drawBush(c, b, pl) {
      const t = this.time;
      const inside = pl && pl.bush === b.id;
      c.save(); c.translate(b.x, b.y); c.globalAlpha = inside ? 0.55 : 1;
      c.fillStyle = 'rgba(10,40,12,0.45)'; c.beginPath(); c.ellipse(0, 6, b.r * 1.05, b.r * 0.8, 0, 0, TAU); c.fill();
      const rnd = SR.rng(b.id * 31 + 5);
      for (let i = 0; i < 34; i++) {
        const a = rnd() * TAU, rr = Math.sqrt(rnd()) * b.r * 0.95; const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.75;
        const h = 40 + rnd() * 36; const rs = b._rustle || 0; const sw = Math.sin(t * (2 + rs * 14) + x * 0.05 + b.id) * (6 + rs * 9);
        c.fillStyle = ['#2f7a34', '#3c9440', '#4aa84a', '#28662c'][(rnd() * 4) | 0];
        c.beginPath(); c.moveTo(x - 9, y); c.quadraticCurveTo(x - 4 + sw * 0.5, y - h * 0.6, x + sw, y - h); c.quadraticCurveTo(x + 4 + sw * 0.5, y - h * 0.6, x + 9, y); c.closePath(); c.fill();
      }
      c.restore(); c.globalAlpha = 1;
    }

    // ---------------- units ----------------
    drawUnit(c, u) {
      const g = this.g;
      if (u.kind === 'hero') return this.drawHero(c, u);
      if (u.kind === 'minion') return this.drawMinion(c, u);
      if (u.kind === 'tower') return this.drawTower(c, u);
      if (u.kind === 'crystal') return this.drawCrystal(c, u);
      if (u.kind === 'monster') return this.drawMonster(c, u);
    }

    shadow(c, x, y, r, a = 0.35) { c.fillStyle = `rgba(0,0,0,${a})`; c.beginPath(); c.ellipse(x, y, r, r * 0.42, 0, 0, TAU); c.fill(); }

    drawHero(c, h) {
      const g = this.g, z = h.z || 0, pl = g.player;
      const col = h.team === pl.team ? (h === pl ? '#59f08a' : '#4aa3ff') : '#ff4d5e';
      // ground ring
      this.shadow(c, h.x, h.y, h.r * 1.15, 0.4 - Math.min(0.25, z / 1200));
      c.strokeStyle = col; c.lineWidth = h === pl ? 6 : 4; c.globalAlpha = 0.85;
      c.beginPath(); c.ellipse(h.x, h.y, h.r * 1.25, h.r * 0.55, 0, 0, TAU); c.stroke(); c.globalAlpha = 1;
      if (h === pl) { c.fillStyle = rgba('#59f08a', 0.12); c.fill(); const a = Math.atan2(Math.sin(h.face) * 0.55, Math.cos(h.face)); c.fillStyle = '#59f08a'; c.beginPath(); c.moveTo(h.x + Math.cos(h.face) * h.r * 1.5, h.y + Math.sin(h.face) * h.r * 0.75); c.lineTo(h.x + Math.cos(h.face + 0.3) * h.r * 1.2, h.y + Math.sin(h.face + 0.3) * h.r * 0.55); c.lineTo(h.x + Math.cos(h.face - 0.3) * h.r * 1.2, h.y + Math.sin(h.face - 0.3) * h.r * 0.55); c.closePath(); c.fill(); }
      // buffs under feet
      if (g.hasEff(h, 'buffRed')) this.buffSwirl(c, h, '#ff5a3a');
      if (g.hasEff(h, 'buffBlue')) this.buffSwirl(c, h, '#4ab8ff', 1);
      // recall
      if (h.recall) {
        const k = (g.time - h.recall.start) / 6;
        c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.5 + 0.2 * Math.sin(this.time * 8);
        c.drawImage(glow('#7fc4ff'), h.x - 60, h.y - 260, 120, 290); c.restore();
        c.strokeStyle = '#bfe3ff'; c.lineWidth = 6; c.beginPath(); c.arc(h.x, h.y - 30, 70, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke();
        if (Math.random() < 0.4) FX.part({ x: h.x + rand(-40, 40), y: h.y, z: 0, vx: 0, vy: 0, vz: 200, g: 0, life: 0.6, max: 0.6, size: 6, color: '#bfe3ff', glow: true });
      }
      const inBush = h.bush >= 0;
      c.globalAlpha = inBush ? 0.6 : 1;
      this.drawHeroBody(c, h, h.x, h.y - z, false);
      c.globalAlpha = 1;
      // status overlays
      const top = h.y - z - 120;
      if (g.hasEff(h, 'stun')) { for (let i = 0; i < 3; i++) { const a = this.time * 5 + (i * TAU) / 3; c.fillStyle = '#ffe14a'; this.star(c, h.x + Math.cos(a) * 30, top + Math.sin(a) * 9, 9); } }
      if (h.shield > 0) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35 + 0.1 * Math.sin(this.time * 6); c.drawImage(glow('#cfe9ff'), h.x - 70, h.y - z - 115, 140, 140); c.restore(); c.strokeStyle = 'rgba(220,240,255,0.7)'; c.lineWidth = 3; c.beginPath(); c.ellipse(h.x, h.y - z - 45, 55, 66, 0, 0, TAU); c.stroke(); }
      if (g.hasEff(h, 'slow') && Math.random() < 0.15) FX.part({ x: h.x + rand(-25, 25), y: h.y, z: rand(10, 60), vx: 0, vy: 0, vz: -30, g: 0, life: 0.5, max: 0.5, size: 5, color: '#9ad8ff', glow: true });
      if (g.hasEff(h, 'haste') && h.moving && Math.random() < 0.4) FX.part({ x: h.x - Math.cos(h.face) * 30, y: h.y - Math.sin(h.face) * 20, z: rand(10, 50), vx: -Math.cos(h.face) * 120, vy: -Math.sin(h.face) * 80, vz: 0, g: 0, life: 0.3, max: 0.3, size: 5, color: '#ffffff', glow: true });
      if (g.hasEff(h, 'invuln')) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.5; c.drawImage(glow('#ffffff'), h.x - 60, h.y - z - 110, 120, 120); c.restore(); }
    }
    buffSwirl(c, h, color, off = 0) {
      c.save(); c.translate(h.x, h.y); c.scale(1, 0.45); c.rotate(this.time * 2 * (off ? -1 : 1));
      c.strokeStyle = rgba(color, 0.7); c.lineWidth = 6;
      for (let i = 0; i < 3; i++) { c.rotate(TAU / 3); c.beginPath(); c.arc(0, 0, h.r * 1.5 + off * 10, 0, 1.2); c.stroke(); }
      c.restore();
    }
    star(c, x, y, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); }

    // chibi hero, feet at (x,y). ghost=true draws a flat silhouette in color
    drawHeroBody(c, h, x, y, ghost, ghostColor) {
      const d = h.d, s = h.r / 36, t = this.time;
      const right = Math.cos(h.face) >= 0 ? 1 : -1;
      const walk = h.moving ? h.anim.walk : 0;
      const bob = h.moving ? Math.abs(Math.sin(walk)) * -5 : Math.sin(t * 2.2 + h.id) * 1.5;
      const atkK = h.anim.atk > 0 ? 1 - h.anim.atk / 0.28 : -1;
      const castK = h.anim.cast > 0 ? 1 - h.anim.cast / 0.35 : -1;
      const hit = h.anim.hit > 0;
      c.save(); c.translate(x, y); c.scale(right * s, s);
      const C = ghost ? () => ghostColor : (v) => v;
      const main = C(d.color), dark = C(d.dark), light = C(d.light), skin = C('#ffdcbf'), team = C(SR.TEAM_COLOR[h.team]);
      // legs
      const lg = Math.sin(walk) * 7;
      c.fillStyle = dark; c.beginPath(); c.roundRect(-11 + lg, -24, 9, 24, 4); c.fill(); c.beginPath(); c.roundRect(3 - lg, -24, 9, 24, 4); c.fill();
      c.translate(0, bob);
      // cape
      const flap = Math.sin(t * 6 + h.id) * 4 + (h.moving ? 6 : 0);
      c.fillStyle = team; c.beginPath(); c.moveTo(-12, -58); c.quadraticCurveTo(-30 - flap, -30, -26 - flap, -10); c.lineTo(-4, -18); c.closePath(); c.fill();
      // torso
      if (!ghost) { const gr = c.createLinearGradient(0, -64, 0, -18); gr.addColorStop(0, shade(d.color, 0.25)); gr.addColorStop(1, d.dark); c.fillStyle = gr; } else c.fillStyle = main;
      c.beginPath(); c.roundRect(-17, -62, 34, 44, 12); c.fill();
      c.fillStyle = light; c.fillRect(-17, -32, 34, 5);
      if (d.weapon === 'hammer' || d.weapon === 'axe') { c.fillStyle = C('#8a8f9a'); c.beginPath(); c.ellipse(-12, -58, 12, 8, -0.3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(12, -58, 12, 8, 0.3, 0, TAU); c.fill(); }
      // head
      c.fillStyle = skin; c.beginPath(); c.arc(2, -80, 20, 0, TAU); c.fill();
      // hair / headgear per hero
      c.fillStyle = dark;
      switch (d.weapon) {
        case 'sword': c.beginPath(); c.arc(2, -84, 21, Math.PI * 1.05, Math.PI * 2.05); c.fill(); c.beginPath(); c.moveTo(-16, -88); c.quadraticCurveTo(-40, -80 + Math.sin(t * 5) * 4, -36, -60); c.lineTo(-14, -78); c.fill(); c.fillStyle = main; c.fillRect(-18, -90, 40, 5); break;
        case 'staff': c.fillStyle = main; c.beginPath(); c.moveTo(-20, -84); c.lineTo(24, -84); c.lineTo(8, -122); c.closePath(); c.fill(); c.fillStyle = dark; c.fillRect(-22, -88, 48, 7); if (!ghost) { c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow('#ffb04a'), -4, -136, 24, 24); c.restore(); } break;
        case 'bow': c.beginPath(); c.arc(2, -84, 21, Math.PI, Math.PI * 2); c.fill(); c.fillStyle = main; c.fillRect(-19, -90, 42, 6); c.fillStyle = C('#7a5a30'); c.beginPath(); c.roundRect(-30, -70, 12, 40, 4); c.fill(); c.fillStyle = C('#e0e0e0'); for (let i = 0; i < 3; i++) c.fillRect(-29 + i * 4, -78, 2, 10); break;
        case 'hammer': c.fillStyle = C('#9aa0a8'); c.beginPath(); c.arc(2, -84, 23, Math.PI, Math.PI * 2); c.fill(); c.fillRect(-21, -86, 46, 8); c.fillStyle = main; c.fillRect(-3, -108, 8, 22); break;
        case 'vine': c.beginPath(); c.arc(2, -82, 22, Math.PI * 0.9, Math.PI * 2.1); c.fill(); c.beginPath(); c.moveTo(-18, -82); c.quadraticCurveTo(-26, -50, -16, -40); c.lineTo(-10, -70); c.fill(); for (let i = 0; i < 5; i++) { c.fillStyle = C(['#ff9ad5', '#ffe17a', '#ffffff'][i % 3]); c.beginPath(); c.arc(-14 + i * 8, -99 + Math.abs(i - 2) * 3, 5, 0, TAU); c.fill(); } break;
        case 'axe': c.fillStyle = C('#7a6a5a'); c.beginPath(); c.arc(2, -84, 22, Math.PI, Math.PI * 2); c.fill(); c.fillStyle = C('#f0e6d0'); c.beginPath(); c.moveTo(-16, -94); c.quadraticCurveTo(-30, -112, -22, -124); c.lineTo(-12, -100); c.fill(); c.beginPath(); c.moveTo(20, -94); c.quadraticCurveTo(34, -112, 26, -124); c.lineTo(16, -100); c.fill(); break;
      }
      // eyes
      if (!ghost) { c.fillStyle = '#20242c'; c.beginPath(); c.ellipse(10, -79, 2.6, 4, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(18, -79, 2.4, 3.8, 0, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,120,120,0.35)'; c.beginPath(); c.arc(6, -71, 4, 0, TAU); c.fill(); }
      // weapon
      c.save(); c.translate(14, -44);
      let wa;
      if (d.range > 300) wa = atkK >= 0 ? -0.1 : castK >= 0 ? -1.2 + castK : -0.9 + Math.sin(t * 2) * 0.05;
      else wa = atkK >= 0 ? -2.0 + atkK * 2.6 : castK >= 0 ? -2.3 + castK * 3 : -0.7 + Math.sin(t * 2) * 0.05;
      c.rotate(wa);
      this.drawWeapon(c, d.weapon, ghost ? ghostColor : null, d, atkK, t);
      c.restore();
      if (d.weapon === 'hammer') { c.fillStyle = C('#7a6550'); c.beginPath(); c.roundRect(4, -62, 24, 40, 8); c.fill(); c.strokeStyle = C('#d8b070'); c.lineWidth = 3; c.stroke(); c.fillStyle = team; c.beginPath(); c.arc(16, -42, 6, 0, TAU); c.fill(); }
      // melee swing arc
      if (atkK >= 0 && d.range < 300 && !ghost) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - atkK; c.strokeStyle = light; c.lineWidth = 8; c.beginPath(); c.arc(10, -46, 62, -2 + atkK * 1.2, -0.6 + atkK * 1.6); c.stroke(); c.restore(); }
      if (hit && !ghost) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(-40, -130, 80, 130); c.globalCompositeOperation = 'source-over'; }
      c.restore();
    }
    drawWeapon(c, w, gc, d, atkK, t) {
      const G = (v) => gc || v;
      switch (w) {
        case 'sword': {
          c.fillStyle = G('#6b4a2a'); c.fillRect(-3, -4, 6, 16);
          c.fillStyle = G('#d0a040'); c.fillRect(-10, -6, 20, 5);
          const gr = gc ? gc : (() => { const x = c.createLinearGradient(0, 0, 0, -78); x.addColorStop(0, '#e8fffb'); x.addColorStop(1, '#5ff5e0'); return x; })();
          c.fillStyle = gr; c.beginPath(); c.moveTo(-5, -6); c.lineTo(5, -6); c.lineTo(3, -74); c.lineTo(0, -84); c.lineTo(-3, -74); c.closePath(); c.fill();
          if (!gc) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.5; c.drawImage(glow('#5ff5e0'), -16, -90, 32, 90); c.restore(); }
          break;
        }
        case 'staff': {
          c.fillStyle = G('#5a3a22'); c.fillRect(-3, -70, 6, 96);
          c.fillStyle = G('#d0a040'); c.beginPath(); c.arc(0, -72, 9, 0, TAU); c.fill();
          if (!gc) { c.save(); c.globalCompositeOperation = 'lighter'; const p = 1 + Math.sin(t * 6) * 0.15; c.drawImage(glow('#ff7a2a'), -22 * p, -94 - 22 * p + 22, 44 * p, 44 * p); c.drawImage(glow('#fff0b0'), -9, -81, 18, 18); c.restore(); }
          break;
        }
        case 'bow': {
          c.rotate(Math.PI / 2);
          c.strokeStyle = G('#8a5a20'); c.lineWidth = 6; c.beginPath(); c.arc(-16, 0, 40, -1.1, 1.1); c.stroke();
          c.strokeStyle = G('#f0e0b0'); c.lineWidth = 1.5; const pull = atkK >= 0 && atkK < 0.6 ? -14 : 0; c.beginPath(); c.moveTo(-16 + Math.cos(-1.1) * 40, Math.sin(-1.1) * 40); c.lineTo(-16 + pull - 4, 0); c.lineTo(-16 + Math.cos(1.1) * 40, Math.sin(1.1) * 40); c.stroke();
          if (atkK >= 0 && atkK < 0.6) { c.strokeStyle = G('#fff0b0'); c.lineWidth = 3; c.beginPath(); c.moveTo(-20 + pull, 0); c.lineTo(36, 0); c.stroke(); }
          break;
        }
        case 'hammer': {
          c.fillStyle = G('#5a3a22'); c.fillRect(-4, -66, 8, 80);
          c.fillStyle = G('#8a8f9a'); c.beginPath(); c.roundRect(-24, -88, 48, 30, 6); c.fill();
          c.fillStyle = G('#c08a5a'); c.fillRect(-24, -76, 48, 6);
          break;
        }
        case 'vine': {
          c.strokeStyle = G('#5a3a22'); c.lineWidth = 6; c.beginPath(); c.moveTo(0, 20); c.quadraticCurveTo(8, -30, 0, -70); c.stroke();
          c.fillStyle = G('#6fe07a'); for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(i % 2 ? 8 : -8, -20 - i * 14, 9, 4, i % 2 ? 0.6 : -0.6, 0, TAU); c.fill(); }
          if (!gc) { c.save(); c.globalCompositeOperation = 'lighter'; const p = 1 + Math.sin(t * 4) * 0.2; c.drawImage(glow('#7dffa0'), -18 * p, -88 - 18 * p + 18, 36 * p, 36 * p); c.restore(); }
          c.fillStyle = G('#ff9ad5'); c.beginPath(); c.arc(0, -72, 7, 0, TAU); c.fill();
          break;
        }
        case 'axe': {
          c.fillStyle = G('#5a3a22'); c.fillRect(-4, -78, 8, 92);
          const gr = gc ? gc : (() => { const x = c.createLinearGradient(-30, -90, 30, -50); x.addColorStop(0, '#f0f0f0'); x.addColorStop(1, '#8a8f9a'); return x; })();
          c.fillStyle = gr; c.beginPath(); c.moveTo(2, -84); c.quadraticCurveTo(40, -96, 38, -58); c.quadraticCurveTo(20, -64, 2, -58); c.closePath(); c.fill();
          c.beginPath(); c.moveTo(-2, -84); c.quadraticCurveTo(-28, -92, -28, -66); c.quadraticCurveTo(-14, -68, -2, -60); c.closePath(); c.fill();
          if (!gc) { c.fillStyle = '#e8563a'; c.fillRect(-4, -62, 8, 6); }
          break;
        }
      }
    }

    drawMinion(c, m) {
      const g = this.g, team = m.team, col = SR.TEAM_COLOR[team];
      const fade = m.dead ? Math.max(0, 1 - (g.time - m.deathT) / 0.6) : 1;
      c.globalAlpha = fade;
      const s = m.r / 24, right = Math.cos(m.face) >= 0 ? 1 : -1;
      const walk = m.moving ? m.anim.walk : 0, bob = m.moving ? Math.abs(Math.sin(walk)) * -3 : 0;
      const atkK = m.anim.atk > 0 ? 1 - m.anim.atk / 0.28 : -1;
      this.shadow(c, m.x, m.y, m.r * 1.1, 0.3);
      c.save(); c.translate(m.x, m.y + (m.dead ? 0 : 0)); c.scale(right * s, s);
      if (m.dead) { c.rotate(right * Math.min(1.4, (g.time - m.deathT) * 4)); }
      if (m.type === 'siege') {
        c.fillStyle = '#5a4030'; c.beginPath(); c.roundRect(-30, -34, 60, 26, 6); c.fill();
        c.fillStyle = col; c.fillRect(-30, -38, 60, 7);
        c.fillStyle = '#3a3a40'; c.beginPath(); c.roundRect(-6, -54, 44, 16, 6); c.fill();
        c.fillStyle = '#2a2a2a'; for (const wx of [-20, 20]) { c.beginPath(); c.arc(wx, -8, 11, 0, TAU); c.fill(); c.strokeStyle = '#8a7a6a'; c.lineWidth = 3; c.beginPath(); c.moveTo(wx + Math.cos(walk) * 9, -8 + Math.sin(walk) * 9); c.lineTo(wx - Math.cos(walk) * 9, -8 - Math.sin(walk) * 9); c.stroke(); }
      } else if (m.type === 'golem') {
        c.fillStyle = '#6a6460'; c.beginPath(); c.roundRect(-26, -70 + bob, 52, 56, 14); c.fill();
        c.fillStyle = '#7a746e'; c.beginPath(); c.arc(0, -82 + bob, 18, 0, TAU); c.fill();
        c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow(col), -16, -96 + bob, 32, 32); c.restore();
        c.fillStyle = '#5a5450'; c.beginPath(); c.roundRect(-40, -64 + bob + (atkK >= 0 ? atkK * 20 : 0), 16, 40, 6); c.fill(); c.beginPath(); c.roundRect(24, -64 + bob, 16, 40, 6); c.fill();
        c.fillStyle = '#4a4440'; c.fillRect(-18, -16, 12, 16); c.fillRect(6, -16, 12, 16);
      } else {
        const lg = Math.sin(walk) * 5;
        c.fillStyle = '#3a3530'; c.fillRect(-8 + lg, -14, 6, 14); c.fillRect(3 - lg, -14, 6, 14);
        c.translate(0, bob);
        c.fillStyle = col; c.beginPath(); c.roundRect(-12, -40, 24, 28, 8); c.fill();
        c.fillStyle = shade(col, -0.35); c.fillRect(-12, -22, 24, 4);
        c.fillStyle = '#d8c8b0'; c.beginPath(); c.arc(1, -48, 11, 0, TAU); c.fill();
        c.fillStyle = shade(col, -0.2); c.beginPath(); c.arc(1, -51, 12, Math.PI, TAU); c.fill(); c.fillRect(-11, -53, 24, 4);
        c.fillStyle = '#20242c'; c.fillRect(6, -49, 3, 4);
        if (m.type === 'melee') {
          c.save(); c.translate(10, -30); c.rotate(atkK >= 0 ? -1.6 + atkK * 2 : -0.6); c.fillStyle = '#c0c4cc'; c.fillRect(-2, -30, 4, 30); c.fillStyle = '#8a6a40'; c.fillRect(-6, -2, 12, 4); c.restore();
          c.fillStyle = shade(col, -0.3); c.beginPath(); c.arc(-10, -28, 10, 0, TAU); c.fill(); c.fillStyle = '#e0c070'; c.beginPath(); c.arc(-10, -28, 4, 0, TAU); c.fill();
        } else {
          c.strokeStyle = '#6a4a2a'; c.lineWidth = 3; c.beginPath(); c.moveTo(12, -10); c.lineTo(12, -50); c.stroke();
          c.save(); c.globalCompositeOperation = 'lighter'; const p = 1 + Math.sin(this.time * 5 + m.id) * 0.2; c.drawImage(glow(team === 0 ? '#7fc0ff' : '#ff8a7a'), 12 - 12 * p, -54 - 12 * p, 24 * p, 24 * p); c.restore();
        }
      }
      c.restore(); c.globalAlpha = 1;
    }

    drawTower(c, t) {
      const g = this.g, col = SR.TEAM_COLOR[t.team];
      if (t.dead) {
        c.fillStyle = '#5a5650'; for (let i = 0; i < 7; i++) { const a = i * 0.9; c.beginPath(); c.ellipse(t.x + Math.cos(a) * 40, t.y + Math.sin(a) * 22, 26, 16, a, 0, TAU); c.fill(); }
        c.fillStyle = '#3a3632'; c.beginPath(); c.ellipse(t.x, t.y, 60, 30, 0, 0, TAU); c.fill();
        return;
      }
      const vuln = g.structureVulnerable(t);
      this.shadow(c, t.x + 10, t.y + 6, 90, 0.4);
      // base
      c.fillStyle = '#6d6a64'; c.beginPath(); c.ellipse(t.x, t.y, 82, 44, 0, 0, TAU); c.fill();
      c.fillStyle = '#8a867e'; c.beginPath(); c.ellipse(t.x, t.y - 10, 74, 38, 0, 0, TAU); c.fill();
      // pillar
      const gr = c.createLinearGradient(t.x - 40, 0, t.x + 40, 0); gr.addColorStop(0, '#6a665e'); gr.addColorStop(0.45, '#b8b2a6'); gr.addColorStop(1, '#5a564e');
      c.fillStyle = gr; c.beginPath(); c.moveTo(t.x - 44, t.y - 14); c.lineTo(t.x - 30, t.y - 190); c.lineTo(t.x + 30, t.y - 190); c.lineTo(t.x + 44, t.y - 14); c.closePath(); c.fill();
      c.fillStyle = col; c.fillRect(t.x - 34, t.y - 120, 68, 12); c.fillRect(t.x - 38, t.y - 60, 76, 8);
      // banners
      const wave = Math.sin(this.time * 3 + t.id) * 4;
      c.fillStyle = shade(col, -0.25); c.beginPath(); c.moveTo(t.x - 30, t.y - 180); c.lineTo(t.x - 50 + wave, t.y - 130); c.lineTo(t.x - 30, t.y - 140); c.fill(); c.beginPath(); c.moveTo(t.x + 30, t.y - 180); c.lineTo(t.x + 50 + wave, t.y - 130); c.lineTo(t.x + 30, t.y - 140); c.fill();
      // top cap
      c.fillStyle = '#4a4640'; c.beginPath(); c.ellipse(t.x, t.y - 190, 42, 16, 0, 0, TAU); c.fill();
      // floating crystal
      const fy = t.y - 232 + Math.sin(this.time * 2 + t.id) * 6;
      const charging = t.target && t.atkCd < 0.4;
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = charging ? 1 : 0.7; c.drawImage(glow(col), t.x - 50, fy - 50, 100, 100); c.restore();
      c.fillStyle = shade(col, 0.35); c.beginPath(); c.moveTo(t.x, fy - 34); c.lineTo(t.x + 18, fy); c.lineTo(t.x, fy + 30); c.lineTo(t.x - 18, fy); c.closePath(); c.fill();
      c.fillStyle = shade(col, 0.7); c.beginPath(); c.moveTo(t.x, fy - 34); c.lineTo(t.x + 6, fy); c.lineTo(t.x, fy + 30); c.lineTo(t.x - 18, fy); c.closePath(); c.fill();
      if (!vuln) { c.strokeStyle = rgba('#ffffff', 0.25); c.lineWidth = 4; c.beginPath(); c.ellipse(t.x, t.y - 110, 70, 150, 0, 0, TAU); c.stroke(); }
      if (t.anim.hit > 0) { c.globalAlpha = t.anim.hit * 3; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(t.x - 44, t.y - 14); c.lineTo(t.x - 30, t.y - 190); c.lineTo(t.x + 30, t.y - 190); c.lineTo(t.x + 44, t.y - 14); c.fill(); c.globalAlpha = 1; }
      // laser link when shooting a hero
      if (t.target && t.target.kind === 'hero' && g.alive(t.target)) { c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba(col, 0.35 + 0.2 * Math.sin(this.time * 20)); c.lineWidth = 5; c.beginPath(); c.moveTo(t.x, fy); c.lineTo(t.target.x, t.target.y - 40); c.stroke(); c.restore(); }
    }

    drawCrystal(c, u) {
      const col = SR.TEAM_COLOR[u.team], t = this.time;
      if (u.dead) { c.fillStyle = '#3a3a3a'; c.beginPath(); c.ellipse(u.x, u.y, 130, 70, 0, 0, TAU); c.fill(); return; }
      this.shadow(c, u.x, u.y + 10, 140, 0.4);
      c.fillStyle = '#5a5650'; c.beginPath(); c.ellipse(u.x, u.y, 140, 70, 0, 0, TAU); c.fill();
      c.fillStyle = '#7a766e'; c.beginPath(); c.ellipse(u.x, u.y - 14, 120, 58, 0, 0, TAU); c.fill();
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.8; const px = u.x + Math.cos(a) * 100, py = u.y - 14 + Math.sin(a) * 46; c.fillStyle = '#5a564e'; c.fillRect(px - 10, py - 90, 20, 90); c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow(col), px - 20, py - 110, 40, 40); c.restore(); }
      const fy = u.y - 200 + Math.sin(t * 1.6) * 12;
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.8 + 0.2 * Math.sin(t * 3); c.drawImage(glow(col), u.x - 140, fy - 140, 280, 280); c.restore();
      // rotating facets
      const w = 60, sp = t * 0.8;
      const facets = 6;
      for (let i = 0; i < facets; i++) {
        const a0 = sp + (i / facets) * TAU, a1 = sp + ((i + 1) / facets) * TAU;
        const x0 = Math.cos(a0) * w, x1 = Math.cos(a1) * w, front = Math.sin((a0 + a1) / 2);
        if (front < 0) continue;
        c.fillStyle = shade(col, 0.15 + front * 0.6);
        c.beginPath(); c.moveTo(u.x, fy - 110); c.lineTo(u.x + x0, fy); c.lineTo(u.x + x1, fy); c.closePath(); c.fill();
        c.fillStyle = shade(col, -0.1 + front * 0.4);
        c.beginPath(); c.moveTo(u.x, fy + 80); c.lineTo(u.x + x0, fy); c.lineTo(u.x + x1, fy); c.closePath(); c.fill();
      }
      c.strokeStyle = rgba('#ffffff', 0.4); c.lineWidth = 3;
      c.save(); c.translate(u.x, fy); c.scale(1, 0.35);
      c.rotate(t); c.setLineDash([40, 30]); c.beginPath(); c.arc(0, 0, 110, 0, TAU); c.stroke(); c.rotate(-t * 2); c.beginPath(); c.arc(0, 0, 140, 0, TAU); c.stroke(); c.setLineDash([]);
      c.restore();
      if (Math.random() < 0.3) FX.part({ x: u.x + rand(-60, 60), y: u.y, z: rand(100, 220), vx: 0, vy: 0, vz: 40, g: 0, life: 1, max: 1, size: 6, color: col, glow: true });
      if (u.target && u.target.kind === 'hero' && this.g.alive(u.target)) { c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba(col, 0.4); c.lineWidth = 6; c.beginPath(); c.moveTo(u.x, fy); c.lineTo(u.target.x, u.target.y - 40); c.stroke(); c.restore(); }
    }

    drawMonster(c, m) {
      const g = this.g, t = this.time;
      const fade = m.dead ? Math.max(0, 1 - (g.time - m.deathT) / 0.6) : 1;
      c.globalAlpha = fade;
      const right = Math.cos(m.face) >= 0 ? 1 : -1;
      const atkK = m.anim.atk > 0 ? 1 - m.anim.atk / 0.45 : -1;
      const walk = m.moving ? m.anim.walk : 0;
      this.shadow(c, m.x, m.y, m.r * 1.2, 0.35);
      c.save(); c.translate(m.x, m.y); c.scale(right, 1);
      const s = m.r / 50;
      switch (m.look) {
        case 'wolf': {
          c.scale(s * 1.4, s * 1.4);
          const lg = Math.sin(walk) * 6;
          c.fillStyle = '#3a3448'; for (const lx of [-20, -8, 10, 22]) c.fillRect(lx + (lx > 0 ? lg : -lg), -18, 6, 18);
          c.fillStyle = '#4a4258'; c.beginPath(); c.ellipse(0, -30, 32, 16, 0, 0, TAU); c.fill();
          c.beginPath(); c.moveTo(-28, -34); c.quadraticCurveTo(-50, -50 + Math.sin(t * 6) * 4, -46, -30); c.fill();
          c.beginPath(); c.ellipse(28, -42 + (atkK >= 0 ? Math.sin(atkK * Math.PI) * 6 : 0), 16, 12, 0.3, 0, TAU); c.fill();
          c.beginPath(); c.moveTo(22, -52); c.lineTo(26, -66); c.lineTo(32, -52); c.fill();
          c.fillStyle = '#ffdf4a'; c.beginPath(); c.arc(34, -44, 3, 0, TAU); c.fill();
          break;
        }
        case 'spirit': case 'magma': {
          const blue = m.look === 'spirit', col = blue ? '#4ab8ff' : '#ff5a2a';
          c.scale(s, s);
          const fl = blue ? Math.sin(t * 2) * 8 - 20 : 0;
          if (blue) {
            c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow(col), -70, -130 + fl, 140, 140); c.restore();
            c.fillStyle = '#2a6aa8'; c.beginPath(); c.moveTo(-34, -40 + fl); c.quadraticCurveTo(-40, -110 + fl, 0, -120 + fl); c.quadraticCurveTo(40, -110 + fl, 34, -40 + fl); c.quadraticCurveTo(0, -10 + fl, -34, -40 + fl); c.fill();
            c.fillStyle = '#9ae0ff'; c.beginPath(); c.arc(-10, -84 + fl, 6, 0, TAU); c.arc(12, -84 + fl, 6, 0, TAU); c.fill();
            for (let i = 0; i < 3; i++) { const a = t * 2 + (i * TAU) / 3; c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow('#bfe8ff'), Math.cos(a) * 60 - 12, -70 + Math.sin(a) * 20 + fl - 12, 24, 24); c.restore(); }
          } else {
            c.fillStyle = '#4a3028'; c.beginPath(); c.roundRect(-46, -96, 92, 84, 26); c.fill();
            c.strokeStyle = '#ff7a2a'; c.lineWidth = 4; c.globalAlpha = fade * (0.7 + 0.3 * Math.sin(t * 4)); c.beginPath(); c.moveTo(-30, -80); c.lineTo(-10, -60); c.lineTo(-20, -30); c.moveTo(20, -88); c.lineTo(8, -56); c.lineTo(30, -36); c.stroke(); c.globalAlpha = fade;
            c.fillStyle = '#3a241e'; c.beginPath(); c.roundRect(-64, -80 + (atkK >= 0 ? Math.sin(atkK * Math.PI) * 24 : 0), 22, 56, 10); c.fill(); c.beginPath(); c.roundRect(42, -80, 22, 56, 10); c.fill();
            c.fillStyle = '#ffd04a'; c.beginPath(); c.arc(-12, -74, 5, 0, TAU); c.arc(14, -74, 5, 0, TAU); c.fill();
            c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.5; c.drawImage(glow(col), -50, -110, 100, 100); c.restore();
          }
          break;
        }
        case 'dragon': {
          c.scale(s * 1.1, s * 1.1);
          const flap = Math.sin(t * 4) * 0.5;
          c.fillStyle = '#8a2a1a';
          c.save(); c.translate(-10, -80); c.rotate(-0.4 - flap); c.beginPath(); c.moveTo(0, 0); c.lineTo(-90, -70); c.lineTo(-70, -20); c.lineTo(-100, -10); c.lineTo(-60, 10); c.closePath(); c.fill(); c.restore();
          c.fillStyle = '#c0401e'; c.beginPath(); c.ellipse(0, -60, 50, 34, 0, 0, TAU); c.fill();
          c.fillStyle = '#e8763a'; c.beginPath(); c.ellipse(4, -50, 30, 18, 0, 0, TAU); c.fill();
          c.strokeStyle = '#c0401e'; c.lineWidth = 18; c.lineCap = 'round'; c.beginPath(); c.moveTo(-40, -60); c.quadraticCurveTo(-90, -30, -100, -60 + Math.sin(t * 3) * 10); c.stroke();
          const nk = atkK >= 0 ? Math.sin(atkK * Math.PI) * 20 : 0;
          c.beginPath(); c.moveTo(30, -76); c.quadraticCurveTo(54, -110, 60 + nk, -118 + nk * 0.5); c.stroke();
          c.fillStyle = '#c0401e'; c.beginPath(); c.ellipse(66 + nk, -122 + nk * 0.5, 24, 16, 0.3, 0, TAU); c.fill();
          c.fillStyle = '#ffd04a'; c.beginPath(); c.arc(74 + nk, -126 + nk * 0.5, 4, 0, TAU); c.fill();
          c.fillStyle = '#f0e0c0'; c.beginPath(); c.moveTo(56 + nk, -134); c.lineTo(48 + nk, -156); c.lineTo(64 + nk, -138); c.fill();
          c.fillStyle = '#a8301a'; c.save(); c.translate(10, -84); c.rotate(0.3 + flap); c.beginPath(); c.moveTo(0, 0); c.lineTo(60, -90); c.lineTo(70, -30); c.lineTo(100, -30); c.lineTo(50, 10); c.closePath(); c.fill(); c.restore();
          if (atkK >= 0 && atkK < 0.6) { c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow('#ff8a2a'), 70 + nk, -140, 80, 60); c.restore(); }
          c.fillStyle = '#5a1a10'; c.fillRect(-26, -34, 12, 34); c.fillRect(16, -34, 12, 34);
          break;
        }
        case 'golem': {
          c.scale(s, s);
          c.fillStyle = '#5a5662'; c.fillRect(-36, -40, 24, 40); c.fillRect(12, -40, 24, 40);
          c.fillStyle = '#6e6a78'; c.beginPath(); c.roundRect(-56, -140, 112, 104, 30); c.fill();
          c.fillStyle = '#7e7a88'; c.beginPath(); c.roundRect(-30, -180, 60, 48, 16); c.fill();
          c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.7 + 0.3 * Math.sin(t * 2); c.strokeStyle = '#b07aff'; c.lineWidth = 5; c.beginPath(); c.moveTo(-30, -120); c.lineTo(0, -100); c.lineTo(30, -120); c.moveTo(0, -100); c.lineTo(0, -60); c.stroke(); c.drawImage(glow('#b07aff'), -24, -176, 48, 40); c.restore();
          const ak = atkK >= 0 ? Math.sin(atkK * Math.PI) * 40 : 0;
          c.fillStyle = '#5e5a68'; c.beginPath(); c.roundRect(-92, -136 + ak, 34, 90, 14); c.fill(); c.beginPath(); c.roundRect(58, -136 + ak, 34, 90, 14); c.fill();
          break;
        }
      }
      if (m.anim.hit > 0) { c.globalAlpha = 0.3; c.fillStyle = '#fff'; c.beginPath(); c.arc(0, -m.r, m.r, 0, TAU); c.fill(); }
      c.restore(); c.globalAlpha = 1;
    }

    drawProjectile(c, p) {
      const ang = p.ang !== undefined ? p.ang : 0;
      c.save(); c.globalCompositeOperation = 'lighter';
      switch (p.kind) {
        case 'towerShot': { const col = SR.TEAM_COLOR[p.team]; c.drawImage(glow(col), p.x - 40, p.y - 40, 80, 80); c.drawImage(glow('#ffffff'), p.x - 14, p.y - 14, 28, 28); if (Math.random() < 0.8) FX.part({ x: p.x, y: p.y + 60, z: 60, vx: 0, vy: 0, vz: 0, g: 0, life: 0.25, max: 0.25, size: 10, color: col, glow: true }); break; }
        case 'minionShot': c.drawImage(glow(p.team === 0 ? '#7fc0ff' : '#ff8a7a'), p.x - 14, p.y - 14, 28, 28); break;
        case 'siegeShot': c.globalCompositeOperation = 'source-over'; c.fillStyle = '#2a2a2a'; c.beginPath(); c.arc(p.x, p.y, 10, 0, TAU); c.fill(); break;
        case 'staff': c.drawImage(glow('#ff7a2a'), p.x - 26, p.y - 26, 52, 52); c.drawImage(glow('#fff0b0'), p.x - 9, p.y - 9, 18, 18); break;
        case 'vine': if (p.homing) { c.drawImage(glow('#7dffa0'), p.x - 22, p.y - 22, 44, 44); break; }
          c.globalCompositeOperation = 'source-over'; c.strokeStyle = '#3fae4a'; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(p.sx, p.sy - 30); const L = hyp(p.x - p.sx, p.y - (p.sy - 30)); for (let i = 1; i <= 12; i++) { const k = i / 12; const nx = -Math.sin(ang), ny = Math.cos(ang); const w = Math.sin(k * 10 + p.t * 20) * 14; c.lineTo(p.sx + (p.x - p.sx) * k + nx * w, p.sy - 30 + (p.y - p.sy + 30) * k + ny * w); } c.stroke(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow('#7dffa0'), p.x - 30, p.y - 30, 60, 60); break;
        case 'bow': case 'bigArrow': {
          c.globalCompositeOperation = 'source-over'; c.translate(p.x, p.y); c.rotate(ang);
          const big = p.kind === 'bigArrow';
          if (big) { c.globalCompositeOperation = 'lighter'; c.drawImage(glow('#ffd23d'), -90, -30, 120, 60); c.globalCompositeOperation = 'source-over'; c.strokeStyle = 'rgba(255,240,170,0.6)'; c.lineWidth = 12; c.beginPath(); c.moveTo(-160, 0); c.lineTo(0, 0); c.stroke(); }
          c.strokeStyle = big ? '#fff5c0' : '#e8d8a8'; c.lineWidth = big ? 6 : 4; c.beginPath(); c.moveTo(-40, 0); c.lineTo(10, 0); c.stroke();
          c.fillStyle = big ? '#ffe46a' : '#d0d0d0'; c.beginPath(); c.moveTo(20, 0); c.lineTo(6, -7); c.lineTo(6, 7); c.closePath(); c.fill();
          break;
        }
        case 'fireball': {
          c.drawImage(glow('#ff5a1a'), p.x - 60, p.y - 60, 120, 120); c.drawImage(glow('#ffd070'), p.x - 26, p.y - 26, 52, 52);
          for (let i = 0; i < 2; i++) FX.part({ x: p.x - Math.cos(ang) * 20, y: p.y + 40, z: 40 + rand(-10, 10), vx: -Math.cos(ang) * 100 + rand(-40, 40), vy: -Math.sin(ang) * 100 + rand(-40, 40), vz: 20, g: 0, life: 0.35, max: 0.35, size: rand(10, 18), color: '#ff7a2a', glow: true });
          break;
        }
        default: c.drawImage(glow('#ffffff'), p.x - 16, p.y - 16, 32, 32);
      }
      c.restore();
    }

    drawParticles(c) {
      c.save();
      for (const p of FX.parts) {
        const a = Math.min(1, p.life / (p.max * 0.5));
        if (p.smoke) { c.globalCompositeOperation = 'source-over'; c.globalAlpha = a * 0.35; c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y - p.z, p.size, 0, TAU); c.fill(); continue; }
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = a;
        if (p.plus) { c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.z - p.size * 1.5, p.size, p.size * 3); c.fillRect(p.x - p.size * 1.5, p.y - p.z - p.size / 2, p.size * 3, p.size); continue; }
        const s = p.size * 2.4; c.drawImage(glow(p.color), p.x - s, p.y - p.z - s, s * 2, s * 2);
      }
      c.restore();
    }

    // ---------------- screen-space overlays ----------------
    drawBars(c, u, toS) {
      const g = this.g, pl = g.player;
      if (u.dead) return;
      if (u.kind === 'monster' && u.hp >= u.maxHp && !u.epic) return;
      if (u.kind === 'minion' && u.hp >= u.maxHp) return;
      const z = u.z || 0;
      const head = { hero: 128, minion: 66, tower: 290, crystal: 330, monster: u.epic ? 200 : u.look === 'wolf' ? 80 : 130 }[u.kind] * (u.kind === 'minion' ? u.r / 24 : 1);
      const p = toS(u.x, u.y - z - head);
      const ally = u.team === pl.team, me = u === pl;
      const hpCol = me ? '#4fe36f' : u.team === SR.NEUTRAL ? '#e0b040' : ally ? '#3d96ff' : '#ff3d4f';
      if (u.kind === 'hero') {
        const w = 74, hgt = 9, x = p.x - w / 2 + 8, y = p.y;
        c.fillStyle = 'rgba(0,0,0,0.75)'; c.beginPath(); c.roundRect(x - 2, y - 2, w + 4, hgt + 4, 3); c.fill();
        const total = u.maxHp + u.shield;
        const hw = (u.hp / total) * w, sw = (u.shield / total) * w;
        c.fillStyle = hpCol; c.fillRect(x, y, hw, hgt);
        c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(x, y, hw, 3);
        if (sw > 0) { c.fillStyle = '#e8f2ff'; c.fillRect(x + hw, y, sw, hgt); }
        c.fillStyle = 'rgba(0,0,0,0.6)'; for (let s = 1000; s < total; s += 1000) { const sx = x + (s / total) * w; c.fillRect(sx, y, 1, hgt * (s % 5000 ? 0.55 : 1)); }
        // level badge
        c.fillStyle = 'rgba(10,14,22,0.92)'; c.beginPath(); c.arc(x - 10, y + hgt / 2, 11, 0, TAU); c.fill();
        c.strokeStyle = hpCol; c.lineWidth = 2; c.stroke();
        c.fillStyle = '#fff'; c.font = 'bold 11px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(u.level, x - 10, y + hgt / 2 + 0.5);
        // name
        c.font = '600 11px system-ui,"PingFang SC",sans-serif'; c.textBaseline = 'bottom';
        c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillText(me ? u.d.name : `${u.d.name}·${u.pname}`, p.x + 9, y - 2);
        c.fillStyle = me ? '#b8ffc8' : ally ? '#cfe4ff' : '#ffd0d4'; c.fillText(me ? u.d.name : `${u.d.name}·${u.pname}`, p.x + 8, y - 3);
        // recall bar / respawn etc
        if (u.recall) { const k = (g.time - u.recall.start) / 6; c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x, y + hgt + 4, w, 4); c.fillStyle = '#9ad0ff'; c.fillRect(x, y + hgt + 4, w * k, 4); }
        return;
      }
      let w = u.kind === 'minion' ? (u.type === 'siege' || u.type === 'golem' ? 44 : 32) : u.kind === 'monster' ? (u.epic ? 110 : 60) : u.kind === 'crystal' ? 120 : 90;
      const hgt = u.kind === 'minion' ? 4 : u.epic || u.kind !== 'monster' ? 8 : 6;
      const x = p.x - w / 2, y = p.y;
      c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(x - 1, y - 1, w + 2, hgt + 2);
      c.fillStyle = hpCol; c.fillRect(x, y, (Math.max(0, u.hp) / u.maxHp) * w, hgt);
      if (u.kind === 'monster' && u.epic) { c.font = '600 12px system-ui,"PingFang SC",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillStyle = '#ffe0a0'; c.fillText(u.name, p.x, y - 3); }
      if ((u.kind === 'tower' || u.kind === 'crystal') && !g.structureVulnerable(u)) { c.font = '11px system-ui,"PingFang SC",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillText('🛡 受保护', p.x, y - 2); }
    }

    drawNums(c, toS) {
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const n of FX.nums) {
        const k = n.t / 1.1;
        const p = toS(n.x + n.vx * n.t, n.y);
        const arc = n.kind !== 'gold' && n.text[0] !== '+' && !/[\u4e00-\u9fa5]/.test(n.text);
        const rise = n.kind === 'gold' ? -40 * k : arc ? -250 * n.t + 280 * n.t * n.t : -60 * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2);
        if (n.kind === 'crit' && n.t < 0.35) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - n.t / 0.35; const r = 40 + n.t * 120; c.drawImage(glow('#ffb030'), p.x - r, p.y + rise - r, r * 2, r * 2); c.restore(); }
        const pop = n.t < 0.12 ? 0.6 + (n.t / 0.12) * 0.7 : n.t < 0.24 ? 1.3 - ((n.t - 0.12) / 0.12) * 0.3 : 1;
        c.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
        const size = n.size * pop * (n.kind === 'crit' ? 1.1 : 1);
        c.font = `${n.kind === 'crit' ? 900 : 800} ${size}px system-ui,"PingFang SC",sans-serif`;
        const px = p.x + (arc ? n.vx * n.t * 0.6 : 0);
        c.save(); c.translate(px, p.y + rise); if (n.kind === 'crit') c.rotate(-0.08);
        c.lineJoin = 'round'; c.lineWidth = n.kind === 'crit' ? 6 : 4; c.strokeStyle = 'rgba(0,0,0,0.85)'; c.strokeText(n.text, 0, 0);
        if (n.kind === 'crit') { const gr = c.createLinearGradient(0, -size / 2, 0, size / 2); gr.addColorStop(0, '#fff6c0'); gr.addColorStop(0.5, '#ffcf3a'); gr.addColorStop(1, '#ff7a1a'); c.fillStyle = gr; }
        else c.fillStyle = n.color;
        c.fillText(n.text, 0, 0); c.restore();
      }
      c.globalAlpha = 1;
    }

    drawVignette(c) {
      if (!this.vignette || this.vignette.width !== this.c.width) {
        const v = document.createElement('canvas'); v.width = this.c.width; v.height = this.c.height;
        const x = v.getContext('2d'); const g = x.createRadialGradient(v.width / 2, v.height / 2, Math.min(v.width, v.height) * 0.35, v.width / 2, v.height / 2, Math.max(v.width, v.height) * 0.75);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)'); x.fillStyle = g; x.fillRect(0, 0, v.width, v.height);
        this.vignette = v;
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(this.vignette, 0, 0);
      const pl = this.g.player;
      if (this.g.alive(pl) && pl.hp / pl.maxHp < 0.3) {
        const a = (0.3 - pl.hp / pl.maxHp) / 0.3 * (0.5 + 0.3 * Math.sin(this.time * 6));
        const g = c.createRadialGradient(this.c.width / 2, this.c.height / 2, Math.min(this.c.width, this.c.height) * 0.3, this.c.width / 2, this.c.height / 2, Math.max(this.c.width, this.c.height) * 0.7);
        g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(200,0,0,${a * 0.6})`); c.fillStyle = g; c.fillRect(0, 0, this.c.width, this.c.height);
      }
    }

    // minimap (separate small canvas)
    drawMinimap(mc, size) {
      const g = this.g, pl = g.player, k = size / SR.MAP;
      mc.setTransform(1, 0, 0, 1, 0, 0);
      mc.drawImage(this.minimapBase, 0, 0, size, size);
      for (const u of g.units) {
        if (u.kind === 'tower' || u.kind === 'crystal') {
          const col = u.dead ? '#555' : SR.TEAM_COLOR[u.team];
          mc.fillStyle = col; const s = u.kind === 'crystal' ? 7 : 5; mc.save(); mc.translate(u.x * k, u.y * k); mc.rotate(Math.PI / 4); mc.fillRect(-s / 2, -s / 2, s, s); mc.restore();
        }
      }
      for (const u of g.units) {
        if (u.dead) continue;
        if (u.kind === 'minion') { mc.fillStyle = u.team === pl.team ? '#7fc0ff' : '#ff8a8a'; mc.fillRect(u.x * k - 1, u.y * k - 1, 2.5, 2.5); }
        if (u.kind === 'monster') { mc.fillStyle = u.epic ? '#ffb040' : '#e0c070'; mc.beginPath(); mc.arc(u.x * k, u.y * k, u.epic ? 4 : 2.5, 0, TAU); mc.fill(); }
      }
      for (const h of g.heroes) {
        if (!g.alive(h) || !g.visibleTo(h, pl.team)) continue;
        const col = h === pl ? '#59f08a' : h.team === pl.team ? '#3d96ff' : '#ff3d4f';
        mc.fillStyle = 'rgba(0,0,0,0.6)'; mc.beginPath(); mc.arc(h.x * k, h.y * k, 7, 0, TAU); mc.fill();
        mc.fillStyle = col; mc.beginPath(); mc.arc(h.x * k, h.y * k, 5.5, 0, TAU); mc.fill();
        mc.fillStyle = '#fff'; mc.font = 'bold 7px system-ui,"PingFang SC"'; mc.textAlign = 'center'; mc.textBaseline = 'middle'; mc.fillText(h.d.name[0], h.x * k, h.y * k + 0.5);
      }
      const v = this.view; if (v) { mc.strokeStyle = 'rgba(255,255,255,0.7)'; mc.lineWidth = 1; mc.strokeRect(v.x0 * k, v.y0 * k, (v.x1 - v.x0) * k, (v.y1 - v.y0) * k); }
    }
  }
  SR.Renderer = Renderer;
  SR.glow = glow;
})(window.SR);
