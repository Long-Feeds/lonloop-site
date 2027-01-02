// 落日狂飙 — 车辆物理。两套手感：真实（轮胎侧偏 + 摩擦圆 + 载荷转移 + 按实车功率）与爽快（街机）；警车与对手用街机那套
import { VGEARS } from './engine.js?v=d11dac6a';
import { clamp, lerp } from './noise.js?v=d11dac6a';

export const G = 24;
const H = 1 / 120;
const contacts = [];
const GEARS = [0.2, 0.33, 0.48, 0.65, 0.83, 1.03];

export class Vehicle {
  constructor(spec, world) {
    this.spec = spec; this.world = world;
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.heading = 0; this.yawRate = 0;
    this.pitch = 0; this.roll = 0;
    this.steerVis = 0; this.wheelSpin = 0;
    this.contact = true; this.airTime = 0; this.maxAir = 0; this.jumping = false; this.lastRamp = null;
    this.drifting = false; this.driftTime = 0; this.slip = 0;
    this.nitro = 0.6; this.nitroOn = false;
    this.onRoad = true; this.inWater = 0;
    this.groundPrev = 0;
    this.acc = 0; this.lastImpact = 0;
    this.gear = 1; this.rpm = 0.2;
    this.onEvent = null; // (type, data)
    this.radius = 1.15;
    this.topMul = 1; this.gripMul = 1; this.accMul = 1; this.frozen = false;
    this.box = null; this.ped = 0; this.hold = 0; this.tap = 9; this.lastHold = 9; this.kick = false; this.shiftCd = 0; this.shiftK = 0.12; // box：玩家的挡位模式 'D' / 'S'；警车和对手没有
    this.grade = 0; this.bank = 0; this.sim = false; this.delta = 0; this.ax = 0; this.ay = 0; this.shiftT = 0; this.simGear = 1;
    this.sus = { p: 0, pv: 0, r: 0, rv: 0, y: 0, yv: 0, vy: 0 };
  }
  place(x, z, heading, speed = 0) {
    const g = this.world.groundInfo(x, z);
    this.x = x; this.z = z; this.y = g.y; this.heading = heading;
    this.vx = Math.sin(heading) * speed; this.vz = Math.cos(heading) * speed; this.vy = 0;
    this.yawRate = 0; this.groundPrev = g.y; this.contact = true; this.airTime = 0; this.jumping = false; this.lastRamp = null; this.drifting = false; this.inWater = 0;
    this.pitch = this.roll = 0; this.grade = this.bank = 0; this.delta = this.ax = this.ay = 0; this.simGear = 1; Object.keys(this.sus).forEach((k) => (this.sus[k] = 0));
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get forwardSpeed() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }

