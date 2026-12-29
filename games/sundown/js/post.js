// 落日狂飙 — 后期：HDR 渲染 → 泛光 → 色调映射、调色、暗角（高画质才开）
import * as THREE from '../vendor/three.module.min.js';

const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export function createPost(renderer) {
  const size = new THREE.Vector2(), H = { type: THREE.HalfFloatType, depthBuffer: false }, main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), N = 5, mips = Array.from({ length: N }, () => new THREE.WebGLRenderTarget(4, 4, H)), ups = Array.from({ length: N - 1 }, () => new THREE.WebGLRenderTarget(4, 4, H));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sc = new THREE.Scene(); quad.frustumCulled = false; sc.add(quad);
  const M = (fs, un) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: un, depthTest: false, depthWrite: false, toneMapped: false });
  const down = M(`uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 u;
    vec3 s(vec2 o){ return min(texture2D(t, u + o * px).rgb, vec3(24.)); }
    void main(){ vec3 c = s(vec2(0.)) * 4. + s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)); c /= 8.;
      if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.05, 2.6, l); } gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const up = M(`uniform sampler2D t, b; uniform vec2 px; varying vec2 u;
    void main(){ vec3 c = vec3(0.); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture2D(t, u + vec2(i, j) * px).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16. + texture2D(b, u).rgb, 1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } });
  const out = M(`uniform sampler2D t, b; uniform float ex, bloom, night, gold; varying vec2 u;
    vec3 aces(vec3 c){ c *= ex / 0.6; mat3 a = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); c = a * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(o * c, 0., 1.); }
    void main(){ vec3 c = texture2D(t, u).rgb + texture2D(b, u).rgb * bloom; c = aces(c);
      float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.1 - night * 0.08); // 饱和度
      c = mix(c, c * c * (3. - 2. * c), 0.26); // 对比
      c *= mix(vec3(1.), mix(vec3(.96, .99, 1.05), vec3(1.07, 1., .92), smoothstep(.12, .72, l)), .55 + gold * .4); // 暗部偏冷、亮部偏暖
      vec2 q = u - .5; c *= 1. - dot(q, q) * .42;
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, b: { value: null }, ex: { value: 1 }, bloom: { value: 0.14 }, night: { value: 0 }, gold: { value: 0 } });
  let w = 0, h = 0;
  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(sc, cam); };
  return {
    render(scene, camera, night = 0, gold = 0) {
      renderer.getDrawingBufferSize(size); if (size.x !== w || size.y !== h) { w = size.x; h = size.y; main.setSize(w, h); mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); ups.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
      const auto = renderer.info.autoReset; renderer.info.autoReset = false; renderer.info.reset(); const sh = renderer.shadowMap.autoUpdate;
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera); renderer.shadowMap.autoUpdate = false;
      let src = main; mips.forEach((m, i) => { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.first.value = i ? 0 : 1; pass(down, m); src = m; });
      for (let i = N - 2; i >= 0; i--) { up.uniforms.t.value = src.texture; up.uniforms.b.value = mips[i].texture; up.uniforms.px.value.set(1 / src.width, 1 / src.height); pass(up, ups[i]); src = ups[i]; }
      out.uniforms.t.value = main.texture; out.uniforms.b.value = src.texture; out.uniforms.ex.value = renderer.toneMappingExposure; out.uniforms.night.value = night; out.uniforms.gold.value = gold; out.uniforms.bloom.value = 0.12 + night * 0.1; pass(out, null);
      renderer.shadowMap.autoUpdate = sh; renderer.info.autoReset = auto;
    },
  };
}
