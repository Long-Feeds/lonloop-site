// 星陨峡谷 — hero skills. Each skill: aim type, range, cooldown, cast(game, hero, aim).
'use strict';
(function (SR) {
  const hyp = Math.hypot;
  const FX = () => SR.FX;
  const sc = (h, base, perL, ratio) => base + perL * (h.level - 1) + ratio * h.atk;

  SR.SKILLS = {
    // ---------------- 凌风 · 刺客 ----------------
    lingfeng: [
      { name: '疾风斩', glyph: '斩', aim: 'dir', range: 460, width: 110, cd: 7,
        desc: '向指定方向疾冲，对路径上的敌人造成物理伤害。',
        cast(g, h, a) {
          const dmg = sc(h, 220, 22, 0.9);
          FX().afterimage(h, '#3dd6c6', 0.35);
          g.dashTo(h, a.x, a.y, 2200, { width: 80, onPass: (e) => { g.dmg(h, e, dmg, 'phys', { skill: true }); FX().slashAt(e.x, e.y, Math.atan2(a.dirY, a.dirX), '#8ffff0'); },
            end: () => FX().burst(h.x, h.y, '#8ffff0', 14, 260) });
          SR.Audio.play('lingfeng.q', h);
        } },
      { name: '回旋剑舞', glyph: '旋', aim: 'self', range: 270, radius: 270, cd: 9,
        desc: '挥剑旋转，伤害周围敌人，并获得护盾与短暂加速。',
        cast(g, h) {
          const dmg = sc(h, 190, 18, 0.75);
          for (const e of g.enemiesIn(h.team, h.x, h.y, 270)) g.dmg(h, e, dmg, 'phys', { skill: true });
          g.shieldUnit(h, 220 + 24 * h.level, 3, h);
          g.addEff(h, { k: 'haste', v: 0.3, t: 2, src: 'lf2' });
          FX().spin(h, 270, '#5ff5e0'); FX().shake(4, h);
          SR.Audio.play('lingfeng.w', h);
        } },
      { name: '惊鸿一剑', glyph: '鸿', aim: 'point', range: 620, radius: 230, cd: 34,
        desc: '跃向目标区域斩落，造成大量物理伤害，对英雄额外造成其已损失生命 22% 的伤害。',
        cast(g, h, a) {
          g.addEff(h, { k: 'invuln', t: 0.45 });
          FX().telegraph(a.x, a.y, 230, '#5ff5e0', 0.42);
          g.leapTo(h, a.x, a.y, 0.42, 260, () => {
            const dmg = sc(h, 380, 40, 1.3);
            for (const e of g.enemiesIn(h.team, h.x, h.y, 230)) g.dmg(h, e, dmg + (e.kind === 'hero' ? (e.maxHp - e.hp) * 0.22 : 0), 'phys', { skill: true });
            FX().crossSlash(h.x, h.y, 260, '#aefff5'); FX().ring(h.x, h.y, 260, '#5ff5e0', 0.5, 14); FX().burst(h.x, h.y, '#dffffb', 30, 520); FX().shake(10, h);
            SR.Audio.play('lingfeng.r2', h);
          });
          SR.Audio.play('lingfeng.r', h);
        } },
    ],
    // ---------------- 赤焰 · 法师 ----------------
    chiyan: [
      { name: '炎爆弹', glyph: '炎', aim: 'dir', range: 900, width: 90, cd: 5.5,
        desc: '射出火球，命中敌人或到达尽头时爆炸，造成范围法术伤害。',
        cast(g, h, a) {
          const dmg = sc(h, 260, 25, 0.9);
          const boom = (p) => {
            for (const e of g.enemiesIn(h.team, p.x, p.y, 190)) g.dmg(h, e, dmg, 'magic', { skill: true });
            FX().explosion(p.x, p.y, 190, '#ff7a3d'); SR.Audio.play('chiyan.boom', p);
          };
          g.projectiles.push({ kind: 'fireball', team: h.team, owner: h, x: h.x, y: h.y - 30, ang: Math.atan2(a.dirY, a.dirX), speed: 1250, range: 900, radius: 40, t: 0,
            onHit: (u, p) => {}, onEnd: boom });
          SR.Audio.play('chiyan.q', h);
        } },
      { name: '烈焰之环', glyph: '环', aim: 'point', range: 760, radius: 230, cd: 10,
        desc: '在目标区域引燃火环，短暂延迟后爆发，造成法术伤害并眩晕 1 秒。',
        cast(g, h, a) {
          FX().telegraph(a.x, a.y, 230, '#ff8a4a', 0.75);
          g.later(0.75, () => {
            const dmg = sc(h, 230, 21, 0.8);
            for (const e of g.enemiesIn(h.team, a.x, a.y, 230)) { g.dmg(h, e, dmg, 'magic', { skill: true }); g.addEff(e, { k: 'stun', t: 1 }); }
            FX().firePillar(a.x, a.y, 230); FX().shake(5, { x: a.x, y: a.y });
            SR.Audio.play('chiyan.pillar', a);
          });
          SR.Audio.play('chiyan.e', h);
        } },
      { name: '天火流星', glyph: '星', aim: 'point', range: 880, radius: 330, cd: 40,
        desc: '召唤五颗流星依次坠落于目标区域，每颗造成范围法术伤害并灼烧。',
        cast(g, h, a) {
          FX().telegraph(a.x, a.y, 330, '#ff4a2a', 1.6, true);
          for (let i = 0; i < 5; i++) {
            const ang = Math.random() * Math.PI * 2, rr = i === 0 ? 0 : 80 + Math.random() * 200;
            const x = a.x + Math.cos(ang) * rr, y = a.y + Math.sin(ang) * rr;
            g.later(0.15 + i * 0.28, () => { FX().meteor(x, y, 0.45); SR.Audio.play('chiyan.whistle', { x, y }); });
            g.later(0.6 + i * 0.28, () => {
              const dmg = sc(h, 190, 17, 0.55);
              for (const e of g.enemiesIn(h.team, x, y, 175)) { g.dmg(h, e, dmg, 'magic', { skill: true }); g.addEff(e, { k: 'burn', t: 2, dps: 30 + h.level * 4, src: h }); }
              FX().explosion(x, y, 175, '#ff5a2a'); FX().shake(6, { x, y });
              SR.Audio.play('chiyan.meteor', { x, y });
            });
          }
          SR.Audio.play('chiyan.r', h);
        } },
    ],
    // ---------------- 鸣镝 · 射手 ----------------
    mingdi: [
      { name: '穿云箭', glyph: '穿', aim: 'dir', range: 1050, width: 80, cd: 7,
        desc: '蓄力射出贯穿之箭，对直线上所有敌人造成物理伤害并减速。',
        cast(g, h, a) {
          const dmg = sc(h, 250, 22, 1.0);
          g.projectiles.push({ kind: 'bigArrow', team: h.team, owner: h, x: h.x, y: h.y - 30, ang: Math.atan2(a.dirY, a.dirX), speed: 2100, range: 1050, radius: 40, pierce: true, t: 0,
            onHit: (u) => { g.dmg(h, u, dmg, 'phys', { skill: true }); g.addEff(u, { k: 'slow', v: 0.35, t: 1.5, src: 'md1' }); FX().burst(u.x, u.y - 30, '#ffe58a', 10, 260); } });
          FX().muzzle(h, Math.atan2(a.dirY, a.dirX), '#ffd23d');
          SR.Audio.play('mingdi.q', h);
        } },
      { name: '疾影步', glyph: '影', aim: 'dir', range: 300, width: 70, cd: 9,
        desc: '向指定方向翻滚，之后 3 秒攻速提升 60%，下一次普攻必定暴击。',
        cast(g, h, a) {
          FX().afterimage(h, '#ffc93d', 0.3);
          g.dashTo(h, a.x, a.y, 1800, {});
          g.addEff(h, { k: 'as', v: 0.6, t: 3, src: 'md2' });
          g.addEff(h, { k: 'nextCrit', t: 4 });
          SR.Audio.play('mingdi.w', h);
        } },
      { name: '箭雨', glyph: '雨', aim: 'point', range: 950, radius: 340, cd: 36,
        desc: '向目标区域倾泻箭雨，持续 2 秒，持续伤害并大幅减速。',
        cast(g, h, a) {
          FX().arrowRain(a.x, a.y, 340, 2.2);
          for (let i = 0; i < 8; i++) g.later(0.3 + i * 0.25, () => {
            const dmg = sc(h, 85, 9, 0.38);
            for (const e of g.enemiesIn(h.team, a.x, a.y, 340)) { g.dmg(h, e, dmg, 'phys', { skill: true }); g.addEff(e, { k: 'slow', v: 0.45, t: 0.6, src: 'md3' }); }
            SR.Audio.play('mingdi.rain', a);
          });
          SR.Audio.play('mingdi.r', h);
        } },
    ],
    // ---------------- 磐岳 · 坦克 ----------------
    panyue: [
      { name: '裂地冲锋', glyph: '冲', aim: 'dir', range: 560, width: 110, cd: 9,
        desc: '持盾冲锋，撞上第一个敌方英雄时停下并将其眩晕 0.9 秒，沿途造成伤害。',
        cast(g, h, a) {
          const dmg = sc(h, 200, 18, 0.6) + h.maxHp * 0.03;
          g.addEff(h, { k: 'unstoppable', t: 0.4 });
          FX().afterimage(h, '#e0a070', 0.35);
          g.dashTo(h, a.x, a.y, 1500, { width: 90, onPass: (e) => {
            g.dmg(h, e, dmg, 'phys', { skill: true });
            if (e.kind === 'hero' && h.dash) { g.addEff(e, { k: 'stun', t: 0.9 }); h.dash = null; FX().ring(e.x, e.y, 120, '#ffd08a', 0.35, 10); FX().shake(6, h); SR.Audio.play('panyue.bash', e); }
          }, end: () => FX().dust(h.x, h.y, 120) });
          SR.Audio.play('panyue.q', h);
        } },
      { name: '坚岩护体', glyph: '岩', aim: 'self', range: 260, radius: 260, cd: 12,
        desc: '岩甲覆身：获得护盾与 30% 减伤 3 秒，震荡周围敌人造成伤害并减速。',
        cast(g, h) {
          g.shieldUnit(h, 380 + 40 * h.level + h.maxHp * 0.06, 3, h);
          g.addEff(h, { k: 'dr', v: 0.3, t: 3, src: 'py2' });
          for (const e of g.enemiesIn(h.team, h.x, h.y, 260)) { g.dmg(h, e, sc(h, 150, 15, 0.4), 'phys', { skill: true }); g.addEff(e, { k: 'slow', v: 0.35, t: 1.5, src: 'py2' }); }
          FX().ring(h.x, h.y, 260, '#e0b080', 0.45, 16); FX().dust(h.x, h.y, 260); FX().shake(4, h);
          SR.Audio.play('panyue.w', h);
        } },
      { name: '山崩', glyph: '崩', aim: 'point', range: 520, radius: 310, cd: 40,
        desc: '高高跃起砸向地面，击飞范围内所有敌人 1.3 秒并造成大量伤害。',
        cast(g, h, a) {
          g.addEff(h, { k: 'unstoppable', t: 0.7 });
          FX().telegraph(a.x, a.y, 310, '#ffb060', 0.55);
          g.leapTo(h, a.x, a.y, 0.55, 380, () => {
            for (const e of g.enemiesIn(h.team, h.x, h.y, 310)) { g.dmg(h, e, sc(h, 300, 30, 0.8) + h.maxHp * 0.04, 'phys', { skill: true }); g.addEff(e, { k: 'stun', t: 1.3, knock: true }); e.knockT = g.time; }
            FX().quake(h.x, h.y, 310); FX().shake(14, h);
            SR.Audio.play('panyue.quake', h);
          });
          SR.Audio.play('panyue.r', h);
        } },
    ],
    // ---------------- 青萝 · 辅助 ----------------
    qingluo: [
      { name: '藤缚', glyph: '缚', aim: 'dir', range: 860, width: 80, cd: 8,
        desc: '射出藤蔓，命中第一个敌方英雄时将其定身 1.5 秒并造成法术伤害。',
        cast(g, h, a) {
          const dmg = sc(h, 190, 17, 0.6);
          g.projectiles.push({ kind: 'vine', team: h.team, owner: h, x: h.x, y: h.y - 30, sx: h.x, sy: h.y, ang: Math.atan2(a.dirY, a.dirX), speed: 1500, range: 860, radius: 45, heroesOnly: true, t: 0,
            onHit: (u) => { g.dmg(h, u, dmg, 'magic', { skill: true }); g.addEff(u, { k: 'root', t: 1.5 }); FX().vineBind(u, 1.5); SR.Audio.play('qingluo.bind', u); } });
          SR.Audio.play('qingluo.q', h);
        } },
      { name: '春泉', glyph: '泉', aim: 'self', range: 520, radius: 520, cd: 10,
        desc: '为自己与周围友方英雄回复生命，并提升 20% 移速 2 秒。',
        cast(g, h) {
          const amt = 160 + 28 * h.level + h.atk * 0.5;
          for (const u of g.alliesIn(h.team, h.x, h.y, 520)) { g.heal(h, u, amt + u.maxHp * 0.04); g.addEff(u, { k: 'haste', v: 0.2, t: 2, src: 'ql2' }); FX().healBurst(u); }
          FX().ring(h.x, h.y, 520, '#7dffa0', 0.6, 10);
          SR.Audio.play('qingluo.w', h);
        } },
      { name: '万木庇佑', glyph: '佑', aim: 'self', range: 900, radius: 900, cd: 45,
        desc: '为附近所有友方英雄提供护盾并加速，同时缠绕身边敌人使其减速 50%。',
        cast(g, h) {
          for (const u of g.alliesIn(h.team, h.x, h.y, 900)) { g.shieldUnit(u, 360 + 36 * h.level, 4, h); g.addEff(u, { k: 'haste', v: 0.25, t: 3, src: 'ql3' }); FX().leafShield(u); }
          for (const e of g.enemiesIn(h.team, h.x, h.y, 380)) { g.addEff(e, { k: 'slow', v: 0.5, t: 2, src: 'ql3' }); FX().vineBind(e, 1); }
          FX().bloom(h.x, h.y, 900);
          SR.Audio.play('qingluo.r', h);
        } },
    ],
    // ---------------- 烈锋 · 战士 ----------------
    liefeng: [
      { name: '横扫', glyph: '扫', aim: 'dir', range: 300, width: 300, cone: 1.9, cd: 6,
        desc: '向前方扇形挥斧，造成物理伤害并减速 30%。',
        cast(g, h, a) {
          const ang = Math.atan2(a.dirY, a.dirX), dmg = sc(h, 230, 21, 0.9);
          for (const e of g.enemiesIn(h.team, h.x, h.y, 300)) {
            let da = Math.atan2(e.y - h.y, e.x - h.x) - ang; da = Math.atan2(Math.sin(da), Math.cos(da));
            if (Math.abs(da) < 0.95 || hyp(e.x - h.x, e.y - h.y) < e.r + 50) { g.dmg(h, e, dmg, 'phys', { skill: true }); g.addEff(e, { k: 'slow', v: 0.3, t: 1.5, src: 'lf1' }); }
          }
          FX().cleave(h, ang, 300, '#ff7a4a');
          SR.Audio.play('liefeng.q', h);
        } },
      { name: '战意', glyph: '战', aim: 'self', range: 0, cd: 12,
        desc: '战意沸腾 4 秒：攻速 +50%，吸血 +20%，移速 +20%。',
        cast(g, h) {
          g.addEff(h, { k: 'as', v: 0.5, t: 4, src: 'lf2' }); g.addEff(h, { k: 'ls', v: 0.2, t: 4, src: 'lf2' }); g.addEff(h, { k: 'haste', v: 0.2, t: 4, src: 'lf2' });
          FX().aura(h, '#ff5a3a', 4); FX().ring(h.x, h.y, 140, '#ff8a5a', 0.4, 10);
          SR.Audio.play('liefeng.w', h);
        } },
      { name: '千军破', glyph: '破', aim: 'point', range: 660, radius: 270, cd: 36,
        desc: '跃向目标区域重劈，造成大量物理伤害并减速 50%，自身获得 30% 减伤 3 秒。',
        cast(g, h, a) {
          FX().telegraph(a.x, a.y, 270, '#ff6a3a', 0.45);
          g.leapTo(h, a.x, a.y, 0.45, 300, () => {
            for (const e of g.enemiesIn(h.team, h.x, h.y, 270)) { g.dmg(h, e, sc(h, 350, 34, 1.2), 'phys', { skill: true }); g.addEff(e, { k: 'slow', v: 0.5, t: 2, src: 'lf3' }); }
            g.addEff(h, { k: 'dr', v: 0.3, t: 3, src: 'lf3' });
            FX().quake(h.x, h.y, 270, '#ff6a3a'); FX().shake(12, h);
            SR.Audio.play('liefeng.slam', h);
          });
          SR.Audio.play('liefeng.r', h);
        } },
    ],
  };
  // range of the dash-type skills for AI decisions etc.
  for (const k in SR.SKILLS) SR.SKILLS[k].forEach((s, i) => { s.idx = i; s.hero = k; });
})(window.SR);
