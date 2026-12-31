// 落日狂飙 — HUD：速度表、小地图、连击、赛事信息、通缉
import { HALF, M } from './world.js?v=05abdf7a';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const fmtTime = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };

export function createHUD(world) {
  const speedo = $('speedo'), sg = speedo.getContext('2d');
  const mini = $('minimap'), mg = mini.getContext('2d');
  const isle = $('isle'), ig = isle.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const AREAS = M.areas;
  let placeT = 0;
  function fit(c, w, h) { c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.height = h + 'px'; }
  let lastSize = 0;
  const toastBox = $('toasts');

  const H = {
    resize() {
      const small = Math.min(innerWidth, innerHeight) < 520;
      const s = small ? 130 : 190;
      if (s !== lastSize) { fit(speedo, s, s); fit(mini, s, s); fit(isle, small ? 84 : 116, small ? 84 : 116); lastSize = s; }
    },
    toast(html, cls = '') { html = world.txt(html);
      const el = document.createElement('div');
      el.className = 'toast ' + cls; el.innerHTML = html;
      toastBox.appendChild(el);
      while (toastBox.children.length > 4) toastBox.firstChild.remove();
      setTimeout(() => el.classList.add('out'), 2600);
      setTimeout(() => el.remove(), 3100);
    },
    big(text, cls = '') { text = world.txt(text);
      const el = $('bigmsg'); el.className = 'show ' + cls; el.textContent = text;
      clearTimeout(H._bt); H._bt = setTimeout(() => (el.className = ''), 1400);
    },
    caption(en) { $('radio-en').textContent = en; },
    radio(text, who, en = '', secs = 4.2) { text = world.txt(text); const el = $('radio'); el.classList.toggle('tel', !!who); el.firstElementChild.textContent = who || '警用频道'; H.caption(en); $('radio-txt').textContent = text; el.classList.add('show'); clearTimeout(H._rt); H._rt = setTimeout(() => el.classList.remove('show'), secs * 1000); },
    drawSpeedo(car, kmh) {
      const s = speedo.width, g = sg, cx = s / 2, cy = s / 2, r = s * 0.42;
      g.clearRect(0, 0, s, s);
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      g.lineCap = 'round';
      g.lineWidth = s * 0.05; g.strokeStyle = 'rgba(255,255,255,.12)';
      g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
      const one = car.spec.ev && !(car.vgear && car.box === 'S'), regen = one && car.ped < 0.02 && car.forwardSpeed > 2, rpm = one ? (regen ? 0.16 : car.ped) : car.rpm; // 电车显示功率，松油门显示回收
      const grad = g.createLinearGradient(0, s, s, 0); grad.addColorStop(0, '#ffb347'); grad.addColorStop(0.7, '#ff6a3d'); grad.addColorStop(1, '#ff2d6f');
      g.strokeStyle = regen ? '#54e08a' : grad;
      g.beginPath(); g.arc(cx, cy, r, a0, a0 + (a1 - a0) * rpm); g.stroke();
      // redline ticks
      g.lineWidth = 2 * dpr; g.strokeStyle = 'rgba(255,255,255,.5)';
      for (let k = 0; k <= 8; k++) { const a = a0 + (a1 - a0) * k / 8; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82); g.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9); g.stroke(); }
      // nitro arc (inner)
      g.lineWidth = s * 0.025; g.strokeStyle = 'rgba(90,200,255,.18)';
      g.beginPath(); g.arc(cx, cy, r * 0.7, Math.PI * 0.8, Math.PI * 1.2); g.stroke();
      g.strokeStyle = car.nitroOn ? '#9ff0ff' : '#3ab8ff';
      g.beginPath(); g.arc(cx, cy, r * 0.7, Math.PI * 1.2 - Math.PI * 0.4 * car.nitro, Math.PI * 1.2); g.stroke();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `800 ${s * 0.25}px ui-monospace,Menlo,monospace`;
      g.fillText(String(Math.round(kmh)), cx + s * 0.03, cy - s * 0.02);
      g.font = `600 ${s * 0.07}px system-ui,sans-serif`; g.fillStyle = 'rgba(255,255,255,.65)';
      g.fillText('km/h', cx + s * 0.03, cy + s * 0.13);
      g.font = `800 ${s * 0.11}px ui-monospace,Menlo,monospace`; g.fillStyle = '#ffb347';
      g.fillText(car.gear === 0 ? 'R' : one ? (car.box || 'D') : (car.box || '') + car.gear, cx, cy + s * 0.32);
      // 坡度：超过 2% 才显示，箭头朝上是上坡
      const gr = Math.round(Math.tan(car.grade || 0) * 100); this._gr = Math.abs(gr) >= (this._gr ? 2 : 3) && Math.abs(gr) < 45 ? gr : 0;
      if (this._gr) { const up = this._gr > 0; g.fillStyle = up ? '#ffb347' : '#7fd8ff'; g.font = `700 ${s * 0.068}px system-ui,sans-serif`; g.fillText(`${up ? '↗' : '↘'} ${Math.abs(this._gr)}%`, cx + s * 0.03, cy - s * 0.2); }
    },
    drawMinimap(state) {
      const s = mini.width, g = mg, P = state.player;
      const range = 260 + Math.min(200, P.speed * 3); // metres across radius
      const sc = (s / 2) / range;
      g.save();
      g.clearRect(0, 0, s, s);
      g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, Math.PI * 2); g.clip();
      g.fillStyle = '#163c5c'; g.fillRect(0, 0, s, s);
      g.translate(s / 2, s / 2);
      g.rotate(Math.PI + P.heading);
      g.scale(sc, sc);
      g.translate(-P.x, -P.z);
      const ms = world.mapScale;
      g.imageSmoothingEnabled = true;
      g.drawImage(world.mapCanvas, -HALF, -HALF, world.mapCanvas.width / ms, world.mapCanvas.height / ms);
      // route
      const A = state.events.active;
      if (A && (A.route || A.nextCp)) {
        g.strokeStyle = '#ff8a3a'; g.lineWidth = 7 / sc * dpr * 0.5; g.lineJoin = 'round';
        g.beginPath();
        const R = A.route || { n: 0, pts: [] }; for (let i = 0; i < R.n; i += 3) { const p = R.pts[i]; i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z); }
        if (R.closed) g.closePath(); g.stroke();
        if (A.nextCp) { g.fillStyle = '#fff'; g.beginPath(); g.arc(A.nextCp.x, A.nextCp.z, 9 / sc * dpr * 0.6, 0, 7); g.fill(); }
        for (const r of A.tt ? A.tt.cars : A.racers) { g.fillStyle = '#' + r.color.toString(16).padStart(6, '0'); g.beginPath(); g.arc(r.x, r.z, 6 / sc * dpr * 0.6, 0, 7); g.fill(); }
      } else {
        for (const m of state.events.markers) { const mr = m.def.mission ? 6 : 9; g.fillStyle = '#' + m.def.color.toString(16).padStart(6, '0'); g.beginPath(); g.arc(m.def.start.x, m.def.start.z, mr / sc * dpr * 0.6, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 / sc * dpr * 0.6; g.stroke(); }
      }
      if (state.play) for (const b of state.play.boards) if (!b.got && Math.abs(b.x - P.x) < 220 && Math.abs(b.z - P.z) < 220) { const q = 5 / sc * dpr * 0.6; g.fillStyle = '#ff5fa8'; g.strokeStyle = '#fff'; g.lineWidth = 1.2 / sc * dpr; g.fillRect(b.x - q, b.z - q, q * 2, q * 2); g.strokeRect(b.x - q, b.z - q, q * 2, q * 2); }
      const pol = state.traffic.police, W = state.traffic.wanted, dot = (x, z, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, z, r / sc * dpr * 0.6, 0, 7); g.fill(); }, blink = (performance.now() / 200 | 0) % 2;
      if (W.stars > 0 && W.search) { g.fillStyle = 'rgba(255,70,90,.2)'; g.strokeStyle = 'rgba(255,90,110,.9)'; g.lineWidth = 2 / sc * dpr; g.beginPath(); g.arc(W.lastX, W.lastZ, 60 + Math.min(150, W.unseenT * 12), 0, 7); g.fill(); g.stroke(); }
      if (pol.rb.on) { g.save(); g.translate(pol.rb.x, pol.rb.z); g.rotate(-Math.atan2(pol.rb.dx, pol.rb.dz)); g.fillStyle = blink ? '#ff3344' : '#ffd23a'; g.fillRect(-13 / sc * dpr * 0.6, -4 / sc * dpr * 0.6, 26 / sc * dpr * 0.6, 8 / sc * dpr * 0.6); g.restore(); }
      if (pol.heli.g.visible) { dot(pol.heli.x, pol.heli.z, 9, 'rgba(255,255,255,.95)'); dot(pol.heli.x, pol.heli.z, 5.5, blink ? '#ff3344' : '#3366ff'); }
      for (const u of state.traffic.units) if (u.mode !== 'idle' && u.mesh.visible) {
        g.fillStyle = u.mode === 'chase' ? ((performance.now() / 200 | 0) % 2 ? '#ff3344' : '#3366ff') : '#8fa8ff';
        g.beginPath(); g.arc(u.x, u.z, (u.mode === 'chase' ? 8 : 5) / sc * dpr * 0.6, 0, 7); g.fill();
      }
      g.restore();
      // player arrow (always up)
      g.save(); g.translate(s / 2, s / 2);
      g.fillStyle = '#fff'; g.strokeStyle = '#ff6a3d'; g.lineWidth = 2 * dpr;
      g.beginPath(); g.moveTo(0, -9 * dpr); g.lineTo(6 * dpr, 7 * dpr); g.lineTo(0, 3 * dpr); g.lineTo(-6 * dpr, 7 * dpr); g.closePath(); g.fill(); g.stroke();
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#fff'; g.font = `700 ${11 * dpr}px system-ui`; g.textAlign = 'center';
      const nA = Math.PI + P.heading, nr = s / 2 - 12 * dpr; // north (0,-1) after rotation
      g.fillText('N', s / 2 + Math.sin(nA) * nr, s / 2 - Math.cos(nA) * nr + 4 * dpr);
    },
    // 全岛小图：北朝上固定不动，你的箭头在上面实时移动，圆圈是旁边小地图的可视范围
    drawIsle(state) {
      const s = isle.width, g = ig, P = state.player, E = HALF * (M.sea ? 0.8 : 1), k = s / (E * 2), X = (v) => (v + E) * k, mc = world.mapCanvas.width, mo = M.sea ? 0.1 : 0;
      g.clearRect(0, 0, s, s); g.drawImage(world.mapCanvas, mc * mo, mc * mo, mc * (1 - mo * 2), mc * (1 - mo * 2), 0, 0, s, s);
      const tr = state.trail; if (tr && tr.length > 2) { g.strokeStyle = 'rgba(255,190,90,.95)'; g.lineWidth = 1.6 * dpr; g.lineJoin = 'round'; g.beginPath(); tr.forEach((p, i) => (i ? g.lineTo(X(p[0]), X(p[1])) : g.moveTo(X(p[0]), X(p[1])))); g.lineTo(X(P.x), X(P.z)); g.stroke(); }
      const W = state.traffic.wanted; if (W.stars > 0) for (const u of state.traffic.units) if (u.mode === 'chase') { g.fillStyle = (performance.now() / 200 | 0) % 2 ? '#ff3344' : '#3f7bff'; g.beginPath(); g.arc(X(u.x), X(u.z), 2.4 * dpr, 0, 7); g.fill(); }
      const A = state.events.active; if (A && A.nextCp) { g.fillStyle = '#ff8a3a'; g.beginPath(); g.arc(X(A.nextCp.x), X(A.nextCp.z), 3 * dpr, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = dpr; g.beginPath(); g.arc(X(P.x), X(P.z), (260 + Math.min(200, P.speed * 3)) * k, 0, 7); g.stroke();
      g.save(); g.translate(X(P.x), X(P.z)); g.rotate(Math.PI - P.heading); g.fillStyle = '#fff'; g.strokeStyle = '#ff5a2a'; g.lineWidth = 1.5 * dpr; g.beginPath(); g.moveTo(0, -7 * dpr); g.lineTo(4.6 * dpr, 5 * dpr); g.lineTo(0, 2.4 * dpr); g.lineTo(-4.6 * dpr, 5 * dpr); g.closePath(); g.fill(); g.stroke(); g.restore();
    },
    placeName(P) {
      const q = world.roadQuery(P.x, P.z, 1); if (q && q.dist < q.road.width) return q.road.name;
      let b = AREAS[0], bd = 1e18; for (const a of AREAS) { const d = (a[1] - P.x) ** 2 + (a[2] - P.z) ** 2; if (d < bd && !(a[3] && d > a[3] ** 2)) { bd = d; b = a; } } return b[0] + '附近';
    },
    update(state, dt) {
      H.drawIsle(state); if ((placeT -= dt) <= 0) { placeT = 0.4; $('place').textContent = H.placeName(state.player); }
      const P = state.player, kmh = P.speed * 3.6;
      H.drawSpeedo(P, kmh);
      H.drawMinimap(state);
      $('credits').textContent = fmt(state.save.credits);
      $('clock').textContent = state.env.clock();
      // skill chain
      const S = state.skills, sk = $('skill');
      if (S.active || S.drift > 0) {
        sk.classList.add('show');
        $('sk-pts').textContent = fmt(S.pending);
        $('sk-mult').textContent = '×' + S.mult;
        $('sk-last').textContent = S.drift > 0 ? `漂移 ${fmt(S.drift)}` : (S.lastT < 2 ? `${S.last} +${fmt(S.lastPts)}` : '');
        $('sk-bar').style.transform = `scaleX(${Math.max(0, 1 - S.timer / 3.5)})`;
      } else sk.classList.remove('show');
      // wanted
      const W = state.traffic.wanted, wd = $('wanted');
      if (W.stars > 0) {
        wd.classList.add('show');
        $('stars').textContent = '★'.repeat(W.stars) + '☆'.repeat(5 - W.stars);
        $('wanted-why').textContent = '原因：' + (state.evidence.list().slice(-3).join('、') || '拒不停车');
        $('evade').style.transform = `scaleX(${W.evadeFrac || 0})`;
        $('wanted-tip').textContent = W.bustFrac > 0.05 ? '快跑！警察正在逮捕你' : W.flat > 0 ? '爆胎了，撑住方向' : W.search ? '他们跟丢了，躲开红圈' : W.heliNear > 0.5 ? '直升机盯着你，找掩护' : '甩开警车，离开他们的视线';
        wd.classList.toggle('search', !!W.search); wd.classList.toggle('bust', W.bustFrac > 0.05);
      } else wd.classList.remove('show');
      const cr = $('crime'), ev = state.evidence; cr.classList.toggle('show', !W.stars && ev.v > 0.5); if (ev.v > 0.5) { $('crime-n').textContent = Math.round(ev.v) + '%'; $('crime-bar').style.transform = `scaleX(${ev.v / 100})`; $('crime-last').textContent = ev.last; cr.classList.toggle('hot', ev.v > 65); }
      // race panel
      const A = state.events.active, rp = $('race');
      if (A) {
        rp.classList.add('show');
        $('race-name').textContent = A.tt ? `${A.def.name} · 追${A.tt.vs}` : A.def.name;
        if (A.mission && !A.route0) {
          $('race-pos').innerHTML = `<b>${A.big}</b><small>${A.unit}</small>`; $('race-sub').textContent = A.sub; $('race-bar').style.transform = `scaleX(${Math.max(0, Math.min(1, A.prog))})`;
        } else if (A.chase) {
          $('race-pos').innerHTML = `<b>${Math.max(0, A.timeLeft).toFixed(1)}</b><small>秒</small>`;
          $('race-sub').textContent = `撞毁 ${W.wrecks} · 路障 ${W.blocks}`;
          $('race-bar').style.transform = `scaleX(${1 - Math.max(0, A.timeLeft) / 60})`;
        } else if (A.tt) {
          const T = A.tt, d = T.delta; $('race-pos').innerHTML = d == null ? `<b>${fmtTime(T.ref ? T.ref.time : T.goals[1])}</b><small>${T.vs || '目标'}</small>` : `<b class="${d <= 0 ? 'up' : 'down'}">${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}</b><small>秒</small>`;
          $('race-sub').textContent = (A.route.closed ? `${A.lap || 1}/${A.route.laps} 圈 · ` : '') + fmtTime(A.t); $('race-bar').style.transform = `scaleX(${A.progress || 0})`;
        } else {
          $('race-pos').innerHTML = `<b>${A.place || A.racers.length + 1}</b><small>/${A.racers.length + 1}</small>`;
          $('race-sub').textContent = (A.route.closed ? `第 ${A.lap || 1}/${A.route.laps} 圈 · ` : '') + fmtTime(A.t);
          $('race-bar').style.transform = `scaleX(${A.progress || 0})`;
        }
        const cd = $('countdown');
        if (A.countdown > 0) { cd.textContent = Math.ceil(A.countdown); cd.className = 'show'; }
        else if (A.countdown > -1) { cd.textContent = 'GO!'; cd.className = 'show go'; A.countdown -= dt; }
        else cd.className = '';
        // arrow to next checkpoint
        const ar = $('arrow');
        if (A.nextCp && !A.chase) {
          const to = A.guide || A.nextCp, ang = Math.atan2(to.x - P.x, to.z - P.z) - P.heading;
          const deg = -ang * 180 / Math.PI;
          ar.style.transform = `translateX(-50%) rotate(${deg}deg)`; ar.classList.add('show');
          $('cp-dist').textContent = A.def.id === 'bomb' || A.def.id === 'drift' || A.def.id === 'near' ? '' : Math.round(A.mission && A.left > 60 ? A.left : Math.hypot(A.nextCp.x - P.x, A.nextCp.z - P.z)) + ' m';
        } else ar.classList.remove('show');
      } else { rp.classList.remove('show'); $('arrow').classList.remove('show'); $('countdown').className = ''; }
      // drift zone
      const dz = state.events.driftZone, dzEl = $('dzone');
      if (dz) { dzEl.classList.add('show'); dzEl.innerHTML = `${dz.zone.name}<b>${fmt(dz.score)}</b>`; } else dzEl.classList.remove('show');
      // interact prompt
      const pr = $('prompt');
      const nm = state.events.nearMarker;
      if (nm && !A) { pr.classList.add('show'); $('prompt-txt').innerHTML = `<b>${nm.name}</b> · ${nm.type}`; $('btn-tt').style.display = nm.mission || nm.chase ? 'none' : ''; } else pr.classList.remove('show');
      // nitro flash class
      document.body.classList.toggle('nitro', P.nitroOn);
    },
  };
  H.resize();
  addEventListener('resize', H.resize);
  return H;
}
