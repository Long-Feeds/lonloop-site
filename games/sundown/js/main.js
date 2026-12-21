// 落日狂飙 SUNDOWN RUSH — 入口：渲染循环、相机、菜单、存档
import * as THREE from '../vendor/three.module.min.js';
import { buildWorld, HALF } from './world.js';
import { createEnv } from './env.js';
import { CARS, buildCar, trafficLightMat } from './cars.js';
import { Vehicle } from './physics.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createTraffic } from './traffic.js';
import { createEvents, routeAt } from './events.js';
import { createSkills } from './skills.js';
import { createHUD, fmtTime } from './hud.js';
import { clamp, wrapAngle } from './noise.js';

const $ = (id) => document.getElementById(id);
const speedFx = document.getElementById('speedfx');
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const params = new URLSearchParams(location.search);
const isMobile = matchMedia('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad/.test(navigator.userAgent);
const quality = params.get('q') || (isMobile ? 'low' : 'high');
const timeScale = Math.max(1, Math.min(16, Number(params.get('speed')) || 1));
const AUTOPLAY = params.has('autoplay');
if (isMobile) document.body.classList.add('touch');
if (params.has('nohud')) document.body.classList.add('nohud');

// ---------- save ----------
const SAVE_KEY = 'sundown-save-v1';
const save = Object.assign({ credits: 15000, owned: ['lark'], car: 'lark', best: {}, pr: {}, music: true }, (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch (_) { return {}; } })());
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (_) { /* private mode */ } };
if (params.get('car') && CARS[params.get('car')]) { save.car = params.get('car'); if (!save.owned.includes(save.car)) save.owned.push(save.car); }

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 1.75));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
if (quality !== 'low') { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.4, 12000);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const G = { state: 'loading', save, scene, camera, renderer };
window.SD = { game: G };

