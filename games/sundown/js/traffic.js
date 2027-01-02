// 落日狂飙 — 民用车流（警察逻辑在 police.js）
import * as THREE from '../vendor/three.module.min.js';
import { buildFarCar, CARS } from './cars.js?v=d11dac6a';
import { createPolice } from './police.js?v=d11dac6a';
import { createHalos } from './halos.js?v=d11dac6a';
import { dentOther, healOther } from './damage.js?v=d11dac6a';
import { clamp } from './noise.js?v=d11dac6a';

function roadPoint(road, u, lane, out) {
  const n = road.n;
  let i = Math.floor(u), f = u - i;
  if (road.closed) { i = ((i % n) + n) % n; } else { i = clamp(i, 0, n - 2); f = clamp(u - i, 0, 1); }
  const j = road.closed ? (i + 1) % n : i + 1;
  const dx = road.dx[i], dz = road.dz[i];
  out.x = road.x[i] + (road.x[j] - road.x[i]) * f + -dz * lane;
  out.z = road.z[i] + (road.z[j] - road.z[i]) * f + dx * lane;
  out.y = road.y[i] + (road.y[j] - road.y[i]) * f;
  out.dx = dx; out.dz = dz;
  return out;
}

// two-circle vs two-circle overlap test between player vehicle and an agent
export function carContact(a, bx, bz, bh, out) {
  const la = (a.spec.L || 4.4) * 0.28, lb = 1.25;
  const fa = [Math.sin(a.heading), Math.cos(a.heading)], fb = [Math.sin(bh), Math.cos(bh)];
  let best = null;
  for (const oa of [la, -la]) for (const ob of [lb, -lb]) {
    const ax = a.x + fa[0] * oa, az = a.z + fa[1] * oa, cx = bx + fb[0] * ob, cz = bz + fb[1] * ob;
    const dx = ax - cx, dz = az - cz, d = Math.hypot(dx, dz);
    if (d < 2.3 && (!best || d < best.d)) best = { d, nx: dx / (d || 1), nz: dz / (d || 1), oa, ob };
  }
  if (!best) return null;
  out.nx = best.nx; out.nz = best.nz; out.oa = best.oa; out.ob = best.ob; // oa / ob：撞在两台车中心前后多少米
  out.pen = 2.3 - best.d;
  return out;
}

// ---------- 翻滚：撞得够狠的车按刚体翻出去，靠最低的那个角着地，最后停在某一面上 ----------
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), HY = 0.72;
function startFlip(c, dx, dz, v) {
  c.state = 'flip'; c.t = 0; c.rest = false; c.q = (c.q || new THREE.Quaternion()).setFromEuler(new THREE.Euler(0, c.h, 0, 'YXZ')); c.cy = c.y + HY + 0.05; c.vy = clamp(2 + v * 0.14, 2.4, 6.5);
  const side = Math.abs(-dx * Math.cos(c.h) + dz * Math.sin(c.h)), rate = clamp(1.8 + v * 0.2, 2.4, 7.5) * (0.45 + 0.55 * side); // 侧面挨撞滚得最快
  c.w = (c.w || new THREE.Vector3()).set(dz * rate, (Math.random() - 0.5) * (1.5 + v * 0.1), -dx * rate); // 绕「上 × 推力方向」翻
}
function flipStep(c, dt, world) {
  const hx = c.W / 2, hz = c.L / 2; let n = Math.max(1, Math.ceil(dt * 120)); const h = dt / n, first = !c.landed;
  while (n--) {
    c.x += c.vx * h; c.z += c.vz * h; const g = world.groundY(c.x, c.z, c.cy);
    if (c.rest) { const k = Math.exp(-2.4 * h); c.vx *= k; c.vz *= k; c.cy = g + c.sup; continue; }
    c.vy -= 13 * h; c.cy += c.vy * h;
    const a = c.w.length(); if (a > 1e-4) { _q.setFromAxisAngle(_v.copy(c.w).divideScalar(a), a * h); c.q.premultiply(_q); }
    const ax = _v.set(1, 0, 0).applyQuaternion(c.q).y, ay = _v.set(0, 1, 0).applyQuaternion(c.q).y, az = _v.set(0, 0, 1).applyQuaternion(c.q).y, sup = Math.abs(ax) * hx + Math.abs(ay) * HY + Math.abs(az) * hz;
    if (c.cy < g + sup) {
      c.cy = g + sup; if (c.vy < -2.5) c.bump = -c.vy; c.vy = c.vy < -1.2 ? -c.vy * 0.28 : 0; c.landed = true;
      // 支撑力作用在最低的角上，产生让车倒向某一面的力矩
      const m = Math.max(Math.abs(ax), Math.abs(ay), Math.abs(az)); _w.set(-Math.sign(ax) * hx, -Math.sign(ay) * HY, -Math.sign(az) * hz).applyQuaternion(c.q); const N = 7.5 * clamp((1 - m) * 14, 0, 1);
      c.w.x -= _w.z * N * h; c.w.z += _w.x * N * h; c.w.multiplyScalar(Math.exp(-(m > 0.97 ? 5 : 1.1) * h)); const k = Math.exp(-1.5 * h); c.vx *= k; c.vz *= k;
      if (m > 0.992 && c.w.length() < 0.7) { c.rest = true; c.sup = sup; }
    }
  }
  c.y = world.groundY(c.x, c.z, c.cy); return first && c.landed;
}