  // 键盘 / 触屏只有「踩」和「不踩」：换算成右脚的踏板行程。D 挡像平时开车：先给半油，按住会再深一点；连点两下按住、S 挡或氮气才是地板油
  pedal(dt, inp) {
    const t = inp.throttle;
    if (t > 0) { if (!this.hold && this.tap < 0.3 && this.lastHold < 0.3) this.kick = true; this.hold += dt; } else { if (this.hold) { this.lastHold = this.hold; this.tap = 0; } this.hold = 0; this.tap += dt; this.kick = false; }
    let tg = t; if (this.box === 'D' && !inp.analog && !inp.nitro && !this.kick && t > 0) tg = 0.5 + clamp((this.hold - 1.5) * 0.12, 0, 0.24) + clamp(this.grade * 0.6, 0, 0.09); // 上坡脚会自然踩深一点
    const up = inp.nitro || this.kick ? 9 : this.box === 'S' ? 6 : this.ped < 0.4 ? 2.8 : 1.1, d = tg - this.ped; this.ped += clamp(d, -(this.box === 'S' ? 7 : 4) * dt, up * dt);
    const o = this._inp || (this._inp = {}); Object.assign(o, inp); o.throttle = this.ped < 0.02 ? 0 : this.ped; return o;
  }
  // 自动变速箱。D：浅油早升挡、巡航只有一两千转，深踩才降挡；S：高转才换。电车只有一个挡，速度多快就多高的音调
  gearbox(dt, v) {
    const s = this.spec, S = this.box === 'S', p = this.ped, k = Math.pow(p, 1.8); this.shiftCd -= dt;
    if (s.ev && !(this.vgear && S)) { this.simGear = 1; return [1, clamp(0.1 + 0.86 * Math.pow(v / s.top, 0.85) + 0.05 * p, 0.1, 1)]; }
    const base = s.ev ? VGEARS.map((q) => q * s.top) : s.sim?.gears || GEARS.map((q) => q * s.top);
    const T = S || s.ev ? base : (this._dg && this._dgOf === s ? this._dg : (this._dgOf = s, this._dg = [...base, base[base.length - 1] * 1.27, base[base.length - 1] * 1.6]));
    let n = Math.min(this.simGear, T.length); let up = S ? lerp(0.62, 0.985, p) : lerp(0.27, 0.92, k), dn = S ? lerp(0.36, 0.56, p) : lerp(0.145, 0.5, k);
    // 坡道逻辑：上坡晚升挡、早降挡，不来回跳；长下坡松油门时降一挡，靠发动机拖住
    const g = this.grade, hill = g > 0.03 && p > 0.1 ? clamp((g - 0.03) * 5, 0, 0.3) : g < -0.04 && p < 0.05 ? clamp((-g - 0.04) * 6, 0, 0.32) : 0; if (hill) { up = Math.min(0.985, up + hill); dn = Math.min(up * 0.62, dn + hill * 0.75); }
    if (this.shiftCd <= 0) {
      if (n < T.length && v > T[n - 1] * up && !(this.drifting && p > 0.3)) { n++; this.shiftCd = S ? 0.12 : 0.4; this.shiftT = s.ev ? 0 : S ? s.sim?.shift ?? 0.12 : 0.2; this.shiftK = S ? 0.12 : 0.7; }
      else if (n > 1 && v < T[n - 1] * dn && v < T[n - 2] * 0.95) { n--; this.shiftCd = 0.13; }
    }
    this.simGear = n; let rpm = clamp(v / T[n - 1], 0.1, 1);
    if (this.frozen) rpm = 0.12 + (S ? 0.62 : 0.24) * p; else if (n === 1) rpm = Math.max(rpm, 0.12 + (S ? 0.42 : 0.24) * p); // 变矩器 / 半联动
    if (this.airTime > 0.1 || (this.drifting && p > 0.2)) rpm = Math.min(1, rpm + 0.18);
    return [n, rpm];
  }

  update(dt, inp) {
    if (this.box) inp = this.pedal(dt, inp);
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
    const gi = this.gi || W.groundInfo(this.x, this.z, this.y);
    this.onRoad = gi.onRoad;
    const surf = gi.onRoad ? 1 : lerp(0.55, 1, s.offroad);
    const contact = this.y - gi.y < 0.38;
    this.contact = contact;
    const nitro = inp.nitro && this.nitro > 0.01 && inp.throttle > 0;
    this.nitroOn = nitro;
    if (nitro) this.nitro = Math.max(0, this.nitro - h * 0.22);

    if (contact && this.sim && s.sim) {
      this.simGround(h, inp, vF, vR, gi, surf, nitro);
    } else if (contact) {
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
      const gs = -9.81 * 0.75 * Math.sin(this.grade); if (Math.abs(vF) > 0.6 || inp.throttle > 0) acc += gs;
      const nvF = vF + acc * h;
      vF = (Math.sign(nvF) !== Math.sign(vF) && inp.throttle <= 0 && Math.abs(vF) < 1.5 && !(inp.brake > 0)) ? 0 : nvF;
      this.acc = acc;

      // steering
      const spd = Math.abs(vF);
      const dirSign = vF >= -0.2 ? 1 : -1;
      const latG = s.grip * 1.45 * surf * this.gripMul * this.world.grip;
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
      else grip = s.grip * surf * this.gripMul * this.world.grip;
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
      W.collide(cx, cz, this.radius, contacts, this.y);
      for (const c of contacts) {
        if (c.o.kind === 'rock' && this.y > W.terrainH(c.o.x, c.o.z) + c.o.r * 0.6) continue;
        // 树、路灯、路边桩：够快就撞飞，车只是掉点速度
        const F = c.o.f; if (F && this.speed > F.min) { const v = this.speed; W.fell(F, this.vx, this.vz); const k = Math.max(0.7, 1 - F.loss / Math.sqrt(s.mass || 1)); this.vx *= k; this.vz *= k; this.yawRate += (Math.random() - 0.5) * F.loss * 2; if (this.onEvent) this.onEvent('fell', { kind: F.kind, v, nx: c.nx, nz: c.nz, off, x: F.x, y: F.y, z: F.z }); continue; }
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
          if (impact > 3 && this.onEvent) this.onEvent('crash', { impact, kind: c.o.kind, nx: c.nx, nz: c.nz, off });
        }
      }
    }
    // breakables
    if (W.breakables && this.speed > 3) {
      const n = W.breakables.hit(this.x + fx * L, this.z + fz * L, this.vx, this.vz, this.speed);
      if (n) { this.vx *= 0.96; this.vz *= 0.96; this.onEvent && this.onEvent('smash', { n }); }
    }

