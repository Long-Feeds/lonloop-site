// 落日狂飙 — 天气：晴 / 大雾 / 下雨 / 雷雨。雨丝绕着镜头走；路面淋湿后要过一阵才干；雷雨有劈到地面的闪电
import * as THREE from '../vendor/three.module.min.js';
import { clamp } from './noise.js?v=d11dac6a';
import { gust } from './nature.js?v=d11dac6a';
import { createLightning } from './lightning.js?v=d11dac6a';

// 雨、雾、雷雨各自的强度，以及这种天气下技巧分多给多少
export const KINDS = { clear: { wet: 0, mist: 0, storm: 0, bonus: 0 }, fog: { wet: 0, mist: 1, storm: 0, bonus: 0.3 }, rain: { wet: 0.85, mist: 0.1, storm: 0, bonus: 0.2 }, storm: { wet: 1, mist: 0.2, storm: 1, bonus: 0.5 } };

export function createWeather({ scene, world, env, quality, audio }) {
  const N = quality === 'low' ? 900 : 3200, BX = 34, BY = 18, P = new Float32Array(N * 6), T = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { const x = Math.random() * BX, y = Math.random() * BY, z = Math.random() * BX; for (const k of [0, 1]) { P.set([x, y, z], i * 6 + k * 3); T[i * 2 + k] = k; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('end', new THREE.BufferAttribute(T, 1));
  const U = { cam: { value: new THREE.Vector3() }, t: { value: 0 }, wet: { value: 0 }, slant: { value: 0 }, lean: { value: 0 }, vel: { value: new THREE.Vector3() }, col: { value: new THREE.Color(0.75, 0.8, 0.86) } };
  const rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `uniform vec3 cam, vel; uniform float t, slant, lean; attribute float end; varying float a;
    void main(){ vec3 b = vec3(${BX}.0, ${BY}.0, ${BX}.0), p = position; p.y -= t * 21.0; p.x += slant; p = mod(p - cam, b) - b * 0.5; float r = length(p.xz); a = (1.0 - end * 0.85) * smoothstep(17.0, 8.0, r) * smoothstep(0.4, 1.8, r); p += cam; p += end * (vec3(-0.05 - lean, 0.62, 0.0) + vel * 0.022); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'uniform float wet; uniform vec3 col; varying float a; void main(){ gl_FragColor = vec4(col, a * wet * 0.5); }' }));
  rain.frustumCulled = false; rain.visible = false; scene.add(rain);
  // 地面溅起的小水花
  const NS = quality === 'low' ? 0 : 420, sp = new Float32Array(NS * 3), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); const splash = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'varying float a; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); a = smoothstep(2.5, 6.0, -p.z); gl_Position = projectionMatrix * p; gl_PointSize = clamp(60.0 / -p.z, 1.5, 9.0); }', fragmentShader: 'uniform float wet; uniform vec3 col; varying float a; void main(){ vec2 c = gl_PointCoord - vec2(0.5, 0.72); c.y *= 2.1; float r = length(c); gl_FragColor = vec4(col, smoothstep(0.5, 0.36, r) * smoothstep(0.18, 0.34, r) * a * wet * 0.5); }' })); splash.frustumCulled = false; splash.visible = false; scene.add(splash); let si = 0;
  // 路面：整体变深、变亮滑，低处积成一片片水洼
  const wetU = { value: 0 };
  for (const m of world.roadMats) {
    m.onBeforeCompile = (s) => {
      s.uniforms.wetU = wetU;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vWP; uniform float wetU; float pudd = 0.0;
        float wh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (wetU > 0.0) { pudd = smoothstep(0.56, 0.68, wn(vWP * 0.19) * 0.62 + wn(vWP * 0.71) * 0.38) * smoothstep(0.35, 0.9, wetU); roughnessFactor = mix(roughnessFactor, mix(0.5, 0.07, pudd), wetU); diffuseColor.rgb *= 1.0 - wetU * (0.32 + 0.25 * pudd); }`)
        // 透明度通道留给后期：1 是干的，越小越像镜子（路面不参与混合，屏幕上看不出来）
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 1.0 - wetU * (0.34 + 0.6 * pudd);');
    };
    m.needsUpdate = true;
  }
  const pc = new THREE.Vector3(), bolt = createLightning(scene, world); let has = false, nextBolt = 5;
  const W = {
    kind: 'clear', target: 0, mistT: 0, stormT: 0, // 目标值
    wet: 0, mist: 0, storm: 0, road: 0, flash: 0, time: 0, bolt, // 现在的雨、雾、雷雨、路面湿度
    /** 换天气；k 是强度 */
    set(kind, k = 1) { const d = KINDS[kind] || KINDS.clear; W.kind = KINDS[kind] ? kind : 'clear'; W.target = d.wet * k; W.mistT = d.mist * k; W.stormT = d.storm; },
    /** 马上变晴、路面马上干：计时赛要公平 */
    dry() { W.set('clear'); W.wet = W.mist = W.storm = W.road = 0; },
    get bonus() { return Math.max(0.2 * Math.min(1, W.wet / 0.6) + 0.3 * W.storm, 0.3 * Math.min(1, W.mist / 0.75)); },
    /** 警察能看多远：大雾里只有四成多 */
    get sight() { return 1 - 0.56 * W.mist - 0.2 * W.storm; },
    strike(cam, near) { const d = bolt.strike(cam, near), v = clamp(1.15 - d / 2200, 0.25, 1); setTimeout(() => audio.sfx('thunder', v), Math.min(4200, d / 340 * 1000)); return d; },
    update(dt, cam) {
      W.time = (W.time + dt) % 600; W.wet += clamp(W.target - W.wet, -dt * 0.16, dt * 0.3); W.mist += clamp(W.mistT - W.mist, -dt * 0.1, dt * 0.12); W.storm += clamp(W.stormT - W.storm, -dt * 0.12, dt * 0.15);
      W.road = W.road < W.wet ? Math.min(W.wet, W.road + dt * 0.3) : Math.max(W.wet, W.road - dt * 0.016); // 雨停后约一分钟才干透
      const w = W.wet, st = W.storm; U.wet.value = w * (1 + st * 0.35); rain.visible = w > 0.02; g.setDrawRange(0, Math.round(N * (0.62 + 0.38 * st)) * 2); splash.visible = w > 0.3 && NS > 0; world.grip = 1 - 0.17 * W.road - 0.05 * st; world.sight = W.sight;
      env.wet = w; env.mist = W.mist; env.storm = st; wetU.value = W.road; gust.value = 1 + st * 2.6 + w * 0.4;
      if (rain.visible) {
        U.t.value = (U.t.value + dt) % 1000; U.slant.value = (U.slant.value + dt * (1.6 + st * 6.5)) % (BX * 30); U.lean.value = st * 0.19; const p = cam.position; if (has && dt > 0) U.vel.value.subVectors(p, pc).divideScalar(dt).clampLength(0, 70); pc.copy(p); has = true; U.cam.value.copy(p); U.col.value.setScalar(0.8 - env.night * 0.45);
        if (splash.visible) { const fx = -cam.matrixWorld.elements[8], fz = -cam.matrixWorld.elements[10]; for (let k = 0; k < 60; k++) { const i = si++ % NS, d = 2 + Math.random() * 20, s = (Math.random() - 0.5) * d * 1.5, x = p.x + fx * d - fz * s, z = p.z + fz * d + fx * s; sp[i * 3] = x; sp[i * 3 + 1] = world.groundY(x, z, p.y) + 0.05; sp[i * 3 + 2] = z; } sg.attributes.position.needsUpdate = true; }
        if (st > 0.5 && (nextBolt -= dt) < 0) { nextBolt = 5 + Math.random() * 11; W.strike(cam); }
      } else has = false;
      W.flash = bolt.update(dt); env.flash = W.flash; env.boltDir.copy(bolt.dir);
    },
  };
  return W;
}
