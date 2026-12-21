/* 锈火突击 RUSTFIRE — an original pixel run-and-gun for lonloop.com/games.
 * Everything (sprites, level, sound, music) is drawn / synthesised in code here.
 * Internal resolution 384x216, fixed 60 Hz simulation, CSS-scaled pixelated canvas. */
(() => {
'use strict';

const W = 384, H = 216, SC = 2, GRAV = 0.22, GROUND = 184;
const canvas = document.getElementById('screen');
let ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

/* ------------------------------------------------------------------ utils */
const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function hash(n) { n |= 0; n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function lerpColor(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' + Math.round(A[1] + (B[1] - A[1]) * t) + ',' + Math.round(A[2] + (B[2] - A[2]) * t) + ')';
}
function R(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
// Filled circle at half-unit (= one device pixel) precision, using the current fillStyle.
function discF(cx, cy, r) {
  cx = Math.round(cx * 2) / 2; cy = Math.round(cy * 2) / 2; r = Math.max(0, Math.round(r * 2) / 2);
  const st = r > 6 ? 1 : 0.5;   // big explosion blobs don't need device-pixel rows
  for (let dy = -r; dy <= r; dy += st) { const w = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)) * 2 + 0.5) / 2; ctx.fillRect(cx - w, cy + dy, w * 2 + 0.5, st); }
}
function disc(cx, cy, r, c) { ctx.fillStyle = c; discF(cx, cy, r); }

/* --------------------------------------------------------- 3x5 bitmap font */
const GL = {
  A:[2,5,7,5,5],B:[6,5,6,5,6],C:[3,4,4,4,3],D:[6,5,5,5,6],E:[7,4,6,4,7],F:[7,4,6,4,4],G:[3,4,5,5,3],H:[5,5,7,5,5],
  I:[7,2,2,2,7],J:[1,1,1,5,2],K:[5,5,6,5,5],L:[4,4,4,4,7],M:[5,7,7,5,5],N:[6,5,5,5,5],O:[2,5,5,5,2],P:[6,5,6,4,4],
  Q:[2,5,5,6,3],R:[6,5,6,5,5],S:[3,4,2,1,6],T:[7,2,2,2,2],U:[5,5,5,5,7],V:[5,5,5,5,2],W:[5,5,7,7,5],X:[5,5,2,5,5],
  Y:[5,5,2,2,2],Z:[7,1,2,4,7],'0':[7,5,5,5,7],'1':[2,6,2,2,7],'2':[6,1,2,4,7],'3':[6,1,2,1,6],'4':[5,5,7,1,1],
  '5':[7,4,6,1,6],'6':[3,4,6,5,2],'7':[7,1,2,2,2],'8':[2,5,2,5,2],'9':[2,5,3,1,6],':':[0,2,0,2,0],'-':[0,0,7,0,0],
  '!':[2,2,2,0,2],'.':[0,0,0,0,2],'/':[1,1,2,4,4],'+':[0,2,7,2,0],'>':[4,2,1,2,4],'<':[1,2,4,2,1],'x':[0,5,2,5,0]
};
function text(s, x, y, col, sc = 1) {
  ctx.fillStyle = col; let cx = Math.round(x); y = Math.round(y);
  for (const ch of String(s)) {
    const g = GL[ch] || GL[ch.toUpperCase()];
    if (g) for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r] & (4 >> c)) ctx.fillRect(cx + c * sc, y + r * sc, sc, sc);
    cx += 4 * sc;
  }
}
const textW = (s, sc = 1) => String(s).length * 4 * sc - sc;
function textS(s, x, y, col, sc = 1) { text(s, x + sc, y + sc, '#120a14', sc); text(s, x, y, col, sc); }
function textC(s, y, col, sc = 1) { textS(s, Math.round((W - textW(s, sc)) / 2), y, col, sc); }

/* ------------------------------------------------------------------ audio */
const Snd = (() => {
  let ac = null, master, sfxG, musG, noiseBuf, muted = localStorage.getItem('rustfire.mute') === '1';
  let song = null, step = 0, nextT = 0;
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ac.destination);
    sfxG = ac.createGain(); sfxG.gain.value = 0.9; sfxG.connect(master);
    musG = ac.createGain(); musG.gain.value = 0.32; musG.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function tone(f, dur, type = 'square', vol = 0.1, f2 = null, when = 0, dest = null) {
    if (!ac) return; const t = ac.currentTime + when;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || sfxG); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.2, freq = 2000, f2 = null, type = 'lowpass') {
    if (!ac) return; const t = ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(freq, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(sfxG); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  // Original tunes: [lead, bass] as semitone offsets from A2 (45); 0 = rest. 16 steps per bar.
  const A = 0, n = (s) => s;
  const SONGS = {
    field: { bpm: 148, lead: [
      24,0,27,0, 31,0,29,27, 24,0,0,22, 24,0,0,0,
      20,0,24,0, 27,0,26,24, 22,0,0,20, 22,0,24,0,
      22,0,26,0, 29,0,27,26, 24,0,0,22, 26,0,29,0,
      31,0,0,29, 27,0,26,0, 24,0,22,0, 24,0,0,0 ],
      bass: [12,0,12,24, 12,0,12,24, 12,0,12,24, 12,0,19,24,
             8,0,8,20, 8,0,8,20, 8,0,8,20, 8,0,15,20,
             10,0,10,22, 10,0,10,22, 10,0,10,22, 10,0,17,22,
             7,0,7,19, 7,0,7,19, 11,0,11,23, 11,0,14,23] },
    boss: { bpm: 168, lead: [
      24,25,24,0, 31,0,30,0, 24,25,24,0, 34,0,31,0,
      24,25,24,0, 31,0,30,0, 27,0,26,0, 25,0,0,0 ],
      bass: [12,12,24,12, 12,12,24,12, 12,12,24,12, 13,13,25,13,
             12,12,24,12, 12,12,24,12, 10,10,22,10, 13,13,25,13] }
  };
  const midi = (s) => 110 * Math.pow(2, s / 12);
  function playStep() {
    const t = nextT, L = song.lead.length, i = step % L, j = step % song.bass.length;
    const st = 60 / song.bpm / 4;
    const ln = song.lead[i], bn = song.bass[j];
    if (ln) note(midi(ln), st * 1.7, 'square', 0.07, t);
    if (bn) note(midi(bn - 12), st * 0.9, 'triangle', 0.22, t);
    if (step % 4 === 0) kick(t); if (step % 8 === 4) hat(t, 0.06); else if (step % 2 === 0) hat(t, 0.02);
  }
  function note(f, dur, type, vol, t) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(musG); o.start(t); o.stop(t + dur + 0.02);
  }
  function kick(t) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14); o.connect(g); g.connect(musG); o.start(t); o.stop(t + 0.16); }
  function hat(t, v) { const s = ac.createBufferSource(); s.buffer = noiseBuf; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = ac.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04); s.connect(f); f.connect(g); g.connect(musG); s.start(t, Math.random()); s.stop(t + 0.05); }
  return {
    init,
    get muted() { return muted; },
    toggleMute() { muted = !muted; localStorage.setItem('rustfire.mute', muted ? '1' : '0'); if (master) master.gain.value = muted ? 0 : 0.6; return muted; },
    music(name) { if (!ac) return; song = name ? SONGS[name] : null; step = 0; nextT = ac.currentTime + 0.08; },
    tick() { if (!ac || !song || ac.state !== 'running') return; const st = 60 / song.bpm / 4;
      if (nextT < ac.currentTime - 0.3) nextT = ac.currentTime + 0.02;
      while (nextT < ac.currentTime + 0.12) { playStep(); nextT += st; step++; } },
    shot() { tone(1100, 0.05, 'square', 0.05, 380); },
    hmg() { noise(0.05, 0.12, 3500, 900, 'bandpass'); tone(520, 0.04, 'square', 0.03, 200); },
    scatter() { noise(0.18, 0.3, 1800, 300); },
    rocket() { tone(180, 0.18, 'sawtooth', 0.06, 640); noise(0.15, 0.06, 1200); },
    eshot() { tone(620, 0.06, 'square', 0.025, 260); },
    jump() { tone(330, 0.09, 'square', 0.05, 660); },
    throw() { tone(400, 0.1, 'triangle', 0.08, 200); },
    hit() { tone(240, 0.03, 'square', 0.03, 120); },
    clank() { tone(1800, 0.04, 'square', 0.03, 1200); },
    boom(big) { noise(big ? 0.9 : 0.45, big ? 0.55 : 0.38, big ? 900 : 1400, 60); tone(big ? 90 : 120, big ? 0.6 : 0.3, 'sine', 0.35, 30); },
    pickup() { [0, 4, 7, 12].forEach((s, i) => tone(523 * Math.pow(2, s / 12), 0.09, 'square', 0.05, null, i * 0.05)); },
    rescue() { [7, 12, 16].forEach((s, i) => tone(392 * Math.pow(2, s / 12), 0.12, 'triangle', 0.12, null, i * 0.07)); },
    die() { tone(520, 0.7, 'sawtooth', 0.1, 50); noise(0.4, 0.2, 1200, 100); },
    alarm() { for (let i = 0; i < 4; i++) tone(880, 0.18, 'square', 0.05, 440, i * 0.36); },
  };
})();

/* ------------------------------------------------------------------ input */
const keyMap = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyJ: 'fire', KeyZ: 'fire', KeyK: 'jump', KeyX: 'jump', Space: 'jump', KeyL: 'bomb', KeyC: 'bomb'
};
const keyState = {}, touchState = {}, input = {}, prevIn = {};
const ACTS = ['left', 'right', 'up', 'down', 'fire', 'jump', 'bomb'];
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') { togglePause(); e.preventDefault(); return; }
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (e.code === 'Enter') { if (state === 'title') startGame(); else if (state === 'paused') togglePause(); return; }
  const a = keyMap[e.code];
  if (a) { keyState[a] = 1; if (state === 'play') e.preventDefault(); Snd.init(); }
});
window.addEventListener('keyup', (e) => { const a = keyMap[e.code]; if (a) keyState[a] = 0; });
window.addEventListener('blur', () => { for (const k in keyState) keyState[k] = 0; });
function readInput() {
  for (const a of ACTS) { prevIn[a] = input[a] || 0; input[a] = (keyState[a] || touchState[a]) ? 1 : 0; }
}
const tapped = (a) => input[a] && !prevIn[a];

/* ------------------------------------------------------------------ level */
const LEVEL_W = 6284;
const solids = [], plats = [];
function seg(x1, x2, y) { solids.push({ x: x1, y, w: x2 - x1, h: H + 80 - y, kind: 'ground' }); }
function block(x, y, w, h) { solids.push({ x, y, w, h, kind: 'block' }); }
function plat(x, y, w) { plats.push({ x, y, w }); }
seg(0, 640, 184); seg(640, 980, 170); seg(980, 1460, 184); seg(1460, 1720, 172); seg(1720, 2060, 158);
seg(2060, 2900, 184); seg(2900, 3300, 178); seg(3300, 3700, 184); seg(3700, 3960, 166); seg(3960, 4400, 184);
seg(4400, 5000, 184); seg(5000, 5260, 170); seg(5260, LEVEL_W + 100, 184);
block(420, 160, 44, 24); block(1240, 164, 36, 20); block(2240, 166, 30, 18); block(4620, 160, 48, 24); block(5560, 164, 40, 20);
plat(880, 126, 84); plat(1560, 128, 70); plat(2120, 128, 68); plat(2280, 112, 64); plat(3320, 140, 80); plat(3450, 118, 80);
plat(3580, 140, 80); plat(4120, 118, 100); plat(4840, 132, 80); plat(5420, 124, 80); plat(5530, 106, 60);

function groundTop(x) {
  let best = 999;
  for (const s of solids) if (x >= s.x && x < s.x + s.w && s.y < best) best = s.y;
  return best === 999 ? GROUND : best;
}
function platTop(x, preferY) { // highest platform at x (used for turret placement)
  for (const p of plats) if (x >= p.x && x < p.x + p.w && (!preferY || p.y === preferY)) return p.y;
  return groundTop(x);
}

const ZONES = [
  { x: 0,    sky: ['#2b1c3d', '#7a3b52', '#e98a4f'], far: '#5a2e3e', mid: '#3a2030', ground: '#6e4128', top: '#c27a43', speck: '#4e2c1b', kind: 0 },
  { x: 2950, sky: ['#3a1726', '#a8452f', '#f5b155'], far: '#82402c', mid: '#5a2a1f', ground: '#7f3524', top: '#d9683c', speck: '#5a2518', kind: 1 },
  { x: 4400, sky: ['#0d1720', '#1f3a46', '#55806f'], far: '#1d3038', mid: '#12202a', ground: '#3a4352', top: '#7d8ea3', speck: '#262c37', kind: 2 },
];
const zoneAt = (x) => { let z = ZONES[0]; for (const zz of ZONES) if (x >= zz.x) z = zz; return z; };

// Triggered spawns. x = world x that, once within the camera's right edge + margin, spawns the entry.
const SPAWNS = [];
const S = (x, t, o = {}) => SPAWNS.push(Object.assign({ x, t }, o));
S(430, 'walker'); S(470, 'walker', { delay: 40 }); S(600, 'walker', { left: true });
S(760, 'drone'); S(820, 'drone', { delay: 50 }); S(900, 'turret', { px: 915, py: 126 });
S(1080, 'walker'); S(1120, 'walker', { delay: 30 }); S(1160, 'hopper'); S(1300, 'walker'); S(1340, 'hopper', { delay: 20 });
S(1500, 'shield'); S(1540, 'walker', { delay: 40 }); S(1580, 'turret', { px: 1585, py: 128 });
S(1760, 'drone'); S(1800, 'drone', { delay: 30 }); S(1840, 'drone', { delay: 60 }); S(1900, 'walker', { left: true });
S(2130, 'turret', { px: 2140, py: 128 }); S(2290, 'turret', { px: 2300, py: 112 }); S(2200, 'walker'); S(2330, 'walker', { delay: 30 });
S(2400, 'hopper'); S(2420, 'hopper', { delay: 25 });
// mid-boss arena 2500..2884
S(3000, 'walker'); S(3060, 'hopper'); S(3100, 'hopper', { delay: 20 }); S(3140, 'hopper', { delay: 40 });
S(3330, 'walker', { py: 140, px: 3350 }); S(3470, 'walker', { py: 118, px: 3480 }); S(3600, 'walker', { py: 140, px: 3610 });
S(3520, 'shield'); S(3640, 'shield', { delay: 60 }); S(3720, 'drone'); S(3760, 'drone', { delay: 25 }); S(3800, 'drone', { delay: 50 }); S(3840, 'drone', { delay: 75 });
S(4000, 'walker', { left: true }); S(4130, 'turret', { px: 4150, py: 118 }); S(4170, 'turret', { px: 4195, py: 118 }); S(4260, 'walker'); S(4300, 'walker', { delay: 30 });
S(4480, 'walker'); S(4520, 'shield'); S(4560, 'walker', { delay: 40 }); S(4800, 'drone'); S(4840, 'turret', { px: 4860, py: 132 }); S(4880, 'drone', { delay: 30 });
S(5100, 'hopper'); S(5130, 'hopper', { delay: 20 }); S(5180, 'walker'); S(5230, 'walker', { left: true }); S(5300, 'shield');
S(5430, 'turret', { px: 5445, py: 124 }); S(5540, 'turret', { px: 5550, py: 106 }); S(5600, 'walker'); S(5700, 'drone'); S(5740, 'drone', { delay: 30 });
S(5780, 'walker'); S(5820, 'shield', { delay: 40 });
SPAWNS.sort((a, b) => a.x - b.x);

const LOCKS = [{ x: 2500, boss: 'tank' }, { x: LEVEL_W - W, boss: 'boss' }];
const CAGES = [{ x: 690, item: 'H' }, { x: 1830, item: 'B' }, { x: 3020, item: 'S' }, { x: 3900, item: 'R' }, { x: 5080, item: 'B' }, { x: 5720, item: 'H' }];
const PROPS = [
  ['crate', 520], ['barrel', 560], ['barrel', 576], ['crate', 1060], ['barrel', 1380], ['barrel', 1396], ['crate', 1412],
  ['crate', 2010], ['barrel', 2460], ['crate', 3240], ['barrel', 3680], ['barrel', 3694], ['crate', 4060], ['barrel', 4480],
  ['crate', 4720], ['barrel', 4960], ['barrel', 5340], ['crate', 5380], ['barrel', 5850], ['crate', 5870]
];

