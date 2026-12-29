// 落日狂飙 — 声浪合成。按真实点火顺序逐缸产生排气脉冲，经过歧管 / 排气管的反射和共振，
// 再加进气、涡轮、松油门回火和换挡断油。没有任何录音素材。
// 这个文件同时是 AudioWorklet 模块（浏览器音频线程）和普通模块（主线程取预设、离线测试）。

// bank：按点火先后排列的气缸在哪一侧排气管。平六左右交替很顺；十字曲轴 V8 左右不均匀，所以有咕噜声
export const ENGINES = {
  i4: { name: '四缸涡轮', note: '低沉、涡轮哨音、松油门噼啪', bank: [0, 0, 0, 0], idle: 900, red: 7000, tau: 0.95, bite: 0.55, head: [165, 165], tail: [62, 62], rH: 0.5, rT: 0.42, body: [[105, 1.1, 6], [420, 1.4, 5], [1500, 1, 2]], uneven: [1, 0.86, 0.95, 0.9], air: 0.5, turbo: 1, pop: 1, lp: 5200, gain: 0.95, drv: 0.62 },
  f6: { name: '平六高转', note: '9000 转，越拉越尖', bank: [0, 1, 0, 1, 0, 1], idle: 950, red: 9000, tau: 0.62, bite: 0.8, head: [235, 247], tail: [84, 88], rH: 0.55, rT: 0.34, body: [[150, 1, 3], [640, 1.6, 6], [2100, 1.2, 4]], uneven: [1, 0.8, 0.93, 0.87, 0.97, 0.78], air: 0.75, turbo: 0, pop: 0.6, lp: 7600, gain: 1.2, drv: 0.95 },
  v8: { name: '美式 V8', note: '怠速咕噜，低频最厚', bank: [0, 1, 1, 0, 1, 0, 0, 1], idle: 720, red: 6800, tau: 1.15, bite: 0.6, head: [128, 139], tail: [47, 52], rH: 0.52, rT: 0.46, body: [[78, 1, 7], [300, 1.3, 5], [1250, 1, 2]], uneven: [1, 0.93, 0.84, 0.97, 0.9, 1, 0.87, 0.95], air: 0.45, turbo: 0, pop: 0.9, lp: 5000, gain: 1.1, drv: 0.95 },
  v10: { name: 'V10 高转', note: '金属感强，声音撕裂', bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], idle: 950, red: 8800, tau: 0.52, bite: 0.95, head: [262, 281], tail: [92, 97], rH: 0.55, rT: 0.3, body: [[170, 1, 3], [820, 1.8, 6], [2600, 1.4, 4]], uneven: [1, 0.84, 0.95, 0.8, 0.98, 0.88, 0.92, 0.82, 1, 0.86], air: 0.8, turbo: 0, pop: 0.8, lp: 8600, gain: 1.08, drv: 0.8 },
  v12: { name: 'V12 自吸', note: '最顺最细，高转像唱歌', bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1], idle: 850, red: 8900, tau: 0.46, bite: 0.9, head: [285, 296], tail: [98, 101], rH: 0.52, rT: 0.28, body: [[190, 1, 3], [960, 2, 6], [2900, 1.4, 3]], uneven: [1, 0.9, 0.97, 0.88, 0.95, 0.92, 1, 0.86, 0.96, 0.91, 0.98, 0.89], air: 0.7, turbo: 0, pop: 0.45, lp: 9000, gain: 1.0, drv: 0.7 },
};
// 「按车匹配」：燃油车用自己的缸数，电车各配一套
export const MATCH = { mc750s: 'v8', revuelto: 'v12', sf90: 'v8', lynk07gt: 'i4', et5t: 'f6', rs6: 'v8', lynk03: 'i4', gt3rs: 'f6', su7: 'f6', yu7gt: 'v8', ultra: 'v12', u9: 'v10', zeekr001: 'v8', tank300: 'i4', hongguang: 'i4' };
// 模拟换挡：各挡极速占车速上限的比例。只影响声音和仪表，不影响电车的动力
export const VGEARS = [0.17, 0.29, 0.43, 0.59, 0.78, 1.04];

