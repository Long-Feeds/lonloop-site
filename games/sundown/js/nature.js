// 落日狂飙 — 自然景物：地表材质、树（叶片贴图 + 远近两级 + 随风摆）、车边的草
import * as THREE from '../vendor/three.module.min.js';
import { rng, clamp } from './noise.js?v=d11dac6a';

export const wind = { value: 0 }, gust = { value: 1 }; // gust：风大时树摇得更厉害
const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

// ---------- 地表：整张地图的底色 + 两层重复细节 ----------
function detailCanvas() {
  return cv(512, 512, (g, S) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); const r = rng(31);
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, R = 20 + r() * 60, v = r() < 0.5 ? 60 : 200; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, R); q.addColorStop(0, `rgba(${v},${v},${v},.16)`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(x + ox - R, y + oy - R, R * 2, R * 2); } }
    for (let i = 0; i < 15000; i++) { const x = r() * S, y = r() * S, a = -Math.PI / 2 + (r() - 0.5) * 2.2, l = 3 + r() * 8, v = 60 + r() * 150 | 0; g.strokeStyle = `rgba(${v},${v},${v},.42)`; g.lineWidth = 0.8 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  });
}
export function groundMaterial(canvas, size) {
  const map = tex(canvas), det = tex(detailCanvas(), true); det.colorSpace = THREE.NoColorSpace; map.generateMipmaps = true;
  const m = new THREE.MeshLambertMaterial({ map });
  m.onBeforeCompile = (s) => {
    s.uniforms.det = { value: det };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D det;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 gw = vMapUv * ${size.toFixed(1)};
        float d1 = texture2D(det, gw / 4.3).r, d2 = texture2D(det, gw.yx / 31.0).r, d3 = texture2D(det, gw / 190.0).r;
        diffuseColor.rgb *= (0.42 + d1 * 1.16) * (0.62 + d2 * 0.76) * (0.72 + d3 * 0.56);
        float gr = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 9.0, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.1, 0.72), gr * clamp((d2 + d3 - 0.98) * 2.4, 0.0, 0.65));`);
  };
  return m;
}

// ---------- 树：一张图集里放阔叶、松针、竹叶、棕榈叶和树皮 ----------
let atlas = null;
function treeAtlas() {
  if (atlas) return atlas;
  const c = cv(1024, 512, (g) => {
    const r = rng(77);
    const leafCard = (ox, oy, S, n, draw) => { g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * S * 0.43; draw(ox + S / 2 + Math.cos(a) * d, oy + S / 2 + Math.sin(a) * d, i / n, a); } g.restore(); };
    // 阔叶：一簇簇小叶，下暗上亮
    leafCard(0, 0, 256, 620, (x, y, k, a) => { const l = 17 + k * 24 + r() * 13; g.fillStyle = `hsl(${80 + r() * 28},${30 + r() * 16}%,${l}%)`; g.save(); g.translate(x, y); g.rotate(a + r() * 2); g.beginPath(); g.ellipse(0, 0, 9 + r() * 6, 4 + r() * 3, 0, 0, 7); g.fill(); g.restore(); });
    // 松针：放射状细针
    leafCard(256, 0, 256, 150, (x, y, k) => { const l = 14 + k * 20 + r() * 10; g.strokeStyle = `hsl(${96 + r() * 26},${24 + r() * 14}%,${l}%)`; g.lineWidth = 1.7; for (let i = 0; i < 15; i++) { const b = r() * 6.283, n = 12 + r() * 14; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * n, y + Math.sin(b) * n + 4); g.stroke(); } });
    // 竹叶：细长下垂
    leafCard(512, 0, 256, 420, (x, y, k) => { g.fillStyle = `hsl(${72 + r() * 20},${34 + r() * 14}%,${22 + k * 22 + r() * 10}%)`; g.save(); g.translate(x, y); g.rotate(1.57 + (r() - 0.5) * 1.6); g.beginPath(); g.ellipse(0, 0, 14 + r() * 8, 2.4 + r() * 1.4, 0, 0, 7); g.fill(); g.restore(); });
    // 棕榈叶：一根主脉两排细叶（横放）
    g.save(); g.translate(768, 128); g.strokeStyle = '#6d7a35'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(250, 0); g.stroke(); for (let i = 0; i < 74; i++) { const x = 8 + i * 3.3, n = 100 * Math.sin(Math.min(1, (i + 6) / 40) * 1.57) * (1 - Math.pow(i / 80, 3)); for (const s of [-1, 1]) { g.strokeStyle = `hsl(${84 + r() * 18},45%,${28 + r() * 22}%)`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + 12, s * n * 0.6, x + 34, s * n); g.stroke(); } } g.restore();
    // 树皮
    g.fillStyle = '#6e5a48'; g.fillRect(0, 256, 256, 256); for (let i = 0; i < 900; i++) { const v = 50 + r() * 80 | 0; g.fillStyle = `rgba(${v + 14},${v},${v - 14 < 0 ? 0 : v - 14},.5)`; g.fillRect(r() * 256, 256 + r() * 256, 2 + r() * 3, 12 + r() * 40); }
    g.fillStyle = '#7f9a4a'; g.fillRect(256, 256, 128, 256); g.fillStyle = 'rgba(60,80,30,.7)'; for (let y = 262; y < 512; y += 28) g.fillRect(256, y, 128, 3);
    // 草
    for (let i = 0; i < 150; i++) { const u = r(), x = 412 + u * 200, h = (70 + r() * 165) * (0.32 + 0.68 * Math.sin(u * 3.1416)), b = (u - 0.5) * 70 + (r() - 0.5) * 40; g.strokeStyle = `hsl(${62 + r() * 32},${26 + r() * 18}%,${20 + r() * 24}%)`; g.lineWidth = 3 + r() * 3; g.beginPath(); g.moveTo(x, 512); g.quadraticCurveTo(x + b * 0.2, 512 - h * 0.6, x + b, 512 - h); g.stroke(); }
    // 稻茬 / 稻丛
    for (let i = 0; i < 170; i++) { const x = 660 + (i % 5) * 46 + (r() - 0.5) * 34, h = (80 + r() * 100) * (0.45 + 0.55 * Math.sin((i % 5 + 0.5) / 5 * 3.1416)), b = (i % 5 - 2) * 12 + (r() - 0.5) * 30; g.strokeStyle = `hsl(${46 + r() * 22},${40 + r() * 14}%,${32 + r() * 20}%)`; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 512); g.quadraticCurveTo(x, 512 - h * 0.7, x + b, 512 - h); g.stroke(); }
  });
  // 透明处补上叶子的颜色，避免缩小后出现白边
  const g = c.getContext('2d'), im = g.getImageData(0, 0, 1024, 512), D = im.data; for (let i = 0; i < D.length; i += 4) if (D[i + 3] < 200) { const y = (i >> 2) >> 10; D[i] = y > 256 ? 120 : 62; D[i + 1] = y > 256 ? 118 : 84; D[i + 2] = y > 256 ? 62 : 38; if (D[i + 3] < 8) D[i + 3] = 1; }
  g.putImageData(im, 0, 0);
  atlas = tex(c); atlas.anisotropy = 4; return atlas;
}
const REG = { leaf: [0, 0.5, 0.25, 1], pine: [0.25, 0.5, 0.5, 1], bamboo: [0.5, 0.5, 0.75, 1], palm: [0.75, 0.5, 1, 1], bark: [0.02, 0.02, 0.23, 0.48], stem: [0.26, 0.02, 0.36, 0.48], grass: [0.385, 0, 0.625, 0.5], rice: [0.63, 0, 0.88, 0.5] };

function builder() {
  const P = [], N = [], U = [], C = [], I = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const B = {
    /** 一张叶片：中心、朝向（法线）、尺寸；light 是顶点亮度 */
    card(c, ax, ay, w, h, [ra, rb, rc, rd], nor, l0, l1) { const k = P.length / 3, reg = [ra + 0.006, rb + 0.006, rc - 0.006, rd - 0.006]; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(c.x + ax.x * u * w + ay.x * v * h, c.y + ax.y * u * w + ay.y * v * h, c.z + ax.z * u * w + ay.z * v * h); N.push(nor.x, nor.y, nor.z); U.push(u < 0 ? reg[0] : reg[2], v < 0 ? reg[1] : reg[3]); const l = v < 0 ? l0 : l1; C.push(l, l, l); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); },
    tube(r0, r1, y0, y1, seg, reg, lean = 0) { const k = P.length / 3; for (let i = 0; i <= seg; i++) for (const [r, y, v] of [[r0, y0, 0], [r1, y1, 1]]) { const t = i / seg * 6.2832; n.set(Math.cos(t), 0, Math.sin(t)); P.push(n.x * r + lean * v, y, n.z * r); N.push(n.x, 0.2, n.z); U.push(reg[0] + (reg[2] - reg[0]) * i / seg, v ? reg[3] : reg[1]); C.push(0.85, 0.85, 0.85); } for (let i = 0; i < seg; i++) { const q = k + i * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } },
    crown(r, cnt, cy, rx, ry, size, reg, flat = 0) { for (let i = 0; i < cnt; i++) { const y = 1 - 2 * (i + 0.5) / cnt, t = i * 2.39996 + r() * 0.4, q = Math.sqrt(1 - y * y), k = 0.62 + r() * 0.3; const c = new THREE.Vector3(Math.cos(t) * q * rx * k, cy + y * ry * k, Math.sin(t) * q * rx * k); n.set(Math.cos(t) * q, y * 0.9 + 0.35, Math.sin(t) * q).normalize(); a.set(-Math.sin(t), (r() - 0.5) * 0.5, Math.cos(t)).normalize(); b.crossVectors(a, n).normalize(); if (b.y < 0) b.negate(); if (flat) b.lerp(new THREE.Vector3(Math.cos(t), -0.3, Math.sin(t)), flat).normalize(); const l = 0.58 + (y * 0.5 + 0.5) * 0.52, s = size * (0.85 + r() * 0.35); B.card(c, a, b, s, s, reg, n.clone(), l * 0.82, l * 1.06); } },
    done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g; },
  };
  return B;
}
/** 每个树种两份几何：近处叶片多，远处叶片少而大 */
const SPECIES = {
  broad(far) { const B = builder(), r = rng(5); B.tube(0.34, 0.16, -0.4, 3.6, far ? 3 : 6, REG.bark); if (far) { B.crown(r, 8, 5.2, 2.6, 2.3, 2.15, REG.leaf); } else { B.crown(r, 20, 5.3, 2.9, 2.4, 1.35, REG.leaf); B.crown(r, 9, 6.6, 1.7, 1.3, 1.2, REG.leaf); B.crown(r, 7, 4.2, 2.2, 0.9, 1.1, REG.leaf); } return B.done(); },
  pine(far) { const B = builder(), r = rng(9); B.tube(0.27, 0.07, -0.4, far ? 7.5 : 9.4, far ? 3 : 5, REG.bark); if (far) { B.crown(r, 5, 4.6, 2.2, 1.2, 1.9, REG.pine, 0.3); B.crown(r, 4, 7.9, 1.3, 1.5, 1.6, REG.pine, 0.2); } else for (const [y, w, c] of [[3.4, 2.7, 9], [5.1, 2.3, 8], [6.7, 1.8, 7], [8.2, 1.2, 5], [9.5, 0.6, 3]]) B.crown(r, c, y, w, 0.7, 1.15 + w * 0.12, REG.pine, 0.45); return B.done(); },
  bamboo(far) { const B = builder(), r = rng(12); for (let i = 0; i < (far ? 2 : 6); i++) { const a = i * 1.05, d = far ? 0.3 : 0.9, x = Math.cos(a) * d, z = Math.sin(a) * d, k = B.done; void k; B.tube(0.07 + (far ? 0.05 : 0), 0.03, -0.3, 8.5, 3, REG.stem, x); void z; } B.crown(r, far ? 5 : 15, 5.6, 1.7, 3.1, far ? 1.9 : 1.15, REG.bamboo, 0.1); B.crown(r, far ? 4 : 13, 8.6, 1.35, 2.5, far ? 1.7 : 1.05, REG.bamboo, 0.1); return B.done(); },
  palm(far) { const B = builder(), n = far ? 5 : 10; B.tube(0.26, 0.17, -0.4, 8, far ? 3 : 6, REG.bark); for (let i = 0; i < n; i++) { const t = i / n * 6.2832 + (i % 2) * 0.25, d = i % 2 ? 0.5 : 0.12, ax = new THREE.Vector3(Math.cos(t), -d, Math.sin(t)).normalize(), ay = new THREE.Vector3(-Math.sin(t), 0, Math.cos(t)), c = new THREE.Vector3(0, 8.05, 0).addScaledVector(ax, 2); B.card(c, ax, ay, 2.1, far ? 1.3 : 0.95, REG.palm, new THREE.Vector3(Math.cos(t) * 0.3, 0.95, Math.sin(t) * 0.3), 0.95, 1.05); } return B.done(); },
};
let leafMat = null;
export function foliageMaterial() {
  if (leafMat) return leafMat;
  leafMat = new THREE.MeshLambertMaterial({ map: treeAtlas(), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide });
  leafMat.onBeforeCompile = (s) => {
    s.uniforms.wind = wind; s.uniforms.gust = gust;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind, gust;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17, sw = max(0.0, position.y - 1.5) * 0.012 * gust;
        transformed.x += sin(wind * 1.5 + ph) * sw; transformed.z += cos(wind * 1.1 + ph * 1.7) * sw; transformed.y += sin(wind * 3.1 + ph + position.x * 2.0) * sw * 0.35;
      #endif`);
    // 叶子两面都按树冠朝外的方向受光，并带一点透光
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * hemiGlow() * 0.14;\n#include <opaque_fragment>').replace('#include <common>', '#include <common>\nvec3 hemiGlow();').replace('void main() {', 'vec3 hemiGlow() {\n#if NUM_HEMI_LIGHTS > 0\n return hemisphereLights[0].skyColor;\n#else\n return vec3(0.0);\n#endif\n}\nvoid main() {');
  };
  return leafMat;
}

