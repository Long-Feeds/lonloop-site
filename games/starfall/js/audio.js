// 星陨峡谷 — synthesized audio engine (no audio files).
// Graph: voices → [stereo pan] → sfx bus → compressor → master, plus a reverb send.
// Separate buses for music and ambience; volumes are user-adjustable and persisted.
'use strict';
(function (SR) {
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const S = {}; // sound table: name → { fn, gap, vol, rv }
  const def = (name, fn, o = {}) => { S[name] = Object.assign({ fn, gap: 0.04, vol: 1, rv: 0.08 }, o); };

  const A = {
    ctx: null, muted: false, last: {}, recent: [], musicOn: false, combat: 0,
    vols: { music: 0.7, sfx: 0.9, amb: 0.7 },
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = (this.ctx = new AC());
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.85; this.master.connect(c.destination);
      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -16; this.comp.knee.value = 12; this.comp.ratio.value = 4; this.comp.attack.value = 0.003; this.comp.release.value = 0.25;
      this.comp.connect(this.master);
      this.sfx = c.createGain(); this.sfx.connect(this.comp);
      this.music = c.createGain(); this.music.connect(this.master);
      this.amb = c.createGain(); this.amb.connect(this.master);
      // reverb send
      this.revIn = c.createGain(); const conv = c.createConvolver(); conv.buffer = this.impulse(2.2, 3); const revOut = c.createGain(); revOut.gain.value = 0.5;
      this.revIn.connect(conv); conv.connect(revOut); revOut.connect(this.comp);
      const len = c.sampleRate * 2; const b = c.createBuffer(1, len, c.sampleRate); const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
      this.applyVols();
    },
    impulse(sec, decay) {
      const c = this.ctx, len = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
      return b;
    },
    applyVols() {
      if (!this.ctx) return; const t = this.ctx.currentTime;
      this.sfx.gain.setTargetAtTime(0.62 * this.vols.sfx, t, 0.05);
      this.music.gain.setTargetAtTime(0.2 * this.vols.music, t, 0.05);
      this.amb.gain.setTargetAtTime(0.55 * this.vols.amb, t, 0.05);
    },
    setVol(k, v) { this.vols[k] = v; localStorage.setItem('sr.vols', JSON.stringify(this.vols)); this.applyVols(); },
    setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05); },

    // listener = camera centre (falls back to the player)
    spot(pos) {
      const R = SR.renderer, g = SR.FX && SR.FX.game;
      const L = R && R.cam ? R.cam : g && g.player; if (!L) return { g: 1, pan: 0 };
      const dx = pos.x - L.x, dy = pos.y - L.y, d = Math.hypot(dx, dy * 1.3);
      const k = d < 350 ? 1 : Math.max(0, 1 - (d - 350) / 1500);
      return { g: k * k, pan: Math.max(-0.75, Math.min(0.75, dx / 1000)) };
    },
    vol(pos) { return pos ? this.spot(pos).g : 1; },

    // ---------------- primitives ----------------
    env(node, t, a, peak, dec) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); node.connect(g); return g; },
    osc(type, f0, f1, t, dur, peak, out, att = 0.005) {
      const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      this.env(o, t, att, peak, dur).connect(out); o.start(t); o.stop(t + att + dur + 0.05); return o;
    },
    noise(t, dur, peak, type, f0, f1, out, q = 1, att = 0.005) {
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q;
      fl.frequency.setValueAtTime(f0, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
      s.connect(fl); this.env(fl, t, att, peak, dur).connect(out); s.start(t, Math.random() * 1.2); s.stop(t + att + dur + 0.05);
    },
    // FM bell / metallic ring
    fm(fc, ratio, idx, t, dur, peak, out) {
      const c = this.ctx, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain();
      car.frequency.value = fc; mod.frequency.value = fc * ratio;
      mg.gain.setValueAtTime(fc * idx, t); mg.gain.exponentialRampToValueAtTime(fc * idx * 0.05 + 1, t + dur);
      mod.connect(mg); mg.connect(car.frequency);
      this.env(car, t, 0.002, peak, dur).connect(out); car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
    },
    kick(f0, f1, t, dur, peak, out) { this.osc('sine', f0, f1, t, dur, peak, out, 0.002); },
    crackle(t, dur, n, peak, out, f = 3000) { for (let i = 0; i < n; i++) this.noise(t + Math.random() * dur, 0.02 + Math.random() * 0.03, peak * rand(0.4, 1), 'bandpass', f * rand(0.6, 1.6), 0, out, 4, 0.001); },
    chord(fs, type, t, dur, peak, out, stagger = 0, att = 0.01) { fs.forEach((f, i) => this.osc(type, f, 0, t + i * stagger, dur, peak, out, att)); },
    growl(f0, f1, t, dur, peak, out, rate = 28, depth = 18, cutoff = 900) {
      const c = this.ctx, o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), fl = c.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      l.frequency.value = rate; lg.gain.value = depth; l.connect(lg); lg.connect(o.frequency);
      fl.type = 'lowpass'; fl.frequency.value = cutoff; fl.Q.value = 2; o.connect(fl);
      this.env(fl, t, 0.04, peak, dur).connect(out); o.start(t); l.start(t); o.stop(t + dur + 0.1); l.stop(t + dur + 0.1);
    },

    // ---------------- playback ----------------
    play(name, pos, opt = {}) {
      if (!this.ctx || this.muted) return;
      const d = S[name]; if (!d) return;
      let gain = 1, pan = 0;
      if (pos) { const s = this.spot(pos); gain = s.g; pan = s.pan; }
      if (gain <= 0.03) return;
      const now = this.ctx.currentTime;
      if (this.last[name] && now - this.last[name] < d.gap) return;
      this.recent = this.recent.filter((x) => now - x < 0.12);
      if (this.recent.length >= 14 && !opt.force) return;
      this.recent.push(now); this.last[name] = now;
      const c = this.ctx, out = c.createGain(); out.gain.value = gain * d.vol * (opt.vol || 1);
      const bus = opt.bus === 'amb' ? this.amb : this.sfx;
      if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; out.connect(p); p.connect(bus); } else out.connect(bus);
      if (d.rv) { const s = c.createGain(); s.gain.value = d.rv; out.connect(s); s.connect(this.revIn); }
      try { d.fn(this, now + 0.004, out, opt); } catch (e) { /* never let audio break the game */ }
    },
    has(name) { return !!S[name]; },

    // ---------------- generative soundtrack with a combat layer ----------------
    startMusic() {
      if (!this.ctx || this.musicOn) return; this.musicOn = true;
      const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19];
      const base = 220; let step = 0;
      const chords = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
      const M = this.music;
      const tick = () => {
        if (!this.musicOn) return;
        const t = this.ctx.currentTime + 0.05, fight = this.combat > 0.2;
        const ch = chords[Math.floor(step / 16) % chords.length];
        if (step % 16 === 0) ch.forEach((n) => { const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * Math.pow(2, n / 12) / 2; const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 1); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.2); o.connect(g); g.connect(M); o.start(t); o.stop(t + 4.3); });
        if (Math.random() < (fight ? 0.75 : 0.5)) { const n = scale[(Math.random() * scale.length) | 0] + ch[0]; const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = base * Math.pow(2, n / 12); const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); o.connect(g); g.connect(M); o.start(t); o.stop(t + 0.7); }
        if (step % 4 === 0) this.noise(t, 0.08, step % 8 === 0 ? 0.25 : 0.12, 'lowpass', 180, 60, M);
        if (fight) {
          // war drums: low toms on the beat, a tighter tick on off-beats
          if (step % 2 === 0) this.kick(step % 8 === 0 ? 110 : 140, 55, t, 0.25, 0.5 * Math.min(1, this.combat), M);
          else this.noise(t, 0.05, 0.12 * Math.min(1, this.combat), 'bandpass', 2400, 0, M, 3);
          if (step % 16 === 8) this.growl(base / 2, base / 2, t, 1.2, 0.07, M, 5, 3, 700);
        }
        this.combat = Math.max(0, this.combat - 0.035);
        step++;
        this.musicTimer = setTimeout(tick, fight ? 240 : 270);
      };
      tick();
    },
    stopMusic() { this.musicOn = false; clearTimeout(this.musicTimer); },
  };

  // =====================================================================
  //  Sound table
  // =====================================================================
  // ---- legacy / generic names (kept so every old call site still works) ----
  def('hit', (a, t, o) => { a.noise(t, 0.07, 0.5, 'bandpass', 1800, 600, o, 2); a.osc('square', 180, 80, t, 0.06, 0.12, o); });
  def('shoot', (a, t, o) => a.noise(t, 0.08, 0.25, 'highpass', 3000, 1500, o));
  def('swish', (a, t, o) => a.noise(t, 0.22, 0.6, 'bandpass', 600, 3200, o, 3));
  def('dash', (a, t, o) => a.noise(t, 0.3, 0.6, 'bandpass', 400, 2400, o, 2));
  def('leap', (a, t, o) => { a.noise(t, 0.45, 0.45, 'bandpass', 300, 1800, o, 2); a.osc('sine', 200, 520, t, 0.35, 0.12, o); });
  def('boom', (a, t, o) => { a.kick(120, 38, t, 0.5, 0.8, o); a.noise(t, 0.6, 0.9, 'lowpass', 2400, 90, o); a.crackle(t + 0.03, 0.4, 8, 0.25, o); }, { rv: 0.2 });
  def('quake', (a, t, o) => { a.kick(90, 26, t, 1.0, 1, o); a.noise(t, 1.1, 1, 'lowpass', 800, 40, o); a.crackle(t + 0.05, 0.7, 14, 0.3, o, 1400); }, { rv: 0.3 });
  def('collapse', (a, t, o) => { a.kick(70, 24, t, 1.4, 1, o); a.noise(t, 1.8, 1, 'lowpass', 1100, 50, o); a.growl(60, 35, t, 1.4, 0.25, o, 9, 6, 300); a.crackle(t + 0.1, 1.5, 30, 0.35, o, 1800); a.crackle(t + 0.4, 1.2, 14, 0.2, o, 4000); }, { rv: 0.35, gap: 0.3 });
  def('fire', (a, t, o) => { a.noise(t, 0.35, 0.5, 'lowpass', 2400, 400, o); a.osc('triangle', 300, 120, t, 0.3, 0.2, o); });
  def('cast', (a, t, o) => { a.osc('sine', 400, 900, t, 0.25, 0.25, o); a.osc('triangle', 600, 1400, t + 0.03, 0.2, 0.12, o); });
  def('bow', (a, t, o) => { a.osc('triangle', 900, 300, t, 0.12, 0.3, o); a.noise(t, 0.12, 0.3, 'highpass', 2500, 4000, o); });
  def('thud', (a, t, o) => { a.kick(160, 50, t, 0.25, 0.7, o); a.noise(t, 0.15, 0.4, 'lowpass', 800, 100, o); });
  def('heal', (a, t, o) => a.chord([523, 659, 784, 1047], 'sine', t, 0.45, 0.16, o, 0.06), { rv: 0.3 });
  def('flash', (a, t, o) => { a.osc('sawtooth', 1800, 300, t, 0.15, 0.13, o); a.noise(t, 0.12, 0.3, 'highpass', 4000, 2000, o); a.fm(2400, 1.41, 2, t, 0.3, 0.08, o); }, { rv: 0.25 });
  def('roar', (a, t, o) => { a.growl(130, 95, t, 0.7, 0.4, o, 7, 10, 1100); a.noise(t, 0.6, 0.35, 'bandpass', 700, 400, o, 3, 0.04); a.kick(90, 40, t, 0.3, 0.6, o); }, { rv: 0.3 });
  def('charge', (a, t, o) => { a.noise(t, 0.4, 0.5, 'bandpass', 300, 900, o, 2); a.osc('square', 90, 60, t, 0.3, 0.12, o); });
  def('levelup', (a, t, o) => { a.chord([392, 523, 659, 784, 1047], 'triangle', t, 0.45, 0.18, o, 0.07); a.fm(2093, 2, 1.5, t + 0.35, 0.8, 0.06, o); }, { rv: 0.35 });
  def('kill', (a, t, o) => { a.chord([880, 1320, 1760], 'sine', t, 0.6, 0.16, o, 0.05); a.fm(1760, 3.5, 2, t, 0.7, 0.05, o); }, { rv: 0.3 });
  def('death', (a, t, o) => { [440, 330, 220].forEach((f, i) => a.osc('triangle', f, f * 0.9, t + i * 0.14, 0.45, 0.2, o)); a.kick(80, 30, t + 0.3, 0.8, 0.5, o); }, { rv: 0.4 });
  def('gold', (a, t, o) => { a.osc('square', 1400, 0, t, 0.06, 0.05, o); a.osc('square', 2100, 0, t + 0.05, 0.08, 0.04, o); }, { gap: 0.06 });
  def('buy', (a, t, o) => { a.chord([660, 990, 1320], 'triangle', t, 0.18, 0.18, o, 0.05); a.crackle(t, 0.1, 4, 0.15, o, 6000); });
  def('click', (a, t, o) => { a.osc('sine', 900, 600, t, 0.05, 0.15, o); a.noise(t, 0.02, 0.1, 'highpass', 5000, 0, o); }, { rv: 0 });
  def('announce', (a, t, o) => { a.chord([523, 784, 1047], 'triangle', t, 0.8, 0.11, o); a.fm(1047, 2, 1, t, 1, 0.05, o); }, { rv: 0.35, gap: 0.4 });
  def('victory', (a, t, o) => { a.chord([523, 659, 784, 1047, 1319], 'triangle', t, 1.4, 0.18, o, 0.12); a.chord([262, 392], 'sawtooth', t + 0.6, 1.6, 0.05, o); a.kick(80, 40, t + 0.6, 0.6, 0.6, o); }, { rv: 0.4 });
  def('defeat', (a, t, o) => { a.chord([392, 349, 311, 262], 'triangle', t, 1.2, 0.18, o, 0.25); a.kick(70, 30, t + 0.75, 1, 0.5, o); }, { rv: 0.45 });

  // ---- basic attack swings by weapon ----
  def('sw.sword', (a, t, o) => { a.noise(t, 0.16, 0.42, 'bandpass', 900, 4200, o, 3); a.osc('sine', 2600, 1800, t + 0.02, 0.06, 0.02, o); }, { gap: 0.05, rv: 0.04 });
  def('sw.heavy', (a, t, o) => { a.noise(t, 0.28, 0.55, 'bandpass', 260, 1400, o, 2.5); a.osc('sine', 110, 70, t, 0.22, 0.1, o); }, { gap: 0.06, rv: 0.04 });
  def('sw.staff', (a, t, o) => { a.osc('sawtooth', 500, 1100, t, 0.1, 0.06, o); a.noise(t, 0.16, 0.25, 'lowpass', 3000, 700, o); a.crackle(t, 0.12, 3, 0.12, o, 2500); }, { gap: 0.05 });
  def('sw.bow', (a, t, o) => { a.osc('triangle', 520, 300, t, 0.16, 0.3, o); a.osc('sine', 1040, 620, t, 0.08, 0.08, o); a.noise(t + 0.02, 0.1, 0.22, 'highpass', 3000, 6000, o); }, { gap: 0.05 });
  def('sw.vine', (a, t, o) => { a.noise(t, 0.12, 0.35, 'bandpass', 1200, 4200, o, 4); a.osc('sine', 300, 900, t, 0.1, 0.08, o); }, { gap: 0.05 });
  def('sw.minion', (a, t, o) => a.noise(t, 0.12, 0.22, 'bandpass', 1000, 3000, o, 3), { gap: 0.08, vol: 0.5, rv: 0 });
  def('sw.caster', (a, t, o) => { a.osc('sine', 700, 1300, t, 0.08, 0.06, o); a.noise(t, 0.06, 0.08, 'highpass', 3000, 0, o); }, { gap: 0.08, vol: 0.5, rv: 0 });
  def('sw.siege', (a, t, o) => { a.kick(140, 45, t, 0.3, 0.55, o); a.noise(t, 0.35, 0.45, 'lowpass', 2200, 120, o); }, { gap: 0.15, rv: 0.15 });
  def('tower.fire', (a, t, o) => { a.osc('sawtooth', 180, 1600, t, 0.18, 0.09, o); a.noise(t, 0.25, 0.35, 'bandpass', 900, 3000, o, 2); a.fm(880, 1.5, 3, t, 0.4, 0.06, o); }, { gap: 0.2, rv: 0.25 });

  // ---- impacts ----
  def('hit.blade', (a, t, o) => { a.fm(rand(1700, 2100), 1.47, 2.5, t, 0.14, 0.07, o); a.noise(t, 0.06, 0.4, 'bandpass', 2600, 900, o, 2); a.kick(170, 70, t, 0.08, 0.35, o); }, { gap: 0.04, rv: 0.06 });
  def('hit.blunt', (a, t, o) => { a.kick(150, 45, t, 0.2, 0.75, o); a.noise(t, 0.14, 0.45, 'lowpass', 1000, 150, o); a.crackle(t, 0.06, 3, 0.15, o, 1500); }, { gap: 0.05, rv: 0.06 });
  def('hit.magic', (a, t, o) => { a.noise(t, 0.16, 0.45, 'bandpass', 1600, 400, o, 2); a.osc('sine', 900, 280, t, 0.15, 0.16, o); a.crackle(t, 0.1, 4, 0.15, o); }, { gap: 0.04 });
  def('hit.arrow', (a, t, o) => { a.noise(t, 0.05, 0.45, 'bandpass', 1300, 500, o, 3); a.osc('triangle', 320, 120, t, 0.08, 0.3, o); }, { gap: 0.04 });
  def('hit.vine', (a, t, o) => { a.noise(t, 0.07, 0.35, 'highpass', 2200, 900, o); a.osc('sine', 520, 180, t, 0.1, 0.16, o); }, { gap: 0.04 });
  def('hit.small', (a, t, o) => { a.noise(t, 0.05, 0.25, 'bandpass', 1500, 700, o, 2); a.kick(200, 90, t, 0.05, 0.15, o); }, { gap: 0.07, vol: 0.55, rv: 0 });
  def('hit.tower', (a, t, o) => { a.kick(110, 35, t, 0.32, 0.8, o); a.noise(t, 0.25, 0.5, 'bandpass', 1400, 300, o, 1.5); a.fm(600, 2.1, 2, t, 0.3, 0.05, o); }, { gap: 0.1, rv: 0.15 });
  def('hit.monster', (a, t, o) => { a.kick(120, 40, t, 0.22, 0.7, o); a.noise(t, 0.18, 0.4, 'lowpass', 1200, 200, o); }, { gap: 0.08 });
  def('crit', (a, t, o) => { a.fm(2400, 1.41, 3, t, 0.35, 0.1, o); a.noise(t, 0.12, 0.6, 'bandpass', 3200, 1200, o, 2); a.kick(140, 40, t, 0.18, 0.7, o); a.osc('sawtooth', 1600, 400, t, 0.12, 0.05, o); }, { gap: 0.06, rv: 0.25 });

  // ---- hero skills ----
  // 凌风
  def('lingfeng.q', (a, t, o) => { a.noise(t, 0.32, 0.6, 'bandpass', 400, 3600, o, 2); a.fm(3100, 1.33, 2, t + 0.06, 0.45, 0.07, o); a.osc('sine', 1800, 3600, t, 0.2, 0.03, o); }, { rv: 0.2 });
  def('lingfeng.w', (a, t, o) => { for (let i = 0; i < 3; i++) a.noise(t + i * 0.09, 0.16, 0.45, 'bandpass', 700 + i * 500, 3200 + i * 600, o, 3); a.fm(2800, 1.5, 2, t + 0.1, 0.5, 0.06, o); }, { rv: 0.2 });
  def('lingfeng.r', (a, t, o) => { a.noise(t, 0.45, 0.5, 'bandpass', 300, 2600, o, 2); a.osc('sine', 300, 1200, t, 0.4, 0.08, o); }, { rv: 0.2 });
  def('lingfeng.r2', (a, t, o) => { a.fm(2600, 1.41, 3, t, 0.6, 0.12, o); a.fm(3300, 1.33, 3, t + 0.07, 0.6, 0.1, o); a.kick(120, 32, t, 0.6, 0.9, o); a.noise(t, 0.5, 0.7, 'lowpass', 3500, 120, o); }, { rv: 0.4 });
  // 赤焰
  def('chiyan.q', (a, t, o) => { a.noise(t, 0.4, 0.55, 'lowpass', 3000, 500, o, 1, 0.02); a.growl(180, 90, t, 0.3, 0.1, o, 30, 20, 1200); a.crackle(t, 0.35, 6, 0.2, o); }, { rv: 0.15 });
  def('chiyan.boom', (a, t, o) => { a.kick(110, 34, t, 0.55, 0.85, o); a.noise(t, 0.7, 0.9, 'lowpass', 3200, 90, o); a.crackle(t + 0.05, 0.6, 12, 0.3, o, 2600); }, { rv: 0.3, gap: 0.06 });
  def('chiyan.e', (a, t, o) => { a.osc('sine', 300, 900, t, 0.45, 0.14, o, 0.05); a.osc('triangle', 450, 1350, t, 0.45, 0.08, o, 0.05); a.noise(t, 0.6, 0.25, 'bandpass', 500, 2500, o, 2, 0.2); }, { rv: 0.3 });
  def('chiyan.pillar', (a, t, o) => { a.kick(100, 35, t, 0.5, 0.8, o); a.noise(t, 0.9, 0.8, 'bandpass', 500, 2400, o, 0.8, 0.02); a.crackle(t, 0.8, 18, 0.3, o, 2400); }, { rv: 0.35 });
  def('chiyan.r', (a, t, o) => { a.growl(70, 55, t, 1.4, 0.3, o, 4, 3, 500); a.chord([392, 494, 587], 'sine', t + 0.1, 1.2, 0.06, o, 0.1, 0.2); a.noise(t, 1.4, 0.3, 'lowpass', 300, 1800, o, 1, 0.5); }, { rv: 0.5 });
  def('chiyan.whistle', (a, t, o) => { a.osc('sine', 2600, 380, t, 0.48, 0.09, o, 0.1); a.noise(t, 0.48, 0.18, 'highpass', 5000, 900, o, 1, 0.15); }, { gap: 0.1, rv: 0.2 });
  def('chiyan.meteor', (a, t, o) => { a.kick(95, 28, t, 0.7, 1, o); a.noise(t, 0.8, 0.95, 'lowpass', 3500, 70, o); a.crackle(t + 0.05, 0.7, 16, 0.3, o, 2200); }, { rv: 0.4, gap: 0.12 });
  // 鸣镝
  def('mingdi.q', (a, t, o) => { a.osc('sine', 300, 1300, t, 0.14, 0.08, o); a.osc('triangle', 600, 250, t + 0.12, 0.22, 0.38, o); a.noise(t + 0.12, 0.5, 0.45, 'highpass', 2500, 7000, o); a.fm(1500, 2, 1.5, t + 0.12, 0.3, 0.05, o); }, { rv: 0.25 });
  def('mingdi.w', (a, t, o) => { a.noise(t, 0.22, 0.5, 'bandpass', 500, 2200, o, 2); a.noise(t + 0.08, 0.15, 0.25, 'lowpass', 900, 200, o); a.osc('sine', 1200, 1800, t + 0.15, 0.15, 0.05, o); });
  def('mingdi.r', (a, t, o) => { for (let i = 0; i < 5; i++) a.osc('triangle', 560 - i * 20, 300, t + i * 0.06, 0.14, 0.22, o); a.noise(t, 0.5, 0.35, 'highpass', 3000, 7000, o, 1, 0.08); }, { rv: 0.3 });
  def('mingdi.rain', (a, t, o) => { for (let i = 0; i < 4; i++) { const d = Math.random() * 0.2; a.noise(t + d, 0.04, 0.35, 'bandpass', rand(900, 1600), 500, o, 3); a.osc('triangle', rand(280, 360), 120, t + d, 0.06, 0.18, o); } }, { gap: 0.12, rv: 0.1 });
  // 磐岳
  def('panyue.q', (a, t, o) => { for (let i = 0; i < 4; i++) a.kick(110, 50, t + i * 0.09, 0.12, 0.5, o); a.growl(110, 90, t, 0.45, 0.18, o, 12, 8, 900); a.noise(t, 0.45, 0.4, 'bandpass', 300, 1200, o, 2); }, { rv: 0.15 });
  def('panyue.bash', (a, t, o) => { a.fm(620, 1.41, 3.5, t, 0.6, 0.14, o); a.kick(130, 38, t, 0.35, 0.9, o); a.noise(t, 0.2, 0.5, 'bandpass', 1800, 500, o); }, { rv: 0.3 });
  def('panyue.w', (a, t, o) => { a.kick(90, 40, t, 0.4, 0.8, o); a.noise(t, 0.7, 0.6, 'lowpass', 600, 80, o, 1, 0.02); a.crackle(t + 0.05, 0.5, 12, 0.3, o, 1200); a.fm(330, 1.5, 1.2, t, 0.8, 0.05, o); }, { rv: 0.3 });
  def('panyue.r', (a, t, o) => { a.noise(t, 0.6, 0.55, 'bandpass', 200, 1500, o, 2); a.growl(90, 140, t, 0.5, 0.12, o, 6, 5, 800); }, { rv: 0.25 });
  def('panyue.quake', (a, t, o) => { a.kick(80, 22, t, 1.2, 1, o); a.noise(t, 1.4, 1, 'lowpass', 900, 35, o); a.crackle(t + 0.05, 1.1, 26, 0.35, o, 1200); a.crackle(t + 0.2, 0.9, 10, 0.2, o, 3500); }, { rv: 0.45 });
  // 青萝
  def('qingluo.q', (a, t, o) => { a.growl(120, 260, t, 0.35, 0.12, o, 40, 25, 1500); a.noise(t, 0.3, 0.3, 'bandpass', 900, 3000, o, 3); }, { rv: 0.15 });
  def('qingluo.bind', (a, t, o) => { a.noise(t, 0.4, 0.4, 'bandpass', 600, 2000, o, 3); a.growl(90, 70, t, 0.5, 0.15, o, 18, 12, 700); a.crackle(t, 0.35, 8, 0.2, o, 1800); }, { rv: 0.2 });
  def('qingluo.w', (a, t, o) => { a.chord([784, 988, 1175, 1568], 'sine', t, 0.6, 0.14, o, 0.07); for (let i = 0; i < 6; i++) { const f = rand(500, 1100); a.osc('sine', f, f * 1.8, t + 0.1 + i * 0.06, 0.05, 0.08, o); } }, { rv: 0.45 });
  def('qingluo.r', (a, t, o) => { a.chord([392, 523, 659, 784, 988], 'sine', t, 1.6, 0.09, o, 0.08, 0.15); a.fm(1568, 2, 1.2, t + 0.3, 1.4, 0.05, o); a.noise(t, 1.2, 0.35, 'bandpass', 1500, 4000, o, 1.5, 0.3); }, { rv: 0.55 });
  // 烈锋
  def('liefeng.q', (a, t, o) => { a.noise(t, 0.32, 0.65, 'bandpass', 250, 1800, o, 2); a.fm(900, 1.41, 2.5, t + 0.12, 0.4, 0.07, o); a.osc('sine', 120, 60, t, 0.25, 0.15, o); }, { rv: 0.2 });
  def('liefeng.w', (a, t, o) => { a.growl(150, 115, t, 0.8, 0.4, o, 7, 12, 1300); a.noise(t, 0.7, 0.35, 'bandpass', 800, 500, o, 3, 0.05); a.kick(80, 40, t, 0.35, 0.7, o); a.kick(80, 40, t + 0.2, 0.35, 0.6, o); }, { rv: 0.35 });
  def('liefeng.r', (a, t, o) => { a.noise(t, 0.5, 0.55, 'bandpass', 250, 2000, o, 2); a.growl(140, 200, t, 0.45, 0.15, o, 9, 10, 1000); }, { rv: 0.25 });
  def('liefeng.slam', (a, t, o) => { a.kick(85, 24, t, 1, 1, o); a.fm(700, 1.41, 3, t, 0.7, 0.12, o); a.noise(t, 1.1, 0.95, 'lowpass', 1400, 40, o); a.crackle(t + 0.05, 0.9, 20, 0.3, o, 1500); }, { rv: 0.45 });

  // ---- world ----
  def('minion.die', (a, t, o) => { a.osc('sine', 420, 140, t, 0.1, 0.18, o); a.noise(t, 0.08, 0.2, 'bandpass', 1200, 400, o, 2); }, { gap: 0.06, vol: 0.6, rv: 0 });
  def('crystal.break', (a, t, o) => { for (let i = 0; i < 16; i++) a.fm(rand(1800, 6000), rand(1.2, 3.1), 1.5, t + Math.random() * 0.8, rand(0.2, 0.6), 0.05, o); a.noise(t, 0.6, 0.7, 'highpass', 6000, 1500, o); a.kick(70, 25, t, 1.2, 1, o); }, { rv: 0.6, gap: 0.5 });
  def('coin', (a, t, o, opt) => { const f = 1500 * Math.pow(1.06, opt.n || 0); a.osc('sine', f, 0, t, 0.09, 0.12, o); a.osc('sine', f * 1.5, 0, t + 0.04, 0.12, 0.09, o); a.fm(f * 2, 3.5, 1, t, 0.15, 0.02, o); }, { gap: 0.03, rv: 0.1 });
  def('recall', (a, t, o) => { a.chord([440, 554, 659, 880, 1109], 'sine', t, 0.9, 0.07, o, 0.12, 0.05); a.noise(t, 1.2, 0.18, 'bandpass', 800, 4000, o, 4, 0.4); }, { rv: 0.5, gap: 0.5 });
  def('recall.cancel', (a, t, o) => a.osc('sine', 660, 330, t, 0.18, 0.12, o), { gap: 0.3 });
  def('warp', (a, t, o) => { a.noise(t, 0.6, 0.45, 'bandpass', 300, 5000, o, 3, 0.05); a.osc('sine', 300, 1800, t, 0.4, 0.12, o, 0.05); a.fm(1760, 2, 1.5, t + 0.35, 0.8, 0.06, o); }, { rv: 0.55, gap: 0.3 });
  def('respawn', (a, t, o) => { a.chord([523, 659, 784, 1047], 'triangle', t, 1.0, 0.12, o, 0.04, 0.05); a.noise(t, 0.8, 0.3, 'highpass', 2000, 6000, o, 1, 0.2); a.kick(90, 45, t, 0.4, 0.4, o); }, { rv: 0.5, gap: 0.5 });
  def('ult', (a, t, o) => { a.kick(70, 32, t, 0.7, 1, o); a.noise(t, 0.5, 0.6, 'bandpass', 300, 4000, o, 2); a.chord([196, 294, 392], 'sawtooth', t + 0.02, 0.7, 0.05, o, 0, 0.02); a.kick(90, 40, t + 0.32, 0.4, 0.7, o); }, { rv: 0.45, gap: 0.4 });
  def('ult.ready', (a, t, o) => { a.chord([587, 880, 1175], 'triangle', t, 0.7, 0.12, o, 0.09); a.fm(2349, 2, 1, t + 0.25, 0.9, 0.05, o); }, { rv: 0.5, gap: 1 });
  def('ready', (a, t, o) => { a.osc('sine', 1568, 0, t, 0.15, 0.06, o); a.osc('sine', 2093, 0, t + 0.04, 0.2, 0.05, o); }, { gap: 0.15, rv: 0.2 });
  def('deny', (a, t, o) => { a.osc('square', 180, 150, t, 0.12, 0.06, o); a.osc('square', 140, 120, t + 0.08, 0.12, 0.06, o); }, { gap: 0.15, rv: 0 });
  def('shop', (a, t, o) => { a.noise(t, 0.12, 0.15, 'bandpass', 2500, 1200, o, 2); a.osc('sine', 700, 900, t, 0.08, 0.08, o); }, { rv: 0 });
  def('alarm', (a, t, o) => { a.osc('square', 880, 0, t, 0.1, 0.05, o); a.osc('square', 660, 0, t + 0.13, 0.12, 0.05, o); }, { gap: 1.5, rv: 0 });
  def('heartbeat', (a, t, o) => { a.kick(70, 40, t, 0.14, 0.6, o); a.kick(65, 38, t + 0.2, 0.14, 0.45, o); }, { gap: 0.8, rv: 0 });
  def('step', (a, t, o) => { a.noise(t, 0.05, 0.12, 'lowpass', rand(500, 900), 200, o, 1, 0.003); a.kick(rand(90, 120), 60, t, 0.04, 0.08, o); }, { gap: 0.12, rv: 0 });
  def('splash', (a, t, o) => { a.noise(t, 0.18, 0.22, 'bandpass', rand(900, 1500), 500, o, 1.5, 0.01); for (let i = 0; i < 3; i++) { const f = rand(600, 1300); a.osc('sine', f, f * 1.7, t + i * 0.03, 0.04, 0.04, o); } }, { gap: 0.12, rv: 0.05 });
  def('rustle', (a, t, o) => { a.noise(t, 0.4, 0.25, 'bandpass', 2500, 1200, o, 1.2, 0.05); a.crackle(t, 0.3, 6, 0.08, o, 5000); }, { gap: 0.25, rv: 0.02 });
  def('streak', (a, t, o, opt) => { const n = opt.n || 2; for (let i = 0; i < n + 1; i++) a.chord([523 * Math.pow(1.122, i), 659 * Math.pow(1.122, i)], 'sawtooth', t + i * 0.11, 0.3, 0.05, o); a.kick(80, 40, t, 0.5, 0.8, o); a.fm(1047 * Math.pow(1.122, n), 2, 1.5, t + n * 0.11, 0.9, 0.06, o); }, { rv: 0.4, gap: 0.3 });
  def('firstblood', (a, t, o) => { a.kick(70, 30, t, 0.8, 1, o); a.chord([220, 330, 440], 'sawtooth', t, 1.0, 0.06, o); a.chord([880, 1320], 'triangle', t + 0.15, 0.9, 0.1, o, 0.1); }, { rv: 0.45, gap: 1 });
  // monsters
  def('mon.wolf', (a, t, o) => { a.growl(170, 120, t, 0.35, 0.22, o, 45, 30, 900); a.noise(t, 0.3, 0.2, 'bandpass', 900, 500, o, 3); }, { gap: 0.4 });
  def('mon.wolf.howl', (a, t, o) => { a.osc('sine', 420, 640, t, 0.5, 0.12, o, 0.15); a.osc('sine', 640, 500, t + 0.6, 0.6, 0.1, o, 0.05); a.osc('triangle', 840, 1000, t, 0.5, 0.03, o, 0.15); }, { gap: 3, rv: 0.6 });
  def('mon.spirit', (a, t, o) => { for (let i = 0; i < 5; i++) { const f = rand(400, 900); a.osc('sine', f, f * 2, t + i * 0.05, 0.06, 0.09, o); } a.fm(988, 2.5, 1, t, 0.6, 0.04, o); }, { gap: 0.4, rv: 0.4 });
  def('mon.magma', (a, t, o) => { a.growl(80, 60, t, 0.6, 0.3, o, 11, 8, 500); a.noise(t, 0.5, 0.3, 'highpass', 2500, 5000, o); a.crackle(t, 0.5, 8, 0.2, o); }, { gap: 0.5, rv: 0.2 });
  def('mon.dragon', (a, t, o) => { a.growl(110, 70, t, 1.3, 0.5, o, 6, 14, 1200); a.noise(t, 1.2, 0.5, 'bandpass', 600, 300, o, 2, 0.1); a.growl(220, 150, t + 0.05, 1.1, 0.12, o, 9, 20, 2200); a.kick(60, 30, t, 0.6, 0.6, o); }, { gap: 1.2, rv: 0.6 });
  def('mon.golem', (a, t, o) => { a.kick(60, 24, t, 0.7, 0.9, o); a.noise(t, 0.8, 0.6, 'lowpass', 500, 50, o); a.crackle(t, 0.6, 12, 0.25, o, 900); a.growl(50, 40, t, 0.8, 0.2, o, 3, 2, 300); }, { gap: 0.6, rv: 0.45 });
  def('mon.die', (a, t, o) => { a.kick(90, 30, t, 0.5, 0.7, o); a.noise(t, 0.4, 0.4, 'lowpass', 900, 80, o); a.osc('sine', 300, 80, t, 0.4, 0.1, o); }, { gap: 0.2, rv: 0.25 });
  // ambience one-shots (routed to the ambience bus by sfx.js)
  def('bird', (a, t, o) => { const n = 2 + ((Math.random() * 4) | 0), f = rand(2400, 4200); for (let i = 0; i < n; i++) { const s = t + i * rand(0.07, 0.13); a.osc('sine', f * rand(0.9, 1.15), f * rand(1.2, 1.6), s, 0.05, 0.05, o, 0.004); } }, { gap: 0.5, rv: 0.3 });

  // loudness balance (measured offline: swings ≈0.07, hits ≈0.12, casts ≈0.15–0.3, big impacts ≈0.4)
  const MIX = { 'sw.sword': 3.5, 'sw.heavy': 2, 'sw.vine': 2.2, 'sw.staff': 1.8, 'sw.minion': 2.5, 'sw.caster': 1, 'tower.fire': 2.5,
    'hit.magic': 1.6, 'hit.small': 1.2, step: 1.8, splash: 1.6, ready: 1.6, 'minion.die': 1, 'mon.spirit': 1.5,
    'lingfeng.q': 2.5, 'lingfeng.r': 2.5, 'lingfeng.w': 1.6, 'liefeng.q': 2.5, 'liefeng.r': 1.8, 'mingdi.w': 2.2, 'panyue.r': 2,
    'qingluo.q': 2, 'qingluo.bind': 1.6, 'mingdi.q': 0.5, 'liefeng.w': 0.65, ult: 0.8, swish: 2, dash: 2, leap: 1.6 };
  for (const k in MIX) if (S[k]) S[k].vol = MIX[k];
  try { const v = JSON.parse(localStorage.getItem('sr.vols') || 'null'); if (v) Object.assign(A.vols, v); } catch (e) { /* ignore */ }
  SR.Audio = A;
  SR.SOUNDS = S;
})(window.SR);
