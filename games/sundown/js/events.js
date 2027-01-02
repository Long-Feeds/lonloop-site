// 落日狂飙 — 赛事（公路赛 / 环道赛 / 山道赛 / 越野赛 / 警网突围）+ 测速区 / 危险标志 / 漂移区
import * as THREE from '../vendor/three.module.min.js';
import { CARS, buildCar } from './cars.js?v=d11dac6a';
import { dentOther } from './damage.js?v=d11dac6a';
import { carContact } from './traffic.js?v=d11dac6a';
import { createMissions } from './missions.js?v=d11dac6a';
import { createGhosts } from './ghost.js?v=d11dac6a';
import { splinePoints, DESERT, TOWN, M } from './world.js?v=d11dac6a';
import { clamp, wrapAngle } from './noise.js?v=d11dac6a';

// 对手：从真实车型里挑性能最接近玩家的三台；越野赛老周固定开坦克 300
const DRIVERS = [{ name: '阿乔', skill: 0.9 }, { name: 'Mika', skill: 0.87 }, { name: '老周', skill: 0.91 }];
const RIVAL_COLORS = { lynk03: 0x0a8fe0, su7: 0xe2561b, yu7gt: 0x0d5a3a, gt3rs: 0x1fae2e, ultra: 0xffc400, u9: 0x3d2b63, zeekr001: 0x1763c7, tank300: 0x4a5a3c, hongguang: 0x7a1220 };
function pickRivals(spec, offroad) {
  spec = CARS[spec.key] || spec; const pool = Object.values(CARS).filter((c) => c.real && c.key !== spec.key).sort((a, b) => Math.abs(a.top - spec.top) - Math.abs(b.top - spec.top)).slice(0, 3);
  return DRIVERS.map((d, i) => { const c = offroad && i === 2 && spec.key !== 'tank300' ? CARS.tank300 : pool[i]; return { ...d, car: c.key, color: RIVAL_COLORS[c.key] ?? 0x8a6cff, top: c.top + (spec.top - c.top) * 0.6, accel: c.accel + (spec.accel - c.accel) * 0.6 }; });
}

// 有些路的中心线在拐角处会来回折几米，对手和影子开到那里会倒着抽一下：把往回走的点去掉
function unfold(pts) {
  const P = pts.slice(), dot = (a, b, c, d) => ((b.x - a.x) * (d.x - c.x) + (b.z - a.z) * (d.z - c.z)) / ((Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(d.x - c.x, d.z - c.z)) || 1);
  for (let k = 1, guard = 0; k < P.length - 1 && guard < 40; k++) {
    if (dot(P[k - 1], P[k], P[k], P[k + 1]) > 0) continue; guard++;
    let best = null, bs = 30; // 折返点前后各找一点：去向一致、离得近，从这里接过去
    for (let i = Math.max(1, k - 8); i <= k; i++) for (let j = k + 1; j < Math.min(P.length - 1, k + 16); j++) {
      const d = Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z); if (d < 1.5 || d > 14) continue; const a = dot(P[i - 1], P[i], P[i], P[j]), b = dot(P[i], P[j], P[j], P[j + 1]); if (a < 0.6 || b < 0.6) continue;
      const c = d + (2 - a - b) * 20; if (c < bs) { bs = c; best = [i, j]; }
    }
    if (best) { P.splice(best[0] + 1, best[1] - best[0] - 1); k = Math.max(0, best[0] - 2); }
  }
  return P;
}
function makeRoute(pts, closed, laps, latA) {
  pts = unfold(pts);
  const n = pts.length;
  const cum = new Float32Array(n), dx = new Float32Array(n), dz = new Float32Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  const len = cum[n - 1] + (closed ? Math.hypot(pts[0].x - pts[n - 1].x, pts[0].z - pts[n - 1].z) : 0);
  for (let i = 0; i < n; i++) {
    const a = closed ? (i - 1 + n) % n : Math.max(0, i - 1), b = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    const l = Math.hypot(pts[b].x - pts[a].x, pts[b].z - pts[a].z) || 1;
    dx[i] = (pts[b].x - pts[a].x) / l; dz[i] = (pts[b].z - pts[a].z) / l;
  }
  // AI speed profile from curvature
  const spd = new Float32Array(n);
  const W = 8;
  for (let i = 0; i < n; i++) {
    const a = closed ? (i - W + n) % n : Math.max(0, i - W), b = closed ? (i + W) % n : Math.min(n - 1, i + W);
    const da = Math.abs(wrapAngle(Math.atan2(dx[b], dz[b]) - Math.atan2(dx[a], dz[a])));
    const k = da / Math.max(1, W * 2 * 3);
    spd[i] = Math.min(80, Math.sqrt(latA / Math.max(k, 1e-4)));
  }
  // braking pass (backwards, twice for loops)
  for (let pass = 0; pass < 2; pass++) for (let i = n - 2 + (closed ? 1 : 0); i >= 0; i--) {
    const j = (i + 1) % n, ds = 3;
    spd[i] = Math.min(spd[i], Math.sqrt(spd[j] * spd[j] + 2 * 13 * ds));
  }
  return { pts, cum, dx, dz, len, closed, laps, spd, n, latA };
}
function roadSlice(road, start, dir, meters) {
  const pts = [], lat = road.kind === 'expwy' ? 6.8 * dir : 0; // 高速上走自己这一侧
  let i = start, acc = 0;
  while (acc < meters && pts.length < road.n + 2) {
    pts.push({ x: road.x[i] - road.dz[i] * lat, z: road.z[i] + road.dx[i] * lat });
    const j = road.closed ? (i + dir + road.n) % road.n : i + dir;
    if (j < 0 || j >= road.n) break;
    acc += Math.hypot(road.x[j] - road.x[i], road.z[j] - road.z[i]);
    i = j;
  }
  return pts;
}
export function routeAt(route, d, off, out) {
  const L = route.len;
  let dd = route.closed ? ((d % L) + L) % L : clamp(d, 0, L - 0.01);
  // binary search
  let lo = 0, hi = route.n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (route.cum[m] <= dd) lo = m; else hi = m - 1; }
  const i = lo, j = route.closed ? (i + 1) % route.n : Math.min(route.n - 1, i + 1);
  const segL = (j === 0 ? route.len : route.cum[j]) - route.cum[i] || 1;
  const f = clamp((dd - route.cum[i]) / segL, 0, 1);
  const a = route.pts[i], b = route.pts[j];
  out.i = i;
  out.x = a.x + (b.x - a.x) * f + -route.dz[i] * off;
  out.z = a.z + (b.z - a.z) * f + route.dx[i] * off;
  out.dx = route.dx[i]; out.dz = route.dz[i];
  return out;
}

