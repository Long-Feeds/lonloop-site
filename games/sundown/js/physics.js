// 落日狂飙 — 街机向车辆物理（自行车模型 + 横向抓地衰减 + 漂移态）
import { clamp, lerp } from './noise.js?v=5a6dbae1';

export const G = 24;
const H = 1 / 120;
const contacts = [];

export class Vehicle {
  constructor(spec, world) {
    this.spec = spec; this.world = world;
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.heading = 0; this.yawRate = 0;
    this.pitch = 0; this.roll = 0;
    this.steerVis = 0; this.wheelSpin = 0;
    this.contact = true; this.airTime = 0; this.maxAir = 0;
    this.drifting = false; this.driftTime = 0; this.slip = 0;
    this.nitro = 0.6; this.nitroOn = false;
    this.onRoad = true; this.inWater = 0;
    this.groundPrev = 0;
    this.acc = 0; this.lastImpact = 0;
    this.gear = 1; this.rpm = 0.2;
    this.onEvent = null; // (type, data)
    this.radius = 1.15;
    this.topMul = 1; this.gripMul = 1; this.accMul = 1; this.frozen = false;
  }
  place(x, z, heading, speed = 0) {
    const g = this.world.groundInfo(x, z);
    this.x = x; this.z = z; this.y = g.y; this.heading = heading;
    this.vx = Math.sin(heading) * speed; this.vz = Math.cos(heading) * speed; this.vy = 0;
    this.yawRate = 0; this.groundPrev = g.y; this.contact = true; this.airTime = 0; this.drifting = false; this.inWater = 0;
    this.pitch = this.roll = 0;
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get forwardSpeed() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }

  update(dt, inp) {
    let t = dt;
    while (t > 1e-6) { const h = Math.min(H, t); this.step(h, inp); t -= h; }
    this.visual(dt, inp);
  }