/* ------------------------------------------------------------------ palette */
const C = {
  suit: '#3fb6a8', suitDk: '#24786f', suitHi: '#86e6d8', pants: '#2d3e5c', boot: '#3b2a20', skin: '#f1c39a', hair: '#3a2622',
  band: '#262222', lens: '#ffd84a', scarf: '#ff7a33', scarfDk: '#c4521c', gun: '#59606b', gunHi: '#a6afba', pack: '#8a5a34',
  st: '#7f82b8', stDk: '#4a4c78', stHi: '#b8bbe6', eye: '#ff4d5e', joint: '#2b2c45', haz: '#f0b429', hazDk: '#2a2a2a',
  npc: '#ffd23f', npcDk: '#c48f0e', visor: '#4fc3ff',
  skinDk: '#d4936c', hairHi: '#6b4a3c', glove: '#4a3426', pantsDk: '#1f2b42', pantsHi: '#46608c', bootHi: '#5e4434',
  belt: '#5b3a22', buckle: '#e0b24a', packDk: '#5e3b20', packHi: '#b9824e', metal: '#c9d0d8'
};
const WEAPONS = {
  P: { name: 'RIVET', cd: 10, ammo: Infinity },
  H: { name: 'HEAVY', cd: 4, ammo: 160 },
  S: { name: 'SCATTER', cd: 24, ammo: 24 },
  R: { name: 'ROCKET', cd: 18, ammo: 30 },
};
const ITEM_COL = { H: '#ff9a4a', S: '#ff6b6b', R: '#7ee06a', B: '#ffd84a', G: '#c9d2dc' };

/* ------------------------------------------------------------------ state */
let state = 'title', frame = 0, camX = 0, lockIdx = 0, locked = false, spawnIdx = 0;
let player, bullets, ebullets, enemies, parts, items, npcs, props, grenades, floats, pending, cages;
let score = 0, lives = 2, best = +localStorage.getItem('rustfire.best') || 0, kills = 0, rescued = 0, continues = 0, playFrames = 0;
let hitstop = 0, shakeT = 0, shakeM = 0, flashT = 0, banner = null, goArrow = 0, clearTimer = 0, bossRef = null, warnT = 0;

function newPlayer() {
  return { x: 40, y: 120, w: 10, h: 22, vx: 0, vy: 0, face: 1, onGround: false, crouch: false, weapon: 'P', ammo: Infinity,
    bombs: 10, fireCd: 0, inv: 0, dead: false, deadT: 0, anim: 0, dropT: 0, aim: 'f', muzzle: 0 };
}
function resetLevel() {
  player = newPlayer(); bullets = []; ebullets = []; enemies = []; parts = []; items = []; npcs = []; grenades = []; floats = []; pending = [];
  props = PROPS.map(([t, x]) => ({ t, x, y: groundTop(x) - (t === 'crate' ? 14 : 16), w: t === 'crate' ? 14 : 11, h: t === 'crate' ? 14 : 16, hp: t === 'crate' ? 3 : 2 }));
  cages = CAGES.map((c, i) => ({ t: 'cage', x: c.x, y: groundTop(c.x) - 20, w: 16, h: 20, hp: 2, item: c.item, id: i }));
  camX = 0; lockIdx = 0; locked = false; spawnIdx = 0; score = 0; lives = 2; kills = 0; rescued = 0; continues = 0; playFrames = 0;
  shakeT = 0; flashT = 0; banner = { txt: 'MISSION START', t: 150, col: '#ffd84a' }; goArrow = 0; clearTimer = 0; bossRef = null; warnT = 0;
}