async function boot() {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const t0 = performance.now();
  const world = buildWorld(scene, quality);
  G.world = world;
  G.buildMs = Math.round(performance.now() - t0);
  const env = createEnv(scene, renderer, quality);
  if (params.get('tod')) env.tod = Number(params.get('tod'));
  G.env = env;
  const input = createInput(); G.input = input;
  input.bindTouch($('touch'));
  const audio = createAudio(); audio.musicOn = save.music; G.audio = audio;
  const hud = createHUD(world); G.hud = hud;

  // ---------- player ----------
  let spec = CARS[save.car] || CARS.lark;
  let mesh = buildCar(spec);
  scene.add(mesh);
  const player = new Vehicle(spec, world);
  G.player = player;
  const head = new THREE.SpotLight(0xfff0d0, 0, 110, 0.55, 0.5, 1.2);
  const headTarget = new THREE.Object3D();
  function attachLights(m) {
    head.position.set(0, 0.9, 2.2); headTarget.position.set(0, 0, 20);
    m.add(head); m.add(headTarget); head.target = headTarget;
    // nitro flames
    const fm = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const flames = new THREE.Group();
    for (const sx of [-0.4, 0.4]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.1, 8).rotateX(-Math.PI / 2), fm); f.position.set(sx, 0.38 + (m.userData.spec?.ride || 0), -(m.userData.L / 2) - 0.6); flames.add(f); }
    flames.visible = false; m.add(flames); m.userData.flames = flames;
  }
  mesh.userData.L = spec.L; attachLights(mesh);
  function switchCar(key) {
    const x = player.x, z = player.z, h = player.heading;
    scene.remove(mesh);
    spec = CARS[key]; save.car = key; persist();
    mesh = buildCar(spec); mesh.userData.L = spec.L; attachLights(mesh); scene.add(mesh);
    player.spec = spec;
    player.place(x, z, h, 0);
    $('t-car').textContent = spec.name;
  }
  function spawnAtHub() {
    const r = world.roads[5];
    const i = 58;
    player.place(r.x[i] + r.dz[i] * 3.5, r.z[i] - r.dx[i] * 3.5, Math.atan2(-r.dx[i], -r.dz[i]), 0);
  }
  spawnAtHub();

  // ---------- systems ----------
  const traffic = createTraffic(scene, world, G, quality); G.traffic = traffic;
  traffic.init(player.x, player.z);
  const skills = createSkills(G); G.skills = skills;
  const events = createEvents(scene, world, G); G.events = events;

  // smoke particles
  const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const smoke = [];
  for (let i = 0; i < 70; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; scene.add(s); smoke.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0 }); }
  let smokeI = 0;
  function puff(x, y, z, color, size, life) {
    const p = smoke[smokeI++ % smoke.length];
    p.s.position.set(x, y, z); p.s.material.color.setHex(color); p.s.visible = true; p.life = 0; p.max = life; p.size = size;
    p.vx = (Math.random() - 0.5) * 1.5; p.vy = 0.8 + Math.random(); p.vz = (Math.random() - 0.5) * 1.5;
  }

  // ---------- game callbacks ----------
  let shake = 0;
  Object.assign(G, {
    toast: hud.toast,
    onSkill(name, pts) { audio.sfx('skill'); player.nitro = Math.min(1, player.nitro + pts / 3500); },
    onChainLost(pts) { hud.toast(`撞车了，技巧链中断（失去 ${fmt(pts)} 分）`, 'bad'); },
    onBank(pts) {
      const c = Math.max(10, Math.round(pts / 6));
      save.credits += c; persist();
      hud.toast(`技巧入账 <b>+${fmt(c)}</b> 金币（${fmt(pts)} 分）`, 'good'); audio.sfx('bank');
    },
    onNearMiss() { skills.add('险过', 350); },
    onCarHit(impact, kind) {
      if (impact > 6) { skills.crash(); audio.sfx('crash', Math.min(1, impact / 22)); shake = Math.min(1, impact / 25); }
      if (kind === 'traffic' && impact > 8 && traffic.wanted.stars === 0) {
        const near = traffic.units.some((u) => u.mode === 'patrol' && Math.hypot(u.x - player.x, u.z - player.z) < 90);
        if (near) traffic.addStar('crash');
      }
    },
    onWanted(stars, reason) {
      const why = { speed: '超速被巡逻警车发现', ram: '撞了警车', crash: '在警察面前撞车', escalate: '追捕升级' }[reason] || '';
      hud.big(stars === 1 ? '被警察盯上了！' : `通缉 ${stars} 星`, 'red');
      if (why) hud.toast(`${why} · 通缉 ${'★'.repeat(stars)}`, 'bad');
      audio.sfx('wanted');
    },
    onEscape(stars) {
      const c = 400 * stars; save.credits += c; persist();
      hud.big('成功甩掉警察', 'blue'); hud.toast(`脱逃奖励 <b>+${fmt(c)}</b> 金币`, 'good'); audio.sfx('bank');
    },
    onBusted() {
      const fine = Math.min(save.credits, Math.max(500, Math.round(save.credits * 0.08 / 100) * 100));
      save.credits -= fine; persist();
      hud.big('被捕！', 'red'); hud.toast(`罚款 <b>-${fmt(fine)}</b> 金币`, 'bad'); audio.sfx('lose');
      skills.crash();
      if (events.active && events.active.chase) events.finishChase(false);
    },
    onSpeedTrap(t, kmh) { prResult(t.id, t.name, kmh, [140, 190, 240], 'km/h', 'blue'); audio.sfx('trap'); },
    onDangerSign(s, d) { prResult(s.id, s.name, d, [30, 55, 85], '米', ''); },
    onDriftZone(z, score) { prResult(z.id, z.name, score, [2500, 6000, 12000], '分', 'purple'); },
    onRaceFinish(res) {
      save.credits += res.reward;
      const b = save.best[res.def.id];
      const isBest = !b || res.place < b.place || (res.place === b.place && res.time < b.time);
      if (isBest) save.best[res.def.id] = { place: res.place, time: res.time };
      persist();
      audio.sfx(res.place <= 3 ? 'win' : 'lose');
      const medal = ['🥇 冠军', '🥈 第二名', '🥉 第三名', '第四名'][res.place - 1];
      $('res-title').textContent = `${res.def.name} · ${medal}`;
      $('res-body').innerHTML = `<table class="res-table">${res.rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>${r.name}</td><td>${r.car}</td><td>${fmtTime(r.time)}</td></tr>`).join('')}</table>
        <div class="res-reward">奖金 +${fmt(res.reward)} 金币${isBest ? ' · 新纪录' : ''}</div>`;
      lastEvent = res.def;
      openModal('result');
    },
    onChaseFinish(win, reward) {
      save.credits += reward; persist();
      if (win) { const b = save.best.chase; save.best.chase = { place: 1, time: 60, wins: ((b && b.wins) || 0) + 1 }; persist(); }
      audio.sfx(win ? 'win' : 'lose');
      $('res-title').textContent = win ? '警网突围 · 成功' : '警网突围 · 失败';
      $('res-body').innerHTML = win ? `<p>坚持了 60 秒，警察放弃了追捕。</p><div class="res-reward">奖金 +${fmt(reward)} 金币</div>` : '<p>被警察围住了。换条路线、多用氮气，再来一次？</p>';
      lastEvent = events.defs.find((d) => d.id === 'chase');
      openModal('result');
    },
    onEventEnd() {},
  });
  function prResult(id, name, val, th, unit, cls) {
    const stars = th.filter((t) => val >= t).length;
    const prev = save.pr[id] || 0;
    const prevStars = th.filter((t) => prev >= t).length;
    let extra = '';
    if (val > prev) { save.pr[id] = val; extra = prev ? ' · 新纪录' : ''; }
    if (stars > prevStars) { const c = (stars - prevStars) * 500; save.credits += c; extra += ` · +${c} 金币`; audio.sfx('bank'); }
    persist();
    hud.toast(`${name} <b>${fmt(val)} ${unit}</b> ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${extra}`, cls);
  }
  player.onEvent = (type, d) => {
    if (type === 'crash') { if (d.impact > 7) { skills.crash(); audio.sfx('crash', Math.min(1, d.impact / 22)); shake = Math.min(1, d.impact / 25); } }
    else if (type === 'smash') { skills.add('破坏', 80 * d.n); audio.sfx('smash'); }
    else if (type === 'takeoff') { events.onTakeoff(player, d.ramp); }
    else if (type === 'land') {
      if (d.air > 0.55) skills.add(d.air > 1.4 ? '超远飞跃' : '飞跃', d.air * 650);
      audio.sfx('land', Math.min(1, -d.fall / 15));
      events.onLand(player);
      if (d.fall < -12) shake = 0.4;
    }
  };

  // ---------- UI wiring ----------
  let lastEvent = null;
  const modals = ['pause', 'events', 'garage', 'mapm', 'result', 'help'];
  function openModal(id) {
    modals.forEach((m) => $(m).classList.toggle('show', m === id));
    if (id === 'garage') renderGarage();
    if (id === 'events') renderEvents();
    if (id === 'mapm') renderMap();
    if (id === 'pause') { $('btn-quit-event').style.display = events.active ? '' : 'none'; $('btn-music').textContent = `电台：${audio.musicOn ? '开' : '关'}`; }
    if (G.state === 'play') G.state = 'pause';
  }
  function closeModals() {
    modals.forEach((m) => $(m).classList.remove('show'));
    if (G.state === 'pause') G.state = 'play';
  }
  document.querySelectorAll('.modal .close').forEach((b) => b.addEventListener('click', () => { if (G.state === 'title' || G.state === 'pause' && G.fromTitle) { modals.forEach((m) => $(m).classList.remove('show')); } else closeModals(); }));
  $('pause').addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]'); if (!a) return;
    const act = a.dataset.act;
    if (act === 'resume') closeModals();
    else if (act === 'events') openModal('events');
    else if (act === 'garage') openModal('garage');
    else if (act === 'map') openModal('mapm');
    else if (act === 'help') openModal('help');
    else if (act === 'music') { audio.setMusic(!audio.musicOn); save.music = audio.musicOn; persist(); a.textContent = `电台：${audio.musicOn ? '开' : '关'}`; }
    else if (act === 'quit-event') { events.end(); closeModals(); }
    else if (act === 'title') { events.end(true); closeModals(); toTitle(); }
  });
  $('btn-pause').addEventListener('click', () => openModal('pause'));
  $('btn-map').addEventListener('click', () => openModal('mapm'));
  $('btn-enter').addEventListener('click', () => tryStartMarker());
  $('res-again').addEventListener('click', () => { closeModals(); if (lastEvent) startEvent(lastEvent); });
  $('res-ok').addEventListener('click', () => closeModals());

  function startEvent(def) {
    closeModals();
    skills.crash();
    events.start(def, player);
    camYaw = player.heading;
    G.state = 'play';
    hud.big(def.name);
  }
  function tryStartMarker() { if (events.nearMarker && !events.active) startEvent(events.nearMarker); }
  function teleport(x, z, h) { events.end(true); player.place(x, z, h, 0); camYaw = h; traffic.clearAll(x, z); closeModals(); }

  function renderEvents() {
    $('event-list').innerHTML = events.defs.map((d) => {
      const b = save.best[d.id];
      const best = b ? (d.chase ? `成功 ${b.wins || 1} 次` : `最好成绩：第 ${b.place} 名 · ${fmtTime(b.time)}`) : '还没参加过';
      return `<div class="ev-card" style="--c:#${d.color.toString(16).padStart(6, '0')}"><h3>${d.name}<small>${d.type}</small></h3><p>${d.desc}</p><div class="best">${best}</div>
        <div style="display:flex;gap:8px"><button class="btn primary sm" data-go="${d.id}" type="button">立即开始</button><button class="btn ghost sm" data-tp="${d.id}" type="button">开到起点</button></div></div>`;
    }).join('');
    const pr = [];
    for (const t of events.traps) pr.push({ id: t.id, name: t.name, kind: '测速区', v: save.pr[t.id], unit: 'km/h', th: [140, 190, 240], c: '#3ad7ff', x: t.x, z: t.z, h: Math.atan2(t.dx, t.dz), back: 250 });
    for (const s of events.signs) pr.push({ id: s.id, name: s.name, kind: '危险标志', v: save.pr[s.id], unit: '米', th: [30, 55, 85], c: '#ffc21a', x: s.ramp.x, z: s.ramp.z, h: Math.atan2(s.ramp.dx, s.ramp.dz), back: 220 });
    for (const z of events.zones) pr.push({ id: z.id, name: z.name, kind: '漂移区', v: save.pr[z.id], unit: '分', th: [2500, 6000, 12000], c: '#b57bff', x: z.road.x[z.i0], z: z.road.z[z.i0], h: Math.atan2(z.road.dx[z.i0], z.road.dz[z.i0]), back: 60 });
    G._pr = pr;
    $('pr-list').innerHTML = pr.map((p, k) => {
      const st = p.v ? p.th.filter((t) => p.v >= t).length : 0;
      return `<div class="ev-card" style="--c:${p.c}"><h3>${p.name}<small>${p.kind}</small></h3><div class="best">${p.v ? `${fmt(p.v)} ${p.unit} ` : '暂无记录 '}${'★'.repeat(st)}${'☆'.repeat(3 - st)}</div><p>三星门槛：${p.th.map((t) => fmt(t)).join(' / ')} ${p.unit}</p><button class="btn ghost sm" data-pr="${k}" type="button">开过去</button></div>`;
    }).join('');
  }
  $('events').addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]'), tp = e.target.closest('[data-tp]'), pr = e.target.closest('[data-pr]');
    if (go) { const d = events.defs.find((x) => x.id === go.dataset.go); if (G.fromTitle) enterPlay(); startEvent(d); }
    if (tp) { const d = events.defs.find((x) => x.id === tp.dataset.tp); if (G.fromTitle) enterPlay(); teleport(d.start.x - Math.sin(d.start.h) * 30, d.start.z - Math.cos(d.start.h) * 30, d.start.h); }
    if (pr) {
      const p = G._pr[+pr.dataset.pr]; if (G.fromTitle) enterPlay();
      const q = world.roadQuery(p.x - Math.sin(p.h) * p.back, p.z - Math.cos(p.h) * p.back, 3);
      if (q) { const sx = q.road.x[q.i] - q.dz * 3.5 * Math.sign(q.dx * Math.sin(p.h) + q.dz * Math.cos(p.h) || 1), sz = q.road.z[q.i] + q.dx * 3.5 * Math.sign(q.dx * Math.sin(p.h) + q.dz * Math.cos(p.h) || 1); teleport(sx, sz, Math.atan2(p.x - sx, p.z - sz)); }
      else teleport(p.x - Math.sin(p.h) * 60, p.z - Math.cos(p.h) * 60, p.h);
    }
  });

  function renderGarage() {
    $('g-credits').textContent = fmt(save.credits);
    const bar = (v) => `<div class="bar"><i style="width:${Math.round(clamp(v, 0.05, 1) * 100)}%"></i></div>`;
    $('car-list').innerHTML = Object.values(CARS).map((c) => {
      const owned = save.owned.includes(c.key), cur = save.car === c.key;
      const btn = cur ? '<button class="btn ghost sm" disabled type="button">正在驾驶</button>' : owned ? `<button class="btn primary sm" data-use="${c.key}" type="button">开这辆</button>` : `<button class="btn primary sm" data-buy="${c.key}" type="button" ${save.credits < c.price ? 'disabled' : ''}>购买 ${fmt(c.price)}</button>`;
      return `<div class="car-card ${cur ? 'cur' : ''}"><div class="sw" style="background:#${c.color.toString(16).padStart(6, '0')}"></div><h3>${c.name}<small>${c.en} · ${c.type}</small></h3><p>${c.desc}</p>
        <div class="stat">极速${bar(c.top / 82)}</div><div class="stat">加速${bar(c.accel / 15)}</div><div class="stat">操控${bar((c.grip / 11.5 + c.turn / 2) / 2)}</div><div class="stat">越野${bar(c.offroad)}</div>
        <div style="font-size:12px;color:#c9b8c8">极速约 ${Math.round(c.top * 3.6 * 1.0)} km/h</div>${btn}</div>`;
    }).join('');
  }
  $('garage').addEventListener('click', (e) => {
    const u = e.target.closest('[data-use]'), b = e.target.closest('[data-buy]');
    if (b) { const c = CARS[b.dataset.buy]; if (save.credits >= c.price) { save.credits -= c.price; save.owned.push(c.key); switchCar(c.key); audio.sfx('bank'); hud.toast(`买下了 <b>${c.name}</b>`, 'good'); renderGarage(); } }
    if (u) { switchCar(u.dataset.use); renderGarage(); }
  });

  // big map
  const bigmap = $('bigmap');
  function renderMap() {
    const S = 660, dpr = Math.min(2, devicePixelRatio || 1);
    bigmap.width = bigmap.height = S * dpr;
    const g = bigmap.getContext('2d');
    g.drawImage(world.mapCanvas, 0, 0, S * dpr, S * dpr);
    const k = (S * dpr) / (HALF * 2), P = (x) => (x + HALF) * k;
    const dot = (x, z, c, r) => { g.fillStyle = c; g.beginPath(); g.arc(P(x), P(z), r * dpr, 0, 7); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 1.5 * dpr; g.stroke(); };
    for (const t of events.traps) dot(t.x, t.z, '#3ad7ff', 5);
    for (const s of events.signs) dot(s.ramp.x, s.ramp.z, '#ffc21a', 5);
    for (const z of events.zones) dot(z.road.x[z.i0], z.road.z[z.i0], '#b57bff', 5);
    g.font = `700 ${12 * dpr}px system-ui`; g.textAlign = 'center';
    for (const m of events.markers) { const d = m.def; dot(d.start.x, d.start.z, '#' + d.color.toString(16).padStart(6, '0'), 9); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3 * dpr; g.strokeText(d.name, P(d.start.x), P(d.start.z) - 14 * dpr); g.fillText(d.name, P(d.start.x), P(d.start.z) - 14 * dpr); }
    g.save(); g.translate(P(player.x), P(player.z)); g.rotate(Math.PI - player.heading);
    g.fillStyle = '#fff'; g.strokeStyle = '#ff6a3d'; g.lineWidth = 2 * dpr;
    g.beginPath(); g.moveTo(0, -11 * dpr); g.lineTo(7 * dpr, 8 * dpr); g.lineTo(0, 4 * dpr); g.lineTo(-7 * dpr, 8 * dpr); g.closePath(); g.fill(); g.stroke(); g.restore();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `600 ${13 * dpr}px system-ui`;
    const label = (t, x, z) => { g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3 * dpr; g.strokeText(t, P(x), P(z)); g.fillText(t, P(x), P(z)); };
    label('港湾镇', 300, 330); label('雪松岭', -60, -640); label('盐滩', -470, 470); label('落日嘉年华', 330, 600);
  }
  bigmap.addEventListener('click', (e) => {
    const r = bigmap.getBoundingClientRect();
    const wx = ((e.clientX - r.left) / r.width) * HALF * 2 - HALF, wz = ((e.clientY - r.top) / r.height) * HALF * 2 - HALF;
    for (const m of events.markers) { const d = m.def; if (Math.hypot(d.start.x - wx, d.start.z - wz) < 60) { if (G.fromTitle) enterPlay(); teleport(d.start.x - Math.sin(d.start.h) * 30, d.start.z - Math.cos(d.start.h) * 30, d.start.h); return; } }
  });

  // title
  function toTitle() {
    G.state = 'title'; G.fromTitle = true;
    $('title').classList.add('show'); $('hud').classList.remove('show');
    $('t-car').textContent = spec.name; $('t-credits').textContent = fmt(save.credits);
  }
  function enterPlay() {
    audio.unlock();
    G.fromTitle = false;
    $('title').classList.remove('show'); $('hud').classList.add('show');
    modals.forEach((m) => $(m).classList.remove('show'));
    G.state = 'play';
    camPos.set(player.x - Math.sin(player.heading) * 8, player.y + 4, player.z - Math.cos(player.heading) * 8);
    camYaw = player.heading;
  }
  $('btn-start').addEventListener('click', enterPlay);
  $('btn-garage-t').addEventListener('click', () => { audio.unlock(); modals.forEach((m) => $(m).classList.toggle('show', m === 'garage')); renderGarage(); });
  $('btn-help-t').addEventListener('click', () => { modals.forEach((m) => $(m).classList.toggle('show', m === 'help')); });
  addEventListener('pointerdown', () => audio.unlock(), { once: false });
  addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') openModal('pause'); });

  // ---------- autopilot (test hook / attract mode) ----------
  const ap = { stuck: 0, rev: 0, sgn: 1 };
  function autopilot(dt) {
    const P = player, A = events.active;
    let tx, tz, vt;
    if (A && A.route) {
      const o = routeAt(A.route, A.pd + 7 + P.speed * 0.32, 0, {});
      tx = o.x; tz = o.z; vt = A.route.spd[o.i] * 0.92;
    } else {
      const q = world.roadQuery(P.x, P.z, 2);
      if (q) {
        const sgn = (q.dx * Math.sin(P.heading) + q.dz * Math.cos(P.heading)) >= 0 ? 1 : -1;
        let j = q.i + sgn * Math.round((14 + P.speed * 0.6) / 3);
        if (!q.road.closed && (j < 0 || j >= q.road.n)) j = clamp(j, 0, q.road.n - 1);
        j = ((j % q.road.n) + q.road.n) % q.road.n;
        tx = q.road.x[j] - q.road.dz[j] * 3.5 * sgn; tz = q.road.z[j] + q.road.dx[j] * 3.5 * sgn;
        vt = q.road.kind === 'town' ? 18 : q.road.kind === 'pass' ? 20 : 32;
      } else { tx = world.hub.x; tz = world.hub.z; vt = 20; }
    }
    const diff = wrapAngle(Math.atan2(tx - P.x, tz - P.z) - P.heading);
    const inp = { steer: clamp(-diff * 2.2, -1, 1), throttle: P.speed < vt ? 1 : 0, brake: P.speed > vt + 6 ? 1 : 0, handbrake: false, nitro: P.speed < vt - 10 && Math.abs(diff) < 0.1 };
    if (P.speed < 1.5 && !P.frozen) ap.stuck += dt; else ap.stuck = 0;
    if (ap.stuck > 1.5) { ap.rev = 1.2; ap.stuck = 0; }
    if (ap.rev > 0) { ap.rev -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = -inp.steer; }
    return inp;
  }

  // ---------- camera ----------
  const camPos = new THREE.Vector3(), look = new THREE.Vector3();
  let camYaw = player.heading, camMode = 0, fov = 62;
  const CAMS = [{ d: 8.6, h: 3.1, l: 1.6 }, { d: 12.5, h: 4.6, l: 1.9 }, { d: -0.2, h: 1.25, l: 1.1 }];
  function updateCamera(dt) {
    const P = player;
    const velYaw = P.speed > 6 ? Math.atan2(P.vx, P.vz) : P.heading;
    const reversing = P.forwardSpeed < -2;
    const targetYaw = reversing ? P.heading : (P.drifting ? P.heading + wrapAngle(velYaw - P.heading) * 0.55 : P.heading);
    camYaw += wrapAngle(targetYaw - camYaw) * Math.min(1, dt * (camMode === 2 ? 20 : 5));
    const C = CAMS[camMode];
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const d = C.d + (camMode === 2 ? 0 : Math.min(1.5, P.speed * 0.02));
    const want = new THREE.Vector3(P.x - fx * d, P.y + C.h + (P.spec.ride || 0), P.z - fz * d);
    if (camMode === 2) camPos.copy(want);
    else {
      // rigid follow in the ground plane (angular lag comes from camYaw); only height is smoothed
      const py = camPos.y;
      camPos.copy(want);
      if (Math.abs(py - want.y) < 15) camPos.y = py + (want.y - py) * (1 - Math.exp(-dt * 6));
      const gy = world.groundY(camPos.x, camPos.z);
      if (camPos.y < gy + 1.2) camPos.y = gy + 1.2;
    }
    camera.position.copy(camPos);
    if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake * 0.6; camera.position.y += (Math.random() - 0.5) * shake * 0.6; shake = Math.max(0, shake - dt * 2); }
    if (P.speed > 50) { const s = (P.speed - 50) * 0.002; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
    look.set(P.x + fx * 6, P.y + C.l + (P.spec.ride || 0), P.z + fz * 6);
    camera.lookAt(look);
    const fovT = 60 + Math.min(18, P.speed * 0.25) + (P.nitroOn ? 6 : 0);
    fov += (fovT - fov) * Math.min(1, dt * 3);
    camera.fov = fov; camera.updateProjectionMatrix();
    mesh.visible = camMode !== 2;
  }

  function resetToRoad() {
    let q = world.roadQuery(player.x, player.z, 3);
    if (!q) { let bd = 1e18; for (const r of world.roads) for (let i = 0; i < r.n; i += 4) { const d = (r.x[i] - player.x) ** 2 + (r.z[i] - player.z) ** 2; if (d < bd) { bd = d; q = { road: r, i, dx: r.dx[i], dz: r.dz[i] }; } } }
    const r = q.road, i = q.i;
    const sgn = (r.dx[i] * Math.sin(player.heading) + r.dz[i] * Math.cos(player.heading)) >= 0 ? 1 : -1;
    player.place(r.x[i] - r.dz[i] * 3.5 * sgn, r.z[i] + r.dx[i] * 3.5 * sgn, Math.atan2(r.dx[i] * sgn, r.dz[i] * sgn), 0);
    camYaw = player.heading;
  }

  // ---------- simulation ----------
  const tmpV = new THREE.Vector3();
  function simulate(dt) {
    const inp = AUTOPLAY ? autopilot(dt) : input.state;
    G.lastInput = inp;
    player.update(dt, inp);
    const night = env.night;
    traffic.update(dt, player, camera);
    events.update(dt, player, { resetPressed: input.wasPressed('KeyR') && !!events.active });
    const q = player.onRoad ? world.roadQuery(player.x, player.z, 1) : null;
    let wrongWay = false;
    if (q) { const sgn = (q.dx * player.vx + q.dz * player.vz) >= 0 ? 1 : -1; wrongWay = q.side * sgn < -1.8; }
    skills.update(dt, player, { wrongWay });
    world.breakables.update(dt, player.x, player.z);
    if (player.inWater > 1.3 || Math.abs(player.x) > HALF - 20 || Math.abs(player.z) > HALF - 20) {
      hud.toast('掉进海里了，送你回到路上', 'bad'); skills.crash();
      if (events.active && events.active.route) { const o = routeAt(events.active.route, Math.max(0, events.active.pd - 20), 0, {}); player.place(o.x, o.z, Math.atan2(o.dx, o.dz), 0); } else resetToRoad();
    }
    // particles
    const fx = Math.sin(player.heading), fz = Math.cos(player.heading), rx = -fz, rz = fx;
    const skid = (player.drifting || (G.lastInput.handbrake && player.speed > 5) || (G.lastInput.brake && player.forwardSpeed > 15)) && player.contact;
    G.skid = skid ? Math.min(1, player.speed / 25) : 0;
    if ((skid || (!player.onRoad && player.speed > 12 && player.contact)) && Math.random() < 0.7) {
      const col = player.onRoad ? (night > 0.5 ? 0x8890a0 : 0xe8e8e8) : 0xc8a878;
      for (const s of [-1, 1]) puff(player.x - fx * 1.6 + rx * s * 0.8, player.y + 0.4, player.z - fz * 1.6 + rz * s * 0.8, col, player.onRoad ? 2.2 : 3, player.onRoad ? 1.3 : 1.0);
    }
    void tmpV;
  }

  let last = performance.now();
  let fpsT = 0, fpsN = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.05, (now - last) / 1000); last = now;
    fpsT += rawDt; fpsN++; if (fpsT > 1) { G.fps = Math.round(fpsN / fpsT); fpsT = 0; fpsN = 0; }
    input.update(rawDt);
    if (G.state === 'title') {
      const t = now / 1000 * 0.04;
      camera.position.set(Math.cos(t) * 620 + 200, 150, Math.sin(t) * 620 + 200);
      camera.lookAt(150, 20, 150);
      camera.fov = 55; camera.updateProjectionMatrix();
      traffic.update(rawDt, player, camera);
      env.update(rawDt * 0.15, camera.position);
      applyNight(env.night);
      renderer.render(scene, camera);
      if (input.wasPressed('Enter')) enterPlay();
      input.endFrame();
      return;
    }
    if (G.state === 'play') {
      if (input.wasPressed('Escape') || input.wasPressed('KeyP')) openModal('pause');
      if (input.wasPressed('KeyM')) openModal('mapm');
      if (input.wasPressed('KeyC')) camMode = (camMode + 1) % 3;
      if (input.wasPressed('KeyH')) audio.sfx('horn');
      if (input.wasPressed('KeyN')) { audio.setMusic(!audio.musicOn); save.music = audio.musicOn; persist(); hud.toast(`电台${audio.musicOn ? '开' : '关'}`); }
      if (input.wasPressed('Enter') || input.wasPressed('KeyE')) tryStartMarker();
      if (input.wasPressed('KeyR') && !events.active) { resetToRoad(); hud.toast('回到路上'); }
      for (let k = 0; k < timeScale; k++) simulate(rawDt);
      G.night = env.update(rawDt * timeScale, tmpV.set(player.x, player.y, player.z));
      applyNight(env.night);
      player.applyTo(mesh);
      mesh.userData.flames.visible = player.nitroOn;
      if (player.nitroOn) mesh.userData.flames.scale.setScalar(0.8 + Math.random() * 0.5);
      mesh.userData.tailMat.emissiveIntensity = G.lastInput.brake > 0 && player.forwardSpeed > 0.5 ? 3 : 0.35 + env.night * 0.8;
      updateCamera(Math.min(0.1, rawDt * timeScale));
      speedFx.style.opacity = clamp((player.speed - 30) / 45, 0, 1) * (player.nitroOn ? 1 : 0.7);
      hud.update(G, rawDt);
    } else if (G.state === 'pause') {
      if (input.wasPressed('Escape')) closeModals();
    }
    // smoke
    for (const p of smoke) if (p.s.visible) {
      p.life += rawDt;
      const k = p.life / p.max;
      if (k >= 1) { p.s.visible = false; continue; }
      p.s.position.x += p.vx * rawDt; p.s.position.y += p.vy * rawDt; p.s.position.z += p.vz * rawDt;
      p.s.scale.setScalar(p.size * (0.6 + k * 2.2));
      p.s.material.opacity = (1 - k) * 0.42;
    }
    audio.update({ rpm: player.rpm, throttle: G.lastInput ? G.lastInput.throttle : 0, speed: player.speed, skid: G.skid || 0, siren: G.state === 'play' && traffic.wanted.stars > 0 ? clamp(1 - (traffic.wanted.nearest || 999) / 260, 0.15, 1) : 0, paused: G.state !== 'play', engineMul: spec.key === 'falcon' ? 0.8 : spec.key === 'aurora' ? 1.25 : 1 });
    renderer.render(scene, camera);
    input.endFrame();
  }
  const bulbOff = new THREE.Color(0x777777), bulbOn = new THREE.Color(0xffe2a8);
  function applyNight(n) {
    world.windowMat.emissiveIntensity = n * 1.1;
    for (const m of world.lampMats) m.color.copy(bulbOff).lerp(bulbOn, n);
    world.poolMat.opacity = n * 0.6;
    head.intensity = n * 900;
    mesh.userData.headMat.emissiveIntensity = 0.5 + n * 3;
    trafficLightMat.emissiveIntensity = 0.3 + n * 2;
    renderer.toneMappingExposure = 1.0 + n * 0.25;
  }

  $('loading').classList.remove('show');
  G.state = 'title';
  toTitle();
  if (params.has('quick') || AUTOPLAY || params.get('event')) {
    enterPlay();
    const ev = params.get('event') && events.defs.find((d) => d.id === params.get('event'));
    if (ev) startEvent(ev);
  }
  requestAnimationFrame(frame);
  G.ready = true;
}
boot().catch((e) => { console.error(e); $('ld-txt').textContent = '加载失败：' + e.message; });