/** 按 cell 米分块的大片树林：远处用简模、更远不画；撞树时才为附近的树建碰撞体 */
export function createForest(scene, quality, half, cell = 150) {
  const low = quality === 'low', nearD = low ? 60 : 120, maxD = low ? 700 : 1300, cells = new Map(), list = []; let tick = 9;
  const geo = {}, G = (sp, far) => (geo[sp + far] ||= SPECIES[sp](far));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), c = new THREE.Color();
  return {
    count: 0,
    add(sp, x, y, z, s, rot, hue) { const k = sp + ((x + half) / cell | 0) + ',' + ((z + half) / cell | 0); let a = cells.get(k); if (!a) cells.set(k, a = { sp, t: [] }); a.t.push([x, y, z, s, rot, hue]); this.count++; return a; },
    /** onTree(树, 实例网格, 序号)：给每棵树登记碰撞 */
    build(onTree) {
      for (const { sp, t } of cells.values()) {
        const near = new THREE.InstancedMesh(G(sp, 0), foliageMaterial(), t.length), far = new THREE.InstancedMesh(G(sp, 1), foliageMaterial(), t.length); let x = 0, z = 0;
        t.forEach((v, i) => { e.set(0, v[4], 0); m4.compose(pv.set(v[0], v[1], v[2]), q.setFromEuler(e), sv.set(v[3], v[3] * (0.9 + (v[5] || 0) * 0.25), v[3])); near.setMatrixAt(i, m4); const h = v[5] || 0; c.setRGB(0.86 + h * 0.34, 0.92 + h * 0.16, 0.82 + h * 0.1); near.setColorAt(i, c); x += v[0]; z += v[2]; onTree(v, near, i); });
        far.instanceMatrix = near.instanceMatrix; far.instanceColor = near.instanceColor; near.computeBoundingSphere(); far.boundingSphere = near.boundingSphere; near.castShadow = !low; near.visible = far.visible = false; scene.add(near, far); list.push({ near, far, x: x / t.length, z: z / t.length });
      }
      cells.clear(); this.update(1, 0, 0, true);
    },
    update(dt, x, z, now) { wind.value += dt * (0.7 + 0.3 * gust.value); if (!now && ++tick < 8) return; tick = 0; for (const L of list) { const d = Math.max(0, Math.hypot(L.x - x, L.z - z) - cell * 0.6); L.near.visible = d < nearD; L.far.visible = d >= nearD && d < maxD; } },
  };
}

