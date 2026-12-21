/* 露珠庭院 — 界面流程、存档、主循环、测试机器人 */
'use strict';
(function (DG) {
  const { W, H, ROWS, COLS, PLANTS, BUGS } = DG;
  const AU = DG.audio, Art = DG.art;
  const $ = s => document.querySelector(s);
  const qs = new URLSearchParams(location.search);
  DG.isTouch = matchMedia('(pointer: coarse)').matches;

  // ---- 存档 ----
  const SAVE_KEY = 'dewguard.v1';
  const save = Object.assign({ cleared: 0, endlessBest: 0, muted: false, auto: DG.isTouch }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
  const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  AU.muted = save.muted;

  // ---- 画布与缩放 ----
  const cv = $('#game'), ctx = cv.getContext('2d');
  let scale = 1, offX = 0, offY = 0;
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vw = window.innerWidth, vh = window.innerHeight;
    scale = Math.min(vw / W, vh / H);
    const cw = W * scale, ch = H * scale;
    offX = (vw - cw) / 2; offY = (vh - ch) / 2;
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.style.left = offX + 'px'; cv.style.top = offY + 'px';
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    document.body.classList.toggle('portrait', vh > vw * 1.05 && DG.isTouch);
  }
  window.addEventListener('resize', resize); resize();
  const toLogic = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  cv.addEventListener('pointerdown', e => { const [x, y] = toLogic(e); DG.pointerMove(x, y); DG.pointerDown(x, y, e.button); });
  cv.addEventListener('pointermove', e => { const [x, y] = toLogic(e); DG.pointerMove(x, y); });
  cv.addEventListener('pointerleave', () => DG.pointerMove(-99, -99));
  cv.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => {
    const g = DG.game; if (!g || g.demo) return;
    if (e.key >= '1' && e.key <= '9') DG.selectCard(+e.key - 1);
    else if (e.key === 'Escape') { if (g.sel) g.sel = null; else ui.pause(); }
    else if (e.key === ' ') { e.preventDefault(); ui.pause(); }
    else if (e.key === 's' || e.key === 'S') g.sel = g.sel === 'shovel' ? null : 'shovel';
  });

  // ---- 界面 ----
  const screens = ['#title', '#levels', '#almanac', '#help', '#pause', '#result'];
  function show(id) { screens.forEach(s => $(s).classList.toggle('show', s === id)); document.body.classList.toggle('playing', !id); }
  const ui = DG.ui = {};

  function startDemo() {
    const g = DG.newGame(3, { demo: true, bot: false });
    g.introT = 0; g.dew = 9999;
    const layout = [['dewcup', 'spine', 'spine', 'moss'], ['dewcup', 'frost', 'cone', null, 'moss'], ['dewcup', 'spine', 'pitcher'], ['dewcup', 'cone', 'spine', 'moss'], ['dewcup', 'spine', 'frost']];
    layout.forEach((row, r) => row.forEach((k, c) => { if (k) DG.placePlant(g, k, r, c, true); }));
    g.plantsList.forEach(p => p.pop = 0);
    g.demoSpawn = 0;
  }
  function demoTick(g, dt) {
    g.demoSpawn -= dt;
    if (g.demoSpawn <= 0 && g.bugs.length < 7) { g.demoSpawn = 2.5; const ks = ['tick', 'cap', 'can', 'runner', 'shield', 'hopper', 'herald']; DG._addBug(g, ks[Math.floor(Math.random() * ks.length)]); }
    // 演示中植物不会死光：被啃坏就补
    g.plantsList.forEach(p => { if (p.hp < p.maxHp * 0.5) p.hp = p.maxHp; });
  }

  function levelGrid() {
    const box = $('#level-grid'); box.innerHTML = '';
    DG.LEVELS.forEach((L, i) => {
      const locked = i > save.cleared;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'lv' + (locked ? ' locked' : '') + (i < save.cleared ? ' done' : '');
      b.innerHTML = `<span class="n">${i + 1}</span><span class="nm">${L.name}</span>${locked ? '<span class="lk">🔒</span>' : i < save.cleared ? '<span class="ok">✓</span>' : ''}`;
      if (!locked) b.onclick = () => play(i);
      box.appendChild(b);
    });
    const e = document.createElement('button'); e.type = 'button';
    const eLocked = save.cleared < DG.LEVELS.length;
    e.className = 'lv endless' + (eLocked ? ' locked' : '');
    e.innerHTML = `<span class="n">∞</span><span class="nm">无尽 · 守夜</span><span class="sub">${eLocked ? '通关第 10 关解锁' : '最佳 ' + save.endlessBest + ' 波'}</span>`;
    if (!eLocked) e.onclick = () => play('endless');
    box.appendChild(e);
  }

  function almanac(kind) {
    const list = $('#alm-list'), det = $('#alm-detail'); list.innerHTML = '';
    document.querySelectorAll('#alm-tabs button').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
    const keys = kind === 'plants' ? DG.PLANT_ORDER : DG.BUG_ORDER;
    const unlockedPlants = new Set(['dewcup', 'spine']); DG.LEVELS.slice(0, save.cleared).forEach(L => L.unlock && unlockedPlants.add(L.unlock));
    if (save.cleared >= 6) DG.PLANT_ORDER.forEach(k => unlockedPlants.add(k));
    keys.forEach((k, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'alm-item';
      const known = kind === 'bugs' || unlockedPlants.has(k);
      const icon = kind === 'plants' ? Art.plantIcon(k, 84) : Art.bugIcon(k, 84);
      const c = document.createElement('canvas'); c.width = 84; c.height = 84; const cx = c.getContext('2d');
      if (!known) cx.filter = 'brightness(0) opacity(.5)';
      cx.drawImage(icon, 0, 0);
      b.appendChild(c);
      const nm = document.createElement('span'); nm.textContent = known ? (kind === 'plants' ? PLANTS[k].name : BUGS[k].name) : '？？？'; b.appendChild(nm);
      b.onclick = () => {
        document.querySelectorAll('.alm-item').forEach(x => x.classList.remove('on')); b.classList.add('on');
        if (!known) { det.innerHTML = '<h3>？？？</h3><p>继续闯关来解锁这株植物。</p>'; return; }
        if (kind === 'plants') { const d = PLANTS[k]; det.innerHTML = `<h3>${d.name} <small>${d.en}</small></h3><p>${d.desc}</p><dl><dt>花费</dt><dd>${d.cost} 露珠</dd><dt>冷却</dt><dd>${d.cd} 秒</dd><dt>特性</dt><dd>${d.tip}</dd></dl>`; }
        else { const d = BUGS[k]; det.innerHTML = `<h3>${d.name}</h3><p>${d.desc}</p><dl><dt>耐久</dt><dd>${d.hp}${d.armor ? ' + 头盔 ' + d.armor : ''}${d.shield ? ' + 盾 ' + d.shield : ''}</dd><dt>速度</dt><dd>${d.speed >= 30 ? '快' : d.speed >= 18 ? '普通' : '慢'}</dd></dl>`; }
      };
      list.appendChild(b);
      if (i === 0) b.onclick();
    });
  }

  function play(levelIdx) {
    AU.init();
    DG.newGame(levelIdx, { autoCollect: save.auto, bot: qs.has('autoplay') });
    if (qs.has('speed')) DG.game.speed = +qs.get('speed') || 1;
    show(null);
    const L = DG.game.L;
    $('#toast').textContent = L.intro; $('#toast').classList.add('show');
    setTimeout(() => $('#toast').classList.remove('show'), 5200);
    AU.startMusic(L.dusk);
  }
  ui.pause = function () {
    const g = DG.game; if (!g || g.over || g.demo) return;
    g.paused = true; AU.stopMusic(); show('#pause');
    $('#opt-auto').checked = save.auto; $('#opt-mute').checked = save.muted;
  };
  function resume() { const g = DG.game; g.paused = false; show(null); AU.startMusic(g.L.dusk); }
  ui.onWin = function (g) {
    let title = '守住了！', body = '';
    if (g.levelIdx !== 'endless') {
      if (g.levelIdx + 1 > save.cleared) save.cleared = g.levelIdx + 1;
      persist();
      if (g.L.unlock) { const d = PLANTS[g.L.unlock]; body = `<div class="unlock"><canvas id="unlock-ic" width="120" height="120"></canvas><div><b>获得新植物：${d.name}</b><p>${d.desc}</p></div></div>`; }
      else if (g.levelIdx === DG.LEVELS.length - 1) { title = '露珠亭安然无恙！'; body = '<p>你守住了整整一天一夜。无尽模式已解锁，看看能挡住多少波。</p>'; }
      else body = `<p>共拆散 ${g.killed} 只发条虫。</p>`;
    }
    $('#res-title').textContent = title; $('#res-body').innerHTML = body;
    const hasNext = g.levelIdx !== 'endless' && g.levelIdx + 1 < DG.LEVELS.length;
    $('#res-next').style.display = hasNext ? '' : 'none';
    $('#res-retry').textContent = '再玩一次';
    show('#result');
    if (g.L.unlock) { const c = $('#unlock-ic'); c && c.getContext('2d').drawImage(Art.plantIcon(g.L.unlock, 120), 0, 0); }
  };
  ui.onLose = function (g) {
    let body = '<p>发条虫闯进了茶亭，把茶点全吃光了……</p>';
    if (g.L.endless) { const n = Math.max(0, g.wave - 1); if (n > save.endlessBest) { save.endlessBest = n; persist(); } body = `<p>你挡住了 <b>${n}</b> 波发条虫。最佳纪录：${save.endlessBest} 波。</p>`; }
    $('#res-title').textContent = '茶亭失守'; $('#res-body').innerHTML = body;
    $('#res-next').style.display = 'none'; $('#res-retry').textContent = '重新挑战';
    show('#result');
  };

  // 按钮
  $('#btn-play').onclick = () => { AU.init(); levelGrid(); show('#levels'); };
  $('#btn-continue').onclick = () => { AU.init(); play(Math.min(save.cleared, DG.LEVELS.length - 1)); };
  $('#btn-alm').onclick = () => { almanac('plants'); show('#almanac'); };
  $('#btn-help').onclick = () => show('#help');
  document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { show('#title'); if (!DG.game || !DG.game.demo) startDemo(); });
  document.querySelectorAll('#alm-tabs button').forEach(b => b.onclick = () => almanac(b.dataset.k));
  $('#p-resume').onclick = resume;
  $('#p-restart').onclick = () => play(DG.game.levelIdx);
  $('#p-quit').onclick = () => { AU.stopMusic(); show('#title'); startDemo(); };
  $('#opt-auto').onchange = e => { save.auto = e.target.checked; persist(); if (DG.game) DG.game.autoCollect = save.auto; };
  $('#opt-mute').onchange = e => { save.muted = e.target.checked; persist(); AU.setMuted(save.muted); };
  $('#res-next').onclick = () => play(DG.game.levelIdx + 1);
  $('#res-retry').onclick = () => play(DG.game.levelIdx);
  $('#res-menu').onclick = () => { show('#title'); startDemo(); };
  $('#btn-continue').style.display = save.cleared > 0 ? '' : 'none';
  if (save.cleared > 0) $('#btn-continue').textContent = save.cleared >= DG.LEVELS.length ? '继续（无尽可玩）' : `继续 · 第 ${save.cleared + 1} 关`;
  $('#tip').textContent = '小贴士：' + DG.TIPS[Math.floor(Math.random() * DG.TIPS.length)];

  // ---- 主循环 ----
  let last = performance.now(), acc = 0;
  const STEP = 1 / 60;
  function frame(now) {
    const dtReal = Math.min(0.1, (now - last) / 1000); last = now;
    const g = DG.game;
    if (g) {
      acc += dtReal * (g.speed || 1);
      let n = 0;
      while (acc >= STEP && n < 40) { DG.update(g, STEP); if (g.demo) demoTick(g, STEP); acc -= STEP; n++; }
      if (n >= 40) acc = 0;
      DG.render(ctx, g);
    }
    requestAnimationFrame(frame);
  }

  // ---- 测试机器人（?autoplay）：自动种植、收露珠，用于整局回归 ----
  DG.bot = function (g, dt) {
    g._botT = (g._botT || 0) - dt; if (g._botT > 0) return; g._botT = 0.3;
    const has = k => g.plants.includes(k) && g.cds[k] <= 0 && g.dew >= PLANTS[k].cost;
    const rows = g.L.rows, free = (r, c) => !g.grid[r][c];
    const SHOOT = ['spine', 'frost', 'cone'];
    const fire = r => g.plantsList.filter(p => p.r === r && SHOOT.includes(p.type)).length;
    const live = r => g.bugs.filter(b => b.row === r && !b.dying);
    const hpIn = r => live(r).reduce((s, b) => s + b.hp + b.armor + b.shield, 0);
    // 1. 危急：虫子进入左侧 4 列，或某格扎堆 → 雷莓
    if (has('berry')) {
      let best = null;
      for (const r of rows) for (const b of live(r)) {
        if (b.x > DG.BR) continue;
        const c = Math.max(0, Math.min(COLS - 1, Math.floor((b.x - DG.BX) / DG.TW)));
        const n = g.bugs.filter(o => !o.dying && Math.abs(o.row - r) <= 1 && Math.abs(o.x - b.x) < DG.TW * 1.5).reduce((s, o) => s + o.hp + o.armor, 0);
        const urgent = b.x < DG.BX + DG.TW * 3.5;
        const score = n + (urgent ? 2000 : 0);
        if ((urgent || n > 1400) && (!best || score > best.score)) best = { r, c, score };
      }
      if (best) { for (const rr of [best.r, best.r - 1, best.r + 1]) if (rows.includes(rr) && free(rr, best.c) && DG.placePlant(g, 'berry', rr, best.c)) return; }
    }
    // 2. 有虫但没火力的行
    for (const r of rows.slice().sort((a, b) => hpIn(b) - hpIn(a))) {
      const near = live(r).filter(b => b.x < DG.BR + 10);
      if (near.length && fire(r) === 0) {
        for (const k of ['spine', 'frost']) if (has(k)) for (let c = 2; c < 6; c++) if (free(r, c)) { DG.placePlant(g, k, r, c); return; }
        if (near.some(b => b.x < DG.BX + DG.TW * 6)) return; // 攒钱救急
      }
    }
    // 3. 经济
    const cups = g.plantsList.filter(p => p.type === 'dewcup').length;
    const cupGoal = Math.min(rows.length * 2, g.wave < 3 ? rows.length + 2 : 10);
    if (cups < cupGoal && has('dewcup')) { for (let c = 0; c < 2; c++) for (const r of rows) if (free(r, c)) { DG.placePlant(g, 'dewcup', r, c); return; } }
    // 4. 火力：补给「压力 / 火力」最高的行
    const need = rows.map(r => ({ r, s: (hpIn(r) + 300) / (fire(r) + 0.5) })).sort((a, b) => b.s - a.s);
    for (const k of ['frost', 'cone', 'spine']) if (has(k)) {
      for (const { r } of need) { if (k === 'frost' && g.plantsList.some(p => p.r === r && p.type === 'frost')) continue; for (let c = 2; c < 7; c++) if (free(r, c)) { DG.placePlant(g, k, r, c); return; } }
    }
    // 5. 前排肉盾
    if (has('moss')) for (const { r } of need) if (free(r, 7) && fire(r) >= 2) { DG.placePlant(g, 'moss', r, 7); return; }
    if (has('pitcher')) for (const { r } of need) if (free(r, 6) && fire(r) >= 3) { DG.placePlant(g, 'pitcher', r, 6); return; }
  };

  window.addEventListener('blur', () => { const g = DG.game; if (g && !g.demo && !g.over && !g.paused && !qs.has('autoplay')) ui.pause(); });

  // 启动
  startDemo();
  requestAnimationFrame(frame);
  if (qs.has('level') || qs.has('autoplay')) { const lv = qs.get('level'); play(lv === 'endless' ? 'endless' : Math.max(0, Math.min(DG.LEVELS.length - 1, (+lv || 1) - 1))); }
})(window.DG);