/* ------------------------------------------------------------ physics */
function moveBody(e, drop) {
  e.vy = Math.min(e.vy + (e.grav ?? GRAV), 6);
  e.x += e.vx; e.hitWall = 0;
  for (const s of solids) if (overlap(e, s)) {
    // small ledges (<=4px) are climbed automatically
    if (e.onGround && e.y + e.h - s.y <= 4) { e.y = s.y - e.h; continue; }
    if (e.vx > 0) { e.x = s.x - e.w; e.hitWall = 1; } else if (e.vx < 0) { e.x = s.x + s.w; e.hitWall = -1; }
  }
  const prevBottom = e.y + e.h;
  e.y += e.vy; e.onGround = false;
  for (const s of solids) if (overlap(e, s)) {
    if (e.vy > 0) { e.y = s.y - e.h; e.onGround = true; } else if (e.vy < 0) e.y = s.y + s.h;
    e.vy = 0;
  }
  if (e.vy >= 0 && !drop) for (const p of plats) {
    if (e.x + e.w > p.x && e.x < p.x + p.w && prevBottom <= p.y + 0.5 && e.y + e.h >= p.y) { e.y = p.y - e.h; e.vy = 0; e.onGround = true; e.onPlat = true; }
  }
}
const pointInSolid = (x, y) => solids.some((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
const onScreen = (e, m = 0) => e.x + e.w > camX - m && e.x < camX + W + m;

/* ------------------------------------------------------------ effects */
function shake(t, m) { shakeT = Math.max(shakeT, t); shakeM = Math.max(shakeM, m); }
function part(o) { if (parts.length < 700 || o.k === 'chunk') parts.push(Object.assign({ vx: 0, vy: 0, g: 0, life: 20, max: 20, size: 1, col: '#fff', k: 'p' }, o)); }
function sparks(x, y, n, col = '#ffe08a') { for (let i = 0; i < n; i++) part({ x, y, vx: rand(-1.6, 1.6), vy: rand(-1.8, 0.6), g: 0.08, life: irand(8, 16), col }); }
function boomFx(x, y, r) {
  const n = Math.round(r * 0.9);
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(0.2, r / 14);
    part({ x: x + rand(-r, r) * 0.3, y: y + rand(-r, r) * 0.3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.3, life: irand(18, 34), max: 34, size: rand(r * 0.18, r * 0.42), k: 'fire' });
  }
  for (let i = 0; i < n / 2; i++) part({ x, y, vx: rand(-2.5, 2.5), vy: rand(-3.5, -0.5), g: 0.15, life: irand(20, 40), col: pick(['#3a2a22', '#6b6f7e', '#ffb347']), size: 1 });
}
function explode(x, y, r, dmg, hurtPlayer, big = false) {
  boomFx(x, y, r); Snd.boom(big); shake(big ? 22 : 10, big ? 4 : 2); if (big) flashT = 6;
  const zone = { x: x - r, y: y - r, w: r * 2, h: r * 2 };
  for (const e of enemies) if (!e.dead && overlap(zone, e)) damageEnemy(e, dmg, 'blast');
  for (const p of props) if (!p.dead && overlap(zone, p)) damageProp(p, dmg);
  for (const c of cages) if (!c.dead && overlap(zone, c)) damageProp(c, dmg);
  if (hurtPlayer && !player.dead && overlap(zone, hitbox(player))) killPlayer();
}
function addScore(n, x, y) { score += n; if (x !== undefined) floats.push({ x, y, txt: String(n), t: 50 }); }

/* ------------------------------------------------------------ player */
const hitbox = (p) => ({ x: p.x + 2, y: p.y + 3, w: p.w - 4, h: p.h - 3 });
function killPlayer() {
  const p = player; if (p.dead || p.inv > 0 || state !== 'play') return;
  p.dead = true; p.deadT = 120; Snd.die(); shake(14, 3); hitstop = 6;
  if (p.crouch) { p.y -= 22 - p.h; p.h = 22; p.crouch = false; }
  p.vx = -p.face * 1.4; p.vy = -3.3; p.rot = 0; p.onGround = false; p.muzzle = 0;
  for (let i = 0; i < 14; i++) part({ x: p.x + 5, y: p.y + 10, vx: rand(-2, 2), vy: rand(-3, -0.5), g: 0.14, life: irand(25, 40), col: pick(['#fff3b0', '#ffffff', C.scarf]), size: 1 });
}
function respawn() {
  const p = player; const np = newPlayer();
  np.x = camX + 40; np.y = 10; np.inv = 150; np.bombs = Math.max(10, p.bombs); np.face = 1;
  player = np; ebullets.length = 0;
}
function updatePlayer() {
  const p = player;
  if (p.dead) {
    moveBody(p); if (p.onGround) p.vx *= 0.75;
    p.x = clamp(p.x, camX + 2, camX + W - p.w - 2);
    p.rot = p.onGround ? p.rot + (-Math.PI / 2 - p.rot) * 0.35 : Math.max(-Math.PI / 2, p.rot - 0.09);
    if (--p.deadT <= 0) { if (lives > 0) { lives--; respawn(); } else gameOver(); }
    return;
  }
  if (p.inv > 0) p.inv--;
  if (p.dropT > 0) p.dropT--;
  const L = input.left, Rr = input.right;
  const wantCrouch = input.down && p.onGround;
  const nh = wantCrouch ? 14 : 22;
  if (nh !== p.h) { p.y += p.h - nh; p.h = nh; }
  p.crouch = wantCrouch;
  const speed = p.crouch ? 0.55 : 1.45;
  p.vx = (Rr - L) * speed;
  if (Rr && !L) p.face = 1; else if (L && !Rr) p.face = -1;
  if (tapped('jump') && p.onGround) {
    if (input.down && p.onPlat) { p.dropT = 14; p.y += 2; }
    else { p.vy = -4.65; Snd.jump(); if (p.crouch) { p.y -= 8; p.h = 22; p.crouch = false; } }
  }
  if (!input.jump && p.vy < -2.2) p.vy = -2.2;
  p.onPlat = false;
  moveBody(p, p.dropT > 0);
  const minX = camX + 2, maxX = camX + W - p.w - 2;
  if (p.x < minX) p.x = minX; if (p.x > maxX) p.x = maxX;
  if (p.y > H + 30) { p.inv = 0; killPlayer(); return; }
  p.aim = input.up ? 'u' : (input.down && !p.onGround ? 'd' : 'f');
  if (p.fireCd > 0) p.fireCd--;
  if (input.fire && p.fireCd <= 0) fire(p);
  if (p.muzzle > 0) p.muzzle--;
  if (tapped('bomb') && p.bombs > 0) {
    p.bombs--; Snd.throw();
    grenades.push({ x: p.x + p.w / 2, y: p.y + 4, w: 4, h: 4, vx: p.face * 2.1 + p.vx * 0.4, vy: p.aim === 'u' ? -4.2 : -3, bounces: 0, t: 0, spin: 0 });
  }
  if (p.onGround && Math.abs(p.vx) > 0.1) p.anim += Math.abs(p.vx) * 0.16; else if (p.onGround) p.anim = 0;
}
function muzzlePos(p) {
  if (p.aim === 'u') return [p.x + p.w / 2 + p.face * 5, p.y - 6, 0, -1];
  if (p.aim === 'd') return [p.x + p.w / 2, p.y + p.h + 2, 0, 1];
  return [p.x + p.w / 2 + p.face * 12, p.y + (p.crouch ? 5 : 7), p.face, 0];
}
function fire(p) {
  const wpn = WEAPONS[p.weapon];
  const [ox, oy, dx, dy] = muzzlePos(p);
  const base = Math.atan2(dy, dx);
  p.fireCd = wpn.cd; p.muzzle = 3;
  const B = (ang, sp, dmg, k, life = 90) => bullets.push({ x: ox, y: oy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, dmg, k, life, horiz: dy === 0, dir: dx });
  if (p.weapon === 'P') { B(base, 5.5, 1, 'rivet'); Snd.shot(); }
  else if (p.weapon === 'H') { B(base + rand(-0.07, 0.07), 6.5, 1, 'hmg'); Snd.hmg(); part({ x: ox - p.face * 10, y: oy, vx: -p.face * rand(0.5, 1.2), vy: rand(-2, -1), g: 0.18, life: 24, col: '#e8c36a', k: 'casing' }); }
  else if (p.weapon === 'S') { for (let i = 0; i < 7; i++) B(base + rand(-0.32, 0.32), rand(4.2, 6), 2, 'pellet', irand(14, 22)); Snd.scatter(); shake(4, 1); }
  else if (p.weapon === 'R') { bullets.push({ x: ox, y: oy, vx: Math.cos(base) * 1.4, vy: Math.sin(base) * 1.4, dmg: 6, k: 'rocket', life: 160, ang: base, horiz: dy === 0, dir: dx }); Snd.rocket(); }
  if (p.weapon !== 'P') { p.ammo--; if (p.ammo <= 0) { p.weapon = 'P'; p.ammo = Infinity; } }
}

/* ------------------------------------------------------------ enemies */
function fireE(x, y, vx, vy, k) { ebullets.push({ x, y, vx, vy, k, life: 420 }); Snd.eshot(); }
function aimAt(sx, sy, sp) {
  const p = player, tx = p.x + p.w / 2, ty = p.y + p.h / 2;
  const a = Math.atan2(ty - sy, tx - sx); return [Math.cos(a) * sp, Math.sin(a) * sp, a];
}
function lobAt(sx, sy, tx, flight = 70, vy = -3.3) { return [(tx - sx) / flight, vy]; }

const ED = {
  walker: { w: 12, h: 20, hp: 3, score: 100,
    init(e) { e.cd = irand(80, 140); e.pref = rand(70, 150); e.st = 'walk'; },
    update(e) {
      const dx = player.x - e.x, dist = Math.abs(dx); e.face = dx < 0 ? -1 : 1;
      if (e.st === 'walk') {
        e.vx = dist > e.pref ? e.face * 0.55 : dist < 46 ? -e.face * 0.45 : 0;
        if (e.hitWall && e.onGround) e.vy = -3.7;
        if (--e.cd <= 0 && onScreen(e, -8) && !player.dead) { e.st = 'aim'; e.t = 26; }
      } else { e.vx = 0; if (--e.t <= 0) { fireE(e.x + e.w / 2 + e.face * 9, e.y + 8, e.face * 2.1, 0, 'bolt'); e.st = 'walk'; e.cd = irand(90, 170); } }
      moveBody(e); e.anim += Math.abs(e.vx) * 0.18;
    } },
  shield: { w: 14, h: 22, hp: 4, score: 300,
    init(e) { e.cd = irand(80, 140); e.sh = 12; },
    update(e) {
      const dx = player.x - e.x, dist = Math.abs(dx); e.face = dx < 0 ? -1 : 1;
      e.vx = dist > 70 ? e.face * 0.32 : 0;
      if (e.hitWall && e.onGround) e.vy = -3.5;
      if (--e.cd <= 0 && onScreen(e, -8) && !player.dead) { fireE(e.x + e.w / 2 + e.face * 10, e.y + 6, e.face * 1.9, 0, 'bolt'); e.cd = irand(110, 180); }
      moveBody(e); e.anim += Math.abs(e.vx) * 0.18;
    } },
  drone: { w: 16, h: 10, hp: 2, score: 200, fly: true,
    init(e) { e.baseY = rand(36, 78); e.t = rand(0, 6); e.cd = irand(40, 80); e.y = e.baseY; },
    update(e) {
      e.t += 0.05;
      const tx = player.x + Math.sin(e.t * 0.7 + e.id) * 46;
      e.x += clamp((tx - e.x) * 0.02, -1.15, 1.15); e.y = e.baseY + Math.sin(e.t * 2) * 7; e.face = player.x < e.x ? -1 : 1;
      if (--e.cd <= 0 && Math.abs(player.x - e.x) < 26 && onScreen(e)) { ebullets.push({ x: e.x + 8, y: e.y + 11, vx: 0, vy: 0.5, k: 'bomb', life: 300 }); e.cd = irand(70, 110); }
    } },
  turret: { w: 16, h: 14, hp: 10, score: 400, fixed: true,
    init(e) { e.cd = irand(60, 100); e.burst = 0; e.ang = Math.PI; },
    update(e) {
      const cx = e.x + 8, cy = e.y + 5; const [, , a] = aimAt(cx, cy, 1);
      e.ang += clamp(((a - e.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.05, 0.05);
      if (!onScreen(e, -4) || player.dead) return;
      if (e.burst > 0) { if (--e.bt <= 0) { fireE(cx + Math.cos(e.ang) * 10, cy + Math.sin(e.ang) * 10, Math.cos(e.ang) * 1.8, Math.sin(e.ang) * 1.8, 'bolt'); e.burst--; e.bt = 9; } }
      else if (--e.cd <= 0) { e.burst = 3; e.bt = 0; e.cd = irand(110, 150); }
    } },
  hopper: { w: 10, h: 10, hp: 2, score: 150, touch: true,
    init(e) { e.t = irand(20, 40); },
    update(e) {
      e.face = player.x < e.x ? -1 : 1;
      if (e.onGround) { e.vx *= 0.75; if (--e.t <= 0) { e.vx = e.face * rand(1.3, 1.9); e.vy = -rand(2.6, 3.6); e.t = irand(28, 46); } }
      moveBody(e);
    },
    onTouch(e) { e.hp = 0; killEnemy(e, true); } },
  tank: { w: 66, h: 40, hp: 80, score: 3000, boss: true, touch: true,
    init(e) { e.x = lockX() + W + 4; e.y = GROUND - 40; e.tx = lockX() + W - 90; e.cd = 90; e.mg = 200; e.mgN = 0; e.face = -1; e.max = e.hp; e.st = 'enter'; },
    update(e) {
      const ph2 = e.hp < e.max / 2; const lx = lockX();
      if (e.st === 'enter') { e.x -= 0.7; e.wheel += 0.7; if (e.x <= e.tx) e.st = 'fight'; return; }
      if (Math.abs(e.x - e.tx) < 2 || --e.retarget <= 0) { e.tx = rand(lx + W * 0.5, lx + W - 72); e.retarget = irand(120, 220); }
      const v = clamp(e.tx - e.x, -0.6, 0.6); e.x += v; e.wheel += v;
      if (--e.cd <= 0) {
        const sx = e.x + 6, sy = e.y + 6; const [vx, vy] = lobAt(sx, sy, player.x + rand(-12, 12), 68);
        ebullets.push({ x: sx, y: sy, vx, vy, k: 'shell', life: 400 }); Snd.rocket(); e.cd = ph2 ? irand(60, 80) : irand(90, 120); e.recoil = 6;
      }
      if (--e.mg <= 0) { if (e.mgN === 0) { e.mgN = ph2 ? 9 : 6; e.mgT = 34; } }
      if (e.mgN > 0) { if (e.mgT > 0) e.mgT--; else { fireE(e.x - 2, GROUND - 20, -2.4, 0, 'bolt'); e.mgN--; e.mgT = 7; if (e.mgN === 0) e.mg = irand(170, 230); } }
      if (e.recoil > 0) e.recoil--;
    } },
  boss: { w: 112, h: 84, hp: 280, score: 10000, boss: true, touch: true,
    init(e) { e.home = lockX() + W - 122; e.x = lockX() + W + 6; e.y = GROUND - 84; e.st = 'enter'; e.timer = 0; e.max = e.hp; e.face = -1; e.spin = 0; e.last = ''; e.walk = 0; },
    update(e) {
      const ph2 = e.hp < e.max / 2, lx = lockX();
      e.spin += e.st === 'drill' ? 0.9 : 0.2;
      const go = (s, t) => { e.st = s; e.timer = t; e.n = 0; };
      switch (e.st) {
        case 'enter': e.x -= 0.6; e.walk += 0.6; if (e.x <= e.home) { e.x = e.home; go('idle', 60); } break;
        case 'idle': if (--e.timer <= 0) {
          let opts = ['mortar', 'barrage', 'drill']; if (ph2) opts.push('drones', 'drill');
          opts = opts.filter((o) => o !== e.last); const n = pick(opts); e.last = n;
          go(n, n === 'drill' ? 50 : 0); if (n === 'drill') e.tele = 50; } break;
        case 'mortar': if (--e.timer <= 0) {
            const [cx, cy] = bossCannon(e); const [vx, vy] = lobAt(cx, cy, player.x + (e.n - 2) * 26, 74, -3.6);
            ebullets.push({ x: cx, y: cy, vx, vy, k: 'shell', life: 400 }); Snd.rocket(); e.n++; e.timer = ph2 ? 10 : 15;
            if (e.n >= (ph2 ? 7 : 5)) go('idle', ph2 ? 40 : 60); } break;
        case 'barrage': if (--e.timer <= 0) {
            const [cx, cy] = bossCannon(e); const [, , a] = aimAt(cx, cy, 1); const k = ph2 ? 5 : 3;
            for (let i = 0; i < k; i++) { const aa = a + (i - (k - 1) / 2) * 0.22; fireE(cx, cy, Math.cos(aa) * 1.7, Math.sin(aa) * 1.7, 'orb'); }
            e.n++; e.timer = 26; if (e.n >= (ph2 ? 4 : 3)) go('idle', 50); } break;
        case 'drill':
          if (e.tele > 0) { e.tele--; if (e.tele % 6 === 0) sparks(e.x - 18, GROUND - 22, 3); if (e.tele === 0) e.vx = ph2 ? -3.6 : -3.0; break; }
          e.x += e.vx; e.walk += Math.abs(e.vx);
          if (e.vx < 0 && e.x <= lx + 8) { e.x = lx + 8; e.vx = 0; e.timer = 26; shake(12, 3); Snd.boom(false); }
          if (e.vx === 0 && --e.timer <= 0) e.vx = 1.5;
          if (e.vx > 0 && e.x >= e.home) { e.x = e.home; e.vx = 0; go('idle', ph2 ? 40 : 60); }
          break;
        case 'drones': { const have = enemies.filter((d) => d.type === 'drone' && !d.dead).length; for (let i = have; i < 3; i++) spawnEnemy('drone', lx + 80 + i * 110, -20); go('idle', 90); break; }
      }
    } },
};
const lockX = () => LOCKS[Math.min(lockIdx, LOCKS.length - 1)].x;
function bossCannon(e) { return [e.x + 64, e.y - 4]; }
function contactBoxes(e) {
  if (e.type === 'boss') return [{ x: e.x + 8, y: e.y + 4, w: e.w - 16, h: 54 }, { x: e.x - 24, y: GROUND - 30, w: 30, h: 16 }];
  if (e.type === 'tank') return [{ x: e.x + 4, y: e.y + 8, w: e.w - 8, h: e.h - 8 }];
  return [e];
}
let nextId = 1;
function spawnEnemy(type, x, y, opts = {}) {
  const d = ED[type];
  const e = { type, x, y: 0, w: d.w, h: d.h, vx: 0, vy: 0, hp: d.hp, face: -1, flash: 0, anim: 0, wheel: 0, onGround: false, id: nextId++ };
  if (y === undefined) y = (opts.py !== undefined ? opts.py : groundTop(x + d.w / 2)) - d.h;
  e.y = y; d.init(e); enemies.push(e); return e;
}
function damageEnemy(e, dmg, src, b) {
  if (e.dead || e.dying !== undefined || (e.st === 'enter' && ED[e.type].boss)) return false;
  if (e.type === 'shield' && e.sh > 0 && b && b.horiz && b.dir === -e.face) {
    e.sh -= dmg; sparks(e.x + (e.face > 0 ? e.w : 0), b.y, 3, '#fff2a8'); Snd.clank();
    if (e.sh <= 0) { for (let i = 0; i < 8; i++) part({ x: e.x + 7, y: e.y + 10, vx: rand(-1.5, 1.5), vy: rand(-2.5, -0.5), g: 0.15, life: 30, col: pick([C.haz, C.hazDk]), size: 2 }); }
    return true;
  }
  if (e.type === 'shield' && src === 'blast') e.sh = 0;
  e.hp -= dmg; e.flash = ED[e.type].boss ? 0 : 4; Snd.hit();
  if (b && b.horiz && (e.type === 'walker' || e.type === 'shield' || e.type === 'hopper')) e.kb = (e.kb || 0) + b.dir * (e.type === 'hopper' ? 0.9 : 0.5);
  if (e.hp <= 0) killEnemy(e);
  return true;
}
function killEnemy(e, selfDestruct = false) {
  if (e.dead) return; e.dead = true;
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
  if (e.type === 'hopper') { explode(cx, cy, 16, 0, selfDestruct, false); if (selfDestruct) return; }
  else if (e.type === 'tank' || e.type === 'boss') { e.dead = false; e.dying = e.type === 'boss' ? 160 : 90; e.hp = 0; ebullets.length = 0; return; }
  else { boomFx(cx, cy, e.type === 'turret' ? 14 : 9); robotDebris(e); Snd.boom(false); shake(4, 1); hitstop = Math.max(hitstop, 2); }
  kills++; addScore(ED[e.type].score, cx, e.y - 4);
  if (Math.random() < 0.12) dropItem(cx, e.y, 'G');
}
function updateEnemies() {
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.flash > 0) e.flash--;
    if (e.dying !== undefined) {
      e.dying--;
      if (e.dying % 6 === 0) { boomFx(e.x + rand(0, e.w), e.y + rand(0, e.h), rand(8, 16)); Snd.boom(false); shake(8, 2); }
      if (e.dying <= 0) {
        e.dead = true; explode(e.x + e.w / 2, e.y + e.h / 2, e.type === 'boss' ? 60 : 36, 0, false, true);
        kills++; addScore(ED[e.type].score, e.x + e.w / 2 - 10, e.y);
        bossRef = null; Snd.music('field');
        if (e.type === 'boss') { clearTimer = 170; Snd.music(null); banner = { txt: 'MISSION CLEAR', t: 400, col: '#ffd84a' }; }
        else { locked = false; lockIdx++; goArrow = 240; dropItem(e.x + 20, e.y, 'B'); }
      }
      continue;
    }
    ED[e.type].update(e);
    if (e.kb) { const ox = e.x; e.x += e.kb; if (solids.some((s) => overlap(e, s))) e.x = ox; e.kb *= 0.7; if (Math.abs(e.kb) < 0.05) e.kb = 0; }
    if (!ED[e.type].boss && (e.x + e.w < camX - 90 || e.y > H + 40)) { e.dead = true; continue; }
    if (ED[e.type].touch && !player.dead && player.inv <= 0) {
      const hb = hitbox(player);
      if (contactBoxes(e).some((b) => overlap(b, hb))) { if (ED[e.type].onTouch) ED[e.type].onTouch(e); killPlayer(); }
    }
  }
  enemies = enemies.filter((e) => !e.dead);
}

/* ------------------------------------------------------------ props, cages, npcs, items */
function damageProp(p, dmg) {
  if (p.dead) return; p.hp -= dmg; p.flash = 3;
  if (p.hp > 0) return;
  p.dead = true;
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  if (p.t === 'barrel') { addScore(50); explode(cx, cy, 30, 8, false, false); }
  else if (p.t === 'crate') { addScore(50, cx, p.y); for (let i = 0; i < 10; i++) part({ x: cx, y: cy, vx: rand(-2, 2), vy: rand(-3, -1), g: 0.16, life: 34, col: pick(['#9b6a3c', '#6d4622', '#c08a52']), size: 2 }); if (Math.random() < 0.55) dropItem(cx, p.y, Math.random() < 0.25 ? pick(['H', 'S', 'R']) : 'G'); }
  else if (p.t === 'cage') {
    for (let i = 0; i < 12; i++) part({ x: cx, y: cy, vx: rand(-2, 2), vy: rand(-3, -1), g: 0.16, life: 36, col: pick(['#8b93a3', '#5a6170']), size: 1 });
    npcs.push({ x: p.x + 3, y: p.y + 10, w: 10, h: 10, vx: 0, vy: -2.5, st: 'free', t: 40, item: p.item, face: 1, anim: 0, onGround: false });
    Snd.clank();
  }
}
function dropItem(x, y, k) { items.push({ x: x - 5, y: y - 4, w: 10, h: 10, vx: 0, vy: -2, k, t: 0, onGround: false }); }
function updateNpcs() {
  for (const n of npcs) {
    n.anim += 0.2;
    if (n.st === 'free') { if (n.onGround && --n.t <= 0) n.st = 'seek'; if (n.onGround && n.t % 12 === 0) n.vy = -2; n.vx = 0; }
    else if (n.st === 'seek') {
      const dx = player.x - n.x; n.face = dx < 0 ? -1 : 1; n.vx = Math.abs(dx) > 6 ? n.face * 0.9 : 0;
      if (n.hitWall && n.onGround) n.vy = -3.6;
      if (!player.dead && overlap(n, player)) {
        n.st = 'salute'; n.t = 50; dropItem(n.x + 5, n.y, n.item); rescued++; addScore(1000, n.x, n.y - 8); Snd.rescue();
      }
    } else if (n.st === 'salute') { n.vx = 0; if (--n.t <= 0) n.st = 'leave'; }
    else if (n.st === 'leave') { n.face = -1; n.vx = -2.2; if (n.hitWall && n.onGround) n.vy = -3.8; }
    moveBody(n);
    if (n.x < camX - 40 && n.st === 'leave') n.gone = true;
    if (n.x < camX - 40 && n.st === 'seek') { n.x = camX - 10; }
  }
  npcs = npcs.filter((n) => !n.gone);
}
function updateItems() {
  for (const it of items) {
    it.t++; moveBody(it); it.vx = 0;
    if (!player.dead && overlap(it, player)) {
      it.got = true;
      if (it.k === 'B') { player.bombs += 10; Snd.pickup(); floats.push({ x: it.x, y: it.y - 6, txt: 'BOMB+10', t: 60 }); }
      else if (it.k === 'G') { addScore(100, it.x, it.y); Snd.clank(); }
      else { if (player.weapon === it.k) player.ammo += WEAPONS[it.k].ammo; else { player.weapon = it.k; player.ammo = WEAPONS[it.k].ammo; }
        Snd.pickup(); addScore(500); floats.push({ x: it.x - 8, y: it.y - 6, txt: WEAPONS[it.k].name + '!', t: 70 }); }
    }
    if (it.t > 1200 || it.x + it.w < camX - 20) it.got = true;
  }
  items = items.filter((i) => !i.got);
}

/* ------------------------------------------------------------ bullets */
function nearestEnemy(x, y) {
  let best = null, bd = 1e9;
  for (const e of enemies) { if (e.dead || e.dying !== undefined || !onScreen(e)) continue; const d = Math.hypot(e.x + e.w / 2 - x, e.y + e.h / 2 - y); if (d < bd) { bd = d; best = e; } }
  return best;
}
function updateBullets() {
  for (const b of bullets) {
    if (b.k === 'rocket') {
      const t = nearestEnemy(b.x, b.y);
      if (t) { const a = Math.atan2(t.y + t.h / 2 - b.y, t.x + t.w / 2 - b.x); let d = ((a - b.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI; b.ang += clamp(d, -0.07, 0.07); }
      const sp = Math.min(5, Math.hypot(b.vx, b.vy) + 0.15); b.vx = Math.cos(b.ang) * sp; b.vy = Math.sin(b.ang) * sp;
      if (frame % 2 === 0) part({ x: b.x, y: b.y, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), life: 16, max: 16, size: 2, k: 'smoke' });
    }
    b.x += b.vx; b.y += b.vy;
    if (--b.life <= 0 || b.x < camX - 10 || b.x > camX + W + 10 || b.y < -20 || b.y > H + 10) { b.gone = true; continue; }
    if (pointInSolid(b.x, b.y)) { b.gone = true; if (b.k === 'rocket') explode(b.x, b.y, 18, 3, false); else sparks(b.x, b.y, 2); continue; }
    const r = b.k === 'rocket' ? 3 : b.k === 'pellet' ? 2 : 1.5;
    const bb = { x: b.x - r, y: b.y - r, w: r * 2, h: r * 2 };
    for (const e of enemies) {
      if (e.dead || e.dying !== undefined || !overlap(bb, e)) continue;
      if (damageEnemy(e, b.dmg, b.k, b)) { b.gone = true; if (b.k === 'rocket') explode(b.x, b.y, 18, 3, false); else sparks(b.x, b.y, 2, '#ffffff'); break; }
    }
    if (b.gone) continue;
    for (const p of props.concat(cages)) if (!p.dead && overlap(bb, p)) { damageProp(p, b.dmg); b.gone = true; sparks(b.x, b.y, 2); break; }
  }
  bullets = bullets.filter((b) => !b.gone);

  for (const g of grenades) {
    g.vy += 0.18; g.x += g.vx; g.y += g.vy; g.t++; g.spin += g.vx * 0.3;
    let boom = g.t > 100;
    if (pointInSolid(g.x, g.y + 2) || plats.some((p) => g.vy > 0 && g.x > p.x && g.x < p.x + p.w && g.y + 2 >= p.y && g.y + 2 - g.vy <= p.y)) {
      if (g.bounces++ >= 1) boom = true; else { g.y -= g.vy; g.vy *= -0.42; g.vx *= 0.6; }
    }
    for (const e of enemies) if (!e.dead && e.dying === undefined && overlap(g, e)) boom = true;
    for (const p of cages) if (!p.dead && overlap(g, p)) boom = true;
    if (boom) { g.gone = true; explode(g.x, g.y, 28, 10, false); }
  }
  grenades = grenades.filter((g) => !g.gone);

  const hb = player.dead ? null : hitbox(player);
  for (const b of ebullets) {
    if (b.k === 'shell' || b.k === 'bomb') b.vy += b.k === 'shell' ? 0.1 : 0.12;
    b.x += b.vx; b.y += b.vy;
    if (--b.life <= 0 || b.x < camX - 40 || b.x > camX + W + 40 || b.y > H + 10) { b.gone = true; continue; }
    const s = b.k === 'orb' ? 3 : 2;
    const bb = { x: b.x - s, y: b.y - s / 1.5, w: s * 2, h: s * 1.4 };
    if (pointInSolid(b.x, b.y) || ((b.k === 'shell' || b.k === 'bomb') && b.vy > 0 && plats.some((p) => b.x > p.x && b.x < p.x + p.w && b.y >= p.y && b.y - b.vy <= p.y))) {
      b.gone = true;
      if (b.k === 'shell') explode(b.x, b.y - 2, 15, 0, true); else if (b.k === 'bomb') explode(b.x, b.y - 2, 12, 0, true); else sparks(b.x, b.y, 2, '#ff8a8a');
      continue;
    }
    if (hb && overlap(bb, hb) && player.inv <= 0) { b.gone = true; if (b.k === 'shell' || b.k === 'bomb') explode(b.x, b.y, 12, 0, true); else killPlayer(); }
  }
  ebullets = ebullets.filter((b) => !b.gone);
}

/* ------------------------------------------------------------ camera, spawns, flow */
function updateCamera() {
  const p = player;
  const lock = LOCKS[lockIdx];
  if (!locked) {
    let target = p.dead ? camX : p.x - W * 0.38;
    target = Math.min(target, LEVEL_W - W);
    if (lock) target = Math.min(target, lock.x);
    if (target > camX) camX += Math.min(target - camX, 3);
    if (lock && camX >= lock.x) {
      camX = lock.x; locked = true; bossRef = spawnEnemy(lock.boss, 0, 0);
      if (lock.boss === 'boss') { warnT = 160; Snd.alarm(); Snd.music('boss'); banner = null; }
      else { banner = { txt: 'BARRELBACK!', t: 120, col: '#ff8a4a' }; Snd.music('boss'); }
    }
  }
  while (spawnIdx < SPAWNS.length && SPAWNS[spawnIdx].x <= camX + W + 20) {
    const s = SPAWNS[spawnIdx++];
    if (s.delay) pending.push({ s, t: s.delay }); else spawnFrom(s);
  }
  for (const pd of pending) if (--pd.t <= 0) { spawnFrom(pd.s); pd.done = true; }
  pending = pending.filter((p) => !p.done);
}
function spawnFrom(s) {
  if (s.t === 'drone') { const e = spawnEnemy('drone', camX + W + 12, 0); e.y = e.baseY; return; }
  if (s.t === 'turret') { spawnEnemy('turret', s.px, s.py - 14); return; }
  const x = s.px !== undefined ? s.px : s.left ? camX - 16 : Math.max(s.x, camX + W + 6);
  const e = spawnEnemy(s.t, x, undefined, { py: s.py });
  if (s.left) e.face = 1;
}
function gameOver() {
  state = 'over'; Snd.music(null); saveBest();
  showOverlay('ovOver');
  document.getElementById('overStats').textContent = '得分 ' + score + ' · 救出小螺丝 ' + rescued + '/6' + (continues ? ' · 已续关 ' + continues + ' 次' : '');
}
function saveBest() { const nb = score > best; if (nb) { best = score; localStorage.setItem('rustfire.best', String(best)); } return nb; }
function stageClear() {
  state = 'clear';
  const bonusLife = lives * 2000, bonusRescue = rescued * 1500;
  score += bonusLife + bonusRescue;
  const nb = saveBest();
  const secs = Math.round(playFrames / 60);
  const t = Math.floor(secs / 60) + ' 分 ' + String(secs % 60).padStart(2, '0') + ' 秒';
  document.getElementById('clearStats').innerHTML =
    '<table><tr><td>用时</td><td>' + t + '</td></tr><tr><td>击毁</td><td>' + kills + '</td></tr>' +
    '<tr><td>救出小螺丝</td><td>' + rescued + ' / 6 （+' + bonusRescue + '）</td></tr><tr><td>剩余命数奖励</td><td>+' + bonusLife + '</td></tr>' +
    (continues ? '<tr><td>续关</td><td>' + continues + ' 次</td></tr>' : '') +
    '<tr><td>总分</td><td>' + score + '</td></tr></table>' + (nb ? '<div class="newbest">新纪录！</div>' : '');
  showOverlay('ovClear');
}

function step() {
  if (hitstop > 0 && state === 'play') { hitstop--; return; }
  frame++;
  readInput();
  if (state !== 'play') { if (state === 'title') { camX = (camX + 0.4) % (LEVEL_W - W - 600); } return; }
  playFrames++;
  updatePlayer(); updateCamera(); updateEnemies(); updateBullets(); updateNpcs(); updateItems();
  for (const p of parts) {
    p.vy += p.g; p.x += p.vx; p.y += p.vy; if (p.k === 'fire') { p.vx *= 0.9; p.vy *= 0.9; }
    if (p.k === 'chunk') { p.rot += p.vr; if (p.vy > 0 && pointInSolid(p.x, p.y + p.h / 2)) { p.y -= p.vy; if (p.bounces++ < 2) { p.vy *= -0.38; p.vx *= 0.6; p.vr *= 0.5; } else { p.vy = 0; p.vx = 0; p.vr = 0; p.g = 0; } } }
    p.life--;
  }
  parts = parts.filter((p) => p.life > 0);
  for (const f of floats) { f.t--; f.y -= 0.4; }
  floats = floats.filter((f) => f.t > 0);
  for (const p of props) if (p.flash) p.flash--;
  props = props.filter((p) => !p.dead || false); cages = cages.filter((c) => !c.dead);
  if (shakeT > 0) shakeT--; else shakeM = 0;
  if (flashT > 0) flashT--;
  if (banner && --banner.t <= 0) banner = null;
  if (goArrow > 0) goArrow--;
  if (warnT > 0) warnT--;
  if (clearTimer > 0 && --clearTimer === 0) stageClear();
  Snd.tick();
}

/* ================================================================ RENDER */
function drawSky() {
  // blend zones over a 300px window around each boundary
  const cx = camX + W / 2; let a = ZONES[0], b = ZONES[0], t = 0;
  for (let i = 1; i < ZONES.length; i++) { const z = ZONES[i]; if (cx > z.x - 150) { a = ZONES[i - 1]; b = z; t = clamp((cx - (z.x - 150)) / 300, 0, 1); } }
  const col = (k, i) => (i === undefined ? lerpColor(a[k], b[k], t) : lerpColor(a[k][i], b[k][i], t));
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, col('sky', 0)); g.addColorStop(0.55, col('sky', 1)); g.addColorStop(1, col('sky', 2));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun / smog moon
  const kind = t > 0.5 ? b.kind : a.kind;
  const sunCol = kind === 2 ? 'rgba(200,240,220,.35)' : 'rgba(255,226,150,.9)';
  disc(300 - (camX * 0.02) % 40, 58, 20, sunCol); disc(300 - (camX * 0.02) % 40, 58, 14, kind === 2 ? 'rgba(230,255,240,.35)' : '#fff1c4');
  // drifting cloud bands
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  for (let i = 0; i < 6; i++) { const x = ((i * 97 - camX * 0.06 - frame * 0.05) % (W + 120) + W + 120) % (W + 120) - 60; ctx.fillRect(Math.round(x), 26 + i * 11, 50 + (i % 3) * 20, 3); }
  // far ridge (parallax .15)
  ctx.fillStyle = col('far');
  for (let x = 0; x < W; x += 2) {
    const wx = camX * 0.15 + x;
    const h = 48 + Math.sin(wx * 0.011) * 18 + Math.sin(wx * 0.037 + 1) * 8 + (Math.floor(wx / 26) % 3 === 0 ? 10 : 0);
    ctx.fillRect(x, Math.round(150 - h), 2, Math.round(h) + 70);
  }
  // mid layer (parallax .45): scrap heaps / rock spires / factory stacks
  ctx.fillStyle = col('mid');
  const off = camX * 0.45, cell = 52, i0 = Math.floor(off / cell) - 1;
  for (let i = i0; i < i0 + W / cell + 3; i++) {
    const sx = Math.round(i * cell - off), h1 = hash(i * 7 + 3), h2 = hash(i * 13 + 5);
    const k = zoneAt(camX + sx * 2).kind;
    if (k === 0) { const h = 18 + h1 * 30; for (let r = 0; r < h; r += 2) { const w = (1 - r / h) * (30 + h2 * 20); ctx.fillRect(sx + 26 - w / 2, 172 - r, w, 2); }
      if (h2 > 0.7) { ctx.fillRect(sx + 20, 120 - h1 * 20, 3, 60); ctx.fillRect(sx + 6, 120 - h1 * 20, 34, 3); } }
    else if (k === 1) { const h = 36 + h1 * 60; for (let r = 0; r < h; r += 3) { const w = 10 + h2 * 14 + Math.sin(r * 0.2 + i) * 3; ctx.fillRect(sx + 26 - w / 2, 176 - r, w, 3); } }
    else { const h = 30 + h1 * 56; ctx.fillRect(sx + 4, 176 - h, 40, h); if (h2 > 0.45) { ctx.fillRect(sx + 30, 176 - h - 26, 8, 26);
        if ((frame >> 4) % 2 === 0) R(sx + 33, 176 - h - 30, 2, 2, '#ff5050'), ctx.fillStyle = col('mid');
        for (let s = 0; s < 4; s++) { const yy = 176 - h - 34 - s * 8 - (frame * 0.3 % 8); R(sx + 31 + Math.sin(s + frame * 0.03) * 3, yy, 6 + s, 4, 'rgba(160,180,175,.12)'); } ctx.fillStyle = col('mid'); }
      for (let wy = 176 - h + 6; wy < 170; wy += 9) for (let wx2 = sx + 8; wx2 < sx + 40; wx2 += 8) if (hash(wx2 * 3 + wy + i) > 0.55) { R(wx2, wy, 3, 3, 'rgba(255,210,120,.18)'); ctx.fillStyle = col('mid'); } }
  }
}
function drawTerrain() {
  for (const s of solids) {
    if (s.x + s.w < camX - 4 || s.x > camX + W + 4) continue;
    const z = zoneAt(s.x + 1), x0 = Math.round(s.x - camX), y0 = s.y;
    if (s.kind === 'block') {
      // corrugated shipping container: ribs, door rods, rust streaks, stencilled ID
      const steel = z.kind === 2, base = steel ? '#4d5a6c' : '#8a4b2f', hi = steel ? '#8b9bb0' : '#c77447', dk = steel ? '#36404e' : '#5e3020', mid = steel ? '#5f6d82' : '#a65f38';
      O(x0, y0, s.w, s.h, base); D(x0, y0, s.w, 1.5, hi); D(x0, y0 + s.h - 2, s.w, 2, dk);
      for (let x = 2; x < s.w - 2; x += 2.5) { D(x0 + x, y0 + 2, 1, s.h - 4.5, mid); D(x0 + x + 1, y0 + 2, 0.5, s.h - 4.5, dk); }
      D(x0 + s.w - 7, y0 + 2, 0.5, s.h - 4, '#2a1a14'); D(x0 + s.w - 4, y0 + 2, 0.5, s.h - 4, '#2a1a14'); D(x0 + s.w - 7.5, y0 + s.h / 2, 1.5, 1, '#c9d0d8'); D(x0 + s.w - 4.5, y0 + s.h / 2 + 1, 1.5, 1, '#c9d0d8');
      for (let k = 0; k < 3; k++) { const rx = x0 + 3 + hash(s.x + k * 7) * (s.w - 12); D(sn(rx), y0 + 1.5, 1, 3 + hash(s.x * 3 + k) * 6, steel ? '#7a5a3a' : '#5a2c18'); }
      const tag = 'RF' + (s.x % 90); O(x0 + 2.5, y0 + 3.5, textW(tag) + 3, 7, steel ? '#c9d2dc' : '#e8c48a'); D(x0 + 2.5, y0 + 3.5, textW(tag) + 3, 0.5, '#ffffff');
      flushSP(false); text(tag, x0 + 4, y0 + 4.5, steel ? '#2a313c' : '#4a2014'); continue;
    }
    R(x0, y0, s.w, H - y0, z.ground); R(x0, y0, s.w, 3, z.top); R(x0, y0 + 3, s.w, 1, 'rgba(0,0,0,.25)');
    const gx0 = Math.max(s.x, Math.floor(camX / 6) * 6), gx1 = Math.min(s.x + s.w, camX + W + 6);
    ctx.fillStyle = z.speck;
    for (let gx = gx0; gx < gx1; gx += 6) for (let gy = y0 + 6; gy < H; gy += 6) { const h = hash(gx * 31 + gy * 17); if (h > 0.72) ctx.fillRect(Math.round(gx - camX) + (h * 40 | 0) % 5, gy, h > 0.9 ? 2 : 1, 1); }
    if (z.kind === 2) for (let gx = gx0 - (gx0 % 16); gx < gx1; gx += 16) { R(Math.round(gx - camX), y0 + 4, 8, 2, '#d4a51c'); R(Math.round(gx - camX) + 8, y0 + 4, 8, 2, '#22252c'); }
    // left/right cliff edge shading
    R(x0, y0, 1, H - y0, 'rgba(255,255,255,.12)'); R(x0 + s.w - 1, y0, 1, H - y0, 'rgba(0,0,0,.3)');
    // surface clutter: scrap bolts and wire in the yard, pebbles and dry scrub in the canyon, rivets in the factory
    for (let gx = Math.max(s.x, Math.floor(camX / 10) * 10); gx < gx1; gx += 10) {
      const h = hash(gx * 13 + 7); if (h < 0.55) continue; const px = Math.round(gx - camX) + (h * 70 | 0) % 7;
      if (z.kind === 0) { if (h > 0.85) { R(px, y0 - 1, 2, 1, '#8b93a3'); R(px + 0.5, y0 - 1.5, 1, 0.5, '#c9d0d8'); } else R(px, y0 - 0.5, 3, 0.5, '#3a2a22'); }
      else if (z.kind === 1) { if (h > 0.8) { R(px, y0 - 2, 0.5, 2, '#8a6a3a'); R(px + 1, y0 - 2.5, 0.5, 2.5, '#a07a42'); R(px + 2, y0 - 1.5, 0.5, 1.5, '#8a6a3a'); } else { R(px, y0 - 1, 2, 1, '#a35a3a'); R(px, y0 - 1, 1, 0.5, '#e08a5a'); } }
      else if (h > 0.75) { R(px, y0 + 1, 1, 1, '#a9b2c0'); }
    }
  }
  for (const p of plats) {
    if (p.x + p.w < camX || p.x > camX + W) continue;
    const x0 = Math.round(p.x - camX), y0 = p.y;
    // steel girder: deck plate, truss web, two legs
    O(x0 + 4, y0 + 5, 2, 12, '#3d424c'); O(x0 + p.w - 6, y0 + 5, 2, 12, '#3d424c'); D(x0 + 4, y0 + 5, 0.5, 12, '#6b7380'); D(x0 + p.w - 6, y0 + 5, 0.5, 12, '#6b7380');
    O(x0, y0, p.w, 3, '#5d6472'); D(x0, y0, p.w, 0.5, '#c0c8d4'); D(x0, y0 + 0.5, p.w, 0.5, '#8d96a4'); D(x0, y0 + 2.5, p.w, 0.5, '#3d424c');
    O(x0 + 1, y0 + 5.5, p.w - 2, 1, '#4a505c');
    for (let x = 1; x < p.w - 5; x += 5) { LN(x0 + x + 0.5, y0 + 3.5, x0 + x + 3, y0 + 5.5, 0.5, '#4a505c', false); LN(x0 + x + 3, y0 + 5.5, x0 + x + 5.5, y0 + 3.5, 0.5, '#4a505c', false); }
    for (let x = 3; x < p.w - 2; x += 8) D(x0 + x, y0 + 1, 1, 1, '#2a2e36');
    flushSP(false);
  }
  // start signpost + arena stakes
  const sx = Math.round(60 - camX);
  if (sx > -60) { O(sx + 10, 150, 2, 34, '#5a3b26'); O(sx + 34, 150, 2, 34, '#5a3b26'); O(sx, 140, 46, 12, '#c77447'); D(sx, 140, 46, 1, '#e8a06a'); D(sx, 151, 46, 1, '#8a4b2f'); D(sx + 1, 141, 0.5, 0.5, '#e0e0e0'); D(sx + 44.5, 141, 0.5, 0.5, '#e0e0e0'); flushSP(false); text('RUSTFIRE', sx + 7, 143.5, '#2a160c'); }
}
/* ---- character sprites -------------------------------------------------------------
 * The backing store is SC x the logical 384x216, so characters are built from pieces at
 * half-unit precision. Each sprite is collected into SP, then drawn in two passes: a
 * one-device-pixel dark outline around every outlined piece, then the fills in order. */
const SP = [];
const sn = (v) => Math.round(v * 2) / 2;
function O(x, y, w, h, c) { SP.push(1, x, y, w, h, c); }
function D(x, y, w, h, c) { SP.push(0, x, y, w, h, c); }
function OC(x, y, r, c) { SP.push(2, x, y, r, 0, c); }
function DC(x, y, r, c) { SP.push(3, x, y, r, 0, c); }
function LN(x1, y1, x2, y2, t, c, outline = true) {
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2));
  for (let i = 0; i <= n; i++) { const x = x1 + (x2 - x1) * i / n, y = y1 + (y2 - y1) * i / n; SP.push(outline ? 1 : 0, sn(x - t / 2), sn(y - t / 2), t, t, c); }
}
function flushSP(flash, ol = '#150c12') {
  ctx.fillStyle = ol;
  for (let i = 0; i < SP.length; i += 6) {
    const k = SP[i];
    if (k === 1) ctx.fillRect(SP[i + 1] - 0.5, SP[i + 2] - 0.5, SP[i + 3] + 1, SP[i + 4] + 1);
    else if (k === 2) discF(SP[i + 1], SP[i + 2], SP[i + 3] + 0.5);
  }
  for (let i = 0; i < SP.length; i += 6) {
    const k = SP[i]; ctx.fillStyle = flash ? '#ffffff' : SP[i + 5];
    if (k < 2) ctx.fillRect(SP[i + 1], SP[i + 2], SP[i + 3], SP[i + 4]); else discF(SP[i + 1], SP[i + 2], SP[i + 3]);
  }
  SP.length = 0;
}
function shadow(cx, by, w) { ctx.fillStyle = 'rgba(10,4,12,.28)'; ctx.fillRect(cx - w / 2, by - 0.5, w, 1); ctx.fillRect(cx - w / 2 + 1, by + 0.5, w - 2, 0.5); }

