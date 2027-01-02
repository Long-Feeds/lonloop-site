// 落日狂飙 SUNDOWN RUSH — 入口：渲染循环、相机、菜单、存档
import * as THREE from '../vendor/three.module.min.js';
import { buildWorld, HALF, M, MAPS } from './world.js?v=d11dac6a';
import { createPost } from './post.js?v=d11dac6a';
import { createEnv } from './env.js?v=d11dac6a';
import { CARS, buildCar, paintsOf } from './cars.js?v=d11dac6a';
import { Vehicle } from './physics.js?v=d11dac6a';
import { createInput } from './input.js?v=d11dac6a';
import { createAudio } from './audio.js?v=d11dac6a';
import { createTraffic } from './traffic.js?v=d11dac6a';
import { createEvents, routeAt } from './events.js?v=d11dac6a';
import { createSkills } from './skills.js?v=d11dac6a';
import { createHUD, fmtTime } from './hud.js?v=d11dac6a';
import { createCamera, VIEWS } from './camera.js?v=d11dac6a';
import { MATCH } from './engine.js?v=d11dac6a';
import { createGarage, paintUI, soundUI, soundsOf, soundInfo, stockSound } from './garage.js?v=d11dac6a';
import { createPlay } from './play.js?v=d11dac6a';
import { createPhoto } from './photo.js?v=d11dac6a';
import { createWeather, KINDS } from './weather.js?v=d11dac6a';
import { createLife } from './life.js?v=d11dac6a';
import { loadModel } from './carmodel.js?v=d11dac6a';
import { clamp, wrapAngle } from './noise.js?v=d11dac6a';
import { createDamage, pumpCrush } from './damage.js?v=d11dac6a';
import { MEDALS } from './ghost.js?v=d11dac6a';
import { captions } from './radio.js?v=d11dac6a';
import { createFullscreen } from './fullscreen.js?v=d11dac6a';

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
const save = Object.assign({ credits: 0, car: 'lynk03', best: {}, pr: {}, paint: {}, snd: {}, mis: {}, view: 'near', time: 'day', box: 'D', music: true, cop: true, feel: 'real' }, (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch (_) { return {}; } })());
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (_) { /* private mode */ } };
// 每张地图的成绩分开记
const rec = M.sea ? save : ((save.maps ||= {})[M.id] ||= { best: {}, pr: {}, mis: {} }); if (params.get('map')) save.map = M.id;
// 所有车都直接能开；第一次进来（或还停在旧的默认车上）先开领克 03+
if (!save.garageV) { save.garageV = 2; if (save.car === 'lark') save.car = 'lynk03'; }
if (save.garageV < 3) { save.garageV = 3; save.car = { bison: 'tank300', falcon: 'gt3rs', aurora: 'u9' }[save.car] || save.car; }
if (!CARS[save.car]) save.car = 'lynk03';
if (params.get('car') && CARS[params.get('car')]) save.car = params.get('car');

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
const fit = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 350));

const post = quality !== 'low' && !params.has('nopost') ? createPost(renderer) : null;
const draw = () => { const e = G.env; if (post) post.render(scene, camera, e ? e.night : 0, e ? Math.max(0, 1 - Math.abs(e.sunDir.y - 0.12) / 0.22) : 0, G.wetView()); else renderer.render(scene, camera); };
const G = { state: 'loading', save, scene, camera, renderer, quality };
// 湿路面倒影要的东西：路有多湿、雨多大、雾多浓、模拟时间（拍照时停住）
const wetS = { road: 0, rain: 0, mist: 0, time: 0 }; G.wetView = () => { const W = G.weather; if (W) { wetS.road = W.road; wetS.rain = W.wet; wetS.mist = W.mist; wetS.time = W.time; } return wetS; };
window.SD = { game: G }; G.draw = draw;

