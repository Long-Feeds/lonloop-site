// 星陨峡谷 — synthesized sound effects and a small generative soundtrack (no audio files).
'use strict';
(function (SR) {
  const A = {
    ctx: null, master: null, sfx: null, music: null, muted: false, last: {}, musicOn: false,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.7; this.master.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain(); this.sfx.gain.value = 0.55; this.sfx.connect(this.master);
      this.music = this.ctx.createGain(); this.music.gain.value = 0.16; this.music.connect(this.master);
      const len = this.ctx.sampleRate * 1.5; const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate); const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    },
    setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05); },
    vol(pos) {
      const g = SR.FX && SR.FX.game; if (!pos || !g || !g.player) return 1;
      const d = Math.hypot(pos.x - g.player.x, pos.y - g.player.y);
      return d > 1500 ? 0 : 1 - d / 1500;
    },
    env(node, t, a, peak, dec) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); node.connect(g); return g; },
    osc(type, f0, f1, t, dur, peak, out) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = this.env(o, t, 0.005, peak, dur); g.connect(out); o.start(t); o.stop(t + dur + 0.05); },
    noise(t, dur, peak, type, f0, f1, out, q = 1) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); s.connect(fl); const g = this.env(fl, t, 0.005, peak, dur); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05); },
    play(name, pos) {
      if (!this.ctx || this.muted) return;
      const v = this.vol(pos); if (v <= 0.02) return;
      const now = this.ctx.currentTime;
      if (this.last[name] && now - this.last[name] < 0.05) return; this.last[name] = now;
      const out = this.ctx.createGain(); out.gain.value = v; out.connect(this.sfx);
      const t = now;
      switch (name) {
        case 'hit': this.noise(t, 0.07, 0.5, 'bandpass', 1800, 600, out, 2); this.osc('square', 180, 80, t, 0.06, 0.12, out); break;
        case 'shoot': this.noise(t, 0.08, 0.25, 'highpass', 3000, 1500, out); break;
        case 'swish': this.noise(t, 0.22, 0.6, 'bandpass', 600, 3200, out, 3); break;
        case 'dash': this.noise(t, 0.3, 0.6, 'bandpass', 400, 2400, out, 2); break;
        case 'leap': this.noise(t, 0.4, 0.4, 'bandpass', 300, 1600, out, 2); this.osc('sine', 200, 500, t, 0.35, 0.15, out); break;
        case 'boom': this.noise(t, 0.5, 0.9, 'lowpass', 1200, 80, out); this.osc('sine', 120, 40, t, 0.45, 0.6, out); break;
        case 'quake': this.noise(t, 0.9, 1, 'lowpass', 600, 40, out); this.osc('sine', 80, 30, t, 0.8, 0.8, out); break;
        case 'collapse': this.noise(t, 1.6, 1, 'lowpass', 900, 60, out); this.osc('sawtooth', 70, 30, t, 1.2, 0.3, out); break;
        case 'fire': this.noise(t, 0.35, 0.5, 'lowpass', 2400, 400, out); this.osc('triangle', 300, 120, t, 0.3, 0.2, out); break;
        case 'cast': this.osc('sine', 400, 900, t, 0.25, 0.25, out); this.osc('triangle', 600, 1400, t + 0.03, 0.2, 0.12, out); break;
        case 'bow': this.osc('triangle', 900, 300, t, 0.12, 0.3, out); this.noise(t, 0.12, 0.3, 'highpass', 2500, 4000, out); break;
        case 'thud': this.osc('sine', 160, 50, t, 0.25, 0.7, out); this.noise(t, 0.15, 0.4, 'lowpass', 800, 100, out); break;
        case 'heal': [523, 659, 784, 1047].forEach((f, i) => this.osc('sine', f, 0, t + i * 0.06, 0.35, 0.18, out)); break;
        case 'flash': this.osc('sawtooth', 1800, 300, t, 0.15, 0.15, out); this.noise(t, 0.12, 0.3, 'highpass', 4000, 2000, out); break;
        case 'roar': this.osc('sawtooth', 110, 70, t, 0.6, 0.35, out); this.noise(t, 0.5, 0.3, 'bandpass', 400, 200, out, 2); break;
        case 'charge': this.noise(t, 0.4, 0.5, 'bandpass', 300, 900, out, 2); this.osc('square', 90, 60, t, 0.3, 0.15, out); break;
        case 'levelup': [392, 523, 659, 784, 1047].forEach((f, i) => this.osc('triangle', f, 0, t + i * 0.07, 0.4, 0.2, out)); break;
        case 'kill': [880, 1320, 1760].forEach((f, i) => this.osc('sine', f, 0, t + i * 0.05, 0.6, 0.18, out)); break;
        case 'death': [440, 330, 220].forEach((f, i) => this.osc('triangle', f, f * 0.9, t + i * 0.12, 0.4, 0.22, out)); break;
        case 'gold': this.osc('square', 1400, 0, t, 0.06, 0.06, out); this.osc('square', 2100, 0, t + 0.05, 0.08, 0.05, out); break;
        case 'buy': [660, 990].forEach((f, i) => this.osc('triangle', f, 0, t + i * 0.06, 0.15, 0.2, out)); break;
        case 'click': this.osc('sine', 900, 600, t, 0.05, 0.15, out); break;
        case 'announce': [523, 784, 1047].forEach((f) => this.osc('triangle', f, 0, t, 0.8, 0.12, out)); break;
        case 'victory': [523, 659, 784, 1047, 1319].forEach((f, i) => this.osc('triangle', f, 0, t + i * 0.12, 1.4, 0.2, out)); break;
        case 'defeat': [392, 349, 311, 262].forEach((f, i) => this.osc('triangle', f, 0, t + i * 0.25, 1.2, 0.2, out)); break;
      }
    },
    // generative pentatonic theme with a pad underneath
    startMusic() {
      if (!this.ctx || this.musicOn) return; this.musicOn = true;
      const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19];
      const base = 220; let step = 0;
      const chords = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
      const tick = () => {
        if (!this.musicOn) return;
        const t = this.ctx.currentTime + 0.05;
        const ch = chords[Math.floor(step / 16) % chords.length];
        if (step % 16 === 0) ch.forEach((n) => { const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * Math.pow(2, n / 12) / 2; const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 1); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.2); o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 4.3); });
        if (Math.random() < 0.55) { const n = scale[(Math.random() * scale.length) | 0] + ch[0]; const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = base * Math.pow(2, n / 12); const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.7); }
        if (step % 4 === 0) { this.noise(t, 0.08, step % 8 === 0 ? 0.25 : 0.12, 'lowpass', 180, 60, this.music); }
        step++;
        this.musicTimer = setTimeout(tick, 270);
      };
      tick();
    },
    stopMusic() { this.musicOn = false; clearTimeout(this.musicTimer); },
  };
  SR.Audio = A;
})(window.SR);
