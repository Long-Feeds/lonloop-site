// 落日狂飙 — 3D 展厅车库：转台、影棚灯光、地面倒影、拖动旋转，右侧选车、左侧参数与换色
import * as THREE from '../vendor/three.module.min.js';
import { CARS, buildCar, paintsOf } from './cars.js?v=9dfedc65';
import { modelReady } from './carmodel.js?v=9dfedc65';
import { ENGINES, MATCH, REAL } from './engine.js?v=9dfedc65';
import { clamp } from './noise.js?v=9dfedc65';

const $ = (id) => document.getElementById(id);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

/** 换色条：原厂色 + 自定义取色；车库和暂停菜单共用 */
export function paintUI(key, col) {
  const P = paintsOf(key), hit = P.find((p) => p[1] === col);
  return `<div class="g-ph"><b>车身颜色</b><small>${hit ? hit[0] : '自定义 ' + hex(col).toUpperCase()}</small></div><div class="g-paints">${P.map(([n, h]) => `<button type="button" class="${h === col ? 'on' : ''}" data-paint="${h}" title="${n}" aria-label="${n}" style="--c:${hex(h)}"></button>`).join('')}<label class="g-pick ${hit ? '' : 'on'}" title="自己调一个颜色"><input type="color" value="${hex(col)}" aria-label="自定义颜色" /></label></div>`;
}
/** 声浪选择条：点一下就换并试听；电车多一个「电机原声」 */
// 原装声音：燃油车是自己的发动机，电车就是安静的电机；其余都算选装
export const stockSound = (key) => (CARS[key].ev ? 'ev' : MATCH[key] || 'i4');
export const soundsOf = (key) => [...new Set([stockSound(key), MATCH[key], ...Object.keys(ENGINES)])].filter(Boolean);
export const soundInfo = (id) => (ENGINES[id] ? { name: ENGINES[id].name, note: ENGINES[id].note + (REAL.includes(id) ? ' · 真车录音' : ' · 合成声') } : null) || { name: '电机原声', note: '电车原装：安静、线性，只有电机和路噪' };
export function soundUI(key, cur) {
  return `<div class="g-ph"><b>声浪</b><small>${cur === stockSound(key) ? '原装' : '选装'} · ${soundInfo(cur).note}</small></div><div class="g-snds">${soundsOf(key).map((id) => `<button type="button" class="${id === cur ? 'on' : ''}" data-snd="${id}" aria-pressed="${id === cur}">${soundInfo(id).name}</button>`).join('')}</div>`;
}
export function createGarage(renderer, quality, api) {
  const hi = quality !== 'low';
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x23262d);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 120);
  // 影棚环境：两条长顶灯 + 侧面柔光箱，漆面高光线就是它们的倒影
  const e = new THREE.Scene(), box = (x, y, z, w, h, d, c, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); e.add(m); };
  box(0, 6, 0, 40, 14, 40, 0x7d8694, 0.62); box(0, -1, 0, 38, 0.1, 38, 0x2a2c32, 0.6);
  box(-3.6, 8.6, 0, 1.7, 0.1, 17, 0xffffff, 10); box(3.6, 8.6, 0, 1.7, 0.1, 17, 0xffffff, 10); box(0, 4.2, 18, 15, 2.6, 0.1, 0xfff0e0, 3); box(0, 4.2, -18, 15, 2.6, 0.1, 0xdfe9ff, 2.6); box(18, 3, 0, 0.1, 1.8, 20, 0xffe3c4, 2.4); box(-18, 3, 0, 0.1, 1.8, 20, 0xcfe0ff, 2.4);
  let env = null;
  const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(-3, 9, 4); scene.add(sun);
  if (hi) { sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 }); sun.shadow.radius = 6; sun.shadow.bias = -0.0005; }
  // 地面与背景灯带
  const fade = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = g.createRadialGradient(128, 128, 4, 128, 128, 128); r.addColorStop(0, '#8b9099'); r.addColorStop(0.2, '#646872'); r.addColorStop(1, '#6d717a'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: fade, transparent: true, opacity: hi ? 0.84 : 1, depthWrite: !hi })); floor.renderOrder = 1; scene.add(floor);
  if (hi) { const sh = new THREE.Mesh(new THREE.CircleGeometry(8, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.4 })); sh.position.y = 0.004; sh.receiveShadow = true; sh.renderOrder = 2; scene.add(sh); }
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.5, 3.54, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff9a4a, transparent: true, opacity: 0.8 })); ring.position.y = 0.012; ring.renderOrder = 3; scene.add(ring);
  // 背墙：中间亮、四周暗的渐变，深色车身也能看清轮廓
  const wall = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 d; void main(){ float h = d.y; vec3 c = mix(vec3(.040,.046,.058), vec3(.16,.175,.21), exp(-pow(h*4.2-.25,2.))); gl_FragColor = vec4(c,1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' })); wall.renderOrder = -5; scene.add(wall);
  const table = new THREE.Group(); scene.add(table);

  let car = null, refl = null, sel = null, yaw = 0.72, pitch = 0.17, vyaw = 0.22, drag = null, dist = 1, open = false;
  function show(key) {
    if (car) { table.remove(car); if (refl) table.remove(refl); refl = null; }
    const c = CARS[key]; sel = key;
    const me = (car = buildCar(c, api.color(key), { quality, blob: !hi })); table.add(me);
    const done = () => {
      if (car !== me) return; me.traverse((o) => { if (o.isMesh) o.castShadow = hi; });
      me.userData.headMat.emissiveIntensity = 2.2; me.userData.tailMat.emissiveIntensity = 1.3;
      (me.userData.driver || []).forEach((o) => (o.visible = false)); // 展台上不坐人
      me.userData.wheels.slice(0, 2).forEach((w) => (w.steer.rotation.y = 0.32));
      if (hi) { const keep = me.userData; me.userData = {}; refl = me.clone(true); me.userData = keep; refl.scale.y = -1; refl.traverse((o) => { o.castShadow = false; if (o.name === 'badges' || o.renderOrder === 1 && o.name !== 'glass') o.visible = false; else if (o.name === 'glass') o.renderOrder = 0; }); table.add(refl); }
      $('g-load').classList.remove('show');
    };
    if (me.userData.loading) { $('g-load').classList.add('show'); me.userData.loading.then(done); } else done();
    renderUI();
  }
  // ---- 界面 ----
  const GROUPS = [['国产车', ['su7', 'yu7gt', 'ultra', 'u9', 'zeekr001', 'lynk03', 'tank300', 'hongguang']], ['旅行车', ['lynk07gt', 'et5t', 'rs6']], ['超跑', ['revuelto', 'sf90', 'mc750s', 'gt3rs']]];
  const ORDER = GROUPS.flatMap((g) => g[1]);
  const max = { top: 98, accel: 19, grip: 13 };
  function renderUI() {
    const s = api.save, c = CARS[sel], cur = s.car === sel;
    const item = (k) => `<button type="button" class="g-item ${k.key === sel ? 'on' : ''}" data-car="${k.key}"><img src="./models/${k.key}.webp" alt="" width="240" height="110" loading="lazy" /><span><b>${k.name}</b><small>${s.car === k.key ? '正在开' : ''}</small></span></button>`;
    const box = $('g-list'), top = box.scrollTop, left = box.scrollLeft;
    box.innerHTML = GROUPS.map(([n, ks]) => `<h4>${n}</h4>${ks.map((k) => item(CARS[k])).join('')}`).join(''); box.scrollTop = top; box.scrollLeft = left;
    const bar = (n, v, t) => `<div class="stat"><span>${n}</span><div class="bar"><i style="width:${Math.round(clamp(v, 0.05, 1) * 100)}%"></i></div><em>${t}</em></div>`;
    const col = api.color(sel) ?? c.color;
    $('g-info').innerHTML = `<div class="g-en">${c.en}</div><h3>${c.name}</h3><div class="g-type">${c.type}</div><p>${c.desc}</p>${c.info ? `<p class="g-real">实车：${c.info}</p>` : ''}
      ${bar('极速', c.top / max.top, `${Math.round(c.top * 3.6)} km/h`)}${bar('加速', c.accel / max.accel, (c.accel / 1.9).toFixed(1))}${bar('抓地', c.grip / max.grip, (c.grip / 1.3).toFixed(1))}${bar('越野', c.offroad, (c.offroad * 10).toFixed(1))}
      ${paintUI(sel, col)}
      ${soundUI(sel, api.sound(sel))}
      <div class="g-act"><button class="btn primary sm" data-act="${cur ? 'go' : 'use'}" type="button">${cur ? '开出去' : '开这辆'}</button></div>`;
    const on = $('g-info').querySelector('.g-snds .on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - on.parentNode.offsetLeft - 60; // 选中的滑到看得见的位置
  }
  $('garage').addEventListener('click', (ev) => {
    const it = ev.target.closest('[data-car]'), p = ev.target.closest('[data-paint]'), a = ev.target.closest('[data-act]');
    if (it && it.dataset.car !== sel) { show(it.dataset.car); api.sfx('skill'); }
    if (p) { const h = +p.dataset.paint; api.setColor(sel, h); car.userData.paint?.color.setHex(h); renderUI(); }
    const sn = ev.target.closest('[data-snd]'); if (sn) { const y = $('g-info').scrollTop; api.setSound(sel, sn.dataset.snd); renderUI(); $('g-info').scrollTop = y; }
    if (a) { api[a.dataset.act](sel); if (open) renderUI(); }
  });
  $('garage').addEventListener('input', (ev) => { if (ev.target.type !== 'color') return; const h = parseInt(ev.target.value.slice(1), 16); api.setColor(sel, h); car.userData.paint?.color.setHex(h); $('g-info').querySelector('.g-ph small').textContent = '自定义 ' + ev.target.value.toUpperCase(); });
  $('garage').addEventListener('change', (ev) => { if (ev.target.type === 'color') renderUI(); });
  // ---- 拖动 / 缩放 ----
  const el = $('garage');
  el.addEventListener('pointerdown', (ev) => { if (ev.target !== el) return; drag = { x: ev.clientX, y: ev.clientY }; el.setPointerCapture(ev.pointerId); });
  el.addEventListener('pointermove', (ev) => { if (!drag) return; const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y; drag = { x: ev.clientX, y: ev.clientY }; yaw -= dx * 0.007; vyaw = clamp(-dx * 0.3, -3, 3); pitch = clamp(pitch + dy * 0.004, 0.03, 0.75); });
  const up = () => (drag = null); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (ev) => { if (ev.target === el) dist = clamp(dist * (1 + ev.deltaY * 0.001), 0.55, 1.3); }, { passive: true });

  const G = {
    get open() { return open; }, get sel() { return sel; }, renderUI,
    show(key) { open = true; dist = 1; yaw = -0.98; document.body.classList.add('garage'); show(key); },
    close() { open = false; document.body.classList.remove('garage'); if (car) { table.remove(car); if (refl) table.remove(refl); car = refl = null; } },
    next(d) { show(ORDER[(ORDER.indexOf(sel) + d + ORDER.length) % ORDER.length]); const on = el.querySelector('.g-item.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
    render(dt) {
      if (!env) { env = new THREE.PMREMGenerator(renderer).fromScene(e, 0.008, 0.1, 100); scene.environment = env.texture; scene.environmentIntensity = 0.95; }
      if (!drag) { vyaw += (0.15 - vyaw) * Math.min(1, dt * 1.5); yaw += vyaw * dt; }
      const w = innerWidth, h = innerHeight, port = h > w, r = $('g-list').getBoundingClientRect(), l = $('g-info').getBoundingClientRect();
      const x0 = port ? 0 : l.right, x1 = port ? w : r.left, y1 = port ? Math.min(l.top, r.top) : h, fw = Math.max(200, x1 - x0), fh = Math.max(160, y1 - 50);
      // 让车身正好占满两块面板之间的空白
      const need = Math.max(5.7 / (fw / h), 2.9 / (fh / h)), d = (need / 2 / Math.tan(camera.fov * Math.PI / 360) + 1.4) * dist;
      camera.aspect = w / h; camera.setViewOffset(w, h, -((x0 + x1) / 2 - w / 2), -((50 + y1) / 2 - h / 2), w, h);
      camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, 0.62 + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d); camera.lookAt(0, 0.58, 0);
      const ex = renderer.toneMappingExposure; renderer.toneMappingExposure = 1; renderer.render(scene, camera); renderer.toneMappingExposure = ex;
    },
    ready: (key) => !CARS[key].model || !!modelReady(CARS[key].model, 0),
  };
  return G;
}
