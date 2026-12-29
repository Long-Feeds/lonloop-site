// 落日狂飙 — 民用车流（警察逻辑在 police.js）
import * as THREE from '../vendor/three.module.min.js';
import { buildTraffic, buildCar, CARS } from './cars.js?v=2d587466';
import { createPolice } from './police.js?v=2d587466';
import { clamp } from './noise.js?v=2d587466';

const COLORS = [0xf2f2f2, 0x2b2f38, 0x8a1c1c, 0x1f4e8c, 0xc9c9c9, 0x3c6e47, 0xd9b24a, 0x6b4f8f, 0x9a9a9a, 0xe67e22];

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
    if (d < 2.3 && (!best || d < best.d)) best = { d, nx: dx / (d || 1), nz: dz / (d || 1) };
  }
  if (!best) return null;
  out.nx = best.nx; out.nz = best.nz; out.pen = 2.3 - best.d;
  return out;
}

export function createTraffic(scene, world, game, quality) {
  const N = quality === 'low' ? 16 : 26;
  const roads = world.roads;
  const tmp = {}, ct = {};
  const cars = [];
  const R = Math.random;

  function spawn(c, px, pz, minD, maxD, avoidView) {
    for (let tries = 0; tries < 40; tries++) {
      const road = roads[(R() * roads.length) | 0];
      const u = R() * (road.n - 1);
      roadPoint(road, u, 0, tmp);
      const d = Math.hypot(tmp.x - px, tmp.z - pz);
      if (d < minD || d > maxD) continue;
      if (avoidView && avoidView(tmp.x, tmp.z)) continue;
      c.road = road; c.u = u; c.dir = R() < 0.5 ? 1 : -1;
      if (!road.closed && (u < 20 || u > road.n - 20)) continue;
      c.lane = (road.width >= 16 ? 4 : 3.2) * c.dir;
      c.base = road.kind === 'town' ? 11 + R() * 4 : road.kind === 'pass' ? 13 + R() * 4 : 18 + R() * 7;
      c.speed = c.base; c.state = 'drive'; c.minD = 99; c.hit = false;
      c.mesh.visible = true;
      return true;
    }
    return false;
  }

  for (let i = 0; i < N; i++) {
    const kind = R() < 0.22 ? 'van' : 'sedan';
    // 高画质下，一部分社会车辆也用真实车型的简模
    const m = quality !== 'low' && i % 3 === 0 ? CARS[['su7', 'lynk03', 'yu7gt'][(i / 3 | 0) % 3]] : null;
    const mesh = m ? buildCar(m, m.paints[(R() * m.paints.length) | 0][1], { lod: 1, quality: 'low' }) : buildTraffic(kind, COLORS[(R() * COLORS.length) | 0]);
    scene.add(mesh);
    const c = { mesh, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, spin: 0, t: 0, id: i };
    cars.push(c);
  }

  const viewDir = new THREE.Vector3(); let cam = null;
  const inView = (x, z) => { if (!cam) return false; const dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz); return d < 260 && (dx * viewDir.x + dz * viewDir.z) / (d || 1) > 0.35; };
  const police = createPolice(scene, world, game, quality, { spawn, roadPoint, cars, inView });
  const W = police.wanted;

  const api = {
    cars, police, units: police.units, wanted: W,
    init(px, pz) { for (const c of cars) spawn(c, px, pz, 40, 500); police.init(px, pz); },
    clearAll: police.clearAll, addStar: police.addStar, setStars: police.setStars,

    update(dt, P, camera) {
      const px = P.x, pz = P.z;
      cam = camera; camera.getWorldDirection(viewDir);
      const sirens = W.stars > 0 && !W.search ? police.units.filter((u) => u.mode === 'chase') : [];

      // ---- civilians ----
      for (const c of cars) {
        if (c.state === 'drive') {
          // follow car ahead / player ahead
          let target = c.base;
          const lane = c.lane + c.dir * (c.pull || 0) * 2.6;
          roadPoint(c.road, c.u, lane, tmp);
          const fx = tmp.dx * c.dir, fz = tmp.dz * c.dir;
          const lookPlayer = (P.x - tmp.x) * fx + (P.z - tmp.z) * fz, latP = Math.abs((P.x - tmp.x) * -fz + (P.z - tmp.z) * fx);
          if (lookPlayer > 0 && lookPlayer < 22 && latP < 2.6) target = Math.min(target, (lookPlayer - 7) * 0.8);
          for (const o of cars) {
            if (o === c || o.road !== c.road || o.dir !== c.dir || o.state !== 'drive') continue;
            let du = (o.u - c.u) * c.dir; if (c.road.closed) { const n = c.road.n; du = ((du % n) + n) % n; }
            if (du > 0 && du < 11) target = Math.min(target, o.speed * 0.9 + (du - 4) * 0.8);
          }
          // 听到警笛就靠边减速让行
          let yieldTo = false;
          for (const u of sirens) if (Math.abs(u.x - tmp.x) < 85 && Math.abs(u.z - tmp.z) < 85) { yieldTo = true; break; }
          c.pull = clamp((c.pull || 0) + (yieldTo ? 0.8 : -0.4) * dt, 0, 1);
          if (yieldTo) target = Math.min(target, 5);
          c.speed += clamp(target - c.speed, -12 * dt, 4 * dt);
          c.speed = Math.max(0, c.speed);
          c.u += (c.dir * c.speed * dt) / 3;
          if (!c.road.closed && (c.u < 1 || c.u > c.road.n - 2)) { spawn(c, px, pz, 220, 480, inView); continue; }
          roadPoint(c.road, c.u, lane, tmp);
          c.x = tmp.x; c.z = tmp.z; c.y = tmp.y; c.h = Math.atan2(tmp.dx * c.dir, tmp.dz * c.dir);
          c.vx = Math.sin(c.h) * c.speed; c.vz = Math.cos(c.h) * c.speed;
        } else if (c.state === 'knocked') {
          c.t += dt;
          const k = Math.exp(-1.6 * dt);
          c.vx *= k; c.vz *= k; c.spin *= k;
          c.x += c.vx * dt; c.z += c.vz * dt; c.h += c.spin * dt;
          c.y = world.groundY(c.x, c.z);
          if (c.t > 5 && Math.hypot(c.x - px, c.z - pz) > 70) spawn(c, px, pz, 220, 480, inView);
        }
        // recycle far cars
        const d = Math.hypot(c.x - px, c.z - pz);
        if (d > 560) spawn(c, px, pz, 220, 480, inView);
        // player contact
        if (d < 6 && carContact(P, c.x, c.z, c.h, ct)) {
          const rvx = P.vx - c.vx, rvz = P.vz - c.vz;
          const vn = rvx * ct.nx + rvz * ct.nz;
          P.x += ct.nx * ct.pen * 0.7; P.z += ct.nz * ct.pen * 0.7;
          if (vn < 0) {
            const m1 = P.spec.mass || 1, m2 = 1.0;
            const j = -(1.3 * vn) / (1 / m1 + 1 / m2);
            P.vx += (j / m1) * ct.nx; P.vz += (j / m1) * ct.nz;
            if (c.state !== 'knocked') { c.state = 'knocked'; c.t = 0; }
            c.vx -= (j / m2) * ct.nx; c.vz -= (j / m2) * ct.nz; c.spin = (Math.random() - 0.5) * 3;
            c.x -= ct.nx * ct.pen * 0.3; c.z -= ct.nz * ct.pen * 0.3;
            c.hit = true;
            if (-vn > 3) game.onCarHit(-vn, 'traffic');
          }
        }
        // near-miss tracking
        if (c.state === 'drive') {
          if (d < 7) { c.minD = Math.min(c.minD, d); c.relV = Math.hypot(P.vx - c.vx, P.vz - c.vz); }
          else if (c.minD < 7) { if (!c.hit && c.minD < 3.9 && c.relV > 12) game.onNearMiss(c); c.minD = 99; c.hit = false; }
        }
        c.mesh.position.set(c.x, c.y + 0.045, c.z); c.mesh.rotation.y = c.h;
        const wh = c.mesh.userData.wheels; if (wh) { c.roll = (c.roll || 0) + (c.state === 'drive' ? c.speed : 0) * dt / 0.35; for (const w of wh) w.spin.rotation.x = c.roll; }
      }

      police.update(dt, P, camera);
    },
  };
  return api;
}
