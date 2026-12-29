// 落日狂飙 — 键盘 / 触屏 / 手柄输入
export function createInput() {
  const keys = new Set();
  const pressed = new Set();
  const touch = { left: false, right: false, gas: false, brake: false, hand: false, nitro: false };
  const state = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
  let steerK = 0;
  let isTouch = false;

  addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  function bindTouch(root) {
    root.querySelectorAll('[data-t]').forEach((el) => {
      const k = el.dataset.t;
      const on = (e) => { e.preventDefault(); touch[k] = true; el.classList.add('on'); isTouch = true; };
      const off = (e) => { e.preventDefault(); touch[k] = false; el.classList.remove('on'); };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('pointerleave', off);
    });
  }

  const has = (...c) => c.some((k) => keys.has(k));
  return {
    state, bindTouch,
    get touchMode() { return isTouch; },
    held: (code) => keys.has(code),
    wasPressed(code) { return pressed.has(code); },
    update(dt) {
      let gp = null;
      try { const pads = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of pads) if (p && p.connected) { gp = p; break; } } catch (_) { /* ignore */ }
      let steerT = 0;
      if (has('KeyA', 'ArrowLeft') || touch.left) steerT -= 1;
      if (has('KeyD', 'ArrowRight') || touch.right) steerT += 1;
      // keyboard steering ramps; release returns faster
      const rate = steerT === 0 ? 7 : (Math.sign(steerT) !== Math.sign(steerK) ? 9 : 4.2);
      steerK += Math.max(-rate * dt, Math.min(rate * dt, steerT - steerK));
      state.steer = steerK;
      state.throttle = has('KeyW', 'ArrowUp') || touch.gas ? 1 : 0;
      state.brake = has('KeyS', 'ArrowDown') || touch.brake ? 1 : 0;
      state.handbrake = has('Space') || touch.hand;
      state.nitro = has('ShiftLeft', 'ShiftRight') || touch.nitro;
      if (gp) {
        const ax = gp.axes[0] || 0;
        if (Math.abs(ax) > 0.12) state.steer = Math.sign(ax) * Math.pow(Math.abs(ax), 1.4);
        const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0;
        if (rt > 0.05) state.throttle = rt;
        if (lt > 0.05) state.brake = lt;
        if (gp.buttons[0] && gp.buttons[0].pressed) state.handbrake = true;
        if (gp.buttons[1] && gp.buttons[1].pressed) state.nitro = true;
        if (gp.buttons[3] && gp.buttons[3].pressed) pressed.add('KeyR');
        if (gp.buttons[9] && gp.buttons[9].pressed) pressed.add('Escape');
      }
    },
    endFrame() { pressed.clear(); },
    reset() { steerK = 0; Object.keys(touch).forEach((k) => (touch[k] = false)); keys.clear(); },
  };
}
