// 落日狂飙 — WebAudio 合成：引擎、胎噪、风噪、警笛、音效、电台
import { ENGINES, REAL, EngineSim } from './engine.js?v=d11dac6a';
import { createVoice } from './radio.js?v=d11dac6a';

const ENGINE_VOL = 0.3;
export function createAudio() {
  let ctx = null, master, eng = null, music = null, voice = null;
  const A = { banks: {},
    enabled: true, musicOn: true, copOn: true, radioMap: '',
    get ready() { return !!ctx; }, get voice() { return voice; },
    unlock() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.7; { const duck = ctx.createGain(); master.connect(duck); duck.connect(ctx.destination); voice = createVoice(ctx, duck, noiseSrc, () => A.radioMap); }
      buildEngine();
      music = buildMusic();
      music.setOn(A.musicOn);
    },
    setMusic(on) { A.musicOn = on; if (music) music.setOn(on); },
    update(st) { if (voice) voice.tick(!!st.paused); if (eng) eng.update(st); if (music) music.tick(); },
    // 念一条警用频道；返回大约几秒，0 = 没念（没开声音、关了播报或语音还没下好）
    speak(seq, end, cue) { return ctx && A.copOn ? voice.speak(seq, end, cue) : 0; },
    sfx(name, v = 1) { if (ctx) playSfx(name, v); },
    // 试听一种声浪（只在暂停 / 车库里有效）
    preview(key) { if (ctx) A._pv = { key, t: ctx.currentTime, r: 0.13 }; },
    // 切到后台就整个停下，回来再接着响
    sleep(h) { if (ctx) (h ? ctx.suspend() : ctx.resume()).catch(() => {}); },
    mute(m) { if (master) master.gain.value = m ? 0 : 0.7; },
  };

  function noiseBuf() {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function noiseSrc() { const s = ctx.createBufferSource(); s.buffer = A._nb || (A._nb = noiseBuf()); s.loop = true; return s; }

  function buildEngine() {
    // 声浪：在音频线程里逐样本合成；不支持 AudioWorklet 的浏览器退回主线程
    const eOut = ctx.createGain(); eOut.gain.value = ENGINE_VOL; const cab = ctx.createBiquadFilter(); cab.type = 'lowpass'; cab.frequency.value = 18000; cab.Q.value = 0.3; eOut.connect(cab); cab.connect(master); // cab：坐在车里时隔着车厢听
    let send = () => {}, last = null, give = null; const got = {}, wait = {}; const post = (m) => { last = { ...last, ...m, shift: 0 }; send(m); };
    // 真车录音按需下载：只取当前车用的那一份，失败就继续用合成声
    const need = (key) => {
      if (!REAL.includes(key) || wait[key]) return; wait[key] = 1;
      fetch(new URL('../sounds/' + key + '.bin' + new URL(import.meta.url).search, import.meta.url)).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then((b) => { got[key] = b; if (give) give(key, b); }).catch(() => { setTimeout(() => { wait[key] = 0; }, 20000); });
    };
    const flush = () => { for (const k in got) give(k, got[k]); };
    const fallback = () => {
      const sim = new EngineSim(ctx.sampleRate), sp = ctx.createScriptProcessor(1024, 1, 2);
      sp.onaudioprocess = (e) => sim.render(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1), 1024);
      send = (m) => { if (m.key && m.key !== sim.key) sim.set(m.key); if (m.shift) sim.shift(); if (m.rpm !== undefined) Object.assign(sim.t, m); };
      give = (k, b) => sim.addBank(k, b); flush(); sp.connect(eOut); A._sp = sp; A.engineMode = 'script'; if (last) send(last);
    };
    // 版本号跟着本模块走，和其他脚本一起换新
    if (ctx.audioWorklet) ctx.audioWorklet.addModule(new URL('./engine.js' + new URL(import.meta.url).search, import.meta.url)).then(() => {
      const n = new AudioWorkletNode(ctx, 'sundown-engine', { numberOfInputs: 0, outputChannelCount: [2] });
      n.connect(eOut); n.port.onmessage = ({ data: d }) => { if (d.ready) A.banks[d.ready] = d.lv; }; send = (m) => n.port.postMessage(m); give = (k, b) => { n.port.postMessage({ bank: k, buf: b }); }; flush(); A.engineMode = 'worklet'; if (last) send(last);
    }).catch(fallback); else fallback();
    // tyres
    const tn = noiseSrc(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 4;
    const tg = ctx.createGain(); tg.gain.value = 0; tn.connect(bp); bp.connect(tg); tg.connect(master); tn.start();
    // wind
    const wn = noiseSrc(); const wl = ctx.createBiquadFilter(); wl.type = 'lowpass'; wl.frequency.value = 600;
    const wg = ctx.createGain(); wg.gain.value = 0; wn.connect(wl); wl.connect(wg); wg.connect(master); wn.start();
    // 路噪：轮胎滚动的低频隆隆声，巡航时比发动机还明显
    const rn = noiseSrc(), rl = ctx.createBiquadFilter(), rg = ctx.createGain(); rl.type = 'lowpass'; rl.frequency.value = 180; rl.Q.value = 0.5; rg.gain.value = 0; rn.connect(rl); rl.connect(rg); rg.connect(master); rn.start();
    // 雨声：一层沙沙的高频加一层闷的低频
    const wn1 = noiseSrc(), wf1 = ctx.createBiquadFilter(), wf2 = ctx.createBiquadFilter(), wg1 = ctx.createGain(), wg2 = ctx.createGain(), wgo = ctx.createGain(); wf1.type = 'bandpass'; wf1.frequency.value = 5200; wf1.Q.value = 0.4; wf2.type = 'lowpass'; wf2.frequency.value = 420; wg1.gain.value = 0.5; wg2.gain.value = 0.9; wgo.gain.value = 0; wn1.connect(wf1); wn1.connect(wf2); wf1.connect(wg1); wf2.connect(wg2); wg1.connect(wgo); wg2.connect(wgo); wgo.connect(master); wn1.start();
    // 电机原声：压低、压闷的和声加一点气流感，不再有尖锐啸叫
    const eg = ctx.createGain(), el = ctx.createBiquadFilter(); eg.gain.value = 0; el.type = 'lowpass'; el.frequency.value = 500; el.Q.value = 0.4; el.connect(eg); eg.connect(master);
    const em = [[1, 'triangle', 0.5, -5], [1, 'triangle', 0.5, 6], [1.5, 'sine', 0.32, 0], [2.005, 'sine', 0.2, 0], [0.5, 'sine', 0.5, 0]].map(([k, type, v, det]) => { const o = ctx.createOscillator(), q = ctx.createGain(); o.type = type; o.detune.value = det; q.gain.value = v; o.connect(q); q.connect(el); o.start(); return [o, k]; });
    const an = noiseSrc(), ab = ctx.createBiquadFilter(), ag = ctx.createGain(); ab.type = 'bandpass'; ab.Q.value = 1.2; ag.gain.value = 0.25; an.connect(ab); ab.connect(ag); ag.connect(eg); an.start();
    // 警笛：远处长鸣（wail），贴近切急促（yelp）；带左右声像、距离低通和多普勒
    const mkSiren = (det) => { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 700; o.detune.value = det; o.start(); return o; };
    const s1 = mkSiren(0), s2 = mkSiren(-26), sl = ctx.createBiquadFilter(), sb = ctx.createBiquadFilter(), sg = ctx.createGain(), sp = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    const sm = ctx.createGain(); sm.gain.value = 0.4; sl.type = 'lowpass'; sl.frequency.value = 1500; sb.type = 'peaking'; sb.frequency.value = 1100; sb.gain.value = 8; sg.gain.value = 0;
    s1.connect(sl); s2.connect(sm); sm.connect(sl); sl.connect(sb); sb.connect(sg); sg.connect(sp); sp.connect(master);
    let phase = 0, phase2 = 0, lastT = 0, thr = 0, gear = 1, blip = 0;
    // 直升机：低频噪声按桨叶频率切成一下一下
    const hn = noiseSrc(), hf = ctx.createBiquadFilter(), hc = ctx.createGain(), hg = ctx.createGain(), hl = ctx.createOscillator(), hlg = ctx.createGain();
    hf.type = 'lowpass'; hf.frequency.value = 260; hc.gain.value = 0.5; hl.type = 'sawtooth'; hl.frequency.value = 13; hlg.gain.value = 0.5; hl.connect(hlg); hlg.connect(hc.gain); hg.gain.value = 0;
    hn.connect(hf); hf.connect(hc); hc.connect(hg); hg.connect(master); hn.start(); hl.start();
    eng = {
      update(st) {
        const t = ctx.currentTime;
        const dt = Math.min(0.1, t - lastT); lastT = t;
        // 声浪：车库 / 暂停菜单里可以单独试听（轰两脚油门）
        let key = st.sound, on = st.paused ? 0 : 1, rpm = st.rpm, th = st.throttle, spd = st.speed, open = st.open ?? 1; const pv = A._pv;
        if (pv) { const p = t - pv.t; if (p > 3.4 || !st.paused) A._pv = null; else { key = pv.key; on = p < 3 ? 1 : 0; th = (p > 0.35 && p < 0.75) || (p > 1.25 && p < 2) ? 1 : 0; pv.r += ((th ? 1 : 0.13) - pv.r) * (1 - Math.exp(-dt * (th ? 4.2 : 2.6))); rpm = pv.r; spd = pv.r * 60; gear = 0; open = 1; } }
        const ice = !!ENGINES[key]; if (ice) need(key);
        if (!pv && ice && st.gear > gear && gear > 0 && th > 0.3) post({ shift: 1 });
        if (!pv && st.gear < gear && st.gear > 0 && th < 0.2 && open > 0.8) blip = 0.13; gear = pv ? 0 : st.gear; // 降挡补一脚油
        if (blip > 0) { blip -= dt; th = Math.max(th, 0.5); }
        post({ key: ice ? key : undefined, rpm, thr: th, open, on: ice ? on : 0 });
        wgo.gain.setTargetAtTime(st.paused ? 0 : (st.rain || 0) * (st.inside ? 0.05 : 0.11), t, 0.4);
        cab.frequency.setTargetAtTime(st.inside && !pv ? 1500 : 18000, t, 0.1); rg.gain.setTargetAtTime(st.paused ? 0 : Math.min(0.34, spd * 0.0085) * (st.onRoad === false ? 1.7 : 1), t, 0.12); rl.frequency.setTargetAtTime(130 + spd * 3.2, t, 0.15);
        // 电机
        const w = 62 + spd * 2.7; for (const [o, k] of em) o.frequency.setTargetAtTime(w * k, t, 0.06); ab.frequency.setTargetAtTime(500 + spd * 14, t, 0.1);
        el.frequency.setTargetAtTime(280 + spd * 6 + th * 260, t, 0.08);
        eg.gain.setTargetAtTime(ice || !on ? 0 : Math.min(1, spd / 5) * (0.03 + th * 0.045) + th * 0.01, t, 0.09);
        tg.gain.setTargetAtTime(st.paused ? 0 : Math.min(0.16, st.skid * 0.16), t, 0.05);
        bp.frequency.setTargetAtTime(1200 + st.speed * 6, t, 0.1);
        wg.gain.setTargetAtTime(st.paused ? 0 : Math.min(0.12, st.speed * st.speed * 0.000025), t, 0.1);
        phase = (phase + dt * (st.yelp ? 3.1 : 0.24)) % 1; phase2 = (phase2 + dt * 0.21) % 1;
        const dop = 1 + Math.max(-0.12, Math.min(0.12, (st.closing || 0) / 340)), sw = (p) => (p < 0.5 ? p * 2 : 2 - p * 2);
        s1.frequency.setTargetAtTime((620 + 780 * sw(phase)) * dop, t, 0.02); s2.frequency.setTargetAtTime((600 + 720 * sw(phase2)) * dop, t, 0.02);
        const near = st.siren || 0; sl.frequency.setTargetAtTime(500 + near * near * 3200, t, 0.1); if (sp.pan) sp.pan.setTargetAtTime((st.pan || 0) * 0.8, t, 0.08);
        sg.gain.setTargetAtTime(st.paused || !near ? 0 : 0.004 + near * near * 0.036, t, 0.12);
        hg.gain.setTargetAtTime(st.paused ? 0 : (st.heli || 0) * 0.5, t, 0.2);
        if (music) music.heat(st.heat || 0, !!st.search);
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
      case 'burst': noiseHit(0.12, 0.6, 1400); noiseHit(0.9, 0.12, 2600, 'highpass'); break;
      case 'radio': noiseHit(0.07, 0.1, 2400, 'bandpass'); tone(1250, 'square', 0.05, 0.025, 0.06); break;
      case 'shutter': noiseHit(0.05, 0.3, 4200, 'highpass'); setTimeout(() => noiseHit(0.06, 0.22, 3000, 'highpass'), 90); break;
      case 'rewind': tone(300, 'sawtooth', 0.5, 0.05, 0, 1400); noiseHit(0.5, 0.12, 1800, 'bandpass'); break;
      case 'thunder': if (v > 0.7) { noiseHit(0.18, 0.5 * v, 2600); noiseHit(0.5, 0.45 * v, 900); } noiseHit(2.8, 0.55 * v, 110 + 130 * v); for (let i = 1; i < 5; i++) setTimeout(() => noiseHit(1.3 + Math.random() * 1.6, (0.4 - i * 0.06) * v * (0.6 + Math.random() * 0.6), 80 + Math.random() * 110), i * 420 + Math.random() * 380); break;
      case 'hey': { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime, p = 170 + Math.random() * 130; o.type = 'sawtooth'; o.frequency.setValueAtTime(p, t); o.frequency.linearRampToValueAtTime(p * 1.35, t + 0.09); o.frequency.linearRampToValueAtTime(p * 0.9, t + 0.3); f.type = 'bandpass'; f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(1300, t + 0.14); f.Q.value = 3; env(g, t, 0.03, 0.28, 0.22 * v); o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + 0.4); break; }
      case 'flap': for (let i = 0; i < 7; i++) setTimeout(() => noiseHit(0.06, 0.09 * v, 900, 'bandpass'), i * 70 + Math.random() * 40); break;
      case 'tick': noiseHit(0.07, 0.16, 1500, 'bandpass'); break;
      case 'trap': tone(1800, 'sine', 0.08, 0.12); tone(2400, 'sine', 0.1, 0.1, 0.07); break;
    }
  }

  // tiny synthwave radio: Am - F - C - G at 100bpm
  function buildMusic() {
    const out = ctx.createGain(); out.gain.value = 0; out.connect(master);
    const bpm = 100, step = 60 / bpm / 4;
    const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    let next = 0, n = 0, on = false, hot = 0, quiet = false;
    // 追捕配乐：140 拍，连续低音 + 军鼓，星级越高层次越多；被跟丢时抽掉鼓只留心跳
    const HOT = [[45, 48, 52], [45, 48, 53], [43, 47, 50], [44, 47, 52]];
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
      heat(h, q) { if (!!h !== !!hot) n = 0; hot = h; quiet = q; },
      tick() {
        if (!on) return;
        while (next < ctx.currentTime + 0.25) {
          if (hot) {
            const st = 60 / (132 + hot * 5) / 4, k = n % 16, c = HOT[Math.floor(n / 16) % 4], root = mtof(c[0] - 12);
            if (quiet) { if (k === 0 || k === 3) drum(next, 'k'); if (k === 8) note(root * 2, 'sawtooth', next, st * 7, 0.05, 700); }
            else {
              if (k % 4 === 0 || (hot >= 4 && k === 14)) drum(next, 'k');
              if (k === 4 || k === 12 || (hot >= 3 && (k === 7 || k === 15))) drum(next, 's');
              if (hot >= 3 || k % 2) drum(next, 'h');
              note(k % 8 === 6 ? root * 1.5 : root, 'sawtooth', next, st * 0.85, 0.15, 420 + hot * 170);
              if (hot >= 2 && k % 4 === 2) note(mtof(c[(n >> 2) % 3] + 24), 'square', next, st * 1.4, 0.035, 2600);
              if (hot >= 4 && k === 0) c.forEach((m) => note(mtof(m + 12), 'sawtooth', next, st * 3, 0.045, 2200));
            }
            next += st; n++; continue;
          }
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
