/* 露珠庭院 — WebAudio 合成音效与原创背景音乐（无外部音频文件） */
'use strict';
(function (DG) {
  const A = DG.audio = { ctx: null, master: null, sfxGain: null, musicGain: null, muted: false, musicOn: false, _musicTimer: 0, _step: 0, _next: 0 };
  let noiseBuf = null;

  A.init = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    A.ctx = new AC();
    A.master = A.ctx.createGain(); A.master.gain.value = A.muted ? 0 : 0.8; A.master.connect(A.ctx.destination);
    A.sfxGain = A.ctx.createGain(); A.sfxGain.gain.value = 0.55; A.sfxGain.connect(A.master);
    A.musicGain = A.ctx.createGain(); A.musicGain.gain.value = 0.22; A.musicGain.connect(A.master);
    noiseBuf = A.ctx.createBuffer(1, A.ctx.sampleRate * 1.2, A.ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  };
  A.setMuted = function (m) {
    A.muted = m;
    if (A.master) A.master.gain.setTargetAtTime(m ? 0 : 0.8, A.ctx.currentTime, 0.05);
  };

  function tone(freq, dur, type, vol, opts) {
    if (!A.ctx || A.muted) return;
    opts = opts || {};
    const t = A.ctx.currentTime + (opts.delay || 0);
    const o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (opts.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(opts.dest || A.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, filt, freq, opts) {
    if (!A.ctx || A.muted) return;
    opts = opts || {};
    const t = A.ctx.currentTime + (opts.delay || 0);
    const s = A.ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = A.ctx.createBiquadFilter(); f.type = filt || 'lowpass'; f.frequency.setValueAtTime(freq || 1200, t);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    const g = A.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(A.sfxGain);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  // 节流：同类音效 40ms 内只响一次
  const last = {};
  function gate(k, ms) { const n = performance.now(); if (last[k] && n - last[k] < ms) return false; last[k] = n; return true; }

  A.sfx = function (name) {
    if (!A.ctx || A.muted) return;
    switch (name) {
      case 'shoot': if (gate(name, 60)) { tone(520 + Math.random() * 60, 0.09, 'triangle', 0.18, { to: 260 }); noise(0.05, 0.08, 'highpass', 3000); } break;
      case 'frost': if (gate(name, 60)) { tone(1320, 0.25, 'sine', 0.12, { to: 1250 }); tone(1980, 0.2, 'sine', 0.06, { delay: 0.02 }); } break;
      case 'lob': if (gate(name, 80)) { noise(0.18, 0.12, 'bandpass', 700, { to: 300 }); tone(180, 0.15, 'triangle', 0.1, { to: 120 }); } break;
      case 'hit': if (gate(name, 35)) { tone(240 + Math.random() * 80, 0.06, 'square', 0.06, { to: 140 }); noise(0.04, 0.1, 'bandpass', 2400); } break;
      case 'clank': if (gate(name, 40)) { tone(880 + Math.random() * 200, 0.12, 'square', 0.05, { to: 600 }); tone(1460, 0.1, 'triangle', 0.05); } break;
      case 'shieldhit': if (gate(name, 40)) { tone(1100, 0.18, 'triangle', 0.08, { to: 900 }); } break;
      case 'cone': if (gate(name, 50)) { noise(0.08, 0.2, 'lowpass', 900); tone(160, 0.1, 'sine', 0.2, { to: 80 }); } break;
      case 'plant': tone(160, 0.12, 'sine', 0.35, { to: 90 }); noise(0.1, 0.18, 'lowpass', 500); break;
      case 'shovel': noise(0.16, 0.2, 'bandpass', 1500, { to: 600 }); tone(300, 0.1, 'triangle', 0.1, { to: 200 }); break;
      case 'select': tone(780, 0.06, 'triangle', 0.15); break;
      case 'deny': tone(200, 0.12, 'square', 0.08); tone(150, 0.12, 'square', 0.08, { delay: 0.08 }); break;
      case 'dew': if (gate(name, 50)) { const b = 880 * (1 + Math.random() * 0.05); tone(b, 0.18, 'sine', 0.2); tone(b * 1.5, 0.22, 'sine', 0.12, { delay: 0.06 }); tone(b * 2, 0.3, 'sine', 0.08, { delay: 0.12 }); } break;
      case 'chomp': if (gate(name, 120)) { noise(0.07, 0.14, 'bandpass', 900); tone(110, 0.06, 'square', 0.05); } break;
      case 'gulp': tone(300, 0.3, 'sine', 0.3, { to: 80 }); noise(0.25, 0.15, 'lowpass', 600, { to: 150 }); break;
      case 'boom': noise(0.9, 0.6, 'lowpass', 2000, { to: 60 }); tone(90, 0.7, 'sine', 0.5, { to: 30 }); tone(1600, 0.25, 'sawtooth', 0.06, { to: 300 }); break;
      case 'gust': noise(1.1, 0.35, 'bandpass', 500, { to: 2400, attack: 0.2 }); tone(220, 0.8, 'sine', 0.05, { to: 440 }); break;
      case 'break': noise(0.2, 0.2, 'highpass', 1800); tone(700, 0.12, 'square', 0.07, { to: 350 }); break;
      case 'bugdie': if (gate(name, 60)) { tone(600, 0.25, 'square', 0.06, { to: 90 }); noise(0.15, 0.12, 'highpass', 4000); tone(1800, 0.08, 'triangle', 0.05, { delay: 0.1 }); } break;
      case 'plantdie': tone(300, 0.2, 'sine', 0.15, { to: 120 }); break;
      case 'jump': tone(300, 0.25, 'sine', 0.2, { to: 900 }); break;
      case 'crush': noise(0.3, 0.35, 'lowpass', 700, { to: 100 }); tone(70, 0.25, 'sine', 0.3); break;
      case 'wheel': noise(1.2, 0.2, 'bandpass', 900, { to: 1800 }); tone(400, 1, 'sawtooth', 0.04, { to: 700 }); break;
      case 'horn': [0, 0.28, 0.56].forEach((d, i) => { tone(i === 2 ? 392 : 330, 0.3, 'sawtooth', 0.1, { delay: d, attack: 0.03 }); tone(i === 2 ? 196 : 165, 0.3, 'square', 0.05, { delay: d }); }); break;
      case 'wave': tone(523, 0.18, 'triangle', 0.18); tone(659, 0.18, 'triangle', 0.18, { delay: 0.15 }); tone(784, 0.35, 'triangle', 0.18, { delay: 0.3 }); break;
      case 'win': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, i > 4 ? 0.5 : 0.2, 'triangle', 0.2, { delay: i * 0.13 })); break;
      case 'lose': [392, 370, 349, 262].forEach((f, i) => tone(f, i === 3 ? 0.9 : 0.35, 'sawtooth', 0.09, { delay: i * 0.32 })); break;
      case 'ready': tone(660, 0.12, 'square', 0.1); tone(660, 0.12, 'square', 0.1, { delay: 0.5 }); tone(990, 0.4, 'square', 0.12, { delay: 1.0 }); break;
      case 'reward': [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.35, 'sine', 0.18, { delay: i * 0.08 })); break;
    }
  };

  // ---- 原创背景音乐：五声音阶的轻快小调，按 16 分音符调度 ----
  // 两套和声进行（白天 / 黄昏）；旋律由固定动机 + 伪随机变奏生成
  const DAY = { bpm: 104, roots: [0, 5, 7, 3], scale: [0, 2, 4, 7, 9, 12, 14, 16], base: 261.63 };
  const DUSK = { bpm: 92, roots: [0, 8, 5, 7], scale: [0, 3, 5, 7, 10, 12, 15, 17], base: 220 };
  const MOTIF = [0, -1, 2, -1, 4, 3, 2, -1, 1, -1, 2, 4, 5, -1, 4, -1];
  let mode = DAY, rng = 1;
  function rnd() { rng = (rng * 16807) % 2147483647; return rng / 2147483647; }
  const st = s => Math.pow(2, s / 12);

  A.startMusic = function (dusk) {
    if (!A.ctx) return;
    mode = dusk ? DUSK : DAY; rng = dusk ? 7 : 3;
    A.musicOn = true; A._step = 0; A._next = A.ctx.currentTime + 0.1;
    clearInterval(A._musicTimer);
    A._musicTimer = setInterval(sched, 50);
  };
  A.stopMusic = function () { A.musicOn = false; clearInterval(A._musicTimer); };
  function note(f, t, dur, type, vol) {
    const o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(A.musicGain); o.start(t); o.stop(t + dur + 0.05);
  }
  function sched() {
    if (!A.musicOn || !A.ctx) return;
    const s16 = 60 / mode.bpm / 4;
    while (A._next < A.ctx.currentTime + 0.25) {
      const i = A._step, t = A._next;
      const bar = Math.floor(i / 16) % 4, pos = i % 16;
      const root = mode.base * st(mode.roots[bar]);
      if (!A.muted) {
        // 低音：每拍
        if (pos % 4 === 0) note(root / 2, t, s16 * 3.5, 'triangle', pos === 0 ? 0.5 : 0.3);
        // 拨弦和弦：反拍
        if (pos % 4 === 2) { note(root * st(mode.scale[2]), t, s16 * 1.6, 'sine', 0.12); note(root * st(mode.scale[4] - 12 + 12), t, s16 * 1.6, 'sine', 0.08); }
        // 旋律：动机 + 变奏（第 3、4 小节变奏）
        let m = MOTIF[pos];
        if (bar >= 2 && m >= 0 && rnd() < 0.45) m = Math.min(7, Math.max(0, m + (rnd() < 0.5 ? 1 : -1)));
        if (m >= 0) note(mode.base * 2 * st(mode.scale[m] + mode.roots[bar] * (bar === 1 ? 0 : 0)), t, s16 * 1.8, 'triangle', 0.16);
        // 轻打击：木鱼 / 沙锤
        if (pos === 4 || pos === 12) { const o = A.ctx.createOscillator(), g = A.ctx.createGain(); o.frequency.value = 1600; o.type = 'sine'; g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); o.connect(g); g.connect(A.musicGain); o.start(t); o.stop(t + 0.06); }
        if (pos % 2 === 1 && noiseBuf) { const s = A.ctx.createBufferSource(); s.buffer = noiseBuf; const f = A.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = A.ctx.createGain(); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04); s.connect(f); f.connect(g); g.connect(A.musicGain); s.start(t, rnd() * 0.5); s.stop(t + 0.05); }
      }
      A._step++; A._next += s16;
    }
  }
})(window.DG);
