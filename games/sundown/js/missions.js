// 落日狂飙 — 任务：送豆花、外卖、限速炸弹、追赃车、寻宝、夜路快递、婚车、漂移课、险过、打卡、单挑
import * as THREE from '../vendor/three.module.min.js';
import { CARS, buildCar } from './cars.js?v=eeb8e362';
import { carContact } from './traffic.js?v=eeb8e362';
import { DESERT, M } from './world.js?v=eeb8e362';
import { clamp } from './noise.js?v=eeb8e362';

export function createMissions({ scene, world, game, makeRoute, roadSlice, routeAt, bestStraight }) {
  const roads = world.roads, coast = roads[0], pass = roads[4];
  const at = (r, f, lat = 3.2, rev = false) => { const R = roads[r]; if (R.kind === 'expwy') lat = 6.8; else if (R.width < 8) lat = 1.4; const i = clamp(Math.floor(f * (R.n - 1)), 0, R.n - 1), s = rev ? -1 : 1; return { x: R.x[i] - R.dz[i] * lat * s, z: R.z[i] + R.dx[i] * lat * s, h: Math.atan2(R.dx[i] * s, R.dz[i] * s) }; };

  // ---------- 沿路网导航 ----------
  let graph = null;
  function build() {
    const N = [], grid = new Map(), key = (x, z) => ((x / 12) | 0) * 4096 + ((z / 12) | 0), OF = M.half + 60;
    roads.forEach((r, ri) => { const base = N.length, m = Math.ceil(r.n / 2); for (let k = 0; k < m; k++) { const i = Math.min(r.n - 1, k * 2), id = N.length; N.push({ x: r.x[i], z: r.z[i], y: r.y[i], r: ri, e: [] }); if (k) link(N, id - 1, id); const g = key(r.x[i] + OF, r.z[i] + OF); grid.has(g) ? grid.get(g).push(id) : grid.set(g, [id]); } if (r.closed) link(N, base, N.length - 1); });
    N.forEach((a, id) => { const gx = ((a.x + OF) / 12) | 0, gz = ((a.z + OF) / 12) | 0; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of grid.get((gx + u) * 4096 + gz + v) || []) if (j > id && N[j].r !== a.r && Math.abs(N[j].y - a.y) < 3.5 && Math.hypot(N[j].x - a.x, N[j].z - a.z) < 10) link(N, id, j); });
    // 路的两头离别的路还差一截的（匝道、岔口），接到最近的那条
    let base = 0; roads.forEach((r) => { const m = Math.ceil(r.n / 2); if (!r.closed) for (const id of [base, base + m - 1]) { if (N[id].e.length > 2) continue; let b = -1, bd = 45; N.forEach((q, j) => { if (q.r === N[id].r || Math.abs(q.y - N[id].y) > 3.5) return; const d = Math.hypot(q.x - N[id].x, q.z - N[id].z); if (d < bd) { bd = d; b = j; } }); if (b >= 0) link(N, id, b); } base += m; });
    return N;
  }
  function link(N, a, b) { const d = Math.hypot(N[a].x - N[b].x, N[a].z - N[b].z); N[a].e.push(b, d); N[b].e.push(a, d); }
  const nearest = (x, z) => { let b = 0, bd = 1e18; graph.forEach((n, i) => { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
  /** 从 a 到 b 沿公路的最短路线 */
  function navigate(a, b) {
    graph = graph || build(); const N = graph, s = nearest(a.x, a.z), t = nearest(b.x, b.z), D = new Float64Array(N.length).fill(1e18), from = new Int32Array(N.length).fill(-1), H = [[0, s]]; D[s] = 0;
    while (H.length) {
      const top = H[0], last = H.pop(); if (H.length) { H[0] = last; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= H[i][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } }
      const [d, u] = top; if (u === t) break; if (d > D[u]) continue;
      for (let k = 0; k < N[u].e.length; k += 2) { const v = N[u].e[k], nd = d + N[u].e[k + 1]; if (nd < D[v]) { D[v] = nd; from[v] = u; H.push([nd, v]); let i = H.length - 1; while (i && H[(i - 1) >> 1][0] > H[i][0]) { const p = (i - 1) >> 1; [H[p], H[i]] = [H[i], H[p]]; i = p; } } }
    }
    const raw = []; for (let u = t; u >= 0; u = from[u]) raw.push(N[u]); raw.reverse(); raw.unshift(a); raw.push(b);
    const pts = [{ x: a.x, z: a.z }]; // 重采样成 3 米一个点，拐角才能正确估算限速
    for (let i = 1; i < raw.length; i++) { const p = pts[pts.length - 1], q = raw[i], d = Math.hypot(q.x - p.x, q.z - p.z), n = Math.floor(d / 3); for (let k = 1; k <= n; k++) pts.push({ x: p.x + (q.x - p.x) * k * 3 / d, z: p.z + (q.z - p.z) * k * 3 / d }); }
    if (pts.length < 3) pts.push({ x: b.x, z: b.z }, { x: b.x + 0.5, z: b.z + 0.5 });
    return makeRoute(pts, false, 1, 13);
  }

  // ---------- 目标点光圈 ----------
  const beamG = new THREE.CylinderGeometry(1, 1, 40, 24, 1, true).translate(0, 20, 0), ringG = new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
  const pool = []; const mark = (i) => pool[i] || (pool[i] = (() => { const g = new THREE.Group(), m = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending, opacity: o }); g.add(new THREE.Mesh(beamG, m(0.2)), new THREE.Mesh(ringG, m(0.95))); g.children[1].position.y = 0.25; scene.add(g); return g; })());
  const show = (i, p, r, c) => { const g = mark(i); g.visible = true; g.position.set(p.x, world.groundY(p.x, p.z), p.z); g.scale.set(r, 1, r); g.children.forEach((m) => m.material.color.setHex(c)); g.children[0].visible = game.cam?.mode !== 'top'; g.children[0].material.opacity = 0.09 + 0.1 * (game.env?.night || 0); };
  const hideAll = () => pool.forEach((g) => (g.visible = false));

  // ---------- 通用零件 ----------
  const say = (A, t) => game.onRadio(t, A.def.who);
  const aim = (A, P, to) => { A.nextCp = to; A.route = navigate(P, to); A.pd = 0; A.pIdx = 0; A.off = 0; A.navT = 1.5; hideAll(); show(0, to, A.rad || 11, A.def.color); };
  const follow = (A, dt, P) => {
    game.events.trackPlayer(P); const left = Math.max(0, A.route.len - A.pd); A.left = left;
    if ((A.navT -= dt) < 0 && A.off > 35 && !A.fixed) aim(A, P, A.nextCp);
    A.guide = left > 60 ? routeAt(A.route, A.pd + 30 + P.speed * 0.6, 0, {}) : A.nextCp;
  };
  /** 依次到达各站；slow 是进圈后要降到的车速（m/s），hold 是停留秒数。返回刚到的站号，或 -1 */
  const stops = (A, dt, P, hold = 0) => {
    follow(A, dt, P); const s = A.nextCp, d = Math.hypot(s.x - P.x, s.z - P.z); A.inside = d < (A.rad || 11);
    if (A.inside && P.speed <= A.slow) A.hold = (A.hold || 0) + dt; else A.hold = 0;
    if (!A.inside || A.hold <= hold) return -1; // 没到，或还没停够
    A.hold = 0; const k = A.k++; game.audio.sfx('cp'); if (A.k < A.list.length) aim(A, P, A.list[A.k]); else hideAll(); return k;
  };
  const latG = (P) => Math.abs(P.yawRate * P.forwardSpeed);
  const pct = (v) => Math.max(0, Math.round(v)) + '%';
  const by = (v, two, three) => (v >= three ? 3 : v >= two ? 2 : 1);
  const win = (stars, ...lines) => ({ win: true, stars, lines }), fail = (why) => ({ win: false, stars: 0, lines: [why] });
  const clockHud = (A, limit, sub, prog) => { A.big = Math.max(0, limit - A.t).toFixed(1); A.unit = '秒'; A.sub = sub; A.prog = prog; };

  // 各地图的取点：岛上海岸是环路，早住村的高速是单程
  const F = M.city ? { near: 0.1, k: 1.7 } : M.sea ? { near: 0.82, k: 1 } : { near: 0.06, k: 1.35 };
  const straight = !M.sea ? 90 : bestStraight(coast, Math.floor(coast.n * 0.45), Math.floor(coast.n * 0.6), 30) - 40;
  const crates = Array.from({ length: 10 }, (_, k) => { const a = k * 2.4, r = 50 + (k * 61) % 170; return { x: DESERT.x + Math.cos(a) * r, z: DESERT.z + Math.sin(a) * r }; });
  const crateG = new THREE.BoxGeometry(1.5, 1.5, 1.5), crateM = new THREE.MeshStandardMaterial({ color: 0xffc34a, emissive: 0xff8a1f, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.4 });

  const defs = [
    { id: 'tofu', name: '山道送豆花', type: '护送 · 稳', color: 0xfff0c8, who: '豆花店老板', car: 'hongguang', start: at(4, M.sea || M.city ? 0.965 : 0.52, 3.2, true),
      desc: '翻过雪松岭把一车豆花送到。过弯太猛、撞到东西，豆花就会洒。', goal: '剩 45% 两星，剩 75% 三星',
      begin(A, P) { A.v = 100; A.rad = 13; A.slow = 99; A.k = 0; A.list = [at(4, 0.03, 3.2, true)]; aim(A, P, A.list[0]); say(A, '一车豆花，下山送到海边。开稳点，洒了我可不收。'); },
      hit(A, v) { A.v -= Math.min(18, v * 1.1); }, tick(A, dt, P) {
        const g = latG(P); if (g > 7.6) { A.v -= (g - 7.6) * 1.1 * dt; if (!A.w1) { A.w1 = 1; say(A, '慢点慢点！豆花要洒了！'); } }
        clockHud(A, 140, `豆花还剩 ${pct(A.v)}`, A.v / 100); if (A.v <= 0) return fail('豆花全洒了。'); if (A.t > 140) return fail('送晚了，豆花凉了。');
        if (stops(A, dt, P) === 0) return win(by(A.v, 45, 75), `豆花还剩 ${pct(A.v)}`, `用时 ${A.t.toFixed(1)} 秒`); } },
    { id: 'rush', name: '外卖高峰', type: '配送 · 6 单', color: 0x5fe08a, who: '外卖站长', car: 'lynk03', start: at(2, 0.5),
      desc: '饭点到了，六单一起送。开进光圈并降到 40 km/h 以下就算送到。', goal: '剩 12 秒两星，剩 30 秒三星',
      begin(A, P) { A.rad = 12; A.slow = 11.2; A.k = 0; A.list = M.city ? [at(18, 0.5), at(29, 0.75), at(17, 0.3), at(8, 0.6), at(27, 0.5), at(14, 0.5)] : M.sea ? [at(1, 0.06), at(3, 0.92), at(8, 0.85), at(1, 0.45), at(2, 0.12), at(6, 0.12)] : [at(2, 0.95), at(5, 0.56), at(3, 0.5), at(3, 0.85), at(9, 0.1), at(14, 0.25)]; aim(A, P, A.list[0]); say(A, '六单，客人都饿着呢。跟着橙线走，别超时！'); },
      tick(A, dt, P) { const L = 165 * F.k; clockHud(A, L, `第 ${Math.min(6, A.k + 1)}/6 单${A.inside && P.speed > A.slow ? ' · 减速！' : ''}`, A.k / 6); if (A.t > L) return fail(`超时了，送到 ${A.k} 单。`);
        const k = stops(A, dt, P); if (k >= 0 && k < 5) game.toast(['送到，五星好评', '下一单在灯塔那边', '客人说汤还是热的', '还剩两单', '最后一单，冲！'][k], 'good'); if (k === 5) return win(by(L - A.t, 12, 30), `六单全部送到，用时 ${A.t.toFixed(1)} 秒`); } },
    { id: 'bomb', name: '不能低于 90', type: '限速炸弹 · 70 秒', color: 0xff5a4a, who: '未知来电', car: 'gt3rs', start: at(0, straight / coast.n),
      desc: '车上有东西：车速一旦低于 90 km/h，引信就开始烧。撑 70 秒。', goal: '引信剩 1.5 秒两星，剩 3 秒三星',
      begin(A) { A.v = 4.5; A.fixed = true; A.route = makeRoute(roadSlice(coast, straight, 1, 5200), false, 1, 15); A.pd = 0; A.pIdx = 0; say(A, '别停车。低于 90，它就醒了。'); },
      tick(A, dt, P) { follow(A, dt, P); A.nextCp = A.guide; const k = P.speed * 3.6; if (!A.on && (k > 95 || A.t > 9)) { A.on = true; game.toast('引信已启动，别低于 90 km/h', 'bad'); }
        A.n = (A.n || 0) + (A.on ? dt : 0); const low = A.on && k < 90; if (low) { A.v -= dt; if ((A.bp = (A.bp || 0) - dt) < 0) { A.bp = 0.28; game.audio.sfx('beep'); } }
        A.big = Math.max(0, 70 - A.n).toFixed(1); A.unit = '秒'; A.sub = `${low ? '⚠ 快加速！' : ''}引信 ${Math.max(0, A.v).toFixed(1)} 秒`; A.prog = A.v / 4.5;
        if (A.v <= 0) { game.boom(); return fail('车速太低，引信烧完了。'); } if (A.n >= 70) return win(by(A.v, 1.5, 3), `引信还剩 ${A.v.toFixed(1)} 秒`, '炸弹解除'); } },
    { id: 'thief', name: '追回赃车', type: '追击 · 90 秒', color: 0xff8f5a, who: '车主', car: 'ultra', start: at(0, 0.2),
      desc: '有人偷了一台极氪，正沿着海岸逃。追上去，把它撞停。', goal: '剩 20 秒两星，剩 45 秒三星',
      begin(A, P) { const i = Math.floor(0.2 * (coast.n - 1)); A.fixed = true; A.hp = 100; A.cd = 0; A.route = makeRoute(roadSlice(coast, i, 1, 5400), false, 1, 15); A.pd = 0; A.pIdx = 0;
        const key = P.spec.key === 'zeekr001' ? 'su7' : 'zeekr001', mesh = buildCar(CARS[key], 0xe8571c, { lod: 1, quality: game.quality }); scene.add(mesh); A.th = { mesh, d: 55, off: 3, v: 14, slow: 0, color: 0xff3d2a, x: 0, y: 0, z: 0, h: 0 }; A.racers = [A.th]; game.events.placeRacer(A.th); say(A, '那是我的车！往海岸公路跑了，帮我拦下来！'); },
      tick(A, dt, P) { follow(A, dt, P); const T = A.th, o = routeAt(A.route, T.d + 12, 0, {}), gap = T.d - A.pd; T.slow -= dt; A.cd -= dt;
        let v = Math.min(A.route.spd[o.i] * 0.8, P.spec.top * 0.52, 44) * (gap < 14 ? 0.92 : gap > 120 ? 0.55 : gap > 60 ? 0.75 : 1) * (T.slow > 0 ? 0.62 : 1); T.v += clamp(v - T.v, -14 * dt, 8 * dt); T.d += T.v * dt; T.off += clamp(Math.sin(A.t * 0.9) * 4 - T.off, -3 * dt, 3 * dt);
        game.events.placeRacer(T); A.nextCp = T; A.guide = T; hideAll(); show(0, T, 3.4, 0xff4030); const ct = {};
        if (Math.hypot(P.x - T.x, P.z - T.z) < 6 && carContact(P, T.x, T.z, T.h, ct)) { P.x += ct.nx * ct.pen; P.z += ct.nz * ct.pen; const vn = (P.vx - Math.sin(T.h) * T.v) * ct.nx + (P.vz - Math.cos(T.h) * T.v) * ct.nz;
          if (vn < 0) { P.vx -= 0.75 * vn * ct.nx; P.vz -= 0.75 * vn * ct.nz; if (A.cd < 0 && vn < -1.2) { A.cd = 0.7; A.hp -= clamp(-vn * 4, 12, 40); T.slow = 1.1; T.v *= 0.9; game.onRam(-vn, ct, T); if (A.hp < 50 && !A.w1) { A.w1 = 1; say(A, '他快不行了，再来几下！'); } } } }
        clockHud(A, 90, `赃车 ${pct(A.hp)} · 距离 ${Math.max(0, Math.round(gap))} 米`, A.hp / 100); if (A.hp <= 0) return win(by(90 - A.t, 20, 45), `用时 ${A.t.toFixed(1)} 秒，车追回来了`); if (A.t > 90 || T.d > A.route.len - 30) return fail('让他跑了。'); if (gap > 420) return fail('跟丢了。'); } },
    { id: 'salt', name: '盐滩寻宝', type: '越野 · 10 箱', color: 0xffc34a, who: '寻宝队长', car: 'tank300', start: M.city ? at(31, 0.69) : at(6, 0.6),
      desc: '盐滩上散着十个补给箱，箭头指向最近的一个，撞上去就收。', goal: '收齐两星，剩 20 秒三星；收 7 箱一星',
      begin(A) { A.box = crates.map((p) => { const m = new THREE.Mesh(crateG, crateM); m.position.set(p.x, world.groundY(p.x, p.z) + 1.3, p.z); m.castShadow = true; scene.add(m); return { ...p, m }; }); A.got = 0; say(A, '箱子就在盐滩上，风一大就埋了，动作快！'); },
      tick(A, dt, P) { const L = 100; let b = null, bd = 1e9; for (const c of A.box) if (c.m.visible) { c.m.rotation.y += dt * 1.6; const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < 5) { c.m.visible = false; A.got++; game.audio.sfx('bank'); game.sparks(c.x, c.m.position.y, c.z, 14, P.vx * 0.3, P.vz * 0.3); } else if (d < bd) { bd = d; b = c; } }
        A.nextCp = A.guide = b; hideAll(); if (b) show(0, b, 4, 0xffc34a); clockHud(A, L, `已收 ${A.got}/10 箱`, A.got / 10); if (A.got === 10) return win(L - A.t >= 20 ? 3 : 2, `十箱收齐，用时 ${A.t.toFixed(1)} 秒`); if (A.t > L) return A.got >= 7 ? win(1, `收到 ${A.got} 箱`) : fail(`只收到 ${A.got} 箱，至少要 7 箱。`); },
      end(A) { A.box?.forEach((c) => scene.remove(c.m)); } },
    { id: 'night', name: '午夜快递', type: '躲警察 · 3 站', color: 0x8f7bff, who: '老板', car: 'su7', cops: 2, start: at(3, 0.06, 3.2, true),
      desc: '后备箱里是一架古董钢琴，手续没办齐，警察正在找。甩开他们送三站，别把琴撞坏。', goal: '琴剩 40% 两星，剩 70% 三星',
      begin(A, P) { A.tod0 = game.env.tod; game.env.tod = 0.93; A.v = 100; A.rad = 14; A.slow = 14; A.k = 0; A.list = M.city ? [at(8, 0.4), at(15, 0.5), at(22, 0.3)] : M.sea ? [at(6, 0.5), at(0, 0.62), at(7, 0.45, 3.2, true)] : [at(7, 0.2), at(9, 0.3), at(14, 0.5)]; aim(A, P, A.list[0]); say(A, '三个地方，天亮前送到。看见警灯别慌，也别停。'); },
      hit(A, v) { A.v -= v * 0.5; }, tick(A, dt, P) { const L = 260; game.traffic.keepStars(2); clockHud(A, L, `第 ${Math.min(3, A.k + 1)}/3 站 · 钢琴 ${pct(A.v)}`, A.v / 100); if (A.v <= 0) return fail('钢琴散架了。'); if (A.t > L) return fail('天亮了，没送完。'); const k = stops(A, dt, P); if (k === 0) say(A, '第一站收到了，继续。'); if (k === 1) say(A, '还有最后一站，松林那边。'); if (k === 2) return win(by(A.v, 40, 70), `钢琴完好 ${pct(A.v)}`, `用时 ${A.t.toFixed(1)} 秒`); },
      end(A) { if (A.tod0 != null) game.env.tod = A.tod0; } },
    { id: 'wedding', name: '婚车头车', type: '护送 · 匀速', color: 0xff9fc6, who: '新娘', car: 'yu7gt', start: at(5, 0.12),
      desc: '你是头车，后面跟着三台婚车。车速保持 45–80 km/h，别急刹，别蹭车。', goal: '体面剩 55% 两星，剩 80% 三星',
      begin(A, P) { A.v = 100; A.rad = 13; A.slow = 23; A.k = 0; A.cap = 18.5; A.list = [M.city ? at(3, 0.45) : M.sea ? at(0, 0.29) : at(9, 0.15)]; A.path = [[P.x, P.z]]; aim(A, P, A.list[0]);
        A.racers = ['su7', 'zeekr001', 'yu7gt'].map((k, i) => { const mesh = buildCar(CARS[k], [0xf0f1f1, 0xeff1f2, 0x7d0614][i], { lod: 1, quality: game.quality }); scene.add(mesh); return { mesh, color: 0xff9fc6, x: P.x, z: P.z, back: 11 * (i + 1), spin: 0 }; }); A.h0 = P.heading; this.tail(A, P); say(A, '慢慢开，匀速，今天可不能出岔子。'); },
      tail(A, P) { const L = A.path; if (Math.hypot(P.x - L[0][0], P.z - L[0][1]) > 0.8) { L.unshift([P.x, P.z]); if (L.length > 90) L.pop(); }
        for (const r of A.racers) { let d = r.back, x = P.x, z = P.z, h = A.h0, ok = false; for (const p of L) { const q = Math.hypot(x - p[0], z - p[1]); if (q > 0.01) h = Math.atan2(x - p[0], z - p[1]); if (q >= d) { x += (p[0] - x) * d / q; z += (p[1] - z) * d / q; ok = true; break; } d -= q; x = p[0]; z = p[1]; } if (!ok) { x -= Math.sin(h) * d; z -= Math.cos(h) * d; }
          r.spin += Math.hypot(x - r.x, z - r.z) / 0.36; r.x = x; r.z = z; r.mesh.position.set(x, world.groundY(x, z) + 0.045, z); r.mesh.rotation.y = h; r.mesh.userData.wheels.forEach((w) => (w.spin.rotation.x = r.spin)); } },
      hit(A, v) { A.v -= 8 + v * 2; }, tick(A, dt, P) { this.tail(A, P); const k = P.speed * 3.6, bad = A.t > 7 && (k < 45 || k > 80); if (bad) A.v -= dt * 6; if (Math.abs(P.ax || 0) > 7 && A.t > 7) A.v -= dt * 5;
        A.big = String(Math.round(k)); A.unit = 'km/h'; A.sub = `${bad ? (k < 45 ? '太慢了 · ' : '太快了 · ') : ''}体面 ${pct(A.v)}`; A.prog = A.v / 100; if (A.v <= 0) return fail('新娘换了一台头车。'); if (stops(A, dt, P) === 0) return win(by(A.v, 55, 80), `体面 ${pct(A.v)}`, '准时到场，全场鼓掌'); } },
    { id: 'drift', name: '漂移课', type: '漂移 · 60 秒', color: 0xb57bff, who: '教练', car: 'hongguang', start: at(4, 0.1),
      desc: '在雪松岭的连续弯里甩尾得分，撞墙扣分。', goal: '2000 分一星，4500 分两星，8000 分三星',
      begin(A) { A.v = 0; A.fixed = true; A.route = makeRoute(roadSlice(pass, Math.floor(pass.n * 0.1), 1, 99999), false, 1, 12); A.pd = 0; A.pIdx = 0; say(A, '进弯前拉手刹，然后反打、给油，让车尾一直滑着。'); },
      hit(A, v) { A.v = Math.max(0, A.v - v * 25); }, tick(A, dt, P) { follow(A, dt, P); A.nextCp = A.guide; if (P.drifting && P.speed > 9) A.v += P.speed * Math.min(1, Math.abs(P.slip) * 1.6) * dt * 16; clockHud(A, 60, `漂移 ${Math.round(A.v).toLocaleString('en-US')} 分`, A.v / 8000); if (A.t >= 60) return A.v >= 2000 ? win(by(A.v, 4500, 8000), `漂移 ${Math.round(A.v).toLocaleString('en-US')} 分`) : fail(`只有 ${Math.round(A.v)} 分，至少要 2000。`); } },
    { id: 'near', name: '擦身而过', type: '胆量 · 75 秒', color: 0x5fc8ff, who: '直播间', car: 'u9', start: at(0, F.near),
      desc: '在海岸车流里贴着别的车超过去，离得越近越好，碰上就扣一次。', goal: '2 次一星，4 次两星，7 次三星',
      begin(A) { A.v = 0; game.traffic.focus = true; const i = Math.floor(F.near * (coast.n - 1)); A.fixed = true; A.route = makeRoute(roadSlice(coast, i, 1, 5000), false, 1, 15); A.pd = 0; A.pIdx = 0; say(A, '家人们，今天挑战贴身超车，碰到算输！'); },
      near(A) { A.v++; game.toast(`贴身超车 ×${A.v}`, 'good'); }, carHit(A) { A.v = Math.max(0, A.v - 1); }, tick(A, dt, P) { follow(A, dt, P); A.nextCp = A.guide; clockHud(A, 75, `贴身超车 ${A.v} 次`, A.v / 7); if (A.t >= 75) return A.v >= 2 ? win(by(A.v, 4, 7), `贴身超车 ${A.v} 次`) : fail(`只有 ${A.v} 次，至少要 2 次。`); } },
    { id: 'photo', name: '环岛打卡', type: '观光 · 4 个机位', color: 0xffb0e0, who: '摄影师', car: 'zeekr001', start: at(5, 0.3),
      desc: '带摄影师跑四个机位。开进光圈停稳，镜头会绕着车拍一张。', goal: '剩 35 秒两星，剩 80 秒三星',
      begin(A, P) { A.tod0 = game.env.tod; game.env.tod = 0.725; A.rad = 12; A.slow = 1.2; A.k = 0; A.list = M.city ? [at(14, 0.45), at(17, 0.94), at(10, 0.45), at(7, 0.7)] : M.sea ? [at(8, 0.96), at(0, 0.93), at(7, 0.85), at(4, 0.62)] : [at(9, 0.6), at(14, 0.7), at(13, 0.4), at(4, 0.35)]; aim(A, P, A.list[0]); say(A, '光线正好！先去东岬，车停稳了我再拍。'); },
      tick(A, dt, P) { const L = 290 * F.k; clockHud(A, L, `第 ${Math.min(4, A.k + 1)}/4 个机位${A.inside && P.speed > A.slow ? ' · 停车' : ''}`, A.k / 4); if (A.t > L) return fail(`太阳落山了，只拍到 ${A.k} 张。`); const k = stops(A, dt, P, 0.35); if (k >= 0) { game.photo(); if (k < 3) say(A, ['好看！下一个，海崖。', '这张能当封面。去松林。', '最后一个，山顶。'][k]); else return win(by(L - A.t, 35, 80), `四张都拍到了，用时 ${A.t.toFixed(1)} 秒`); } },
      end(A) { game.env.tod = A.tod0; } },
    { id: 'duel', name: '神车约架', type: '单挑 · 1.2 公里', color: 0xd8dde2, start: at(0, (straight + 4) / coast.n), who: '豆花店老板',
      desc: '一台五菱宏光停在路边等你。老板说他的车「稍微改过」。', goal: '赢了就是三星',
      route: () => makeRoute(roadSlice(coast, straight, 1, 1200), false, 1, 15), solo: true,
      rivals: (spec) => { const c = spec.key === 'hongguang' ? CARS.gt3rs : CARS.hongguang; return [{ name: '豆花店老板', skill: 0.98, car: c.key, color: c.color, top: spec.top * 0.97, accel: spec.accel, sim: spec.sim, acc: 0.93 }]; } },
  ];
  defs.forEach((d) => { d.mission = true; for (const k of ['name', 'desc', 'type', 'goal', 'who']) d[k] = world.txt(d[k]); d.reward = d.reward || 1; });

  return {
    defs, navigate, hideAll, graph: () => (graph = graph || build()),
    start(def, P) { const A = { def, mission: true, t: 0, countdown: 3, racers: [], big: '', unit: '', sub: '准备', prog: 0, nextCp: null }; return A; },
    begin(A, P) {
      A.def.begin(A, P); if (!A.list || !A.route) return; // 起步方向和导航相反时，直接把车头掉过来、换到对面车道
      const o = routeAt(A.route, Math.min(25, A.route.len * 0.5), 0, {}), h = P.heading, q = world.roadQuery(P.x, P.z, 2); if (!q || (o.x - P.x) * Math.sin(h) + (o.z - P.z) * Math.cos(h) > 0) return;
      const r = q.road, i = q.i, s = r.dx[i] * Math.sin(h) + r.dz[i] * Math.cos(h) > 0 ? -1 : 1, lat = (r.kind === 'expwy' ? 6.8 : r.width < 8 ? 1.4 : 3.2) * s; P.place(r.x[i] - r.dz[i] * lat, r.z[i] + r.dx[i] * lat, Math.atan2(r.dx[i] * s, r.dz[i] * s), 0); P.frozen = true; aim(A, P, A.nextCp); if (A.h0 != null) { A.h0 = P.heading; A.path = [[P.x, P.z]]; A.def.tail(A, P); }
    },
    update(A, dt, P) { return A.def.tick(A, dt, P); },
    end(A) { hideAll(); A.def.end?.(A); },
  };
}
