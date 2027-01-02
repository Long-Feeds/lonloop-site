// 落日狂飙 — 车流的灯光：夜里、雾里、雨里亮起大灯和尾灯的光晕（一次绘制画完所有车）
import * as THREE from '../vendor/three.module.min.js';

export function createHalos(scene, cars, quality) {
  const N = cars.length * 4, P = new Float32Array(N * 3), C = new Float32Array(N * 3), g = new THREE.BufferGeometry(), U = { h: { value: 800 }, far: { value: 900 } };
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  // 只加颜色、不动透明度通道：那里记着路面有多湿（后期算倒影用）
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'attribute vec3 color; uniform float h, far; varying vec3 vc; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); float d = max(0.1, -p.z); vc = color * (1.0 - smoothstep(far * 0.25, far, d)); p.xyz *= 1.0 - min(0.3, 0.8 / d); gl_Position = projectionMatrix * p; gl_PointSize = clamp(h * projectionMatrix[1][1] * 0.62 / d, 3.0, h * 0.14); }',
    fragmentShader: `varying vec3 vc; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = exp(-r * r * 22.0) * 2.2 + pow(max(0.0, 1.0 - r), 3.0) * 0.34; gl_FragColor = vec4(vc * a, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }));
  pts.frustumCulled = false; pts.visible = false; scene.add(pts);
  const size = new THREE.Vector2(), low = quality === 'low' ? 0.6 : 1;
  return {
    pts,
    /** on：灯有多亮（0 白天晴天，1 夜里或大雾）；mist 越大灯越看不远 */
    update(on, mist, camera, renderer) {
      pts.visible = on > 0.05; if (!pts.visible) return; renderer.getDrawingBufferSize(size); U.h.value = size.y * 0.5; U.far.value = 900 - 680 * mist;
      let k = 0;
      for (const c of cars) {
        const ok = c.state === 'drive' && c.mesh.visible, s = Math.sin(c.h), q = Math.cos(c.h), dx = camera.position.x - c.x, dz = camera.position.z - c.z, d = Math.hypot(dx, dz) || 1, face = (dx * s + dz * q) / d, L = (c.L || 4.6) / 2, W = (c.W || 1.9) * 0.36;
        for (const fr of [1, -1]) for (const sd of [1, -1]) {
          const f = ok ? Math.max(0, face * fr) : 0, b = on * low * (fr > 0 ? 1.5 : 0.85) * Math.min(1, f * 1.6); P[k * 3] = c.x + s * L * fr + q * W * sd; P[k * 3 + 1] = c.y + 0.72; P[k * 3 + 2] = c.z + q * L * fr - s * W * sd;
          C[k * 3] = b; C[k * 3 + 1] = b * (fr > 0 ? 0.94 : 0.05); C[k * 3 + 2] = b * (fr > 0 ? 0.82 : 0.04); k++;
        }
      }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    },
  };
}