  step(h, inp) {
    const s = this.spec, W = this.world;
    if (this.frozen) { this.vx = this.vz = 0; return; }
    let fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    let rx = -fz, rz = fx;
    let vF = this.vx * fx + this.vz * fz;
    let vR = this.vx * rx + this.vz * rz;
    const sp = Math.hypot(vF, vR);
    const gi = this.gi || W.groundInfo(this.x, this.z);
    this.onRoad = gi.onRoad;
    const surf = gi.onRoad ? 1 : lerp(0.55, 1, s.offroad);
    const contact = this.y - gi.y < 0.38;
    this.contact = contact;
    const nitro = inp.nitro && this.nitro > 0.01 && inp.throttle > 0;
    this.nitroOn = nitro;
    if (nitro) this.nitro = Math.max(0, this.nitro - h * 0.22);

    if (contact) {
      const top = s.top * this.topMul * (gi.onRoad ? 1 : lerp(0.62, 1, s.offroad)) * (nitro ? 1.2 : 1);
      let acc = 0;
      if (inp.throttle > 0) {
        if (vF < -0.5) acc += 20 * inp.throttle;
        else acc += s.accel * this.accMul * inp.throttle * Math.max(0, 1 - Math.pow(clamp(vF / top, 0, 1.2), 1.7)) * (nitro ? 1.75 : 1) + (vF > top ? -(vF - top) * 0.8 : 0);
      }
      if (inp.brake > 0) {
        if (vF > 0.8) acc -= 28 * inp.brake;
        else if (vF > -15) acc -= 10 * inp.brake;
      }
      if (inp.handbrake) acc -= Math.sign(vF) * 5;
      acc -= vF * Math.abs(vF) * 0.0007 + Math.sign(vF) * 0.5;
      if (inp.throttle <= 0 && inp.brake <= 0) acc -= Math.sign(vF) * 2.2;
      if (!gi.onRoad) acc -= vF * 0.12 * (1 - s.offroad);
      const nvF = vF + acc * h;
      vF = (Math.sign(nvF) !== Math.sign(vF) && inp.throttle <= 0 && Math.abs(vF) < 1.5 && !(inp.brake > 0)) ? 0 : nvF;
      this.acc = acc;

      // steering
      const spd = Math.abs(vF);
      const dirSign = vF >= -0.2 ? 1 : -1;
      const latG = s.grip * 1.45 * surf * this.gripMul;
      let target;
      const steer = inp.steer;
      if (this.drifting) target = -steer * (1.25 + 0.25 * s.drift) * clamp(spd / 10, 0, 1) + this.yawRate * 0.02;
      else target = -steer * Math.min(s.turn, latG / Math.max(spd, 1)) * clamp(spd / 4, 0, 1) * dirSign;
      if (inp.handbrake && spd > 10) target *= 1.6;
      const yawResp = this.drifting ? 3.2 : 9;
      this.yawRate += (target - this.yawRate) * Math.min(1, h * yawResp);

      // recompose and rotate
      this.vx = fx * vF + rx * vR; this.vz = fz * vF + rz * vR;
      this.heading += this.yawRate * h;
      fx = Math.sin(this.heading); fz = Math.cos(this.heading); rx = -fz; rz = fx;
      vF = this.vx * fx + this.vz * fz; vR = this.vx * rx + this.vz * rz;

      const slip = Math.atan2(Math.abs(vR), Math.max(Math.abs(vF), 0.1));
      this.slip = slip * Math.sign(vR);
      // drift state machine
      if (!this.drifting) {
        if ((inp.handbrake && spd > 12 && Math.abs(steer) > 0.2) || (slip > 0.3 / s.drift && spd > 14)) this.drifting = true;
      } else if ((slip < 0.09 && !inp.handbrake) || spd < 6) this.drifting = false;

      let grip;
      if (inp.handbrake) grip = 0.9;
      else if (this.drifting) grip = (1.5 / s.drift + Math.max(0, slip - 0.65) * 7) * surf;
      else grip = s.grip * surf * this.gripMul;
      const keep = Math.exp(-grip * h);
      const lost = vR * (1 - keep);
      vR *= keep;
      if (this.drifting && inp.throttle > 0) vF += Math.abs(lost) * 0.55 + s.accel * 0.25 * h * inp.throttle; // drift keeps momentum
      this.vx = fx * vF + rx * vR; this.vz = fz * vF + rz * vR;
      this.drifting && (this.driftTime += h);
      if (!this.drifting) this.driftTime = 0;
    } else {
      // airborne: slight air control
      this.yawRate *= Math.exp(-1.2 * h);
      this.yawRate += -inp.steer * 0.6 * h;
      this.heading += this.yawRate * h;
      this.drifting = false;
    }

    // integrate position
    const px = this.x, pz = this.z;
    this.x += this.vx * h; this.z += this.vz * h;

    // static collisions (two circles along the body)
    const L = (s.L || 4.4) * 0.28;
    fx = Math.sin(this.heading); fz = Math.cos(this.heading);
    for (const off of [L, -L]) {
      const cx = this.x + fx * off, cz = this.z + fz * off;
      W.collide(cx, cz, this.radius, contacts);
      for (const c of contacts) {
        if (c.o.kind === 'rock' && this.y > W.terrainH(c.o.x, c.o.z) + c.o.r * 0.6) continue;
        this.x += c.nx * c.pen; this.z += c.nz * c.pen;
        const vn = this.vx * c.nx + this.vz * c.nz;
        if (vn < 0) {
          const e = 0.25;
          this.vx -= (1 + e) * vn * c.nx; this.vz -= (1 + e) * vn * c.nz;
          // tangential scrub
          const tx = -c.nz, tz = c.nx, vt = this.vx * tx + this.vz * tz;
          this.vx -= tx * vt * 0.25; this.vz -= tz * vt * 0.25;
          this.yawRate += (off > 0 ? 1 : -1) * vt * 0.01;
          const impact = -vn;
          if (impact > 3 && this.onEvent) this.onEvent('crash', { impact, kind: c.o.kind });
        }
      }
    }
    // breakables
    if (W.breakables && this.speed > 3) {
      const n = W.breakables.hit(this.x + fx * L, this.z + fz * L, this.vx, this.vz, this.speed);
      if (n) { this.vx *= 0.96; this.vz *= 0.96; this.onEvent && this.onEvent('smash', { n }); }
    }

    // vertical
    const g2 = W.groundInfo(this.x, this.z);
    this.gi = g2;
    this.vy -= G * h;
    this.y += this.vy * h;
    if (this.y <= g2.y) {
      const slopeVy = clamp((g2.y - this.groundPrev) / h, -30, 30);
      const fall = this.vy - slopeVy;
      if (this.airTime > 0.25 && this.onEvent) this.onEvent('land', { air: this.airTime, fall, maxAir: this.maxAir });
      if (fall < -10) { const k = 0.92; this.vx *= k; this.vz *= k; }
      this.y = g2.y;
      this.vy = slopeVy;
      this.airTime = 0; this.maxAir = 0;
    } else if (this.y - g2.y > 0.6) {
      if (this.airTime === 0 && this.onEvent) this.onEvent('takeoff', { ramp: this.lastRamp });
      this.airTime += h; this.maxAir = Math.max(this.maxAir, this.y - g2.y);
    }
    if (g2.ramp) this.lastRamp = g2.ramp; else if (this.contact) this.lastRamp = null;
    this.groundPrev = g2.y;

    // water
    if (g2.y < -0.6 && this.y < 0.6) {
      this.inWater += h;
      this.vx *= Math.exp(-2.2 * h); this.vz *= Math.exp(-2.2 * h);
    } else this.inWater = 0;
    void px; void pz;
  }

