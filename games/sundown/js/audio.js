// 落日狂飙 — WebAudio 合成：引擎、胎噪、风噪、警笛、音效、电台
export function createAudio() {
  let ctx = null, master, eng = null, music = null;
  const A = {
    enabled: true, musicOn: true,
    get ready() { return !!ctx; },
    unlock() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
      buildEngine();
      music = buildMusic();
      music.setOn(A.musicOn);
    },
    setMusic(on) { A.musicOn = on; if (music) music.setOn(on); },
    update(st) { if (eng) eng.update(st); if (music) music.tick(); },
    sfx(name, v = 1) { if (ctx) playSfx(name, v); },
    mute(m) { if (master) master.gain.value = m ? 0 : 0.7; },
  };

  function noiseBuf() {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function noiseSrc() { const s = ctx.createBufferSource(); s.buffer = A._nb || (A._nb = noiseBuf()); s.loop = true; return s; }

  function buildEngine() {
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const o3 = ctx.createOscillator(); o3.type = 'sine';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); o3.connect(lp); lp.connect(g); g.connect(master);
    o1.start(); o2.start(); o3.start();
    // tyres
    const tn = noiseSrc(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 4;
    const tg = ctx.createGain(); tg.gain.value = 0; tn.connect(bp); bp.connect(tg); tg.connect(master); tn.start();
    // wind
    const wn = noiseSrc(); const wl = ctx.createBiquadFilter(); wl.type = 'lowpass'; wl.frequency.value = 600;
    const wg = ctx.createGain(); wg.gain.value = 0; wn.connect(wl); wl.connect(wg); wg.connect(master); wn.start();
    // siren
    const so = ctx.createOscillator(); so.type = 'triangle'; so.frequency.value = 700;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.55; const lfoG = ctx.createGain(); lfoG.gain.value = 260; lfo.connect(lfoG); lfoG.connect(so.frequency);
    const sg = ctx.createGain(); sg.gain.value = 0; so.connect(sg); sg.connect(master); so.start(); lfo.start();
    eng = {
      update(st) {
        const t = ctx.currentTime;
        const f = 38 + st.rpm * 150 * (st.engineMul || 1);
        o1.frequency.setTargetAtTime(f, t, 0.03); o2.frequency.setTargetAtTime(f * 0.5, t, 0.03); o3.frequency.setTargetAtTime(f * 0.25, t, 0.03);
        lp.frequency.setTargetAtTime(400 + st.throttle * 1600 + st.rpm * 900, t, 0.05);
        g.gain.setTargetAtTime(st.paused ? 0 : 0.05 + st.throttle * 0.07 + st.rpm * 0.03, t, 0.05);
        tg.gain.setTargetAtTime(st.paused ? 0 : Math.min(0.16, st.skid * 0.16), t, 0.05);
        bp.frequency.setTargetAtTime(1200 + st.speed * 6, t, 0.1);
        wg.gain.setTargetAtTime(st.paused ? 0 : Math.min(0.12, st.speed * st.speed * 0.000025), t, 0.1);
        sg.gain.setTargetAtTime(st.paused ? 0 : st.siren * 0.045, t, 0.1);
      },
    };
  }

  function env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(freq, type, dur, vol, when = 0, slide = 0) {
    const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    env(g, t, 0.01, dur, vol); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noiseHit(dur, vol, freq, type = 'lowpass') {
    const t = ctx.currentTime, s = noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = type; f.frequency.value = freq; env(g, t, 0.005, dur, vol); s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.1);
  }
  function playSfx(name, v) {
    switch (name) {
      case 'crash': noiseHit(0.35, 0.5 * v, 700); tone(70, 'sine', 0.3, 0.4 * v, 0, 40); break;
      case 'smash': noiseHit(0.15, 0.25, 2200, 'bandpass'); break;
      case 'land': noiseHit(0.2, 0.3 * v, 300); break;
      case 'cp': tone(880, 'sine', 0.12, 0.2); tone(1320, 'sine', 0.18, 0.2, 0.08); break;
      case 'beep': tone(660, 'square', 0.15, 0.12); break;
      case 'go': tone(1320, 'square', 0.4, 0.14); break;
      case 'skill': tone(1046, 'triangle', 0.1, 0.1); tone(1568, 'triangle', 0.12, 0.08, 0.05); break;
      case 'bank': [784, 988, 1175, 1568].forEach((f, i) => tone(f, 'triangle', 0.18, 0.1, i * 0.06)); break;
      case 'nitro': noiseHit(0.5, 0.2, 900, 'bandpass'); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, 'square', 0.25, 0.09, i * 0.12)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => tone(f, 'square', 0.3, 0.08, i * 0.16)); break;
      case 'wanted': tone(500, 'sawtooth', 0.2, 0.08); tone(400, 'sawtooth', 0.25, 0.08, 0.18); break;
      case 'horn': tone(392, 'square', 0.35, 0.09); tone(494, 'square', 0.35, 0.07); break;
      case 'trap': tone(1800, 'sine', 0.08, 0.12); tone(2400, 'sine', 0.1, 0.1, 0.07); break;
    }
  }

  // tiny synthwave radio: Am - F - C - G at 100bpm
  function buildMusic() {
    const out = ctx.createGain(); out.gain.value = 0; out.connect(master);
    const bpm = 100, step = 60 / bpm / 4;
    const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    let next = 0, n = 0, on = false;
    function note(freq, type, t, dur, vol, cutoff) {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = type; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = cutoff;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
    }
    function drum(t, kind) {
      if (kind === 'k') { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25); }
      else { const s = noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'highpass'; f.frequency.value = kind === 's' ? 1500 : 7000; g.gain.setValueAtTime(kind === 's' ? 0.18 : 0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 's' ? 0.18 : 0.05)); s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + 0.25); }
    }
    return {
      setOn(v) { on = v; out.gain.setTargetAtTime(v ? 0.32 : 0, ctx.currentTime, 0.3); if (v) next = Math.max(next, ctx.currentTime + 0.05); },
      tick() {
        if (!on) return;
        while (next < ctx.currentTime + 0.25) {
          const bar = Math.floor(n / 16) % 4, s16 = n % 16, ch = chords[bar];
          if (s16 % 4 === 0) drum(next, 'k');
          if (s16 === 4 || s16 === 12) drum(next, 's');
          if (s16 % 2 === 1) drum(next, 'h');
          if (s16 % 2 === 0) note(mtof(ch[0] - 24), 'sawtooth', next, step * 1.8, 0.13, 500);
          note(mtof(ch[s16 % 3] + (s16 % 6 >= 3 ? 12 : 0)), 'square', next, step * 0.9, 0.035, 2400);
          if (s16 === 0) ch.forEach((m) => note(mtof(m), 'sawtooth', next, step * 15, 0.025, 1200));
          next += step; n++;
        }
      },
    };
  }
  return A;
}