/** 车边的草：固定数量的草丛绕着玩家循环摆放 */
export function createGrass(scene, quality, kindAt, groundAt) {
  if (quality === 'low') return { update() {} };
  const n = 8200, R = 54, B = [REG.grass, REG.rice].map((reg) => { const b = builder(); for (let i = 0; i < 3; i++) { const t = i * 1.047; b.card(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(Math.cos(t), 0, Math.sin(t)), new THREE.Vector3(0, 1, 0), 0.62, 0.5, reg, new THREE.Vector3(0, 1, 0), 0.62, 1.08); } return b.done(); });
  const im = B.map((g) => { const m = new THREE.InstancedMesh(g, foliageMaterial(), n); m.frustumCulled = false; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.array.fill(1); scene.add(m); return m; });
  const r = rng(99), S = Array.from({ length: n }, () => ({ u: r() * R * 2, v: r() * R * 2, x: 1e9, z: 1e9, s: 0.26 + r() * r() * 0.62, a: r() * 6.28 })), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0); let lx = 1e9, lz = 1e9;
  return { update(px, pz) {
    if (Math.hypot(px - lx, pz - lz) < 2) return; lx = px; lz = pz; const w = R * 2; let dirty = false;
    S.forEach((s, i) => { const x = px - R + (((s.u - px + R) % w) + w) % w, z = pz - R + (((s.v - pz + R) % w) + w) % w; if (Math.abs(x - s.x) < 0.5 && Math.abs(z - s.z) < 0.5) return; s.x = x; s.z = z; dirty = true; const k = kindAt(x, z), y = k ? groundAt(x, z) : 0; for (let j = 0; j < 2; j++) { if (k === j + 1) { e.set(0, s.a, 0); m4.compose(pv.set(x, y - 0.09, z), q.setFromEuler(e), sv.set(s.s * 1.25, s.s * (j ? 1.15 : 0.95), s.s * 1.25)); im[j].setMatrixAt(i, m4); } else im[j].setMatrixAt(i, zero); } });
    if (dirty) im.forEach((m) => (m.instanceMatrix.needsUpdate = true));
  } };
}
void clamp;