// Gun pieces in barrel-local coords (+x = muzzle direction, grip at the origin): [outlined, x, y, w, h, colour]
function gunPieces(wp) {
  if (wp === 'H') return [[1, -1.5, -2.5, 8, 3, '#4c525c'], [0, -1.5, -2.5, 8, 0.5, '#8e98a4'], [1, 6.5, -2, 3.5, 2, '#2f343c'], [0, 9.5, -2, 0.5, 2, '#0d0d10'],
    [0, 7, -2, 0.5, 2, '#5d6472'], [0, 8.5, -2, 0.5, 2, '#5d6472'], [1, 1, 0.5, 3, 2.5, '#ff9a4a'], [0, 1.5, 1, 2, 0.5, '#ffd0a0'], [0, 1, 2.5, 3, 0.5, '#b8601e'], [1, -0.5, 0.5, 1.5, 2, '#3a2a22']];
  if (wp === 'S') return [[1, -1.5, -2, 6, 2.5, '#7a2d2d'], [0, -1.5, -2, 6, 0.5, '#c86a6a'], [1, 4.5, -2, 4.5, 1, '#454a52'], [1, 4.5, -1, 4.5, 1, '#5a6068'],
    [0, 8.5, -2, 0.5, 2, '#0d0d10'], [1, -3.5, -1.5, 2.5, 2, '#6b4a2e'], [0, -3.5, -1.5, 2.5, 0.5, '#9a7048'], [1, 0, 0.5, 1.5, 2, '#3a2a22']];
  if (wp === 'R') return [[1, -2.5, -3, 10.5, 3, '#4d7a43'], [0, -2.5, -3, 10.5, 0.5, '#8fd07f'], [0, -2.5, -0.5, 10.5, 0.5, '#2f4a2a'], [1, 8, -3.5, 1.5, 4, '#2f4a2a'],
    [0, 2, -3, 0.5, 3, '#2f4a2a'], [1, -0.5, -4.5, 2, 1.5, '#3a3f47'], [0, 0, -4.5, 1, 0.5, '#7ee06a'], [1, 1, 0, 1.5, 2.5, '#3a2a22']];
  return [[1, -1, -2, 6.5, 2.5, C.gun], [0, -1, -2, 6.5, 0.5, C.gunHi], [0, 3, -1.5, 0.5, 2, '#3a3f47'], [1, 5.5, -1.5, 3, 1.5, '#3a3f47'], [0, 8, -1.5, 0.5, 1.5, '#0d0d10'],
    [1, 0.5, -3.5, 2.5, 1.5, C.scarf], [0, 1, -3.5, 1, 0.5, '#ffc08a'], [1, 0, 0.5, 1.5, 2, '#3a2a22'], [0, 1.5, 0.5, 1, 1, '#3a3f47']];
}
function placeGun(wp, gx, gy, dir) {
  for (const [o, x, y, w, h, c] of gunPieces(wp)) {
    let r;
    if (dir === 'u') r = [gx + y, gy - x - w, h, w];        // rotate -90°: barrel points up
    else if (dir === 'd') r = [gx - y - h, gy + x, h, w];   // rotate +90°: barrel points down
    else r = [gx + x, gy + y, w, h];
    SP.push(o, r[0], r[1], r[2], r[3], c);
  }
}

