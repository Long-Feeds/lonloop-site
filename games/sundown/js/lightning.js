// 落日狂飙 — 闪电：从云底劈到地面的分叉光带，打中远处的地面；雷声按距离延后
import * as THREE from '../vendor/three.module.min.js';

const MAXQ = 150, TOP = 620; // 最多多少段、云底离地多高
export function createLightning(scene, world) {
  const P = new Float32Array(MAXQ * 12), A = new Float32Array(MAXQ * 4), S = new Float32Array(MAXQ * 4), I = [];
  for (let i = 0; i < MAXQ; i++) { const k = i * 4; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); S.set([-1, 1, -1, 1], k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('a', new THREE.BufferAttribute(A, 1)); g.setAttribute('s', new THREE.BufferAttribute(S, 1)); g.setIndex(I);
  const U = { k: { value: 0 } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'attribute float a, s; varying float va, vs; void main(){ va = a; vs = s; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float k; varying float va, vs; void main(){ float d = min(1.0, abs(vs)), c = (1.0 - smoothstep(0.1, 0.34, d)) * 9.0 + pow(1.0 - d, 2.5) * 0.9; gl_FragColor = vec4(vec3(0.72, 0.8, 1.0) * c * va * k, 1.0); }' }));
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 5; scene.add(mesh);
  const dir = new THREE.Vector3(0, 1, 0); let t = 9, peak = 0, n = 0;
  const seg = (a, b, w, al, rx, rz) => {
    if (n >= MAXQ) return; const k = n * 12;
    P.set([a[0] - rx * w, a[1], a[2] - rz * w, a[0] + rx * w, a[1], a[2] + rz * w, b[0] - rx * w, b[1], b[2] - rz * w, b[0] + rx * w, b[1], b[2] + rz * w], k); A.fill(al, n * 4, n * 4 + 4); n++;
  };
  /** 一条曲折的路径：每段往下走一点、左右乱偏，偶尔分出更细的枝 */
  function path(a, b, steps, w, al, rx, rz, depth) {
    let p = a; const twigs = [], sway = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / steps * 0.5; let ox = 0;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps; ox = i === steps ? 0 : ox * 0.8 + (Math.random() - 0.5) * 2 * sway;
      const q = [a[0] + (b[0] - a[0]) * f + rx * ox, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f + rz * ox]; seg(p, q, w, al * (depth ? 1 - f * 0.7 : 1), rx, rz);
      if (depth < 2 && i < steps - 2 && Math.random() < (depth ? 0.12 : 0.3)) { const s = Math.random() < 0.5 ? -1 : 1, l = (0.12 + Math.random() * 0.22) * TOP / (depth + 1); twigs.push([q, [q[0] + rx * s * l * 0.8, q[1] - l, q[2] + rz * s * l * 0.8], depth ? 5 : 9, w * 0.5, al * 0.5, rx, rz, depth + 1]); }
      p = q;
    }
    for (const b of twigs) path(...b); // 主干画完再画分枝：段数用完也只少几根细枝
  }
  return {
    mesh, dir, get k() { return U.k.value; },
    /** 在镜头前方或侧面劈一道，返回距离（米） */
    strike(cam, near = false) {
      const e = cam.matrixWorld.elements, h = Math.atan2(-e[8], -e[10]) + (Math.random() - 0.5) * (Math.random() < 0.7 ? 1.3 : 6.2), d = near ? 260 + Math.random() * 200 : 450 + Math.random() * 1500;
      const x = cam.position.x + Math.sin(h) * d, z = cam.position.z + Math.cos(h) * d, y = world.groundY(x, z), rx = Math.cos(h), rz = -Math.sin(h), tilt = (Math.random() - 0.5) * 260;
      n = 0; path([x + rx * tilt, y + TOP, z + rz * tilt], [x, y - 2, z], 26, 1.5 + d * 0.0035, 1, rx, rz, 0);
      g.setDrawRange(0, n * 6); g.attributes.position.needsUpdate = g.attributes.a.needsUpdate = true; dir.set(x - cam.position.x, y + TOP * 0.6 - cam.position.y, z - cam.position.z).normalize(); t = 0; peak = Math.min(1, 0.45 + 420 / (d + 300)); return d;
    },
    /** 主闪加一次回击，半秒内暗下去；返回照亮天地的强度 */
    update(dt) { t += dt; const a = t < 0.55 ? Math.exp(-t * 11) + (t > 0.2 ? 0.7 * Math.exp(-(t - 0.2) * 9) : 0) : 0; U.k.value = a; mesh.visible = a > 0.02; return a * peak; },
  };
}