async function boot() {
  const first = CARS[save.car].model ? loadModel(CARS[save.car].model, 0).catch(() => null) : null;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const t0 = performance.now();
  const world = buildWorld(scene, quality);
  G.world = world;
  G.buildMs = Math.round(performance.now() - t0);
  const env = createEnv(scene, renderer, quality);
  // 时段：固定在某个时间，或者跟着昼夜走
  // 选地图：换图要重新生成世界，直接带参数重开页面
  $('t-map').textContent = $('mapm-name').textContent = M.name; $('mapm-src').textContent = M.credit || '';
  const ids = Object.keys(MAPS), nextMap = MAPS[ids[(ids.indexOf(M.id) + 1) % ids.length]]; // 菜单按钮按顺序换下一张
  const goMap = (id) => { if (id === M.id) return; save.map = id; persist(); const u = new URL(location.href); u.searchParams.delete('map'); if (G.state === 'pause' && !G.fromTitle) u.searchParams.set('quick', ''); location.href = u; };
  $('maps').innerHTML = Object.values(MAPS).map((m) => `<button type="button" data-map="${m.id}" class="${m.id === M.id ? 'on' : ''}"><img src="./maps/${m.id}.webp" alt="" width="96" height="64" /><span><b>${m.name}</b><small>${m.tag || (m.sea ? '海岛 · 山道 · 盐滩' : '真实地理 · 国道 · 高速 · 村路')}</small></span></button>`).join('');
  $('maps').addEventListener('click', (e) => { const b = e.target.closest('[data-map]'); if (b) goMap(b.dataset.map); });
  $('btn-world').textContent = `换地图：${nextMap.name}`;
  const TIMES = { day: ['白天', 0.42], morning: ['清晨', 0.285], dusk: ['黄昏', 0.725], night: ['夜晚', 0.93], cycle: ['昼夜交替', null] };
  function setTime(k) { if (!TIMES[k]) k = 'day'; save.time = k; env.hold = k !== 'cycle'; if (TIMES[k][1] != null) env.tod = TIMES[k][1]; }
  setTime(save.time); if (params.get('tod')) env.tod = Number(params.get('tod'));
  function nextTime() { const K = Object.keys(TIMES); setTime(K[(K.indexOf(save.time) + 1) % K.length]); persist(); hud.toast(`时段：<b>${TIMES[save.time][0]}</b>`); }
  G.env = env;
  const input = createInput(); G.input = input;
  input.bindTouch($('touch'));
  const audio = createAudio(); audio.musicOn = save.music; audio.copOn = save.cop; audio.radioMap = M.id; G.audio = audio;
  const hud = createHUD(world); G.hud = hud;

  // ---------- player ----------
  $('ld-txt').textContent = '正在把车开出车库…';
  await Promise.race([first, new Promise((r) => setTimeout(r, 9000))]);
  const soundOf = (key) => (soundsOf(key).includes(save.snd[key]) ? save.snd[key] : stockSound(key));
  const paintOf = (key) => (save.paint[key] ?? CARS[key].color);
  let spec = CARS[save.car];
  let mesh = buildCar(spec, paintOf(spec.key), { quality, wreck: true });
  scene.add(mesh);
  const player = new Vehicle(spec, world);
  G.player = player;
  const FEEL = { real: '真实', arcade: '爽快' };
  const setFeel = (f) => { save.feel = f; player.sim = f === 'real'; persist(); };
  setFeel(params.get('feel') || save.feel);
  // 挡位模式：D 平顺安静，S 高转直给；电车没有挡位，只影响踏板和回收力度
  function setBox(b, tell = true) { save.box = player.box = b === 'S' ? 'S' : 'D'; persist(); $('btn-box').textContent = player.box + ' 挡'; if (tell) hud.toast(player.box === 'D' ? `<b>D 挡</b> · ${spec.ev ? '线性、安静，松油门有动能回收' : '早升挡、低转速，深踩才降挡'}` : `<b>S 挡</b> · ${spec.ev ? '踏板更直接，选装声浪会模拟换挡' : '拉高转再换挡，排气阀门全开'}`); }
  setBox(params.get('box') || (AUTOPLAY ? 'S' : save.box), false); $('btn-box').addEventListener('click', () => setBox(player.box === 'D' ? 'S' : 'D'));
  let cruise = 0; const setCruise = (v) => { cruise = v; $('cruise').textContent = v ? `定速 ${Math.round(v * 3.6)}` : ''; };
  const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  // 氮气尾焰：沿 -z 收尖的锥面，顶点色从亮到黑（叠加混合下黑色等于透明）
  const flameGeo = (() => { const g = new THREE.CylinderGeometry(1, 0.05, 1, 14, 6, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = Math.pow(1 + p.getZ(i), 1.8); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; })();
  const head = new THREE.SpotLight(0xfff0d0, 0, 110, 0.55, 0.5, 1.2);
  const headTarget = new THREE.Object3D();
  function attachLights(m) {
    head.position.set(0, 0.9, 2.2); headTarget.position.set(0, 0, 20);
    m.add(head); m.add(headTarget); head.target = headTarget;
    // nitro flames
    const flames = new THREE.Group(), z0 = -(m.userData.L / 2) + 0.02, fy = 0.36 + (m.userData.spec?.ride || 0);
    for (const sx of [-0.42, 0.42]) {
      for (const [r, l, c] of [[0.1, 1.15, 0x2f7dff], [0.055, 0.65, 0xcfeaff]]) { const f = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: c, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); f.scale.set(r, r, l); f.position.set(sx, fy, z0); flames.add(f); }
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0x4a9dff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending })); gl.scale.setScalar(0.42); gl.position.set(sx, fy, z0 - 0.1); flames.add(gl);
    }
    flames.visible = false; m.add(flames); m.userData.flames = flames;
  }
  mesh.userData.L = spec.L; attachLights(mesh);
  // 只藏车身不藏整组：头灯挂在车上，整组隐藏会改变灯光数量、触发重新编译着色器（后视镜渲染时用）
  const showBody = (v) => { for (const c of mesh.children) if (!c.isLight && c !== headTarget && c !== mesh.userData.flames) c.visible = v; };
  function switchCar(key) {
    const x = player.x, z = player.z, h = player.heading;
    scene.remove(mesh);
    spec = CARS[key]; save.car = key; persist();
    damage.repair(); mesh = buildCar(spec, paintOf(key), { quality, wreck: true }); mesh.userData.L = spec.L; attachLights(mesh); scene.add(mesh);
    player.spec = spec;
    player.topMul = player.gripMul = player.accMul = 1;
    player.place(x, z, h, 0);
    $('t-car').textContent = spec.name; if (G.events?.active?.tt) againTT(); // 计时赛中途换车：从头跑
  }
  function spawnAtHub() {
    const sp = world.map.spawn; if (sp) { const r = world.roads[sp[0]], i = (sp[1] + r.n) % r.n, d = sp[2]; player.place(r.x[i] - r.dz[i] * 1.4 * d, r.z[i] + r.dx[i] * 1.4 * d, Math.atan2(r.dx[i] * d, r.dz[i] * d), 0); return; }
    const r = world.roads[5];
    const i = world.hubIdx + 18;
    player.place(r.x[i] + r.dz[i] * 3.5, r.z[i] - r.dx[i] * 3.5, Math.atan2(-r.dx[i], -r.dz[i]), 0);
  }
  spawnAtHub();

  // ---------- systems ----------
  const traffic = createTraffic(scene, world, G, quality); G.traffic = traffic;
  traffic.init(player.x, player.z);
  const skills = createSkills(G); G.skills = skills;
  const events = createEvents(scene, world, G, rec); G.events = events;
  const play = (G.play = createPlay({ G, scene, world, player, traffic, events, hud, audio, skills, save, rec, persist }));
  const life = (G.life = createLife({ G, scene, world, quality }));
  // 天气：晴 / 大雾 / 雨 / 雷雨 / 自己变
  const weather = (G.weather = createWeather({ scene, world, env, quality, audio })), WX = { auto: '多变', clear: '晴', fog: '大雾', rain: '下雨', storm: '雷雨' }; let wxT = 110 + Math.random() * 90;
  const WXTIP = { fog: '大雾起来了，看不远 · 警察也看不远', rain: '下雨了，路面变滑', storm: '雷雨来了，路很滑，刹车要更早' }, wxBonus = (k) => `技巧分 <b>+${Math.round(KINDS[k].bonus * 100)}%</b>`;
  function setWeather(k) { if (!WX[k]) k = 'auto'; save.weather = k; weather.set(k === 'auto' ? 'clear' : k); if (k === 'auto') wxT = 110 + Math.random() * 90; persist(); }
  setWeather(params.get('wx') || save.weather || 'auto');
  function nextWeather() { const K = Object.keys(WX); setWeather(K[(K.indexOf(save.weather) + 1) % K.length]); hud.toast(`天气：<b>${WX[save.weather]}</b>`); if (WXTIP[save.weather]) hud.toast(`${WXTIP[save.weather]} · ${wxBonus(save.weather)}`); }
  function weatherStep(dt) { if (save.weather === 'auto' && !events.active?.tt && (wxT -= dt) < 0) {
      // 晴 → 雨 / 雷雨 / 雾；雷雨多半先转小雨再放晴
      const r = Math.random(), was = weather.kind, k = was === 'storm' && r < 0.6 ? 'rain' : was !== 'clear' ? 'clear' : r < 0.4 ? 'rain' : r < 0.68 ? 'storm' : r < 0.9 ? 'fog' : 'clear';
      weather.set(k, k === 'rain' || k === 'fog' ? 0.75 + Math.random() * 0.25 : 1); wxT = k === 'clear' ? 150 + Math.random() * 130 : 90 + Math.random() * 80;
      if (k !== was) hud.toast(WXTIP[k] ? `${WXTIP[k]} · ${wxBonus(k)}` : was === 'fog' ? '雾散了' : '雨停了，路面还要湿一会儿');
    }
    weather.update(dt, camera); traffic.calm = 1 - 0.3 * weather.mist - 0.12 * weather.wet - 0.12 * weather.storm;
  }

  // smoke particles（往镜头方向挪一点深度，免得被地面切出一条直边）
  const softSprite = (s) => { s.vertexShader = s.vertexShader.replace('#include <logdepthbuf_vertex>', 'vec4 sfp = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + scale.y * 0.42, -0.3), 1.0); gl_Position.z = sfp.z / sfp.w * gl_Position.w;\n#include <logdepthbuf_vertex>'); };
  const smoke = [];
  for (let i = 0; i < 70; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })); s.material.onBeforeCompile = softSprite; s.visible = false; scene.add(s); smoke.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0 }); }
  // 车损
  const fixBtn = $('btn-fix'), damage = (G.damage = createDamage({ scene, world, player, getMesh: () => mesh, puff, sfx: (n) => audio.sfx(n), color: () => paintOf(spec.key), onChange: (s) => { const hp = Math.round(s.hp); fixBtn.classList.toggle('show', hp < 100); fixBtn.classList.toggle('bad', hp < 35); $('fix-hp').textContent = hp + '%'; } }));
  damage.on = save.dmg !== false;
  function fixCar() { if (damage.repair()) { audio.sfx('cp'); hud.toast('车修好了', 'good'); } }
  fixBtn.addEventListener('click', fixCar);
  let smokeI = 0;
  function puff(x, y, z, color, size, life, op = 0.4) {
    const p = smoke[smokeI++ % smoke.length];
    p.s.position.set(x, y, z); p.s.material.color.setHex(color); p.s.visible = true; p.life = 0; p.max = life; p.size = size; p.op = op;
    p.vx = (Math.random() - 0.5) * 1.5; p.vy = 0.8 + Math.random(); p.vz = (Math.random() - 0.5) * 1.5;
  }

  // 火花：一次绘制的点云
  const NS = 220, sPos = new Float32Array(NS * 3), sCol = new Float32Array(NS * 3), sp = Array.from({ length: NS }, () => ({ life: 0, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0 }));
  const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3)); sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
  const sparkPts = new THREE.Points(sGeo, new THREE.PointsMaterial({ map: smokeTex, size: 0.17, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sparkPts.frustumCulled = false; scene.add(sparkPts);
  let sparkI = 0;
  function sparks(x, y, z, n, vx = 0, vz = 0) {
    for (let i = 0; i < n; i++) { const p = sp[sparkI++ % NS]; p.life = p.max = 0.35 + Math.random() * 0.5; p.x = x; p.y = y; p.z = z; const a = Math.random() * 6.28, v = 2 + Math.random() * 8; p.vx = vx * 0.6 + Math.cos(a) * v; p.vz = vz * 0.6 + Math.sin(a) * v; p.vy = 1 + Math.random() * 5; }
  }
  function updateSparks(dt) {
    for (let i = 0; i < NS; i++) { const p = sp[i]; if (p.life > 0) { p.life -= dt; p.vy -= 16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = Math.max(0, p.life / p.max); sCol[i * 3] = 2.2 * k; sCol[i * 3 + 1] = 1.3 * k * k; sCol[i * 3 + 2] = 0.5 * k * k; if (p.life <= 0) p.y = -999; } sPos[i * 3] = p.x; sPos[i * 3 + 1] = p.y; sPos[i * 3 + 2] = p.z; }
    sGeo.attributes.position.needsUpdate = sGeo.attributes.color.needsUpdate = true;
  }

  // ---------- game callbacks ----------
  let slowmo = 0; const bump = (v) => { G.cam.shake = Math.max(G.cam.shake, v); }; G.trail = [];
  // ---------- 罪证：撞车、撞翻、撞灯都会攒，攒满 100 警察才出动；通缉中继续攒就加星；老实开一会儿会慢慢消掉 ----------
  const CRIMES = { hit: ['撞了别人的车', 14], flip: ['撞翻别人的车', 34], lamp: ['撞倒路灯', 9], tree: ['撞倒树木', 4], speed: ['在警察面前超速', 0], scare: ['吓到路人', 7], ram: ['撞警车', 100], run: ['拒不停车', 0] };
  const CR = (G.evidence = { v: 0, clean: 0, log: new Map(), last: '', t: {}, list: () => [...CR.log].map(([k, n]) => CRIMES[k][0] + (n > 1 ? ` ×${n}` : '')), clear() { CR.v = 0; CR.log.clear(); CR.last = ''; } });
  G.crime = (k, pts = CRIMES[k][1]) => {
    const W = traffic.wanted; if (!W.enabled) return; const now = performance.now(), again = k === 'speed' && now - (CR.t[k] || -1e9) < 4000; CR.t[k] = now;
    if (!again) CR.log.set(k, (CR.log.get(k) || 0) + 1);
    const seen = k !== 'speed' && W.stars === 0 && traffic.units.some((u) => u.mode === 'patrol' && Math.hypot(u.x - player.x, u.z - player.z) < 100 * (world.sight ?? 1));
    CR.last = CRIMES[k][0] + (seen ? '（警察看到了）' : ''); CR.v = Math.min(100, CR.v + pts * (W.stars ? 0.6 : seen ? 2 : 1)); CR.clean = 0; CR.key = k;
  };
  function updateCrime(dt) { const W = traffic.wanted; CR.clean += dt; if (CR.v >= 100) { if (traffic.addStar(CR.key)) CR.v = 0; } else if (CR.clean > 12 && !W.stars) { CR.v = Math.max(0, CR.v - 2.5 * dt); if (!CR.v) CR.log.clear(); } }
  Object.assign(G, {
    toast: hud.toast, puff, sparks,
    // 警用频道念英语（返回念多久），任务里的电话还是只有文字
    onRadio(text, who, seq, end) {
      if (!seq) { G._cap = null; hud.radio(text, who); audio.sfx('radio'); return 3.6; }
      const cs = captions(seq), my = G._cap = {}, show = (c) => { if (c && G._cap === my) hud.caption(c.en); };
      let secs = audio.speak(seq, end, (i) => show(cs.find((c) => c.i === i)));
      if (!secs) { audio.sfx('radio'); for (const c of cs) { setTimeout(show, secs * 1000, c); secs += 1 + c.en.length * 0.045; } }
      hud.radio(text, null, cs.length ? cs[0].en : '', Math.max(4.2, secs + 0.8)); return secs;
    },
    onPit() { hud.toast('被警车撞了车尾，反打方向救回来！', 'bad'); bump(0.7); audio.sfx('crash', 0.7); },
    onHeli() { hud.toast('警用直升机到了，钻进建筑和山后面能躲开它', 'bad'); },
    onRoadblock(spikes) { hud.big(spikes ? '前方路障 · 有阻胎钉' : '前方路障', 'red'); audio.sfx('wanted'); },
    onSpiked() { hud.big('爆胎了！', 'red'); audio.sfx('burst'); bump(0.6); },
    onBlockPassed(hit) { skills.add(hit ? '冲破路障' : '穿过路障', hit ? 900 : 600); },
    onCopWreck(u, mine) {
      audio.sfx('crash', 1); if (!mine) return;
      const c = u.spec.suv ? 1200 : 600; save.credits += c; persist(); slowmo = 0.55; skills.add('撞毁警车', 700);
      hud.toast(`撞毁${u.spec.name} <b>+${c}</b> 金币`, 'good');
    },
    onSkill(name, pts) { audio.sfx('skill'); player.nitro = Math.min(1, player.nitro + pts / 3500); },
    onChainLost(pts) { hud.toast(`撞车了，技巧链中断（失去 ${fmt(pts)} 分）`, 'bad'); },
    onBank(pts) {
      const c = Math.max(10, Math.round(pts / 6));
      save.credits += c; play.xp(pts / 9);
      hud.toast(`技巧入账 <b>+${fmt(c)}</b> 金币（${fmt(pts)} 分）`, 'good'); audio.sfx('bank');
    },
    onNearMiss() { skills.add('险过', 350); events.near(); },
    onCarHit(impact, kind, flip, ct) {
      if (ct) damage.hit(impact, ct, ct.oa);
      events.hit(impact, true);
      if (flip) { skills.add('撞翻', 300); slowmo = 0.35; audio.sfx('crash', 1); bump(0.8); } else if (impact > 6) { skills.crash(); audio.sfx('crash', Math.min(1, impact / 22)); bump(Math.min(1, impact / 25)); }
      if (kind === 'traffic' && impact > 4) G.crime(flip ? 'flip' : 'hit');
    },
    onWanted(stars, reason) {
      if (reason === 'escalate' && !CR.log.has('run')) CR.log.set('run', 1); if (reason === 'ram' && !CR.log.has('ram')) CR.log.set('ram', 1);
      hud.big(stars === 1 ? '罪证够了，警察来了！' : `通缉 ${stars} 星`, 'red');
      hud.toast(`<b>通缉原因</b>：${CR.list().join('、') || '警方在找你'}<br>现在 ${'★'.repeat(stars)}，被围住停下来就会被捕`, 'bad');
      audio.sfx('wanted');
    },
    onEscape(stars, sum = {}) {
      CR.clear();
      play.xp(250 * stars, '甩掉警察'); const c = 400 * stars + (sum.blocks || 0) * 300; save.credits += c; persist();
      hud.big('成功甩掉警察', 'blue'); hud.toast(`追捕 ${Math.round(sum.time || 0)} 秒 · 撞毁警车 ${sum.wrecks || 0} · 穿过路障 ${sum.blocks || 0}，奖励 <b>+${fmt(c)}</b>`, 'good'); audio.sfx('bank');
    },
    onBusted(sum = {}) {
      const charges = CR.list().length ? CR.list() : ['拒不停车']; CR.clear(); audio.sfx('lose'); skills.crash();
      const A = events.active;
      if (A?.chase) { events.finishChase(false); return; }
      if (A?.mission) { events.finishMission({ win: false, stars: 0, lines: ['被警察逮捕了，货也没了。'] }); return; }
      const fine = Math.min(save.credits, Math.max(500, Math.round(save.credits * 0.08 / 100) * 100)); save.credits -= fine; persist();
      showResult('你被捕了 · 游戏结束', `<div class="res-why"><b>为什么被通缉</b><ol>${charges.map((c) => `<li>${c}</li>`).join('')}</ol></div>
        <p>逃了 ${Math.round(sum.time || 0)} 秒，撞毁警车 ${sum.wrecks || 0} 辆，穿过路障 ${sum.blocks || 0} 处。${fine ? `罚款 ${fmt(fine)} 金币。` : ''}</p><p class="res-tip">想甩掉警察：跑出他们的视线，躲开地图上的红圈，等搜索条走完。</p>`, '重新开始', () => { closeModals(); damage.repair(); spawnAtHub(); traffic.clearAll(player.x, player.z); cam.snap(); hud.big('重新上路'); }, '去车库换车', () => { spawnAtHub(); traffic.clearAll(player.x, player.z); cam.snap(); openModal('garage'); });
    },
    onRam(v, ct, T) { audio.sfx('crash', Math.min(1, v / 14)); bump(Math.min(0.8, v / 18)); sparks((player.x + T.x) / 2, player.y + 0.6, (player.z + T.z) / 2, 22, player.vx, player.vz); },
    boom() { audio.sfx('crash', 1.4); audio.sfx('burst'); bump(1.4); sparks(player.x, player.y + 0.8, player.z, 60, 0, 0); },
    photo() { document.body.classList.remove('flash'); void document.body.offsetWidth; document.body.classList.add('flash'); audio.sfx('shutter'); cam.orbit(2.4); },
    onMissionFinish(def, r) {
      const reward = r.win ? [0, 1500, 3000, 6000][r.stars] : 0, prev = rec.mis[def.id] || 0; if (r.stars > prev) rec.mis[def.id] = r.stars; if (r.win) play.xp(500 * r.stars, '任务完成'); save.credits += reward; persist(); audio.sfx(r.win ? 'win' : 'lose'); lastEvent = def;
      showResult(`${def.name} · ${r.win ? '完成' : '失败'}`, `<div class="res-stars">${'★'.repeat(r.stars)}<span>${'★'.repeat(3 - r.stars)}</span></div>${r.lines.map((l) => `<p>${l}</p>`).join('')}<p class="res-tip">${def.goal}</p>${reward ? `<div class="res-reward">报酬 +${fmt(reward)} 金币${r.stars > prev ? ' · 新纪录' : ''}</div>` : ''}`);
    },
    onSpeedTrap(t, kmh) { prResult(t.id, t.name, kmh, [140, 190, 240], 'km/h', 'blue'); audio.sfx('trap'); },
    onDangerSign(s, d) { prResult(s.id, s.name, d, [30, 55, 85], '米', ''); },
    onDriftZone(z, score) { prResult(z.id, z.name, score, [2500, 6000, 12000], '分', 'purple'); },
    onRaceFinish(res) {
      save.credits += res.reward;
      const b = rec.best[res.def.id];
      const isBest = !b || res.place < b.place || (res.place === b.place && res.time < b.time);
      if (isBest && !res.def.street) rec.best[res.def.id] = { place: res.place, time: res.time }; play.xp(res.def.street ? (res.place === 1 ? 500 : 120) : [900, 600, 400, 200][res.place - 1], res.def.street ? (res.place === 1 ? '约战赢了' : '约战输了') : '赛事完赛');
      persist();
      audio.sfx(res.place <= 3 ? 'win' : 'lose');
      if (res.def.mission) rec.mis[res.def.id] = Math.max(rec.mis[res.def.id] || 0, res.place === 1 ? 3 : 0), persist();
      const medal = ['🥇 冠军', '🥈 第二名', '🥉 第三名', '第四名'][res.place - 1];
      $('res-title').textContent = `${res.def.name} · ${medal}`;
      $('res-body').innerHTML = `<table class="res-table">${res.rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>${r.name}</td><td>${r.car}</td><td>${fmtTime(r.time)}</td></tr>`).join('')}</table>
        <div class="res-reward">奖金 +${fmt(res.reward)} 金币${isBest && !res.def.street ? ' · 新纪录' : ''}</div>`;
      lastEvent = res.def; resBtns();
      openModal('result');
    },
    onTimeTrial(def, r) {
      const up = r.isBest ? Math.max(0, (r.medal < 0 ? 0 : 3 - r.medal) - (r.had < 0 ? 0 : 3 - r.had)) : 0, reward = up * 1500 + (r.isBest && r.old ? 500 : 0); save.credits += reward;
      play.xp(200 + up * 350, r.isBest ? '计时新纪录' : '计时完赛'); persist(); audio.sfx(r.medal >= 0 || r.isBest ? 'win' : 'lose');
      const dt = r.old ? r.time - r.old : null, next = [2, 1, 0].find((i) => r.time > r.goals[i]);
      showResult(`${def.name} · 影子计时`, `<div class="tt-time">${r.medal >= 0 ? MEDALS[r.medal][1] + ' ' : ''}${fmtTime(r.time)}${dt == null ? '' : `<small class="${dt <= 0 ? 'up' : 'down'}">${dt <= 0 ? '−' : '+'}${Math.abs(dt).toFixed(2)}</small>`}</div>
        <p>${spec.name} · ${r.isBest ? (r.old ? '比上次的自己更快，影子换成这一趟' : '第一次有成绩，下一趟你的影子会陪你跑') : `最好成绩还是 ${fmtTime(r.old)}`}</p>
        <div class="tt-goals">${r.goals.map((g, i) => `<span class="${r.time <= g ? 'on' : ''}">${MEDALS[i][1]}<b>${fmtTime(g)}</b></span>`).join('')}</div>
        <p class="res-tip">${next === undefined ? '金牌到手，接下来只剩自己能赢你。' : `离${MEDALS[next][0]}还差 ${(r.time - r.goals[next]).toFixed(2)} 秒。`}</p>${reward ? `<div class="res-reward">奖励 +${fmt(reward)} 金币</div>` : ''}`, '再跑一趟', () => startEvent(def, true));
    },
    onChaseFinish(win, reward, sum = {}) {
      if (win) play.xp(1200, '警网突围');
      save.credits += reward; persist();
      if (win) { const b = rec.best.chase; rec.best.chase = { place: 1, time: 60, wins: ((b && b.wins) || 0) + 1 }; persist(); }
      audio.sfx(win ? 'win' : 'lose');
      $('res-title').textContent = win ? '警网突围 · 成功' : '警网突围 · 失败';
      $('res-body').innerHTML = win ? `<p>在五星追捕里坚持了 60 秒。撞毁警车 ${sum.wrecks || 0} 辆，穿过路障 ${sum.blocks || 0} 处。</p><div class="res-reward">奖金 +${fmt(reward)} 金币</div>` : '<p>被警察围住了。换条路线、多用氮气，再来一次？</p>';
      lastEvent = events.find('chase'); resBtns();
      openModal('result');
    },
    onEventEnd() { if (G.boxBack) { G.boxBack = false; setBox('D', false); } },
  });
  // 结算面板：标题、正文、两个按钮
  const resAct = [null, null];
  function resBtns(a = '再来一次', fa = () => { closeModals(); if (lastEvent) startEvent(lastEvent); }, b = '继续自由驾驶', fb = () => closeModals()) { $('res-again').textContent = a; $('res-ok').textContent = b; resAct[0] = fa; resAct[1] = fb; }
  function showResult(title, html, ...btns) { $('res-title').textContent = title; $('res-body').innerHTML = html; resBtns(...btns); openModal('result'); }
  function prResult(id, name, val, th, unit, cls) {
    const stars = th.filter((t) => val >= t).length;
    const prev = rec.pr[id] || 0;
    const prevStars = th.filter((t) => prev >= t).length;
    let extra = '';
    if (val > prev) { rec.pr[id] = val; extra = prev ? ' · 新纪录' : ''; }
    if (stars > prevStars) { const c = (stars - prevStars) * 500; save.credits += c; play.xp((stars - prevStars) * 200); extra += ` · +${c} 金币`; audio.sfx('bank'); }
    persist();
    hud.toast(`${name} <b>${fmt(val)} ${unit}</b> ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${extra}`, cls);
  }
  player.onEvent = (type, d) => {
    if (type === 'crash') { damage.hit(d.impact, d, d.off); play.crashHint(d.impact); events.hit(d.impact); if (d.impact > 7) { skills.crash(); audio.sfx('crash', Math.min(1, d.impact / 22)); bump(Math.min(1, d.impact / 25)); } }
    else if (type === 'fell') {
      if (d.kind === 'post') { audio.sfx('tick'); return; }
      { const s = Math.sin(player.heading), c = Math.cos(player.heading), k = player.forwardSpeed < 0 ? 1 : -1; damage.hit(3.5 + d.v * 0.22, { nx: s * k, nz: c * k, lx: (d.x - player.x) * c - (d.z - player.z) * s }, d.off, true); }
      const tree = d.kind === 'tree'; events.hit(4); G.crime(tree ? 'tree' : 'lamp'); audio.sfx('crash', Math.min(0.8, d.v / 40)); audio.sfx('smash'); bump(Math.min(0.5, d.v / 60)); skills.add(tree ? '撞飞大树' : '撞飞路灯', 160);
      for (let k = 0; k < 6; k++) puff(d.x + (Math.random() - 0.5) * 2, d.y + 0.5 + Math.random() * 2, d.z + (Math.random() - 0.5) * 2, tree ? 0x6f8a4a : 0x9a9a9a, 1.6, 0.9); if (!tree) sparks(d.x, d.y + 1, d.z, 24, player.vx, player.vz);
    }
    else if (type === 'smash') { skills.add('破坏', 80 * d.n); audio.sfx('smash'); }
    else if (type === 'takeoff') { events.onTakeoff(player, d.ramp); }
    else if (type === 'land') {
      if (d.air > 0.55) skills.add(d.air > 1.4 ? '超远飞跃' : '飞跃', d.air * 650);
      audio.sfx('land', Math.min(1, -d.fall / 15));
      events.onLand(player);
      if (d.fall < -12) bump(0.4);
    }
  };

  // ---------- UI wiring ----------
  let lastEvent = null;
  const modals = ['pause', 'events', 'garage', 'mapm', 'result', 'help', 'fshelp'];
  function openModal(id) {
    modals.forEach((m) => $(m).classList.toggle('show', m === id));
    if (id === 'garage') { damage.repair(); garage.show(spec.key); } else garage.close();
    if (id === 'events') renderEvents();
    if (id === 'mapm') renderMap();
    if (id === 'pause') { $('btn-quit-event').style.display = $('btn-restart').style.display = events.active ? '' : 'none'; $('btn-music').textContent = `电台：${audio.musicOn ? '开' : '关'}`; $('btn-cop').textContent = `警用播报：${audio.copOn ? '开' : '关'}`; $('btn-feel').textContent = `手感：${FEEL[save.feel]}`; $('btn-dmg').textContent = `车损：${damage.on ? '开' : '关'}`; $('btn-time').textContent = `时段：${TIMES[save.time][0]}`; $('btn-wx').textContent = `天气：${WX[save.weather]}`; renderPaint(); }
    // 大地图边开边看，不暂停；其余面板打开时暂停
    if (id === 'mapm') { if (G.state === 'pause') G.state = 'play'; } else if (G.state === 'play') G.state = 'pause';
  }
  const mapOpen = () => $('mapm').classList.contains('show');
  const toggleMap = () => (mapOpen() ? closeModals() : openModal('mapm'));
  function closeModals() {
    modals.forEach((m) => $(m).classList.remove('show')); garage.close();
    if (G.state === 'pause') G.state = 'play';
  }
  document.querySelectorAll('.modal .close').forEach((b) => b.addEventListener('click', () => { if (G.state === 'title' || G.state === 'pause' && G.fromTitle) { modals.forEach((m) => $(m).classList.remove('show')); garage.close(); $('t-car').textContent = spec.name; $('t-credits').textContent = fmt(save.credits); } else closeModals(); }));
  const setPaint = (key, h) => { save.paint[key] = h; persist(); if (key === spec.key && mesh.userData.paint) mesh.userData.paint.color.setHex(h); };
  const renderPaint = () => { $('p-paint').innerHTML = paintUI(spec.key, paintOf(spec.key)) + soundUI(spec.key, soundOf(spec.key)); };
  const setSound = (key, id, listen = true) => { save.snd[key] = id; persist(); if (listen) { audio.unlock(); audio.preview(id); } };
  // 按 L 边开边换声浪
  function nextSound() { const S = soundsOf(spec.key), n = S[(S.indexOf(soundOf(spec.key)) + 1) % S.length]; setSound(spec.key, n, false); hud.toast(`声浪：<b>${soundInfo(n).name}</b> · ${soundInfo(n).note}`); }
  // 边开边换：按 V 切到下一个颜色
  function nextPaint() { const P = paintsOf(spec.key), i = P.findIndex((p) => p[1] === paintOf(spec.key)), n = P[(i + 1) % P.length]; setPaint(spec.key, n[1]); hud.toast(`车身颜色：<b>${n[0]}</b>`); audio.sfx('skill'); }
  $('pause').addEventListener('input', (e) => { if (e.target.type === 'color') { setPaint(spec.key, parseInt(e.target.value.slice(1), 16)); draw(); } });
  $('pause').addEventListener('change', (e) => { if (e.target.type === 'color') renderPaint(); });
  $('pause').addEventListener('click', (e) => {
    const p = e.target.closest('[data-paint]'); if (p) { setPaint(spec.key, +p.dataset.paint); renderPaint(); return; }
    const sn = e.target.closest('[data-snd]'); if (sn) { setSound(spec.key, sn.dataset.snd); renderPaint(); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    const act = a.dataset.act;
    if (act === 'resume') closeModals();
    else if (act === 'events') openModal('events');
    else if (act === 'garage') openModal('garage');
    else if (act === 'map') openModal('mapm');
    else if (act === 'help') openModal('help');
    else if (act === 'music') { audio.setMusic(!audio.musicOn); save.music = audio.musicOn; persist(); a.textContent = `电台：${audio.musicOn ? '开' : '关'}`; }
    else if (act === 'feel') { setFeel(save.feel === 'real' ? 'arcade' : 'real'); againTT(); a.textContent = `手感：${FEEL[save.feel]}`; hud.toast(save.feel === 'real' ? '真实手感：加速、刹车和抓地按实车来，弯前要早点刹车' : '爽快手感：刹车更猛、过弯更快'); }
    else if (act === 'world') goMap(nextMap.id);
    else if (act === 'time') { nextTime(); a.textContent = `时段：${TIMES[save.time][0]}`; G.night = env.update(0, tmpV.set(player.x, player.y, player.z)); applyNight(env.night); draw(); }
    else if (act === 'weather') { nextWeather(); a.textContent = `天气：${WX[save.weather]}`; }
    else if (act === 'cop') { audio.copOn = save.cop = !audio.copOn; persist(); a.textContent = `警用播报：${audio.copOn ? '开' : '关'}`; }
    else if (act === 'dmg') { save.dmg = damage.on = !damage.on; persist(); a.textContent = `车损：${damage.on ? '开' : '关'}`; }
    else if (act === 'photo') { closeModals(); openPhoto(); }
    else if (act === 'restart') { const A = events.active; if (A) startEvent(A.def, !!A.tt); }
    else if (act === 'quit-event') { events.end(); closeModals(); }
    else if (act === 'title') { events.end(true); closeModals(); toTitle(); }
  });
  $('btn-pause').addEventListener('click', () => openModal('pause'));
  $('btn-map').addEventListener('click', toggleMap); $('minimap').addEventListener('click', toggleMap); $('isle').addEventListener('click', toggleMap);
  $('btn-enter').addEventListener('click', () => tryStartMarker());
  $('res-again').addEventListener('click', () => resAct[0]());
  $('res-ok').addEventListener('click', () => resAct[1]());

  const CALM = ['tofu', 'wedding', 'photo']; // 这几个任务要开得稳，不自动切 S 挡
  function startEvent(def, tt = false) {
    closeModals(); damage.repair();
    skills.crash();
    if (!CALM.includes(def.id) && player.box === 'D') { player.box = 'S'; $('btn-box').textContent = 'S 挡'; G.boxBack = true; }
    events.start(def, player, tt);
    if (tt && save.weather === 'auto') weather.dry();
    cam.snap();
    G.state = 'play';
    hud.big(tt ? '影子计时' : def.name);
  }
  const againTT = () => { const A = events.active; if (!A?.tt) return false; startEvent(A.def, true); return true; };
  G.startEvent = startEvent; $('btn-tt').addEventListener('click', () => tryStartMarker(true));
  function tryStartMarker(tt = false) { const d = events.nearMarker; if (d && !events.active && !(tt && (d.mission || d.chase))) startEvent(d, tt); }
  function teleport(x, z, h) { events.end(true); player.place(x, z, h, 0); cam.snap(h); traffic.clearAll(x, z); closeModals(); }

  function renderEvents() {
    const got = events.missions.reduce((n, d) => n + (rec.mis[d.id] || 0), 0); $('mis-sum').textContent = `★ ${got} / ${events.missions.length * 3}`;
    $('mission-list').innerHTML = events.missions.map((d) => { const st = rec.mis[d.id] || 0; return `<div class="ev-card" style="--c:#${d.color.toString(16).padStart(6, '0')}"><h3>${d.name}<small>${d.type}</small></h3><p>${d.desc}</p><p class="ev-goal">${d.goal}${d.car ? ` · 推荐 ${CARS[d.car].name}` : ''}</p><div class="best">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</div><div style="display:flex;gap:8px"><button class="btn primary sm" data-go="${d.id}" type="button">接任务</button><button class="btn ghost sm" data-tp="${d.id}" type="button">开到起点</button></div></div>`; }).join('');
    $('event-list').innerHTML = events.defs.map((d) => {
      const b = rec.best[d.id];
      const best = b ? (d.chase ? `成功 ${b.wins || 1} 次` : `最好成绩：第 ${b.place} 名 · ${fmtTime(b.time)}`) : '还没参加过', tb = !d.chase && events.ghosts.best(d.id);
      return `<div class="ev-card" style="--c:#${d.color.toString(16).padStart(6, '0')}"><h3>${d.name}<small>${d.type}</small></h3><p>${d.desc}</p><div class="best">${best}</div>${d.chase ? '' : `<div class="best tt">影子计时：${tb ? `${tb.m >= 0 ? MEDALS[tb.m][1] + ' ' : ''}${fmtTime(tb.t)}` : '还没有成绩'} · ${spec.name}</div>`}
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary sm" data-go="${d.id}" type="button">立即开始</button>${d.chase ? '' : `<button class="btn ghost sm" data-tt="${d.id}" type="button">影子计时</button>`}<button class="btn ghost sm" data-tp="${d.id}" type="button">开到起点</button></div></div>`;
    }).join('');
    const pr = [];
    for (const t of events.traps) pr.push({ id: t.id, name: t.name, kind: '测速区', v: rec.pr[t.id], unit: 'km/h', th: [140, 190, 240], c: '#3ad7ff', x: t.x, z: t.z, h: Math.atan2(t.dx, t.dz), back: 250 });
    for (const s of events.signs) pr.push({ id: s.id, name: s.name, kind: '危险标志', v: rec.pr[s.id], unit: '米', th: [30, 55, 85], c: '#ffc21a', x: s.ramp.x, z: s.ramp.z, h: Math.atan2(s.ramp.dx, s.ramp.dz), back: 220 });
    for (const z of events.zones) pr.push({ id: z.id, name: z.name, kind: '漂移区', v: rec.pr[z.id], unit: '分', th: [2500, 6000, 12000], c: '#b57bff', x: z.road.x[z.i0], z: z.road.z[z.i0], h: Math.atan2(z.road.dx[z.i0], z.road.dz[z.i0]), back: 60 });
    G._pr = pr;
    $('pr-list').innerHTML = pr.map((p, k) => {
      const st = p.v ? p.th.filter((t) => p.v >= t).length : 0;
      return `<div class="ev-card" style="--c:${p.c}"><h3>${p.name}<small>${p.kind}</small></h3><div class="best">${p.v ? `${fmt(p.v)} ${p.unit} ` : '暂无记录 '}${'★'.repeat(st)}${'☆'.repeat(3 - st)}</div><p>三星门槛：${p.th.map((t) => fmt(t)).join(' / ')} ${p.unit}</p><button class="btn ghost sm" data-pr="${k}" type="button">开过去</button></div>`;
    }).join('');
  }
  $('events').addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]'), tp = e.target.closest('[data-tp]'), pr = e.target.closest('[data-pr]');
    const tt = e.target.closest('[data-tt]'); if (tt) { if (G.fromTitle) enterPlay(); startEvent(events.find(tt.dataset.tt), true); return; }
    if (go) { const d = events.find(go.dataset.go); if (G.fromTitle) enterPlay(); startEvent(d); }
    if (tp) { const d = events.find(tp.dataset.tp); if (G.fromTitle) enterPlay(); teleport(d.start.x - Math.sin(d.start.h) * 30, d.start.z - Math.cos(d.start.h) * 30, d.start.h); }
    if (pr) {
      const p = G._pr[+pr.dataset.pr]; if (G.fromTitle) enterPlay();
      const q = world.roadQuery(p.x - Math.sin(p.h) * p.back, p.z - Math.cos(p.h) * p.back, 3);
      if (q) { const sx = q.road.x[q.i] - q.dz * 3.5 * Math.sign(q.dx * Math.sin(p.h) + q.dz * Math.cos(p.h) || 1), sz = q.road.z[q.i] + q.dx * 3.5 * Math.sign(q.dx * Math.sin(p.h) + q.dz * Math.cos(p.h) || 1); teleport(sx, sz, Math.atan2(p.x - sx, p.z - sz)); }
      else teleport(p.x - Math.sin(p.h) * 60, p.z - Math.cos(p.h) * 60, p.h);
    }
  });

  const garage = (G.garage = createGarage(renderer, quality, {
    save, color: paintOf, sfx: audio.sfx,
    setColor: setPaint, sound: soundOf, setSound,
    use(key) { switchCar(key); audio.sfx('cp'); this.go(); },
    go() { G.fromTitle ? enterPlay() : closeModals(); },
  }));

  // big map
  const bigmap = $('bigmap'), mapView = { x: 0, z: 0, E: HALF };
  let mapFollow = true;
  $('btn-follow').addEventListener('click', () => { mapFollow = !mapFollow; $('btn-follow').textContent = mapFollow ? '看全图' : '跟随我'; renderMap(); });
  function renderMap() {
    const S = bigmap.clientWidth || 600, dpr = Math.min(2, devicePixelRatio || 1), px = Math.round(S * dpr);
    if (bigmap.width !== px) bigmap.width = bigmap.height = px;
    const g = bigmap.getContext('2d');
    // 跟随：以车为中心，地图随车滚动；全岛：地图不动，箭头在上面走
    const E = mapFollow ? HALF * (M.sea ? 0.36 : M.city ? 0.18 : 0.24) : HALF * (M.sea ? 0.8 : 1), lim = Math.max(0, HALF * (M.sea ? 0.84 : 1) - E);
    mapView.E = E; mapView.x = mapFollow ? clamp(player.x, -lim, lim) : 0; mapView.z = mapFollow ? clamp(player.z, -lim, lim) : 0;
    const mc = world.mapCanvas.width / (HALF * 2); g.imageSmoothingQuality = 'high';
    g.drawImage(world.mapCanvas, (mapView.x - E + HALF) * mc, (mapView.z - E + HALF) * mc, E * 2 * mc, E * 2 * mc, 0, 0, px, px);
    const k = px / (E * 2), X = (v) => (v - mapView.x + E) * k, Z = (v) => (v - mapView.z + E) * k;
    const dot = (x, z, c, r) => { g.fillStyle = c; g.beginPath(); g.arc(X(x), Z(z), r * dpr, 0, 7); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 1.5 * dpr; g.stroke(); };
    for (const b of play.boards) if (!b.got && (mapFollow || rec.boards.length >= 15) && Math.hypot(b.x - player.x, b.z - player.z) < (mapFollow ? 600 : 1e9)) { g.fillStyle = '#ff5fa8'; g.fillRect(X(b.x) - 4 * dpr, Z(b.z) - 4 * dpr, 8 * dpr, 8 * dpr); g.strokeStyle = '#fff'; g.lineWidth = dpr; g.strokeRect(X(b.x) - 4 * dpr, Z(b.z) - 4 * dpr, 8 * dpr, 8 * dpr); }
    for (const t of events.traps) dot(t.x, t.z, '#3ad7ff', 5);
    for (const s of events.signs) dot(s.ramp.x, s.ramp.z, '#ffc21a', 5);
    for (const z of events.zones) dot(z.road.x[z.i0], z.road.z[z.i0], '#b57bff', 5);
    g.font = `700 ${12 * dpr}px system-ui`; g.textAlign = 'center';
    for (const m of events.markers) { const d = m.def; dot(d.start.x, d.start.z, '#' + d.color.toString(16).padStart(6, '0'), d.mission ? 6 : 9); if (d.mission && !mapFollow) continue; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3 * dpr; g.strokeText(d.name, X(d.start.x), Z(d.start.z) - 14 * dpr); g.fillText(d.name, X(d.start.x), Z(d.start.z) - 14 * dpr); }
    // 走过的路线、当前赛道、警车都实时画上去
    const A = events.active; g.lineJoin = 'round';
    if (A && A.mission && A.nextCp) dot(A.nextCp.x, A.nextCp.z, '#fff', 7);
    if (A && A.route) { g.strokeStyle = 'rgba(255,138,58,.9)'; g.lineWidth = 3 * dpr; g.beginPath(); for (let i = 0; i < A.route.n; i += 4) { const p = A.route.pts[i]; i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z)); } if (A.route.closed) g.closePath(); g.stroke(); for (const r of A.tt ? A.tt.cars : A.racers) if (r.mesh) dot(r.x, r.z, '#' + r.color.toString(16).padStart(6, '0'), 4); }
    if (G.trail.length > 2) { g.strokeStyle = 'rgba(255,205,110,.95)'; g.lineWidth = 2.4 * dpr; g.setLineDash([5 * dpr, 4 * dpr]); g.beginPath(); G.trail.forEach((p, i) => (i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1])))); g.lineTo(X(player.x), Z(player.z)); g.stroke(); g.setLineDash([]); }
    const W = traffic.wanted, blink = (performance.now() / 200 | 0) % 2;
    if (W.stars > 0) { if (W.search) { g.fillStyle = 'rgba(255,70,90,.22)'; g.beginPath(); g.arc(X(W.lastX), Z(W.lastZ), (60 + Math.min(150, W.unseenT * 12)) * k, 0, 7); g.fill(); } for (const u of traffic.units) if (u.mode === 'chase') dot(u.x, u.z, blink ? '#ff3344' : '#3f7bff', 4.5); const rb = traffic.police.rb; if (rb.on) dot(rb.x, rb.z, '#ffd23a', 5); const h = traffic.police.heli; if (h.g.visible) dot(h.x, h.z, '#fff', 5); }
    const pulse = (performance.now() / 1200) % 1; g.strokeStyle = `rgba(255,255,255,${0.8 * (1 - pulse)})`; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(X(player.x), Z(player.z), (10 + pulse * 18) * dpr, 0, 7); g.stroke();
    g.save(); g.translate(X(player.x), Z(player.z)); g.rotate(Math.PI - player.heading);
    g.fillStyle = '#fff'; g.strokeStyle = '#ff6a3d'; g.lineWidth = 2 * dpr;
    g.beginPath(); g.moveTo(0, -11 * dpr); g.lineTo(7 * dpr, 8 * dpr); g.lineTo(0, 4 * dpr); g.lineTo(-7 * dpr, 8 * dpr); g.closePath(); g.fill(); g.stroke(); g.restore();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `600 ${13 * dpr}px system-ui`;
    const label = (t, x, z) => { g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3 * dpr; g.strokeText(t, X(x), Z(z)); g.fillText(t, X(x), Z(z)); };
    for (const [t, x, z, near] of M.areas) if (!near) label(t, x, z); else if (mapView.E < 800) { dot(x, z, '#c8452e', 3.5); g.fillStyle = 'rgba(255,255,255,.85)'; g.textAlign = 'left'; label(t, x + 100, z + 12); g.textAlign = 'center'; } // 小地点只在放大时标，免得压住村名
  }
  bigmap.addEventListener('click', (e) => {
    const r = bigmap.getBoundingClientRect();
    const wx = mapView.x + (((e.clientX - r.left) / r.width) * 2 - 1) * mapView.E, wz = mapView.z + (((e.clientY - r.top) / r.height) * 2 - 1) * mapView.E;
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
    garage.close(); $('title').classList.remove('show'); $('hud').classList.add('show');
    modals.forEach((m) => $(m).classList.remove('show'));
    G.state = 'play';
    cam.snap();
  }
  // 全屏：不给网页全屏的浏览器就告诉玩家怎么办
  const FS = {
    ios: ['苹果手机的浏览器不让网页自己全屏，把游戏放到主屏幕就行，从图标打开没有地址栏：', ['用 Safari 打开 lonloop.com/games/sundown', '点底部或右上角的<b>分享</b>按钮', '选<b>添加到主屏幕</b>，再从桌面图标打开'], '主屏幕版的存档可能和浏览器里的分开算。'],
    app: ['现在是在聊天软件自带的浏览器里，它不让网页全屏：', ['点右上角的菜单，选<b>在浏览器打开</b>', '安卓：在浏览器里再点一次全屏', '苹果手机：用 Safari 打开后点<b>分享 → 添加到主屏幕</b>，从图标打开'], ''],
    other: ['这个浏览器不让网页全屏，可以这样：', ['换 Chrome、Edge 或手机自带的浏览器打开，再点全屏', '或者在浏览器菜单里选<b>添加到主屏幕</b>，从图标打开'], ''],
  };
  const fs = G.fs = createFullscreen({
    touch: isMobile,
    onChange: () => { fit(); setTimeout(fit, 350); },
    onHelp(k) {
      const [why, steps, note] = FS[k];
      $('fs-why').textContent = why; $('fs-steps').innerHTML = steps.map((s) => `<li>${s}</li>`).join(''); $('fs-note').textContent = note;
      if (G.state === 'title') modals.forEach((m) => $(m).classList.toggle('show', m === 'fshelp')); else openModal('fshelp');
    },
  });
  $('btn-start').addEventListener('click', () => { fs.auto(); enterPlay(); });
  $('btn-garage-t').addEventListener('click', () => { audio.unlock(); openModal('garage'); });
  $('btn-help-t').addEventListener('click', () => { modals.forEach((m) => $(m).classList.toggle('show', m === 'help')); });
  addEventListener('pointerdown', () => audio.unlock(), { once: false });
  addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true });
  document.addEventListener('visibilitychange', () => { audio.sleep(document.hidden); if (document.hidden && G.state === 'play') openModal('pause'); });

  // ---------- autopilot (test hook / attract mode) ----------
  const ap = { stuck: 0, rev: 0, sgn: 1 };
  function autopilot(dt) {
    const P = player, A = events.active;
    let tx, tz, vt;
    if (A && A.th) { const T = A.th, gap = Math.hypot(T.x - P.x, T.z - P.z); if (gap < 45 || T.d < A.pd) { tx = T.x + Math.sin(T.h) * 2; tz = T.z + Math.cos(T.h) * 2; vt = T.v + (T.d < A.pd ? -8 : gap > 15 ? 12 : 7); } }
    if (tx !== undefined) { /* 追赃车 */ } else if (A && A.route) {
      const rq = (A.mission ? !A.fixed : world.map.city && !A.route.closed && !A.def.offroad) && world.roadQuery(P.x, P.z, 1), w = rq ? rq.road : null, o = routeAt(A.route, A.pd + 7 + P.speed * 0.32, w && rq.dist < w.width / 2 ? (w.kind === 'expwy' ? 6.8 : w.width < 8 ? 1.3 : 2.9) : 0, {});
      tx = o.x; tz = o.z; vt = A.route.spd[o.i] * (P.sim ? Math.min(0.92, Math.sqrt(P.spec.sim.mu * 7.4 / A.route.latA)) : 0.92); if (P.sim && !P.onRoad && !A.def.offroad) vt = Math.min(vt, 16);
      if (A.mission && A.list) vt = Math.min(vt, A.cap || 99, (A.slow < 20 ? A.slow * 0.7 : 14) + Math.max(0, A.route.len - A.pd - 4) * 0.32);
    } else if (A && A.nextCp) { tx = A.nextCp.x; tz = A.nextCp.z; vt = Math.min(24, 9 + Math.hypot(tx - P.x, tz - P.z) * 0.35); } else {
      const q = world.roadQuery(P.x, P.z, 2);
      if (q) {
        const sgn = (q.dx * Math.sin(P.heading) + q.dz * Math.cos(P.heading)) >= 0 ? 1 : -1;
        let j = q.i + sgn * Math.round((14 + P.speed * 0.6) / 3);
        if (!q.road.closed && (j < 0 || j >= q.road.n)) j = clamp(j, 0, q.road.n - 1);
        j = ((j % q.road.n) + q.road.n) % q.road.n;
        tx = q.road.x[j] - q.road.dz[j] * 3.5 * sgn; tz = q.road.z[j] + q.road.dx[j] * 3.5 * sgn;
        vt = q.road.def.base ? q.road.def.base * 1.2 : q.road.kind === 'town' ? 18 : q.road.kind === 'pass' ? 20 : 32;
      } else { tx = world.hub.x; tz = world.hub.z; vt = 20; }
    }
    // 前面有慢车：旁边空着就绕过去，不空就跟着
    if (!(A && A.th)) { const sx = Math.sin(P.heading), cx = Math.cos(P.heading), look = 14 + P.speed * 1.5, rel = traffic.cars.map((c) => { const dx = c.x - P.x, dz = c.z - P.z; return [dx * sx + dz * cx, -dx * cx + dz * sx, c.vx * sx + c.vz * cx]; }), a = rel.filter((c) => c[0] > 2 && c[0] < look && Math.abs(c[1]) < 2.5 && c[2] < P.speed).sort((x, y) => x[0] - y[0])[0];
      if (a) { const q = world.roadQuery(P.x, P.z, 2), free = (o) => !rel.some((c) => c[0] > -7 && c[0] < look + 25 && Math.abs(c[1] - o) < 2.2), side = [-3.5, 3.5].find((o) => { if (!q || !free(o)) return false; const x = P.x - cx * o, z = P.z + sx * o; const r = world.roadQuery(x, z, 2); return r && r.dist < r.road.width / 2 - 1.4; }); if (side) { tx -= cx * side; tz += sx * side; } else vt = Math.min(vt, Math.max(0, a[2]) + (a[0] - 8) * 0.55); } }
    const diff = wrapAngle(Math.atan2(tx - P.x, tz - P.z) - P.heading);
    const inp = { steer: clamp(-diff * 2.2, -1, 1), throttle: P.speed < vt && !(P.sim && Math.abs(P.slip) > 0.3) ? 1 : 0, brake: P.speed > vt + 6 ? 1 : 0, handbrake: false, nitro: P.speed < vt - 10 && Math.abs(diff) < 0.1 };
    if (P.speed < 1.5 && !P.frozen) ap.stuck += dt; else ap.stuck = 0;
    if (ap.stuck > 1.5) { ap.rev = 1.2; ap.stuck = 0; }
    if (ap.rev > 0) { ap.rev -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = -inp.steer; }
    return inp;
  }

  // ---------- camera ----------
  const cam = (G.cam = createCamera(camera, $('c'), world, player, () => mesh)); let back = false;
  const pendingView = params.get('view') || save.view; cam.set(VIEWS.some((v) => v[0] === pendingView) && pendingView !== 'cockpit' ? pendingView : 'near');
  if (pendingView === 'cockpit') (mesh.userData.loading || Promise.resolve()).then(() => cam.set('cockpit'));
  const viewName = () => VIEWS.find((v) => v[0] === cam.mode)[1];
  function pickView(m) { if (m ? cam.set(m) : cam.next()) { save.view = cam.mode; persist(); hud.toast(`视角：<b>${viewName()}</b>`); } else hud.toast('这个画质下没有车内视角'); }
  $('btn-view').addEventListener('click', () => pickView());

  function resetToRoad() {
    let q = world.roadQuery(player.x, player.z, 3);
    if (!q) { let bd = 1e18; for (const r of world.roads) for (let i = 0; i < r.n; i += 4) { const d = (r.x[i] - player.x) ** 2 + (r.z[i] - player.z) ** 2; if (d < bd) { bd = d; q = { road: r, i, dx: r.dx[i], dz: r.dz[i] }; } } }
    const r = q.road, i = q.i;
    const sgn = (r.dx[i] * Math.sin(player.heading) + r.dz[i] * Math.cos(player.heading)) >= 0 ? 1 : -1;
    player.place(r.x[i] - r.dz[i] * 3.5 * sgn, r.z[i] + r.dx[i] * 3.5 * sgn, Math.atan2(r.dx[i] * sgn, r.dz[i] * sgn), 0);
    cam.snap();
  }

  // ---------- 拍照、倒带 ----------
  const photo = (G.photoMode = createPhoto({ G, camera, canvas: $('c'), world, player, draw, hud, audio })); let photoView = null;
  function openPhoto() { if (G.state !== 'play' || play.rewinding) return; photoView = cam.mode; if (cam.inside) { cam.set('near'); cam.update(0.001, false); } G.state = 'photo'; photo.open(); mirror.hide(); }
  G.closePhoto = () => { photo.close(); G.state = 'play'; camera.near = 0.4; if (photoView) cam.set(photoView); cam.snap(player.heading); };
  let rwHold = false; { const b = $('btn-rw'), on = (e) => { e.preventDefault(); if (againTT()) return; if (!play.canRewind()) { hud.toast(traffic.wanted.stars ? '被通缉的时候不能倒带' : '还没有可以倒的画面', 'bad'); return; } rwHold = true; }, off = () => (rwHold = false); b.addEventListener('pointerdown', on); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(k, off); }
  function honk() { audio.sfx('horn'); play.challenge(); }
  $('duel-tip').addEventListener('click', honk);

  // ---------- simulation ----------
  const tmpV = new THREE.Vector3(), cruiseInp = {};
  function simulate(dt) {
    player.vgear = !!spec.ev && soundOf(spec.key) !== 'ev';
    let inp = AUTOPLAY ? autopilot(dt) : input.state;
    if (cruise) { if (inp.brake > 0 || inp.handbrake || player.speed < 5) setCruise(0); else if (inp.throttle <= 0) { inp = Object.assign(cruiseInp, inp, { throttle: clamp(0.22 + (cruise - player.forwardSpeed) * 0.35, 0, 0.8), analog: true }); } }
    G.lastInput = inp;
    player.update(dt, inp);
    const night = env.night;
    { const A = events.active; traffic.thin = !!(A && A.route && (!A.mission || A.def.id === 'bomb')); } // 城里比赛时赛道上的车少刷一点
    traffic.update(dt, player, camera); updateCrime(dt);
    events.update(dt, player, { resetPressed: input.wasPressed('KeyR') && !!events.active });
    const q = player.onRoad ? world.roadQuery(player.x, player.z, 1) : null;
    let wrongWay = false;
    if (q) { const sgn = (q.dx * player.vx + q.dz * player.vz) >= 0 ? 1 : -1; wrongWay = q.side * sgn < -1.8; }
    skills.update(dt, player, { wrongWay }); play.update(dt); life.update(dt, player);
    world.breakables.update(dt, player.x, player.z); world.updateFelled(dt, player.x, player.z); world.camPos = camera.position; world.updateScene?.(dt, env.night);
    if (player.inWater > 1.3 || Math.abs(player.x) > HALF - 20 || Math.abs(player.z) > HALF - 20) {
      hud.toast(player.inWater > 1.3 ? (M.sea ? '掉进海里了，送你回到路上' : '掉进水里了，送你回到路上') : '前面出地图了，送你回到路上', 'bad'); skills.crash();
      if (events.active && events.active.route) { const o = routeAt(events.active.route, Math.max(0, events.active.pd - 20), 0, {}); player.place(o.x, o.z, Math.atan2(o.dx, o.dz), 0); } else resetToRoad();
    }
    // particles
    const fx = Math.sin(player.heading), fz = Math.cos(player.heading), rx = -fz, rz = fx;
    const skid = (player.drifting || (G.lastInput.handbrake && player.speed > 5) || (G.lastInput.brake && player.forwardSpeed > 15)) && player.contact;
    G.skid = skid ? Math.min(1, player.speed / 25) : 0;
    if ((skid || (!player.onRoad && player.speed > 12 && player.contact)) && Math.random() < 0.7) {
      const col = player.onRoad ? (night > 0.5 ? 0x8890a0 : 0xe8e8e8) : weather.wet > 0.5 ? 0x7a6a54 : 0xc8a878;
      for (const s of [-1, 1]) puff(player.x - fx * 1.6 + rx * s * 0.8, player.y + 0.4, player.z - fz * 1.6 + rz * s * 0.8, col, player.onRoad ? 2.2 : 1.9, player.onRoad ? 1.3 : 0.9, player.onRoad ? 0.4 : 0.26);
    }
    if (weather.road > 0.35 && player.onRoad && player.contact && player.speed > 14 && Math.random() < 0.8) { const s = Math.random() < 0.5 ? -1 : 1; puff(player.x - fx * 2 + rx * s * 0.75, player.y + 0.35, player.z - fz * 2 + rz * s * 0.75, night > 0.5 ? 0x5a626c : 0xb9c2ca, 0.7 + player.speed * 0.022, 0.6, 0.22); }
    void tmpV;
  }

  // ---------- 后视镜（只在被追捕时出现）----------
  const mirror = (() => {
    const el = $('mirror'); if (quality === 'low') return { render() {}, hide() {} };
    const rt = new THREE.WebGLRenderTarget(720, 200, { type: THREE.HalfFloatType, samples: 2 }), cam = new THREE.PerspectiveCamera(24, 3.6, 0.5, 900);
    const oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), os = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(-2, 2), new THREE.MeshBasicMaterial({ map: rt.texture, depthTest: false, side: THREE.DoubleSide, fog: false })); os.add(q);
    let n = 0, on = false;
    return {
      hide() { if (on) { on = false; el.classList.remove('show'); } },
      render() {
        if (!on) { on = true; el.classList.add('show'); }
        if (n++ % 2 === 0) {
          const P = player, fx = Math.sin(P.heading), fz = Math.cos(P.heading);
          cam.position.set(P.x - fx * 1.2, P.y + 1.75, P.z - fz * 1.2); cam.lookAt(P.x - fx * 30, P.y + 1.1, P.z - fz * 30);
          showBody(false); const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
          renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
          renderer.shadowMap.autoUpdate = au; showBody(true);
        }
        const r = el.getBoundingClientRect(), y = innerHeight - r.bottom;
        renderer.autoClear = false; renderer.setScissorTest(true); renderer.setScissor(r.left, y, r.width, r.height); renderer.setViewport(r.left, y, r.width, r.height);
        renderer.render(os, oc); renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.autoClear = true;
      },
    };
  })();

  let last = performance.now();
  let fpsT = 0, fpsN = 0;
  let slow = 0; // 连续几秒低于 40 帧就把渲染分辨率降一档
  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.05, (now - last) / 1000); last = now;
    fpsT += rawDt; fpsN++; if (fpsT > 1) { G.fps = Math.round(fpsN / fpsT); fpsT = 0; fpsN = 0; slow = G.state === 'play' && !document.hidden && G.fps < 40 ? slow + 1 : 0; if (slow >= 4 && renderer.getPixelRatio() > 0.8 && !params.has('fixres')) { slow = 0; renderer.setPixelRatio(Math.max(0.8, renderer.getPixelRatio() * 0.8)); renderer.setSize(innerWidth, innerHeight, false); } }
    input.update(rawDt); pumpCrush();
    if (garage.open) {
      if (input.wasPressed('Escape')) { if (G.fromTitle) { garage.close(); $('garage').classList.remove('show'); $('t-car').textContent = spec.name; $('t-credits').textContent = fmt(save.credits); } else closeModals(); }
      if (input.wasPressed('ArrowUp') || input.wasPressed('ArrowLeft')) garage.next(-1);
      if (input.wasPressed('ArrowDown') || input.wasPressed('ArrowRight')) garage.next(1);
      if (garage.open) { document.body.classList.remove('cop'); garage.render(rawDt); audio.update({ rpm: 0, throttle: 0, speed: 0, skid: 0, siren: 0, paused: true }); input.endFrame(); return; }
    }
    if (G.state === 'title') {
      const t = now / 1000 * 0.04;
      camera.position.set(Math.cos(t) * 620 + 200, 150, Math.sin(t) * 620 + 200);
      camera.lookAt(150, 20, 150);
      camera.fov = 55; camera.updateProjectionMatrix();
      traffic.update(rawDt, player, camera);
      env.update(rawDt * 0.15, camera.position); world.updateNature(rawDt, camera.position.x, camera.position.z);
      applyNight(env.night);
      draw();
      if (input.wasPressed('Enter')) enterPlay();
      input.endFrame();
      return;
    }
    if (G.state === 'photo') {
      photo.update(rawDt, input); if (input.wasPressed('Escape') || input.wasPressed('KeyF')) G.closePhoto(); if (input.wasPressed('Enter')) photo.save();
      env.update(0, tmpV.set(player.x, player.y, player.z)); applyNight(env.night); weather.update(0, camera); world.updateNature(rawDt * 0.2, camera.position.x, camera.position.z);
      audio.update({ rpm: 0, throttle: 0, speed: 0, skid: 0, siren: 0, paused: true }); draw(); input.endFrame(); return;
    }
    if (G.state === 'play') {
      if (input.wasPressed('Escape') && mapOpen()) closeModals(); else if (input.wasPressed('Escape') || input.wasPressed('KeyP')) openModal('pause');
      if (input.wasPressed('KeyM')) toggleMap();
      if (input.wasPressed('KeyC')) pickView();
      for (let k = 0; k < VIEWS.length; k++) if (input.wasPressed('Digit' + (k + 1))) pickView(VIEWS[k][0]);
      if (input.wasPressed('KeyK')) fixCar();
      if (input.wasPressed('KeyV')) nextPaint();
      if (input.wasPressed('KeyL')) nextSound();
      if (input.wasPressed('KeyT')) nextTime();
      if (input.wasPressed('KeyG')) setBox(player.box === 'D' ? 'S' : 'D');
      if (input.wasPressed('KeyX')) { if (cruise) setCruise(0); else if (player.forwardSpeed > 8) { setCruise(player.forwardSpeed); hud.toast(`定速巡航 <b>${Math.round(cruise * 3.6)} km/h</b>，踩刹车退出`); } }
      if (input.wasPressed('KeyH')) honk();
      if (input.wasPressed('KeyY')) nextWeather();
      if (input.wasPressed('KeyF')) { input.endFrame(); openPhoto(); return; }
      if (input.wasPressed('KeyN')) { audio.setMusic(!audio.musicOn); save.music = audio.musicOn; persist(); hud.toast(`电台${audio.musicOn ? '开' : '关'}`); }
      if (input.wasPressed('Enter') || input.wasPressed('KeyE')) tryStartMarker();
      if (input.wasPressed('KeyJ')) tryStartMarker(true);
      if (input.wasPressed('Backspace')) againTT();
      if (input.wasPressed('KeyR') && !events.active) { resetToRoad(); hud.toast('回到路上'); }
      back = input.held('KeyB');
      let sdt = rawDt; if (slowmo > 0) { slowmo -= rawDt; sdt *= 0.32; }
      if ((input.held('Backspace') || rwHold) && !events.active?.tt) { if (!play.rewind(rawDt)) { if (input.wasPressed('Backspace')) hud.toast(traffic.wanted.stars ? '被通缉的时候不能倒带' : '还没有可以倒的画面', 'bad'); rwHold = false; simulate(sdt); } }
      else { if (play.rewinding) play.release(); for (let k = 0; k < timeScale; k++) simulate(sdt); }
      weatherStep(rawDt * timeScale);
      updateSparks(sdt); damage.update(sdt);
      G.night = env.update(rawDt * timeScale, tmpV.set(player.x, player.y, player.z));
      applyNight(env.night);
      player.applyTo(mesh);
      mesh.userData.flames.visible = player.nitroOn;
      if (player.nitroOn) mesh.userData.flames.scale.set(1, 1, 0.75 + Math.random() * 0.5);
      mesh.userData.tailMat.emissiveIntensity = G.lastInput.brake > 0 && player.forwardSpeed > 0.5 ? 3 : 0.35 + Math.max(env.night, weather.mist, weather.wet * 0.6) * 0.8;
      cam.update(Math.min(0.1, rawDt * timeScale), back); world.updateNature(rawDt, camera.position.x, camera.position.z);
      speedFx.style.opacity = clamp((player.speed - 30) / 45, 0, 1) * (player.nitroOn ? 1 : 0.7);
      const tl = G.trail[G.trail.length - 1], td = tl ? Math.hypot(tl[0] - player.x, tl[1] - player.z) : 99;
      if (td > 250) G.trail.length = 0; if (td > 10) { G.trail.push([player.x, player.z]); if (G.trail.length > 500) G.trail.shift(); }
      hud.update(G, rawDt); if (mapOpen()) renderMap();
      const bl = mesh.getObjectByName('blob'); if (bl) bl.visible = player.y - world.groundY(player.x, player.z, player.y) < 0.35;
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
      p.s.material.opacity = (1 - k) * p.op * clamp((p.s.position.distanceTo(camera.position) - 1.5) / 5, 0, 1);
    }
    const W = traffic.wanted, playing = G.state === 'play', chase = playing && W.stars > 0;
    document.body.classList.toggle('cop', chase && !W.search && W.nearest < 70); 
    audio.update({ rain: weather.wet, sound: soundOf(spec.key), gear: player.gear, pan: W.pan, closing: W.closing, yelp: W.nearest < 45, search: W.search, heli: playing ? W.heliNear : 0, heat: chase ? W.stars : 0, rpm: player.rpm, throttle: player.ped, open: player.box === 'S' || player.frozen || player.nitroOn ? 1 : Math.min(1, 0.1 + 0.95 * Math.pow(player.ped, 3)), inside: cam.inside, onRoad: player.onRoad, speed: player.speed, skid: G.skid || 0, siren: chase ? clamp(1 - (W.nearest || 999) / 260, W.search ? 0.05 : 0.12, 1) : 0, paused: G.state !== 'play' });
    draw();
    if (chase && !back && cam.mode !== 'top' && cam.mode !== 'cine') mirror.render(rawDt); else mirror.hide();
    input.endFrame();
  }
  const bulbOff = new THREE.Color(0x777777), bulbOn = new THREE.Color(0xffe2a8);
  function applyNight(n) {
    const dim = Math.max(n, weather.mist * 0.55, weather.storm * 0.6, weather.wet * 0.3); // 雾里雨里也开灯
    traffic.halos.update(Math.min(1, Math.max(n, weather.mist * 0.8, weather.storm * 0.7, weather.wet * 0.4)), weather.mist, camera, renderer);
    world.windowMat.emissiveIntensity = n * 1.1;
    for (const m of world.lampMats) m.color.copy(bulbOff).lerp(bulbOn, n);
    world.poolMat.opacity = n * 0.6; if (world.poolMat2) world.poolMat2.opacity = n * 0.75;
    head.intensity = Math.max(n, dim * 0.22) * 420 * damage.beam; head.position.x = damage.side;
    mesh.userData.headMat.emissiveIntensity = 0.5 + dim * 3;
    renderer.toneMappingExposure = 1.0 + n * 0.25;
  }

  $('loading').classList.remove('show');
  G.state = 'title';
  toTitle();
  if (params.has('quick') || AUTOPLAY || params.get('event')) {
    enterPlay();
    const ev = params.get('event') && events.find(params.get('event'));
    if (ev) startEvent(ev);
  }
  requestAnimationFrame(frame);
  G.ready = true;
  // 空闲时预热：警车 / 对手的简模先加载好，着色器先编译好，第一次遇到时不卡顿
  setTimeout(() => { for (const c of Object.values(CARS)) if (c.model) loadModel(c.model, 1).catch(() => {}); renderer.compileAsync(scene, camera).catch(() => {}); }, 2500);
}
boot().catch((e) => { console.error(e); $('ld-txt').textContent = '加载失败：' + e.message; });