// 阿铆 (Rivet). Origin = bottom-centre of the hitbox, facing right.
function heroSprite(p, t) {
  const run = p.onGround && Math.abs(p.vx) > 0.1, air = !p.onGround, cr = p.crouch, ph = p.anim;
  let bob = 0;
  if (run) bob = -Math.abs(Math.sin(ph)); else if (!air && !cr) bob = Math.sin(t * 0.05) > 0.4 ? -0.5 : 0;
  const hipY = sn((cr ? -5 : -9.5) + bob);
  const hx = run ? 1 : cr ? 0.5 : 0;                       // forward lean
  const shY = hipY - (cr ? 6.5 : 8), hy = shY - 1;          // shoulder line, chin line
  // legs: [hipX, footX, footY, kneeX, kneeY]
  let legs;
  if (cr) legs = [[-1, -4.5, 0, -3, -1.5], [1, 3, 0, 4.5, -3.5]];
  else if (air) legs = [[-1, -3.5, -0.5, -1, -5], [1, 3, -3, 4, -6.5]];
  else if (run) legs = [0, Math.PI].map((o, i) => {
    const s = Math.sin(ph + o), c = Math.cos(ph + o), lift = Math.max(0, c) * 2.5, fx = s * 3.8;
    return [i ? 1 : -1, fx, -lift, fx * 0.45 + 1.2 + lift * 0.5, hipY / 2 - 0.5 - lift * 0.7];
  });
  else legs = [[-1, -2, 0, -1.5, -5], [1, 2.5, 0, 2, -5]];
  // aim pose: grip point, then [elbow, hand] for the back and front arms
  let gx, gy, back, front;
  if (p.aim === 'u') { gx = hx + 5.5; gy = shY - 1.5; back = [hx + 2.5, shY + 0.5, hx + 5.5, shY - 4.5]; front = [hx + 3.5, shY + 1.5, hx + 5.5, shY - 1]; }
  else if (p.aim === 'd') { gx = hx + 0.5; gy = -7; back = [hx + 1, shY + 4, hx + 0.5, -4.5]; front = [hx + 2, shY + 3.5, hx + 0.5, -7]; }
  else { gx = hx + 3.5; gy = shY + 3; back = [hx + 1.5, shY + 4.5, hx + 7, shY + 3.2]; front = [hx + 2, shY + 4, hx + 3.5, shY + 3]; }

  // scarf tails (behind everything)
  const trail = run ? 1.8 : 1.3; let px = hx - 2.5, py = shY - 0.5;
  for (let k = 1; k <= 4; k++) {
    const nx = hx - 2.5 - k * trail, ny = shY - 0.5 + Math.sin(t * 0.22 - k * 0.9) * (0.3 + k * 0.3) + (run ? -k * 0.15 : k * 0.45);
    LN(px, py, nx, ny, k < 3 ? 1.5 : 1, k % 2 ? C.scarf : C.scarfDk); px = nx; py = ny;
  }
  // tool pack with a wrench poking out
  const bx = hx - 6.5, byy = shY + 0.5;
  LN(bx + 1.5, byy, bx, byy - 3, 1, C.metal); D(bx - 1, byy - 4, 2, 1, C.metal); D(bx - 0.5, byy - 3.5, 1, 0.5, '#5d6472');
  O(bx, byy, 3.5, 6.5, C.pack); D(bx, byy, 3.5, 1.5, C.packHi); D(bx, byy + 5, 3.5, 1.5, C.packDk); D(bx + 1.5, byy + 1.5, 0.5, 4, C.packDk); D(bx + 0.5, byy + 2.5, 1, 1, C.buckle);
  // back arm (behind the torso)
  LN(hx - 1, shY + 1.5, back[0], back[1], 2, C.suitDk); LN(back[0], back[1], back[2], back[3], 1.5, C.suitDk); O(sn(back[2] - 0.75), sn(back[3] - 0.75), 1.5, 1.5, '#3a271c');
  // legs (back leg darker)
  legs.forEach(([lx, fx, fy, kx, ky], i) => {
    const bk = i === 0, P = bk ? C.pantsDk : C.pants, B = bk ? '#2c1f17' : C.boot;
    LN(lx + hx * 0.3, hipY + 0.5, kx, ky, 2.5, P); LN(kx, ky, fx, fy - 1.5, 2.5, P);
    D(sn(kx - 0.5), sn(ky - 0.5), 1.5, 1, bk ? C.pants : C.pantsHi);
    O(sn(fx - 1.5), sn(fy - 2), 4, 2, B); D(sn(fx - 1.5), sn(fy - 0.5), 4, 0.5, bk ? '#160f0a' : '#8a6a52'); if (!bk) D(sn(fx - 1), sn(fy - 2), 1.5, 0.5, C.bootHi);
  });
  // torso
  const tx = hx - 3.5, th = hipY - shY + 1;
  O(tx, shY, 7, th, C.suit);
  D(tx, shY, 1.5, th, C.suitDk); D(tx + 5.5, shY + 1, 1, th - 2.5, C.suitHi); D(tx + 3.5, shY + 1, 0.5, th - 2.5, C.suitDk);
  D(tx + 4.5, shY + 2, 2, 1.5, C.suitDk); D(tx + 4.5, shY + 2, 2, 0.5, C.suitHi);
  D(tx + 1, shY + 0.5, 1.5, 1.5, C.scarf); D(tx + 1.5, shY + 1, 0.5, 0.5, '#fff3d0');
  D(tx, hipY - 1.5, 7, 1.5, C.belt); D(tx + 3, hipY - 1.5, 1.5, 1.5, C.buckle); D(tx + 3.5, hipY - 1, 0.5, 0.5, C.belt);
  O(tx - 0.5, hipY - 2, 2, 2.5, C.packDk); D(tx - 0.5, hipY - 2, 2, 0.5, C.pack);
  // scarf collar
  O(hx - 3, shY - 1.5, 6, 2, C.scarf); D(hx - 3, shY - 0.5, 6, 0.5, C.scarfDk); D(hx + 1.5, shY - 1, 1, 1, C.scarfDk);
  // head
  O(hx - 2.5, hy - 6, 6, 6, C.skin); O(hx - 2, hy - 6.5, 5, 7, C.skin);
  D(hx - 2, hy - 0.5, 4.5, 0.5, C.skinDk); D(hx - 2.5, hy - 1.5, 1.5, 1, C.skinDk); D(hx - 1.5, hy - 3.5, 1, 1.5, C.skinDk);
  O(hx - 3, hy - 7.5, 6.5, 2.5, C.hair); O(hx - 3.5, hy - 6, 2, 4.5, C.hair);
  O(hx - 1.5, hy - 8.5, 1.5, 1.5, C.hair); O(hx + 1, hy - 8, 1.5, 1, C.hair); O(hx - 4.5, hy - 7, 1.5, 1, C.hair); O(hx - 4.5, hy - 4.5, 1.5, 1.5, C.hair);
  D(hx + 2, hy - 5.5, 1.5, 1, C.hair); D(hx - 2, hy - 7.5, 2.5, 0.5, C.hairHi); D(hx - 3, hy - 5.5, 0.5, 2, C.hairHi);
  D(hx - 3.5, hy - 6, 6, 0.5, C.band);
  O(hx + 0.5, hy - 7, 2.5, 1.5, '#3a3030'); D(hx + 1, hy - 7, 1.5, 1, C.lens); D(hx + 1, hy - 7, 0.5, 0.5, '#ffffff');
  if (p.dead) { LN(hx + 1.5, hy - 4.5, hx + 2.5, hy - 3.5, 0.5, '#2a1a1a', false); LN(hx + 2.5, hy - 4.5, hx + 1.5, hy - 3.5, 0.5, '#2a1a1a', false); }
  else if ((t + 37) % 190 < 7) D(hx + 1.5, hy - 3.5, 1.5, 0.5, '#2a1a1a');
  else { D(hx + 1.5, hy - 4.5, 1.5, 1.5, '#ffffff'); D(hx + 2, hy - 4.5, 1, 1.5, '#1d1a2e'); D(hx + 2, hy - 4.5, 0.5, 0.5, '#ffffff'); }
  D(hx + 1.5, hy - 5, 1.5, 0.5, C.hair);
  D(hx + 0.5, hy - 2.5, 1, 0.5, '#f29a8a');
  D(hx + 2.5, hy - 1.5, 1, 0.5, '#9a4a3a');
  // gun, then the front arm gripping it
  placeGun(p.weapon, gx, gy, p.aim === 'u' ? 'u' : p.aim === 'd' ? 'd' : 'f');
  LN(hx + 1, shY + 1.5, front[0], front[1], 2, C.suit); LN(front[0], front[1], front[2], front[3], 1.5, C.suit);
  D(sn(front[0] - 0.5), sn(front[1] - 0.5), 1, 1, C.suitHi);
  O(sn(front[2] - 0.75), sn(front[3] - 0.75), 1.5, 1.5, C.glove);
}

