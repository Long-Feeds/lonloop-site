// 落日狂飙 — 真实造型车模：加载 scripts/sundown 生成的二进制网格并组装（半车网格镜像成整车）
import * as THREE from '../vendor/three.module.min.js';
import { wreckMats } from './damage.js?v=97aeb338';
import { badgeSet, badgeGeometry, capGeometry } from './badges.js?v=97aeb338';

const cache = new Map();
export const cabin = {}; // 坐进车里时要调亮的几种内饰材质
export const MODEL_V = 'f5fb7a06';
export async function loadModel(key, lod = 0, base = new URL('../models/', import.meta.url).href) {
  const id = key + lod;
  if (!cache.has(id)) cache.set(id, fetch(`${base}${key}${['', '.lod', '.far'][lod]}.bin?v=${MODEL_V}`).then((r) => { if (!r.ok) throw new Error('model ' + r.status); return r.arrayBuffer(); }).then((b) => parse(b, lod)).catch((e) => { cache.delete(id); throw e; }));
  const m = await cache.get(id); ready.set(id, m); return m;
}
const ready = new Map();
export const modelReady = (key, lod = 0) => ready.get(key + lod);
function parse(buf, lod) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x5344434d) throw new Error('bad model');
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), o = 8 + hl;
  const geos = {};
  for (const [name, p] of Object.entries(head.parts)) {
    const P = new Int16Array(buf, o + p.p, p.nv * 3), N = new Int8Array(buf, o + p.n, p.nv * 3), I = p.w ? new Uint32Array(buf, o + p.i, p.ni) : new Uint16Array(buf, o + p.i, p.ni);
    const solo = name.startsWith('w_') || name.startsWith('L_'), k = solo ? 1 : 2, pos = new Float32Array(p.nv * 3 * k), nor = new Float32Array(p.nv * 3 * k), idx = new Uint32Array(p.ni * k);
    for (let i = 0; i < p.nv * 3; i++) { pos[i] = P[i] * head.scale; nor[i] = N[i] / 127; }
    idx.set(I);
    if (!solo) {
      for (let i = 0, j = p.nv * 3; i < p.nv * 3; i += 3, j += 3) { pos[j] = -pos[i]; pos[j + 1] = pos[i + 1]; pos[j + 2] = pos[i + 2]; nor[j] = -nor[i]; nor[j + 1] = nor[i + 1]; nor[j + 2] = nor[i + 2]; }
      for (let i = 0; i < p.ni; i += 3) { idx[p.ni + i] = I[i] + p.nv; idx[p.ni + i + 1] = I[i + 2] + p.nv; idx[p.ni + i + 2] = I[i + 1] + p.nv; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere(); geos[name] = g;
  }
  return { meta: head.meta, geos, lod };
}

const S = (o) => new THREE.MeshStandardMaterial(o), PH = (o) => new THREE.MeshPhysicalMaterial(o);
const shared = {};
function mats(q) {
  if (shared[q]) return shared[q];
  const hi = q !== 'low', gl = hi ? PH : S, cc = hi ? { clearcoat: 1, clearcoatRoughness: 0.03 } : {};
  return (shared[q] = {
    glass: hi ? PH({ color: 0x080b0e, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.74, ...cc }) : S({ color: 0x07090c, roughness: 0.04 }),
    // 车身内壁：只画背面的纯黑，透过车窗看进去才是一个封闭的座舱
    inner: (cabin.inner = new THREE.MeshBasicMaterial({ color: 0x050607, side: THREE.BackSide })),
    i_dash: cabin.dash = S({ color: 0x1a1c20, roughness: 0.85 }), i_floor: S({ color: 0x0a0b0c, roughness: 1 }), i_screen: S({ color: 0x05070a, roughness: 0.2, emissive: 0x2f6fb0, emissiveIntensity: 0.55 }),
    L_wheel: cabin.wheel = S({ color: 0x15171a, roughness: 0.6 }), L_dash: cabin.dash2 = S({ color: 0x17191c, roughness: 0.8 }), L_suit: S({ color: 0x23272e, roughness: 0.9 }), L_glove: S({ color: 0x101113, roughness: 0.8 }), L_helmet: gl({ color: 0xe9ecef, roughness: 0.25, ...cc }), L_visor: gl({ color: 0x0b0e14, roughness: 0.06, metalness: 0.3, ...cc }),
    black: gl({ color: 0x08090a, roughness: 0.22, metalness: 0.0, ...cc }),
    trim: S({ color: 0x0c0d0e, roughness: 0.78, metalness: 0 }),
    gap: S({ color: 0x050505, roughness: 1, metalness: 0 }),
    carbon: gl({ color: 0x14161a, roughness: 0.38, metalness: 0.2, ...cc }),
    chrome: S({ color: 0xd8dade, roughness: 0.16, metalness: 1 }),
    housing: S({ color: 0x1a1c20, roughness: 0.35, metalness: 0.7 }),
    lens: gl({ color: 0xffffff, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, ...cc }),
    redlens: gl({ color: 0x1c0204, roughness: 0.06, metalness: 0, ...cc }),
    plate: S({ color: 0xf2f3f4, roughness: 0.5 }),
    w_tire: S({ color: 0x0e0f10, roughness: 0.88 }),
    w_barrel: S({ color: 0x0b0c0d, roughness: 0.5, metalness: 0.6 }),
    w_disc: S({ color: 0x8d9096, roughness: 0.34, metalness: 1 }),
  });
}

// 简模的车轮合成一个网格（顶点色区分轮胎 / 轮毂 / 碟盘），每个轮子只画一次
function mergedWheel(model, ax, colors) {
  model.wheelCache = model.wheelCache || {};
  const id = ax + ':' + colors.rim; if (model.wheelCache[id]) return model.wheelCache[id];
  const P = [], N = [], C = [], I = [], c = new THREE.Color(); let base = 0;
  for (const part of ['tire', 'rim', 'face', 'disc']) {
    const g = model.geos[`w_${part}_${ax}`]; if (!g) continue;
    c.setHex(colors[part]); const p = g.attributes.position.array, n = g.attributes.normal.array, k = p.length / 3;
    for (let i = 0; i < p.length; i++) { P.push(p[i]); N.push(n[i]); }
    for (let i = 0; i < k; i++) C.push(c.r, c.g, c.b);
    for (const i of g.index.array) I.push(i + base);
    base += k;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  return (model.wheelCache[id] = g);
}
// 远景车：整台车（含四个轮子）合成一个网格、一次绘制，约 6000 个三角形；颜色超过 1 的部分当作自发光（车灯）
let farMat = null;
export function addFar(root, spec, color) {
  if (!spec.model) return root; const D = root.userData;
  D.setFar = (on) => { if (!D.farMesh) return; if (D.isFar === on) return; D.isFar = on; D.farMesh.visible = on; D.body.visible = !on; D.wheels.forEach((w) => (w.steer.visible = !on)); };
  loadModel(spec.model, 2).then((model) => {
    farMat = farMat || (() => { const m = S({ vertexColors: true, roughness: 0.34, metalness: 0.18 }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += max(vColor - vec3(1.), vec3(0.));'); }; return m; })();
    const st = model.meta.style || {}, dark = 0x0a0b0c, C = { paint: color, accent: st.accent ?? 0x222428, chrome: 0xb8bcc2, glass: 0x0a0d11, w_rim: st.rim ?? 0x121315, w_face: st.face ?? 0xc9ccd1, w_tire: 0x0e0f10 }, P = [], N = [], K = [], c = new THREE.Color();
    const put = (g, hexs, fx, dx = 0, dy = 0, dz = 0) => { const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index.array; if (Array.isArray(hexs)) c.setRGB(...hexs); else c.setHex(hexs); for (let t = 0; t < ix.length; t += 3) for (const q of fx < 0 ? [0, 2, 1] : [0, 1, 2]) { const i = ix[t + q] * 3; P.push(p[i] * fx + dx, p[i + 1] + dy, p[i + 2] + dz); N.push(n[i] * fx, n[i + 1], n[i + 2]); K.push(c.r, c.g, c.b); } };
    const M = model.meta, R = M.R2 || [M.wheelR, M.wheelR];
    for (const [name, g] of Object.entries(model.geos)) {
      const w = name.split('_'); if (name.startsWith('decal_')) continue;
      if (w[0] === 'w') { const ax = +w[2], col = C['w_' + w[1]] ?? dark; for (const sx of [-1, 1]) put(g, col, sx, sx * M.track[ax], R[ax], ax ? M.zr_ : M.zf); } else put(g, name === 'drl' ? [2.2, 2.3, 2.5] : name === 'tail' ? [1.9, 0.05, 0.07] : name === 'sirenA' ? 0x5a0a10 : name === 'sirenB' ? 0x0a1450 : C[name] ?? dark, 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, farMat); m.visible = false; m.castShadow = true; root.add(m); D.farMesh = m;
  }).catch(() => {});
  return root;
}
let blobTex = null, wheelMat = null;
function contactShadow(L, W) {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
    g.filter = 'blur(13px)'; g.fillStyle = '#000'; g.fillRect(27, 26, 74, 204); g.fillRect(27, 26, 74, 204);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.55, L * 1.22).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.position.y = 0.035; m.renderOrder = 1; m.name = 'blob'; return m;
}
const plateCache = {};
function plateMat(text) {
  if (plateCache[text]) return plateCache[text];
  const c = document.createElement('canvas'); c.width = 256; c.height = 76; const g = c.getContext('2d');
  g.fillStyle = '#f4f5f6'; g.fillRect(0, 0, 256, 76); g.strokeStyle = '#23262b'; g.lineWidth = 3; g.strokeRect(4, 4, 248, 68);
  g.fillStyle = '#15171b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 44px "Helvetica Neue",Arial,sans-serif'; g.fillText(text, 128, 41, 226);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (plateCache[text] = S({ map: t, roughness: 0.5 }));
}

// 先返回空骨架，网格到货后自动装上；接口（wheels / body / tailMat / headMat / paint）从一开始就可用
export function buildModelCar(spec, { color, lod = 0, quality = 'high', blob = true, plate, wreck = false } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const wheels = [0, 1, 2, 3].map(() => { const steer = new THREE.Group(), spin = new THREE.Group(); steer.add(spin); root.add(steer); return { steer, spin }; });
  const hi = quality !== 'low';
  const own = {
    drl: S({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 0.9 }),
    tail: S({ color: 0x5a0508, emissive: 0xff1420, emissiveIntensity: 0.5, roughness: 0.3 }),
    paint: hi ? PH({ clearcoat: 1, clearcoatRoughness: 0.03 }) : S({}),
    sirenA: new THREE.MeshBasicMaterial({ color: 0x2a0204 }), sirenB: new THREE.MeshBasicMaterial({ color: 0x03082a }),
  };
  if (wreck) { own.glass = mats(quality).glass.clone(); root.userData.wreckU = wreckMats(own); } // 玩家自己的车：掉漆、裂纹、碎灯画在材质上
  Object.assign(root.userData, { wheels, body, tailMat: own.tail, headMat: own.drl, paint: own.paint, siren: spec.police ? { red: own.sirenA, blue: own.sirenB } : undefined, detailed: true });
  const fill = (m) => { install(root, m, own, { color, quality, blob, plate: plate ?? spec.plate }); root.userData.ready = true; };
  const have = modelReady(spec.model, lod);
  if (have) fill(have); else root.userData.loading = loadModel(spec.model, lod).then(fill).catch((e) => console.warn('车模加载失败', spec.model, e));
  return root;
}

function install(root, model, own, { color, quality, blob, plate }) {
  const { meta, geos, lod } = model, base = mats(quality), hi = quality !== 'low', st = meta.style || {};
  const { body, wheels } = root.userData;
  own.paint.color.setHex(color ?? st.paint ?? 0x3aa7c9); own.paint.roughness = hi ? 0.36 : 0.28; own.paint.metalness = st.metal ?? 0.35;
  const M = {
    ...base, ...own,
    accent: S({ color: st.accent ?? 0x222428, roughness: 0.35, metalness: 0.2 }),
    w_rim: S({ color: st.rim ?? 0x121315, roughness: 0.3, metalness: 0.75 }),
    w_face: S({ color: st.face ?? 0xc9ccd1, roughness: 0.22, metalness: 0.95 }),
    w_line: S({ color: st.line ?? 0xf2c200, roughness: 0.6 }),
    caliper: S({ color: st.caliper ?? 0xf4b800, roughness: 0.4 }),
    i_seat: S({ color: st.seat ?? 0x24272c, roughness: 0.8 }),
  };
  const driver = (root.userData.driver = []), marks = !lod && badgeSet(meta.key, meta.decals || {});
  if (marks) { const m = new THREE.Mesh(badgeGeometry(model, marks), marks.mat); m.renderOrder = 1; m.name = 'badges'; body.add(m); }
  for (const [name, g] of Object.entries(geos)) {
    if (name.startsWith('w_') || name.startsWith('decal_')) continue;
    if (/^[iL]_/.test(name) && !hi) continue;
    const m = new THREE.Mesh(g, M[name] || M.black); m.name = name;
    if (name === 'paint' || name === 'glass' || name === 'carbon') { m.castShadow = true; m.material.shadowSide = THREE.FrontSide; } // 车底是敞开的，默认只投背面会让影子只剩一圈
    if (name === 'lens') m.renderOrder = 2;
    if (name === 'glass' && hi) m.renderOrder = 1;
    if (/^L_(suit|helmet|visor|glove)$/.test(name)) driver.push(m);
    if (hi && !lod && (name === 'paint' || name === 'black' || name === 'carbon' || name === 'accent')) body.add(new THREE.Mesh(g, M.inner));
    body.add(m);
  }
  const R = meta.R2 || [meta.wheelR, meta.wheelR];
  [[0, -1, meta.zf], [0, 1, meta.zf], [1, -1, meta.zr_], [1, 1, meta.zr_]].forEach(([ax, sx, z], i) => {
    const { steer, spin } = wheels[i]; steer.position.set(sx * meta.track[ax], R[ax], z);
    if (lod) {
      wheelMat = wheelMat || S({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
      const w = new THREE.Mesh(mergedWheel(model, ax, { tire: 0x0e0f10, rim: st.rim ?? 0x121315, face: st.face ?? 0xc9ccd1, disc: 0x6d7076 }), wheelMat); w.scale.x = sx; w.castShadow = true; spin.add(w); return;
    }
    for (const [name, g] of Object.entries(geos)) {
      const k = name.split('_'); if (k[0] !== 'w' || +k[2] !== ax) continue;
      const cal = k[1] === 'caliper', w = new THREE.Mesh(g, cal ? M.caliper : M['w_' + k[1]]); w.scale.x = sx; if (k[1] === 'tire') w.castShadow = true;
      (cal ? steer : spin).add(w);
    }
  });
  if (marks?.cap) wheels.forEach(({ spin }, i) => { const m = new THREE.Mesh(capGeometry(model, i >> 1, marks.cap), marks.mat); if (i % 2 === 0) m.rotation.y = Math.PI; m.renderOrder = 1; spin.add(m); });
  if (plate && !lod) for (const [y, z, front] of meta.plates || []) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.115), plateMat(plate)); m.position.set(0, y, z); if (!front) m.rotation.y = Math.PI; body.add(m); }
  if (blob) root.add(contactShadow(meta.L, meta.W));
  root.userData.meta = meta;
}
