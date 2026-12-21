// 落日狂飙 — 民用车流、巡逻警车、通缉与追捕
import * as THREE from '../vendor/three.module.min.js';
import { buildTraffic, buildCar, POLICE } from './cars.js';
import { Vehicle } from './physics.js';
import { clamp, wrapAngle } from './noise.js';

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
    const mesh = buildTraffic(kind, COLORS[(R() * COLORS.length) | 0]);
    scene.add(mesh);
    const c = { mesh, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, spin: 0, t: 0, id: i };
    cars.push(c);
  }

  // ---------- police ----------
  const units = [];
  for (let i = 0; i < 5; i++) {
    const mesh = buildCar(POLICE);
    scene.add(mesh);
    units.push({ mesh, mode: 'idle', veh: null, x: 0, y: 0, z: 0, h: 0, stuckT: 0, revT: 0, stun: 0, seenT: 0 });
  }
  const W = { stars: 0, evade: 0, bust: 0, chaseT: 0, cool: 0, lastHit: 0, enabled: true };

  function startPatrol(u, px, pz) {
    const c = u; c.mode = 'patrol'; c.veh = null;
    c.speed = 0;
    if (!spawn(Object.assign(c, { mesh: c.mesh }), px, pz, 250, 700)) { c.mode = 'idle'; c.mesh.visible = false; return; }
    c.base = Math.max(c.base, 17);
  }

  const api = {
    cars, units, wanted: W,
    init(px, pz) {
      for (const c of cars) spawn(c, px, pz, 40, 500);
      units.forEach((u, i) => { if (i < 3) startPatrol(u, px, pz); else { u.mode = 'idle'; u.mesh.visible = false; } });
    },
    clearAll(px, pz) {
      W.stars = 0; W.evade = 0; W.bust = 0; W.chaseT = 0;
      units.forEach((u, i) => { if (i < 3) startPatrol(u, px, pz); else { u.mode = 'idle'; u.mesh.visible = false; u.veh = null; } });
    },
    addStar(reason) {
      if (!W.enabled) return;
      const now = performance.now();
      if (now - W.lastHit < 2500 && W.stars > 0) return;
      W.lastHit = now;
      const before = W.stars;
      W.stars = Math.min(5, W.stars + 1);
      if (W.stars !== before) game.onWanted(W.stars, reason);
      W.evade = 0;
    },
    setStars(n) { W.stars = n; W.evade = 0; W.bust = 0; W.chaseT = 0; },

    update(dt, P, camera) {
      const px = P.x, pz = P.z;
      const viewDir = new THREE.Vector3(); camera.getWorldDirection(viewDir);
      const inView = (x, z) => { const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz); return d < 260 && (dx * viewDir.x + dz * viewDir.z) / (d || 1) > 0.35; };

      // ---- civilians ----
      for (const c of cars) {
        if (c.state === 'drive') {
          // follow car ahead / player ahead
          let target = c.base;
          roadPoint(c.road, c.u, c.lane, tmp);
          const fx = tmp.dx * c.dir, fz = tmp.dz * c.dir;
          const lookPlayer = (P.x - tmp.x) * fx + (P.z - tmp.z) * fz, latP = Math.abs((P.x - tmp.x) * -fz + (P.z - tmp.z) * fx);
          if (lookPlayer > 0 && lookPlayer < 22 && latP < 2.6) target = Math.min(target, (lookPlayer - 7) * 0.8);
          for (const o of cars) {
            if (o === c || o.road !== c.road || o.dir !== c.dir || o.state !== 'drive') continue;
            let du = (o.u - c.u) * c.dir; if (c.road.closed) { const n = c.road.n; du = ((du % n) + n) % n; }
            if (du > 0 && du < 11) target = Math.min(target, o.speed * 0.9 + (du - 4) * 0.8);
          }
          c.speed += clamp(target - c.speed, -12 * dt, 4 * dt);
          c.speed = Math.max(0, c.speed);
          c.u += (c.dir * c.speed * dt) / 3;
          if (!c.road.closed && (c.u < 1 || c.u > c.road.n - 2)) { spawn(c, px, pz, 220, 480, inView); continue; }
          roadPoint(c.road, c.u, c.lane, tmp);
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
        c.mesh.position.set(c.x, c.y, c.z); c.mesh.rotation.y = c.h;
      }

      // ---- police ----
      let nearest = 1e9;
      const chasers = units.filter((u) => u.mode === 'chase');
      const wantChasers = W.stars > 0 ? Math.min(5, W.stars + 1) : 0;
      if (W.stars > 0 && chasers.length < wantChasers) {
        // convert nearest patrol, else spawn idle
        let u = units.filter((q) => q.mode === 'patrol').sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz))[0];
        if (u && Math.hypot(u.x - px, u.z - pz) > 300) u = null;
        if (!u) u = units.find((q) => q.mode === 'idle') || units.find((q) => q.mode === 'patrol');
        if (u) {
          if (u.mode !== 'patrol') {
            const tmpc = { mesh: u.mesh };
            if (spawn(tmpc, px, pz, 160, 280, inView)) { roadPoint(tmpc.road, tmpc.u, tmpc.lane, tmp); u.x = tmp.x; u.z = tmp.z; u.h = Math.atan2(px - tmp.x, pz - tmp.z); }
            else { u.x = px - Math.sin(P.heading) * 200; u.z = pz - Math.cos(P.heading) * 200; u.h = P.heading; }
          }
          u.mode = 'chase';
          u.veh = new Vehicle(POLICE, world);
          u.veh.place(u.x, u.z, u.h, u.speed || 15);
          u.veh.radius = 1.1;
          u.mesh.visible = true; u.stuckT = 0; u.revT = 0; u.stun = 0;
        }
      } else if (W.stars === 0 && chasers.length) {
        for (const u of chasers) { u.veh = null; startPatrol(u, px, pz); }
      }

      for (const u of units) {
        if (u.mode === 'patrol') {
          const c = u;
          c.speed += clamp(c.base - c.speed, -10 * dt, 4 * dt);
          c.u += (c.dir * c.speed * dt) / 3;
          if ((!c.road.closed && (c.u < 1 || c.u > c.road.n - 2)) || Math.hypot(c.x - px, c.z - pz) > 900) { startPatrol(u, px, pz); continue; }
          roadPoint(c.road, c.u, c.lane, tmp);
          c.x = tmp.x; c.z = tmp.z; c.y = tmp.y; c.h = Math.atan2(tmp.dx * c.dir, tmp.dz * c.dir);
          u.mesh.position.set(c.x, c.y, c.z); u.mesh.rotation.set(0, c.h, 0);
          const d = Math.hypot(c.x - px, c.z - pz);
          // spotted speeding
          if (W.enabled && d < 75 && P.speed > 44 && W.stars === 0) api.addStar('speed');
          if (d < 6 && carContact(P, c.x, c.z, c.h, ct)) {
            P.x += ct.nx * ct.pen; P.z += ct.nz * ct.pen;
            const vn = P.vx * ct.nx + P.vz * ct.nz; if (vn < 0) { P.vx -= 1.3 * vn * ct.nx; P.vz -= 1.3 * vn * ct.nz; }
            if (W.enabled) api.addStar('ram');
            game.onCarHit(Math.abs(vn), 'police');
          }
          if (d < nearest && W.stars > 0) nearest = d;
          u.lights = false;
        } else if (u.mode === 'chase' && u.veh) {
          const v = u.veh;
          const dx = px - v.x, dz = pz - v.z, d = Math.hypot(dx, dz);
          nearest = Math.min(nearest, d);
          const lead = clamp(d / 45, 0, 1.4);
          let tx = px + P.vx * lead, tz = pz + P.vz * lead;
          // road-assisted navigation when far
          if (d > 90) {
            const q = world.roadQuery(v.x, v.z, 1);
            if (q && q.dist < q.road.width) {
              const sgn = (q.dx * dx + q.dz * dz) >= 0 ? 1 : -1;
              const ahead = roadPoint(q.road, q.i + sgn * 9, 0, {});
              tx = ahead.x; tz = ahead.z;
            }
          }
          const want = Math.atan2(tx - v.x, tz - v.z);
          const diff = wrapAngle(want - v.heading);
          const inp = { throttle: 1, brake: 0, steer: clamp(-diff * 2.2, -1, 1), handbrake: false, nitro: false };
          if (Math.abs(diff) > 1.3 && v.speed > 22) { inp.brake = 1; inp.throttle = 0; }
          if (Math.abs(diff) > 0.9 && v.speed > 16) inp.handbrake = true;
          if (d < 10 && P.speed < 6) { inp.throttle = 0.3; }
          if (u.stun > 0) { u.stun -= dt; inp.throttle = 0; inp.steer = 0; }
          // stuck → reverse
          if (v.speed < 2.5 && inp.throttle > 0.5) u.stuckT += dt; else u.stuckT = Math.max(0, u.stuckT - dt);
          if (u.stuckT > 1.2) { u.revT = 1.1; u.stuckT = 0; }
          if (u.revT > 0) { u.revT -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = -inp.steer; }
          v.topMul = 0.92 + W.stars * 0.055;
          v.update(dt, inp);
          if (v.inWater > 1.5 || (d > 430)) {
            const tmpc = { mesh: u.mesh };
            if (spawn(tmpc, px, pz, 170, 300, inView)) { roadPoint(tmpc.road, tmpc.u, tmpc.lane, tmp); v.place(tmp.x, tmp.z, Math.atan2(px - tmp.x, pz - tmp.z), 20); }
          }
          // contact with player
          if (d < 6 && carContact(P, v.x, v.z, v.heading, ct)) {
            const rvx = P.vx - v.vx, rvz = P.vz - v.vz, vn = rvx * ct.nx + rvz * ct.nz;
            P.x += ct.nx * ct.pen * 0.5; P.z += ct.nz * ct.pen * 0.5; v.x -= ct.nx * ct.pen * 0.5; v.z -= ct.nz * ct.pen * 0.5;
            if (vn < 0) {
              const m1 = P.spec.mass || 1, m2 = 1.4, j = -(1.25 * vn) / (1 / m1 + 1 / m2);
              P.vx += (j / m1) * ct.nx; P.vz += (j / m1) * ct.nz; v.vx -= (j / m2) * ct.nx; v.vz -= (j / m2) * ct.nz;
              if (-vn > 9) { u.stun = 1.5; game.onCarHit(-vn, 'police'); if (-vn > 14) api.addStar('ram'); }
            }
          }
          u.x = v.x; u.z = v.z; u.h = v.heading;
          v.applyTo(u.mesh);
          u.lights = true;
        }
        if (u.mesh.userData.siren) {
          const s = u.mesh.userData.siren, on = u.lights && (performance.now() / 160 | 0) % 2;
          s.red.color.setHex(u.lights ? (on ? 0xff2020 : 0x400000) : 0x550000);
          s.blue.color.setHex(u.lights ? (on ? 0x000040 : 0x2a50ff) : 0x000055);
        }
      }

      // ---- wanted logic ----
      W.nearest = nearest;
      if (W.stars > 0) {
        W.chaseT += dt;
        if (W.chaseT > 45 && W.stars < 5) { W.chaseT = 0; W.stars++; game.onWanted(W.stars, 'escalate'); }
        const need = 5 + W.stars * 1.6;
        if (nearest > 150) W.evade += dt; else W.evade = Math.max(0, W.evade - dt * 2);
        W.evadeFrac = clamp(W.evade / need, 0, 1);
        if (W.evade >= need) { const s = W.stars; api.clearAll(px, pz); game.onEscape(s); }
        if (nearest < 9 && P.speed < 3.5) W.bust += dt; else W.bust = Math.max(0, W.bust - dt);
        W.bustFrac = clamp(W.bust / 2.5, 0, 1);
        if (W.bust >= 2.5) { const s = W.stars; api.clearAll(px, pz); game.onBusted(s); }
      } else { W.evadeFrac = 0; W.bustFrac = 0; }
      return chasers.length > 0 || W.stars > 0 ? clamp(1 - nearest / 300, 0, 1) : 0;
    },
  };
  return api;
}