// 扳手兵 (walker) and 盾牌兵 (shield). Origin = bottom-centre, facing right.
function walkerSprite(e, t) {
  const sh = e.type === 'shield';
  const body = sh ? '#6f72a8' : C.st, bodyDk = sh ? '#44466f' : C.stDk, bodyHi = sh ? '#a3a6d8' : C.stHi, backCol = '#33355a';
  const walking = e.onGround && Math.abs(e.vx) > 0.05, ph = e.anim;
  const hipY = sn(-8 + (walking ? -Math.abs(Math.sin(ph)) * 0.5 : 0));
  // reverse-knee legs
  [[0, Math.PI], [1, 0]].forEach(([i, o]) => {
    const s = walking ? Math.sin(ph + o) : (i ? 0.35 : -0.35), c = walking ? Math.cos(ph + o) : 0;
    const fx = s * 3 + (i ? 0.5 : -0.5), lift = Math.max(0, c) * 1.5, kx = fx * 0.5 - 1.5, ky = hipY + 4 - lift * 0.5;
    LN(i ? 1 : -1, hipY, kx, ky, 2, i ? bodyDk : backCol);
    LN(kx, ky, fx, -1.5 - lift, 1.5, i ? C.joint : '#1f2033');
    D(sn(kx - 0.5), sn(ky - 0.5), 1, 1, i ? '#9a9cc8' : '#5a5c80');
    O(sn(fx - 1.5), sn(-1.5 - lift), 4.5, 1.5, i ? bodyDk : backCol); if (i) D(sn(fx - 1.5), sn(-1.5 - lift), 4.5, 0.5, body);
  });
  // back arm (holds the shield handle when there is one)
  if (sh && e.sh > 0) { LN(-1.5, hipY - 6.5, 2, hipY - 4, 1.5, backCol); }
  else { LN(-1.5, hipY - 6.5, -2.5, hipY - 3.5, 1.5, backCol); O(-3.5, hipY - 3.5, 2, 1.5, backCol); }
  // pelvis + torso
  O(-3, hipY - 1.5, 6, 2, C.joint);
  O(-4.5, hipY - 8.5, 9, 7, body);
  D(-4.5, hipY - 8.5, 9, 1, bodyHi); D(-4.5, hipY - 7.5, 1.5, 6, bodyDk); D(-4.5, hipY - 2, 9, 0.5, bodyDk);
  DC(0.5, hipY - 4.5, 1.5, bodyDk);
  D(0, hipY - 6.5, 1, 0.5, bodyDk); D(0, hipY - 2.5, 1, 0.5, bodyDk); D(-1.5, hipY - 5, 0.5, 1, bodyDk); D(2.5, hipY - 5, 0.5, 1, bodyDk);
  DC(0.5, hipY - 4.5, 0.5, (t >> 3) % 2 ? C.eye : '#ff9aa4');
  D(3, hipY - 6.5, 1, 0.5, bodyDk); D(3, hipY - 5.5, 1, 0.5, bodyDk); D(3, hipY - 4.5, 1, 0.5, bodyDk);
  D(-3, hipY - 7.5, 0.5, 0.5, bodyHi); D(3.5, hipY - 7.5, 0.5, 0.5, bodyHi); D(-3, hipY - 3, 0.5, 0.5, bodyHi);
  O(-5.5, hipY - 9, 3, 3, bodyDk); D(-5.5, hipY - 9, 3, 0.5, body);
  // head: helmet, scanning visor eye, antenna
  const hy = hipY - 9;
  LN(-1.5, hy - 5, -2.5, hy - 8, 0.5, C.joint);
  DC(-2.5, hy - 8.5, 0.5, (t + e.id * 7) % 40 < 20 ? C.eye : '#5a2a30');
  O(-3, hy - 5, 6.5, 5, bodyDk); O(-2.5, hy - 5.5, 5.5, 0.5, bodyDk);
  D(-3, hy - 5, 6.5, 1, body); D(-3, hy - 1, 6.5, 0.5, C.joint); D(-2.5, hy - 3.5, 1, 1, C.joint);
  if (sh) { O(-2, hy - 7, 3, 1.5, '#c4372f'); D(-2, hy - 7, 3, 0.5, '#ff7a6a'); }
  O(0, hy - 3.5, 3.5, 1.5, '#1a1020');
  const ex = sn(((Math.sin(t * 0.08 + e.id) + 1) / 2) * 2);
  D(ex, hy - 3.5, 1.5, 1.5, C.eye); D(ex + 0.5, hy - 3.5, 0.5, 0.5, '#ffd0d6');
  // front arm + cannon
  const aiming = e.st === 'aim', cl = aiming ? 6.5 : 5;
  LN(1.5, hipY - 7, 3, hipY - 4.5, 2, bodyDk);
  O(3, hipY - 6.5, cl, 2.5, C.gun); D(3, hipY - 6.5, cl, 0.5, C.gunHi); D(5, hipY - 6.5, 0.5, 2.5, '#3a3f47'); D(3 + cl - 0.5, hipY - 6, 0.5, 1.5, '#0d0d10');
  if (aiming && e.t < 12 && (t >> 1) % 2) DC(3 + cl + 0.5, hipY - 5.25, 1, '#ffef8a');
  // riot shield with hazard stripes, rim and bolts; cracks once it has taken a beating
  if (sh && e.sh > 0) {
    O(6, -21, 4.5, 20, C.haz);
    for (let i = 0; i < 6; i++) LN(6.75, -20.5 + i * 3.4, 9.75, -18.5 + i * 3.4, 1.5, C.hazDk, false);
    D(9.5, -21, 1, 20, 'rgba(255,240,180,.45)'); D(6, -21, 4.5, 0.5, '#ffe08a');
    D(6.5, -20.5, 0.5, 0.5, '#8a8f99'); D(9.5, -20.5, 0.5, 0.5, '#8a8f99'); D(6.5, -2, 0.5, 0.5, '#8a8f99'); D(9.5, -2, 0.5, 0.5, '#8a8f99');
    if (e.sh < 7) { LN(7, -14, 8.5, -11.5, 0.5, '#3a2a10', false); LN(8.5, -11.5, 7.5, -9, 0.5, '#3a2a10', false); }
  }
}

// 嗡嗡 (drone). Origin = centre.
function droneSprite(e, t) {
  const lx = clamp((player.x - e.x - 8) / 60, -1, 1);
  for (const [rx, off] of [[-4.5, 0], [4.5, 1]]) {
    LN(rx, -2.5, rx, -4.5, 0.5, C.joint);
    const f = (t + off) % 3, bw = f === 0 ? 8 : f === 1 ? 5 : 2;
    D(sn(rx - bw / 2), -5, bw, 0.5, 'rgba(230,235,255,.85)'); D(rx - 0.5, -5, 1, 0.5, C.joint);
  }
  O(-5, -3, 10, 1, C.st); O(-6.5, -2, 13, 4, C.st); O(-4, 2, 8, 1.5, C.stDk);
  D(-5, -3, 10, 0.5, C.stHi); D(-6.5, -2, 13, 0.5, C.stHi); D(-6.5, 1.5, 13, 0.5, C.stDk); D(-1, 3, 2, 0.5, '#24243a');
  D(-6.5, -1, 0.5, 1, (t >> 4) % 2 ? '#5af07a' : '#1f5a2a'); D(6, -1, 0.5, 1, (t >> 4) % 2 ? '#1f1f1f' : '#ff5a5a');
  OC(sn(lx * 1.5), 0, 2, '#1a1020'); DC(sn(lx * 2), 0, 1, C.eye); D(sn(lx * 2) - 0.5, -0.5, 0.5, 0.5, '#ffd0d6');
  LN(-4, 3.5, -5, 5, 0.5, C.joint); LN(4, 3.5, 5, 5, 0.5, C.joint); D(-6.5, 5, 3, 0.5, C.joint); D(3.5, 5, 3, 0.5, C.joint);
}

// 跳跳雷 (hopper). Origin = bottom-centre.
function hopperSprite(e, t) {
  const sq = e.onGround ? 1.5 : 0, top = -4 + sq;
  O(-2.5, -1, 5, 1, C.joint);
  const n = 4; let px = 0, py = -1;
  for (let i = 1; i <= n; i++) { const nx = i === n ? 0 : (i % 2 ? 2 : -2), ny = -1 + (top + 1) * i / n; LN(px, py, nx, ny, 0.5, '#9aa2b0'); px = nx; py = ny; }
  const cy = top - 3.5;
  OC(0, cy, 3.5, '#c4372f');
  D(-3.5, cy, 7, 0.5, '#7a1e18'); D(-3, cy + 1.5, 6, 0.5, '#8e2520');
  DC(-1.5, cy - 1.5, 1, '#ff8a7a'); D(-2, cy - 2, 0.5, 0.5, '#ffd0c8');
  D(0, cy - 1, 1, 1, '#ffffff'); D(2, cy - 1, 1, 1, '#ffffff'); D(0.5, cy - 0.5, 0.5, 0.5, '#1a1020'); D(2.5, cy - 0.5, 0.5, 0.5, '#1a1020');
  D(0, cy - 1.5, 1.5, 0.5, '#3a0a0a'); D(2, cy - 2, 1, 0.5, '#3a0a0a');
  LN(0.5, cy - 3.5, 1.5, cy - 5.5, 0.5, '#3a3a3a');
  const fl = (t >> 1) % 3;
  DC(1.5, cy - 6, fl === 0 ? 1 : 0.5, fl === 2 ? '#ff9a4a' : '#fff36a');
}

// 小螺丝 (Bolt-bot captive). Origin = bottom-centre. mood: 'sad' | 'happy' | 'calm'
function npcSprite(t, mood, salute, walking) {
  const st = walking ? Math.sin(t * 0.35) : 0;
  O(-3, -1.5 - Math.max(0, st), 2, 1.5, C.npcDk); O(1, -1.5 - Math.max(0, -st), 2, 1.5, C.npcDk);
  // arms
  if (mood === 'sad') { LN(-3.5, -5, -4.5, -7, 1, C.npcDk); LN(3.5, -5, 4.5, -7, 1, C.npcDk); }
  else { LN(-3.5, -5, -5, -3.5 + st, 1, C.npcDk); }
  // body
  OC(0, -5.5, 4, C.npc);
  D(-3, -3, 6, 1, C.npcDk); D(-2, -2, 4, 0.5, C.npcDk); D(-2.5, -8, 1, 1, '#fff6c0'); D(-3.5, -6, 0.5, 1, '#fff6c0');
  // nut on top, antenna with bulb
  O(-1.5, -10, 3, 1, '#9aa2b0'); D(-1.5, -10, 3, 0.5, '#d0d6de');
  LN(0, -10.5, 0, -12, 0.5, '#555a66');
  DC(0, -12.5, 1, mood === 'sad' ? '#7a7f8a' : (t >> 4) % 2 ? '#ff7a33' : '#ffd84a');
  // face screen
  O(-1, -7.5, 4.5, 3, '#1b2a3a');
  const cy = '#7fe8ff';
  if (mood === 'sad') { D(0, -7, 0.5, 1, cy); D(2, -7, 0.5, 1, cy); if ((t >> 4) % 2) D(0, -5.5, 0.5, 0.5, '#4fc3ff'); D(0.5, -5.5, 1.5, 0.5, cy); }
  else if (mood === 'happy') { D(-0.5, -6, 0.5, 0.5, cy); D(0, -6.5, 0.5, 0.5, cy); D(0.5, -6, 0.5, 0.5, cy); D(1.5, -6, 0.5, 0.5, cy); D(2, -6.5, 0.5, 0.5, cy); D(2.5, -6, 0.5, 0.5, cy); D(2.5, -5, 0.5, 0.5, '#ff9ab0'); }
  else { if ((t + 11) % 150 < 6) { D(0, -6, 1, 0.5, cy); D(2, -6, 1, 0.5, cy); } else { D(0, -6.5, 1, 1, cy); D(2, -6.5, 1, 1, cy); } }
  // front arm: salute, cling to bars, or swing
  if (salute) LN(3.5, -6, 4, -9.5, 1, C.npcDk);
  else if (mood !== 'sad') LN(3.5, -5, 5, -3.5 - st, 1, C.npcDk);
}