    // vertical
    const g2 = W.groundInfo(this.x, this.z, this.y);
    this.gi = g2;
    // 地面高度突变（路肩、草地接缝、从侧面压上坡台）只是台阶，不能换算成向上的速度，否则车会被弹上天
    const hs = Math.hypot(this.vx, this.vz), dG = g2.y - this.groundPrev, slopeVy = Math.abs(dG) > hs * h * 0.5 + 0.01 ? 0 : clamp(dG / h, -30, 30);
    if (this.lastRamp && !g2.ramp) this.jumping = true; // 只有飞坡台能让车真正离地
    this.vy -= G * h;
    if (this.jumping) this.vy = Math.min(this.vy, 8);
    else if (this.y - g2.y < 1.5) this.vy = Math.min(this.vy, slopeVy - 4); // 贴地：坡顶和下坡都压住
    else this.vy = Math.min(this.vy, 0);
    this.y += this.vy * h;
    if (this.y <= g2.y) {
      const fall = this.vy - slopeVy;
      if (this.airTime > 0.25 && this.onEvent) this.onEvent('land', { air: this.airTime, fall, maxAir: this.maxAir });
      if (fall < -10) { const k = 0.92; this.vx *= k; this.vz *= k; }
      this.y = g2.y;
      this.vy = slopeVy; this.jumping = false;
      this.airTime = 0; this.maxAir = 0;
    } else if (this.y - g2.y > 0.6) {
      if (this.airTime === 0 && this.onEvent) this.onEvent('takeoff', { ramp: this.lastRamp });
      this.airTime += h; this.maxAir = Math.max(this.maxAir, this.y - g2.y);
    }
    if (g2.ramp) this.lastRamp = g2.ramp; else if (this.contact) this.lastRamp = null;
    this.groundPrev = g2.y;

