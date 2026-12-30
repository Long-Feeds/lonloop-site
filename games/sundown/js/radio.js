// 落日狂飙 — 警用频道：把一条消息拼成几段英语播报，再像对讲机那样放出来
import { LINES, PLACES } from './radiodata.js?v=a8cd0715';

// 同一个意思有几种说法（hit1 hit2 hit3…），随机挑，不和上次重样
const alt = {}, lastPick = {};
for (const id of Object.keys(LINES)) { const m = /^([a-z]+(?:\d(?=[a-z]))?)(\d|[a-z])$/.exec(id); if (m && !/^(dir|kmh|car)/.test(id)) (alt[m[1]] = alt[m[1]] || []).push(id); }
export function compose(seq) {
  return seq.filter(Boolean).map((k) => {
    if (LINES[k] || k.startsWith('p:')) return k;
    const a = (alt[k] || []).filter((x, i, all) => all.length < 2 || x !== lastPick[k]); if (!a.length) return '';
    return (lastPick[k] = a[(Math.random() * a.length) | 0]);
  }).filter((k) => k && (!k.startsWith('p:') || PLACES[k.slice(2)]));
}
const text = (id) => (id.startsWith('p:') ? `on ${PLACES[id.slice(2)]}.` : LINES[id][1]);
// 字幕跟着语音一句一句出：没说完的半句和后面的地名并成一句，同一个人的短句并到一行。返回 [{ i: 从第几段开始, en }]
export function captions(seq) {
  const out = []; let v = '';
  seq.forEach((id, i) => {
    const w = id.startsWith('p:') ? 'd' : LINES[id][0], t = text(id), c = out[out.length - 1];
    if (c && !/[.!?]$/.test(c.en)) c.en += (c.en.startsWith('Suspect vehicle') || c.en.startsWith('Roadblock') ? ', ' : ' ') + t;
    else if (c && v === w && c.en.length + t.length < 44) c.en += ' ' + t;
    else out.push({ i, en: t });
    v = w;
  });
  for (const c of out) if (!/[.!?]$/.test(c.en)) c.en += '.';
  return out;
}

export function createVoice(ctx, duck, noise, mapId) {
  const packs = {}, clips = {}, bus = ctx.createGain(); bus.gain.value = 0.95; bus.connect(ctx.destination);
  // 通话时的底噪：松开按键就没了
  const bed = ctx.createGain(), bf = ctx.createBiquadFilter(), bn = noise(); bed.gain.value = 0; bf.type = 'bandpass'; bf.frequency.value = 1900; bf.Q.value = 0.6; bn.connect(bf); bf.connect(bed); bed.connect(bus); bn.start();
  const url = (n) => new URL('../sounds/radio-' + n + '.bin' + new URL(import.meta.url).search, import.meta.url);
  function load(n) {
    if (!n || packs[n]) return; packs[n] = { idx: {} };
    fetch(url(n)).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then((b) => { const h = new DataView(b).getUint32(0, true); packs[n] = { idx: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, h))), buf: b, at: 4 + h }; })
      .catch(() => setTimeout(() => { delete packs[n]; }, 15000));
  }
  // 解码后量出头尾的空白，拼接时跳过，句子才连得上
  function clip(id) {
    if (clips[id]) return clips[id];
    const p = Object.values(packs).find((q) => q.idx[id]); if (!p) return null;
    const [o, n] = p.idx[id], raw = p.buf.slice(p.at + o, p.at + o + n);
    return (clips[id] = new Promise((ok, no) => { const r = ctx.decodeAudioData(raw, ok, no); if (r && r.catch) r.catch(no); }).then((b) => {
      const d = b.getChannelData(0); let i = 0, j = d.length - 1; while (i < j && Math.abs(d[i]) < 0.02) i++; while (j > i && Math.abs(d[j]) < 0.02) j--;
      return { b, from: Math.max(0, i / b.sampleRate - 0.015), len: (j - i) / b.sampleRate + 0.05 };
    }).catch(() => null));
  }
  let live = [], until = 0, job = 0, keep = false;
  const V = {
    spoken: [], has: (id) => Object.values(packs).some((p) => p.idx[id]), get busy() { return ctx.state === 'running' && ctx.currentTime < until; }, get loaded() { return Object.keys(packs).filter((n) => packs[n].buf); },
    // cue(i)：念到第 i 段时叫一声，给字幕对时间
    speak(seq, end, cue) {
      if (ctx.state !== 'running') return 0;
      if (!seq.length || seq.some((id) => !Object.values(packs).some((p) => p.idx[id]))) { load('base'); load(mapId()); return 0; }
      const my = ++job; stop(); keep = !!end;
      // mp3 是 24 kbps，字节数就能估出时长，不用等解码
      const est = seq.reduce((s, id) => s + Object.values(packs).find((p) => p.idx[id]).idx[id][1] / 3000 + 0.02, 0.5); until = ctx.currentTime + est;
      Promise.all(seq.map(clip)).then((cs) => {
        if (my !== job) return;
        let t = ctx.currentTime + 0.12, v = ''; const t0 = t; click(t - 0.07);
        cs.forEach((c, i) => {
          if (!c) return; const w = seq[i].startsWith('p:') ? 'd' : LINES[seq[i]][0];
          if (v && v !== w) { squelch(t); t += 0.3; click(t - 0.06); } else if (v) t += /[.!?]$/.test(text(seq[i - 1])) ? 0.13 : 0.03;
          v = w; setTimeout(() => { if (my === job) cue(i); }, (t - ctx.currentTime) * 1000); const s = ctx.createBufferSource(); s.buffer = c.b; s.connect(bus); s.start(t, c.from, c.len); live.push(s); t += c.len;
        });
        squelch(t); until = t + 0.2;
        bed.gain.setTargetAtTime(0.012, t0 - 0.05, 0.02); bed.gain.setTargetAtTime(0, t, 0.03);
        duck.gain.setTargetAtTime(0.5, t0 - 0.1, 0.08); duck.gain.setTargetAtTime(1, t + 0.1, 0.25);
      });
      V.spoken.push(seq.join('+')); if (V.spoken.length > 60) V.spoken.shift();
      return est;
    },
    tick(paused) {
      // 语音包等开车几秒后再下，不和进场的声浪抢网速
      if (!paused && !packs.base && ctx.currentTime > 4) { load('base'); load(mapId()); }
      if (paused && !keep && V.busy) { job++; stop(); until = 0; }
    },
  };
  function stop() { for (const s of live) { try { s.stop(); } catch (_) { /* 已经放完 */ } } live = []; const t = ctx.currentTime; for (const [g, v] of [[bed, 0], [duck, 1]]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v, t, 0.05); } }
  function burst(t, dur, vol, freq) { const s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + 0.02); live.push(s); }
  const click = (t) => burst(Math.max(ctx.currentTime, t), 0.035, 0.3, 2600), squelch = (t) => burst(t + 0.02, 0.15, 0.22, 2000);
  return V;
}
