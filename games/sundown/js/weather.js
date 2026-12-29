// 落日狂飙 — 天气：晴 / 雨。雨丝绕着镜头走，路面变湿反光，天色压低，偶尔打雷
import * as THREE from '../vendor/three.module.min.js';
import { clamp } from './noise.js';

export function createWeather({ scene, world, env, quality, audio }) {
  const N = quality === 'low' ? 700 : 2200, BX = 34, BY = 18, P = new Float32Array(N * 6), T = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { const x = Math.random() * BX, y = Math.random() * BY, z = Math.random() * BX; for (const k of [0, 1]) { P.set([x, y, z], i * 6 + k * 3); T[i * 2 + k] = k; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('end', new THREE.BufferAttribute(T, 1));
  const U = { cam: { value: new THREE.Vector3() }, t: { value: 0 }, wet: { value: 0 }, vel: { value: new THREE.Vector3() }, col: { value: new THREE.Color(0.75, 0.8, 0.86) } };
  const rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `uniform vec3 cam, vel; uniform float t; attribute float end; varying float a;
    void main(){ vec3 b = vec3(${BX}.0, ${BY}.0, ${BX}.0), p = position; p.y -= t * 21.0; p.x += t * 1.6; p = mod(p - cam, b) - b * 0.5; float r = length(p.xz); a = (1.0 - end * 0.85) * smoothstep(17.0, 8.0, r) * smoothstep(0.4, 1.8, r); p += cam; p += end * (vec3(-0.05, 0.62, 0.0) + vel * 0.022); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'uniform float wet; uniform vec3 col; varying float a; void main(){ gl_FragColor = vec4(col, a * wet * 0.5); }' }));
  rain.frustumCulled = false; rain.visible = false; scene.add(rain);
  // 地面溅起的小水花
  const NS = quality === 'low' ? 0 : 420, sp = new Float32Array(NS * 3), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); const splash = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdde6ee, size: 0.055, transparent: true, opacity: 0.55, depthWrite: false })); splash.frustumCulled = false; splash.visible = false; scene.add(splash); let si = 0;
  const base = world.roadMats.map((m) => [m, m.roughness, m.envMapIntensity]), pc = new THREE.Vector3(); let has = false, bolt = 0, nextBolt = 14, wasW = -1;
  const W = {
    target: 0, wet: 0, flash: 0,
    update(dt, cam) {
      W.wet += clamp(W.target - W.wet, -dt * 0.16, dt * 0.3); const w = W.wet; U.wet.value = w; rain.visible = w > 0.02; splash.visible = w > 0.3 && NS > 0; world.grip = 1 - 0.17 * w; env.wet = w;
      if (Math.abs(w - wasW) > 0.004) { wasW = w; for (const [m, r, e] of base) { m.roughness = r + (0.2 - r) * w; m.envMapIntensity = e + (0.95 - e) * w; m.color.setScalar(1 - 0.42 * w); } }
      if (rain.visible) {
        U.t.value = (U.t.value + dt) % 1000; const p = cam.position; if (has && dt > 0) U.vel.value.subVectors(p, pc).divideScalar(dt).clampLength(0, 70); pc.copy(p); has = true; U.cam.value.copy(p); U.col.value.setScalar(0.8 - env.night * 0.45);
        if (splash.visible) { const fx = -cam.matrixWorld.elements[8], fz = -cam.matrixWorld.elements[10]; for (let k = 0; k < 60; k++) { const i = si++ % NS, d = 2 + Math.random() * 20, s = (Math.random() - 0.5) * d * 1.5, x = p.x + fx * d - fz * s, z = p.z + fz * d + fx * s; sp[i * 3] = x; sp[i * 3 + 1] = world.groundY(x, z, p.y) + 0.05; sp[i * 3 + 2] = z; } sg.attributes.position.needsUpdate = true; }
        if (w > 0.7 && (nextBolt -= dt) < 0) { nextBolt = 16 + Math.random() * 34; bolt = 0.5; const d = 0.6 + Math.random() * 2; setTimeout(() => audio.sfx('thunder', 0.5 + Math.random() * 0.5), d * 1000); }
      } else has = false;
      bolt = Math.max(0, bolt - dt); W.flash = bolt > 0 ? Math.max(0, Math.sin(bolt * 38)) * bolt * 2 : 0; env.flash = W.flash;
    },
  };
  return W;
}