// 路上的社会车辆：全部用真实车型的简模，家用车多、超跑少
const STREET = ['hongguang', 'su7', 'lynk03', 'yu7gt', 'hongguang', 'zeekr001', 'tank300', 'et5t', 'lynk07gt', 'rs6'];
export function createTraffic(scene, world, game, quality) {
  const city = world.map.city, N = quality === 'low' ? (city ? 20 : 16) : city ? 38 : 26, FAR = quality === 'low' ? 26 : 48;
  const roads = world.roads;
  const tmp = {}, ct = {};
  const cars = [];
  const R = Math.random;

  /** 城里按车道走：四车道靠内或靠外，单行道两条都朝前 */
  const laneOf = (r) => (r.kind === 'city4' ? r.width * (R() < 0.5 ? 0.13 : 0.365) : r.kind === 'lane2' ? (R() < 0.5 ? -2.6 : 2.6) : r.width * 0.26);
  /** 到路口时有一部分车转弯：换到另一条路，差的那段位移慢慢收掉，看起来就是拐过去 */
  function turn(c, j) {
    if (R() > 0.4) return; const arms = j.arms.filter((a) => a.R !== c.road && !(a.R.def.oneway && a.s < 0) && a.R.n > 60); if (!arms.length) return; const a = arms[(R() * arms.length) | 0], x = c.x, z = c.z, r = a.R, lane = laneOf(r), u = clamp(a.i + a.s * Math.max(2, a.k - 2), 2, r.n - 3), w = (r.kind === 'lane2' ? 1 : a.s) * lane;
    if (cars.some((o) => o !== c && o.road === r && o.state === 'drive' && o.dir === a.s && Math.abs(o.u - u) < 5)) return; roadPoint(r, u, w, tmp); if (Math.hypot(tmp.x - x, tmp.z - z) > 26) return; c.road = r; c.u = u; c.dir = a.s; c.lane = w; c.base = r.def.base * (0.85 + R() * 0.3); c.ox = x - tmp.x; c.oz = z - tmp.z; c.speed = Math.min(c.speed, 7); c.slow = 1.6;
  }
  let here = null, focus = null; // 玩家脚下的路；focus：任务要求车流集中到这条路
  function spawn(c, px, pz, minD, maxD, avoidView) {
    if (focus) { minD = 150; maxD = 520; }
    for (let tries = 0; tries < 40; tries++) {
      const near = here && R() < (focus ? 0.9 : city && api.thin ? 0.1 : 0.5), road = near ? here.road : roads[(R() * roads.length) | 0];
      let u = R() * (road.n - 1); if (near) { u = here.i + (R() < 0.5 ? -1 : 1) * (minD + R() * (maxD - minD)) / 3; if (road.closed) u = ((u % road.n) + road.n) % road.n; else if (u < 0 || u > road.n - 1) continue; }
      if (road.def.quiet) continue; roadPoint(road, u, 0, tmp);
      const d = Math.hypot(tmp.x - px, tmp.z - pz);
      if (d < minD || d > maxD) continue;
      if (avoidView && d < 380 && avoidView(tmp.x, tmp.z)) continue;
      if (focus && (tmp.x - px) * focus.fx + (tmp.z - pz) * focus.fz < 0) continue;
      if (cars.some((o) => o !== c && o.road === road && o.state === 'drive' && Math.abs(o.u - u) < 6)) continue;
      c.road = road; c.u = u; c.dir = road.def.oneway || R() < 0.5 ? 1 : -1; c.ox = c.oz = 0; if (city && world.junctionAt(tmp.x, tmp.z)) continue;
      if (!road.closed && (u < 20 || u > road.n - 20)) continue;
      c.lane = city ? laneOf(road) * c.dir : (road.kind === 'expwy' ? (R() < 0.6 ? 8.6 : 5.2) : road.width >= 16 ? 4 : road.width < 8 ? 1.7 : 3.2) * c.dir;
      c.base = road.def.base ? road.def.base * (0.85 + R() * 0.3) : road.kind === 'town' ? 11 + R() * 4 : road.kind === 'pass' ? 13 + R() * 4 : 18 + R() * 7;
      c.speed = c.base; c.state = 'drive'; c.lastJ = null; if (city) { roadPoint(road, u, c.lane, tmp); c.x = tmp.x; c.z = tmp.z; c.h = Math.atan2(tmp.dx * c.dir, tmp.dz * c.dir); } c.minD = 99; c.hit = false;
      c.mesh.visible = true; healOther(c.mesh); c.landed = false; if (c.L) c.mesh.rotation.set(0, 0, 0);
      return true;
    }
    return false;
  }

  for (let i = 0; i < N; i++) {
    const key = STREET[i % STREET.length], m = CARS[key], paint = m.paints[(R() * m.paints.length) | 0][1];
    const mesh = buildFarCar(m, paint, { lod: 1, quality: 'low' });
    scene.add(mesh);
    const c = { mesh, key, color: paint, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, spin: 0, t: 0, id: i, W: m.W, L: m.L };
    cars.push(c);
  }

  const viewDir = new THREE.Vector3(); let cam = null;
  const inView = (x, z) => { if (!cam) return false; const dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz); return d < 260 && (dx * viewDir.x + dz * viewDir.z) / (d || 1) > 0.35; };
  const police = createPolice(scene, world, game, quality, { spawn, roadPoint, cars, inView });
  const W = police.wanted;

  const halos = createHalos(scene, cars, quality);
  const api = {
    halos, calm: 1, // calm：坏天气里车流放慢
    cars, police, units: police.units, wanted: W,
    init(px, pz) { for (const c of cars) spawn(c, px, pz, 40, 500); police.init(px, pz); },
    clearAll: police.clearAll, addStar: police.addStar, setStars: police.setStars, keepStars: police.keepStars,

    update(dt, P, camera) {
      const px = P.x, pz = P.z; const rq = world.roadQuery(px, pz, 2); here = rq && rq.dist < 30 ? rq : here;
      focus = api.focus ? { fx: Math.sin(P.heading), fz: Math.cos(P.heading) } : null;
      cam = camera; camera.getWorldDirection(viewDir);
      const sirens = W.stars > 0 && !W.search ? police.units.filter((u) => u.mode === 'chase') : [];

      // ---- civilians ----
      for (const c of cars) {
        // 影子计时：路上清空；结束后再放回来
        if (api.empty) { if (c.state !== 'off') { c.state = 'off'; c.mesh.visible = false; c.x = c.z = 1e6; c.vx = c.vz = c.speed = 0; } continue; }
        if (c.state === 'off' && !spawn(c, px, pz, 80, 480, inView)) continue;
        if (c.state === 'drive') {
          // follow car ahead / player ahead
          let target = c.base * api.calm;
          const lane = c.lane + c.dir * (c.pull || 0) * 2.6;
          roadPoint(c.road, c.u, lane, tmp);
          const fx = tmp.dx * c.dir, fz = tmp.dz * c.dir;
          const lookPlayer = (P.x - tmp.x) * fx + (P.z - tmp.z) * fz, latP = Math.abs((P.x - tmp.x) * -fz + (P.z - tmp.z) * fx);
          const vP = P.vx * fx + P.vz * fz; // 玩家在前面：按车速差提前收油，跟着走，不追尾
          if (lookPlayer > 0 && latP < 2.7 && lookPlayer < 14 + Math.max(0, c.speed - vP) * 1.8) target = Math.min(target, Math.max(0, vP) + (lookPlayer - 9 - c.speed * 0.25) * 0.7);
          for (const o of cars) {
            if (o === c || o.road !== c.road || o.dir !== c.dir || o.state !== 'drive') continue;
            let du = (o.u - c.u) * c.dir; if (c.road.closed) { const n = c.road.n; du = ((du % n) + n) % n; }
            if (du > 0 && du < 11) target = Math.min(target, o.speed * 0.9 + (du - 4) * 0.8);
          }
          // 红灯停车；过路口时可能转弯
          if (city) { if (c.slow > 0) { c.slow -= dt; target = Math.min(target, 7); } if (c.road.stops) for (const s of c.road.stops) { if (s.dir !== c.dir) continue; const du = (s.i - c.u) * c.dir * 3; if (du < 0 || du > 46) continue; const st = world.signal(s.j, s.g); if (st === 'r' || (st === 'y' && du > c.speed * 0.9)) target = Math.min(target, Math.max(0, (du - 3.5) * 0.62)); }
            if ((c.jt = (c.jt || 0) - dt) < 0) { const j = world.junctionAt(tmp.x, tmp.z); if (j && j !== c.lastJ) { c.lastJ = j; turn(c, j); roadPoint(c.road, c.u, c.lane, tmp); } c.jt = 0.12; } }
          // 听到警笛就靠边减速让行
          let yieldTo = false;
          for (const u of sirens) if (Math.abs(u.x - tmp.x) < 85 && Math.abs(u.z - tmp.z) < 85) { yieldTo = true; break; }
          c.pull = clamp((c.pull || 0) + (yieldTo ? 0.8 : -0.4) * dt, 0, 1);
          if (yieldTo) target = Math.min(target, 5);
          c.speed += clamp(target - c.speed, -12 * dt, 4 * dt);
          c.speed = Math.max(0, c.speed);
          c.u += (c.dir * c.speed * dt) / 3;
          if (!c.road.closed && (c.u < 1 || c.u > c.road.n - 2)) { spawn(c, px, pz, 220, 480, inView); continue; }
          roadPoint(c.road, c.u, c.lane + c.dir * (c.pull || 0) * 2.6, tmp); // 刚拐弯的车已经换了车道，要重算
          if (c.ox || c.oz) { const h0 = c.h, px0 = c.x, pz0 = c.z, k = Math.exp(-1.9 * dt); c.ox *= k; c.oz *= k; if (Math.hypot(c.ox, c.oz) < 0.05) c.ox = c.oz = 0; c.x = tmp.x + c.ox; c.z = tmp.z + c.oz; c.y = world.groundY(c.x, c.z, tmp.y + 0.5); const mx = c.x - px0, mz = c.z - pz0, want = Math.hypot(mx, mz) > 0.01 ? Math.atan2(mx, mz) : h0; c.h = h0 + Math.atan2(Math.sin(want - h0), Math.cos(want - h0)) * Math.min(1, dt * 5); }
          else { c.x = tmp.x; c.z = tmp.z; c.y = tmp.y; const w = Math.atan2(tmp.dx * c.dir, tmp.dz * c.dir); c.h = city ? c.h + Math.atan2(Math.sin(w - c.h), Math.cos(w - c.h)) * Math.min(1, dt * 9) : w; }
          c.vx = Math.sin(c.h) * c.speed; c.vz = Math.cos(c.h) * c.speed;
        } else if (c.state === 'knocked') {
          c.t += dt;
          const k = Math.exp(-1.6 * dt);
          c.vx *= k; c.vz *= k; c.spin *= k;
          c.x += c.vx * dt; c.z += c.vz * dt; c.h += c.spin * dt;
          c.y = world.groundY(c.x, c.z, c.y);
          if (c.t > 5 && Math.hypot(c.x - px, c.z - pz) > 70) spawn(c, px, pz, 220, 480, inView);
        }
        else if (c.state === 'flip') {
          c.t += dt; if (flipStep(c, dt, world) || c.bump > 3) { game.sparks(c.x, c.y + 0.3, c.z, 14, c.vx, c.vz); game.audio.sfx('crash', clamp(0.25 + (c.bump || 0) * 0.06, 0, 0.8)); } c.bump = 0;
          if (c.rest && c.t < 30 && (c.smoke = (c.smoke || 0) - dt) < 0) { c.smoke = 0.22; game.puff(c.x + (R() - 0.5), c.cy + 0.6, c.z + (R() - 0.5), 0x5a5a60, 1.6, 1.3); }
          if (c.t > 9 && Math.hypot(c.x - px, c.z - pz) > 90 && !inView(c.x, c.z)) { spawn(c, px, pz, 220, 480, inView); continue; }
        }
        // recycle far cars
        const d = Math.hypot(c.x - px, c.z - pz);
        if (d > 560 || (focus && d > 60 && (c.x - px) * focus.fx + (c.z - pz) * focus.fz < 0)) spawn(c, px, pz, 220, 480, inView);
        // player contact
        if (d < 6 && !(c.state === 'flip' && c.cy - c.y > 2.2) && carContact(P, c.x, c.z, c.h, ct)) {
          const rvx = P.vx - c.vx, rvz = P.vz - c.vz;
          const vn = rvx * ct.nx + rvz * ct.nz;
          P.x += ct.nx * ct.pen * 0.7; P.z += ct.nz * ct.pen * 0.7;
          if (vn < 0) {
            const m1 = P.spec.mass || 1, m2 = 1.0;
            const j = -(1.3 * vn) / (1 / m1 + 1 / m2);
            P.vx += (j / m1) * ct.nx; P.vz += (j / m1) * ct.nz;
            const was = c.state === 'flip', hard = -vn * Math.sqrt(m1), side = Math.abs(-ct.nx * Math.cos(c.h) + ct.nz * Math.sin(c.h));
            c.vx -= (j / m2) * ct.nx; c.vz -= (j / m2) * ct.nz; c.spin = (Math.random() - 0.5) * 3;
            const flip = !was && hard > (side > 0.55 ? 8.5 : 13); if (flip || (was && c.rest && hard > 9)) startFlip(c, -ct.nx, -ct.nz, hard); else if (!was && c.state !== 'knocked') { c.state = 'knocked'; c.t = 0; }
            c.x -= ct.nx * ct.pen * 0.3; c.z -= ct.nz * ct.pen * 0.3;
            c.hit = true;
            if (-vn > 3 && !(was && !flip)) { dentOther(c.mesh, c.h, -ct.nx, -ct.nz, ct.ob, -vn); game.onCarHit(-vn, 'traffic', flip, ct); }
          }
        }
        // near-miss tracking
        if (c.state === 'drive') {
          // 按相对运动算最近距离，高速会车时不会因为帧率低漏判
          if (d < 16) { const rx = c.x - P.x, rz = c.z - P.z, wx = c.vx - P.vx, wz = c.vz - P.vz, w2 = wx * wx + wz * wz || 1, tc = clamp(-(rx * wx + rz * wz) / w2, -dt, dt); c.minD = Math.min(c.minD, Math.hypot(rx + wx * tc, rz + wz * tc)); c.relV = Math.sqrt(w2); }
          else if (c.minD < 99) { if (!c.hit && c.minD < 4.2 && c.relV > 12) game.onNearMiss(c); c.minD = 99; c.hit = false; }
        }
        if (c.state === 'flip') { c.mesh.quaternion.copy(c.q); c.mesh.position.set(0, -HY + 0.03, 0).applyQuaternion(c.q); c.mesh.position.x += c.x; c.mesh.position.y += c.cy; c.mesh.position.z += c.z; } else { c.mesh.position.set(c.x, c.y + 0.045, c.z); c.mesh.rotation.set(0, c.h, 0); }
        const dc = Math.hypot(c.x - camera.position.x, c.z - camera.position.z), F = c.mesh.userData; if (F.setFar) F.setFar(dc > FAR + (F.isFar ? -4 : 4));
        const wh = F.isFar ? null : F.wheels; if (wh) { c.roll = (c.roll || 0) + (c.state === 'drive' ? c.speed : 0) * dt / 0.35; for (const w of wh) w.spin.rotation.x = c.roll; }
      }

      police.update(dt, P, camera);
    },
  };
  return api;
}
