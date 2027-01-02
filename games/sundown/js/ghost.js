// 落日狂飙 — 影子计时赛：单人刷圈，跟自己最好的一趟和奖牌配速的影子车比
import * as THREE from '../vendor/three.module.min.js';
import { addFar } from './carmodel.js?v=d11dac6a';
import { M } from './world.js?v=d11dac6a';
import { clamp, wrapAngle } from './noise.js?v=d11dac6a';

export const MEDALS = [['金牌', '🥇', 0xffc531], ['银牌', '🥈', 0xd5e2ef], ['铜牌', '🥉', 0xe08a4a]];
const STEP = 0.2, PACE = [1.07, 1.17, 1.32], KEEP = 24, Q = [9, 9, 20, 10000, 2]; // 每 0.2 秒记一次 x z y 朝向 里程，压成 16 位整数
const PRE = 'sundown-ghost:' + M.id + ':', INDEX = 'sundown-ghosts';

// ---------- 存取：成绩跟着存档走，轨迹单独存，只留最近 24 条 ----------
const readIndex = () => { try { const a = JSON.parse(localStorage.getItem(INDEX) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
function saveTrack(key, tr) {
  const n = tr.length / 5, a = new Int16Array(tr.length); for (let i = 0; i < a.length; i++) a[i] = clamp(Math.round(tr[i] * Q[i % 5]), -32768, 32767);
  const b = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  const id = PRE + key, ix = readIndex().filter((k) => k !== id); ix.push(id);
  try { while (ix.length > KEEP) localStorage.removeItem(ix.shift()); localStorage.setItem(id, btoa(s)); localStorage.setItem(INDEX, JSON.stringify(ix)); } catch (_) { /* 存不下就只留成绩 */ }
  return n;
}
function loadTrack(key) {
  try {
    const s = atob(localStorage.getItem(PRE + key) || ''); if (s.length < 40 || s.length % 10) return null;
    const b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
    return Float32Array.from(new Int16Array(b.buffer), (v, i) => v / Q[i % 5]);
  } catch (_) { return null; }
}

// ---------- 影子车外观：整车一个网格，边缘发亮、里面半透明 ----------
function ghostMat(color) {
  return new THREE.ShaderMaterial({
    transparent: true, vertexColors: true, uniforms: { tint: { value: new THREE.Color(color) }, op: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec3 n, v, c; varying float h; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; c = color; h = position.y; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform vec3 tint; uniform float op, time; varying vec3 n, v, c; varying float h;
      void main(){ float f = pow(1. - abs(dot(normalize(n), normalize(v))), 1.5), l = dot(min(c, vec3(1.)), vec3(.333)), s = .88 + .12 * sin(h * 46. - time * 5.);
        gl_FragColor = vec4(tint * (.3 + .4 * l + .9 * f) * s + max(c - vec3(1.), vec3(0.)) * .8, op * (.34 + .16 * l + .5 * f));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
function label(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'), hex = '#' + new THREE.Color(color).getHexString();
  g.font = '800 34px system-ui,"PingFang SC","Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = Math.min(250, g.measureText(text).width + 40);
  g.fillStyle = 'rgba(16,10,30,.78)'; g.strokeStyle = hex; g.lineWidth = 3; g.beginPath(); g.roundRect(128 - w / 2, 6, w, 52, 26); g.fill(); g.stroke(); g.fillStyle = hex; g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.scale.set(2.8, 0.7, 1); s.position.y = 2.35; return s;
}

export function createGhosts({ scene, world, game, rec, routeAt }) {
  rec.tt ||= {};
  const keyOf = (id) => `${id}/${game.player.spec.key}${game.player.sim ? '' : '@a'}`; // 每台车、每种手感分开记
  /** 当前这台车在这条赛道的最好成绩 */
  const best = (id) => rec.tt[keyOf(id)] || null;

  function makeCar(spec, color, text, track, time) {
    const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.userData = { body: new THREE.Group(), wheels: [] }; addFar(g, spec, 0xbfc4cc);
    const tag = label(text, color), mat = ghostMat(color); g.add(tag); g.visible = false; scene.add(g);
    // 里程只增不减，才能反查「它到这里用了几秒」
    const n = track.length / 5, d = new Float32Array(n); let m = 0; for (let i = 0; i < n; i++) d[i] = m = Math.max(m, track[i * 5 + 4]);
    return { mesh: g, tag, mat, color, track, n, d, time, x: track[0], z: track[1], y: track[2] };
  }
  function pose(c, t) {
    const T = c.track, u = clamp(t / STEP, 0, c.n - 1), i = Math.min(c.n - 2, Math.floor(u)), f = u - i, at = (k, j) => T[clamp(k, 0, c.n - 1) * 5 + j];
    const cr = (j) => { const a = at(i - 1, j), b = at(i, j), e = at(i + 1, j), g = at(i + 2, j); return b + 0.5 * f * (e - a + f * (2 * a - 5 * b + 4 * e - g + f * (3 * (b - e) + g - a))); };
    c.x = cr(0); c.z = cr(1); const h = at(i, 3), hd = h + wrapAngle(at(i + 1, 3) - h) * f, y = at(i, 2) + (at(i + 1, 2) - at(i, 2)) * f;
    const sx = Math.sin(hd) * 1.4, cz = Math.cos(hd) * 1.4, a = world.groundY(c.x + sx, c.z + cz, y + 0.6), b = world.groundY(c.x - sx, c.z - cz, y + 0.6), g = (a + b) / 2;
    c.y = Math.max(y, g); c.mesh.position.set(c.x, c.y + 0.045, c.z); c.mesh.rotation.set(c.y - g < 0.4 ? -Math.atan2(a - b, 2.8) : 0, hd, 0);
  }
  /** 它开到里程 d 时用了几秒 */
  function timeAt(c, d) {
    let lo = 0, hi = c.n - 1; if (d >= c.d[hi]) return c.time; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c.d[m] <= d) lo = m; else hi = m - 1; }
    return (lo + clamp((d - c.d[lo]) / Math.max(0.01, c.d[lo + 1] - c.d[lo]), 0, 1)) * STEP;
  }

  // ---------- 配速：先在路宽里拉出一条走线，再按这台车的动力、刹车和抓地推算 ----------
  function line(route, offroad) {
    const R = route, n = R.n, e = new Float32Array(n), w = new Float32Array(n), X = new Float32Array(n), Z = new Float32Array(n), id = (i) => (R.closed ? (i + n) % n : clamp(i, 0, n - 1));
    for (let i = 0; i < n; i++) { const p = R.pts[i], q = offroad ? null : world.roadQuery(p.x, p.z, 1); w[i] = offroad ? 4 : q ? (q.road.kind === 'expwy' ? 2 : clamp(q.road.width / 2 - 1.7, 0.6, 4.2)) : 0.6; X[i] = p.x; Z[i] = p.z; }
    // 让走线尽量「直」：先按大间距拉，再逐级收细，得到外—内—外的过弯线
    for (const g of [10, 6, 3, 1]) for (let k = 0; k < 70; k++) for (let i = R.closed ? 0 : 1; i < (R.closed ? n : n - 1); i++) {
      const a = id(i - g), b = id(i + g), c = id(i - 2 * g), d = id(i + 2 * g), nx = -R.dz[i], nz = R.dx[i], ox = (4 * (X[a] + X[b]) - X[c] - X[d]) / 6 - X[i], oz = (4 * (Z[a] + Z[b]) - Z[c] - Z[d]) / 6 - Z[i];
      e[i] = clamp(e[i] + (ox * nx + oz * nz) * 0.8, -w[i], w[i]); X[i] = R.pts[i].x + nx * e[i]; Z[i] = R.pts[i].z + nz * e[i];
    }
    const len = new Float32Array(n), curv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const j = id(i + 1), a = id(i - 3), b = id(i + 3), h1 = Math.atan2(X[i] - X[a], Z[i] - Z[a]), h2 = Math.atan2(X[b] - X[i], Z[b] - Z[i]); len[i] = Math.hypot(X[j] - X[i], Z[j] - Z[i]); curv[i] = a === i || b === i ? 0 : Math.abs(wrapAngle(h2 - h1)) / Math.max(3, Math.hypot(X[b] - X[a], Z[b] - Z[a]) / 2); }
    return { X, Z, len, curv, n, id };
  }
  function pace(route, total, d0, P, offroad) {
    const s = P.spec, S = P.sim ? s.sim : null, L = line(route, offroad), n = L.n, cap = s.top * (offroad ? 0.62 + 0.38 * s.offroad : 1) * 0.96, lat = (S ? S.mu * 8.6 : s.grip * 1.5) * (offroad ? 0.8 : 1), br = S ? S.br * 0.75 : 13, v = new Float32Array(n);
    for (let i = 0; i < n; i++) v[i] = Math.min(cap, Math.sqrt(lat / Math.max(L.curv[i], 1e-4)));
    for (let k = 0; k < 2; k++) for (let i = n - 1; i >= 0; i--) { if (!route.closed && i === n - 1) continue; v[i] = Math.min(v[i], Math.sqrt(v[L.id(i + 1)] ** 2 + 2 * br * L.len[i])); }
    // 逐段积分，得到「第几秒开到哪」
    const pts = []; let i = 0, u = 1, t = 0; while (i < n - 1 && route.cum[i + 1] <= d0) i++;
    for (let k = i, lap = 0; ;) {
      const d = lap * route.len + route.cum[k]; pts.push([t, L.X[k], L.Z[k], d]); if (d >= total || (!route.closed && k >= n - 1)) break;
      const a = S ? Math.min(S.a0, S.pw / Math.max(u, 1)) * 0.85 : s.accel * 0.75 * Math.max(0.1, 1 - Math.pow(u / s.top, 1.7)), j = L.id(k + 1), u2 = Math.max(1, Math.min(v[j], Math.sqrt(u * u + 2 * a * L.len[k]))); t += L.len[k] / Math.max(1, (u + u2) / 2); u = u2; if (j < k) lap++; k = j;
    }
    return { pts, t };
  }
  function paceTrack(route, p, k) {
    const n = Math.ceil(p.t * k / STEP) + 1, tr = new Float32Array(n * 5), A = p.pts; let y, j = 0;
    for (let i = 0; i < n; i++) { const t = Math.min(p.t, i * STEP / k); while (j < A.length - 2 && A[j + 1][0] < t) j++; const a = A[j], b = A[j + 1], f = clamp((t - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1), x = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f; y = world.groundY(x, z, y); tr.set([x, z, y, Math.atan2(b[1] - a[1], b[2] - a[2]), a[3] + (b[3] - a[3]) * f], i * 5); }
    return tr;
  }

  return {
    best, keyOf,
    /** 比赛开始时调用，A.tt 就是这一趟的全部状态 */
    start(A, player) {
      const key = keyOf(A.def.id), len = Math.round(A.total), p = pace(A.route, A.total, A.pd, player, A.def.offroad), goals = PACE.map((k) => p.t * k);
      let b = rec.tt[key]; if (b && b.len !== len) { delete rec.tt[key]; b = null; } // 赛道改过，旧成绩不能再比
      const T = (A.tt = { key, len, goals, best: b, cars: [], log: [], delta: null, vs: '' }), tr = b && loadTrack(key);
      if (tr) { T.ref = makeCar(player.spec, 0x59c8ff, '我的最好', tr, b.t); T.cars.push(T.ref); T.vs = '自己'; }
      const next = b ? [2, 1, 0].find((i) => b.t > goals[i]) : 1; // 第一趟先追银牌，之后追还没拿到的下一块
      if (next !== undefined) { const c = makeCar(player.spec, MEDALS[next][2], MEDALS[next][0], paceTrack(A.route, p, PACE[next]), goals[next]); T.cars.push(c); if (!T.ref) { T.ref = c; T.vs = MEDALS[next][0]; } }
      T.next = next;
    },
    update(A, player, dt) {
      const T = A.tt, t = Math.max(0, A.t), run = !(A.countdown > 0);
      if (run && !A.finished) while (T.log.length / 5 * STEP <= t) T.log.push(player.x, player.z, player.y, wrapAngle(player.heading), A.pd);
      if (run && T.ref) T.delta = t - timeAt(T.ref, A.pd);
      for (const c of T.cars) {
        const F = c.mesh.userData.farMesh; if (F && F.material !== c.mat) { F.material = c.mat; F.visible = true; F.castShadow = false; F.renderOrder = 3; }
        pose(c, t); const K = game.camera.position, near = Math.min(clamp((Math.hypot(c.x - player.x, c.z - player.z) - 2.5) / 4, 0, 1), clamp((Math.hypot(c.x - K.x, c.z - K.z) - 5) / 4, 0, 1)), end = clamp((c.time - t) / 0.8 + 1, 0, 1), op = near * end;
        c.mat.uniforms.op.value = op; c.mat.uniforms.time.value += dt; c.tag.material.opacity = op; c.mesh.visible = op > 0.02;
      }
    },
    /** 冲线：算奖牌、存成绩和轨迹 */
    finish(A, time, player) {
      const T = A.tt, old = T.best, medal = T.goals.findIndex((g) => time <= g), isBest = !old || time < old.t, had = old ? old.m : -1;
      if (isBest) { T.log.push(player.x, player.z, player.y, wrapAngle(player.heading), A.total); rec.tt[T.key] = { t: Math.round(time * 1000) / 1000, m: medal, len: T.len }; saveTrack(T.key, T.log); }
      return { time, medal, isBest, old: old ? old.t : null, had, goals: T.goals };
    },
    end(A) { for (const c of A.tt.cars) { scene.remove(c.mesh); c.mat.dispose(); c.mesh.userData.farMesh?.geometry.dispose(); c.tag.material.map.dispose(); c.tag.material.dispose(); } A.tt.cars.length = 0; },
  };
}
