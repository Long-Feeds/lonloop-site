// 落日狂飙 — 天空、太阳、昼夜循环
import * as THREE from '../vendor/three.module.min.js';
import { clamp, smoothstep } from './noise.js';

const C = (h) => new THREE.Color(h);
// keyframes by sun elevation (sin)
const KEYS = [
  { e: -0.35, top: C(0x050a1c), hor: C(0x142048), sun: C(0x7f9cff), sunI: 0.0, hemiS: C(0x3a5288), hemiG: C(0x141822), hemiI: 0.7 },
  { e: -0.12, top: C(0x142050), hor: C(0x6a4070), sun: C(0xff6a4a), sunI: 0.0, hemiS: C(0x6a5a98), hemiG: C(0x2a2030), hemiI: 0.8 },
  { e: 0.0, top: C(0x2a3f82), hor: C(0xff8a5a), sun: C(0xff7a3a), sunI: 0.9, hemiS: C(0x8a7aa8), hemiG: C(0x3a2a20), hemiI: 0.85 },
  { e: 0.12, top: C(0x3a64b8), hor: C(0xffc08a), sun: C(0xffb070), sunI: 1.9, hemiS: C(0xb8b4d8), hemiG: C(0x5a4a30), hemiI: 0.85 },
  { e: 0.4, top: C(0x3d7fd8), hor: C(0xc8e0f2), sun: C(0xfff2df), sunI: 2.5, hemiS: C(0xb4d4f4), hemiG: C(0x5d6a42), hemiI: 1.0 },
  { e: 1.0, top: C(0x3274d0), hor: C(0xb8d8f0), sun: C(0xffffff), sunI: 2.7, hemiS: C(0xb8d8f8), hemiG: C(0x5d6a42), hemiI: 1.05 },
];

export function createEnv(scene, renderer, quality) {
  const uniforms = {
    top: { value: new THREE.Color() }, hor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, night: { value: 0 },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float night; varying vec3 vDir;
      void main(){ float h = vDir.y; vec3 c = mix(hor, top, pow(clamp(h,0.,1.), 0.55));
        if (h < 0.) c = mix(hor, hor*0.55, clamp(-h*4.,0.,1.));
        float d = max(dot(normalize(vDir), sunDir), 0.);
        c += sunCol * (pow(d, 900.)*4. + pow(d, 14.)*0.35) * (1. - night);
        // moon
        float m = max(dot(normalize(vDir), -sunDir), 0.);
        c += vec3(0.85,0.9,1.0) * pow(m, 1400.) * 2. * night;
        gl_FragColor = vec4(c, 1.); }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);
  // image-based lighting for car paint / sea: re-bake the sky into a PMREM every few seconds
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(sky.geometry, sky.material); envSky.frustumCulled = false; envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envTimer = 99;
  scene.environmentIntensity = 0.7;

  // stars
  const sg = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 1600; i++) {
    const u = Math.random() * 2 * Math.PI, v = Math.acos(Math.random() * 0.95);
    sp.push(Math.cos(u) * Math.sin(v) * 8000, Math.cos(v) * 8000, Math.sin(u) * Math.sin(v) * 8000);
  }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(sg, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  const shadows = quality !== 'low';
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 900;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.4;
  }
  scene.add(sun); scene.add(sun.target);
  scene.fog = new THREE.Fog(0xffffff, 300, 2600);

  const tmp = new THREE.Color();
  const env = {
    tod: 0.72, night: 0, sunDir: new THREE.Vector3(), sun, hemi, cycle: 1440,
    update(dt, focus) {
      const isNight = this.night > 0.6;
      const golden = this.tod > 0.68 && this.tod < 0.77; // linger around sunset
      this.tod = (this.tod + dt / this.cycle * (isNight ? 2.2 : golden ? 0.4 : 1)) % 1;
      const ang = (this.tod - 0.25) * Math.PI * 2; // 0 at 6am
      const e = Math.sin(ang);
      const az = this.tod * Math.PI * 2 + 0.6;
      this.sunDir.set(Math.cos(az) * Math.cos(Math.asin(e)), e, Math.sin(az) * Math.cos(Math.asin(e))).normalize();
      // interpolate keys
      let a = KEYS[0], b = KEYS[KEYS.length - 1];
      for (let i = 0; i < KEYS.length - 1; i++) if (e >= KEYS[i].e && e <= KEYS[i + 1].e) { a = KEYS[i]; b = KEYS[i + 1]; break; }
      if (e < KEYS[0].e) b = a;
      const t = b === a ? 0 : clamp((e - a.e) / (b.e - a.e), 0, 1);
      uniforms.top.value.copy(a.top).lerp(b.top, t);
      uniforms.hor.value.copy(a.hor).lerp(b.hor, t);
      uniforms.sunCol.value.copy(a.sun).lerp(b.sun, t);
      uniforms.sunDir.value.copy(this.sunDir);
      this.night = smoothstep(0.02, -0.16, e);
      uniforms.night.value = this.night;
      starMat.opacity = this.night * 0.9;
      hemi.color.copy(a.hemiS).lerp(b.hemiS, t);
      hemi.groundColor.copy(a.hemiG).lerp(b.hemiG, t);
      hemi.intensity = a.hemiI + (b.hemiI - a.hemiI) * t;
      // sun or moon as key light
      const sunI = a.sunI + (b.sunI - a.sunI) * t;
      if (e > -0.02) { sun.color.copy(uniforms.sunCol.value); sun.intensity = sunI; sun.position.copy(this.sunDir); }
      else { sun.color.setRGB(0.55, 0.65, 1.0); sun.intensity = 0.2 + 0.5 * this.night; sun.position.copy(this.sunDir).multiplyScalar(-1); }
      if (sun.position.y < 0.08) sun.position.y = 0.08;
      sun.position.normalize().multiplyScalar(400).add(focus);
      sun.target.position.copy(focus);
      tmp.copy(uniforms.hor.value);
      scene.fog.color.copy(tmp);
      renderer.setClearColor(tmp);
      sky.position.copy(focus); stars.position.copy(focus);
      envTimer += dt;
      if (envTimer > 4) { envTimer = 0; const old = envRT; envRT = pmrem.fromScene(envScene, 0, 1, 20000); scene.environment = envRT.texture; if (old) old.dispose(); }
      return this.night;
    },
    clock() { const m = Math.floor(this.tod * 24 * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; },
  };
  return env;
}