export function createEvents(scene, world, game, rec) {
  const roads = world.roads;
  const coast = roads[0], town = world.loop || roads[1], pass = roads[4], hubRoad = roads[5], saltRoad = roads[6], north = roads[7];
  const nearestIdx = (road, x, z) => { let b = 0, bd = 1e18; for (let i = 0; i < road.n; i++) { const d = (road.x[i] - x) ** 2 + (road.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  const straightness = (road, i, w) => {
    const n = road.n, a = (i - w + n) % n, b = (i + w) % n;
    return Math.abs(wrapAngle(Math.atan2(road.dx[b], road.dz[b]) - Math.atan2(road.dx[a], road.dz[a]))) + Math.abs(wrapAngle(Math.atan2(road.dx[i], road.dz[i]) - Math.atan2(road.dx[a], road.dz[a])));
  };
  const coastJ = nearestIdx(coast, hubRoad.x[hubRoad.n - 1], hubRoad.z[hubRoad.n - 1]);

  // ---------- event defs ----------
  const desertCtrl = [];
  for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, r = 170 + ((k * 37) % 5) * 18; desertCtrl.push([DESERT.x + Math.cos(a) * r, DESERT.z + Math.sin(a) * r * 0.8]); }
  const desertPts = splinePoints(desertCtrl, true, 3).map(([x, z]) => ({ x, z }));
  const townStart = nearestIdx(town, TOWN.x - 60, TOWN.z + TOWN.hh);
  const defs = [
    { id: 'coast', name: '海岸公路赛', type: '公路冲刺', color: 0xff8a3a, reward: 1.2,
      desc: '沿着环岛海岸公路一路向东北，全程约 3.2 公里，有长直道也有临海急弯。',
      route: () => makeRoute(M.sea ? roadSlice(coast, (coastJ + 12) % coast.n, -1, 3200) : roadSlice(coast, 60, 1, M.city ? 5000 : 3200), false, 1, 15) },
    { id: 'town', name: '港湾镇环道赛', type: '城市环道 · 3 圈', color: 0x5fc8ff, reward: 1.0,
      desc: '绕港湾镇环路跑 3 圈，四个直角弯，注意路边的锥桶和路灯。',
      route: () => makeRoute(roadSlice(town, townStart, 1, 99999), true, M.city ? 2 : 3, M.city ? 9.5 : 13) },
    { id: 'pass', name: '雪松岭山道赛', type: '山道冲刺', color: 0xffd23a, reward: 1.5,
      desc: '从西北海岸出发翻越雪松岭，连续发夹弯，最高点海拔一百多米。',
      route: () => makeRoute(roadSlice(pass, 0, 1, 99999), false, 1, 12) },
    { id: 'desert', name: '盐滩越野赛', type: '越野 · 2 圈', color: 0xe0b070, reward: 1.3,
      desc: '在西南的盐滩沙地上绕标志旗跑 2 圈，没有公路，越野车占优势。',
      route: () => makeRoute(desertPts, true, 2, 11), offroad: true },
    { id: 'chase', name: '警网突围', type: '五星追捕 · 60 秒', color: 0xff3d5a, reward: 1.0, chase: true,
      desc: '三星通缉起步，20 秒后升到四星、出动直升机，42 秒后五星全岛围堵。坚持 60 秒不被抓就算赢，撞毁警车、冲过路障有额外奖金。' },
  ];
  for (const d of defs) for (const k of ['name', 'desc', 'type']) d[k] = world.txt(d[k]);
  // start markers
  const markerPos = {
    coast: (() => { const r = defs[0].route(); return { x: r.pts[0].x, z: r.pts[0].z, h: Math.atan2(r.dx[0], r.dz[0]) }; })(),
    town: { x: town.x[townStart], z: town.z[townStart], h: Math.atan2(town.dx[townStart], town.dz[townStart]) },
    pass: { x: pass.x[2], z: pass.z[2], h: Math.atan2(pass.dx[2], pass.dz[2]) },
    desert: { x: desertPts[0].x, z: desertPts[0].z, h: Math.atan2(desertPts[1].x - desertPts[0].x, desertPts[1].z - desertPts[0].z) },
    chase: (() => { const i = M.city ? north.n * 0.42 | 0 : 60; return { x: north.x[i], z: north.z[i], h: Math.atan2(north.dx[i], north.dz[i]) }; })(),
  };
  const beamGeo = new THREE.CylinderGeometry(3.2, 3.2, 120, 20, 1, true).translate(0, 60, 0);
  const ringGeo = new THREE.RingGeometry(6.5, 8, 40).rotateX(-Math.PI / 2);
  const markers = [];
  for (const d of defs) {
    const p = markerPos[d.id]; d.start = p;
    const y = world.groundY(p.x, p.z);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.8, depthWrite: false }));
    beam.position.set(p.x, y, p.z); ring.position.set(p.x, y + 0.3, p.z);
    scene.add(beam, ring);
    markers.push({ def: d, beam, ring });
  }

  // ---------- speed traps ----------
  const traps = [];
  const trapMat = new THREE.MeshLambertMaterial({ color: 0x2a2f3a });
  const trapLight = new THREE.MeshBasicMaterial({ color: 0x3ad7ff });
  function addTrap(road, i, name) {
    const g = new THREE.Group();
    const w = road.width / 2 + 2;
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), trapMat); p1.position.set(-w, 3.5, 0);
    const p2 = p1.clone(); p2.position.x = w;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 0.6, 0.7, 0.6), trapMat); beam.position.y = 7;
    const cam = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 0.8), trapLight); cam.position.set(0, 6.4, 0);
    g.add(p1, p2, beam, cam);
    g.position.set(road.x[i], road.y[i], road.z[i]); g.rotation.y = Math.atan2(road.dx[i], road.dz[i]);
    scene.add(g);
    traps.push({ id: 'trap-' + traps.length, name: world.txt(name), road, i, x: road.x[i], z: road.z[i], dx: road.dx[i], dz: road.dz[i], last: null });
  }
  function bestStraight(road, from, to, w) { let b = from, bv = 1e9; for (let i = from; i < to; i += 5) { const v = straightness(road, i, w); if (v < bv) { bv = v; b = i; } } return b; }
  const cN = coast.n;
  addTrap(coast, bestStraight(coast, 0, Math.floor(cN * 0.3), 30), '东海岸测速');
  addTrap(coast, bestStraight(coast, Math.floor(cN * 0.45), Math.floor(cN * 0.7), 30), '西岸测速');
  addTrap(north, bestStraight({ ...north, n: north.n, closed: true }, 30, north.n - 30, 12), '松林测速');

  // ---------- danger signs (ramps) ----------
  const signs = [];
  const signMat = new THREE.MeshLambertMaterial({ color: 0xffc21a });
  const stripeTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#ffc21a'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#1a1a1a'; for (let i = -64; i < 128; i += 22) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 11, 0); g.lineTo(i + 11 + 64, 64); g.lineTo(i + 64, 64); g.fill(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
  function addSign(roadId, i, name) {
    const road = roads[roadId];
    const r = world.addRamp(roadId, road.cum[i], name);
    // wedge mesh following the ramp profile
    const segs = 10, P = [], I = [], U = [];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, u = -r.len / 2 + t * r.len, h = r.h * t * t * 0.4 + r.h * t * 0.6;
      for (const v of [-r.w / 2, r.w / 2]) P.push(u, h + 0.05, v);
      for (const v of [-r.w / 2, r.w / 2]) P.push(u, 0, v);
      U.push(0, t * 3, 1.5, t * 3, 0, t * 3, 1.5, t * 3);
    }
    for (let k = 0; k < segs; k++) {
      const a = k * 4, b = a + 4;
      I.push(a, b, a + 1, a + 1, b, b + 1); // top
      I.push(a + 2, a, b + 2, b + 2, a, b); // left side
      I.push(a + 1, a + 3, b + 1, b + 1, a + 3, b + 3); // right side
    }
    const e = segs * 4; I.push(e, e + 2, e + 1, e + 1, e + 2, e + 3); // back face
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(I); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: stripeTex, side: THREE.DoubleSide }));
    m.castShadow = true; m.receiveShadow = true;
    m.position.set(r.x, r.y, r.z);
    m.rotation.y = Math.atan2(r.dx, r.dz) - Math.PI / 2;
    scene.add(m);
    // warning sign
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3, 0.15), trapMat);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 0.1), signMat);
    const sx = r.x - r.dx * 40 + -r.dz * (road.width / 2 + 2), sz = r.z - r.dz * 40 + r.dx * (road.width / 2 + 2), sy = world.groundY(sx, sz);
    post.position.set(sx, sy + 1.5, sz); board.position.set(sx, sy + 3.2, sz); board.rotation.set(0, Math.atan2(r.dx, r.dz), Math.PI / 4);
    scene.add(post, board);
    signs.push({ id: 'sign-' + signs.length, name: world.txt(name), ramp: r });
  }
  addSign(0, bestStraight(coast, Math.floor(cN * 0.75), Math.floor(cN * 0.95), 25), '海崖飞跃');
  addSign(6, Math.floor(saltRoad.n * 0.62), '盐滩飞跃');
  addSign(7, Math.floor(north.n * 0.55), '松林飞跃');

  // ---------- drift zones ----------
  const zones = [];
  function addZone(road, i0, i1, name) {
    zones.push({ id: 'zone-' + zones.length, name: world.txt(name), road, i0, i1 });
    for (const i of [i0, i1]) {
      for (const sd of [-1, 1]) {
        const x = road.x[i] + -road.dz[i] * (road.width / 2 + 1.2) * sd, z = road.z[i] + road.dx[i] * (road.width / 2 + 1.2) * sd;
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 4, 8), new THREE.MeshBasicMaterial({ color: 0xb57bff }));
        p.position.set(x, road.y[i] + 2, z); scene.add(p);
      }
    }
  }
  addZone(pass, Math.floor(pass.n * 0.12), Math.floor(pass.n * 0.42), '雪松岭漂移区');
  if (M.city) { const b = roads[5], i = nearestIdx(b, 1050, -600); addZone(b, i - 45, i + 45, '港湾转角漂移区'); } else addZone(town, nearestIdx(town, TOWN.x + TOWN.hw, TOWN.z + 40), nearestIdx(town, TOWN.x + 40, TOWN.z - TOWN.hh), '港湾转角漂移区');

  // ---------- checkpoint gate ----------
  const gateMat = new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.9 });
  const gateMat2 = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
  function makeGate(mat) {
    const g = new THREE.Group();
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), mat); p1.position.set(-9, 4.5, 0);
    const p2 = p1.clone(); p2.position.x = 9;
    const top = new THREE.Mesh(new THREE.BoxGeometry(18.6, 1.2, 0.6), mat); top.position.y = 9;
    g.add(p1, p2, top); g.visible = false; scene.add(g); return g;
  }
  const gate1 = makeGate(gateMat), gate2 = makeGate(gateMat2);
  const finishTex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 16; const g = c.getContext('2d'); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(i * 8, j * 8, 8, 8); } const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; return t; })();
  const finishBanner = new THREE.Mesh(new THREE.PlaneGeometry(18, 1.6), new THREE.MeshBasicMaterial({ map: finishTex, side: THREE.DoubleSide }));
  finishBanner.position.y = 10.3; finishBanner.visible = false; gate1.add(finishBanner);

  // ---------- 任务 ----------
  const missions = createMissions({ scene, world, game, makeRoute, roadSlice, routeAt, bestStraight });
  for (const d of missions.defs) {
    const y = world.groundY(d.start.x, d.start.z);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.8, depthWrite: false }));
    beam.scale.set(0.45, 0.5, 0.45); beam.position.set(d.start.x, y, d.start.z); ring.position.set(d.start.x, y + 0.3, d.start.z); scene.add(beam, ring); markers.push({ def: d, beam, ring });
  }

  // ---------- 影子计时 ----------
  const ghosts = createGhosts({ scene, world, game, rec, routeAt });

  // ---------- race state ----------
  const ev = {
    defs, missions: missions.defs, nav: missions, makeRoute, roadSlice, find: (id) => defs.concat(missions.defs).find((d) => d.id === id), markers, traps, signs, zones,
    active: null, // {def, route, racers, cps, cpIdx, t, countdown, ...}
    nearMarker: null,
    driftZone: null,
    jump: null,
    _o: {},

    ghosts,
    /** tt：影子计时，没有对手、没有车流，跟影子车比 */
    start(def, player, tt = false) {
      game.traffic.clearAll(player.x, player.z);
      this.end(true);
      if (def.chase) {
        const st = def.start;
        player.place(st.x, st.z, st.h, 0);
        game.traffic.setStars(3); game.traffic.wanted.noEscape = true;
        this.active = { def, t: 0, countdown: 3, chase: true, timeLeft: 60 };
        player.frozen = true;
        return;
      }
      game.traffic.wanted.enabled = false;
      if (def.mission && !def.route) {
        const st = def.start; player.place(st.x, st.z, st.h, 0); player.frozen = true; game.skills.crash();
        this.active = missions.start(def, player); missions.begin(this.active, player);
        if (def.cops) { game.traffic.wanted.enabled = true; game.traffic.setStars(def.cops); game.traffic.wanted.noEscape = true; }
        return;
      }
      const route = def.route();
      const total = route.closed ? route.len * route.laps : route.len - 5;
      const cps = [];
      const step = route.closed ? Math.min(220, route.len / 5) : 220;
      const startD = 30;
      for (let d = startD + step; d < total - 10; d += step) cps.push(d);
      cps.push(total);
      const racers = tt ? [] : (def.rivals ? def.rivals(player.spec) : pickRivals(player.spec, def.offroad)).map((r, k) => {
        const mesh = buildCar(CARS[r.car], r.color, { lod: 1, quality: game.quality });
        scene.add(mesh);
        const off = k === 1 ? 3 : -3;
        return { ...r, mesh, d: def.solo ? 12 : k < 2 ? 24 : 12, off: def.solo ? -3 : off, v: 0, finished: null, x: 0, y: 0, z: 0, h: 0, slow: 0 };
      });
      const p = routeAt(route, 12, 3, this._o);
      player.place(p.x, p.z, Math.atan2(p.dx, p.dz), 0);
      player.frozen = true;
      this.active = { def, route, racers, cps, cpIdx: 0, t: 0, countdown: 3, total, pd: 12, pIdx: p.i, lapShown: 1, finished: false };
      for (const r of racers) this.placeRacer(r);
      if (tt) { player.nitro = 0.6; this.active.countdown = 2; game.traffic.empty = true; game.traffic.police.park(); ghosts.start(this.active, player); }
    },
    placeRacer(r) {
      const A = this.active, o = routeAt(A.route, r.d, r.off, this._o);
      r.x = o.x; r.z = o.z; r.y = world.groundY(o.x, o.z, r.v ? r.y : undefined); r.h = Math.atan2(o.dx, o.dz); r.i = o.i;
      r.mesh.position.set(r.x, r.y + 0.045, r.z); r.mesh.rotation.set(0, r.h, 0);
      const wheels = r.mesh.userData.wheels; r.spin = (r.spin || 0) + r.v * (game.simDt || 0.016) / 0.36; wheels.forEach((w) => (w.spin.rotation.x = r.spin));
    },
    end(silent) {
      const A = this.active;
      if (!A) return;
      if (A.racers) for (const r of A.racers) { scene.remove(r.mesh); }
      if (A.tt) { ghosts.end(A); game.traffic.empty = false; game.traffic.clearAll(game.player.x, game.player.z); }
      gate1.visible = gate2.visible = false; if (A.mission) { missions.end(A); if (A.def.cops) game.traffic.clearAll(game.player.x, game.player.z); }
      if (A.chase) game.traffic.clearAll(game.player.x, game.player.z);
      game.traffic.wanted.enabled = true; game.traffic.wanted.noEscape = false;
      game.player.frozen = false;
      this.active = null;
      game.traffic.focus = false; if (!silent) game.onEventEnd();
    },
    // player's along-route distance (monotone, near last known)
    trackPlayer(player) {
      const A = this.active, R = A.route;
      let best = A.pIdx, bd = 1e18;
      for (let k = -15; k <= 40; k++) {
        let i = A.pIdx + k;
        if (R.closed) i = ((i % R.n) + R.n) % R.n; else if (i < 0 || i >= R.n) continue;
        const d = (R.pts[i].x - player.x) ** 2 + (R.pts[i].z - player.z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      if (bd > 60 * 60) {
        // lost: global search
        for (let i = 0; i < R.n; i++) { const d = (R.pts[i].x - player.x) ** 2 + (R.pts[i].z - player.z) ** 2; if (d < bd) { bd = d; best = i; } }
      }
      const along = (player.x - R.pts[best].x) * R.dx[best] + (player.z - R.pts[best].z) * R.dz[best];
      let local = R.cum[best] + along;
      // unwrap laps
      if (R.closed) {
        const lapBase = Math.floor(A.pd / R.len) * R.len;
        let cand = lapBase + local;
        if (cand - A.pd > R.len / 2) cand -= R.len;
        if (A.pd - cand > R.len / 2) cand += R.len;
        local = cand;
      }
      A.pIdx = best;
      // only allow progress forward reasonably (no teleport jumps)
      if (local - A.pd < 80) A.pd = Math.max(A.pd - 30, local);
      A.off = Math.sqrt(bd);
    },

    update(dt, player, ctx) {
      const A = this.active;
      // markers animate
      const tt = performance.now() / 1000;
      for (const m of markers) { m.ring.rotation.y = tt; m.ring.scale.setScalar(1 + Math.sin(tt * 3) * 0.05); m.ring.visible = !A; const dq = Math.hypot(m.beam.position.x - player.x, m.beam.position.z - player.z); m.beam.visible = !A && game.cam?.mode !== 'top'; m.beam.material.opacity = (m.def.mission ? 0.13 : 0.2) * (0.55 + 0.45 * (game.env?.night || 0)) * clamp((dq - 6) / 60, 0.25, 1); if (m.def.mission) m.beam.position.y = m.ring.position.y - 0.3; }
      this.nearMarker = null;
      if (!A) {
        for (const m of markers) {
          const d = Math.hypot(player.x - m.def.start.x, player.z - m.def.start.z);
          if (d < 14) this.nearMarker = m.def;
        }
      }
      this.updateStunts(dt, player, ctx);
      if (!A) return;
      if (A.countdown > 0) {
        const before = Math.ceil(A.countdown);
        A.countdown -= dt;
        const after = Math.ceil(A.countdown);
        if (after !== before) { if (after > 0) game.audio.sfx('beep'); else { game.audio.sfx('go'); player.frozen = false; } }
        if (A.countdown <= 0) player.frozen = false;
        if (A.racers) for (const r of A.racers) this.placeRacer(r);
        if (A.chase || A.mission) return;
        if (A.tt) ghosts.update(A, player, dt);
        this.showGates();
        return;
      }
      A.t += dt;
      if (A.chase) {
        A.timeLeft -= dt;
        const W = game.traffic.wanted, want = A.t > 42 ? 5 : A.t > 20 ? 4 : 3;
        if (W.stars < want && A.timeLeft > 0) { W.stars = want; W.chaseT = 0; game.onWanted(want, 'escalate'); game.traffic.police.announce(); }
        if (A.timeLeft <= 0) { this.finishChase(true); }
        return;
      }
      if (A.finished) return;
      if (A.mission) { const r = missions.update(A, dt, player); if (r) this.finishMission(r); return; }
      this.trackPlayer(player); if (A.tt) ghosts.update(A, player, dt);
      // checkpoints
      const cpD = A.cps[A.cpIdx];
      const cp = routeAt(A.route, cpD, 0, this._o);
      const cpDist = Math.hypot(player.x - cp.x, player.z - cp.z);
      const gateR = A.def.offroad ? 16 : 13;
      const last = A.tt && A.cpIdx === A.cps.length - 1; // 计时赛的终点按压线那一刻算，不按靠近终点门算
      if (last ? A.pd >= cpD && cpDist < gateR + 20 : A.pd >= cpD - 2 && cpDist < gateR + 20 || cpDist < gateR) {
        A.cpIdx++;
        game.audio.sfx('cp');
        if (A.route.closed) { const lap = Math.floor((cpD + 1) / A.route.len) + 1; if (lap > A.lapShown && lap <= A.route.laps) { A.lapShown = lap; game.toast(`第 ${lap} / ${A.route.laps} 圈`); } }
        if (A.cpIdx >= A.cps.length) { this.finishRace(player); return; }
      }
      A.nextCp = routeAt(A.route, A.cps[A.cpIdx], 0, {});
      this.showGates();
      // AI racers
      for (const r of A.racers) {
        if (r.finished != null) { r.v *= Math.exp(-dt * 0.8); r.d += r.v * dt; this.placeRacer(r); continue; }
        const o = routeAt(A.route, r.d, 0, this._o);
        const look = routeAt(A.route, r.d + 25, 0, {});
        const real = player.sim, S = r.sim || CARS[r.car].sim;
        let target = Math.min(A.route.spd[o.i], A.route.spd[look.i] * 1.08) * r.skill * (real && S ? Math.sqrt(S.mu * 7.7 / A.route.latA) : 1); // 真实手感下对手也按实车水平过弯
        const cap = r.top * (A.def.offroad ? 0.62 + 0.38 * CARS[r.car].offroad : 1) * 0.96;
        target = Math.min(target, cap);
        const gap = r.d - A.pd;
        const rubber = gap > 0 ? clamp(1 - (gap - 20) / 300, 0.78, 1) : clamp(1 + (-gap - 60) / 400, 1, 1.15);
        target *= rubber;
        if (r.slow > 0) { r.slow -= dt; target *= 0.7; }
        r.v += clamp(target - r.v, (real ? -11 : -15) * dt, (real && S ? Math.min(S.a0, S.pw / Math.max(r.v, 1)) * (r.acc || 0.85) : r.accel * 0.75) * dt);
        r.d += r.v * dt;
        // lateral wander toward racing offset
        r.off += clamp(Math.sin(A.t * 0.3 + r.skill * 10) * 2.5 - r.off, -1, 1) * dt * 0.5;
        this.placeRacer(r);
        if (r.d >= A.total) r.finished = A.t;
        // contact with player
        const ct = {};
        if (Math.hypot(player.x - r.x, player.z - r.z) < 6 && carContact(player, r.x, r.z, r.h, ct)) {
          player.x += ct.nx * ct.pen; player.z += ct.nz * ct.pen;
          const rvx = player.vx - Math.sin(r.h) * r.v, rvz = player.vz - Math.cos(r.h) * r.v, vn = rvx * ct.nx + rvz * ct.nz;
          if (vn < 0) { player.vx -= 1.2 * vn * ct.nx * 0.6; player.vz -= 1.2 * vn * ct.nz * 0.6; r.v *= 0.9; r.slow = 0.6; if (-vn > 5) { if (r.mesh) dentOther(r.mesh, r.h, -ct.nx, -ct.nz, ct.ob, -vn); game.onCarHit(-vn, 'racer', false, ct); } }
        }
      }
      // standings
      const list = A.racers.map((r) => ({ name: r.name, d: r.finished != null ? A.total + 1000 - r.finished : r.d, me: false })).concat([{ name: '你', d: A.pd, me: true }]);
      list.sort((a, b) => b.d - a.d);
      A.place = list.findIndex((x) => x.me) + 1;
      A.standings = list;
      A.lap = A.route.closed ? clamp(Math.floor(Math.max(0, A.pd) / A.route.len) + 1, 1, A.route.laps) : 0;
      A.progress = clamp(A.pd / A.total, 0, 1);
      // reset onto route
      if (ctx.resetPressed) {
        const o = routeAt(A.route, Math.max(0, A.pd - 10), 0, {});
        player.place(o.x, o.z, Math.atan2(o.dx, o.dz), 8);
      }
    },
    showGates() {
      const A = this.active;
      if (!A || !A.cps) return;
      const place = (g, k) => {
        if (k >= A.cps.length) { g.visible = false; return; }
        const o = routeAt(A.route, A.cps[k], 0, {});
        g.position.set(o.x, world.groundY(o.x, o.z), o.z); g.rotation.y = Math.atan2(o.dx, o.dz); g.visible = true;
        const w = A.def.offroad ? 1.4 : (A.def.id === 'pass' ? 0.8 : 1); g.scale.set(w, 1, 1);
      };
      place(gate1, A.cpIdx); place(gate2, A.cpIdx + 1);
      finishBanner.visible = A.cpIdx === A.cps.length - 1;
      gateMat.color.setHex(finishBanner.visible ? 0xffffff : 0xff8a3a);
    },
    finishRace(player) {
      const A = this.active;
      A.finished = true;
      if (A.tt) { const t = A.t - Math.max(0, A.pd - A.total) / Math.max(5, player.speed), r = ghosts.finish(A, t, player); this.end(); game.onTimeTrial(A.def, r); return; }
      const place = 1 + A.racers.filter((r) => r.finished != null).length;
      const rewards = [6000, 3500, 2000, 1000];
      const reward = Math.round(rewards[place - 1] * A.def.reward / 100) * 100;
      const rows = A.racers.map((r) => ({ name: r.name, car: CARS[r.car].name, time: r.finished != null ? r.finished : A.t + (A.total - r.d) / Math.max(20, r.v) })).concat([{ name: '你', car: player.spec.name, time: A.t, me: true }]);
      rows.sort((a, b) => a.time - b.time);
      game.onRaceFinish({ def: A.def, place, reward, time: A.t, rows });
      setTimeout(() => { if (this.active === A) this.end(); }, 50);
    },
    finishMission(r) {
      const A = this.active; if (!A || !A.mission) return; const def = A.def; A.finished = true; this.end(); game.onMissionFinish(def, r);
    },
    /** 撞车 / 蹭车 / 险过 / 被捕，转给正在做的任务 */
    hit(v, car) { const A = this.active; if (A?.mission && !(A.countdown > 0) && v > 2.5) { A.def.hit?.(A, v); if (car) A.def.carHit?.(A); } },
    near() { const A = this.active; if (A?.mission) A.def.near?.(A); },
    finishChase(win) {
      const A = this.active;
      if (!A || !A.chase) return;
      const { wrecks, blocks } = game.traffic.wanted, reward = win ? 6000 + wrecks * 300 + blocks * 500 : 0;
      this.end();
      game.onChaseFinish(win, reward, { wrecks, blocks });
    },

    // ---------- free-roam stunts ----------
    updateStunts(dt, P, ctx) {
      for (const t of traps) {
        const lx = P.x - t.x, lz = P.z - t.z;
        const along = lx * t.dx + lz * t.dz, lat = Math.abs(lx * -t.dz + lz * t.dx);
        if (t.last !== null && Math.sign(along) !== Math.sign(t.last) && lat < t.road.width / 2 + 4 && Math.abs(along) < 10) game.onSpeedTrap(t, P.speed * 3.6);
        t.last = Math.abs(along) < 40 ? along : null;
      }
      // drift zones
      for (const z of zones) {
        const r = z.road;
        for (const [i, kind] of [[z.i0, 'start'], [z.i1, 'end']]) {
          const lx = P.x - r.x[i], lz = P.z - r.z[i];
          const along = lx * r.dx[i] + lz * r.dz[i], lat = Math.abs(lx * -r.dz[i] + lz * r.dx[i]);
          const key = kind + 'Last';
          if (z[key] != null && z[key] < 0 && along >= 0 && lat < r.width / 2 + 3) {
            if (kind === 'start' && !this.driftZone && !this.active) this.driftZone = { zone: z, score: 0, t: 0 };
            if (kind === 'end' && this.driftZone && this.driftZone.zone === z) { game.onDriftZone(z, this.driftZone.score); this.driftZone = null; }
          }
          z[key] = Math.abs(along) < 30 ? along : null;
        }
      }
      if (this.driftZone) {
        const D = this.driftZone; D.t += dt;
        if (P.drifting && P.speed > 9) D.score += P.speed * Math.min(1, Math.abs(P.slip) * 1.6) * dt * 12;
        if (D.t > 40) { game.onDriftZone(D.zone, D.score); this.driftZone = null; }
      }
    },
    onTakeoff(P, ramp) {
      const s = signs.find((x) => x.ramp === ramp);
      if (s) this.jump = { sign: s, x: P.x, z: P.z };
    },
    onLand(P) {
      if (this.jump) { const d = Math.hypot(P.x - this.jump.x, P.z - this.jump.z); game.onDangerSign(this.jump.sign, d); this.jump = null; }
    },
  };
  return ev;
}