function drawHero(p) {
  if (p.dead) {
    if (p.deadT < 35 && (frame >> 2) % 2) return;
    const cx = Math.round(p.x + p.w / 2 - camX), by = Math.round(p.y + p.h);
    if (p.onGround) shadow(cx - 8, by, 18);
    ctx.save(); ctx.translate(cx, by - 3); if (p.face < 0) ctx.scale(-1, 1); ctx.rotate(p.rot); ctx.translate(0, 3);
    heroSprite(p, frame); flushSP(false); ctx.restore();
    return;
  }
  if (p.inv > 0 && (frame >> 2) % 2 === 0) return;
  const cx = Math.round(p.x + p.w / 2 - camX), by = Math.round(p.y + p.h);
  if (p.onGround) shadow(cx, by, 11);
  ctx.save(); ctx.translate(cx, by); if (p.face < 0) ctx.scale(-1, 1);
  heroSprite(p, frame); flushSP(false);
  ctx.restore();
  if (p.muzzle > 0) {
    const [mx, my] = muzzlePos(p), x = mx - camX, big = p.muzzle === 3;
    disc(x, my, big ? 3 : 2, '#ffb347'); disc(x, my, big ? 2 : 1.5, '#fff3b0'); disc(x, my, 1, '#ffffff');
    if (big) { ctx.fillStyle = '#fff3b0'; if (p.aim === 'f') ctx.fillRect(x + p.face * 2.5 - 1.5, my - 0.25, 3, 0.5); else ctx.fillRect(x - 0.25, my - 1.5 + (p.aim === 'd' ? 2.5 : -2.5), 0.5, 3); }
  }
}
const fc = (e, c) => (e.flash > 0 ? '#ffffff' : c);
function drawEnemy(e) {
  const x = Math.round(e.x - camX), y = Math.round(e.y);
  if (x > W + 140 || x + e.w < -140) return;
  ctx.save();
  if (e.type === 'walker' || e.type === 'shield') {
    if (e.onGround) shadow(x + e.w / 2, y + e.h, 11);
    ctx.translate(x + e.w / 2, y + e.h); if (e.face < 0) ctx.scale(-1, 1);
    walkerSprite(e, frame); flushSP(e.flash > 0);
  } else if (false) {
    const l = e.onGround ? Math.round(Math.sin(e.anim) * 2) : 1;
    R(-4 + l, -7, 2, 7, fc(e, C.joint)); R(2 - l, -7, 2, 7, fc(e, C.joint)); R(-5 + l, -1, 4, 1, fc(e, C.stDk)); R(1 - l, -1, 4, 1, fc(e, C.stDk));
    R(-5, -15, 10, 8, fc(e, C.st)); R(-5, -15, 10, 1, fc(e, C.stHi)); R(-5, -8, 10, 1, fc(e, C.stDk)); R(-3, -12, 4, 2, fc(e, C.stDk));
    R(-4, -20, 8, 5, fc(e, C.stDk)); R(-4, -20, 8, 1, fc(e, C.st)); R(0, -18, 4, 2, fc(e, C.eye)); R(-1, -23, 1, 3, fc(e, C.joint)); R(-2, -24, 3, 1, fc(e, C.eye));
    const aiming = e.st === 'aim';
    R(3, -13, 4, 3, fc(e, C.joint)); R(6, -14, aiming ? 6 : 4, 3, fc(e, C.gun)); if (aiming && e.t < 10 && (frame >> 1) % 2) R(12, -13, 2, 1, '#ffef8a');
    if (e.type === 'shield' && e.sh > 0) { R(6, -21, 4, 20, fc(e, C.haz)); for (let i = 0; i < 5; i++) R(6, -20 + i * 4, 4, 2, fc(e, C.hazDk)); R(9, -21, 1, 20, 'rgba(255,255,255,.35)'); }
  } else if (e.type === 'drone') {
    ctx.translate(x + 8, y + 5); droneSprite(e, frame); flushSP(e.flash > 0);
  } else if (false) {
    R(-7, -2, 14, 6, fc(e, C.st)); R(-7, -2, 14, 1, fc(e, C.stHi)); R(-5, 4, 10, 2, fc(e, C.stDk)); R(-2, 0, 4, 2, fc(e, C.eye));
    R(-1, -5, 2, 3, fc(e, C.joint)); const rw = (frame % 4 < 2) ? 16 : 8; R(-rw / 2, -6, rw, 1, 'rgba(220,225,255,.8)');
    R(-1, 6, 2, 2, fc(e, C.joint));
  } else if (e.type === 'turret') {
    ctx.translate(x + 8, y + 5);
    R(-8, 3, 16, 6, fc(e, C.stDk)); R(-8, 3, 16, 1, fc(e, C.st)); disc(0, 2, 5, fc(e, C.st)); R(-2, 1, 4, 2, fc(e, C.eye));
    ctx.rotate(e.ang); R(2, -1, 10, 3, fc(e, C.gun)); R(10, -1, 2, 3, fc(e, C.joint)); applyShake();
  } else if (e.type === 'hopper') {
    if (e.onGround) shadow(x + 5, y + 10, 8);
    ctx.translate(x + 5, y + 10); if (e.face < 0) ctx.scale(-1, 1); hopperSprite(e, frame); flushSP(e.flash > 0);
  } else if (false) {
    const sq = e.onGround ? 2 : 0;
    R(-3, -3 + sq, 6, 3 - sq, fc(e, C.joint)); disc(0, -6 + sq, 4, fc(e, '#c4372f')); R(-2, -8 + sq, 2, 2, fc(e, '#ff8a7a'));
    R(0, -11 + sq, 1, 2, '#3a3a3a'); if ((frame >> 2) % 2) R(0, -12 + sq, 1, 1, '#fff36a');
  } else if (e.type === 'tank') drawTank(e, x, y);
  else if (e.type === 'boss') drawBoss(e, x, y);
  ctx.restore();
}
function drawTank(e, x, y) {
  const shk = e.dying ? rand(-1, 1) : 0; ctx.translate(x + shk, y);
  const rc = e.recoil || 0, w = e.wheel;
  // exhaust stack
  O(56, 1, 3, 10, '#3a3f47'); D(56, 1, 3, 0.5, '#6b717c'); D(55.5, 1, 4, 1, '#2a2e36');
  if (frame % 9 === 0 && !e.dying && state === 'play') part({ x: e.x + 57.5, y: e.y, vx: rand(0.1, 0.4), vy: -0.5, life: 26, max: 26, size: 2, k: 'smoke' });
  // tracks
  O(1, 28, 64, 12, '#25262e'); D(1, 28, 64, 1, '#4a4c58'); D(1, 38.5, 64, 1.5, '#17181d');
  for (let i = 0; i < 32; i++) { const tx = 1 + (((i * 2 - Math.round(w * 2) / 2) % 64) + 64) % 64; D(sn(tx), 39, 1, 1, '#3a3c46'); D(sn(tx), 28, 1, 0.5, '#5a5d6a'); }
  for (let i = 0; i < 6; i++) {
    const wx = 8 + i * 10, a = w * 0.2 + i;
    OC(wx, 34, 4, '#4a4c58'); DC(wx, 34, 2.5, '#6b6e7e'); DC(wx, 34, 1, '#9a9cb0'); D(sn(wx + Math.cos(a) * 2.5 - 0.5), sn(34 + Math.sin(a) * 2.5 - 0.5), 1, 1, '#1a1b22');
  }
  // hull: a huge rusty barrel on its side
  O(6, 10, 56, 18, '#8a4b2f'); D(6, 10, 56, 2, '#c77447'); D(6, 12, 56, 1, '#a65f38'); D(6, 22.5, 56, 1.5, '#74402a'); D(6, 24, 56, 4, '#5e3020');
  for (let i = 0; i < 4; i++) { const bx = 12 + i * 13; D(bx, 10, 2, 18, '#5e3020'); D(bx, 10, 0.5, 18, '#c77447'); for (let r = 0; r < 4; r++) D(bx + 0.5, 12.5 + r * 4, 1, 1, '#d99a6a'); }
  D(20, 13, 0.5, 6, '#6e3a22'); D(33.5, 14, 0.5, 8, '#6e3a22'); D(48, 12.5, 0.5, 5, '#6e3a22');
  D(6, 20, 56, 1.5, C.haz); for (let i = 0; i < 14; i++) D(6 + i * 4, 20, 2, 1.5, C.hazDk);
  // turret, sensor, hatch with a pilot
  O(22, 0, 26, 11, C.st); D(22, 0, 26, 1, C.stHi); D(22, 9, 26, 2, C.stDk); D(46, 1, 2, 8, C.stDk);
  O(25, 3, 8, 3.5, '#1a1020'); D(sn(26 + (Math.sin(frame * 0.06) + 1) * 2), 3.5, 2, 2.5, C.eye);
  D(35, 2, 0.5, 0.5, C.stHi); D(44, 2, 0.5, 0.5, C.stHi); D(35, 7.5, 0.5, 0.5, C.stHi); D(44, 7.5, 0.5, 0.5, C.stHi);
  O(36, -3.5, 5, 3.5, C.stDk); D(36, -3.5, 5, 0.5, C.st); D(sn(37.5 - (Math.sin(frame * 0.05) > 0 ? 1 : 0)), -2, 1.5, 1, C.eye);
  LN(40, -3.5, 41.5, -6, 0.5, C.joint); DC(41.5, -6.5, 0.5, (frame >> 4) % 2 ? C.eye : '#5a2a30');
  O(34.5, -0.5, 8, 1, C.joint);
  // main gun with muzzle brake
  O(-8 + rc, 4, 31, 4, C.gun); D(-8 + rc, 4, 31, 1, C.gunHi); D(-8 + rc, 7, 31, 1, '#3a3f47'); D(4 + rc, 4, 1, 4, '#3a3f47'); D(14 + rc, 4, 1, 4, '#3a3f47');
  O(-11 + rc, 2.5, 4, 7, C.joint); D(-11 + rc, 2.5, 4, 1, '#55576a'); D(-10.5 + rc, 5, 1, 2, '#0d0d10');
  // hull machine gun
  O(-0.5, 15, 7, 4, C.joint); O(-3.5, 16, 3.5, 1.5, C.gun); D(-0.5, 15, 7, 0.5, '#55576a');
  if (e.mgN > 0 && e.mgT > 0 && (frame >> 1) % 2) DC(-4.5, 16.75, 1.5, '#ffef8a');
  flushSP(false);
  text('B-B', 41, 13.5, '#3a1a0c');
}
function drawBoss(e, x, y) {
  const shk = e.dying ? rand(-2, 2) : e.tele > 0 ? rand(-1, 1) : 0; ctx.translate(x + shk, y);
  const ph2 = e.hp < e.max / 2, t = frame;
  // exhaust stacks
  O(88, -9, 4, 17, '#3a3f47'); D(88, -9, 4, 0.5, '#6b717c'); O(96, -5, 4, 13, '#3a3f47'); D(96, -5, 4, 0.5, '#6b717c');
  if (t % (ph2 ? 4 : 7) === 0 && !e.dying && state === 'play') part({ x: e.x + (t % 2 ? 90 : 98), y: e.y - 9, vx: rand(0.1, 0.5), vy: -0.6, life: 34, max: 34, size: ph2 ? 3 : 2, k: 'smoke' });
  // legs: back pair darker, drawn first
  [1, 3, 0, 2].forEach((i) => {
    const lx = [12, 34, 80, 100][i], off = Math.sin(e.walk * 0.12 + i * 1.7) * 4, bk = i % 2 === 1;
    const up = bk ? '#2e2f4a' : C.joint, lo = bk ? '#3a3c62' : C.stDk;
    LN(lx, 54, lx + off * 0.5, 66, 4, up); D(sn(lx - 0.5 + off * 0.25), 57, 1, 7, bk ? '#55576a' : C.gunHi);
    LN(lx + off * 0.5, 66, lx + off, 80, 3, lo);
    OC(lx + off * 0.5, 66, 2, bk ? '#55576a' : C.st);
    O(sn(lx + off - 5), 80, 10, 4, up); D(sn(lx + off - 6), 83, 2, 1, up); D(sn(lx + off + 4), 83, 2, 1, up); D(sn(lx + off - 5), 80, 10, 0.5, lo);
    OC(lx, 56, 3, bk ? '#55576a' : C.st);
  });
  // hull and armour plates (some ripped off in phase 2, exposing wiring)
  O(4, 10, 104, 46, C.stDk); O(8, 6, 96, 5, C.st); D(8, 6, 96, 1, C.stHi); D(4, 53, 104, 3, C.joint);
  for (let i = 0; i < 6; i++) {
    const px = 12 + i * 16;
    if (ph2 && (i === 1 || i === 4)) {
      D(px, 13, 12, 38, '#1d1d2e');
      for (const [k, col] of [[0, '#ff5a5a'], [1, '#5af07a'], [2, '#59e0ff']]) for (let yy = 14; yy < 50; yy += 1) D(sn(px + 3 + k * 3 + Math.sin(yy * 0.4 + k) * 1.2), yy, 0.5, 1, col);
      if ((t + i * 13) % 24 === 0 && state === 'play') sparks(e.x + px + 6, e.y + 20 + (t % 20), 3, '#bfe8ff');
      continue;
    }
    D(px, 13, 12, 38, i % 2 ? '#56598a' : '#5d6094'); D(px, 13, 12, 0.5, '#8487bd'); D(px, 50.5, 12, 0.5, '#2b2c45'); D(px + 11.5, 13, 0.5, 38, '#3e4068');
    for (const [rx, ry] of [[1, 14.5], [10, 14.5], [1, 48.5], [10, 48.5]]) D(px + rx, ry, 1, 1, '#9a9cc8');
  }
  D(4, 30, 104, 4, C.haz); for (let i = 0; i < 26; i++) LN(5 + i * 4, 33.5, 7 + i * 4, 30.5, 1, C.hazDk, false);
  // core: glass dome, pulsing light, ring of bolts
  const pulse = 5 + Math.sin(t * 0.15) * 1.5, cc = ph2 ? '#ff4d5e' : '#59e0ff', cl = ph2 ? '#ffb0b8' : '#c8f6ff';
  OC(60, 24, 9.5, C.joint); DC(60, 24, 8, '#22233a'); DC(60, 24, pulse, cc); DC(60, 24, Math.max(1, pulse - 2.5), cl); D(57, 21, 2, 2, '#ffffff');
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; D(sn(60 + Math.cos(a) * 8.5 - 0.5), sn(24 + Math.sin(a) * 8.5 - 0.5), 1, 1, '#9a9cc8'); }
  // visor eye
  O(10, 17, 20, 7, C.joint); D(11, 18, 18, 5, '#1a1020');
  const sx = sn(13 + (Math.sin(t * 0.05) + 1) * 3); D(sx, 19, 8, 3, C.eye); D(sx + 1, 19, 2, 1, '#ffd0d6'); D(11, 20, 18, 0.5, 'rgba(255,255,255,.08)');
  // drill: spiral cone slung under the nose
  const ds = e.spin;
  for (let i = 0; i < 28; i++) {
    const hh = sn(8 * (i / 28)) + 0.5, band = Math.floor(i / 2 + ds) % 4 < 2;
    O(-24 + i, 62 - hh, 1, hh * 2, band ? '#c9ced8' : '#7c8290');
    if (hh > 1.5) D(-24 + i, 62 - hh, 1, 0.5, band ? '#f0f3f8' : '#9aa0ae');
  }
  O(2, 54, 8, 16, C.joint); D(2, 54, 8, 0.5, '#55576a'); D(3, 56, 1, 1, '#9a9cc8'); D(3, 67, 1, 1, '#9a9cc8');
  // cannon turret base
  O(52, -4, 24, 10, C.st); D(52, -4, 24, 1, C.stHi); D(52, 4, 24, 2, C.stDk);
  flushSP(false);
  const [cx, cy] = bossCannon(e), a = Math.atan2(player.y - cy, player.x - cx);
  ctx.save(); ctx.translate(64, -4); ctx.rotate(clamp(a, -Math.PI * 0.95, -Math.PI * 0.05));
  O(0, -2, 16, 4, C.gun); D(0, -2, 16, 1, C.gunHi); D(6, -2, 1, 4, '#3a3f47'); O(14, -3, 3, 6, C.joint); D(16, -1, 0.5, 2, '#0d0d10'); flushSP(false);
  ctx.restore();
  if (e.tele > 0 && (t >> 2) % 2) text('DUCK!', -10, 40, '#ffef8a');
}
function drawCage(c) {
  const x = Math.round(c.x - camX), y = Math.round(c.y);
  if (x < -30 || x > W + 30) return;
  drawNpcAt(x + 8, y + 19, 1, true);
  const bar = '#9aa2b0';
  LN(x + 8, y - 1, x + 8, y - 7, 0.5, '#6b717c'); D(x + 6.5, y - 8, 3, 1, '#6b717c');
  O(x, y, 16, 2, '#7c8493'); D(x, y, 16, 0.5, '#c0c6d0'); O(x, y + 18, 16, 2, '#4a505c'); D(x, y + 18, 16, 0.5, '#7c8493');
  for (let i = 0; i < 5; i++) { O(x + i * 3 + 1, y + 2, 1, 16, bar); D(x + i * 3 + 1, y + 2, 0.5, 16, '#d6dbe2'); }
  O(x + 6.5, y + 9.5, 3, 3, C.haz); D(x + 6.5, y + 9.5, 3, 0.5, '#ffe08a'); D(x + 7.5, y + 10.5, 1, 1, '#2a2a2a'); LN(x + 7, y + 9.5, x + 9, y + 9.5, 0.5, '#6b717c', false); D(x + 7, y + 8.5, 2, 0.5, '#6b717c');
  flushSP(c.flash > 0);
  if ((frame >> 5) % 2 === 0) textS('HELP', x - 1, y - 15, '#ffffff');
}
function drawProp(p) {
  const x = Math.round(p.x - camX), y = Math.round(p.y);
  if (x < -20 || x > W + 20) return;
  if (p.t === 'crate') {
    O(x, y, 14, 14, '#9b6a3c'); D(x, y, 14, 1.5, '#c08a52'); D(x, y + 12.5, 14, 1.5, '#6d4622'); D(x, y, 1.5, 14, '#86572d'); D(x + 12.5, y, 1.5, 14, '#86572d');
    D(x + 1.5, y + 5, 11, 0.5, '#6d4622'); D(x + 1.5, y + 9, 11, 0.5, '#6d4622');
    LN(x + 2.5, y + 11.5, x + 11.5, y + 2.5, 1.5, '#7a4e2a', false); LN(x + 2.5, y + 11, x + 11, y + 2.5, 0.5, '#c08a52', false);
    for (const [nx, ny] of [[0.5, 0.5], [13, 0.5], [0.5, 13], [13, 13]]) D(x + nx, y + ny, 0.5, 0.5, '#e0e0e0');
  } else {
    O(x, y + 0.5, 11, 15.5, '#c4372f'); D(x, y + 0.5, 11, 1, '#ff7a6a'); D(x + 4, y, 2.5, 0.5, '#555a66');
    D(x, y + 4, 11, 1, '#7a1e18'); D(x, y + 11.5, 11, 1, '#7a1e18'); D(x, y + 15, 11, 1, '#5a1410');
    D(x + 1.5, y + 1.5, 1, 13.5, '#e8564c'); D(x + 2.5, y + 1.5, 0.5, 13.5, '#f5806e'); D(x + 9, y + 1.5, 2, 13.5, '#8e2520');
    O(x + 2.5, y + 6, 6, 4.5, C.haz); D(x + 4.5, y + 7.5, 2, 2, '#2a2a2a'); D(x + 5, y + 6.5, 1, 1, '#2a2a2a');
  }
  flushSP(p.flash > 0);
}
function drawItem(it) {
  if (it.t > 960 && (frame >> 2) % 2) return;
  const x = Math.round(it.x - camX), y = Math.round(it.y + Math.sin(it.t * 0.1) * (it.onGround ? 1 : 0));
  if (it.onGround) shadow(x + 5.5, Math.round(it.y) + 11, 9);
  if (it.k === 'G') {
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + it.t * 0.05; O(sn(x + 5 + Math.cos(a) * 4.5 - 0.75), sn(y + 6 + Math.sin(a) * 4.5 - 0.75), 1.5, 1.5, '#c9d2dc'); }
    OC(x + 5, y + 6, 4, '#c9d2dc'); DC(x + 5, y + 6, 2, '#5d6472'); D(x + 3, y + 3.5, 1.5, 0.5, '#ffffff'); flushSP(false); return;
  }
  const col = ITEM_COL[it.k];
  O(x, y, 11, 11, col); D(x, y, 11, 1, 'rgba(255,255,255,.6)'); D(x, y + 9.5, 11, 1.5, 'rgba(0,0,0,.3)'); D(x + 1.5, y + 2, 8, 7, '#141820');
  const g = (it.t * 0.5) % 40; if (g < 11) D(x + g, y, 1, 11, 'rgba(255,255,255,.35)');
  flushSP(false);
  text(it.k, x + 4, y + 3, col);
}
// Debris chunk (k:'chunk'): a small outlined piece that tumbles, bounces once or twice, then fades.
function drawChunk(p) {
  if (p.life < 20 && (p.life >> 1) % 2) return;
  ctx.save(); ctx.translate(Math.round((p.x - camX) * 2) / 2, Math.round(p.y * 2) / 2); ctx.rotate(p.rot);
  O(-p.w / 2, -p.h / 2, p.w, p.h, p.col); if (p.hi) D(-p.w / 2, -p.h / 2, p.w, 0.5, p.hi); if (p.dot) D(-0.5, -0.5, 1, 1, p.dot);
  flushSP(false); ctx.restore();
}
function chunk(x, y, w, h, col, hi, dot) {
  part({ x, y, vx: rand(-1.8, 1.8), vy: rand(-3.6, -1.6), g: 0.16, life: irand(70, 100), max: 100, k: 'chunk', w, h, col, hi, dot, rot: rand(0, 6), vr: rand(-0.3, 0.3), bounces: 0 });
}
function robotDebris(e) {
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2, sh = e.type === 'shield';
  if (e.type === 'walker' || sh) {
    chunk(cx, e.y + 3, 6.5, 5, sh ? '#44466f' : C.stDk, sh ? '#6f72a8' : C.st, C.eye);
    chunk(cx + e.face * 4, cy, 6, 2.5, C.gun, C.gunHi);
    chunk(cx - 2, cy + 6, 2, 6, C.joint); chunk(cx + 2, cy + 6, 2, 6, C.joint);
    chunk(cx, cy, 5, 4, sh ? '#6f72a8' : C.st, sh ? '#a3a6d8' : C.stHi);
    if (sh && e.sh > 0) { chunk(cx + e.face * 6, cy - 4, 4.5, 9, C.haz, '#ffe08a'); chunk(cx + e.face * 6, cy + 4, 4.5, 9, C.haz, '#ffe08a'); }
  } else if (e.type === 'drone') {
    chunk(cx - 3, cy, 6, 3, C.st, C.stHi, C.eye); chunk(cx + 3, cy, 6, 3, C.st, C.stHi); chunk(cx, cy - 4, 7, 0.5, '#d0d6ff');
  } else if (e.type === 'turret') {
    chunk(cx, cy - 2, 10, 3, C.gun, C.gunHi); chunk(cx - 3, cy + 3, 8, 3, C.stDk, C.st); chunk(cx + 4, cy + 3, 5, 4, C.st, C.stHi, C.eye);
  }
  for (let i = 0; i < 3; i++) chunk(cx, cy, 1, 1, '#c9d0d8');
  for (let i = 0; i < 4; i++) part({ x: cx + rand(-4, 4), y: cy + rand(-4, 4), vx: rand(-0.3, 0.3), vy: rand(-0.8, -0.3), life: 40, max: 40, size: 2.5, k: 'smoke' });
}
function drawNpcAt(cx, by, face, sad, salute, walking) {
  ctx.save(); ctx.translate(Math.round(cx), Math.round(by)); if (face < 0) ctx.scale(-1, 1);
  npcSprite(frame, sad ? 'sad' : salute ? 'happy' : 'calm', salute, walking); flushSP(false);
  ctx.restore();
}
function drawBullets() {
  for (const b of bullets) {
    const x = Math.round(b.x - camX), y = Math.round(b.y);
    if (b.k === 'rivet') { if (b.horiz) R(x - 3, y - 1, 6, 2, '#fff3b0'); else R(x - 1, y - 3, 2, 6, '#fff3b0'); }
    else if (b.k === 'hmg') { const a = Math.atan2(b.vy, b.vx); R(x - Math.round(Math.cos(a) * 4), y - Math.round(Math.sin(a) * 4), 2, 2, '#ff9a4a'); R(x - 1, y - 1, 3, 3, '#ffe6a0'); }
    else if (b.k === 'pellet') { R(x - 1, y - 1, 2, 2, '#ffd0c0'); }
    else if (b.k === 'rocket') { ctx.save(); ctx.translate(x, y); ctx.rotate(b.ang); R(-4, -1, 7, 3, '#7ee06a'); R(3, -1, 2, 3, '#e8fff0'); R(-6, -1, 2, 3, frame % 2 ? '#ffb347' : '#fff3b0'); ctx.restore(); }
  }
  for (const g of grenades) { const x = Math.round(g.x - camX), y = Math.round(g.y); R(x - 2, y - 2, 4, 4, '#3e5a2e'); R(x - 1, y - 3, 2, 1, '#9aa2b0'); R(x + Math.round(Math.cos(g.spin) * 2), y + Math.round(Math.sin(g.spin) * 2), 1, 1, '#ffe08a'); }
  for (const b of ebullets) {
    const x = Math.round(b.x - camX), y = Math.round(b.y);
    if (b.k === 'bolt') { R(x - 3, y - 1, 6, 3, '#ff4d5e'); R(x - 2, y, 4, 1, '#ffd0d6'); }
    else if (b.k === 'orb') { disc(x, y, 3, (frame >> 1) % 2 ? '#ff4df0' : '#ff9af5'); disc(x, y, 1, '#fff'); }
    else if (b.k === 'shell') { R(x - 2, y - 2, 5, 5, '#2b2c35'); R(x - 1, y - 1, 2, 2, '#ff9a4a'); }
    else { R(x - 2, y - 2, 4, 5, '#2b2c35'); R(x - 1, y - 3, 2, 1, '#ff4d5e'); }
  }
}
function drawParts() {
  for (const p of parts) {
    const x = p.x - camX, y = p.y;
    if (p.k === 'fire') {
      const t = 1 - p.life / p.max, r = p.size * (0.6 + t * 0.9);
      const col = t < 0.15 ? '#fffbe0' : t < 0.35 ? '#ffd45a' : t < 0.6 ? '#ff7a33' : t < 0.8 ? '#a8402a' : 'rgba(70,60,60,.7)';
      disc(x, y, r, col);
    } else if (p.k === 'smoke') { const t = 1 - p.life / p.max; disc(x, y, p.size * (1 + t), 'rgba(140,140,150,' + (0.5 * (1 - t)).toFixed(2) + ')'); }
    else if (p.k === 'chunk') drawChunk(p);
    else R(Math.round(x), Math.round(y), p.size, p.size, p.col);
  }
}
function drawHud() {
  textS('1UP', 6, 6, '#ff7a33'); textS(String(score).padStart(7, '0'), 22, 6, '#ffffff');
  textS('HI ' + String(Math.max(best, score)).padStart(7, '0'), W - 6 - textW('HI 0000000') - 112, 6, '#ffd84a');
  for (let i = 0; i < lives; i++) {
    const x = 8 + i * 10;
    O(x, 15.5, 5.5, 4.5, C.skin); O(x - 0.5, 14, 6.5, 2, C.hair); D(x - 0.5, 15.5, 1.5, 2, C.hair); D(x - 0.5, 15.5, 6.5, 0.5, C.band);
    D(x + 3, 14.5, 1.5, 1, C.lens); D(x + 3.5, 17, 1, 1, '#1d1a2e'); O(x, 20, 5.5, 1, C.scarf); flushSP(false);
  }
  const wpn = WEAPONS[player.weapon];
  textS('ARMS', 6, 24, '#86e6d8'); textS(wpn.name, 26, 24, player.weapon === 'P' ? '#ffffff' : ITEM_COL[player.weapon]);
  textS(player.ammo === Infinity ? '--' : String(player.ammo), 26 + textW(wpn.name) + 5, 24, '#ffffff');
  textS('BOMB', 6, 32, '#86e6d8'); textS(String(player.bombs), 26, 32, '#ffffff');
  textS('SAVED ' + rescued + '/6', 6, 40, '#ffd23f');
  if (bossRef && !bossRef.dead) {
    const e = bossRef, frac = Math.max(0, e.hp) / e.max, bw = 160, bx = (W - bw) / 2;
    textS(e.type === 'boss' ? 'GRINDMAW' : 'BARRELBACK', bx, H - 16, '#ff8a8a');
    R(bx - 1, H - 9, bw + 2, 6, '#120a14'); R(bx, H - 8, Math.round(bw * frac), 4, frac < 0.5 ? '#ff4d5e' : '#ffb347');
  }
  if (goArrow > 0 && (frame >> 4) % 2) { textS('GO', W - 44, 80, '#ffd84a', 2); textS('>', W - 22, 80, '#ffd84a', 2); }
  if (banner) { const s = banner.t > 20 || (frame >> 2) % 2 ? 1 : 0; if (s) textC(banner.txt, 70, banner.col, 3); }
  if (warnT > 0) {
    const a = (frame >> 3) % 2;
    R(0, 74, W, 30, a ? 'rgba(200,20,30,.55)' : 'rgba(120,10,20,.45)'); textC('WARNING', 80, '#ffffff', 3);
    R(0, 74, W, 2, '#ffd84a'); R(0, 102, W, 2, '#ffd84a');
  }
  for (const f of floats) text(f.txt, Math.round(f.x - camX), Math.round(f.y), f.t % 6 < 3 ? '#ffffff' : '#ffd84a');
  if (state === 'play' && player.dead && lives === 0 && player.deadT < 60) textC('LAST LIFE LOST', 100, '#ff8a8a', 2);
}
let shX = 0, shY = 0;
function applyShake() { ctx.setTransform(SC, 0, 0, SC, shX * SC, shY * SC); }
function render() {
  shX = shakeT > 0 ? Math.round(rand(-shakeM, shakeM)) : 0; shY = shakeT > 0 ? Math.round(rand(-shakeM, shakeM)) : 0;
  ctx.setTransform(SC, 0, 0, SC, 0, 0);
  drawSky();
  applyShake();
  drawTerrain();
  if (state === 'title') { ctx.setTransform(SC, 0, 0, SC, 0, 0); R(0, 0, W, H, 'rgba(10,6,16,.25)'); return; }
  for (const p of props) drawProp(p);
  for (const c of cages) drawCage(c);
  for (const it of items) drawItem(it);
  for (const e of enemies) { drawEnemy(e); applyShake(); }
  for (const n of npcs) { if (n.onGround) shadow(n.x + 5 - camX, n.y + n.h, 8); drawNpcAt(n.x + 5 - camX, n.y + n.h, n.face, false, n.st === 'salute' || n.st === 'free', Math.abs(n.vx) > 0.1); }
  drawHero(player);
  drawBullets(); drawParts();
  ctx.setTransform(SC, 0, 0, SC, 0, 0);
  if (flashT > 0) R(0, 0, W, H, 'rgba(255,255,255,' + (flashT / 10).toFixed(2) + ')');
  drawHud();
}

