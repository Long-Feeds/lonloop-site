// 落日狂飙 — 天空、太阳、昼夜循环
import * as THREE from '../vendor/three.module.min.js';
import { clamp, smoothstep } from './noise.js?v=d11dac6a';

const C = (h) => new THREE.Color(h);
// keyframes by sun elevation (sin)
const KEYS = [
  { e: -0.35, top: C(0x050a1c), hor: C(0x142048), sun: C(0x7f9cff), sunI: 0.0, hemiS: C(0x3a5288), hemiG: C(0x141822), hemiI: 0.7 },
  { e: -0.12, top: C(0x142050), hor: C(0x7a3f6a), sun: C(0xff6a4a), sunI: 0.0, hemiS: C(0x6a5a98), hemiG: C(0x2a2030), hemiI: 1.05 },
  { e: 0.0, top: C(0x2b3a86), hor: C(0xff7440), sun: C(0xff9458), sunI: 1.3, hemiS: C(0xa08cb4), hemiG: C(0x4a3628), hemiI: 1.45 },
  { e: 0.12, top: C(0x3158b4), hor: C(0xffa25c), sun: C(0xffb878), sunI: 2.7, hemiS: C(0xc6bcd8), hemiG: C(0x6a563a), hemiI: 1.5 },
  { e: 0.4, top: C(0x2a6cd0), hor: C(0xa9d0ee), sun: C(0xfff2df), sunI: 2.5, hemiS: C(0xb4d4f4), hemiG: C(0x5d6a42), hemiI: 1.0 },
  { e: 1.0, top: C(0x1f60c8), hor: C(0x9cc8ec), sun: C(0xffffff), sunI: 2.7, hemiS: C(0xb8d8f8), hemiG: C(0x5d6a42), hemiI: 1.05 },
];

