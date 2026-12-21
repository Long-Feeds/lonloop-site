/* 露珠庭院 — 全部美术用 Canvas 程序化绘制（原创造型） */
'use strict';
(function (DG) {
  const Art = DG.art = {};
  const TAU = Math.PI * 2;
  const { W, H, COLS, ROWS, TW, TH, BX, BY } = DG;

  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  Art.rr = rr;
  function ell(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, TAU); }
  function seeded(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  function eye(c, x, y, r, look, blink, pupil) {
    if (blink) { c.strokeStyle = '#2a1d12'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - r, y); c.quadraticCurveTo(x, y + r * 0.6, x + r, y); c.stroke(); return; }
    c.fillStyle = '#fff'; ell(c, x, y, r, r * 1.1); c.fill();
    c.fillStyle = pupil || '#1d1410'; ell(c, x + (look || 0) * r * 0.35, y + r * 0.1, r * 0.55, r * 0.62); c.fill();
    c.fillStyle = '#fff'; ell(c, x + (look || 0) * r * 0.35 + r * 0.2, y - r * 0.2, r * 0.18, r * 0.18); c.fill();
  }
  Art.eye = eye;
  function shadow(c, x, y, rx) { c.fillStyle = 'rgba(20,40,10,.28)'; ell(c, x, y, rx, rx * 0.28); c.fill(); }

  // ================= 背景 =================
  Art.buildBackground = function (opt) {
    opt = opt || {};
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const rnd = seeded(42);
    const dusk = !!opt.dusk, night = !!opt.night;
    // 天空
    const sky = c.createLinearGradient(0, 0, 0, 260);
    if (night) { sky.addColorStop(0, '#141a3c'); sky.addColorStop(1, '#3d3a6a'); }
    else if (dusk) { sky.addColorStop(0, '#5a4c8c'); sky.addColorStop(0.55, '#e98a6a'); sky.addColorStop(1, '#f7c58a'); }
    else { sky.addColorStop(0, '#8fd3ef'); sky.addColorStop(1, '#e8f6e2'); }
    c.fillStyle = sky; c.fillRect(0, 0, W, 260);
    if (night) { for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,255,240,${0.3 + rnd() * 0.6})`; c.fillRect(rnd() * W, rnd() * 180, 1.5, 1.5); } c.fillStyle = '#fff6cf'; ell(c, 1040, 70, 26, 26); c.fill(); c.fillStyle = night ? '#3d3a6a' : '#fff'; ell(c, 1052, 62, 22, 22); c.fill(); }
    else { c.fillStyle = dusk ? 'rgba(255,214,140,.9)' : 'rgba(255,255,235,.95)'; ell(c, dusk ? 980 : 1120, dusk ? 150 : 60, 34, 34); c.fill();
      for (let i = 0; i < 5; i++) { const x = rnd() * W, y = 30 + rnd() * 90; c.fillStyle = dusk ? 'rgba(255,220,200,.35)' : 'rgba(255,255,255,.75)'; for (let k = 0; k < 4; k++) { ell(c, x + k * 26, y + Math.sin(k) * 6, 34 - k * 3, 14); c.fill(); } } }
    // 远山（三层）
    const hills = night ? ['#2b3157', '#232848', '#1b2a2c'] : dusk ? ['#9b7aa6', '#7d6c8f', '#4f6a4c'] : ['#a9d6c4', '#86c3a1', '#5f9f62'];
    [[150, 60, 0.004], [175, 46, 0.007], [196, 30, 0.011]].forEach(([base, amp, fq], i) => {
      c.fillStyle = hills[i]; c.beginPath(); c.moveTo(0, 260);
      for (let x = 0; x <= W; x += 16) c.lineTo(x, base - Math.sin(x * fq + i * 2) * amp * 0.6 - Math.sin(x * fq * 2.7 + i) * amp * 0.3);
      c.lineTo(W, 260); c.closePath(); c.fill();
    });
    // 远处茶垄
    c.fillStyle = night ? '#1f3a2a' : dusk ? '#4c6d3d' : '#4f9447';
    for (let r = 0; r < 4; r++) { for (let x = -20; x < W; x += 46) { ell(c, x + (r % 2) * 23, 200 + r * 9, 24, 7); c.fill(); } }
    // 地面底色
    const g = c.createLinearGradient(0, 160, 0, H);
    g.addColorStop(0, night ? '#2c4a2a' : dusk ? '#5c7a3a' : '#7bbf4a'); g.addColorStop(1, night ? '#1d3320' : dusk ? '#3f5a2a' : '#4f8f30');
    c.fillStyle = g; c.fillRect(0, 160, W, H - 160);
    // 右侧碎石小路 + 废料堆（发条虫的来处）
    c.fillStyle = night ? '#4b4a52' : '#b8a888';
    c.beginPath(); c.moveTo(BX + COLS * TW + 10, 160); c.lineTo(W, 160); c.lineTo(W, H); c.lineTo(BX + COLS * TW + 10, H); c.closePath(); c.fill();
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(${rnd() < 0.5 ? '90,80,60' : '255,245,220'},${0.15 + rnd() * 0.25})`; ell(c, BX + COLS * TW + 14 + rnd() * (W - BX - COLS * TW - 14), 165 + rnd() * (H - 165), 1 + rnd() * 3, 1 + rnd() * 2); c.fill(); }
    // 远景废料堆与齿轮剪影
    c.fillStyle = night ? '#2a2733' : dusk ? '#6a5868' : '#8a8f9a';
    c.beginPath(); c.moveTo(1110, 176); c.quadraticCurveTo(1170, 112, 1230, 140); c.quadraticCurveTo(1260, 120, 1290, 176); c.closePath(); c.fill();
    gear(c, 1180, 132, 22, 8, night ? '#353140' : dusk ? '#7a6878' : '#9ea3ad');
    gear(c, 1236, 146, 14, 7, night ? '#353140' : dusk ? '#7a6878' : '#9ea3ad');
    // 草坪格子：交替的两种绿 + 细草纹理
    for (let r = 0; r < ROWS; r++) for (let col = 0; col < COLS; col++) {
      const x = BX + col * TW, y = BY + r * TH, alt = (r + col) % 2 === 0;
      c.fillStyle = night ? (alt ? '#2f5a2e' : '#2a5129') : dusk ? (alt ? '#6f9a3e' : '#638c37') : (alt ? '#8fd055' : '#80c24a');
      c.fillRect(x, y, TW, TH);
      for (let k = 0; k < 26; k++) {
        c.strokeStyle = night ? 'rgba(120,200,120,.18)' : 'rgba(40,90,20,.22)'; c.lineWidth = 1.2;
        const gx = x + rnd() * TW, gy = y + 6 + rnd() * (TH - 8);
        c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + (rnd() - 0.5) * 4, gy - 4 - rnd() * 5); c.stroke();
      }
      if (rnd() < 0.18) { c.fillStyle = ['#ffffff', '#ffe56a', '#ffb3c8'][Math.floor(rnd() * 3)]; const fx = x + 10 + rnd() * (TW - 20), fy = y + 10 + rnd() * (TH - 20); for (let p = 0; p < 5; p++) { ell(c, fx + Math.cos(p * 1.26) * 2.6, fy + Math.sin(p * 1.26) * 2.6, 2, 2); c.fill(); } c.fillStyle = '#e0a020'; ell(c, fx, fy, 1.4, 1.4); c.fill(); }
    }
    // 行之间的浅色田埂
    for (let r = 1; r < ROWS; r++) { c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(BX, BY + r * TH - 1, COLS * TW, 2); }
    // 棋盘外框阴影
    c.strokeStyle = 'rgba(30,60,10,.35)'; c.lineWidth = 3; c.strokeRect(BX, BY, COLS * TW, ROWS * TH);
    // 左侧茶亭
    teaHut(c, night, dusk);
    // 竹篱笆（棋盘上方）
    c.fillStyle = night ? '#6b6440' : '#c9b46a';
    for (let x = 140; x < BX + COLS * TW; x += 14) { rr(c, x, 150, 8, 26, 3); c.fill(); }
    c.fillStyle = night ? '#57502f' : '#a8914a'; c.fillRect(130, 156, BX + COLS * TW - 130, 4); c.fillRect(130, 166, BX + COLS * TW - 130, 4);
    if (night || dusk) { c.fillStyle = night ? 'rgba(10,10,40,.28)' : 'rgba(80,30,60,.12)'; c.fillRect(0, 0, W, H); }
    return cv;
  };
  function gear(c, x, y, r, teeth, col) {
    c.fillStyle = col; c.beginPath();
    for (let i = 0; i < teeth * 2; i++) { const a = i / (teeth * 2) * TAU, rr2 = i % 2 ? r : r * 1.25; c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); }
    c.closePath(); c.fill(); c.globalCompositeOperation = 'destination-out'; ell(c, x, y, r * 0.4, r * 0.4); c.fill(); c.globalCompositeOperation = 'source-over';
  }
  Art.gear = gear;
  function teaHut(c, night, dusk) {
    // 木台
    c.fillStyle = night ? '#4a3524' : '#8a5a36'; c.fillRect(0, 170, 150, H - 170);
    for (let y = 180; y < H; y += 22) { c.fillStyle = night ? '#3c2b1d' : '#74482a'; c.fillRect(0, y, 150, 3); }
    // 柱子
    c.fillStyle = night ? '#5a2a20' : '#a8382a'; c.fillRect(18, 90, 14, 400); c.fillRect(118, 90, 14, 400);
    // 屋顶（翘角）
    c.fillStyle = night ? '#24303a' : '#3b5560';
    c.beginPath(); c.moveTo(-20, 110); c.quadraticCurveTo(75, 70, 175, 104); c.lineTo(190, 92); c.lineTo(150, 128); c.lineTo(-10, 128); c.closePath(); c.fill();
    c.fillStyle = night ? '#1b242c' : '#2c4049'; for (let x = 0; x < 170; x += 12) c.fillRect(x, 112, 6, 16);
    // 匾额
    c.fillStyle = '#2a1a10'; rr(c, 40, 132, 70, 26, 4); c.fill();
    c.fillStyle = '#f2c46d'; c.font = 'bold 16px "PingFang SC","Microsoft YaHei",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('露珠亭', 75, 146);
    // 灯笼
    [[25, 175], [125, 175]].forEach(([x, y]) => {
      c.strokeStyle = '#2a1a10'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - 40); c.lineTo(x, y - 18); c.stroke();
      if (night || dusk) { const gg = c.createRadialGradient(x, y, 2, x, y, 60); gg.addColorStop(0, 'rgba(255,190,90,.55)'); gg.addColorStop(1, 'rgba(255,190,90,0)'); c.fillStyle = gg; ell(c, x, y, 60, 60); c.fill(); }
      c.fillStyle = '#e8442e'; ell(c, x, y, 15, 19); c.fill(); c.fillStyle = '#ffb04a'; ell(c, x, y, 7, 15); c.fill();
      c.fillStyle = '#2a1a10'; c.fillRect(x - 7, y - 21, 14, 4); c.fillRect(x - 7, y + 17, 14, 4);
    });
    // 茶桌与茶壶
    c.fillStyle = night ? '#3c2b1d' : '#6a4024'; rr(c, 30, 300, 90, 12, 4); c.fill(); c.fillRect(42, 312, 8, 50); c.fillRect(100, 312, 8, 50);
    c.fillStyle = '#d9e6e0'; ell(c, 72, 290, 18, 13); c.fill(); c.fillRect(68, 274, 8, 6); c.strokeStyle = '#d9e6e0'; c.lineWidth = 4; c.beginPath(); c.arc(92, 290, 7, -1.2, 1.2); c.stroke();
    c.beginPath(); c.moveTo(56, 288); c.lineTo(44, 280); c.stroke();
    c.fillStyle = '#d9e6e0'; ell(c, 104, 296, 6, 5); c.fill(); ell(c, 40, 296, 6, 5); c.fill();
  }

  // ================= 植物 =================
  // 每个函数： (c, x, y, s) — x,y 为脚底中心；s 为状态 {t, fire(0..1), hp(0..1), blink, extra...}
  const P = Art.plants = {};

  function stemLeaves(c, x, y, h, sway, col, col2) {
    c.strokeStyle = col; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y - 2); c.quadraticCurveTo(x - 4 + sway, y - h * 0.5, x + sway, y - h); c.stroke();
    c.fillStyle = col2;
    c.save(); c.translate(x, y - 4); c.rotate(-0.5 + sway * 0.01); ell(c, -14, 0, 16, 6, 0); c.fill(); c.restore();
    c.save(); c.translate(x, y - 4); c.rotate(0.5 + sway * 0.01); ell(c, 14, 0, 16, 6, 0); c.fill(); c.restore();
  }

  P.dewcup = function (c, x, y, s) {
    const t = s.t, sway = Math.sin(t * 1.6) * 3, glow = s.glow || 0;
    shadow(c, x, y, 26);
    stemLeaves(c, x, y, 40, sway, '#3d8a2c', '#5bb33c');
    const hx = x + sway, hy = y - 46;
    // 杯形花瓣
    c.fillStyle = '#ffe8d6';
    for (let i = -2; i <= 2; i++) { c.save(); c.translate(hx, hy + 6); c.rotate(i * 0.42); ell(c, 0, -14, 8, 18); c.fill(); c.restore(); }
    c.fillStyle = '#ffc7a8'; for (let i = -1; i <= 1; i += 2) { c.save(); c.translate(hx, hy + 6); c.rotate(i * 0.75); ell(c, 0, -10, 6, 13); c.fill(); c.restore(); }
    // 杯身与表情
    c.fillStyle = '#fff4ea'; c.beginPath(); c.moveTo(hx - 20, hy - 6); c.quadraticCurveTo(hx, hy + 26, hx + 20, hy - 6); c.closePath(); c.fill();
    eye(c, hx - 7, hy + 2, 3.6, 0.3, s.blink); eye(c, hx + 7, hy + 2, 3.6, 0.3, s.blink);
    c.fillStyle = '#ff8fa0'; ell(c, hx - 13, hy + 7, 3, 2); c.fill(); ell(c, hx + 13, hy + 7, 3, 2); c.fill();
    c.strokeStyle = '#a0522d'; c.lineWidth = 1.6; c.beginPath(); c.arc(hx, hy + 7, 3, 0.2, Math.PI - 0.2); c.stroke();
    // 花心的露珠
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    const gr = c.createRadialGradient(hx, hy - 12, 1, hx, hy - 12, 16 + glow * 14);
    gr.addColorStop(0, `rgba(160,240,255,${0.5 + glow * 0.5})`); gr.addColorStop(1, 'rgba(160,240,255,0)');
    c.fillStyle = gr; ell(c, hx, hy - 12, 16 + glow * 14, 16 + glow * 14); c.fill();
    dewDrop(c, hx, hy - 10, 6 + pulse * 0.8 + glow * 3);
  };

  function dewDrop(c, x, y, r) {
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.2);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#b9f1ff'); g.addColorStop(1, '#2aa8d8');
    c.fillStyle = g; c.beginPath(); c.moveTo(x, y - r * 1.6); c.quadraticCurveTo(x + r * 1.1, y - r * 0.2, x + r, y + r * 0.2); c.arc(x, y + r * 0.2, r, 0, Math.PI); c.quadraticCurveTo(x - r * 1.1, y - r * 0.2, x, y - r * 1.6); c.fill();
    c.fillStyle = 'rgba(255,255,255,.85)'; ell(c, x - r * 0.35, y - r * 0.2, r * 0.22, r * 0.38, -0.4); c.fill();
  }
  Art.dewDrop = dewDrop;

  P.spine = function (c, x, y, s) {
    const t = s.t, f = s.fire || 0;
    const sq = 1 + Math.sin(t * 2.2) * 0.03 - f * 0.12, st = 1 - Math.sin(t * 2.2) * 0.03 + f * 0.1;
    shadow(c, x, y, 28);
    // 陶土小盆
    c.fillStyle = '#c86a3c'; c.beginPath(); c.moveTo(x - 22, y - 16); c.lineTo(x + 22, y - 16); c.lineTo(x + 17, y); c.lineTo(x - 17, y); c.closePath(); c.fill();
    c.fillStyle = '#e0834e'; c.fillRect(x - 24, y - 20, 48, 6);
    c.save(); c.translate(x, y - 20); c.scale(st, sq);
    // 球身（带竖棱）
    const g = c.createRadialGradient(-8, -34, 4, 0, -26, 32);
    g.addColorStop(0, '#9fe07a'); g.addColorStop(1, '#3f9a3a');
    c.fillStyle = g; ell(c, 0, -26, 27, 26); c.fill();
    c.strokeStyle = 'rgba(30,90,30,.5)'; c.lineWidth = 2;
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.ellipse(0, -26, Math.abs(i) * 9 + 2, 25, 0, -Math.PI / 2, Math.PI / 2, i < 0); c.stroke(); }
    // 刺
    c.strokeStyle = '#fff6c8'; c.lineWidth = 1.5;
    for (let i = 0; i < 14; i++) { const a = -Math.PI + i / 13 * Math.PI * 1.0 - 0.0; const px = Math.cos(a) * 27, py = -26 + Math.sin(a) * 26; c.beginPath(); c.moveTo(px, py); c.lineTo(px * 1.22, -26 + (py + 26) * 1.22); c.stroke(); }
    // 头顶小粉花
    c.fillStyle = '#ff7fb0'; for (let i = 0; i < 5; i++) { ell(c, Math.cos(i * 1.26) * 5, -54 + Math.sin(i * 1.26) * 4, 4.5, 3.5, i * 1.26); c.fill(); }
    c.fillStyle = '#ffd84a'; ell(c, 0, -54, 3, 3); c.fill();
    // 表情：鼓腮发射
    eye(c, -8, -30, 4.5, 0.6, s.blink); eye(c, 9, -30, 4.5, 0.6, s.blink);
    if (f > 0.05) { c.fillStyle = '#2a4a1a'; ell(c, 14, -18, 3 + f * 3, 3 + f * 3); c.fill(); }
    else { c.strokeStyle = '#2a4a1a'; c.lineWidth = 2; c.beginPath(); c.arc(4, -19, 4, 0.2, Math.PI - 0.4); c.stroke(); }
    c.restore();
  };

  P.moss = function (c, x, y, s) {
    const t = s.t, hp = s.hp == null ? 1 : s.hp, br = Math.sin(t * 1.2) * 1.5;
    shadow(c, x, y, 36);
    // 小脚
    c.fillStyle = '#7a8a62'; ell(c, x - 22, y - 4, 9, 6); c.fill(); ell(c, x + 22, y - 4, 9, 6); c.fill();
    // 石身
    const g = c.createRadialGradient(x - 12, y - 52, 6, x, y - 34, 46);
    g.addColorStop(0, '#c9c6b6'); g.addColorStop(1, '#7d7a6c');
    c.fillStyle = g; c.beginPath(); c.moveTo(x - 36, y - 10); c.quadraticCurveTo(x - 42, y - 62 - br, x - 2, y - 70 - br); c.quadraticCurveTo(x + 40, y - 66 - br, x + 36, y - 10); c.quadraticCurveTo(x, y - 2, x - 36, y - 10); c.fill();
    // 苔藓顶 + 小花
    c.fillStyle = '#5fa83a'; c.beginPath(); c.moveTo(x - 34, y - 46 - br);
    for (let i = 0; i <= 10; i++) { const px = x - 34 + i * 7, py = y - 56 - br - Math.sin(i * 1.7) * 6 - (i > 2 && i < 8 ? 10 : 0); c.quadraticCurveTo(px - 3, py - 6, px, py); }
    c.quadraticCurveTo(x + 30, y - 40 - br, x + 22, y - 48 - br); c.lineTo(x - 30, y - 40 - br); c.closePath(); c.fill();
    c.fillStyle = '#7fd04a'; for (let i = 0; i < 6; i++) { ell(c, x - 24 + i * 9, y - 58 - br - (i % 2) * 5, 5, 4); c.fill(); }
    c.fillStyle = '#fff'; ell(c, x + 12, y - 66 - br, 2.5, 2.5); c.fill(); ell(c, x - 16, y - 64 - br, 2, 2); c.fill();
    // 瞌睡表情
    if (hp > 0.4) { eye(c, x - 11, y - 32, 5, 0, true); eye(c, x + 11, y - 32, 5, 0, true); }
    else { eye(c, x - 11, y - 32, 5, -0.2, false); eye(c, x + 11, y - 32, 5, -0.2, false); }
    c.strokeStyle = '#4a4638'; c.lineWidth = 2; c.beginPath();
    if (hp > 0.66) c.arc(x, y - 22, 4, 0.3, Math.PI - 0.3); else { c.moveTo(x - 5, y - 20); c.quadraticCurveTo(x, y - 24, x + 5, y - 20); }
    c.stroke();
    if (hp > 0.66 && Math.sin(t * 0.8) > 0.3) { c.fillStyle = 'rgba(255,255,255,.8)'; c.font = 'bold 12px sans-serif'; c.fillText('z', x + 28, y - 70 - (t * 8 % 12)); }
    // 裂纹
    c.strokeStyle = '#4a4638'; c.lineWidth = 2;
    if (hp < 0.66) { c.beginPath(); c.moveTo(x + 20, y - 44); c.lineTo(x + 14, y - 36); c.lineTo(x + 22, y - 28); c.lineTo(x + 16, y - 18); c.stroke(); }
    if (hp < 0.33) { c.beginPath(); c.moveTo(x - 26, y - 40); c.lineTo(x - 18, y - 30); c.lineTo(x - 26, y - 20); c.moveTo(x - 4, y - 50); c.lineTo(x + 2, y - 42); c.stroke(); }
  };

  P.berry = function (c, x, y, s) {
    const t = s.t, f = s.fuse || 0, sw = 1 + f * 0.35 + Math.sin(t * 30) * f * 0.05;
    shadow(c, x, y, 26);
    c.save(); c.translate(x, y - 22); c.scale(sw, sw);
    // 茎和叶
    c.strokeStyle = '#3d7a2a'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -26); c.lineTo(0, -38); c.stroke();
    c.fillStyle = '#4ea33a'; ell(c, 8, -38, 10, 4, -0.4); c.fill(); ell(c, -8, -38, 10, 4, 0.4); c.fill();
    const berries = [[-11, -8, 14], [11, -8, 14], [0, -20, 14]];
    berries.forEach(([bx, by, r], i) => {
      const g = c.createRadialGradient(bx - 4, by - 5, 2, bx, by, r);
      g.addColorStop(0, f > 0.5 && Math.sin(t * 40) > 0 ? '#ffd0ff' : '#c07ae8'); g.addColorStop(1, '#5a1e8a');
      c.fillStyle = g; ell(c, bx, by, r, r); c.fill();
      c.fillStyle = 'rgba(255,255,255,.6)'; ell(c, bx - 5, by - 5, 3, 2); c.fill();
    });
    // 怒气表情
    eye(c, -6, -20, 3.6, 0.2, false, '#2a0a3a'); eye(c, 6, -20, 3.6, 0.2, false, '#2a0a3a');
    c.strokeStyle = '#2a0a3a'; c.lineWidth = 2; c.beginPath(); c.moveTo(-11, -27); c.lineTo(-3, -24); c.moveTo(11, -27); c.lineTo(3, -24); c.stroke();
    // 电弧
    c.strokeStyle = '#fff36a'; c.lineWidth = 2;
    for (let k = 0; k < 2 + f * 5; k++) {
      const a = (t * 7 + k * 2.1) % TAU, r1 = 18, r2 = 30 + f * 10;
      c.beginPath(); c.moveTo(Math.cos(a) * r1, -12 + Math.sin(a) * r1);
      c.lineTo(Math.cos(a + 0.2) * (r1 + r2) / 2 + 3, -12 + Math.sin(a + 0.2) * (r1 + r2) / 2);
      c.lineTo(Math.cos(a) * r2, -12 + Math.sin(a) * r2); c.stroke();
    }
    c.restore();
  };

  P.frost = function (c, x, y, s) {
    const t = s.t, f = s.fire || 0;
    shadow(c, x, y, 26);
    c.fillStyle = '#4fa86a'; ell(c, x - 12, y - 8, 14, 6, -0.4); c.fill(); ell(c, x + 10, y - 8, 14, 6, 0.4); c.fill();
    // 拱形花茎
    c.strokeStyle = '#3a8a52'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - 8, y - 4); c.bezierCurveTo(x - 14, y - 60, x + 24, y - 78, x + 30, y - 52); c.stroke();
    // 三只铃铛（悬挂、摆动）
    const bells = [[x - 2, y - 58, 0], [x + 14, y - 66, 1], [x + 30, y - 52, 2]];
    bells.forEach(([bx, by, i]) => {
      const sw = Math.sin(t * 3 + i) * 0.15 + (f > 0 ? Math.sin(t * 40) * f * 0.4 : 0);
      c.save(); c.translate(bx, by); c.rotate(sw);
      c.strokeStyle = '#3a8a52'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 6); c.stroke();
      const g = c.createLinearGradient(-10, 6, 10, 26); g.addColorStop(0, '#f2fbff'); g.addColorStop(1, '#8fd0f2');
      c.fillStyle = g; c.beginPath(); c.moveTo(-6, 6); c.quadraticCurveTo(-12, 18, -13, 26); c.quadraticCurveTo(-6, 22, 0, 27); c.quadraticCurveTo(6, 22, 13, 26); c.quadraticCurveTo(12, 18, 6, 6); c.closePath(); c.fill();
      c.fillStyle = '#5ab0e0'; ell(c, 0, 27, 3, 3); c.fill();
      if (i === 2) { eye(c, -4, 15, 2.6, 0.5, s.blink, '#1a3a5a'); eye(c, 4, 15, 2.6, 0.5, s.blink, '#1a3a5a'); }
      c.restore();
    });
    // 寒气粒子
    for (let k = 0; k < 4; k++) { const a = t * 1.5 + k * 1.57; c.fillStyle = 'rgba(220,245,255,.7)'; ell(c, x + 14 + Math.cos(a) * 26, y - 52 + Math.sin(a * 1.3) * 18, 1.6, 1.6); c.fill(); }
  };

  P.cone = function (c, x, y, s) {
    const t = s.t, f = s.fire || 0; // f: 1→蓄力后仰 0→回正
    const bend = f > 0 ? (f > 0.5 ? -(1 - f) * 2 * 0.9 : f * 2 * 0.9 - 0.0) : Math.sin(t * 1.4) * 0.05;
    shadow(c, x, y, 28);
    c.fillStyle = '#7a4a26'; c.fillRect(x - 5, y - 24, 10, 24);
    c.fillStyle = '#5a3418'; ell(c, x, y - 2, 14, 4); c.fill();
    c.save(); c.translate(x, y - 22); c.rotate(-bend * 0.7);
    // 三层松枝
    const tiers = [[0, 30, 0], [-18, 24, 1], [-34, 17, 2]];
    tiers.forEach(([ty, w, i]) => {
      c.fillStyle = i === 0 ? '#2e7a3e' : i === 1 ? '#38904a' : '#46a85a';
      c.beginPath(); c.moveTo(-w, ty); c.quadraticCurveTo(0, ty - 30, w, ty); c.quadraticCurveTo(0, ty + 6, -w, ty); c.fill();
    });
    eye(c, -6, -8, 3.6, 0.6, s.blink); eye(c, 6, -8, 3.6, 0.6, s.blink);
    c.strokeStyle = '#1e4a26'; c.lineWidth = 1.8; c.beginPath(); c.arc(0, -1, 3, 0.2, Math.PI - 0.2); c.stroke();
    // 树梢托着松果
    if (!s.empty) { c.save(); c.translate(0, -54); cone(c, 0, 0, 1); c.restore(); }
    c.restore();
  };
  function cone(c, x, y, k) {
    c.save(); c.translate(x, y); c.scale(k, k);
    c.fillStyle = '#8a5428'; ell(c, 0, 0, 9, 12); c.fill();
    c.fillStyle = '#b8783a';
    for (let r = -2; r <= 2; r++) for (let q = -1; q <= 1; q++) { if (Math.abs(r) === 2 && q !== 0) continue; c.beginPath(); c.moveTo(q * 5 - 3, r * 4.4); c.lineTo(q * 5, r * 4.4 + 3); c.lineTo(q * 5 + 3, r * 4.4); c.closePath(); c.fill(); }
    c.restore();
  }
  Art.cone = cone;

  P.pitcher = function (c, x, y, s) {
    const t = s.t, g = s.gulp || 0, chew = s.chew || 0;
    shadow(c, x, y, 28);
    c.fillStyle = '#3f8a3a'; ell(c, x - 16, y - 6, 16, 6, -0.3); c.fill(); ell(c, x + 16, y - 6, 16, 6, 0.3); c.fill();
    c.save(); c.translate(x, y - 4);
    const lean = g > 0 ? Math.sin(g * Math.PI) * 0.7 : 0;
    c.rotate(lean);
    const bulge = chew > 0 ? 1.15 + Math.sin(t * 6) * 0.05 : 1;
    // 瓶身
    const gr = c.createLinearGradient(-20, 0, 20, 0); gr.addColorStop(0, '#5aa846'); gr.addColorStop(0.6, '#9ed46a'); gr.addColorStop(1, '#4a8f3a');
    c.fillStyle = gr; c.beginPath(); c.moveTo(-14, -64); c.bezierCurveTo(-30 * bulge, -40, -26 * bulge, -4, 0, -2); c.bezierCurveTo(26 * bulge, -4, 30 * bulge, -40, 14, -64); c.closePath(); c.fill();
    // 红色斑纹
    c.fillStyle = 'rgba(190,50,70,.55)'; for (let i = 0; i < 6; i++) { ell(c, -10 + (i % 3) * 10, -18 - Math.floor(i / 3) * 18, 3, 4); c.fill(); }
    // 瓶口与盖
    c.fillStyle = '#c8435a'; ell(c, 0, -64, 16, 5); c.fill();
    c.fillStyle = '#2a0a12'; ell(c, 0, -64, 12, 3); c.fill();
    const lid = g > 0 ? Math.min(1, g * 3) * 1.8 : (chew > 0 ? 0.1 : 0.35 + Math.sin(t * 2) * 0.08);
    c.save(); c.translate(-12, -66); c.rotate(-lid);
    c.fillStyle = '#7fc25a'; ell(c, 14, -4, 15, 6); c.fill(); c.fillStyle = '#c8435a'; ell(c, 14, -3, 10, 2.5); c.fill();
    c.restore();
    eye(c, -6, -42, 4, 0.5, s.blink || chew > 0); eye(c, 7, -42, 4, 0.5, s.blink || chew > 0);
    if (chew > 0) { c.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 0; k < 3; k++) { const bt = (t * 0.8 + k / 3) % 1; ell(c, -4 + k * 5, -70 - bt * 20, 2 + bt * 2, 2 + bt * 2); c.fill(); } }
    c.restore();
  };

  P.gust = function (c, x, y, s) {
    const t = s.t, f = s.charge || 0;
    shadow(c, x, y, 24);
    c.strokeStyle = '#4a8a3a'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - 4, y - 26, x, y - 40); c.stroke();
    c.fillStyle = '#5aa846'; ell(c, x - 12, y - 6, 12, 4, -0.5); c.fill(); ell(c, x + 12, y - 6, 12, 4, 0.5); c.fill();
    const r = 22 + f * 10 + Math.sin(t * 2) * 1;
    // 绒毛球
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1;
    for (let i = 0; i < 36; i++) { const a = i / 36 * TAU; c.beginPath(); c.moveTo(x, y - 52); c.lineTo(x + Math.cos(a) * r, y - 52 + Math.sin(a) * r); c.stroke(); c.fillStyle = '#fff'; ell(c, x + Math.cos(a) * r, y - 52 + Math.sin(a) * r, 2.4, 2.4); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.55)'; ell(c, x, y - 52, r * 0.7, r * 0.7); c.fill();
    c.fillStyle = '#e8dcb0'; ell(c, x, y - 52, 11 + f * 3, 11 + f * 3); c.fill();
    eye(c, x - 4, y - 54, 2.8, 0.6, s.blink); eye(c, x + 5, y - 54, 2.8, 0.6, s.blink);
    if (f > 0) { c.fillStyle = '#7a5a3a'; ell(c, x + 3, y - 46, 2 + f * 2, 2 + f * 3); c.fill(); }
    else { c.strokeStyle = '#7a5a3a'; c.lineWidth = 1.4; c.beginPath(); c.arc(x + 1, y - 48, 2.5, 0.2, Math.PI - 0.2); c.stroke(); }
  };

  // ================= 发条虫 =================
  // (c, x, y, b) — x,y 脚底中心，朝左；b: {t, walkT, eat, hp, slow, flash, armor, armorMax, shield, type, dying, key}
  Art.drawBug = function (c, b) {
    const type = b.type, x = b.x, y = b.y + (b.hopY || 0);
    const big = type === 'dozer' ? 1.45 : 1;
    const walk = b.walkT || 0, eat = b.eat ? Math.sin(b.t * 12) : 0;
    c.save();
    c.translate(x, y);
    if (b.dying) { const d = Math.min(1, b.dying); c.rotate(d * 0.5); c.globalAlpha = 1 - Math.max(0, (b.dying - 0.6) / 0.6); }
    if (b.crushT) { c.scale(1, Math.max(0.1, 1 - b.crushT)); }
    c.scale(big, big);
    // 影子
    if (!b.hopY) shadow(c, 0, 0, 30); else { c.save(); c.translate(0, -b.hopY / big); shadow(c, 0, 0, 22); c.restore(); }
    const bob = Math.abs(Math.sin(walk * 2)) * 2 * (b.eat ? 0 : 1);
    const metal = type === 'runner' ? ['#e8eef4', '#9aa6b4'] : type === 'dozer' ? ['#e0b04a', '#8a6420'] : type === 'herald' ? ['#d8e8f0', '#7f98a8'] : ['#cfe0ec', '#7a90a6'];
    // 腿（6 条，交替摆动）
    c.strokeStyle = '#3a3f48'; c.lineWidth = 2.6; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      for (let side = 0; side < 2; side++) {
        const ph = walk * 2 + i * 2.1 + side * Math.PI;
        const lx = -14 + i * 14, sx = Math.cos(ph) * 5 * (b.eat ? 0.2 : 1), lift = Math.max(0, Math.sin(ph)) * 4 * (b.eat ? 0 : 1);
        c.globalAlpha *= side ? 1 : 0.7;
        c.beginPath(); c.moveTo(lx, -14 - bob); c.lineTo(lx + sx - 4, -10 - lift); c.lineTo(lx + sx - 7, -lift); c.stroke();
        c.globalAlpha /= side ? 1 : 0.7;
      }
    }
    if (type === 'hopper' && b.spring) {
      c.strokeStyle = '#9a9aa8'; c.lineWidth = 3; c.beginPath();
      const sh = 10 + (b.hopY ? 8 : Math.abs(Math.sin(walk * 3)) * 5);
      for (let k = 0; k <= 6; k++) c.lineTo((k % 2 ? 6 : -6), -k * sh / 6);
      c.stroke();
    }
    c.translate(0, -16 - bob);
    // 压路甲的前滚筒
    if (type === 'dozer') {
      c.fillStyle = '#5a5e66'; rr(c, -52, -10, 20, 26, 6); c.fill();
      c.fillStyle = '#8a8e96'; rr(c, -50, -8, 16, 22, 5); c.fill();
      c.strokeStyle = '#4a4e56'; c.lineWidth = 2; for (let k = 0; k < 4; k++) { const yy = -6 + ((k * 6 + walk * 6) % 22); c.beginPath(); c.moveTo(-50, yy); c.lineTo(-34, yy); c.stroke(); }
      c.strokeStyle = '#3a3f48'; c.lineWidth = 3; c.beginPath(); c.moveTo(-34, 0); c.lineTo(-20, -6); c.stroke();
    }
    // 身体：椭圆铁皮壳
    const g = c.createLinearGradient(0, -30, 0, 6);
    g.addColorStop(0, metal[0]); g.addColorStop(1, metal[1]);
    c.fillStyle = g; ell(c, 4, -10, 28, 17); c.fill();
    c.strokeStyle = 'rgba(40,50,60,.6)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-6, -26); c.quadraticCurveTo(-2, -10, -6, 6); c.stroke();
    // 铆钉
    c.fillStyle = 'rgba(60,70,80,.7)'; [[10, -20], [20, -14], [12, -4], [24, -4]].forEach(([rx, ry]) => { ell(c, rx, ry, 1.6, 1.6); c.fill(); });
    if (type === 'runner') { c.fillStyle = '#e04a3a'; c.fillRect(-2, -24, 5, 28); c.fillRect(8, -26, 5, 30); }
    if (type === 'herald') {
      // 铜号角 + 小三角旗
      c.save(); c.translate(18, -30); c.rotate(-0.5);
      c.fillStyle = '#e0a838'; c.beginPath(); c.moveTo(0, 0); c.lineTo(26, -6); c.lineTo(30, 8); c.closePath(); c.fill();
      c.fillStyle = '#ffd36a'; ell(c, 29, 1, 3, 8); c.fill(); c.restore();
      c.strokeStyle = '#5a3a1a'; c.lineWidth = 2; c.beginPath(); c.moveTo(28, -18); c.lineTo(28, -52); c.stroke();
      const wv = Math.sin(b.t * 8) * 3;
      c.fillStyle = '#e8442e'; c.beginPath(); c.moveTo(28, -52); c.lineTo(48, -46 + wv); c.lineTo(28, -38); c.closePath(); c.fill();
    }
    // 头部（左侧）
    const hx = -22 + eat * 2, hy = -8;
    c.fillStyle = metal[1]; ell(c, hx, hy, 14, 12); c.fill();
    c.fillStyle = metal[0]; ell(c, hx - 2, hy - 3, 10, 7); c.fill();
    // 触角
    c.strokeStyle = '#3a3f48'; c.lineWidth = 1.6;
    const aw = Math.sin(b.t * 5) * 3;
    c.beginPath(); c.moveTo(hx - 4, hy - 10); c.quadraticCurveTo(hx - 10, hy - 22, hx - 16 + aw, hy - 26); c.moveTo(hx + 3, hy - 11); c.quadraticCurveTo(hx, hy - 24, hx - 4 - aw, hy - 30); c.stroke();
    c.fillStyle = '#ff6a4a'; ell(c, hx - 16 + aw, hy - 26, 2.6, 2.6); c.fill(); ell(c, hx - 4 - aw, hy - 30, 2.6, 2.6); c.fill();
    // 玻璃灯眼
    const eyeCol = b.slow > 0 ? '#9fe8ff' : '#ffe26a';
    c.fillStyle = '#2a2f38'; ell(c, hx - 7, hy - 1, 6, 6); c.fill(); ell(c, hx + 4, hy - 3, 5, 5); c.fill();
    c.fillStyle = eyeCol; ell(c, hx - 7, hy - 1, 4, 4); c.fill(); ell(c, hx + 4, hy - 3, 3.4, 3.4); c.fill();
    c.fillStyle = '#fff'; ell(c, hx - 8.5, hy - 2.5, 1.3, 1.3); c.fill();
    // 口器（啃咬时开合）
    c.strokeStyle = '#2a2f38'; c.lineWidth = 2.2;
    const jaw = b.eat ? 3 + eat * 3 : 1.5;
    c.beginPath(); c.moveTo(hx - 12, hy + 6); c.lineTo(hx - 17, hy + 6 - jaw); c.moveTo(hx - 12, hy + 7); c.lineTo(hx - 17, hy + 8 + jaw); c.stroke();
    // 头盔：瓶盖 / 罐头
    if (b.armor > 0 && type === 'cap') {
      const dmg = 1 - b.armor / b.armorMax;
      c.save(); c.translate(hx, hy - 10); c.rotate(-0.15 + dmg * 0.2);
      c.fillStyle = '#d8302a'; rr(c, -14, -9, 28, 10, 3); c.fill();
      c.fillStyle = '#b02420'; for (let k = 0; k < 7; k++) c.fillRect(-14 + k * 4.4, 0, 2.6, 3);
      c.fillStyle = '#fff'; c.font = 'bold 7px sans-serif'; c.textAlign = 'center'; c.fillText('★', 0, -2);
      if (dmg > 0.5) { c.strokeStyle = '#5a1010'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-6, -9); c.lineTo(-2, -3); c.lineTo(-6, 1); c.stroke(); }
      c.restore();
    }
    if (b.armor > 0 && type === 'can') {
      const dmg = 1 - b.armor / b.armorMax;
      c.save(); c.translate(hx + 2, hy - 4);
      const cg = c.createLinearGradient(-14, 0, 14, 0); cg.addColorStop(0, '#9aa4ae'); cg.addColorStop(0.4, '#eef2f6'); cg.addColorStop(1, '#7a8490');
      c.fillStyle = cg; c.fillRect(-15, -26, 30, 28);
      c.fillStyle = '#2f7ac0'; c.fillRect(-15, -18, 30, 10);
      c.fillStyle = '#fff'; c.font = 'bold 7px sans-serif'; c.textAlign = 'center'; c.fillText('BEAN', 0, -11);
      c.fillStyle = '#c8d0d8'; ell(c, 0, -26, 15, 3.5); c.fill();
      c.fillStyle = '#2a2f38'; ell(c, -7, -1, 4, 3); c.fill(); c.fillStyle = eyeCol; ell(c, -7, -1, 2.4, 2); c.fill();
      if (dmg > 0.33) { c.fillStyle = 'rgba(60,40,30,.5)'; ell(c, 6, -22, 4, 3); c.fill(); }
      if (dmg > 0.66) { c.strokeStyle = '#3a3f48'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(10, -26); c.lineTo(4, -16); c.lineTo(10, -8); c.stroke(); }
      c.restore();
    }
    // 镜盾（轮毂）
    if (b.shield > 0 && type === 'shield') {
      const dmg = 1 - b.shield / b.shieldMax;
      c.save(); c.translate(hx - 18, -2);
      c.strokeStyle = '#3a3f48'; c.lineWidth = 3; c.beginPath(); c.moveTo(8, -2); c.lineTo(18, -4); c.stroke();
      const sg = c.createRadialGradient(-3, -6, 2, 0, 0, 22); sg.addColorStop(0, '#ffffff'); sg.addColorStop(0.5, '#c0c8d0'); sg.addColorStop(1, '#6a7480');
      c.fillStyle = sg; ell(c, 0, 0, 8, 22); c.fill();
      c.strokeStyle = '#4a5460'; c.lineWidth = 1.2; for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 6, Math.sin(a) * 18); c.stroke(); }
      c.fillStyle = '#4a5460'; ell(c, 0, 0, 3, 6); c.fill();
      if (dmg > 0.5) { c.strokeStyle = '#2a2f38'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-4, -16); c.lineTo(2, -6); c.lineTo(-3, 4); c.stroke(); }
      c.restore();
    }
    // 背后的发条钥匙（旋转）
    if (b.key !== false) {
      const spin = b.keySpin || 0;
      c.save(); c.translate(18, -26); 
      c.fillStyle = '#b88a2a'; c.fillRect(-2, -10, 4, 10);
      c.translate(0, -12); c.scale(Math.cos(spin), 1);
      c.fillStyle = '#e8b840'; ell(c, -7, -2, 7, 6); c.fill(); ell(c, 7, -2, 7, 6); c.fill();
      c.fillStyle = metal[1]; ell(c, -7, -2, 2.6, 2.4); c.fill(); ell(c, 7, -2, 2.6, 2.4); c.fill();
      c.fillStyle = '#c8962e'; ell(c, 0, -1, 3, 3); c.fill();
      c.restore();
    }
    c.restore();
    // 受击闪白 / 冰冻着色（只对角色自身：在 game 层用离屏处理）
  };

  // ================= 子弹 / 特效 =================
  Art.thorn = function (c, x, y) {
    c.fillStyle = '#fff6c8'; c.strokeStyle = '#8a6a2a'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x + 12, y); c.lineTo(x - 6, y - 3.5); c.lineTo(x - 3, y); c.lineTo(x - 6, y + 3.5); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,246,200,.35)'; c.fillRect(x - 18, y - 1, 12, 2);
  };
  Art.note = function (c, x, y, t) {
    c.save(); c.translate(x, y); c.rotate(Math.sin(t * 10) * 0.3);
    const g = c.createRadialGradient(0, 0, 1, 0, 0, 14); g.addColorStop(0, 'rgba(220,250,255,.95)'); g.addColorStop(1, 'rgba(120,200,255,0)');
    c.fillStyle = g; ell(c, 0, 0, 14, 14); c.fill();
    c.fillStyle = '#e8fbff'; c.strokeStyle = '#5ab0e0'; c.lineWidth = 1.4;
    ell(c, -3, 4, 5, 4, -0.4); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(1.5, 3); c.lineTo(1.5, -10); c.lineTo(8, -7); c.stroke();
    c.restore();
  };

  // 植物图标（卡片 / 图鉴用），缓存为离屏画布
  const iconCache = {};
  Art.plantIcon = function (type, size) {
    const k = type + '@' + size;
    if (iconCache[k]) return iconCache[k];
    const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
    const c = cv.getContext('2d'); const sc = size / 96;
    c.scale(sc, sc);
    P[type](c, 48, 88, { t: 0.6, hp: 1 });
    iconCache[k] = cv; return cv;
  };
  Art.bugIcon = function (type, size) {
    const k = 'bug:' + type + '@' + size;
    if (iconCache[k]) return iconCache[k];
    const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
    const c = cv.getContext('2d'); const big = type === 'dozer' ? 1.45 : 1; const sc = size / (110 * big);
    c.scale(sc, sc);
    const d = DG.BUGS[type];
    Art.drawBug(c, { type, x: 60 * big, y: 92 * big, t: 0.4, walkT: 0.3, armor: d.armor || 0, armorMax: d.armor || 1, shield: d.shield || 0, shieldMax: d.shield || 1, spring: true, keySpin: 0.4 });
    iconCache[k] = cv; return cv;
  };
})(window.DG);
