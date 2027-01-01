// 落日狂飙 — 拍照模式：画面定住，自由摆镜头，调焦段、时段、滤镜，存成图片
import * as THREE from '../vendor/three.module.min.js';
import { clamp } from './noise.js?v=97aeb338';

const LOOKS = [['原片', ''], ['胶片', 'contrast(1.12) saturate(.82) sepia(.18)'], ['浓郁', 'contrast(1.1) saturate(1.45)'], ['冷调', 'saturate(.9) hue-rotate(-12deg) brightness(1.04)'], ['黑白', 'grayscale(1) contrast(1.22)']];
export function createPhoto({ G, camera, canvas, world, player, draw, hud, audio }) {
  const $ = (id) => document.getElementById(id), S = { yaw: 0, pit: 0.12, d: 6.2, fov: 42, roll: 0, ox: 0, oy: 0.75, oz: 0, look: 0, tod: 0.42 }, look = new THREE.Vector3(), up = new THREE.Vector3(); let on = false, tod0 = 0, hold0 = false, drags = new Map(), pin = 0;
  $('ph-looks').innerHTML = LOOKS.map((l, i) => `<button type="button" data-look="${i}">${l[0]}</button>`).join('');
  const setLook = (i) => { S.look = i; canvas.style.filter = LOOKS[i][1]; $('ph-looks').querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i)); };
  function open() { on = true; const c = camera.position, y = player.y + S.oy; S.ox = S.oz = 0; S.oy = 0.35; S.yaw = Math.atan2(c.x - player.x, c.z - player.z) + 0.5; S.pit = clamp(Math.atan2(c.y - y, Math.hypot(c.x - player.x, c.z - player.z)), -0.05, 0.6); S.d = 6.4; S.fov = 42; S.roll = 0; tod0 = G.env.tod; hold0 = G.env.hold; G.env.hold = true; S.tod = tod0; $('ph-fov').value = S.fov; $('ph-tod').value = S.tod; $('ph-roll').value = 0; setLook(0); document.body.classList.add('photo'); }
  function close() { on = false; G.env.tod = tod0; G.env.hold = hold0; setLook(0); document.body.classList.remove('photo'); drags.clear(); }
  $('ph-fov').addEventListener('input', (e) => (S.fov = +e.target.value)); $('ph-roll').addEventListener('input', (e) => (S.roll = +e.target.value)); $('ph-tod').addEventListener('input', (e) => (S.tod = +e.target.value));
  $('ph-looks').addEventListener('click', (e) => { const b = e.target.closest('[data-look]'); if (b) setLook(+b.dataset.look); });
  canvas.addEventListener('pointerdown', (e) => { if (on) drags.set(e.pointerId, [e.clientX, e.clientY]); });
  addEventListener('pointermove', (e) => { const p = drags.get(e.pointerId); if (!on || !p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (drags.size > 1) { const [a, b] = [...drags.values()], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pin) S.d = clamp(S.d * pin / l, 2.4, 60); pin = l; return; } S.yaw -= dx * 0.006; S.pit = clamp(S.pit + dy * 0.005, -0.3, 1.45); });
  const rel = (e) => { drags.delete(e.pointerId); pin = 0; }; addEventListener('pointerup', rel); addEventListener('pointercancel', rel);
  canvas.addEventListener('wheel', (e) => { if (on) S.d = clamp(S.d * (1 + e.deltaY * 0.0012), 2.4, 60); }, { passive: true });
  function save() {
    draw(); const w = canvas.width, h = canvas.height, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (LOOKS[S.look][1] && 'filter' in g) g.filter = LOOKS[S.look][1]; g.drawImage(canvas, 0, 0); if ('filter' in g) g.filter = 'none';
    const s = Math.max(14, h * 0.022); g.font = `700 ${s}px "PingFang SC","Microsoft YaHei",sans-serif`; g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,.82)'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = s * 0.4; g.fillText(`${player.spec.name} · ${world.map.name} · 落日狂飙`, w - s, h - s);
    audio.sfx('shutter'); document.body.classList.remove('flash'); void document.body.offsetWidth; document.body.classList.add('flash');
    return new Promise((ok) => c.toBlob((b) => { const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = `sundown-${Date.now()}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 9000); hud.toast('照片已保存', 'good'); ok(b.size); }, 'image/jpeg', 0.93));
  }
  $('ph-save').addEventListener('click', save); $('ph-exit').addEventListener('click', () => G.closePhoto());
  return {
    get on() { return on; }, open, close, save, S, setLook,
    update(dt, input) {
      G.env.tod = S.tod; const k = dt * S.d * 0.5, fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), f = (input.held('KeyW') ? 1 : 0) - (input.held('KeyS') ? 1 : 0), r = (input.held('KeyD') ? 1 : 0) - (input.held('KeyA') ? 1 : 0), u = (input.held('KeyE') ? 1 : 0) - (input.held('KeyQ') ? 1 : 0);
      S.ox = clamp(S.ox + (fx * f - fz * r) * k, -30, 30); S.oz = clamp(S.oz + (fz * f + fx * r) * k, -30, 30); S.oy = clamp(S.oy + u * k, 0.2, 25);
      look.set(player.x + S.ox, player.y + S.oy, player.z + S.oz); const c = Math.cos(S.pit); camera.position.set(look.x + Math.sin(S.yaw) * S.d * c, look.y + Math.sin(S.pit) * S.d, look.z + Math.cos(S.yaw) * S.d * c); camera.position.y = Math.max(camera.position.y, world.groundY(camera.position.x, camera.position.z, player.y + 2) + 0.18);
      up.set(fz * Math.sin(S.roll), Math.cos(S.roll), -fx * Math.sin(S.roll)); camera.up.copy(up); camera.lookAt(look); camera.near = 0.2; camera.fov = S.fov; camera.updateProjectionMatrix();
    },
  };
}
