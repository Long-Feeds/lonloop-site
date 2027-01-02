// 落日狂飙 — 技巧连击链（漂移 / 险过 / 飞跃 / 狂飙 / 破坏 / 逆行）
export function createSkills(game) {
  const bonus = () => 1 + (game.weather?.bonus || 0);
  const S = {
    points: 0, count: 0, mult: 1, timer: 0, active: false,
    last: '', lastPts: 0, lastT: 0,
    drift: 0, driftShown: 0, speedT: 0, wrongT: 0, totalBanked: 0,
    add(name, pts, done = false) { // done：坏天气加成已经算过
      pts = Math.round(done ? pts : pts * bonus()); // 坏天气里开得漂亮，多给分
      if (pts <= 0) return;
      S.count++;
      S.mult = Math.min(9, 1 + Math.floor(S.count / 3));
      S.points += pts * S.mult;
      S.active = true; S.timer = 0;
      S.last = name; S.lastPts = pts; S.lastT = 0;
      game.onSkill(name, pts);
    },
    crash() {
      if (S.points > 0) game.onChainLost(S.points);
      S.points = 0; S.count = 0; S.mult = 1; S.active = false; S.drift = 0;
    },
    update(dt, car, ctx) {
      S.lastT += dt;
      // drift scoring is continuous; commit when the drift ends
      if (car.drifting && car.speed > 9 && car.contact) {
        S.drift += car.speed * Math.min(1, Math.abs(car.slip) * 1.6) * dt * 12 * bonus();
        S.timer = 0; S.active = true;
      } else if (S.drift > 0) {
        if (S.drift > 120) S.add('漂移', S.drift, true);
        S.drift = 0;
      }
      // speed
      if (car.speed > 52) { S.speedT += dt; if (S.speedT > 2.5) { S.speedT = 0; S.add('狂飙', 250); } } else S.speedT = 0;
      // wrong way (driving on the left lane at speed)
      if (ctx.wrongWay && car.speed > 26) { S.wrongT += dt; if (S.wrongT > 3) { S.wrongT = 0; S.add('逆行', 300); } } else S.wrongT = Math.max(0, S.wrongT - dt);
      if (S.active) {
        S.timer += dt;
        if (S.timer > 3.5 && S.drift === 0) {
          const banked = S.points;
          S.totalBanked += banked;
          game.onBank(banked);
          S.points = 0; S.count = 0; S.mult = 1; S.active = false;
        }
      }
    },
    get pending() { return S.points + Math.round(S.drift) * S.mult; },
  };
  return S;
}