class Peak { // 峰值滤波器（RBJ）
  constructor(fs, f, q, db) {
    const A = Math.pow(10, db / 40), w = 2 * Math.PI * f / fs, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al / A;
    this.b0 = (1 + al * A) / a0; this.b1 = -2 * c / a0; this.b2 = (1 - al * A) / a0; this.a1 = this.b1; this.a2 = (1 - al / A) / a0; this.z1 = this.z2 = 0;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}
class Pipe { // 一段开口管：反射回来的波反相、变闷
  constructor(fs, f, r, damp) { this.n = fs / (2 * f); this.buf = new Float32Array(Math.ceil(this.n) + 4); this.i = 0; this.r = r; this.d = damp; this.lp = 0; }
  run(x) {
    const L = this.buf.length; let p = this.i - this.n; if (p < 0) p += L;
    const k = Math.floor(p), fr = p - k, v = this.buf[k % L] * (1 - fr) + this.buf[(k + 1) % L] * fr;
    this.lp += (v - this.lp) * this.d; const y = x - this.r * this.lp; this.buf[this.i] = y; if (++this.i >= L) this.i = 0; return y;
  }
}

export class EngineSim {
  constructor(fs, key = 'i4') {
    this.fs = fs; this.t = { rpm: 0.14, thr: 0, on: 0, open: 1 }; this.open = 1; this.rev = 0; this.thr = 0; this.lvl = 0; this.seed = 1234567; this.cut = 0; this.popT = 0; this.boost = 0; this.bo = 0; this.lift = 0; this.wt = 0; this.wob = 0; this.wobT = 0; this.n1 = 0; this.dcx = [0, 0]; this.dcy = [0, 0]; this.out = [0, 0]; this.bl = this.bb = 0; this.ft = 0;
    this.set(key);
  }
  set(key) {
    const E = ENGINES[key] || ENGINES.i4, fs = this.fs; this.key = key; this.E = E; this.phase = 0; this.next = 0;
    this.B = [0, 1].map((b) => ({ a1: 0, a2: 0, b1: 0, b2: 0, nz: 0, ne: 0, head: new Pipe(fs, E.head[b], E.rH, 0.55), tail: new Pipe(fs, E.tail[b], E.rT, 0.28), body: E.body.map(([f, q, d]) => new Peak(fs, f * (b ? 1.03 : 1), q, d)), lp1: 0, lp2: 0 }));
    this.mono = E.bank.every((b) => b === 0);
  }
  rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return this.seed / 2147483648; }
  // open：排气阀门开度。D 挡轻踩时阀门关着，声音闷、小，不放炮
  shift() { const o = this.t.open; this.cut = (0.03 + 0.045 * o) * this.fs; this.cutK = 0.75 - 0.55 * o; this.cutPop = this.thr > 0.5 && o > 0.7; }
  // 渲染 n 个样本到 L / R
  render(L, R, n) {
    const E = this.E, fs = this.fs, N = E.bank.length, T = this.t, e = Math.E;
    const kRev = 1 - Math.exp(-1 / (0.035 * fs)), kThr = 1 - Math.exp(-1 / (0.03 * fs)), kLvl = 1 - Math.exp(-1 / (0.06 * fs));
    for (let i = 0; i < n; i++) {
      // 控制量平滑 + 怠速轻微抖动
      const tgt = Math.max(E.idle, Math.min(1.02, T.rpm) * E.red); if (!this.rev) this.rev = tgt;
      this.rev += (tgt - this.rev) * kRev; this.thr += (T.thr - this.thr) * kThr; this.lvl += (T.on - this.lvl) * kLvl; this.open += ((T.open ?? 1) - this.open) * kLvl; const op = this.open;
      if (this.lvl < 1e-4 && !T.on) { L[i] = R[i] = 0; continue; }
      if (--this.wobT <= 0) { this.wobT = 0.05 * fs; this.wt = this.rnd(); } this.wob += (this.wt - this.wob) * 0.0008;
      const rn = (this.rev - E.idle) / (E.red - E.idle), rev = this.rev * (1 + this.wob * 0.02 * (1 - rn * 0.75)), thr = this.thr;
      // 松油门：高转时进入回火窗口；涡轮泄压
      if (T.thr > 0.55) this.lift = 1; else if (this.lift && T.thr < 0.2) { this.lift = 0; if (rn > 0.35 && op > 0.6) this.popT = (0.35 + rn * 0.9) * fs; if (E.turbo && this.boost > 0.5) { this.bo = 1; } }
      if (this.popT > 0) this.popT--;
      this.boost += ((thr * Math.min(1, rn * 2.2)) - this.boost) * (thr > this.boost ? 1.6 : 5) / fs;
      const cutting = this.cut > 0; if (cutting && --this.cut <= 0 && this.cutPop && E.pop) { this.bang(0.9 * E.pop, 0); this.bang(0.6 * E.pop, 1); }
      // 点火
      const load = cutting ? this.cutK : 0.4 + 0.6 * thr, step = rev / 120 * N / fs; this.phase += step;
      if (this.phase >= 1) {
        this.phase -= 1; const c = this.next; this.next = (c + 1) % N; const b = this.B[E.bank[c]], fr = this.phase / step;
        const amp = e * load * E.uneven[c] * (1 + this.rnd() * (0.16 - 0.1 * rn) * (1.2 - thr * 0.6));
        b.a1 += amp * fr; b.pa = amp * (1 - fr); b.b1 += amp * E.bite * (0.45 + 0.8 * thr) * fr; b.pb = amp * E.bite * (0.45 + 0.8 * thr) * (1 - fr);
        if (this.popT > 0 && E.pop && this.rnd() > 1 - 0.34 * E.pop * Math.min(1, 6 / N)) this.bang((0.5 + 0.7 * Math.abs(this.rnd())) * E.pop, E.bank[c]);
      }
      const tau = E.tau * (1 - 0.42 * rn), ka = Math.exp(-1000 / (tau * fs)), kb = Math.exp(-1000 / (tau * 0.2 * fs));
      const w = this.rnd(); this.n1 += (w - this.n1) * 0.35;
      const cut = Math.min(0.85, 2 * Math.PI * (E.lp * (0.3 + 0.42 * thr + 0.38 * rn) * (0.42 + 0.58 * op)) / fs);
      for (let j = 0; j < 2; j++) {
        const b = this.B[j]; if (j && this.mono) { this.out[1] = this.out[0]; break; }
        b.a1 += b.pa || 0; b.b1 += b.pb || 0; b.pa = b.pb = 0;
        b.a2 = b.a2 * ka + b.a1 * (1 - ka); b.a1 *= ka; b.b2 = b.b2 * kb + b.b1 * (1 - kb); b.b1 *= kb;
        b.ne *= 0.9988; // 回火噪声包络
        let x = b.a2 + b.b2 + this.n1 * (b.a2 * 0.55 * (0.4 + thr) + b.ne * 2.6);
        x = b.head.run(x); x = x * 0.65 + b.tail.run(x) * 0.6;
        const y = x - this.dcx[j] + 0.9965 * this.dcy[j]; this.dcx[j] = x; this.dcy[j] = y; // 去直流
        let z = y; for (const p of b.body) z = p.run(z);
        z = Math.tanh(z * E.drv * (0.3 + 0.12 * thr) * (0.85 + 0.75 * rn)); // 高负荷时轻微过载
        b.lp1 += (z - b.lp1) * cut; b.lp2 += (b.lp1 - b.lp2) * cut; this.out[j] = b.lp2 * 0.75 + b.lp1 * 0.25;
      }
      // 进气声：被点火频率调制的带通噪声；涡轮哨音和泄压
      let ex = 0; const dn = 0.09 + 0.1 * rn; this.bl += dn * this.bb; const hb = w - this.bl - 0.55 * this.bb; this.bb += dn * hb;
      ex += this.bb * E.air * thr * (0.02 + 0.07 * rn) * (0.6 + 0.4 * Math.sin(6.2832 * this.phase));
      if (E.turbo) {
        this.wp = ((this.wp || 0) + (2600 + 4600 * this.boost) / fs) % 1; ex += Math.sin(6.2832 * this.wp) * 0.011 * this.boost * this.boost;
        if (this.bo > 0.002) { this.ft += 27 / fs; ex += hb * this.bo * 0.13 * (0.55 + 0.45 * Math.sin(6.2832 * this.ft)); this.bo *= 1 - 5.5 / fs; }
      }
      const g = this.lvl * E.gain * (0.4 + 0.6 * op) * (0.86 + 0.14 * thr) * (0.92 + 0.3 * rn) * (1 + 1.1 * Math.exp(-rn * 9)), a = this.out[0] * g, c2 = this.out[1] * g;
      L[i] = Math.tanh(a * 0.72 + c2 * 0.36 + ex); R[i] = Math.tanh(a * 0.36 + c2 * 0.72 + ex);
    }
  }
  bang(v, j) { const b = this.B[this.mono ? 0 : j]; b.a1 += v * 3.4; b.b1 += v * 3; b.ne = Math.max(b.ne, v); }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('sundown-engine', class extends AudioWorkletProcessor {
    constructor() {
      super(); this.s = new EngineSim(sampleRate);
      this.port.onmessage = ({ data: d }) => { if (d.key && d.key !== this.s.key) this.s.set(d.key); if (d.shift) this.s.shift(); if (d.rpm !== undefined) { this.s.t.rpm = d.rpm; this.s.t.thr = d.thr; this.s.t.on = d.on; this.s.t.open = d.open ?? 1; } };
    }
    process(_, [o]) { this.s.render(o[0], o[1] || o[0], o[0].length); return true; }
  });
}
