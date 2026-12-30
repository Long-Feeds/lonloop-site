// 落日狂飙 — 视角：追尾、低机位、车内、车头、侧拍、俯视、电影机位；追尾类可拖动环视、滚轮拉远近
import * as THREE from '../vendor/three.module.min.js';
import { cabin } from './carmodel.js?v=9dfedc65';
import { clamp, wrapAngle } from './noise.js?v=9dfedc65';

export const VIEWS = [['near', '近追尾'], ['far', '远追尾'], ['low', '低机位'], ['cockpit', '车内'], ['hood', '车头'], ['side', '侧面跟拍'], ['top', '俯视'], ['cine', '电影机位']];
const CHASE = { near: { d: 6.7, h: 1.72, l: 1.2, f: 58 }, far: { d: 9.8, h: 2.9, l: 1.4, f: 58 }, low: { d: 5.6, h: 0.95, l: 0.95, f: 70 }, side: { d: 6.6, h: 1.35, l: 0.85, f: 52, yaw: Math.PI / 2 } };

export function createCamera(camera, canvas, world, P, getMesh) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3();
  let yaw = P.heading, fov = 62, mode = 'near', oy = 0, op = 0, idle = 9, zoom = 1, drag = null, spin = 0, spot = null, spotT = 0, eyeOf = null, eye = null;
  // 车内视角需要内饰网格（高 / 中画质的真车才有）
  function cockpit(mesh) {
    if (eyeOf === mesh) return eye; const b = mesh.userData.body; let h = null, w = null; b.traverse((o) => { if (o.name === 'L_helmet') h = o; if (o.name === 'L_wheel') w = o; }); if (!h) return null;
    h.geometry.computeBoundingBox(); eyeOf = mesh; eye = h.geometry.boundingBox.getCenter(new THREE.Vector3()).add(v.set(0, 0.03, 0.09)); eye.wheel = w; if (w) { w.geometry.computeBoundingBox(); eye.wc = w.geometry.boundingBox.getCenter(new THREE.Vector3()); } return eye;
  }
  function dress(mesh, inside) { // 坐进车里时去掉挡视线的玻璃和头盔
    mesh.userData.body.traverse((o) => { if (o.name === 'glass' || o.name === 'L_helmet' || o.name === 'L_visor') o.visible = !inside; });
    camera.near = inside ? 0.12 : 0.4;
    if (cabin.inner) { cabin.inner.color.setHex(inside ? 0x14171b : 0x050607); for (const k of ['dash', 'dash2', 'wheel']) cabin[k].emissive.setHex(inside ? 0x15181c : 0); }
    mesh.userData.body.traverse((o) => { if (o.name === 'i_screen') { if (inside) { o.userData.m0 = o.userData.m0 || o.material; screenUV(o.geometry); o.material = scr; } else if (o.userData.m0) o.material = o.userData.m0; } });
  }
  // 中控屏：导航小地图 + 车速 + 挡位
  const sc = document.createElement('canvas'); sc.width = 384; sc.height = 220; const sg = sc.getContext('2d'), sTex = new THREE.CanvasTexture(sc); sTex.colorSpace = THREE.SRGBColorSpace; const scr = new THREE.MeshBasicMaterial({ map: sTex, toneMapped: false }); let scT = 0;
  function screenUV(g) { if (g.attributes.uv) return; g.computeBoundingBox(); const b = g.boundingBox, p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = 1 - (p.getX(i) - b.min.x) / (b.max.x - b.min.x); uv[i * 2 + 1] = (p.getY(i) - b.min.y) / (b.max.y - b.min.y || 1); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  function drawScreen() {
    const g = sg, m = document.getElementById('minimap'); g.fillStyle = '#0b1017'; g.fillRect(0, 0, 384, 220); if (m.width) g.drawImage(m, 8, 10, 200, 200);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '800 66px ui-monospace,Menlo,monospace'; g.fillText(String(Math.round(P.speed * 3.6)), 300, 104); g.font = '600 20px system-ui'; g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText('km/h', 300, 132); g.fillStyle = '#ffb347'; g.font = '800 30px ui-monospace,Menlo,monospace'; g.fillText(P.gear === 0 ? 'R' : P.spec.ev ? P.box || 'D' : (P.box || '') + P.gear, 300, 178); sTex.needsUpdate = true;
  }
  let dressed = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; oy -= (e.clientX - drag.x) * 0.006; op = clamp(op + (e.clientY - drag.y) * 0.004, -0.25, 1.1); drag.x = e.clientX; drag.y = e.clientY; idle = 0; });
  const rel = (e) => { if (drag && e.pointerId === drag.id) drag = null; }; addEventListener('pointerup', rel); addEventListener('pointercancel', rel);
  canvas.addEventListener('wheel', (e) => { zoom = clamp(zoom * (1 + e.deltaY * 0.001), 0.6, 2.2); }, { passive: true });

  const C = {
    get mode() { return mode; }, get inside() { return mode === 'cockpit'; }, shake: 0,
    can: (m) => m !== 'cockpit' || !!cockpit(getMesh()),
    set(m) { if (!VIEWS.some((x) => x[0] === m) || !C.can(m)) return false; mode = m; oy = op = 0; spot = null; return true; },
    next() { let i = VIEWS.findIndex((x) => x[0] === mode); do i = (i + 1) % VIEWS.length; while (!C.can(VIEWS[i][0])); C.set(VIEWS[i][0]); return VIEWS[i][1]; },
    snap(y = P.heading) { yaw = y; oy = op = 0; spot = null; pos.set(P.x - Math.sin(y) * 8, P.y + 3, P.z - Math.cos(y) * 8); },
    orbit(t) { spin = t; }, // 拍照：绕车转一段
    update(dt, back) {
      const mesh = getMesh(), sp = P.speed, H = P.heading; if (mode === 'cockpit' && !cockpit(mesh)) { if (!mesh.userData.loading || mesh.userData.ready) mode = 'near'; }
      const inside = mode === 'cockpit' && !!eye && eyeOf === mesh && spin <= 0; if (dressed !== mesh || C._in !== inside) { dress(mesh, inside); dressed = mesh; C._in = inside; }
      const velYaw = sp > 6 ? Math.atan2(P.vx, P.vz) : H, tgt = P.forwardSpeed < -2 ? H : P.drifting ? H + wrapAngle(velYaw - H) * 0.55 : H;
      yaw += wrapAngle(tgt - yaw) * Math.min(1, dt * 5); camera.up.set(0, 1, 0);
      idle += dt; if (!drag && idle > 1.4 && sp > 3) { const k = Math.exp(-dt * 3); oy = wrapAngle(oy) * k; op *= k; }
      const g = (x, z, h) => world.groundY(x, z, P.y + 2) + h; let f = 60;
      if (spin > 0) {
        spin -= dt; const a = H + 0.6 + spin * 0.9; pos.set(P.x + Math.sin(a) * 6.4, P.y + 1.5, P.z + Math.cos(a) * 6.4); pos.y = Math.max(pos.y, g(pos.x, pos.z, 0.7)); camera.position.copy(pos); look.set(P.x, P.y + 0.7, P.z); f = 46;
      } else if (inside || mode === 'hood') {
        const b = mesh.userData.body, m = mesh.userData.meta || {}; b.updateWorldMatrix(true, false); b.getWorldQuaternion(q);
        if (inside) { v.copy(eye); if (eye.wheel) { const a = clamp(-(P.steerVis || 0) * 7, -2.4, 2.4), r = new THREE.Quaternion().setFromAxisAngle(up.set(0, -Math.sin(0.419), Math.cos(0.419)), a); eye.wheel.quaternion.copy(r); eye.wheel.position.copy(eye.wc).sub(look.copy(eye.wc).applyQuaternion(r)); } } else v.set(0, back ? 0.9 : 0.78, (m.L || 4.7) / 2 * (back ? -1 : 1) + (back ? -0.1 : 0.1));
        camera.position.copy(b.localToWorld(v)); const y2 = back ? Math.PI : oy + (inside ? (P.steerVis || 0) * 0.45 : 0);
        look.set(Math.sin(y2), inside ? -0.045 - op * 0.5 : -0.03, Math.cos(y2)).applyQuaternion(q).multiplyScalar(20).add(camera.position); camera.up.set(0, 1, 0).applyQuaternion(q).lerp(up.set(0, 1, 0), 0.35).normalize(); f = inside ? 66 : 72;
      } else if (mode === 'top') {
        const h = (30 + sp * 0.35) * zoom, fx = Math.sin(yaw), fz = Math.cos(yaw); camera.position.set(P.x - fx * h * 0.28, P.y + h, P.z - fz * h * 0.28); look.set(P.x + fx * (4 + sp * 0.18), P.y, P.z + fz * (4 + sp * 0.18)); camera.up.set(fx, 0.2, fz).normalize(); f = 55;
      } else if (mode === 'cine') {
        spotT += dt; const d = spot ? Math.hypot(spot.x - P.x, spot.z - P.z) : 1e9, past = spot && (P.x - spot.x) * Math.sin(velYaw) + (P.z - spot.z) * Math.cos(velYaw) > 34;
        if (!spot || past || d > 150 || spotT > 9) { const a = 26 + sp * 1.5, s = Math.random() < 0.5 ? -1 : 1, lat = 6 + Math.random() * 5, q2 = world.roadQuery(P.x + Math.sin(velYaw) * a, P.z + Math.cos(velYaw) * a, 2); let x, z; if (q2 && q2.dist < 60) { const w = q2.road.width / 2 + lat * 0.4; x = q2.road.x[q2.i] - q2.road.dz[q2.i] * w * s; z = q2.road.z[q2.i] + q2.road.dx[q2.i] * w * s; } else { x = P.x + Math.sin(velYaw) * a + Math.cos(velYaw) * lat * s; z = P.z + Math.cos(velYaw) * a - Math.sin(velYaw) * lat * s; } spot = new THREE.Vector3(x, Math.max(g(x, z, 0.9 + Math.random() * 3.4), 1.5), z); spotT = 0; }
        camera.position.copy(spot); look.set(P.x, P.y + 0.7, P.z); f = clamp(2 * Math.atan(5.2 / Math.max(6, spot.distanceTo(look))) * 57.3, 9, 58); fov += (f - fov) * Math.min(1, dt * 12);
      } else {
        const K = CHASE[mode], a = yaw + oy + (back ? Math.PI : 0) + (K.yaw || 0), fx = Math.sin(a), fz = Math.cos(a), d = (K.d + (K.yaw ? 0 : Math.min(1.5, sp * 0.02))) * zoom, c = Math.cos(op), py = pos.y,         gk = P.lastRamp ? 0 : clamp(P.grade || 0, -0.3, 0.3) * Math.cos(a - H); // 上坡机位压低、往坡顶看，下坡反过来
        pos.set(P.x - fx * d * c, P.y + K.h + Math.sin(op) * d - gk * d * 0.5, P.z - fz * d * c); if (Math.abs(py - pos.y) < 15 && idle > 0.3) pos.y = py + (pos.y - py) * (1 - Math.exp(-dt * 6)); pos.y = Math.max(pos.y, g(pos.x, pos.z, mode === 'low' ? 0.55 : mode === 'side' ? 0.7 : 1)); camera.position.copy(pos);
        const ah = K.yaw || Math.abs(oy) > 0.3 ? 0 : 6; look.set(P.x + fx * ah, P.y + K.l + gk * ah * 0.7, P.z + fz * ah); f = K.f;
      }
      if (inside && (scT -= dt) < 0) { scT = 0.12; drawScreen(); }
      if (C.shake > 0) { const s = C.shake * (inside ? 0.12 : 0.6); camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; C.shake = Math.max(0, C.shake - dt * 2); }
      if (sp > 50 && !inside && mode !== 'cine' && mode !== 'top') { const s = (sp - 50) * 0.002; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
      camera.lookAt(look); if (mode !== 'cine' || spin > 0) { const ft = f + (mode === 'top' || spin > 0 ? 0 : Math.min(inside ? 8 : 18, sp * 0.25) + (P.nitroOn ? 6 : 0)); fov += (ft - fov) * Math.min(1, dt * 3); }
      camera.fov = fov; camera.updateProjectionMatrix();
    },
  };
  return C;
}
