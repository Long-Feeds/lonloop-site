// 星陨峡谷 — boot + main loop.
'use strict';
(function (SR) {
  const params = new URLSearchParams(location.search);
  const ui = new SR.UI(document.body);
  ui.autoplay = params.has('autoplay');
  const speed = Math.max(1, Math.min(32, Number(params.get('speed')) || 1));
  SR.ui = ui;

  SR.start = function (game) {
    SR.game = game;
    const canvas = document.getElementById('game');
    const R = (SR.renderer = new SR.Renderer(canvas, game));
    ui.attach(game, R);
    SR.Audio.init(); SR.Audio.startMusic();
    window.addEventListener('resize', () => R.resize());
    let last = performance.now(), acc = 0;
    const STEP = 1 / 60;
    const loop = (now) => {
      let dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (!ui.paused) {
        ui.pollInput();
        const ts = SR.timeScale ? SR.timeScale() : 1;
        acc += dt * speed * ts;
        let n = 0;
        while (acc >= STEP && n < 40) { game.update(STEP); acc -= STEP; n++; }
        if (n >= 40) acc = 0;
      }
      try { R.frame(ui.paused ? 0 : dt * speed * (SR.timeScale ? SR.timeScale() : 1), ui); ui.frame(); } catch (e) { console.error(e); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  };

  // test hooks: ?autoplay&hero=chiyan skips the menus and lets a bot drive the player
  if (params.has('autoplay') || params.has('quick')) {
    ui.selected = params.get('hero') && SR.HEROES[params.get('hero')] ? params.get('hero') : 'lingfeng';
    if (params.get('diff')) ui.settings.difficulty = params.get('diff');
    ui.startLoading();
  }
})(window.SR);