/* ================================================================ flow + UI */
const ovs = ['ovTitle', 'ovPause', 'ovOver', 'ovClear'];
function showOverlay(id) { for (const o of ovs) document.getElementById(o).classList.toggle('hidden', o !== id); }
function startGame() {
  Snd.init(); resetLevel(); state = 'play'; showOverlay(null); Snd.music('field');
}
function togglePause() {
  if (state === 'play') { state = 'paused'; showOverlay('ovPause'); Snd.music(null); }
  else if (state === 'paused') { state = 'play'; showOverlay(null); Snd.init(); Snd.music(bossRef ? 'boss' : 'field'); }
}
function continueGame() {
  continues++; lives = 2; state = 'play'; showOverlay(null); respawn(); Snd.music(bossRef ? 'boss' : 'field');
}
function toggleMute() { const m = Snd.toggleMute(); document.getElementById('btnMute').setAttribute('aria-pressed', m ? 'true' : 'false'); }
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'start' || a === 'restart') startGame();
  else if (a === 'resume') togglePause();
  else if (a === 'continue') continueGame();
});
document.getElementById('btnMute').addEventListener('click', toggleMute);
document.getElementById('btnMute').setAttribute('aria-pressed', Snd.muted ? 'true' : 'false');
document.getElementById('btnPause').addEventListener('click', () => togglePause());
document.getElementById('btnFull').addEventListener('click', async () => {
  const st = document.getElementById('stage');
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else { await (st.requestFullscreen ? st.requestFullscreen() : st.webkitRequestFullscreen()); try { await screen.orientation.lock('landscape'); } catch (_) {} }
  } catch (_) {}
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') togglePause(); });
document.getElementById('bestLine').textContent = best ? '最高分 ' + best : '';

/* ---- touch controls ---- */
const stageEl = document.getElementById('stage');
function enableTouch() { document.body.classList.add('touch'); }
if (window.matchMedia && matchMedia('(pointer: coarse)').matches) enableTouch();
window.addEventListener('touchstart', enableTouch, { once: true, passive: true });
const stick = document.getElementById('stick'), knob = document.getElementById('knob');
let stickId = null;
function stickMove(e) {
  const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy; const max = r.width / 2, d = Math.hypot(dx, dy);
  if (d > max) { dx *= max / d; dy *= max / d; }
  knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  const t = max * 0.32;
  touchState.left = dx < -t ? 1 : 0; touchState.right = dx > t ? 1 : 0; touchState.up = dy < -t * 1.3 ? 1 : 0; touchState.down = dy > t * 1.3 ? 1 : 0;
}
function stickEnd() { stickId = null; knob.style.transform = ''; touchState.left = touchState.right = touchState.up = touchState.down = 0; }
stick.addEventListener('pointerdown', (e) => { e.preventDefault(); Snd.init(); stickId = e.pointerId; stick.setPointerCapture(e.pointerId); stickMove(e); });
stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) stickMove(e); });
stick.addEventListener('pointerup', stickEnd); stick.addEventListener('pointercancel', stickEnd);
for (const b of document.querySelectorAll('.tbtn')) {
  const k = b.dataset.k;
  const on = (e) => { e.preventDefault(); Snd.init(); touchState[k] = 1; b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (_) {} };
  const off = () => { touchState[k] = 0; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
stageEl.addEventListener('contextmenu', (e) => e.preventDefault());

/* ---- character line-up under the game (same sprite code, drawn on its own canvas) ---- */
const castCv = document.getElementById('cast');
const castCtx = castCv ? castCv.getContext('2d') : null;
function renderCast() {
  if (!castCtx) return;
  const mainCtx = ctx, mainCam = camX; ctx = castCtx; camX = 0;
  const CW = 384, CH = 64, GY = 54, slot = CW / 6;
  ctx.setTransform(SC, 0, 0, SC, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, CH); g.addColorStop(0, '#1b1424'); g.addColorStop(1, '#2a1a24'); ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
  R(0, GY, CW, CH - GY, '#3a2a24'); R(0, GY, CW, 0.5, '#7a4a2e');
  const t = frame, sx = (i) => Math.round(slot * i + slot / 2);
  // 阿铆: cycles through run / idle / aim-up
  const mode = Math.floor(t / 150) % 3;
  const hero = { x: sx(0) - 5, y: GY - 22, w: 10, h: 22, vx: mode === 0 ? 1.45 : 0, onGround: true, anim: t * 0.23, face: 1, aim: mode === 2 ? 'u' : 'f',
    weapon: ['P', 'H', 'S', 'R'][Math.floor(t / 450) % 4], crouch: false, inv: 0, dead: false, muzzle: (t % 10) < 3 && mode !== 0 ? 3 - (t % 10) : 0 };
  drawHero(hero);
  shadow(sx(1), GY, 8); drawNpcAt(sx(1), GY - (Math.abs(Math.sin(t * 0.12)) * 3), 1, false, (t % 200) > 120, false);
  const walker = { type: 'walker', x: sx(2) - 6, y: GY - 20, w: 12, h: 20, face: -1, anim: t * 0.12, onGround: true, vx: (t % 240) < 160 ? 0.5 : 0, st: (t % 240) < 160 ? 'walk' : 'aim', t: (t % 240) - 160, id: 3, flash: 0 };
  const shield = { type: 'shield', x: sx(3) - 7, y: GY - 22, w: 14, h: 22, face: -1, anim: t * 0.1, onGround: true, vx: 0.32, st: 'walk', id: 4, sh: 12, flash: 0 };
  const drone = { type: 'drone', x: sx(4) - 8, y: GY - 34 + Math.sin(t * 0.1) * 3, w: 16, h: 10, id: 5, flash: 0 };
  const hj = (t % 50) / 50, hop = hj < 0.5 ? Math.sin(hj * 2 * Math.PI) * 8 : 0;
  const hopper = { type: 'hopper', x: sx(5) - 5, y: GY - 10 - Math.max(0, hop), w: 10, h: 10, face: -1, onGround: hop <= 0.1, id: 6, flash: 0 };
  for (const e of [walker, shield, drone, hopper]) { drawEnemy(e); ctx.setTransform(SC, 0, 0, SC, 0, 0); }
  ctx = mainCtx; camX = mainCam;
}

/* ---- main loop ---- */
resetLevel(); state = 'title';
let last = performance.now(), acc = 0;
function loop(now) {
  acc += Math.min(100, now - last); last = now;
  while (acc >= 1000 / 60) { step(); acc -= 1000 / 60; }
  render();
  if (castCtx && (frame & 1) === 0 && castCv.getBoundingClientRect().top < innerHeight) renderCast();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Test/debug hook (read-only access is enough for the integration test; harmless for players).
window.__rustfire = {
  get state() { return state; }, get player() { return player; }, get camX() { return camX; }, get enemies() { return enemies; },
  get score() { return score; }, get rescued() { return rescued; }, get lockIdx() { return lockIdx; }, get boss() { return bossRef; },
  get counts() { return { bullets: bullets.length, ebullets: ebullets.length, parts: parts.length, items: items.length, npcs: npcs.length, cages: cages.length }; },
  step, render, startGame, keyState,
  warp(x) { camX = Math.min(x, LEVEL_W - W); player.x = camX + 60; player.y = 20; while (spawnIdx < SPAWNS.length && SPAWNS[spawnIdx].x < camX) spawnIdx++; while (lockIdx < LOCKS.length && LOCKS[lockIdx].x < camX) lockIdx++; },
  god(on) { player.inv = on ? 1e9 : 0; },
};
})();