export function createEnv(scene, renderer, quality) {
  const uniforms = {
    top: { value: new THREE.Color() }, hor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, night: { value: 0 }, time: { value: 0 }, wet: { value: 0 }, mist: { value: 0 }, storm: { value: 0 }, flash: { value: 0 }, bolt: { value: new THREE.Vector3(0, 1, 0) },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float night; uniform float time; uniform float wet, mist, storm, flash; uniform vec3 bolt; varying vec3 vDir;
      float hs(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.; for (int i = 0; i < ${quality === 'low' ? 3 : 5}; i++) { s += a*ns(p); p = p*2.03+7.1; a *= 0.5; } return s; }
      void main(){ float h = vDir.y; vec3 c = mix(hor, top, pow(clamp(h,0.,1.), 0.55));
        if (h < 0.) c = mix(hor, hor*0.55, clamp(-h*4.,0.,1.));
        float d = max(dot(normalize(vDir), sunDir), 0.);
        c += sunCol * (pow(d, 900.)*4. + pow(d, 14.)*0.35) * (1. - night);
        // 云：白天蓬松的积云，傍晚被太阳染色
        if (h > 0.02) { vec2 u = vDir.xz/(h+0.16)*1.15 + time*vec2(0.004, 0.0016); float n = fbm(u), k = smoothstep(0.50 - wet*0.42, 0.74 - wet*0.3, n) * smoothstep(0.02, 0.16, h);
          float lit = clamp(0.62 + (n - fbm(u + sunDir.xz*0.16))*2.6, 0.35, 1.15); vec3 cl = mix(hor*0.75 + 0.1, vec3(1.0 - wet*0.42) * (0.55 + sunCol*0.5), clamp(sunDir.y*3., 0., 1.)) * lit; c = mix(c, cl, k * 0.86 * (1. - night*0.85)); }
        // 雷雨：云底一团团发黑；闪电把附近的云照亮
        if (storm > 0. && h > 0.) { vec2 u = vDir.xz/(h+0.22)*0.8 + time*0.012; c *= 1. - storm * 0.5 * smoothstep(0.35, 0.7, fbm(u)) * smoothstep(0., 0.2, h); }
        if (flash > 0.) c += vec3(0.62,0.7,1.) * flash * (0.1 + 1.1*pow(max(dot(normalize(vDir), bolt), 0.), 9.));
        // moon
        float m = max(dot(normalize(vDir), -sunDir), 0.);
        c += vec3(0.85,0.9,1.0) * pow(m, 1400.) * 2. * night;
        c = mix(c, hor*1.04, mist * (1. - 0.3*smoothstep(0.35, 1., h)));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);
  // image-based lighting for car paint / sea: re-bake the sky into a PMREM every few seconds
  const envScene = new THREE.Scene();
  uniforms.ground = { value: new THREE.Color(0x4a4a44) };
  const envMat = sky.material.clone(); envMat.uniforms = uniforms;
  envMat.fragmentShader = `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 ground; uniform float night; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float h = d.y; vec3 c = mix(hor, top, pow(clamp(h,0.,1.), 0.55)) * 1.12;
        float s = max(dot(d, sunDir), 0.); c += sunCol * (pow(s, 260.)*10. + pow(s, 14.)*0.4) * (1. - night);
        float a = atan(d.z, d.x); float ridge = 0.035 + 0.03*sin(a*5.) + 0.02*sin(a*13.+1.) + 0.012*sin(a*31.);
        vec3 land = mix(ground*0.5, hor*0.35, 0.35);
        c = mix(land, c, smoothstep(ridge-0.02, ridge+0.02, h));
        c = mix(ground*0.62, c, smoothstep(-0.10, 0.0, h));
        gl_FragColor = vec4(c, 1.); }`;
  const envSky = new THREE.Mesh(sky.geometry, envMat); envSky.frustumCulled = false; envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envTimer = 99, bakeE = 9, bakeW = 0, bakeM = 0;
  scene.environmentIntensity = 0.85;

  // stars
  const sg = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 1600; i++) {
    const u = Math.random() * 2 * Math.PI, v = Math.acos(Math.random() * 0.95);
    sp.push(Math.cos(u) * Math.sin(v) * 8000, Math.cos(v) * 8000, Math.sin(u) * Math.sin(v) * 8000);
  }
  const sc = []; for (let i = 0; i < 1600; i++) { const b = 0.18 + Math.pow(Math.random(), 4) * 0.82, w = Math.random() * 0.18; sc.push(b * (1 - w), b * (1 - w * 0.5), b); } sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, vertexColors: true, blending: THREE.AdditiveBlending, size: 1.6 * Math.min(2, devicePixelRatio), sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(sg, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  const shadows = quality !== 'low';
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const sc = sun.shadow.camera; sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 10; sc.far = 900;
    sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.06;
  }
  scene.add(sun); scene.add(sun.target);
  scene.fog = new THREE.Fog(0xffffff, 300, 2600);

  const tmp = new THREE.Color();
  const env = {
    tod: 0.72, night: 0, wet: 0, mist: 0, storm: 0, flash: 0, boltDir: new THREE.Vector3(0, 1, 0), sunDir: new THREE.Vector3(), sun, hemi, cycle: 1440,
    hold: false, // 固定时段时不走时间
    update(dt, focus) {
      uniforms.time.value += dt;
      const isNight = this.night > 0.6;
      const golden = this.tod > 0.68 && this.tod < 0.77; // linger around sunset
      if (!this.hold) this.tod = (this.tod + dt / this.cycle * (isNight ? 2.2 : golden ? 0.4 : 1)) % 1;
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
      this.night = smoothstep(0.02, -0.16, e); const w = this.wet, dk = 1 - this.night * 0.92; uniforms.wet.value = w;
      if (w > 0) { uniforms.top.value.lerp(tmp.setRGB(0.2 * dk, 0.235 * dk, 0.28 * dk), w * 0.9); uniforms.hor.value.lerp(tmp.setRGB(0.42 * dk, 0.46 * dk, 0.5 * dk), w * 0.88); uniforms.sunCol.value.multiplyScalar(1 - 0.8 * w); }
      const fm = this.mist, st = this.storm; uniforms.mist.value = fm; uniforms.storm.value = st; uniforms.flash.value = this.flash; uniforms.bolt.value.copy(this.boltDir);
      if (st > 0) { uniforms.top.value.multiplyScalar(1 - 0.5 * st); uniforms.hor.value.multiplyScalar(1 - 0.42 * st); }
      if (fm > 0) { const l = 0.075 + 0.925 * smoothstep(-0.14, 0.3, e); tmp.setRGB(0.5 * l, 0.545 * l, 0.58 * l + 0.008).lerp(uniforms.hor.value, 0.22); uniforms.hor.value.lerp(tmp, fm); uniforms.top.value.lerp(tmp, fm * 0.85); uniforms.sunCol.value.multiplyScalar(1 - 0.72 * fm); }
      uniforms.night.value = this.night;
      starMat.opacity = this.night * 0.9 * Math.pow(1 - w, 4) * (1 - this.mist);
      hemi.color.copy(a.hemiS).lerp(b.hemiS, t);
      hemi.groundColor.copy(a.hemiG).lerp(b.hemiG, t);
      hemi.intensity = a.hemiI + (b.hemiI - a.hemiI) * t;
      // sun or moon as key light
      const sunI = (a.sunI + (b.sunI - a.sunI) * t) * (1 - 0.35 * w) * (1 - 0.55 * fm) * (1 - 0.35 * st); hemi.intensity = hemi.intensity * (1 + w * (0.3 + 0.35 * this.night)) + this.flash * 5; { const k = Math.pow(1 - fm, 2.2); scene.fog.near = 4 + (296 - 240 * w) * k; scene.fog.far = 155 + (2445 - 1500 * w - 250 * st) * k; }
      uniforms.ground.value.copy(hemi.groundColor).multiplyScalar(0.55 + sunI * 0.3).lerp(uniforms.hor.value, 0.18);
      if (e > -0.02) { sun.color.copy(uniforms.sunCol.value); sun.intensity = sunI; sun.position.copy(this.sunDir); }
      else { sun.color.setRGB(0.55, 0.65, 1.0); sun.intensity = 0.2 + 0.5 * this.night; sun.position.copy(this.sunDir).multiplyScalar(-1); }
      if (sun.position.y < 0.08) sun.position.y = 0.08;
      sun.position.normalize().multiplyScalar(400).add(focus);
      sun.target.position.copy(focus);
      tmp.copy(uniforms.hor.value);
      if (this.flash > 0) { const f = this.flash * 0.16; tmp.r += f * 0.8; tmp.g += f * 0.88; tmp.b += f * 1.1; } scene.fog.color.copy(tmp);
      renderer.setClearColor(tmp);
      sky.position.copy(focus); stars.position.copy(focus);
      envTimer += dt;
      if (envTimer > 4 || (envTimer > 0.35 && Math.abs(e - bakeE) + Math.abs(w + st * 0.5 - bakeW) + Math.abs(fm - bakeM) > 0.07)) { envTimer = 0; bakeE = e; bakeW = w + st * 0.5; bakeM = fm; const old = envRT; envRT = pmrem.fromScene(envScene, 0, 1, 20000); scene.environment = envRT.texture; if (old) old.dispose(); }
      return this.night;
    },
    clock() { const m = Math.floor(this.tod * 24 * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; },
  };
  return env;
}
