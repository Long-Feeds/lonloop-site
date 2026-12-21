// 星陨峡谷 — menus, HUD, touch/keyboard input, shop, scoreboard, announcements.
'use strict';
(function (SR) {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const fmtT = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const fine = window.matchMedia && matchMedia('(pointer:fine)').matches;

  // ---------- portraits ----------
  const proto = SR.Renderer.prototype;
  const portraitCache = {};
  function fakeHero(key, team = 0) { return { key, d: SR.HEROES[key], r: 36, face: 0, moving: false, anim: { walk: 0, atk: 0, hit: 0, cast: 0 }, id: 3, team }; }
  function drawPortrait(cv, key, team, t = 0, full) {
    const c = cv.getContext('2d'); const w = cv.width, h = cv.height;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
    const d = SR.HEROES[key];
    const bg = c.createRadialGradient(w / 2, h * 0.4, 4, w / 2, h / 2, w * 0.8); bg.addColorStop(0, SR.shade(d.color, 0.15)); bg.addColorStop(1, SR.shade(d.dark, -0.4));
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    const fh = fakeHero(key, team); fh.anim.walk = t * 3;
    const ctx = { time: t, drawWeapon: proto.drawWeapon };
    c.save();
    if (full) { const s = h / 170; c.translate(w / 2, h * 0.86); c.scale(s, s); }
    else { const s = w / 52; c.translate(w / 2 - 2 * s, h * 0.5 + 80 * s); c.scale(s, s); }
    proto.drawHeroBody.call(ctx, c, fh, 0, 0, false);
    c.restore();
  }
  const LOAD_TIPS = [
    '站在草丛里，敌人就看不见你——蹲草是埋伏的好办法。',
    '防御塔会优先攻击打它英雄的敌人，越塔要小心。',
    '最后一击小兵才拿得到金币，补刀是发育的关键。',
    '击败河道的炽翼龙，全队都能获得攻击加成。',
    '血量偏低时按「归」回城，泉水能快速回满状态。',
    '4 级解锁大招，团战前先看看它转好了没有。',
    '闪现可以穿过墙壁和障碍，用来逃生或者追击都行。',
    '野区的红蓝增益分别强化伤害和技能冷却。',
  ];
  function avatar(key, team, size = 40) {
    const id = key + team + size; if (portraitCache[id]) return portraitCache[id].cloneNode ? cloneCanvas(portraitCache[id]) : null;
    const cv = document.createElement('canvas'); cv.width = cv.height = size * 2; drawPortrait(cv, key, team, 0);
    portraitCache[id] = cv; return cloneCanvas(cv);
  }
  function cloneCanvas(src) { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); c.className = 'av'; return c; }
  function skillIcon(sk, hero, size = 64) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size * 2; const c = cv.getContext('2d'); const d = SR.HEROES[hero];
    const S = size * 2;
    const g = c.createRadialGradient(S * 0.35, S * 0.3, 2, S / 2, S / 2, S * 0.7); g.addColorStop(0, SR.shade(d.color, 0.45)); g.addColorStop(0.6, d.color); g.addColorStop(1, SR.shade(d.dark, -0.3));
    c.fillStyle = g; c.beginPath(); c.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); c.fill();
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35; c.drawImage(SR.glow('#ffffff'), S * 0.1, S * 0.05, S * 0.6, S * 0.6); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.font = `900 ${S * 0.5}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = S * 0.05; c.strokeStyle = 'rgba(0,0,0,0.45)'; c.strokeText(sk.glyph, S / 2, S * 0.53); c.fillStyle = '#fff'; c.fillText(sk.glyph, S / 2, S * 0.53);
    return cv;
  }
  function itemIcon(k) {
    const it = SR.ITEMS[k];
    return `<span class="item-ic" style="--c:${it.c}">${it.glyph}</span>`;
  }
  SR.UIHelpers = { drawPortrait, avatar, skillIcon, itemIcon };

  // ---------- UI ----------
  class UI {
    constructor(root) {
      this.root = root; this.aim = { active: false }; this.input = { move: { x: 0, y: 0 }, attack: false };
      this.keys = {}; this.mouse = { x: 0, y: 0 }; this.paused = false;
      this.settings = { difficulty: localStorage.getItem('sr.diff') || 'normal', muted: localStorage.getItem('sr.muted') === '1' };
      SR.Audio.muted = this.settings.muted;
      this.bindMenus();
    }

    // ===== menus =====
    bindMenus() {
      const title = $('#title');
      $('#btn-start').onclick = () => { SR.Audio.init(); SR.Audio.play('click'); this.openSelect(); };
      $('#btn-help').onclick = () => { SR.Audio.init(); $('#help').classList.add('show'); };
      $('#help .close').onclick = () => $('#help').classList.remove('show');
      // animated title background
      const tc = $('#title-bg'); const tcx = tc.getContext('2d');
      const stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), s: Math.random() }));
      const meteors = [];
      const loop = (ts) => {
        if (!title.classList.contains('show')) { this.titleRAF = requestAnimationFrame(loop); return; }
        const w = tc.width = tc.clientWidth * Math.min(2, devicePixelRatio), h = tc.height = tc.clientHeight * Math.min(2, devicePixelRatio);
        const t = ts / 1000;
        const bg = tcx.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#060a1a'); bg.addColorStop(0.6, '#141a3a'); bg.addColorStop(1, '#2a1830'); tcx.fillStyle = bg; tcx.fillRect(0, 0, w, h);
        for (const s of stars) { tcx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(t * (0.5 + s.s) + s.x * 10)); tcx.fillStyle = '#fff'; tcx.fillRect(s.x * w, s.y * h * 0.8, 1 + s.z * 2, 1 + s.z * 2); }
        tcx.globalAlpha = 1;
        if (Math.random() < 0.04) meteors.push({ x: Math.random() * w * 1.2, y: -20, v: 600 + Math.random() * 600, l: 0 });
        tcx.globalCompositeOperation = 'lighter';
        for (let i = meteors.length - 1; i >= 0; i--) { const m = meteors[i]; m.l += 1 / 60; m.x -= m.v / 60 * 0.6 * (w / 1000); m.y += m.v / 60 * (h / 800); const g = tcx.createLinearGradient(m.x, m.y, m.x + 120, m.y - 200); g.addColorStop(0, 'rgba(255,230,180,0.9)'); g.addColorStop(1, 'rgba(255,120,60,0)'); tcx.strokeStyle = g; tcx.lineWidth = 3 * Math.min(2, devicePixelRatio); tcx.beginPath(); tcx.moveTo(m.x, m.y); tcx.lineTo(m.x + 120, m.y - 200); tcx.stroke(); if (m.y > h) meteors.splice(i, 1); }
        tcx.globalCompositeOperation = 'source-over';
        // mountains
        for (let L = 0; L < 3; L++) { tcx.fillStyle = ['#1a1f3f', '#141834', '#0c1024'][L]; tcx.beginPath(); tcx.moveTo(0, h); for (let x = 0; x <= w; x += w / 40) tcx.lineTo(x, h * (0.62 + L * 0.1) - Math.abs(Math.sin(x / w * (5 + L * 3) + L)) * h * 0.12 - Math.sin(x / w * 17) * h * 0.02); tcx.lineTo(w, h); tcx.fill(); }
        this.titleRAF = requestAnimationFrame(loop);
      };
      this.titleRAF = requestAnimationFrame(loop);
      // select screen
      const grid = $('#hero-grid');
      this.selected = SR.HERO_ORDER[0];
      for (const k of SR.HERO_ORDER) {
        const d = SR.HEROES[k];
        const card = el('button', 'hero-card'); card.dataset.k = k; card.type = 'button';
        const cv = document.createElement('canvas'); cv.width = 160; cv.height = 200; drawPortrait(cv, k, 0, 0, true);
        card.appendChild(cv);
        card.appendChild(el('div', 'hc-name', `${d.name}<small>${d.role}</small>`));
        card.onclick = () => { SR.Audio.play('click'); this.select(k); };
        grid.appendChild(card);
      }
      for (const b of document.querySelectorAll('#diff button')) {
        b.onclick = () => { this.settings.difficulty = b.dataset.d; localStorage.setItem('sr.diff', b.dataset.d); this.updateDiff(); SR.Audio.play('click'); };
      }
      this.updateDiff();
      $('#btn-go').onclick = () => { SR.Audio.play('click'); this.startLoading(); };
      $('#btn-back').onclick = () => { this.show('title'); };
      this.select(this.selected);
      // preview animation
      const prev = $('#hero-preview'); let pt = 0;
      const ploop = () => { if ($('#select').classList.contains('show')) { pt += 1 / 60; drawPortrait(prev, this.selected, 0, pt, true); } requestAnimationFrame(ploop); };
      requestAnimationFrame(ploop);
    }
    updateDiff() { for (const b of document.querySelectorAll('#diff button')) b.classList.toggle('on', b.dataset.d === this.settings.difficulty); }
    show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id); }
    openSelect() { this.show('select'); }
    select(k) {
      this.selected = k; const d = SR.HEROES[k];
      for (const c of document.querySelectorAll('.hero-card')) c.classList.toggle('on', c.dataset.k === k);
      $('#hero-info').innerHTML = `<div class="hi-head"><h2>${d.name}</h2><span class="hi-title">${d.title}</span><span class="tag">${d.role}</span><span class="tag">${SR.ROLE_NAME[SR.PRIMARY_ROLE[k]]}</span><span class="stars">${'★'.repeat(d.difficulty)}${'☆'.repeat(3 - d.difficulty)}</span></div><p class="blurb">${d.blurb}</p><div class="hi-skills"></div>`;
      const box = $('#hero-info .hi-skills');
      SR.SKILLS[k].forEach((sk, i) => {
        const row = el('div', 'hi-sk');
        const ic = skillIcon(sk, k, 22); row.appendChild(ic);
        row.appendChild(el('div', '', `<b>${sk.name}</b><span class="cd">${i === 2 ? '大招 · ' : ''}冷却 ${sk.cd}s</span><p>${sk.desc}</p>`));
        box.appendChild(row);
      });
    }
    startLoading() {
      this.show('loading');
      const g = this.pendingGame = new SR.Game({ hero: this.selected, difficulty: this.settings.difficulty, autoplay: this.autoplay });
      const rows = [$('#load-blue'), $('#load-red')]; rows.forEach((r) => (r.innerHTML = ''));
      const tip = $('#load-tip'); if (tip) tip.textContent = '小贴士 · ' + LOAD_TIPS[(Math.random() * LOAD_TIPS.length) | 0];
      for (const h of g.heroes) {
        const card = el('div', 'load-card' + (h.isPlayer ? ' me' : ''));
        const cv = document.createElement('canvas'); cv.width = 120; cv.height = 150; drawPortrait(cv, h.key, h.team, 0, true); card.appendChild(cv);
        card.appendChild(el('div', 'lc-name', `${h.d.name}<small>${h.pname}</small>`));
        const bar = el('div', 'lc-bar', '<i></i>'); card.appendChild(bar);
        rows[h.team].appendChild(card);
        const target = 100; let p = 0; const iv = setInterval(() => { p = Math.min(target, p + 8 + Math.random() * 22); bar.firstChild.style.width = p + '%'; if (p >= target) clearInterval(iv); }, 90 + Math.random() * 120);
      }
      setTimeout(() => { this.show('none'); SR.start(g); }, this.autoplay ? 200 : 2400);
    }

    // ===== HUD =====
    attach(game, renderer) {
      this.g = game; this.R = renderer;
      const hud = $('#hud'); hud.classList.add('show');
      const pl = game.player;
      // skill buttons
      const skills = SR.SKILLS[pl.key];
      this.skillBtns = [];
      for (let i = 0; i < 3; i++) {
        const b = $(`#sk${i}`); b.innerHTML = '';
        b.appendChild(skillIcon(skills[i], pl.key, 40));
        b.appendChild(el('div', 'cd-mask')); b.appendChild(el('span', 'cd-num'));
        if (i === 2) b.appendChild(el('span', 'lock', '4级'));
        if (fine) b.appendChild(el('kbd', '', ['Q', 'E', 'R'][i]));
        this.skillBtns.push(b);
      }
      for (const [id, key] of [['#sp-flash', 'F'], ['#sp-heal', 'G'], ['#btn-recall', 'B'], ['#btn-attack', '␣']]) { const b = $(id); if (fine && !b.querySelector('kbd')) b.appendChild(el('kbd', '', key)); }
      this.bindInput();
      this.bindHudButtons();
      this.miniCtx = $('#minimap').getContext('2d');
      game.on('heroKill', (e) => this.onHeroKill(e));
      game.on('towerDown', (e) => this.onTower(e));
      game.on('announce', (e) => this.banner(e.text, e.sub, e.team === game.player.team ? 'ally' : 'enemy', e.big));
      game.on('gameOver', (e) => setTimeout(() => this.gameOver(e.winner), 2600));
      game.on('levelup', ({ u }) => { if (u.isPlayer) { SR.Audio.play('levelup'); if (u.level === 4) this.banner('大招已解锁', `「${SR.SKILLS[u.key][2].name}」现在可以使用了`, 'ally'); } });
      game.on('damage', ({ src, t }) => {
        const p = game.player;
        if (src === p && t !== p && (t.kind === 'hero' || t.kind === 'monster' || t.kind === 'tower' || t.kind === 'crystal')) this.lastTgt = { u: t, at: game.time };
        else if (t === p && src && src.kind === 'hero' && (!this.lastTgt || game.time - this.lastTgt.at > 1.5)) this.lastTgt = { u: src, at: game.time };
      });
      game.on('buy', ({ u }) => { if (u.isPlayer) { SR.Audio.play('buy'); this.renderShop(); } });
      game.on('attack', ({ u }) => { if (u.isPlayer) SR.Audio.play(u.range > 300 ? 'shoot' : 'swish', u); });
      game.on('hit', ({ u, t }) => { if (u.isPlayer || t.isPlayer) SR.Audio.play('hit', t); });
      game.on('gold', ({ u }) => { if (u.isPlayer) SR.Audio.play('gold'); });
      game.on('recall', ({ u }) => { if (u.isPlayer) SR.Audio.play('cast'); });
      game.on('heal', () => {});
      this.banner('欢迎来到星陨峡谷', '摧毁敌方水晶即可获胜', 'ally', true);
      game.later(11.5, () => this.banner('兵线已出发', '跟随小兵推进，注意补刀拿金币', 'ally'));
      game.later(75, () => this.banner('炽翼龙 · 岩甲巨像已在河道苏醒', '击败它们为全队赢得增益', 'ally'));
      this.renderShop();
    }

    bindHudButtons() {
      const g = this.g, pl = g.player;
      $('#btn-shop').onclick = () => { SR.Audio.play('click'); this.toggleShop(true); };
      $('#shop .close').onclick = () => this.toggleShop(false);
      $('#quick-buy').onclick = () => { const k = g.nextItem(pl); if (k && g.buy(pl, k)) this.flashEl($('#quick-buy')); };
      $('#btn-score').onclick = () => this.toggleScore();
      $('#score .close').onclick = () => this.toggleScore(false);
      $('#btn-pause').onclick = () => this.togglePause();
      $('#pause .resume').onclick = () => this.togglePause(false);
      $('#pause .quit').onclick = () => location.reload();
      const mb = $('#btn-mute'); const upd = () => (mb.textContent = this.settings.muted ? '🔇' : '🔊'); upd();
      mb.onclick = () => { this.settings.muted = !this.settings.muted; localStorage.setItem('sr.muted', this.settings.muted ? '1' : '0'); SR.Audio.setMuted(this.settings.muted); upd(); };
      $('#btn-full').onclick = () => { const d = document.documentElement; if (!document.fullscreenElement && d.requestFullscreen) d.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {}); else if (document.exitFullscreen) document.exitFullscreen(); };
      for (const b of document.querySelectorAll('.mode-btn')) b.onclick = () => { this.attackMode = b.dataset.m; for (const x of document.querySelectorAll('.mode-btn')) x.classList.toggle('on', x === b); };
    }

    // ===== input =====
    bindInput() {
      const g = this.g, pl = g.player;
      const joy = $('#joy'), knob = $('#joy .knob'), zone = $('#joy-zone');
      let joyId = null, base = null;
      const R = 60;
      zone.addEventListener('pointerdown', (e) => {
        if (joyId !== null) return; joyId = e.pointerId; zone.setPointerCapture(e.pointerId);
        base = { x: e.clientX, y: e.clientY }; joy.style.left = base.x + 'px'; joy.style.top = base.y + 'px'; joy.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)';
        e.preventDefault();
      });
      zone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== joyId) return;
        let dx = e.clientX - base.x, dy = e.clientY - base.y; const d = Math.hypot(dx, dy);
        if (d > R) { // drag the base along like modern mobile sticks
          base.x += (dx / d) * (d - R); base.y += (dy / d) * (d - R); joy.style.left = base.x + 'px'; joy.style.top = base.y + 'px'; dx = e.clientX - base.x; dy = e.clientY - base.y;
        }
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        const m = Math.hypot(dx, dy); this.touchMove = m > 8 ? { x: dx / R, y: dy / R } : { x: 0, y: 0 };
      });
      const end = (e) => { if (e.pointerId !== joyId) return; joyId = null; this.touchMove = { x: 0, y: 0 }; joy.classList.remove('on'); knob.style.transform = 'translate(-50%,-50%)'; };
      zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

      // attack
      const atk = $('#btn-attack');
      atk.addEventListener('pointerdown', (e) => { e.preventDefault(); this.touchAttack = true; atk.classList.add('press'); SR.Audio.init(); });
      const atkUp = () => { this.touchAttack = false; atk.classList.remove('press'); };
      atk.addEventListener('pointerup', atkUp); atk.addEventListener('pointercancel', atkUp); atk.addEventListener('pointerleave', atkUp);

      // skills (drag to aim)
      const cancel = $('#cancel-zone');
      this.skillBtns.forEach((b, i) => {
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault(); if (this.aim.active) return;
          const sk = SR.SKILLS[pl.key][i];
          if (pl.cds[i] > 0 || (i === 2 && pl.level < 4) || !g.alive(pl)) { b.classList.add('deny'); setTimeout(() => b.classList.remove('deny'), 200); return; }
          b.setPointerCapture(e.pointerId);
          const r = b.getBoundingClientRect();
          this.aim = { active: true, i, sk, src: 'touch', id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, off: { x: 0, y: 0 }, pt: null, cancel: false };
          if (sk.aim !== 'self') cancel.classList.add('show');
          b.classList.add('press'); this.updateTouchAim();
        });
        b.addEventListener('pointermove', (e) => {
          const a = this.aim; if (!a.active || a.id !== e.pointerId) return;
          a.off = { x: e.clientX - a.cx, y: e.clientY - a.cy };
          const cr = cancel.getBoundingClientRect();
          a.cancel = e.clientX > cr.left && e.clientX < cr.right && e.clientY > cr.top && e.clientY < cr.bottom;
          cancel.classList.toggle('hot', a.cancel);
          this.updateTouchAim();
        });
        const up = (e) => {
          const a = this.aim; if (!a.active || a.id !== e.pointerId) return;
          b.classList.remove('press'); cancel.classList.remove('show', 'hot');
          this.aim = { active: false };
          if (a.cancel || e.type === 'pointercancel') return;
          const tap = Math.hypot(a.off.x, a.off.y) < 18;
          this.cast(i, tap ? null : a.pt);
        };
        b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      });
      $('#sp-flash').addEventListener('pointerdown', (e) => { e.preventDefault(); const m = this.moveVec(); g.flash(pl, m.x || m.y ? m : null) || this.deny('#sp-flash'); });
      $('#sp-heal').addEventListener('pointerdown', (e) => { e.preventDefault(); g.healSpell(pl) ? SR.Audio.play('heal') : this.deny('#sp-heal'); });
      $('#btn-recall').addEventListener('pointerdown', (e) => { e.preventDefault(); g.startRecall(pl) || this.deny('#btn-recall'); });

      // keyboard + mouse
      const canvas = $('#game');
      window.addEventListener('mousemove', (e) => { this.mouse = { x: e.clientX, y: e.clientY }; if (this.aim.active && this.aim.src === 'key') this.updateMouseAim(); });
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      canvas.addEventListener('mousedown', (e) => { if (e.button === 2 && this.aim.active) { this.aim = { active: false }; } });
      window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        const k = e.key.toLowerCase(); this.keys[k] = true;
        if (['q', 'e', 'r'].includes(k)) {
          const i = 'qer'.indexOf(k); const sk = SR.SKILLS[pl.key][i];
          if (pl.cds[i] > 0 || (i === 2 && pl.level < 4)) { this.deny(`#sk${i}`); return; }
          if (sk.aim === 'self') { this.cast(i, null); return; }
          this.aim = { active: true, i, sk, src: 'key', pt: null }; this.updateMouseAim();
          this.skillBtns[i].classList.add('press');
        }
        if (k === 'f') { const m = this.moveVec(); const dir = m.x || m.y ? m : this.mouseDir(); g.flash(pl, dir); }
        if (k === 'g') g.healSpell(pl) && SR.Audio.play('heal');
        if (k === 'b') g.startRecall(pl);
        if (k === 'p') this.toggleShop();
        if (k === 'tab') { e.preventDefault(); this.toggleScore(true); }
        if (k === 'escape') { if ($('#shop').classList.contains('show')) this.toggleShop(false); else this.togglePause(); }
        if (k === ' ') e.preventDefault();
      });
      window.addEventListener('keyup', (e) => {
        const k = e.key.toLowerCase(); this.keys[k] = false;
        if (['q', 'e', 'r'].includes(k) && this.aim.active && this.aim.src === 'key' && this.aim.i === 'qer'.indexOf(k)) {
          const a = this.aim; this.aim = { active: false }; this.skillBtns[a.i].classList.remove('press');
          this.updateMouseAim.call(this, a); this.cast(a.i, a.pt);
        }
        if (k === 'tab') this.toggleScore(false);
      });
      window.addEventListener('blur', () => { this.keys = {}; });
    }
    mouseWorld() { const R = this.R; return { x: R.cam.x + (this.mouse.x - R.W / 2) / R.zoom, y: R.cam.y + (this.mouse.y - R.H / 2) / R.zoom }; }
    mouseDir() { const w = this.mouseWorld(), pl = this.g.player; return { x: w.x - pl.x, y: w.y - pl.y }; }
    updateMouseAim(a = this.aim) {
      if (!a.active && !a.sk) return; const pl = this.g.player, sk = a.sk, w = this.mouseWorld();
      const dx = w.x - pl.x, dy = w.y - pl.y, d = Math.hypot(dx, dy) || 1;
      const r = sk.aim === 'dir' ? sk.range : Math.min(d, sk.range);
      a.pt = { x: pl.x + (dx / d) * r, y: pl.y + (dy / d) * r };
    }
    updateTouchAim() {
      const a = this.aim, pl = this.g.player, sk = a.sk;
      const d = Math.hypot(a.off.x, a.off.y);
      if (d < 18) {
        // preview auto-aim target
        const t = this.g.autoTarget(pl, sk.range + 150, 'hero');
        a.pt = t ? { x: t.x, y: t.y } : { x: pl.x + Math.cos(pl.face) * sk.range, y: pl.y + Math.sin(pl.face) * sk.range };
        if (sk.aim === 'dir') { const dx = a.pt.x - pl.x, dy = a.pt.y - pl.y, l = Math.hypot(dx, dy) || 1; a.pt = { x: pl.x + (dx / l) * sk.range, y: pl.y + (dy / l) * sk.range }; }
        return;
      }
      const k = Math.min(1, d / 110);
      const r = sk.aim === 'dir' ? sk.range : sk.range * k;
      a.pt = { x: pl.x + (a.off.x / d) * r, y: pl.y + (a.off.y / d) * r };
    }
    cast(i, pt) {
      const g = this.g, pl = g.player;
      if (g.castSkill(pl, i, pt)) { this.skillBtns[i].classList.add('fire'); setTimeout(() => this.skillBtns[i].classList.remove('fire'), 300); }
      else this.deny(`#sk${i}`);
    }
    deny(sel) { const b = $(sel); if (!b) return; b.classList.add('deny'); setTimeout(() => b.classList.remove('deny'), 220); }
    flashEl(b) { b.classList.add('fire'); setTimeout(() => b.classList.remove('fire'), 300); }
    moveVec() {
      const k = this.keys; let x = 0, y = 0;
      if (k.w || k.arrowup) y -= 1; if (k.s || k.arrowdown) y += 1; if (k.a || k.arrowleft) x -= 1; if (k.d || k.arrowright) x += 1;
      if (x || y) { const l = Math.hypot(x, y); return { x: x / l, y: y / l }; }
      return this.touchMove || { x: 0, y: 0 };
    }
    pollInput() {
      const m = this.moveVec();
      this.input.move = m; this.input.attack = !!(this.touchAttack || this.keys[' '] || this.keys.j); this.input.attackMode = this.attackMode || 'auto';
      if (this.aim.active && this.aim.src === 'key') this.updateMouseAim();
      if (this.aim.active && this.aim.src === 'touch') this.updateTouchAim();
      this.g.input = this.input;
    }

    // ===== per-frame HUD =====
    frame() {
      const g = this.g, pl = g.player;
      const t = (this.hudT = (this.hudT || 0) + 1);
      this.R.drawMinimap(this.miniCtx, this.miniCtx.canvas.width);
      if (t % 3) return; // DOM work at 20 Hz
      $('#score-blue').textContent = g.kills[pl.team]; $('#score-red').textContent = g.kills[1 - pl.team];
      $('#timer').textContent = fmtT(g.time);
      $('#kda').textContent = `${pl.kda[0]} / ${pl.kda[1]} / ${pl.kda[2]}`;
      $('#gold').textContent = Math.floor(pl.gold);
      $('#cs').textContent = pl.cs;
      // skills
      for (let i = 0; i < 3; i++) {
        const b = this.skillBtns[i]; const cd = pl.cds[i]; const sk = SR.SKILLS[pl.key][i]; const full = sk.cd * (1 - pl.cdr);
        const locked = i === 2 && pl.level < 4;
        b.classList.toggle('locked', locked);
        b.classList.toggle('cooling', cd > 0);
        b.style.setProperty('--cd', cd > 0 ? (cd / full) * 360 + 'deg' : '0deg');
        b.querySelector('.cd-num').textContent = cd > 0 ? (cd > 1 ? Math.ceil(cd) : cd.toFixed(1)) : '';        if (b._wasCd && cd <= 0 && !locked) { b.classList.remove('ready'); void b.offsetWidth; b.classList.add('ready'); clearTimeout(b._rt); b._rt = setTimeout(() => b.classList.remove('ready'), 700); }
        b._wasCd = cd > 0;
      }
      this.updateTarget();
      for (const [id, k, full] of [['#sp-flash', 'flash', 90], ['#sp-heal', 'heal', 75]]) {
        const b = $(id), cd = pl.spellCd[k]; b.classList.toggle('cooling', cd > 0); b.style.setProperty('--cd', cd > 0 ? (cd / full) * 360 + 'deg' : '0deg'); b.querySelector('.cd-num').textContent = cd > 0 ? Math.ceil(cd) : '';
      }
      // hp/xp panel
      $('#me-hp i').style.width = (pl.hp / pl.maxHp) * 100 + '%';
      $('#me-hp span').textContent = `${Math.ceil(pl.hp)} / ${pl.maxHp}`;
      $('#me-xp i').style.width = (pl.level >= SR.MAX_LEVEL ? 100 : (pl.xp / SR.xpForLevel(pl.level)) * 100) + '%';
      $('#me-lv').textContent = pl.level;
      const buffs = []; if (g.hasEff(pl, 'buffRed')) buffs.push('<span class="bf red">炎</span>'); if (g.hasEff(pl, 'buffBlue')) buffs.push('<span class="bf blue">灵</span>'); if (g.teamBuff[pl.team].dragon > g.time) buffs.push('<span class="bf gold">龙</span>');
      $('#me-buffs').innerHTML = buffs.join('');
      // quick buy
      const k = g.nextItem(pl); const qb = $('#quick-buy');
      if (k && pl.items.length < SR.MAX_ITEMS + 1) { const it = SR.ITEMS[k]; const can = pl.gold >= it.price; if (qb.dataset.k !== k) { qb.dataset.k = k; qb.innerHTML = `${itemIcon(k)}<span class="qb-p">${it.price}</span>`; } qb.classList.toggle('can', can); qb.style.display = ''; }
      else qb.style.display = 'none';
      // death
      const dead = !g.alive(pl);
      document.body.classList.toggle('dead', dead);
      if (dead) $('#respawn').textContent = Math.ceil(pl.respawnT);
      if (this.scoreOpen) this.renderScore();
    }

    // ===== shop =====
    toggleShop(v) { const s = $('#shop'); const on = v === undefined ? !s.classList.contains('show') : v; s.classList.toggle('show', on); if (on) this.renderShop(); }
    renderShop() {
      const g = this.g; if (!g) return; const pl = g.player;
      $('#shop-gold').textContent = Math.floor(pl.gold);
      const owned = $('#shop-owned'); owned.innerHTML = '';
      for (let i = 0; i < SR.MAX_ITEMS; i++) {
        const k = pl.items[i]; const slot = el('button', 'slot'); slot.type = 'button';
        if (k) { slot.innerHTML = itemIcon(k); slot.title = `出售 ${SR.ITEMS[k].name}（返还 60%）`; slot.onclick = () => { g.sell(pl, k); this.renderShop(); }; }
        owned.appendChild(slot);
      }
      const list = $('#shop-list'); list.innerHTML = '';
      const rec = pl.d.build;
      const keys = [...rec, ...Object.keys(SR.ITEMS).filter((k) => !rec.includes(k))];
      for (const k of keys) {
        const it = SR.ITEMS[k]; const has = pl.items.includes(k);
        const b = el('button', 'shop-item' + (has ? ' has' : '') + (pl.gold >= it.price ? ' can' : '') + (rec.includes(k) ? ' rec' : ''));
        b.type = 'button';
        b.innerHTML = `${itemIcon(k)}<div><b>${it.name}</b><small>${it.desc}</small></div><span class="price">${has ? '已拥有' : it.price}</span>${rec.includes(k) ? '<i class="rec-tag">推荐</i>' : ''}`;
        b.onclick = () => { if (!has && g.buy(pl, k)) this.renderShop(); else if (!has) { b.classList.add('deny'); setTimeout(() => b.classList.remove('deny'), 250); } };
        list.appendChild(b);
      }
    }
    // ===== scoreboard =====
    toggleScore(v) { const s = $('#score'); const on = v === undefined ? !s.classList.contains('show') : v; s.classList.toggle('show', on); this.scoreOpen = on; if (on) this.renderScore(); }
    renderScore() {
      const g = this.g, pl = g.player;
      for (const team of [0, 1]) {
        const box = $(team === pl.team ? '#sc-ally' : '#sc-enemy'); box.innerHTML = '';
        for (const h of g.heroes.filter((x) => x.team === team)) {
          const row = el('div', 'sc-row' + (h.isPlayer ? ' me' : '') + (g.alive(h) ? '' : ' dead'));
          row.appendChild(avatar(h.key, h.team, 20));
          row.appendChild(el('div', 'sc-n', `<b>${h.d.name}</b><small>${h.pname} · Lv${h.level}</small>`));
          row.appendChild(el('div', 'sc-kda', `${h.kda[0]}/${h.kda[1]}/${h.kda[2]}`));
          row.appendChild(el('div', 'sc-items', h.items.map(itemIcon).join('')));
          row.appendChild(el('div', 'sc-g', `${Math.floor(h.totalGold)}`));
          box.appendChild(row);
        }
      }
      $('#sc-towers').textContent = `防御塔 ${g.towersDown[1 - pl.team]} : ${g.towersDown[pl.team]}`;
    }
    updateTarget() {
      const g = this.g, pl = g.player, box = $('#tgt'); if (!box) return;
      let u = pl.attackTarget && g.alive(pl.attackTarget) && pl.attackTarget.kind !== 'minion' ? pl.attackTarget : null;
      if (!u && this.lastTgt && g.time - this.lastTgt.at < 4 && g.alive(this.lastTgt.u)) u = this.lastTgt.u;
      if (u && u.kind === 'hero' && !g.visibleTo(u, pl.team)) u = null;
      box.classList.toggle('show', !!u);
      if (!u) return;
      box.classList.toggle('enemy', u.team !== pl.team);
      if (box._u !== u) {
        box._u = u;
        const av = box.querySelector('.tg-av'); av.innerHTML = '';
        if (u.kind === 'hero') av.appendChild(avatar(u.key, u.team, 28));
        else av.textContent = u.kind === 'tower' ? '塔' : u.kind === 'crystal' ? '晶' : '兽';
        av.classList.toggle('txt', u.kind !== 'hero');
      }
      const name = u.kind === 'hero' ? `${u.d.name} <small>Lv.${u.level}</small>` : u.kind === 'tower' ? `防御塔 <small>${u.tier} 级</small>` : u.kind === 'crystal' ? '水晶' : (u.name || '野怪');
      const nm = box.querySelector('.tg-name'); if (nm._v !== name) { nm.innerHTML = name; nm._v = name; }
      box.querySelector('.tg-hp i').style.width = Math.max(0, (u.hp / u.maxHp) * 100) + '%';
      box.querySelector('.tg-hp span').textContent = `${Math.ceil(u.hp)} / ${u.maxHp}`;
    }
    togglePause(v) { const p = $('#pause'); const on = v === undefined ? !p.classList.contains('show') : v; p.classList.toggle('show', on); this.paused = on; }

    // ===== announcements =====
    banner(text, sub, side = 'ally', big) {
      const box = $('#banner');
      const b = el('div', `bn ${side}${big ? ' big' : ''}`, `<div class="bn-t">${text}</div>${sub ? `<div class="bn-s">${sub}</div>` : ''}`);
      box.appendChild(b); while (box.children.length > 2) box.firstChild.remove();
      setTimeout(() => b.classList.add('out'), 2600); setTimeout(() => b.remove(), 3200);
      SR.Audio.play('announce');
    }
    killBanner(k, v, text) {
      const box = $('#banner'); const side = k.team === this.g.player.team ? 'ally' : 'enemy';
      const b = el('div', `bn kill ${side}`);
      b.appendChild(avatar(k.key, k.team, 28)); b.appendChild(el('div', 'bn-t', text)); b.appendChild(avatar(v.key, v.team, 28));
      box.appendChild(b); while (box.children.length > 2) box.firstChild.remove();
      setTimeout(() => b.classList.add('out'), 2400); setTimeout(() => b.remove(), 3000);
    }
    feed(k, v) {
      const f = $('#feed'); const row = el('div', 'fd ' + (k && k.team === this.g.player.team ? 'ally' : 'enemy'));
      if (k) row.appendChild(avatar(k.key, k.team, 16)); else row.appendChild(el('span', 'fd-x', '⚔'));
      row.appendChild(el('span', 'fd-sw', '⟶')); row.appendChild(avatar(v.key, v.team, 16));
      f.prepend(row); while (f.children.length > 4) f.lastChild.remove();
      setTimeout(() => row.classList.add('out'), 6000); setTimeout(() => row.remove(), 6600);
    }
    onHeroKill({ killer, victim, firstBlood }) {
      const g = this.g, pl = g.player;
      this.feed(killer, victim);
      if (victim === pl) SR.Audio.play('death');
      if (!killer) return;
      if (killer.team === pl.team) SR.Audio.play('kill');
      const multi = ['', '', '双杀', '三杀', '四杀', '五杀'][Math.min(5, killer.multi)];
      const spree = killer.streak >= 3 ? ['', '', '', '锋芒毕露', '所向披靡', '无人可挡', '星陨降世'][Math.min(6, killer.streak)] : '';
      if (firstBlood) this.killBanner(killer, victim, '首杀');
      else if (multi) this.killBanner(killer, victim, multi);
      else if (spree) this.killBanner(killer, victim, spree);
      else if (killer === pl || victim === pl || killer.team === pl.team) this.killBanner(killer, victim, '击败');
      else this.killBanner(killer, victim, '击败');
      if (killer.multi >= 5) this.banner('五杀！', `${killer.d.name} 一人击败了整支队伍`, killer.team === pl.team ? 'ally' : 'enemy', true);
    }
    onTower({ t, team }) {
      const ally = t.team === this.g.player.team;
      this.banner(ally ? '我方防御塔被摧毁' : '摧毁了一座敌方防御塔', ally ? '守住剩下的塔！' : '全队获得 160 金币', ally ? 'enemy' : 'ally');
    }
    gameOver(winner) {
      const g = this.g, pl = g.player, win = winner === pl.team;
      SR.Audio.play(win ? 'victory' : 'defeat');
      const r = $('#result'); r.className = 'screen show ' + (win ? 'win' : 'lose');
      $('#res-title').textContent = win ? '胜利' : '失败';
      $('#res-sub').textContent = `${fmtT(g.time)} · 击杀 ${g.kills[pl.team]} : ${g.kills[1 - pl.team]}`;
      // MVP by score
      const score = (h) => h.kda[0] * 3 + h.kda[2] * 1.5 - h.kda[1] * 1.2 + h.dmgDealt / 4000 + h.totalGold / 1500;
      const mvp = g.heroes.slice().sort((a, b) => score(b) - score(a))[0];
      const tbl = $('#res-table'); tbl.innerHTML = '';
      for (const team of [pl.team, 1 - pl.team]) {
        const col = el('div', 'res-col ' + (team === pl.team ? 'ally' : 'enemy'), `<h3>${team === pl.team ? '我方' : '敌方'}</h3>`);
        for (const h of g.heroes.filter((x) => x.team === team).sort((a, b) => score(b) - score(a))) {
          const row = el('div', 'res-row' + (h.isPlayer ? ' me' : ''));
          row.appendChild(avatar(h.key, h.team, 22));
          row.appendChild(el('div', 'rr-n', `<b>${h.d.name}${h === mvp ? '<em>MVP</em>' : ''}</b><small>${h.pname}</small>`));
          row.appendChild(el('div', 'rr-k', `${h.kda[0]}/${h.kda[1]}/${h.kda[2]}`));
          row.appendChild(el('div', 'rr-d', `输出 ${Math.round(h.dmgDealt / 1000)}k`));
          row.appendChild(el('div', 'rr-g', `${Math.floor(h.totalGold)}`));
          col.appendChild(row);
        }
        tbl.appendChild(col);
      }
      $('#btn-again').onclick = () => location.reload();
      document.body.classList.remove('dead');
      SR.Audio.stopMusic();
    }
  }
  SR.UI = UI;
})(window.SR);
