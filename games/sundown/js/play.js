// 落日狂飙 — 自由玩法：倒带、等级、奖励牌、发现道路、路上随手约车
import * as THREE from '../vendor/three.module.min.js';
import { CARS } from './cars.js?v=d11dac6a';
import { HALF, M } from './world.js?v=d11dac6a';
import { rng, clamp, wrapAngle } from './noise.js?v=d11dac6a';

const TITLES = [[1, '新手上路'], [4, '通勤老手'], [8, '山路常客'], [13, '老司机'], [19, '赛道熟客'], [26, '传奇车手'], [35, '车神']];
const need = (lv) => Math.round(900 * Math.pow(lv, 1.18) / 50) * 50; // 从 lv 升到下一级要的经验
export const titleOf = (lv) => TITLES.reduce((t, x) => (lv >= x[0] ? x[1] : t), TITLES[0][1]);

export function createPlay({ G, scene, world, player, traffic, events, hud, audio, skills, save, rec, persist }) {
  const $ = (id) => document.getElementById(id);

  // ---------- 等级 ----------
  save.lv = save.lv || 1; save.xp = save.xp || 0;
  const showLv = () => { $('lv').innerHTML = `<b>Lv ${save.lv}</b><i style="transform:scaleX(${clamp(save.xp / need(save.lv), 0, 1)})"></i>`; };
  function xp(n, why) {
    n = Math.round(n); if (!(n > 0)) return; save.xp += n; let up = 0; while (save.xp >= need(save.lv)) { save.xp -= need(save.lv); save.lv++; up++; }
    if (why) hud.toast(`${why} <b>+${n}</b> 经验`, 'blue');
    if (up) { const c = 500 * save.lv; save.credits += c; const was = titleOf(save.lv - up), now = titleOf(save.lv); hud.big(`升到 ${save.lv} 级`, 'blue'); hud.toast(now !== was ? `新称号：<b>${now}</b> · +${c} 金币` : `升级奖励 <b>+${c}</b> 金币`, 'good'); audio.sfx('win'); }
    persist(); showLv();
  }
  showLv();

  // ---------- 发现道路 ----------
  rec.roads = rec.roads || []; let roadT = 0;
  function discover(dt) {
    if ((roadT -= dt) > 0) return; roadT = 0.5; const q = world.roadQuery(player.x, player.z, 1); if (!q || q.dist > q.road.width / 2 || player.speed < 4 || events.active) return;
    const n = q.road.name; if (rec.roads.includes(n)) return; rec.roads.push(n); persist(); hud.toast(`发现道路：<b>${n}</b> ${rec.roads.length}/${world.roads.length}`, 'blue'); xp(120);
    if (rec.roads.length === world.roads.length) { xp(2500, '走遍这张地图的每一条路'); }
  }

  // ---------- 奖励牌：藏在路边，撞碎拿经验 ----------
  rec.boards = rec.boards || []; const boards = [], N = 25;
  {
    const r = rng(M.sea ? 4041 : 7707), g = new THREE.BoxGeometry(3.4, 2, 0.12).translate(0, 1.9, 0), leg = new THREE.BoxGeometry(0.14, 1.2, 0.14), out = [];
    const cv = document.createElement('canvas'); cv.width = 384; cv.height = 224; const c = cv.getContext('2d'); const gr = c.createLinearGradient(0, 0, 384, 224); gr.addColorStop(0, '#ff4f8b'); gr.addColorStop(1, '#7a4dff'); c.fillStyle = gr; c.fillRect(0, 0, 384, 224); c.strokeStyle = '#fff'; c.lineWidth = 10; c.strokeRect(12, 12, 360, 200); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 74px "PingFang SC","Microsoft YaHei",sans-serif'; c.fillText('撞碎我', 192, 88); c.font = '800 46px system-ui,"PingFang SC",sans-serif'; c.fillText('+500 经验', 192, 164);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; const face = new THREE.MeshLambertMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.28 }), edge = new THREE.MeshLambertMaterial({ color: 0xe9e4f5 });
    for (let t = 0; t < 6000 && boards.length < N; t++) {
      const road = world.roads[(r() * world.roads.length) | 0], i = 12 + ((r() * (road.n - 24)) | 0), sd = r() < 0.5 ? 1 : -1, off = road.width / 2 + 5 + r() * 16, x = road.x[i] - road.dz[i] * off * sd, z = road.z[i] + road.dx[i] * off * sd;
      if (Math.abs(x) > HALF - 80 || Math.abs(z) > HALF - 80 || boards.some((b) => Math.hypot(b.x - x, b.z - z) < (M.sea ? 170 : 260))) continue;
      const y = world.terrainH(x, z), q = world.roadQuery(x, z, 3); if (q && q.dist < q.road.width / 2 + 3.5) continue; if (world.waterAt(x, z) > y - 0.6 || (M.sea && y < 3) || Math.abs(world.terrainH(x + 3, z) - y) > 1.1 || Math.abs(world.terrainH(x, z + 3) - y) > 1.1 || Math.abs(y - road.y[i]) > 5) continue;
      out.length = 0; if (world.collide(x, z, 2.6, out).some((h) => h.o.kind !== 'tree' && h.o.kind !== 'post')) continue;
      const b = { id: boards.length, x, y, z, a: Math.atan2(road.dx[i], road.dz[i]), got: false }; boards.push(b); b.got = rec.boards.includes(b.id);
      const m = (b.mesh = new THREE.Group()), p = new THREE.Mesh(g, [edge, edge, edge, edge, face, face]); p.castShadow = true; m.add(p); for (const s of [-1.3, 1.3]) { const l = new THREE.Mesh(leg, edge); l.position.set(s, 0.4, 0); m.add(l); } m.position.set(x, y, z); m.rotation.y = b.a; m.visible = !b.got; scene.add(m);
    }
  }
  const NS = 28, shards = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.5, 0.06), new THREE.MeshLambertMaterial({ color: 0xff7ab0 }), NS), sh = Array.from({ length: NS }, () => ({ t: 9 })), mt = new THREE.Matrix4(), eu = new THREE.Euler(), qt = new THREE.Quaternion(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Matrix4().makeScale(0, 0, 0); shards.frustumCulled = false; shards.visible = false; scene.add(shards);
  function boardsStep(dt) {
    for (const b of boards) if (!b.got && Math.abs(b.x - player.x) < 4 && Math.abs(b.z - player.z) < 4 && Math.hypot(b.x - player.x, b.z - player.z) < 2.6 && player.speed > 4) {
      b.got = true; b.mesh.visible = false; rec.boards.push(b.id); audio.sfx('smash'); audio.sfx('bank'); G.sparks(b.x, b.y + 1.6, b.z, 24, player.vx, player.vz); shards.visible = true;
      sh.forEach((s) => { const u = (Math.random() - 0.5) * 3.2; Object.assign(s, { t: 0, x: b.x + Math.cos(b.a) * u, y: b.y + 1 + Math.random() * 1.9, z: b.z - Math.sin(b.a) * u, vx: player.vx * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * 6, vy: 3 + Math.random() * 6, vz: player.vz * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * 6, a: Math.random() * 6, w: (Math.random() - 0.5) * 16, k: 0.4 + Math.random() * 0.8 }); });
      hud.toast(`奖励牌 <b>${rec.boards.length}/${boards.length}</b>`, 'good'); xp(500, '撞碎奖励牌'); if (rec.boards.length === boards.length) xp(4000, '找齐了全部奖励牌');
    }
    if (!shards.visible) return; let live = false;
    sh.forEach((s, i) => { s.t += dt; if (s.t > 4) { shards.setMatrixAt(i, zero); return; } live = true; s.vy -= 18 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const g = world.groundY(s.x, s.z, s.y + 1) + 0.05; if (s.y < g) { s.y = g; s.vy = -s.vy * 0.25; s.vx *= 0.7; s.vz *= 0.7; s.w *= 0.6; } s.a += s.w * dt; eu.set(s.a, s.a * 0.7, 0); shards.setMatrixAt(i, mt.compose(v3.set(s.x, s.y, s.z), qt.setFromEuler(eu), one.setScalar(s.t > 3 ? (4 - s.t) * s.k : s.k))); });
    shards.instanceMatrix.needsUpdate = true; if (!live) shards.visible = false;
  }

  // ---------- 倒带 ----------
  const KEYS = Object.keys(player).filter((k) => ['number', 'boolean'].includes(typeof player[k]) && !['topMul', 'accMul', 'gripMul', 'radius', 'sim', 'frozen'].includes(k)), buf = []; let recT = 0, cur = null, hinted = 0;
  const nums = (o) => { const r = {}; for (const k in o) if (typeof o[k] === 'number' || typeof o[k] === 'boolean') r[k] = o[k]; return r; };
  function snap() { const A = events.active, s = { p: {}, sus: { ...player.sus }, wk: G.damage?.state, A, k: A ? A.k : 0 }; for (const k of KEYS) s.p[k] = player[k]; if (A) { s.a = nums(A); s.r = (A.racers || []).map(nums); } return s; }
  function record(dt) {
    if ((recT += dt) < 0.08) return; recT = 0; const A = events.active; if (buf.length) { const l = buf[buf.length - 1]; if (l.A !== A || (A && l.k !== A.k) || Math.hypot(l.p.x - player.x, l.p.z - player.z) > 25) buf.length = 0; }
    if (player.frozen || (A && (A.countdown > 0 || A.finished))) return; buf.push(snap()); if (buf.length > 150) buf.shift();
  }
  const canRewind = () => !events.active?.tt && !(traffic.wanted.stars > 0) && !(events.active && (events.active.chase || events.active.def.cops)) && buf.length > 3;
  function applyMix(a, b, f) { // a 旧、b 新，f=1 靠近新的
    const L = (k) => a.p[k] + (b.p[k] - a.p[k]) * f; for (const k of ['x', 'y', 'z', 'pitch', 'roll', 'steerVis', 'wheelSpin']) player[k] = L(k); player.heading = a.p.heading + wrapAngle(b.p.heading - a.p.heading) * f;
    const A = events.active; if (A && b.a && A.racers) A.racers.forEach((r, i) => { if (b.r[i] && a.r[i] && r.d != null) { r.d = a.r[i].d + (b.r[i].d - a.r[i].d) * f; events.placeRacer?.(r); } });
  }
  function rewind(dt) {
    if (!cur) { if (!canRewind()) return false; cur = { i: buf.length - 1 }; skills.points = skills.count = 0; skills.active = false; skills.drift = 0; document.body.classList.add('rewind'); audio.sfx('rewind'); }
    cur.i = Math.max(0, cur.i - dt / 0.08 * 1.9); const i = Math.floor(cur.i); G.damage?.restore(buf[i].wk); applyMix(buf[i], buf[Math.min(buf.length - 1, i + 1)], cur.i - i); return true;
  }
  function release() {
    if (!cur) return; const s = buf[Math.floor(cur.i)]; buf.length = Math.floor(cur.i) + 1; cur = null; document.body.classList.remove('rewind'); Object.assign(player, s.p); Object.assign(player.sus, s.sus);
    if (s.a && events.active === s.A) { const { countdown, k, ...rest } = s.a; void countdown; void k; Object.assign(s.A, rest); s.r.forEach((r, i) => s.A.racers[i] && Object.assign(s.A.racers[i], r)); }
    for (const c of traffic.cars) if (Math.hypot(c.x - player.x, c.z - player.z) < 7) c.x = 1e6; G.cam.snap(player.heading);
  }

  // ---------- 约车 ----------
  const NAMES = ['老周', '小陈', '阿坤', '胖哥', '刘师傅', '小美', '大勇', '阿珍'];
  function target() {
    if (events.active || traffic.wanted.stars > 0 || !player.onRoad) return null; let b = null, bd = 17; const sx = Math.sin(player.heading), cz = Math.cos(player.heading);
    for (const c of traffic.cars) if (c.state === 'drive' && Math.sin(c.h) * sx + Math.cos(c.h) * cz > 0.6) { const d = Math.hypot(c.x - player.x, c.z - player.z); if (d < bd) { bd = d; b = c; } } return b;
  }
  // 从脚下往前铺 m 米，路到头了就拐进最顺的那条接着走
  function ahead(road, i, dir, m) {
    const pts = []; let len = 0; const used = new Set();
    for (let k = 0; k < 5 && len < m; k++) {
      used.add(road); const s = events.roadSlice(road, i, dir, m - len); if (s.length < 2) break; const from = pts.length ? pts[pts.length - 1] : null; for (const p of s) if (!from || Math.hypot(p.x - from.x, p.z - from.z) > 2.5) { const l = pts[pts.length - 1]; if (l) len += Math.hypot(p.x - l.x, p.z - l.z); pts.push(p); }
      if (len >= m - 5 || road.closed) break; const n = pts.length, e = pts[n - 1], f = pts[Math.max(0, n - 5)], h = Math.atan2(e.x - f.x, e.z - f.z); let best = null, bs = 1.9;
      for (const r of world.roads) { if (used.has(r)) continue; let bi = -1, bd = 24; for (let j = 0; j < r.n; j += 2) { const d = Math.hypot(r.x[j] - e.x, r.z[j] - e.z); if (d < bd) { bd = d; bi = j; } } if (bi < 0) continue; for (const g of [1, -1]) { const left = r.closed ? r.n : g > 0 ? r.n - bi : bi; if (left < 25) continue; const c = Math.abs(wrapAngle(Math.atan2(r.dx[bi] * g, r.dz[bi] * g) - h)) + bd * 0.01; if (c < bs) { bs = c; best = [r, bi, g]; } } }
      if (!best) break; [road, i, dir] = best; i = clamp(i + dir * 3, 0, road.n - 1);
    }
    return { pts, len };
  }
  function challenge() {
    const c = target(); if (!c) return false; const q = world.roadQuery(player.x, player.z, 2), road = c.road, dir = c.dir; if (!q || q.road !== road) return false;
    const pts = ahead(road, q.i, dir, 1300).pts, R = events.makeRoute(pts, false, 1, road.kind === 'pass' || road.width < 8 ? 12 : 15); if (R.len < 450) { hud.toast('前面路太短了，换个地方约', 'bad'); return true; }
    const me = player.spec, S = CARS[c.key], name = NAMES[(Math.random() * NAMES.length) | 0]; c.x = 1e6; c.mesh.visible = false;
    G.startEvent({ id: 'street', street: true, name: `街头约战 · ${name}`, type: '一对一', color: 0xff5d8f, reward: 0.35, solo: true, goal: '', start: { x: player.x, z: player.z, h: player.heading }, route: () => R, rivals: () => [{ name, car: c.key, color: c.color, skill: 0.9 + Math.min(0.08, save.lv * 0.004), top: Math.max(S.top, me.top * 0.86), accel: Math.max(S.accel, me.accel * 0.85), sim: S.sim.pw > me.sim.pw * 0.8 ? S.sim : { ...me.sim, pw: me.sim.pw * 0.85, a0: me.sim.a0 * 0.92 }, acc: 0.9 }] });
    G.onRadio(`行啊，就到前面 ${(R.len / 1000).toFixed(1)} 公里，输了可别赖车。`, name); return true;
  }

  const hint = $('duel-tip'); let tipT = 0, tipC = null, rwTT = false;
  return {
    boards, xp, record, canRewind, rewind, release, challenge, get rewinding() { return !!cur; }, clear() { buf.length = 0; },
    crashHint(v) { if (v > 11 && !hinted && canRewind()) { hinted = 1; hud.toast('撞狠了？按住 <b>退格键</b> 或「倒带」按钮，能退回去重来'); } },
    update(dt) {
      record(dt); discover(dt); boardsStep(dt);
      if ((tipT -= dt) < 0) { tipT = 0.4; tipC = target(); if (tipC) { const q = world.roadQuery(player.x, player.z, 2); if (!q || q.road !== tipC.road || ahead(q.road, q.i, tipC.dir, 460).len < 450) tipC = null; } hint.classList.toggle('show', !!tipC && !events.nearMarker && !G.nohint); if (tipC) hint.querySelector("b").textContent = CARS[tipC.key].name; }
      const tt = !!events.active?.tt; if (tt !== rwTT) { rwTT = tt; $('btn-rw').innerHTML = tt ? '↺<span> 重来</span>' : '◀◀<span> 倒带</span>'; $('btn-rw').setAttribute('aria-label', tt ? '重新跑这一趟' : '按住倒带'); }
      $('btn-rw').classList.toggle('off', !canRewind() && !events.active?.tt);
    },
  };
}