    // water
    const wl = W.waterAt(this.x, this.z);
    if (g2.y < wl - 0.6 && this.y < wl + 0.6) {
      this.inWater += h;
      this.vx *= Math.exp(-2.2 * h); this.vz *= Math.exp(-2.2 * h);
    } else this.inWater = 0;
    void px; void pz;
  }

  // 真实手感：双轴自行车模型。所有力都按单位质量算（m/s²），heading / yawRate / delta 以向左为正
  simGround(h, inp, vF, vR, gi, surf, nitro) {
    const s = this.spec, q = s.sim, g = 9.81, L = s.wheelX * 2, b = L * q.wf, a = L - b;
    let vL = -vR, r = this.yawRate; const v = Math.abs(vF), dir = vF >= 0 ? 1 : -1;
    surf = gi.onRoad ? 1 : lerp(0.68, 0.95, s.offroad); const mu = q.mu * surf * this.gripMul * this.world.grip, sg = Math.sin(this.grade), Nt = g * Math.cos(this.grade) * Math.cos(this.bank) + (q.df || 0) * v * v, tr = (q.hcg || 0.52) / L * (this.ax + g * sg); // 上坡重量往后轮压
    const Nf = Math.max(2, Nt * q.wf - tr), Nr = Math.max(2, Nt * (1 - q.wf) + tr), muX = mu * 1.12;
    // 动力：低速受扭矩 / 附着限制，高速受功率限制；燃油车换挡有一瞬间断油
    let drive = 0, brk = 0;
    if (inp.throttle > 0) {
      if (vF < -0.5) brk = inp.throttle;
      else {
        const top = s.top * this.topMul * (nitro ? 1.12 : 1);
        drive = Math.min(q.a0 * (nitro ? 1.3 : 1), q.pw * (nitro ? 1.6 : 1) / Math.max(v, 1)) * this.accMul * clamp((top - vF) / 4, -0.5, 1) * inp.throttle;
        if (this.shiftT > 0) drive *= this.shiftK;
      }
    }
    if (inp.brake > 0) { if (vF > 0.8) brk = inp.brake; else if (vF > -13) drive = -5.5 * inp.brake; }
    this.shiftT = Math.max(0, this.shiftT - h);
    const beta = v > 1 ? Math.atan2(vL, v) : 0, ab = Math.abs(beta), loose = this.drifting || inp.handbrake;
    // 转向：可用转角随车速收紧，正好够到前轮的抓地极限；甩尾时自动带一点反打
    const dMax = Math.min(0.56, L * mu * Nt / Math.max(v * v, 1) + 0.135);
    const dT = -inp.steer * dMax + (vF > 3 ? clamp(beta, -0.55, 0.55) * (loose ? 0.72 : 0.35) : 0);
    this.delta += (dT - this.delta) * Math.min(1, h * 11);
    const d = this.delta;
    // 轮胎：侧偏角 → 侧向力，峰值后缓慢下降；纵向力吃掉一部分侧向能力（摩擦圆）
    const tyre = (al, pk) => Math.sin(1.35 * Math.atan(2.32 * al / pk));
    const vv = Math.max(v, 3), af = Math.atan2(vL + a * r, vv) - d, ar = Math.atan2(vL - b * r, vv), pkF = 0.125, pkR = 0.105;
    const latR = Math.min(1, Math.abs(ar) / pkR), tc = loose ? 0.96 : Math.sqrt(1 - Math.min(0.92, latR * latR * 0.85));
    const bF = brk * Math.min(q.br * surf, muX * Nt * 0.98);
    let xF = drive * q.drv - dir * bF * Nf / Nt, xR = drive * (1 - q.drv) - dir * bF * Nr / Nt;
    xF = clamp(xF, -muX * Nf, muX * Nf * 0.97); xR = clamp(xR, -muX * Nr, muX * Nr * tc);
    let capR = Math.sqrt(Math.max(loose ? 0.3 : 0.12, 1 - (xR / (muX * Nr)) ** 2));
    const capF = Math.sqrt(Math.max(0.3, 1 - (xF / (muX * Nf)) ** 2));
    if (inp.handbrake && v > 1) { xR = -dir * mu * Nr * 0.7; capR = 0.42; }
    let yF = -mu * Nf * capF * tyre(af, pkF), yR = -mu * Nr * capR * tyre(ar, pkR);
    // 阻力：风阻、滚阻、动能回收 / 发动机制动、草地沙地、坡度
    let res = (q.cd || 0.00022) * v * v + 0.14 + (inp.throttle <= 0 && brk <= 0 ? (s.ev ? (this.box === 'D' ? 2.4 : 1.6) : (this.box === 'D' ? 0.45 : 1) * (0.7 + 1.1 * this.rpm)) : 0) + (gi.onRoad ? 0 : v * 0.055 * (1.25 - s.offroad));
    res = Math.min(res, v / h * 0.5);
    const ax = xF * Math.cos(d) + xR - dir * res - yF * Math.sin(d) - g * sg;
    const w = vF < 0 ? 0 : clamp((v - 2) / 3, 0, 1);
    const ay = yF * Math.cos(d) + xF * Math.sin(d) + yR + g * Math.sin(this.bank) * 0.8; // 侧坡会把车往低的一边带
    let rd = r + (a * (yF * Math.cos(d) + xF * Math.sin(d)) - b * yR) / (a * b * 1.05) * h;
    // 车身稳定系统：正常行驶时压住过度转向；漂移时只兜底防止原地打转
    const lim = mu * Nt / Math.max(v, 4) * (loose ? 1.9 : 1.08); rd -= (rd - clamp(rd, -lim, lim)) * Math.min(1, h * 9);
    const over = ab - (loose ? 0.72 : 0.075); if (over > 0 && vF > 4) rd += Math.sign(beta) * over * (loose ? 9 : 26) * h;
    // 低速与倒车用几何转向，避免侧偏角除以极小速度
    let nF = vF + (ax + r * vL * w) * h, nL = vL * (1 - w) * Math.exp(-14 * h) + (vL + (ay - r * vF) * h) * w;
    const rk = nF * Math.tan(d) / L; r = rk + (rd - rk) * w;
    if (Math.sign(nF) !== Math.sign(vF) && inp.throttle <= 0 && !(inp.brake > 0 && vF < 0.8)) nF = 0; // 停稳后自动驻车，不溜坡
    this.yawRate = r; this.acc = ax; this.ax += (ax - this.ax) * Math.min(1, h * 9); this.ay = ay;
    this.heading += r * h;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.vx = fx * nF + fz * nL; this.vz = fz * nF - fx * nL;
    const nb = Math.atan2(nL, Math.max(Math.abs(nF), 0.1)); this.slip = -nb;
    if (!this.drifting) { if (v > 8 && Math.abs(nb) > 0.15 && nF > 0) { this.drifting = true; this.driftTime = 0; } }
    else { this.driftTime += h; if ((Math.abs(nb) < 0.07 && this.driftTime > 0.45 && !inp.handbrake) || v < 5) { this.drifting = false; this.driftTime = 0; } }
  }

  // 悬架：车身相对车轮的俯仰、侧倾和起伏，二阶弹簧阻尼
  suspension(dt, latA) {
    const S = this.sus, k = this.spec.sim?.soft ?? 1, w = 10.5 / Math.sqrt(k), z = 2 * 0.36 * w, air = this.airTime > 0.1;
    const pT = air ? 0.02 : clamp(-this.acc * 0.0036 * k, -0.05, 0.05), rT = air ? 0 : clamp(latA * 0.0040 * k, -0.075, 0.075);
    const jolt = clamp((this.vy - S.vy) / Math.max(dt, 1e-3), -30, 30); S.vy = this.vy;
    let n = Math.max(1, Math.ceil(dt * 90)); const h = Math.min(0.1, dt) / n;
    while (n--) { S.pv += ((pT - S.p) * w * w - S.pv * z) * h; S.p += S.pv * h; S.rv += ((rT - S.r) * w * w - S.rv * z) * h; S.r += S.rv * h; S.yv += (-S.y * w * w - S.yv * z - (air ? -3 : jolt * 0.35)) * h; S.y = clamp(S.y + S.yv * h, -0.055, 0.05); }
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
      const hf = W.groundY(this.x + fx * a, this.z + fz * a, this.y), hb = W.groundY(this.x - fx * a, this.z - fz * a, this.y);
      const hr = W.groundY(this.x + rx * b, this.z + rz * b, this.y), hl = W.groundY(this.x - rx * b, this.z - rz * b, this.y);
      tp = -Math.atan2(hf - hb, a * 2);
      tr = -Math.atan2(hr - hl, b * 2);
    }
    const k = Math.min(1, dt * (this.airTime > 0.15 ? 2.5 : 12));
    { const q = this.contact && !this.lastRamp ? Math.min(1, dt * 7) : 1, air = this.airTime > 0.15; this.grade += ((air ? 0 : clamp(-tp, -0.45, 0.45)) - this.grade) * q; this.bank += ((air ? 0 : clamp(-tr, -0.4, 0.4)) - this.bank) * Math.min(1, dt * 7); }
    this.pitch += (tp - this.pitch) * k;
    this.roll += (tr - this.roll) * k;
    if (this.sim && s.sim && this.contact) this.steerVis = this.delta; else this.steerVis += ((-inp.steer) * 0.5 - this.steerVis) * Math.min(1, dt * 10);
    this.suspension(dt, this.sim && s.sim && this.contact ? this.ay : this.contact ? this.yawRate * this.forwardSpeed : 0);
    this.wheelSpin += this.forwardSpeed * dt / (s.wheelR || 0.35);

    // gearbox for HUD / audio
    const v = Math.max(0, this.forwardSpeed), top = s.top * 1.05;
    if (this.box) { let [g, rpm] = this.gearbox(dt, v); if (this.forwardSpeed < -0.5) { g = 0; rpm = clamp(0.2 - this.forwardSpeed / 22, 0.2, 0.6); } this.gear = g; this.rpm += (rpm - this.rpm) * Math.min(1, dt * (this.box === 'S' ? 12 : 7)); return; }
    const gears = 6, gw = top / gears;
    let g = clamp(Math.floor(v / gw) + 1, 1, gears);
    const lo = (g - 1) * gw;
    let rpm = clamp(0.28 + 0.72 * (v - lo) / gw, 0.2, 1);
    if (this.airTime > 0.1 || (this.drifting && inp.throttle > 0)) rpm = Math.min(1, rpm + 0.25);
    if (this.sim && s.sim && !s.ev) {
      // 真实齿比：按各挡极速换挡，带回差
      const T = s.sim.gears || GEARS.map((k) => k * s.top); let n = this.simGear;
      if (n < T.length && v > T[n - 1] * 0.985 && !this.drifting) { n++; this.shiftT = s.sim.shift ?? 0.14; } else if (n > 1 && v < T[n - 2] * (inp.throttle > 0 ? 0.72 : 0.6)) n--;
      this.simGear = g = n; rpm = clamp(v / T[n - 1], 0.14, 1); if (this.shiftT > 0) rpm *= 0.8; if (this.airTime > 0.1) rpm = Math.min(1, rpm + 0.25);
    }
    if (s.ev) { g = 1; rpm = clamp(0.12 + 0.88 * v / top, 0.12, 1); }
    if (inp.throttle <= 0) rpm *= 0.95;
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
    if (body) { body.rotation.x = this.sus.p; body.rotation.z = this.sus.r; body.position.y = this.sus.y; }
  }
}