  visual(dt, inp) {
    const s = this.spec, W = this.world;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = -fz, rz = fx;
    let tp = 0, tr = 0;
    if (this.airTime > 0.15) {
      tp = clamp(-this.vy * 0.025, -0.5, 0.5);
    } else {
      const a = s.wheelX || 1.4, b = (s.W || 1.9) / 2;
      const hf = W.groundY(this.x + fx * a, this.z + fz * a), hb = W.groundY(this.x - fx * a, this.z - fz * a);
      const hr = W.groundY(this.x + rx * b, this.z + rz * b), hl = W.groundY(this.x - rx * b, this.z - rz * b);
      tp = -Math.atan2(hf - hb, a * 2);
      tr = -Math.atan2(hr - hl, b * 2);
      // weight transfer
      tp += clamp(this.acc * 0.004, -0.06, 0.06);
    }
    const k = Math.min(1, dt * (this.airTime > 0.15 ? 2.5 : 12));
    this.pitch += (tp - this.pitch) * k;
    this.roll += (tr - this.roll) * k;
    this.steerVis += ((-inp.steer) * 0.5 - this.steerVis) * Math.min(1, dt * 10);
    this.wheelSpin += this.forwardSpeed * dt / (s.wheelR || 0.35);

    // gearbox for HUD / audio
    const v = Math.max(0, this.forwardSpeed), top = s.top * 1.05;
    const gears = 6, gw = top / gears;
    let g = clamp(Math.floor(v / gw) + 1, 1, gears);
    const lo = (g - 1) * gw;
    let rpm = clamp(0.28 + 0.72 * (v - lo) / gw, 0.2, 1);
    if (this.airTime > 0.1 || (this.drifting && inp.throttle > 0)) rpm = Math.min(1, rpm + 0.25);
    if (s.ev) { g = 1; rpm = clamp(0.12 + 0.88 * v / top, 0.12, 1); }
    if (inp.throttle <= 0) rpm *= 0.85;
    if (this.forwardSpeed < -0.5) { g = 0; rpm = clamp(0.3 + -this.forwardSpeed / 15, 0.3, 0.8); }
    this.gear = g; this.rpm += (rpm - this.rpm) * Math.min(1, dt * 10);
  }

  applyTo(mesh) {
    mesh.position.set(this.x, this.y + 0.045, this.z);
    mesh.rotation.set(0, 0, 0);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = this.heading;
    mesh.rotation.x = this.pitch;
    mesh.rotation.z = this.roll;
    const wheels = mesh.userData.wheels;
    if (wheels) {
      wheels[0].steer.rotation.y = this.steerVis; wheels[1].steer.rotation.y = this.steerVis;
      for (const w of wheels) w.spin.rotation.x = this.wheelSpin;
    }
    const body = mesh.userData.body;
    if (body) body.rotation.z = clamp(this.yawRate * this.forwardSpeed * 0.0025, -0.06, 0.06);
  }
}
