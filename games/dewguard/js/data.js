/* 露珠庭院 DEWGUARD — 原创数据定义（植物 / 发条虫 / 关卡） */
'use strict';
window.DG = window.DG || {};
(function (DG) {
  // ---- 画面与棋盘 ----
  DG.W = 1280; DG.H = 720;
  DG.COLS = 9; DG.ROWS = 5;
  DG.TW = 94; DG.TH = 102;            // 单格宽高
  DG.BX = 236; DG.BY = 176;           // 棋盘左上角
  DG.BR = DG.BX + DG.COLS * DG.TW;    // 棋盘右缘
  DG.rowY = r => DG.BY + r * DG.TH + DG.TH - 14;   // 该行地面线（角色脚底）
  DG.colX = c => DG.BX + c * DG.TW + DG.TW / 2;    // 该列中心

  // ---- 守护植物 ----
  // cd: 冷却秒；hp: 耐久；first: 开局冷却是否就绪
  DG.PLANTS = {
    dewcup:   { name: '露珠盏', en: 'Dewcup',     cost: 50,  cd: 7.5, hp: 300,  first: true,
      desc: '每 24 秒从花心里凝出一颗露珠。庭院经济的根本，越早种越好。', tip: '产出 25 露珠 / 24 秒' },
    spine:    { name: '刺球仙', en: 'Spinepuff',  cost: 100, cd: 7.5, hp: 300,  first: true,
      desc: '圆滚滚的小仙人球，鼓起腮帮把尖刺一根根射向同一行的发条虫。', tip: '直射 · 20 伤害 / 1.4 秒' },
    moss:     { name: '苔岩龟', en: 'Mossback',   cost: 50,  cd: 30,  hp: 4000, first: false,
      desc: '长满青苔的石头龟，总在打瞌睡。发条虫啃它要啃很久。', tip: '高耐久 · 4000' },
    berry:    { name: '雷莓',   en: 'Thunderberry', cost: 150, cd: 50, hp: 9999, first: false, instant: true,
      desc: '一串憋着雷电的紫莓。种下一秒后炸开，周围 3×3 格的发条虫全都散架。', tip: '一次性 · 3×3 范围 1800 伤害' },
    frost:    { name: '霜铃兰', en: 'Frostbell',  cost: 175, cd: 7.5, hp: 300,  first: false,
      desc: '摇响三只冰铃，射出带寒气的音符。被冻到的发条虫走路和啃咬都慢一半。', tip: '直射 · 20 伤害 + 减速 10 秒' },
    cone:     { name: '松果投手', en: 'Conepult', cost: 125, cd: 7.5, hp: 300,  first: false,
      desc: '把自己的树梢当投石机，越过盾牌把松果砸到发条虫头上。', tip: '抛射 · 40 伤害 / 2.4 秒 · 无视前盾' },
    pitcher:  { name: '猪笼瓶', en: 'Gulpjar',    cost: 150, cd: 7.5, hp: 300,  first: false,
      desc: '翻开瓶盖一口吞掉面前的发条虫，然后要慢慢消化 30 秒。吞不下压路甲。', tip: '近身秒杀 · 消化 30 秒' },
    gust:     { name: '旋风蒲', en: 'Gustpuff',   cost: 75,  cd: 25,  hp: 9999, first: false, instant: true,
      desc: '鼓足一口气，把整行发条虫吹退一段距离，还能把瓶盖吹飞。吹完就散成绒毛。', tip: '一次性 · 整行击退 + 吹掉瓶盖' },
  };
  DG.PLANT_ORDER = ['dewcup', 'spine', 'moss', 'berry', 'frost', 'cone', 'pitcher', 'gust'];

  // ---- 发条虫（入侵者） ----
  // speed: 像素/秒；armor: 头盔耐久；shield: 前盾耐久（挡直射）；cost: 关卡预算
  DG.BUGS = {
    tick:   { name: '发条虫', hp: 200, speed: 19, cost: 1, desc: '背上插着一把发条钥匙的铁皮虫，拧满一次能走完整个庭院。' },
    herald: { name: '号角虫', hp: 200, speed: 24, cost: 1, desc: '背着一只铜号角。它一吹号，大波虫群就跟在后面。' },
    runner: { name: '疾跑虫', hp: 250, speed: 36, cost: 2, desc: '发条拧得太紧，跑得飞快，但身子骨和普通发条虫一样脆。' },
    cap:    { name: '瓶盖虫', hp: 200, armor: 370, speed: 19, cost: 2, desc: '捡了个红色瓶盖当头盔。旋风蒲能把瓶盖吹飞。' },
    can:    { name: '罐头虫', hp: 200, armor: 1100, speed: 19, cost: 4, desc: '整个脑袋钻进了一只铁罐头里，非常耐打。' },
    shield: { name: '镜盾虫', hp: 220, shield: 800, speed: 18, cost: 4, desc: '举着一面汽车轮毂当盾牌，直射的子弹全被挡下，抛射可以越过它。' },
    hopper: { name: '弹簧虫', hp: 340, speed: 32, cost: 3, desc: '肚子下面装着弹簧，遇到第一株植物会直接跳过去，之后就跳不动了。' },
    dozer:  { name: '压路甲', hp: 3000, speed: 10, cost: 10, desc: '前面装着压路滚筒的大家伙。不啃植物，直接碾过去。雷莓也只能炸掉它一大半。' },
  };
  DG.BUG_ORDER = ['tick', 'herald', 'runner', 'cap', 'can', 'shield', 'hopper', 'dozer'];

  // ---- 关卡 ----
  // pool: 本关可能出现的发条虫及权重；waves: 小波数；flags: 第几波是大波（1 起算）；
  // scale: 每波预算增量；unlock: 通关奖励的新植物
  DG.LEVELS = [
    { name: '清晨 · 初露', rows: [1, 2, 3], waves: 6,  flags: [6],     scale: 0.4, startDew: 150,
      pool: { tick: 10 }, plants: ['dewcup', 'spine'], unlock: 'moss', sky: 7,
      intro: '发条虫从废料场爬过来了！先种露珠盏攒露珠，再用刺球仙守住每一行。' },
    { name: '清晨 · 晨雾', rows: [0, 1, 2, 3, 4], waves: 8, flags: [4, 8], scale: 0.48, startDew: 50,
      pool: { tick: 10, cap: 4 }, plants: ['dewcup', 'spine', 'moss'], unlock: 'berry', sky: 8,
      intro: '五行全开。瓶盖虫戴着头盔，需要多打几下。' },
    { name: '上午 · 晒茶', rows: [0, 1, 2, 3, 4], waves: 10, flags: [5, 10], scale: 0.56, startDew: 50,
      pool: { tick: 10, cap: 5, runner: 3 }, plants: ['dewcup', 'spine', 'moss', 'berry'], unlock: 'frost', sky: 8,
      intro: '疾跑虫来了，跑得很快。危急时刻用雷莓炸开一片。' },
    { name: '上午 · 松风', rows: [0, 1, 2, 3, 4], waves: 10, flags: [5, 10], scale: 0.64, startDew: 50,
      pool: { tick: 8, cap: 6, runner: 3, can: 3 }, plants: ['dewcup', 'spine', 'moss', 'berry', 'frost'], unlock: 'cone', sky: 8,
      intro: '罐头虫非常耐打，霜铃兰的减速可以帮你争取时间。' },
    { name: '正午 · 镜光', rows: [0, 1, 2, 3, 4], waves: 12, flags: [6, 12], scale: 0.68, startDew: 50,
      pool: { tick: 8, cap: 5, runner: 3, can: 3, shield: 4 }, plants: ['dewcup', 'spine', 'moss', 'berry', 'frost', 'cone'], unlock: 'pitcher', sky: 9,
      intro: '镜盾虫的轮毂盾会挡住直射，松果投手能越过盾牌砸它。' },
    { name: '午后 · 弹簧', rows: [0, 1, 2, 3, 4], waves: 12, flags: [6, 12], scale: 0.72, startDew: 50,
      pool: { tick: 8, cap: 5, runner: 3, can: 3, shield: 3, hopper: 4 }, plants: ['dewcup', 'spine', 'moss', 'berry', 'frost', 'cone', 'pitcher'], unlock: 'gust', sky: 9,
      intro: '弹簧虫会跳过第一株植物。前排放一块苔岩龟吸收这一跳。' },
    { name: '午后 · 起风', rows: [0, 1, 2, 3, 4], waves: 14, flags: [7, 14], scale: 0.8, startDew: 50,
      pool: { tick: 8, cap: 6, runner: 4, can: 3, shield: 3, hopper: 3 }, plants: null, unlock: null, sky: 9,
      intro: '旋风蒲能把整行虫子吹回去，还能吹掉瓶盖。' },
    { name: '黄昏 · 暮色', rows: [0, 1, 2, 3, 4], waves: 14, flags: [7, 14], scale: 0.84, startDew: 50,
      pool: { tick: 7, cap: 6, runner: 4, can: 4, shield: 3, hopper: 3 }, plants: null, unlock: null, sky: 10, dusk: true,
      intro: '黄昏时分天上的露珠变少了，多种几株露珠盏。' },
    { name: '黄昏 · 轰鸣', rows: [0, 1, 2, 3, 4], waves: 16, flags: [8, 16], scale: 0.8, startDew: 50,
      pool: { tick: 7, cap: 5, runner: 4, can: 4, shield: 3, hopper: 3, dozer: 1.2 }, plants: null, unlock: null, sky: 10, dusk: true,
      intro: '压路甲会直接碾平植物。准备好雷莓和大量火力。' },
    { name: '夜幕 · 决战', rows: [0, 1, 2, 3, 4], waves: 20, flags: [7, 14, 20], scale: 0.88, startDew: 50,
      pool: { tick: 6, cap: 5, runner: 4, can: 4, shield: 3, hopper: 3, dozer: 2 }, plants: null, unlock: null, sky: 11, dusk: true, night: true,
      intro: '最后一夜。三大波虫群，守住茶亭！' },
  ];
  DG.ENDLESS = { name: '无尽 · 守夜', rows: [0, 1, 2, 3, 4], waves: Infinity, flags: [], scale: 0.96, startDew: 150,
    pool: { tick: 6, cap: 5, runner: 4, can: 4, shield: 3, hopper: 3, dozer: 1.6 }, plants: null, unlock: null, sky: 10, dusk: true,
    intro: '无尽模式：每第 5 波是大波，看你能守多少波。', endless: true };

  DG.TIPS = [
    '开局先种两三株露珠盏，经济起来了后面才轻松。',
    '每行最左边有一只回旋叶，最后关头会替你清掉整行——但只有一次。',
    '霜铃兰的减速对压路甲同样有效。',
    '雷莓炸的是 3×3，对准虫子最密的那一格。',
    '铲子可以收回种错的植物，但不退露珠。',
    '电脑上可以用数字键 1–8 选卡，Esc 取消，空格暂停。',
  ];
})(window.DG);
