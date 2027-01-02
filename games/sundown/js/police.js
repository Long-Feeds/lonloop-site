// 落日狂飙 — 警察：巡逻、分工追捕、路障与阻胎钉、直升机、视线搜捕、无线电
import * as THREE from '../vendor/three.module.min.js';
import { buildFarCar, POLICE, POLICE_SUV } from './cars.js?v=d11dac6a';
import { Vehicle } from './physics.js?v=d11dac6a';
import { carContact } from './traffic.js?v=d11dac6a';
import { dentOther, healOther } from './damage.js?v=d11dac6a';
import { clamp, wrapAngle } from './noise.js?v=d11dac6a';
import { compose } from './radio.js?v=d11dac6a';

const R = Math.random;
const CAP = [0, 60, 66, 74, 82, 88]; // 各星级警车极速（m/s）
const DIRS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
const compass = (vx, vz) => DIRS[Math.round(((Math.atan2(vx, -vz) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];

export function createPolice(scene, world, game, quality, T) {
  const hi = quality !== 'low';
  const { spawn, roadPoint, cars, inView } = T;
  const tmp = {}, ct = {}, hits = [];

  // ---------- 车辆 ----------
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const mkGlow = (col) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.visible = false; return s; };
  function mkUnit(spec) {
    const mesh = buildFarCar(spec, undefined, { quality });
    const gr = mkGlow(0xff2028), gb = mkGlow(0x2a58ff), y = spec.suv ? 1.68 : 1.55;
    gr.position.set(-0.42, y, -0.3); gb.position.set(0.42, y, -0.3); mesh.add(gr, gb); scene.add(mesh);
    // 前大灯光晕：迎面开来或出现在后视镜里时一眼能看到
    const beams = [-0.66, 0.66].map((x) => { const b = mkGlow(0xfff3dc); b.position.set(x, spec.suv ? 0.82 : 0.66, spec.L / 2 + 0.06); b.scale.setScalar(0.95); mesh.add(b); return b; });
    return { mesh, spec, beams, glow: [gr, gb], mode: 'idle', veh: null, x: 0, y: 0, z: 0, h: 0, hp: 100, stuckT: 0, revT: 0, stun: 0, phase: R() * 10, role: 'tail', side: 1, los: false, losT: R() * 0.25, strikeT: 0, strikeCd: 0, smokeT: 0 };
  }
  const units = [];
  const nSedan = hi ? 5 : 3, nSuv = hi ? 2 : 1, nPatrol = hi ? 3 : 2;
  for (let i = 0; i < nSedan; i++) units.push(mkUnit(POLICE));
  for (let i = 0; i < nSuv; i++) units.push(mkUnit(POLICE_SUV));

  const W = { stars: 0, evade: 0, bust: 0, chaseT: 0, lastHit: 0, enabled: true, noEscape: false, seen: false, unseenT: 0, search: false, lastX: 0, lastZ: 0, wrecks: 0, blocks: 0, time: 0, nearest: 999, near: null, yelp: 0, pan: 0, closing: 0, evadeFrac: 0, bustFrac: 0, heliNear: 0, flat: 0 };

  // ---------- 无线电 ----------
  const radio = { t: 0, q: [], last: {} };
  // text 是中文字幕，seq 是英语播报的片段编号（见 radio.js）；闲聊排队太久就过时了，不再播
  function say(key, text, gap, urgent, ...seq) {
    const now = W.clock || 0;
    if (radio.last[key] !== undefined && now - radio.last[key] < gap) return;
    radio.last[key] = now;
    const m = { text, seq: compose(seq), t: now, urgent };
    if (urgent) { let i = 0; while (i < radio.q.length && radio.q[i].urgent) i++; radio.q.splice(i, 0, m); } else radio.q.push(m);
    if (radio.q.length > 3) radio.q.length = 3;
  }
  const at = (P) => { const n = where(P); return n === '野外' ? 'off' : 'p:' + n; }, spd = (P) => (kmh(P) < 40 ? '' : 'kmh' + Math.min(400, kmh(P))), dir = (P) => 'dir' + DIRS.indexOf(compass(P.vx, P.vz));
  const where = (P) => { const q = world.roadQuery(P.x, P.z, 1); return q && q.dist < q.road.width && q.road.name || '野外'; };
  const kmh = (P) => Math.round(P.speed * 0.36) * 10;

  // ---------- 灯光（开局就建好，避免中途重编译着色器）----------
  const copLight = hi ? [new THREE.PointLight(0xff2030, 0, 34, 1.6), new THREE.PointLight(0x2a50ff, 0, 34, 1.6)] : [];
  copLight.forEach((l) => scene.add(l));

  // ---------- 直升机 ----------
  const heli = (() => {
    const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.35, metalness: 0.4 }), white = new THREE.MeshStandardMaterial({ color: 0xe8eaee, roughness: 0.4 }), glass = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.08, metalness: 0.2 });
    const add = (geo, mat, x, y, z, s) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (s) m.scale.set(...s); g.add(m); return m; };
    // 机身：上白下黑的双色涂装，机头整块玻璃，顶上发动机舱收进尾梁
    const fus = new THREE.SphereGeometry(1, 32, 20), fp = fus.attributes.position, fc = new Float32Array(fp.count * 3);
    for (let i = 0; i < fp.count; i++) { let x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i); const k = z < 0 ? 1 - z * z * 0.55 : 1 - z * z * 0.12; fp.setXYZ(i, x * 1.0 * k, y * 1.12 * k + (z < 0 ? -z * z * -0.38 : -z * z * 0.12), z * (z < 0 ? 2.7 : 2.15)); const w = y > -0.12 ? 0.9 : 0.02; fc[i * 3] = fc[i * 3 + 1] = fc[i * 3 + 2] = w; }
    fus.setAttribute('color', new THREE.BufferAttribute(fc, 3)); fus.computeVertexNormals();
    add(fus, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }), 0, 0, 0);
    add(new THREE.SphereGeometry(1, 28, 18), glass, 0, 0.1, 1.02, [0.93, 0.92, 1.16]);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.62, 0.95), glass, sx * 0.93, 0.3, -0.35);
    add(new THREE.CapsuleGeometry(0.46, 1.5, 4, 12).rotateX(Math.PI / 2), dark, 0, 1.12, -0.7, [1, 0.8, 1]);
    add(new THREE.CylinderGeometry(0.36, 0.13, 4.8, 12).rotateX(-Math.PI / 2), white, 0, 0.42, -4.2); add(new THREE.CylinderGeometry(0.31, 0.27, 0.8, 12).rotateX(-Math.PI / 2), dark, 0, 0.42, -3.6);
    add(new THREE.BoxGeometry(0.09, 1.6, 0.7), dark, 0, 1.05, -6.35).rotation.x = -0.35; add(new THREE.BoxGeometry(2, 0.06, 0.45), white, 0, 0.45, -5.6);
    add(new THREE.CylinderGeometry(0.13, 0.2, 0.7, 8), dark, 0, 1.6, -0.3); add(new THREE.SphereGeometry(0.24, 12, 10), dark, 0, -1.15, 1.3);
    for (const sx of [-1, 1]) { add(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 6).rotateX(Math.PI / 2), dark, sx * 1.15, -1.55, 0.1); add(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), dark, sx * 1, -1.15, 1); add(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), dark, sx * 1, -1.15, -0.9); }
    const rotor = new THREE.Group(); rotor.position.y = 1.9; for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 5.2).translate(0, 0, 2.6), dark); b.rotation.y = i * Math.PI / 2; rotor.add(b); }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5.2, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x223, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false })); rotor.add(disc); g.add(rotor);
    const tail = new THREE.Group(); tail.position.set(0.18, 0.95, -6.3); for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.5, 0.12), dark); b.rotation.x = i * Math.PI / 2; tail.add(b); } g.add(tail);
    const gr = mkGlow(0xff2028), gb = mkGlow(0x2a58ff); gr.position.set(-0.9, -1.2, 0.6); gb.position.set(0.9, -1.2, 0.6); gr.scale.setScalar(2.5); gb.scale.setScalar(2.5); g.add(gr, gb);
    g.visible = false; scene.add(g);
    // 探照灯光锥 + 地面光斑
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1, 1, 28, 1, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { a: { value: 0.1 } }, vertexShader: 'varying float k; void main(){ k = -position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float a; varying float k; void main(){ gl_FragColor = vec4(vec3(.85,.93,1.)*a*(1.-k*.75), 1.); }' }));
    cone.visible = false; cone.frustumCulled = false; scene.add(cone);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xdfeaff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3 })); pool.visible = false; pool.renderOrder = 3; scene.add(pool);
    const spot = hi ? new THREE.SpotLight(0xe4eeff, 0, 120, 0.2, 0.45, 0.6) : null; if (spot) { scene.add(spot); scene.add(spot.target); }
    return { g, rotor, tail, cone, pool, spot, glow: [gr, gb], x: 0, y: 0, z: 0, vx: 0, vz: 0, h: 0, state: 'off', t: 0, cd: 0, lx: 0, lz: 0 };
  })();

  // ---------- 路障 ----------
  const rb = (() => {
    const cs = [mkUnit(POLICE), mkUnit(hi ? POLICE_SUV : POLICE)];
    cs.forEach((u) => (u.mesh.visible = false));
    const stripe = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#e0261c'; for (let i = -32; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 32); g.lineTo(i + 16, 32); g.lineTo(i + 48, 0); g.lineTo(i + 32, 0); g.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const bars = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.32, 0.08), new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.6 })); m.position.y = 0.95;
      const legs = new THREE.MeshStandardMaterial({ color: 0x33363c }); for (const x of [-0.9, 0.9]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.05, 0.5), legs); l.position.set(x, 0.5, 0); g.add(l); }
      const l = mkGlow(0xffa020); l.position.set(0, 1.25, 0); l.scale.setScalar(1.6); g.add(m, l); g.visible = false; scene.add(g); bars.push({ g, l, x: 0, y: 0, z: 0, h: 0, fly: false, vx: 0, vy: 0, vz: 0, w: 0 });
    }
    // 阻胎钉：一条带钉的黑带
    const sg = new THREE.Group(); const strip = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.05, 0.62), new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.8 })); strip.position.y = 0.05; sg.add(strip);
    const spk = new THREE.InstancedMesh(new THREE.ConeGeometry(0.045, 0.17, 5).translate(0, 0.14, 0), new THREE.MeshStandardMaterial({ color: 0xd6dae0, metalness: 0.9, roughness: 0.25 }), 54), m4 = new THREE.Matrix4(); for (let i = 0; i < 54; i++) spk.setMatrixAt(i, m4.makeTranslation(-2.6 + (i % 18) * 0.306, 0, -0.2 + (i / 18 | 0) * 0.2)); sg.add(spk); sg.visible = false; scene.add(sg);
    return { on: false, cars: cs, bars, sg, spikes: false, x: 0, z: 0, dx: 0, dz: 0, cd: 12, y: 0, hit: false, spikeLat: 0 };
  })();

  // ---------- 玩家轨迹（追车沿着你走过的线追，不会穿房子抄近路）----------
  const trail = [];
  function crumb(P) {
    const l = trail[trail.length - 1];
    if (!l || Math.hypot(P.x - l.x, P.z - l.z) > 5) { trail.push({ x: P.x, z: P.z, v: P.speed }); if (trail.length > 130) trail.shift(); }
  }
  function los(ax, az, bx, bz) {
    const ay = world.groundY(ax, az) + 1.5, by = world.groundY(bx, bz) + 1.2, n = 7;
    for (let i = 1; i < n; i++) {
      const k = i / n, x = ax + (bx - ax) * k, z = az + (bz - az) * k;
      if (world.terrainH(x, z) > ay + (by - ay) * k + 0.6) return false;
      world.collide(x, z, 0.3, hits); for (const h of hits) if (h.o.kind === 'building') return false;
    }
    return true;
  }

  function startPatrol(u, px, pz) {
    reset(u); u.mode = 'patrol'; u.speed = 0;
    if (!spawn(u, px, pz, 250, 700)) { u.mode = 'idle'; u.mesh.visible = false; return; }
    u.base = Math.max(u.base, 17);
  }
  function reset(u) { u.veh = null; u.hp = 100; u.stuckT = u.revT = u.stun = u.strikeT = 0; u.strikeCd = 2; u.role = 'tail'; u.los = false; u.mesh.rotation.set(0, 0, 0); healOther(u.mesh); u.lights = false; }
  function idle(u) { reset(u); u.mode = 'idle'; u.mesh.visible = false; }

  // 找一个看不见的地方投放增援：优先从身后追上来，三星以上有概率迎面拦截
  function placeUnit(u, P, first) {
    const head = !first && W.stars >= 3 && R() < 0.4;
    const q = world.roadQuery(P.x, P.z, 1);
    if (head && q && q.dist < q.road.width) {
      const sgn = (q.dx * P.vx + q.dz * P.vz) >= 0 ? 1 : -1, i = q.i + sgn * Math.round((210 + R() * 90) / 3);
      if (q.road.closed || (i > 4 && i < q.road.n - 4)) {
        roadPoint(q.road, i, 0, tmp);
        if (!los(tmp.x, tmp.z, P.x, P.z) || Math.hypot(tmp.x - P.x, tmp.z - P.z) > 190) { u.x = tmp.x; u.z = tmp.z; u.h = Math.atan2(-tmp.dx * sgn, -tmp.dz * sgn); u.v0 = 22; return; }
      }
    }
    for (let k = trail.length - 1; k >= 0; k--) {
      const c = trail[k], d = Math.hypot(c.x - P.x, c.z - P.z);
      if (d > (first ? 70 : 95) && d < 230 && !inView(c.x, c.z) && !units.some((o) => o !== u && o.mode === 'chase' && Math.hypot(o.x - c.x, o.z - c.z) < 12)) { const nx = trail[Math.min(k + 1, trail.length - 1)]; u.x = c.x; u.z = c.z; u.h = nx === c ? P.heading : Math.atan2(nx.x - c.x, nx.z - c.z); u.v0 = Math.max(18, Math.min(P.speed + 4, 60)); return; }
    }
    // 还没跑出轨迹（刚开局）：直接放在玩家身后的路上
    if (q && q.dist < q.road.width) {
      const s = (q.dx * Math.sin(P.heading) + q.dz * Math.cos(P.heading)) >= 0 ? 1 : -1;
      for (let m = first ? 45 : 95; m < 200; m += 14) {
        const i = q.i - s * Math.round(m / 3); if (!q.road.closed && (i < 3 || i > q.road.n - 4)) break;
        roadPoint(q.road, i, s * (m % 28 < 14 ? 2.6 : -2.6), tmp);
        if (inView(tmp.x, tmp.z) || units.some((o) => o !== u && o.mode === 'chase' && Math.hypot(o.x - tmp.x, o.z - tmp.z) < 11)) continue;
        u.x = tmp.x; u.z = tmp.z; u.h = Math.atan2(tmp.dx * s, tmp.dz * s); u.v0 = Math.max(8, Math.min(P.speed + 6, 55)); return;
      }
    }
    const c = { mesh: u.mesh };
    if (spawn(c, P.x, P.z, 110, 260, inView)) { roadPoint(c.road, c.u, c.lane, tmp); u.x = tmp.x; u.z = tmp.z; const s = (tmp.dx * (P.x - tmp.x) + tmp.dz * (P.z - tmp.z)) >= 0 ? 1 : -1; u.h = Math.atan2(tmp.dx * s, tmp.dz * s); }
    else { u.x = P.x - Math.sin(P.heading) * 130; u.z = P.z - Math.cos(P.heading) * 130; u.h = P.heading; }
    u.v0 = 20;
  }
  function deploy(u, P, first) {
    const was = u.mode === 'patrol';
    if (was) u.v0 = u.speed || 15; else { reset(u); placeUnit(u, P, first); }
    u.mode = 'chase'; u.hp = 100; u.strikeCd = 2 + R() * 2;
    u.veh = new Vehicle(u.spec, world); u.veh.radius = 1.05; u.veh.place(u.x, u.z, u.h, u.v0);
    u.veh.onEvent = (type, d) => { if (type === 'crash' && d.impact > 14) damage(u, (d.impact - 12) * 3, false); };
    u.mesh.visible = true;
  }
  function damage(u, amt, byPlayer) {
    if (u.mode !== 'chase') return;
    u.hp -= amt / (u.spec.suv ? 2 : 1); if (byPlayer) u.byP = 4;
    game.sparks(u.x, u.y + 0.7, u.z, 10, u.veh.vx, u.veh.vz);
    if (u.hp <= 0) {
      u.mode = 'wreck'; u.wreckT = 0; u.lights = false; u.veh.yawRate += (R() - 0.5) * 5; u.veh.vy = 3 + R() * 2; u.veh.y += 0.4;
      const mine = byPlayer || u.byP > 0; if (mine) W.wrecks++; game.onCopWreck(u, mine);
      say('wreck', mine ? '警员车辆受损退出追捕！请求增援！' : '我撞车了，退出追捕，其他单位继续！', 5, true, ...(mine ? ['hit', 'copy'] : ['crash']));
    }
  }

  // ---------- 分工 ----------
  let roleT = 0;
  function assignRoles(P) {
    const fx = Math.sin(P.heading), fz = Math.cos(P.heading), rx = -fz, rz = fx;
    const list = units.filter((u) => u.mode === 'chase').map((u) => { const dx = u.x - P.x, dz = u.z - P.z; u.lon = dx * fx + dz * fz; u.lat = dx * rx + dz * rz; u.d = Math.hypot(dx, dz); return u; }).sort((a, b) => a.d - b.d);
    let pit = 0, fl = 0, blk = 0;
    for (const u of list) {
      const old = u.role;
      if (u.spec.suv && W.stars >= 3) u.role = 'ram';
      else if (u.lon > 9 && u.d < 80 && blk < (W.stars >= 3 ? 2 : 1) && W.stars >= 2) { u.role = 'block'; blk++; }
      else if (u.d < 45 && W.stars >= 2 && pit < 1) { u.role = 'pit'; pit++; }
      else if (u.d < 60 && fl < 2) { u.role = 'flank'; u.side = fl === 0 ? (Math.sign(u.lat) || 1) : -list.find((o) => o.role === 'flank').side; fl++; }
      else u.role = 'tail';
      if (u.role === 'pit' && old !== 'pit') u.side = Math.sign(u.lat) || (R() < 0.5 ? 1 : -1);
    }
  }

  function drive(u, P, dt) {
    const v = u.veh, dx = P.x - v.x, dz = P.z - v.z, d = Math.hypot(dx, dz);
    const fx = Math.sin(P.heading), fz = Math.cos(P.heading), rx = -fz, rz = fx;
    const lon = -(dx * fx + dz * fz), lat = -(dx * rx + dz * rz);
    u.d = d; u.lon = lon; u.lat = lat;
    let tx, tz, vd, tight = false;
    const pv = P.speed, closing = clamp((d - 12) * 0.35, -4, 24);
    if (W.search) {
      // 失去目标：到最后目击点附近散开找
      if (!u.sx || Math.hypot(u.sx - v.x, u.sz - v.z) < 14 || (u.sT -= dt) < 0) {
        const a = R() * 6.28, r = 20 + R() * Math.min(150, 40 + W.unseenT * 14), q = world.roadQuery(W.lastX + Math.cos(a) * r, W.lastZ + Math.sin(a) * r, 3);
        if (q) { u.sx = q.road.x[q.i]; u.sz = q.road.z[q.i]; } else { u.sx = W.lastX; u.sz = W.lastZ; } u.sT = 9;
      }
      tx = u.sx; tz = u.sz; vd = 26;
      const q = world.roadQuery(v.x, v.z, 1); if (q && q.dist < q.road.width && Math.hypot(tx - v.x, tz - v.z) > 40) { const s = (q.dx * (tx - v.x) + q.dz * (tz - v.z)) >= 0 ? 1 : -1; roadPoint(q.road, q.i + s * 8, 0, tmp); tx = tmp.x; tz = tmp.z; }
    } else {
      u.sx = 0;
      let bi = -1, bd = 24 * 24;
      if (d > 32 || !u.los) for (let i = 0; i < trail.length; i++) { const e = (trail[i].x - v.x) ** 2 + (trail[i].z - v.z) ** 2; if (e < bd) { bd = e; bi = i; } }
      if (bi >= 0 && bi < trail.length - 4 && lon < 10) {
        const c = trail[Math.min(trail.length - 1, bi + 3 + Math.round(v.speed * 0.11))];
        tx = c.x; tz = c.z; vd = Math.max(c.v, 16) + closing;
      } else if (d > 75) {
        const q = world.roadQuery(v.x, v.z, 1);
        if (q && q.dist < q.road.width) {
          const s = (q.dx * dx + q.dz * dz) >= 0 ? 1 : -1, n1 = q.i + s * Math.round(4 + v.speed * 0.16), n2 = n1 + s * 9;
          roadPoint(q.road, n1, 0, tmp); tx = tmp.x; tz = tmp.z; const ax = tmp.dx, az = tmp.dz; roadPoint(q.road, n2, 0, tmp);
          const k = Math.abs(wrapAngle(Math.atan2(tmp.dx, tmp.dz) - Math.atan2(ax, az))) / 27; vd = Math.min(pv + closing, Math.sqrt(16 / Math.max(k, 1e-3)));
        } else { tx = P.x; tz = P.z; vd = 24; }
      } else {
        tight = true; const lead = clamp(d / 45, 0, 1.2);
        if (u.role === 'pit') {
          if (u.strikeT > 0) { u.strikeT -= dt; tx = P.x + fx * 9 - rx * u.side * 2.2; tz = P.z + fz * 9 - rz * u.side * 2.2; vd = pv + 5; if (u.strikeT <= 0) { u.strikeCd = 3.2; u.side *= R() < 0.35 ? -1 : 1; } }
          else {
            tx = P.x + P.vx * 0.22 - fx * 0.4 + rx * u.side * 2.75; tz = P.z + P.vz * 0.22 - fz * 0.4 + rz * u.side * 2.75; vd = pv + clamp((-1.2 - lon) * 0.9, -7, 16);
            if (u.strikeCd <= 0 && lon > -5.2 && lon < 0.6 && Math.abs(lat) < 4.4 && pv > 14) { u.strikeT = 0.75; u.side = Math.sign(lat) || u.side; say('pit', '准备实施 PIT 逼停，让开！', 14, false, 'pit'); }
          }
        } else if (u.role === 'flank') {
          const sq = Math.abs(lon - 1) < 4 && W.stars >= 2 ? 1.95 : 3; tx = P.x + P.vx * 0.25 + fx * 3.6 + rx * u.side * sq; tz = P.z + P.vz * 0.25 + fz * 3.6 + rz * u.side * sq; vd = pv + clamp((1.6 - lon) * 0.8, -7, 16);
        } else if (u.role === 'block') {
          tx = v.x + Math.sin(P.heading) * 14 - rx * clamp(lat, -2.2, 2.2) * 1.2; tz = v.z + Math.cos(P.heading) * 14 - rz * clamp(lat, -2.2, 2.2) * 1.2; vd = lon < 24 ? pv * 0.7 : pv * 0.88; if (lon < 24) say('box', '前车就位，减速压住他！', 16, false, 'box');
          const rel = Math.cos(v.heading - P.heading); if (rel < 0) { tx = P.x + P.vx * lead; tz = P.z + P.vz * lead; vd = 34; }
        } else if (u.role === 'ram') {
          const t = clamp(d / Math.max(12, pv + 20), 0, 1.6); tx = P.x + P.vx * t; tz = P.z + P.vz * t; vd = lon > 10 ? 34 : pv + 13;
        } else { tx = P.x + P.vx * lead * 0.5 - fx * 5; tz = P.z + P.vz * lead * 0.5 - fz * 5; vd = pv + clamp((d - 9) * 0.5, -6, 18); }
        if (pv < 5) { vd = d > 9 ? 12 : 3; }
      }
    }
    // 警车之间保持车距，避免挤成一团
    for (const o of units) if (o !== u && o.veh && o.mode === 'chase') { const ox = v.x - o.veh.x, oz = v.z - o.veh.z, od = Math.hypot(ox, oz); if (od < 9 && od > 0.1) { const k = (9 - od) * 0.55 / od; tx += ox * k; tz += oz * k; } }
    vd = clamp(vd, 0, CAP[W.stars] || 60);
    const diff = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.heading), sp = v.forwardSpeed;
    const inp = u.inp || (u.inp = {}); inp.nitro = false; inp.handbrake = false; inp.throttle = sp < vd ? 1 : 0; inp.brake = sp > vd + (tight ? 3 : 6) ? clamp((sp - vd) / 10, 0.3, 1) : 0; inp.steer = clamp(-diff * (tight ? 2.6 : 2.2), -1, 1);
    if (Math.abs(diff) > 1.2 && v.speed > 18) { inp.throttle = 0; inp.brake = 1; }
    if (Math.abs(diff) > 0.85 && v.speed > 15 && v.speed < 40) inp.handbrake = true;
    if (u.stun > 0) { u.stun -= dt; inp.throttle = 0; inp.steer *= 0.3; }
    if (v.speed < 2.2 && inp.throttle > 0.5) u.stuckT += dt; else u.stuckT = Math.max(0, u.stuckT - dt);
    if (u.stuckT > 0.9) { u.revT = 1; u.stuckT = 0; }
    if (u.revT > 0) { u.revT -= dt; inp.throttle = 0; inp.brake = 1; inp.handbrake = false; inp.steer = -Math.sign(inp.steer || 1); }
    u.strikeCd -= dt; if (u.byP > 0) u.byP -= dt;
    v.topMul = (CAP[W.stars] || 60) * 1.06 / v.spec.top; v.accMul = (d > 40 ? 1.45 : 1.15) * (P.sim ? 0.74 : 1);
    v.update(dt, inp);
    if (v.vy > 5) v.vy = 5; // 陡坡会把车弹上天，压住
  }

  function hitPlayer(u, P) {
    const v = u.veh, m2 = u.mode === 'wreck' ? 0.9 : u.spec.mass;
    if (!carContact(P, v.x, v.z, v.heading, ct)) return;
    const vn = (P.vx - v.vx) * ct.nx + (P.vz - v.vz) * ct.nz, m1 = P.spec.mass || 1, w1 = m2 / (m1 + m2);
    P.x += ct.nx * ct.pen * w1; P.z += ct.nz * ct.pen * w1; v.x -= ct.nx * ct.pen * (1 - w1); v.z -= ct.nz * ct.pen * (1 - w1);
    if (vn >= 0) return;
    const j = -(1.25 * vn) / (1 / m1 + 1 / m2), imp = -vn;
    P.vx += (j / m1) * ct.nx; P.vz += (j / m1) * ct.nz; v.vx -= (j / m2) * ct.nx; v.vz -= (j / m2) * ct.nz;
    const fx = Math.sin(P.heading), fz = Math.cos(P.heading), lon = -(ct.nx * fx + ct.nz * fz), lat = -(ct.nx * -fz + ct.nz * fx), rel = u.lon ?? 0;
    if (imp > 1.2 && u.mode === 'chase') {
      // 侧面顶后轮会把车尾推开，车身打转 —— PIT
      if (Math.abs(lat) > 0.55) { const k = clamp(rel / 2.2, -1, 1) || 0.2, amp = (P.sim ? 0.62 : 1) * clamp(imp * 0.16 * u.spec.mass, 0.2, u.strikeT > 0 ? 2.3 : 1.2); P.yawRate += Math.sign(lat) * k * amp; if (k < -0.3 && amp > 0.9 && P.speed > 12) { P.drifting = true; if (u.strikeT > 0) { u.strikeT = 0; u.strikeCd = 4; game.onPit(); } } }
      void lon;
    }
    if (imp > 3) game.sparks((P.x + v.x) / 2, P.y + 0.6, (P.z + v.z) / 2, Math.min(26, 6 + imp | 0), P.vx, P.vz);
    if (imp > 4.5) { dentOther(u.mesh, v.heading, -ct.nx, -ct.nz, ct.ob, imp); game.onCarHit(imp, 'police', false, ct); }
    if (u.mode === 'chase') {
      if (imp > 8) { u.stun = Math.max(u.stun, 0.5); damage(u, (imp - 6) * 5.5 * (0.7 + 0.45 * m1), true); }
      if (imp > 15) api.addStar('ram');
    }
  }

  // ---------- 路障 ----------
  const ORX = (d) => [-d.dz, d.dx];
  function clearBlock() { if (!rb.on) return; rb.on = false; rb.cars.forEach((u) => { u.mesh.visible = false; u.mode = 'idle'; }); rb.bars.forEach((b) => (b.g.visible = false)); rb.sg.visible = false; }
  function tryBlock(P) {
    const q = world.roadQuery(P.x, P.z, 1); if (!q || q.dist > q.road.width * 0.7 || P.speed < 22) return false;
    const road = q.road, sgn = (q.dx * P.vx + q.dz * P.vz) >= 0 ? 1 : -1, i = q.i + sgn * Math.round(clamp(P.speed * 6.2, 200, 420) / 3);
    if (!road.closed && (i < 8 || i > road.n - 8)) return false;
    roadPoint(road, i, 0, tmp); if (Math.hypot(tmp.x - P.x, tmp.z - P.z) < 170) return false;
    const d = { x: tmp.x, z: tmp.z, y: tmp.y, dx: tmp.dx * sgn, dz: tmp.dz * sgn }, [rx, rz] = ORX(d), w = road.width, gs = R() < 0.5 ? 1 : -1; // rx：行进方向的右手边
    Object.assign(rb, { on: true, x: d.x, z: d.z, y: d.y, dx: d.dx, dz: d.dz, hit: false, passed: false, t: 0, warned: false });
    const lat0 = -gs * (w / 2 - 2.5), lat1 = lat0 + gs * 4.9;
    [[rb.cars[0], lat0, 0], [rb.cars[1], lat1, 1.2]].forEach(([u, lat, back], k) => {
      u.mode = 'block'; healOther(u.mesh); u.x = d.x + rx * lat - d.dx * back; u.z = d.z + rz * lat - d.dz * back; u.y = world.groundY(u.x, u.z); u.h = Math.atan2(rx, rz) + (k ? 0.22 : -0.18) + (R() - 0.5) * 0.2; u.kv = null; u.lights = true;
      u.mesh.visible = true; u.mesh.position.set(u.x, u.y + 0.045, u.z); u.mesh.rotation.set(0, u.h, 0);
    });
    const gap0 = lat1 + gs * 2.7, gapEnd = gs * (w / 2 + 0.6);
    rb.spikes = R() < 0.6; rb.spikeLat = (gap0 + gapEnd) / 2; rb.spikeHalf = Math.max(1.6, Math.abs(gapEnd - gap0) / 2);
    rb.sg.visible = rb.spikes; const sx = d.x + rx * rb.spikeLat - d.dx * 7, sz = d.z + rz * rb.spikeLat - d.dz * 7; rb.sg.position.set(sx, world.groundY(sx, sz), sz); rb.sg.rotation.y = Math.atan2(d.dx, d.dz); rb.sg.scale.x = rb.spikeHalf / 2.7; rb.spx = sx; rb.spz = sz;
    rb.bars.forEach((b, k) => { const la = k < 2 ? lat0 + gs * k * 3.4 : gs * (w / 2 + 1.4), bk = k < 2 ? 15 + k * 2 : 4 + (k - 2) * 7; b.x = d.x + rx * la - d.dx * bk; b.z = d.z + rz * la - d.dz * bk; b.y = world.groundY(b.x, b.z); b.h = Math.atan2(d.dx, d.dz) + (R() - 0.5) * 0.3; b.fly = false; b.g.visible = true; b.g.position.set(b.x, b.y, b.z); b.g.rotation.set(0, b.h, 0); });
    say('rb', `前方${road.name}已设卡，${rb.spikes ? '缺口布置阻胎钉' : '封锁车道'}，把他赶过去！`, 6, true, 'rb', road.name ? 'p:' + road.name : '', rb.spikes ? 'rbspike' : 'rbclosed');
    return true;
  }
  function updateBlock(P, dt) {
    if (!rb.on) return;
    rb.t += dt;
    const lx = P.x - rb.x, lz = P.z - rb.z, along = lx * rb.dx + lz * rb.dz, [rx, rz] = ORX(rb), lat = lx * rx + lz * rz, d = Math.hypot(lx, lz);
    rb.dist = d; rb.along = along;
    if (!rb.warned && along > -190 && along < 0) { rb.warned = true; game.onRoadblock(rb.spikes); }
    for (const u of rb.cars) {
      if (u.kv) { const k = Math.exp(-1.5 * dt); u.kv.x *= k; u.kv.z *= k; u.kv.w *= k; u.x += u.kv.x * dt; u.z += u.kv.z * dt; u.h += u.kv.w * dt; u.y = world.groundY(u.x, u.z); u.mesh.position.set(u.x, u.y + 0.045, u.z); u.mesh.rotation.y = u.h; }
      if (d < 40 && carContact(P, u.x, u.z, u.h, ct)) {
        const kv = u.kv || (u.kv = { x: 0, z: 0, w: 0 }), vn = (P.vx - kv.x) * ct.nx + (P.vz - kv.z) * ct.nz; P.x += ct.nx * ct.pen * 0.6; P.z += ct.nz * ct.pen * 0.6; u.x -= ct.nx * ct.pen * 0.4; u.z -= ct.nz * ct.pen * 0.4;
        if (vn < 0) {
          const m1 = P.spec.mass || 1, m2 = 0.75 * u.spec.mass, j = -(1.15 * vn) / (1 / m1 + 1 / m2); P.vx += (j / m1) * ct.nx; P.vz += (j / m1) * ct.nz; kv.x -= (j / m2) * ct.nx; kv.z -= (j / m2) * ct.nz; kv.w += (R() - 0.5) * -vn * 0.35;
          game.sparks((P.x + u.x) / 2, P.y + 0.6, (P.z + u.z) / 2, Math.min(34, 10 - vn | 0), P.vx, P.vz); if (-vn > 5) { dentOther(u.mesh, u.h, -ct.nx, -ct.nz, ct.ob, -vn); game.onCarHit(-vn * 0.8, 'police', false, ct); } if (-vn > 12) u.lights = false; if (-vn > 9) rb.hit = true;
        }
      }
    }
    for (const b of rb.bars) {
      if (!b.fly && Math.hypot(P.x - b.x, P.z - b.z) < 2.1 && P.speed > 3) { b.fly = true; b.vx = P.vx * 0.9; b.vz = P.vz * 0.9; b.vy = 4 + P.speed * 0.12; b.w = (R() - 0.5) * 12; P.vx *= 0.97; P.vz *= 0.97; game.audio.sfx('smash'); }
      if (b.fly && b.y > -50) { b.vy -= 20 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const gy = world.groundY(b.x, b.z); if (b.y < gy && b.vy < 0) { b.y = gy; b.vy *= -0.3; b.vx *= 0.6; b.vz *= 0.6; b.w *= 0.5; } b.g.position.set(b.x, b.y, b.z); b.g.rotation.x += b.w * dt; }
      b.l.material.opacity = (W.clock * 3 + b.h * 3) % 1 < 0.4 ? 1 : 0.1;
    }
    if (rb.spikes && P.contact) { const sx = P.x - rb.spx, sz = P.z - rb.spz; if (Math.abs(sx * rb.dx + sz * rb.dz) < 2.2 && Math.abs(sx * rx + sz * rz) < rb.spikeHalf + 0.9 && W.flat <= 0) { W.flat = 7; rb.spikes = false; game.onSpiked(); say('spk', '扎中了！嫌疑车辆爆胎，全体靠上去！', 4, true, 'spk'); } }
    if (!rb.passed && along > 9 && Math.abs(lat) < 40) { rb.passed = true; W.blocks++; game.onBlockPassed(rb.hit); say('through', rb.hit ? '他冲破路障了！重复，路障被冲破！' : '路障没拦住，继续追！', 4, true, rb.hit ? 'thru' : 'miss'); }
    if (rb.t > 45 || (rb.passed && along > 130) || d > 560) { clearBlock(); rb.cd = 13 + R() * 9; }
  }

  // ---------- 直升机 ----------
  function updateHeli(P, dt, night) {
    const H = heli, on = W.stars >= 4;
    if (H.state === 'off') { H.cd -= dt; if (on && H.cd <= 0) { H.state = 'in'; H.t = 0; H.x = P.x - Math.sin(P.heading) * 260 + 60; H.z = P.z - Math.cos(P.heading) * 260; H.y = P.y + 70; H.lx = P.x; H.lz = P.z; H.g.visible = true; say('heli', '空中支援已升空，我们看到他了。', 5, true, 'heli'); game.onHeli(); } }
    if (H.state === 'off') { W.heliNear = 0; H.sees = false; return; }
    H.t += dt; if (H.state !== 'out' && (H.t > 38 || !on)) { H.state = 'out'; if (on) say('heliout', '空中支援燃油不足，返航加油。', 5, false, 'heliout'); }
    const out = H.state === 'out', sw = Math.sin(H.t * 0.5) * 9, tx = out ? H.x + H.vx * 2 + 40 : P.x - Math.sin(P.heading) * 15 + Math.cos(P.heading) * sw, tz = out ? H.z + H.vz * 2 + 40 : P.z - Math.cos(P.heading) * 15 - Math.sin(P.heading) * sw, ty = (out ? 120 : 24 + Math.sin(H.t * 0.8) * 2) + world.groundY(H.x, H.z);
    const k = 1.5, ax = clamp((tx - H.x) * k - H.vx * 1.9 + (out ? 0 : P.vx * 1.9), -38, 38), az = clamp((tz - H.z) * k - H.vz * 1.9 + (out ? 0 : P.vz * 1.9), -38, 38);
    H.vx += ax * dt; H.vz += az * dt; H.x += H.vx * dt; H.z += H.vz * dt; H.y += (ty - H.y) * Math.min(1, dt * 1.1);
    const sp = Math.hypot(H.vx, H.vz); if (sp > 3) H.h += wrapAngle(Math.atan2(H.vx, H.vz) - H.h) * Math.min(1, dt * 2.5);
    H.g.position.set(H.x, H.y, H.z); H.g.rotation.order = 'YXZ'; H.g.rotation.set(clamp(sp * 0.006, 0, 0.35), H.h, clamp(-(ax * Math.cos(H.h) - az * Math.sin(H.h)) * 0.008, -0.3, 0.3)); H.rotor.rotation.y += dt * 38; H.tail.rotation.x += dt * 50;
    const d = Math.hypot(H.x - P.x, H.z - P.z); W.heliNear = clamp(1 - d / 240, 0, 1); H.sees = !out && d < 95 * (world.sight ?? 1);
    H.lx += (P.x + P.vx * 0.12 - H.lx) * Math.min(1, dt * 5); H.lz += (P.z + P.vz * 0.12 - H.lz) * Math.min(1, dt * 5);
    const gy = world.groundY(H.lx, H.lz), show = !out && d < 130; H.cone.visible = H.pool.visible = show;
    if (show) { H.cone.position.set(H.x, H.y - 1.4, H.z); const dv = _v.set(H.lx - H.x, gy - H.y + 1.4, H.lz - H.z), len = dv.length(); H.cone.quaternion.setFromUnitVectors(_down, dv.divideScalar(len)); H.cone.scale.set(6.2, len, 6.2); H.cone.material.uniforms.a.value = 0.02 + night * 0.12; H.pool.position.set(H.lx, gy + 0.2, H.lz); H.pool.scale.setScalar(19); H.pool.material.opacity = 0.05 + night * 0.16; }
    if (H.spot) { H.spot.intensity = show ? 3 + night * 34 : 0; H.spot.position.set(H.x, H.y - 1.5, H.z); H.spot.target.position.set(H.lx, gy, H.lz); }
    if (out && (H.t > 60 || d > 420)) { H.state = 'off'; H.cd = 32; H.g.visible = false; }
  }
  const _v = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);

  // 爆闪：红蓝交替、每侧连闪三下
  const strobe = (t) => { const p = (t * 2.1) % 1, s = p < 0.5 ? 0 : 1, q = (p % 0.5) * 2; return [s, (q * 3.4) % 1 < 0.55 && q < 0.88]; };

  let camX = 0, camZ = 0;
  const api = {
    units, wanted: W, rb, heli,
    init(px, pz) { units.forEach((u, i) => { if (i < nPatrol) startPatrol(u, px, pz); else idle(u); }); },
    park() { units.forEach(idle); },
    clearAll(px, pz) {
      Object.assign(W, { stars: 0, evade: 0, bust: 0, chaseT: 0, search: false, unseenT: 0, wrecks: 0, blocks: 0, time: 0, evadeFrac: 0, bustFrac: 0 });
      trail.length = 0; radio.q.length = 0; clearBlock(); rb.cd = 12;
      if (heli.state !== 'off') { heli.state = 'out'; heli.t = Math.max(heli.t, 40); }
      units.forEach((u, i) => { if (i < nPatrol) startPatrol(u, px, pz); else idle(u); });
    },
    addStar(reason) {
      if (!W.enabled) return false;
      const now = performance.now(); if (now - W.lastHit < 6000 && W.stars > 0) return false; W.lastHit = now;
      const before = W.stars; W.stars = Math.min(5, W.stars + 1);
      if (W.stars !== before) { if (!before) { W.wrecks = W.blocks = W.time = 0; W.seen = true; W.lastX = game.player.x; W.lastZ = game.player.z; } game.onWanted(W.stars, reason); api.announce(reason); }
      W.evade = 0; W.unseenT = 0; W.search = false; return true;
    },
    announce(reason) {
      const P = game.player, car = P.spec.name;
      if (W.stars === 1) say('start', `指挥中心，发现一辆${car}在${where(P)}${reason === 'speed' ? `超速，时速 ${kmh(P)}` : '肇事逃逸'}，开始追捕。`, 3, true, reason === 'speed' ? 'speed' : 'ram', 'car:' + P.spec.key, at(P), reason === 'speed' ? spd(P) : 'go');
      else say('star' + W.stars, ['', '', '目标拒绝停车，请求增援。', '调重型拦截车，准备设卡。', '授权强制逼停，呼叫空中支援。', '全岛单位注意，不惜一切拦下他！'][W.stars], 3, true, ...(W.stars === 2 ? ['backup', 'copy'] : ['star' + W.stars]));
    },
    keepStars(n) { if (W.stars < n) { W.stars = n; W.chaseT = 0; W.search = false; } },
    setStars(n) { W.stars = n; W.evade = W.bust = W.chaseT = W.unseenT = 0; W.search = false; W.seen = true; W.lastX = game.player.x; W.lastZ = game.player.z; if (n) api.announce('ram'); },

    update(dt, P, camera) {
      W.clock = (W.clock || 0) + dt; const px = P.x, pz = P.z, night = game.env ? game.env.night : 0;
      camX = camera.position.x; camZ = camera.position.z; void camX; void camZ;
      if (W.stars > 0) crumb(P); else if (trail.length) trail.shift();
      // ---- 出警 ----
      const chasers = units.filter((u) => u.mode === 'chase');
      if (W.stars > 0) {
        W.depT = (W.depT || 0) - dt;
        const want = Math.min(hi ? 7 : 4, W.stars + 1 + (W.stars >= 4 ? 1 : 0));
        if (chasers.length < want && W.depT <= 0 && W.unseenT < 0.5) {
          const ok = (q) => !q.spec.suv || W.stars >= 3;
          let u = units.filter((q) => q.mode === 'patrol' && Math.hypot(q.x - px, q.z - pz) < 260).sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz))[0];
          if (!u && W.stars >= 3) u = units.find((q) => q.mode === 'idle' && q.spec.suv);
          if (!u) u = units.find((q) => q.mode === 'idle' && ok(q)) || units.find((q) => q.mode === 'patrol');
          if (u) { deploy(u, P, chasers.length < 2); W.depT = chasers.length < 2 ? 0.5 : 2.6; }
        }
      } else if (chasers.length) for (const u of chasers) { if (units.indexOf(u) < nPatrol) startPatrol(u, px, pz); else idle(u); }
      if ((roleT -= dt) <= 0) { roleT = 0.5; assignRoles(P); }

      let nearest = 1e9, near = null, seen = false;
      for (const u of units) {
        if (u.mode === 'patrol') {
          const c = u; c.speed += clamp(c.base - c.speed, -10 * dt, 4 * dt); c.u += (c.dir * c.speed * dt) / 3;
          if ((!c.road.closed && (c.u < 1 || c.u > c.road.n - 2)) || Math.hypot(c.x - px, c.z - pz) > 900) { startPatrol(u, px, pz); continue; }
          roadPoint(c.road, c.u, c.lane, tmp); c.x = tmp.x; c.z = tmp.z; c.y = tmp.y; c.h = Math.atan2(tmp.dx * c.dir, tmp.dz * c.dir);
          u.mesh.position.set(c.x, c.y + 0.045, c.z); u.mesh.rotation.set(0, c.h, 0); u.spin = (u.spin || 0) + c.speed * dt / 0.34; for (const w of u.mesh.userData.wheels) w.spin.rotation.x = u.spin;
          const d = Math.hypot(c.x - px, c.z - pz);
          if (W.enabled && d < 75 * (world.sight ?? 1) && P.speed > 44 && W.stars === 0) game.crime('speed', 45 * dt);
          if (d < 7 && carContact(P, c.x, c.z, c.h, ct)) { P.x += ct.nx * ct.pen; P.z += ct.nz * ct.pen; const vn = P.vx * ct.nx + P.vz * ct.nz; if (vn < 0) { P.vx -= 1.3 * vn * ct.nx; P.vz -= 1.3 * vn * ct.nz; } if (W.enabled) api.addStar('ram'); game.onCarHit(Math.abs(vn), 'police', false, ct); }
          u.lights = false;
        } else if ((u.mode === 'chase' || u.mode === 'wreck') && u.veh) {
          const v = u.veh;
          if (u.mode === 'chase') {
            drive(u, P, dt); const d = Math.hypot(P.x - v.x, P.z - v.z);
            if ((u.losT -= dt) <= 0) { u.losT = 0.25; u.los = d < 40 || (d < 210 && los(v.x, v.z, P.x, P.z)); }
            if (u.los && d < (W.search ? 95 : 190) * (world.sight ?? 1)) seen = true;
            if (d < nearest) { nearest = d; near = u; }
            if (v.inWater > 1.5 || d > (W.search ? 420 : 300)) { u.farT = (u.farT || 0) + dt; if (u.farT > 1.2 && !inView(v.x, v.z)) { u.farT = 0; if (W.search && d > 420) idle(u); else if (!W.search && W.unseenT < 0.3) { placeUnit(u, P, false); v.place(u.x, u.z, u.h, u.v0); } } } else u.farT = 0;
            // 撞开挡路的民车
            for (const c of cars) { if (Math.abs(c.x - v.x) > 5 || Math.abs(c.z - v.z) > 5 || !carContact(v, c.x, c.z, c.h, ct)) continue; const vn = (v.vx - c.vx) * ct.nx + (v.vz - c.vz) * ct.nz; v.x += ct.nx * ct.pen * 0.5; v.z += ct.nz * ct.pen * 0.5; c.x -= ct.nx * ct.pen * 0.5; c.z -= ct.nz * ct.pen * 0.5; if (vn < 0) { const j = -1.2 * vn / (1 / u.spec.mass + 1); v.vx += j / u.spec.mass * ct.nx; v.vz += j / u.spec.mass * ct.nz; c.vx -= j * ct.nx; c.vz -= j * ct.nz; if (c.state === 'drive') { c.state = 'knocked'; c.t = 0; } c.spin = (R() - 0.5) * 4; if (-vn > 14) damage(u, (-vn - 12) * 2, false); } }
            for (const o of units) if (o !== u && o.veh && Math.abs(o.veh.x - v.x) < 5 && Math.abs(o.veh.z - v.z) < 5 && carContact(v, o.veh.x, o.veh.z, o.veh.heading, ct)) { const w = o.veh, vn = (v.vx - w.vx) * ct.nx + (v.vz - w.vz) * ct.nz; v.x += ct.nx * ct.pen * 0.5; v.z += ct.nz * ct.pen * 0.5; w.x -= ct.nx * ct.pen * 0.5; w.z -= ct.nz * ct.pen * 0.5; if (vn < 0) { const j = -0.6 * vn; v.vx += j * ct.nx; v.vz += j * ct.nz; w.vx -= j * ct.nx; w.vz -= j * ct.nz; if (-vn > 16) damage(u, (-vn - 14) * 3, false); } }
            u.lights = u.mode === 'chase';
          } else {
            u.wreckT += dt; const inp = u.inp; inp.throttle = 0; inp.brake = u.wreckT > 0.6 ? 0.4 : 0; inp.steer = 0; inp.handbrake = true; v.update(dt, inp); v.roll += Math.sin(Math.min(1, u.wreckT) * Math.PI) * 0.05 * (u.phase > 5 ? 1 : -1);
            if ((u.smokeT -= dt) <= 0) { u.smokeT = 0.09; game.puff(v.x + Math.sin(v.heading) * 1.6, v.y + 1, v.z + Math.cos(v.heading) * 1.6, 0x2a2a2e, 2.6, 1.7); }
            if (u.wreckT > 12 && (!inView(v.x, v.z) || u.wreckT > 24)) { if (W.stars === 0 && units.indexOf(u) < nPatrol) startPatrol(u, px, pz); else idle(u); continue; }
          }
          if (Math.hypot(P.x - v.x, P.z - v.z) < 7) hitPlayer(u, P);
          u.x = v.x; u.z = v.z; u.y = v.y; u.h = v.heading; v.applyTo(u.mesh);
          if (u.mode === 'chase' && u.hp < 45 && (u.smokeT -= dt) <= 0) { u.smokeT = 0.16; game.puff(v.x + Math.sin(v.heading) * 1.8, v.y + 0.9, v.z + Math.cos(v.heading) * 1.8, 0x9a9aa2, 1.5, 0.9); }
          if (u.mode === 'chase' && v.drifting && R() < 0.35) game.puff(v.x - Math.sin(v.heading) * 1.4, v.y + 0.3, v.z - Math.cos(v.heading) * 1.4, 0xdcdcdc, 1.8, 0.9);
        }
      }
      // ---- 路障 / 直升机 ----
      if (W.stars >= 3 && !rb.on && !W.search && (rb.cd -= dt) <= 0) rb.cd = tryBlock(P) ? 0 : 2;
      updateBlock(P, dt); updateHeli(P, dt, night); if (heli.sees) seen = true;
      // ---- 爆胎 ----
      if (W.flat > 0) {
        W.flat -= dt; P.topMul = 0.55; P.gripMul = 0.62; if (P.speed > 8) { P.yawRate += (R() - 0.5) * 0.35; if (R() < 0.6) game.sparks(P.x - Math.sin(P.heading) * 1.4, P.y + 0.12, P.z - Math.cos(P.heading) * 1.4, 2, P.vx, P.vz); }
        if (W.flat <= 0) { P.topMul = P.gripMul = 1; game.toast('自修复轮胎已充气，恢复正常', 'good'); }
      }
      // ---- 警灯 ----
      const all = rb.on ? units.concat(rb.cars) : units;
      for (const u of all) {
        const [s, on] = strobe(W.clock + u.phase), S = u.mesh.userData.siren, a = u.lights && s === 0 && on, b = u.lights && s === 1 && on;
        if (S) { S.red.color.setHex(a ? 0xff3a3a : 0x2a0204); S.blue.color.setHex(b ? 0x4a78ff : 0x03082a); }
        u.glow[0].visible = a; u.glow[1].visible = b; if (a || b) { const d = Math.hypot(u.x - camX, u.z - camZ), k = 1.5 + night * 1 + Math.min(4, d * 0.018); u.glow[0].scale.setScalar(k); u.glow[1].scale.setScalar(k); }
        const F = u.mesh.userData; if (F.setFar && u.mesh.visible) F.setFar(Math.hypot(u.x - camX, u.z - camZ) > (hi ? 48 : 26) + (F.isFar ? -4 : 4));
        u.beams[0].visible = u.lights && (s === 0 || !on); u.beams[1].visible = u.lights && (s === 1 || !on);
        u.mesh.userData.headMat.emissiveIntensity = u.lights ? 2.2 + (on ? 1.5 : 0) : 0.5 + night * 2.5;
      }
      if (copLight.length) { const u = near && nearest < 90 ? near : rb.on && rb.dist < 90 ? rb.cars[0] : null, [s, on] = strobe(W.clock + (u ? u.phase : 0)); copLight.forEach((l, i) => { l.intensity = u && u.lights && s === i && on ? 30 + night * 110 : 0; if (u) l.position.set(u.x, u.y + 2.3, u.z); }); }
      if (heli.g.visible) { const [s, on] = strobe(W.clock); heli.glow[0].visible = s === 0 && on; heli.glow[1].visible = s === 1 && on; }

      // ---- 通缉逻辑 ----
      W.nearest = nearest; W.near = near;
      if (near && near.veh) { const dx = near.x - px, dz = near.z - pz, c = Math.cos(P.heading), s = Math.sin(P.heading); W.pan = clamp((dx * -c + dz * s) / (nearest + 4), -1, 1); W.closing = -(dx * (near.veh.vx - P.vx) + dz * (near.veh.vz - P.vz)) / (nearest || 1); }
      W.heat = W.stars > 0 ? clamp(1 - nearest / 130, 0, 1) * 0.7 + W.stars * 0.06 : 0;
      if (W.stars > 0) {
        W.time += dt; W.chaseT += dt; W.seen = seen;
        if (seen) { if (W.search) { W.search = false; say('found', `发现目标！${where(P)}，向${compass(P.vx, P.vz)}逃窜！`, 6, true, 'found', 'is', at(P), dir(P)); } W.unseenT = 0; W.lastX = px; W.lastZ = pz; W.evade = Math.max(0, W.evade - dt * 3); }
        else { W.unseenT += dt; if (W.noEscape && W.unseenT > 2.5) { W.unseenT = 0; W.search = false; W.lastX = px; W.lastZ = pz; say('tip', `市民举报，目标出现在${where(P)}，全体转向！`, 9, true, 'tip', 'is', at(P), 'turn'); } else if (!W.search && W.unseenT > 1.6) { W.search = true; say('lost', `目标丢失，最后位置${where(P)}，就地展开搜索。`, 8, true, 'lost', 'last', at(P), 'perim'); } if (W.search) W.evade += dt; }
        if (W.chaseT > 34 && W.stars < 5 && !W.search) { W.chaseT = 0; W.stars++; game.onWanted(W.stars, 'escalate'); api.announce(); }
        if (!W.search && nearest < 160 && P.speed > 9) { const k = (R() * 5) | 0; say('call', [`目标沿${where(P)}向${compass(P.vx, P.vz)}行驶，时速 ${kmh(P)}。`, `我在他后面 ${Math.max(5, Math.round(nearest / 5) * 5)} 米，咬住了。`, '注意前面的民用车辆，保持安全距离。', '他想甩掉我们，别跟丢！', `${P.spec.name}速度太快了，请求前方拦截！`][k], 11, false, ...[['still', at(P), dir(P), spd(P)], [nearest < 25 ? 'near1' : nearest < 75 ? 'near2' : 'near3'], ['civ'], ['shake'], ['fast', 'copy']][k]); }
        const need = 5 + W.stars * 1.5; W.evadeFrac = clamp(W.evade / need, 0, 1); if (W.noEscape) W.evade = Math.min(W.evade, need * 0.9);
        if (W.evade >= need) { const s = W.stars, sum = { wrecks: W.wrecks, blocks: W.blocks, time: W.time }; api.clearAll(px, pz); game.onEscape(s, sum); game.onRadio('目标跟丢了，各单位收队。', null, compose(['away']), true); }
        if (nearest < 8.5 && P.speed < 3.2) W.bust += dt; else W.bust = Math.max(0, W.bust - dt * 1.2);
        const hold = P.sim ? 4 : 2.4; W.bustFrac = clamp(W.bust / hold, 0, 1); if (W.bust > 0.6) say('bust', '熄火！双手放在方向盘上！', 6, true, 'bust');
        if (W.bust >= hold) { const sum = { time: W.time, wrecks: W.wrecks, blocks: W.blocks }; api.clearAll(px, pz); game.onBusted(sum); game.onRadio('嫌疑人已被控制，大家辛苦了。', null, compose(['end']), true); }
      } else { W.evadeFrac = W.bustFrac = 0; W.search = false; }
      // ---- 无线电出队 ----
      radio.q = radio.q.filter((m) => W.clock - m.t < (m.urgent ? 14 : 7));
      if ((radio.t -= dt) <= 0 && radio.q.length && !(game.audio && game.audio.voice && game.audio.voice.busy)) { const m = radio.q.shift(); radio.t = Math.max(3, game.onRadio(m.text, null, m.seq) + 0.6); }
    },
  };
  return api;
}
