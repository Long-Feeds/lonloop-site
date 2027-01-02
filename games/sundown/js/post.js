// 落日狂飙 — 后期：HDR 渲染 → 泛光 → 色调映射、调色、暗角（高画质才开）
import * as THREE from '../vendor/three.module.min.js';

const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export function createPost(renderer) {
  const size = new THREE.Vector2(), H = { type: THREE.HalfFloatType, depthBuffer: false }, main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), deep = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4) }), mir = new THREE.WebGLRenderTarget(4, 4, H), N = 5, mips = Array.from({ length: N }, () => new THREE.WebGLRenderTarget(4, 4, H)), ups = Array.from({ length: N - 1 }, () => new THREE.WebGLRenderTarget(4, 4, H));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sc = new THREE.Scene(); quad.frustumCulled = false; sc.add(quad);
  const M = (fs, un) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: un, depthTest: false, depthWrite: false, toneMapped: false });
  const down = M(`uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 u;
    vec3 s(vec2 o){ return min(texture2D(t, u + o * px).rgb, vec3(24.)); }
    void main(){ vec3 c = s(vec2(0.)) * 4. + s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)); c /= 8.;
      if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.05, 2.6, l); } gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const up = M(`uniform sampler2D t, b; uniform vec2 px; varying vec2 u;
    void main(){ vec3 c = vec3(0.); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture2D(t, u + vec2(i, j) * px).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16. + texture2D(b, u).rgb, 1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } });
  // 湿路面倒影：半分辨率，从路面像素沿反射方向在深度图里一步步找，找到就把那里的颜色搬过来；路面多湿写在主画面的透明度里
  const ssr = M(`uniform sampler2D t, d; uniform mat4 P, iP, iV; uniform vec3 up; uniform float time, rain, maxD; varying vec2 u;
    float hs(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); }
    vec3 vp(vec2 q, float z){ vec4 v = iP * vec4(vec3(q, z) * 2. - 1., 1.); return v.xyz / v.w; }
    float vz(float z){ return P[3][2] / (-(z * 2. - 1.) - P[2][2]); }
    vec3 at(vec2 q){ vec2 z = vec2(textureSize(d, 0)), c = (floor(q * z) + .5) / z; return vp(c, texture2D(d, c).x); } // 对准像素中心取，量朝向才不会一行一行跳
    void main(){ gl_FragColor = vec4(0.); float m = 1. - texture2D(t, u).a; if (m < .03) return;
      vec3 p = at(u); float dist = -p.z; if (dist > maxD) return;
      vec3 w = (iV * vec4(p, 1.)).xyz; float film = 1. - smoothstep(.4, .85, m), calm = 1. - smoothstep(8., 50., dist);
      // 路面朝向从深度图量：上下坡、坡顶前后各算各的；太斜的不是路面，按水平算
      vec2 o2 = 2. / vec2(textureSize(d, 0)) * 2.; vec3 g = up; { vec2 a = vec2(o2.x, 0.), b = vec2(0., o2.y); vec3 x1 = at(u + a) - p, x0 = p - at(u - a), y1 = at(u + b) - p, y0 = p - at(u - b); vec3 k = normalize(cross(abs(x1.z) < abs(x0.z) ? x1 : x0, abs(y1.z) < abs(y0.z) ? y1 : y0)); g = normalize(mix(up, k, smoothstep(.93, .97, dot(k, up)) * (1. - smoothstep(50., 90., dist)))); }
      vec2 q = w.xz * 7. + time * 1.7, rp = vec2(ns(q) - ns(q + 17.3), ns(q.yx + 31.) - ns(q.yx + 5.)) * (.006 + .03 * rain) * calm;
      vec3 v = normalize(p), n = normalize(g + (vec4(rp.x, 0., rp.y, 0.) * iV).xyz); // 乘在左边等于用转置，世界方向转到镜头方向
      float j = hs(gl_FragCoord.xy * .37 + .11); n = normalize(n - vec3(v.xy, v.z) * film * (j - .5) * .09);
      float F = .06 + .94 * pow(1. - clamp(dot(-v, n), 0., 1.), 3.2); vec3 r = reflect(v, n); if (dot(r, g) < .004) return;
      float s = .12 + dist * .012, st = s, hit = 0.; vec2 hu = u; p += up * .03;
      for (int i = 0; i < 30; i++) { vec3 x = p + r * s; if (x.z > -.2) break; vec4 c = P * vec4(x, 1.); vec2 k = c.xy / c.w * .5 + .5; if (k.x < 0. || k.x > 1. || k.y < 0. || k.y > 1.) break;
        float z = texture2D(d, k).x, df = vz(z) - x.z; if (z < .999999 && df > .02 && df < st * 1.5 + .35) {
          float a = s - st, b = s; for (int e = 0; e < 5; e++) { float h = (a + b) * .5; vec3 y = p + r * h; vec4 g = P * vec4(y, 1.); vec2 o = g.xy / g.w * .5 + .5; if (vz(texture2D(d, o).x) - y.z > .02) { b = h; hu = o; } else a = h; } hit = 1.; break; }
        st = s * .24; s += st * (.85 + .3 * j); }
      if (hit < .5) return; vec4 c = texture2D(t, hu); if (c.a < .97) return; // 路面自己不照自己
      vec2 e = smoothstep(vec2(0.), vec2(.09, .06), hu) * (1. - smoothstep(vec2(.91, .97), vec2(1.), hu));
      float a = F * e.x * e.y * (1. - smoothstep(maxD * .6, maxD, dist)) * (1. - .45 * film); gl_FragColor = vec4(min(c.rgb, vec3(7.)) * a, a); }`, { t: { value: null }, d: { value: null }, P: { value: null }, iP: { value: null }, iV: { value: null }, up: { value: new THREE.Vector3() }, time: { value: 0 }, rain: { value: 0 }, maxD: { value: 140 } });
  const out = M(`uniform sampler2D t, b, rf; uniform vec2 rp; uniform float wetV; uniform float ex, bloom, night, gold; varying vec2 u;
    vec3 aces(vec3 c){ c *= ex / 0.6; mat3 a = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); c = a * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(o * c, 0., 1.); }
    void main(){ vec4 t0 = texture2D(t, u); vec3 c = t0.rgb; float m = 1. - t0.a;
      if (wetV > 0. && m > .02) { vec4 r = texture2D(rf, u) * .24 + (texture2D(rf, u + rp * vec2(.6, 1.5)) + texture2D(rf, u - rp * vec2(.6, 1.5))) * .18 + (texture2D(rf, u + rp * vec2(-.8, 4.)) + texture2D(rf, u - rp * vec2(-.8, 4.))) * .12 + (texture2D(rf, u + rp * vec2(0., 7.5)) + texture2D(rf, u - rp * vec2(0., 7.5))) * .08; r *= min(1., m * 1.15); c = c * (1. - r.a) + r.rgb; }
      c += texture2D(b, u).rgb * bloom; c = aces(c);
      float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.1 - night * 0.08); // 饱和度
      c = mix(c, c * c * (3. - 2. * c), 0.26); // 对比
      c *= mix(vec3(1.), mix(vec3(.96, .99, 1.05), vec3(1.07, 1., .92), smoothstep(.12, .72, l)), .55 + gold * .4); // 暗部偏冷、亮部偏暖
      vec2 q = u - .5; c *= 1. - dot(q, q) * .42;
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, b: { value: null }, rf: { value: mir.texture }, rp: { value: new THREE.Vector2() }, wetV: { value: 0 }, ex: { value: 1 }, bloom: { value: 0.14 }, night: { value: 0 }, gold: { value: 0 } });
  let w = 0, h = 0;
  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(sc, cam); };
  return {
    render(scene, camera, night = 0, gold = 0, W = null) {
      renderer.getDrawingBufferSize(size); if (size.x !== w || size.y !== h) { w = size.x; h = size.y; main.setSize(w, h); deep.setSize(w, h); mir.setSize(w >> 1, h >> 1); out.uniforms.rp.value.set(2 / w, 2 / h); mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); ups.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
      const auto = renderer.info.autoReset; renderer.info.autoReset = false; renderer.info.reset(); const sh = renderer.shadowMap.autoUpdate;
      const wet = W && W.road > 0.05, view = wet ? deep : main; renderer.setRenderTarget(view); renderer.clear(); // 路湿了才带深度图画，晴天不多花时间
      renderer.render(scene, camera); renderer.shadowMap.autoUpdate = false;
      out.uniforms.wetV.value = wet ? 1 : 0;
      if (wet) { const s = ssr.uniforms; s.t.value = deep.texture; s.d.value = deep.depthTexture; s.P.value = camera.projectionMatrix; s.iP.value = camera.projectionMatrixInverse; s.iV.value = camera.matrixWorld; s.up.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse); s.time.value = W.time; s.rain.value = W.rain; s.maxD.value = 150 - 60 * W.mist; pass(ssr, mir); }
      let src = view; mips.forEach((m, i) => { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.first.value = i ? 0 : 1; pass(down, m); src = m; });
      for (let i = N - 2; i >= 0; i--) { up.uniforms.t.value = src.texture; up.uniforms.b.value = mips[i].texture; up.uniforms.px.value.set(1 / src.width, 1 / src.height); pass(up, ups[i]); src = ups[i]; }
      out.uniforms.t.value = view.texture; out.uniforms.b.value = src.texture; out.uniforms.ex.value = renderer.toneMappingExposure; out.uniforms.night.value = night; out.uniforms.gold.value = gold; out.uniforms.bloom.value = 0.12 + night * 0.1 + (W ? W.mist * 0.16 + W.rain * 0.03 : 0); pass(out, null);
      renderer.shadowMap.autoUpdate = sh; renderer.info.autoReset = auto;
    },
  };
}
