/* config.js —— 所有可调数值、枚举表、派生公式的唯一来源。
   其它模块只读 FW.CFG，禁止另写同类魔数。 */
(function () {
  const FW = (window.FW = window.FW || {});

  const TIERS = [
    { name: '粗劣', q: 0.72, color: '#8b98a5' },
    { name: '寻常', q: 1.00, color: '#a9c4d2' },
    { name: '精良', q: 1.42, color: '#7fd4e8' },
    { name: '卓绝', q: 1.95, color: '#c1a5f2' },
    { name: '遗物', q: 2.60, color: '#f0b47a' },
  ];

  const CONDS = [
    { id: 'timer', label: '每隔片刻',   kind: 'clock', base: 3.2, unit: '秒', desc: '框自身计时器累加' },
    { id: 'hit',   label: '光束命中',   kind: 'event', event: 'hit',  base: 6, unit: '次', desc: '每次光子束命中敌人' },
    { id: 'kill',  label: '清除目标',   kind: 'event', event: 'kill', base: 3, unit: '次', desc: '每击败一名敌人' },
    { id: 'dash',  label: '跃迁收步',   kind: 'event', event: 'dash', base: 2, unit: '次', desc: '每次冲刺无敌帧结束' },
    { id: 'hurt',  label: '实伤承受',   kind: 'event', event: 'hurt', base: 2, unit: '次', desc: '生命值真的减少才计数' },
    { id: 'near',  label: '目标环伺',   kind: 'event', event: 'near', base: 4, unit: '次', desc: '半径内有敌人时每 0.25 秒计一次' },
    { id: 'boss',  label: '星核现身',   kind: 'event', event: 'boss', base: 1, unit: '次', desc: '每位星核登场时' },
  ];

  /* 效果表：base 是强度基数，其余字段是该效果自身的规格参数，统一在此定义 */
  const EFFECTS = [
    { id:'volley', label:'光子齐射', base:12, desc:'朝瞄准方向扇形射出光子束',
      shots:5, per:0.45, spread:0.14, speedMul:1.05, pierce:1 },
    { id:'nova',   label:'引力脉冲', base:18, desc:'以自身为心爆发环形空爆',
      rBase:70, rPer:2.2, rCap:280 },
    { id:'chain',  label:'链式牵引', base:10, desc:'在敌人之间弹射',
      jumps:3, falloff:0.15, jumpRange:260 },
    { id:'heal',   label:'回响修复', base:8,  desc:'恢复生命值', shieldRatio:0.5 },
    { id:'shield', label:'偏导护盾', base:10, desc:'获得可吸收伤害的护盾', healRatio:0.4 },
    { id:'pull',   label:'引力漩涡', base:14, desc:'牵引并减速周围敌人',
      rBase:100, rPer:3, rCap:320, pullPer:1.4, slow:1.3 },
    { id:'mine',   label:'延时信标', base:22, desc:'脚下埋下延时爆裂符文',
      fuse:1.1, rBase:60, rPer:1.6, rCap:200, dmgMul:1.5 },
    { id:'haste',  label:'曲率微跃',   base:0.22, ratio:true, desc:'短时提升移速与射速',
      cap:0.9, tBase:2.5, tPer:2 },
  ];

  const BIOMES = [
    { name:'猎户臂外缘', ground:'#101b25', grid:'#1a2936', deco:'#3c5a6b', density:6, shape:'planet' },
    { name:'碎岩带', ground:'#141d26', grid:'#202e39', deco:'#556571', density:9, shape:'orbit'  },
    { name:'沉默阵列', ground:'#0e1a24', grid:'#1b2c38', deco:'#4b6b7c', density:7, shape:'station'},
    { name:'引力裂隙', ground:'#0c1a26', grid:'#173444', deco:'#3f7f92', density:5, shape:'nebula' },
    { name:'余晖环群', ground:'#171b22', grid:'#272c34', deco:'#6b6257', density:8, shape:'beacon' },
    { name:'静默星湖',   ground:'#0b1c28', grid:'#1e3d4d', deco:'#6fa9bd', density:4, shape:'comet'   },
  ];

  /* 敌人族群 —— A17 landroid Universe.kt / Planet.kt 的概念二次转化：
       漂移族 drift     ~ 浮游群 / 等离子群 / 深空漂体（轻、快、脉动）
       构体族 structure ~ 岩芯 / 轨道构体 / 中继棱（厚、慢、带轨道环）
       掠影族 raider    ~ 磁感游体 / 哨艇 / 回声群（有翼、侧倾、推进焰）
     family / glyph / motion 只驱动视觉与可辨识度，不改变数值平衡。
     原 5 类的 id / unlock / hp / speed / dmg / r / weight / shard 逐值保留。 */
  const ENEMIES = [
    { id:'wisp',     name:'游离体',     unlock:0,   hp:26,  speed:52, dmg:7,  r:11, color:'#8fd3e8', shape:'diamond', weight:1.00, shard:1,
      family:'drift',     glyph:'diamond', motion:'pulse',  label:'NGC 浮游群' },
    { id:'mote',     name:'浮游群',     unlock:20,  hp:18,  speed:70, dmg:5,  r:8,  color:'#a9e8dd', shape:'mote',    weight:1.10, shard:1,
      family:'drift',     glyph:'mote',    motion:'flicker',label:'磁层孢子' },
    { id:'golem',    name:'岩芯卫',     unlock:45,  hp:70,  speed:34, dmg:12, r:16, color:'#82919c', shape:'hex',     weight:0.80, shard:2,
      family:'structure', glyph:'hex',     motion:'spin',   label:'岩芯蠕群' },
    { id:'comet',    name:'彗迹体',     unlock:75,  hp:30,  speed:100,dmg:8,  r:10, color:'#c6d8f0', shape:'comet',   weight:0.85, shard:2,
      family:'drift',     glyph:'comet',   motion:'trail',  label:'冰晶环碎屑' },
    { id:'bat',      name:'掠影体',     unlock:100, hp:34,  speed:88, dmg:9,  r:9,  color:'#a9b8e8', shape:'tri',     weight:0.90, shard:1,
      family:'raider',    glyph:'tri',     motion:'bank',   label:'磁感游体' },
    { id:'relay',    name:'中继棱',     unlock:135, hp:58,  speed:38, dmg:10, r:14, color:'#b6c8b0', shape:'relay',   weight:0.70, shard:3,
      family:'structure', glyph:'relay',   motion:'orbit',  label:'沉默阵列节点' },
    { id:'archer',   name:'远程哨艇', unlock:170, hp:52,  speed:42, dmg:11, r:13, color:'#c6a98a', shape:'square',  weight:0.70, shard:3, ranged:true, range:260,
      shootCd:1.7, bulletSpeed:230, bulletDmgMul:0.7, bulletLife:2.6, keepRatio:0.8, rangeMul:1.3,
      family:'raider',    glyph:'square',  motion:'orbit',  label:'轨道哨艇' },
    { id:'lancer',   name:'突进艇',     unlock:210, hp:44,  speed:96, dmg:13, r:11, color:'#e0b7a6', shape:'lancer',  weight:0.60, shard:3,
      family:'raider',    glyph:'lancer',  motion:'bank',   label:'曲率突进体' },
    { id:'colossus', name:'巨构体',   unlock:250, hp:150, speed:28, dmg:18, r:22, color:'#6f8fa6', shape:'oct',     weight:0.45, shard:5,
      family:'structure', glyph:'oct',     motion:'pulse',  label:'巨构轨道体' },
    { id:'wraith',   name:'回声群',     unlock:300, hp:90,  speed:60, dmg:15, r:18, color:'#c8b6e8', shape:'wraith',  weight:0.40, shard:4,
      family:'raider',    glyph:'wraith',  motion:'flicker',label:'深空回声群' },
  ];
  const FAMILIES = {
    drift:     { label:'星尘漂移族', code:'DRIFT' },
    structure: { label:'岩芯构体族', code:'STRUCT' },
    raider:    { label:'掠影哨艇族', code:'RAIDER' },
  };

  /* 平衡数值集中区：掉落、商店、奖励、属性成长的唯一定义处 */
  const BALANCE = {
    enemyCap: 150,
    dropPartBase: 0.15, dropPartBonusCap: 0.18, dropPartBonusTime: 1800,
    dropHealRate: 0.10, dropHealValue: 10, dropLife: 26,
    bossShard: 24, bossCrystal: 30,
    partFullCrystal: 8, healFullCrystal: 3,
    spawnEdgeMin: 45, spawnEdgeVar: 110,
    bossSpdCap: 1.5, archerInitCdMin: 0.6, archerInitCdMax: 1.8,
    shopPartCount: 3, shopFrameTier: 2, shopStatTier: 1,
    priceTimeRate: 0.0018, refreshRate: 0.12,
    refreshBase: 8, refreshStep: 6,
    startCrystals: 12,
    rewardHeal: 35, rewardShield: 15, shopHeal: 40, shopShield: 12,
    rewardCrystal: 30, statMaxLv: 8,
    statHp: 14, statSpeed: 12, statDmg: 2, statRate: 0.025, statRateMin: 0.16,
    spill: { frame:20, part:12, heal:10, stat:16, healFull:10 },
  };

  const CFG = {
    NAME: '星墟 · 轨道航志',
    SUB: 'ORBITAL DRIFT',
    SAVE_KEY: 'frostwaste.save.v1',
    BEST_KEY: 'frostwaste.best.v1',
    THEME: { KEY: 'frostwaste.theme.v1' },
    WORLD_SEED: 0x5f3a91c7,

    /* 画布色板：6 种风貌 / 深浅两套各取 HCT tonal palette 的哪个 tone。
       数值只在此定义，由 Theme.buildCanvas 逐项派生，素材形状仍照常程序化绘制。 */
    CANVAS: {
      dark: { biome: [
        { groundRole:'neutral',   groundTone:5,  gridRole:'neutral',   gridTone:16, decoRole:'primary',   decoTone:34 },
        { groundRole:'neutral',   groundTone:7,  gridRole:'neutral',   gridTone:19, decoRole:'secondary', decoTone:36 },
        { groundRole:'neutral',   groundTone:4,  gridRole:'neutral',   gridTone:14, decoRole:'tertiary',  decoTone:32 },
        { groundRole:'primary',   groundTone:8,  gridRole:'primary',   gridTone:21, decoRole:'tertiary',  decoTone:39 },
        { groundRole:'neutral',   groundTone:8,  gridRole:'neutral',   gridTone:20, decoRole:'secondary', decoTone:30 },
        { groundRole:'primary',   groundTone:7,  gridRole:'primary',   gridTone:23, decoRole:'primary',   decoTone:42 },
      ] },
      light: { biome: [
        { groundRole:'neutral',   groundTone:96, gridRole:'neutral',   gridTone:86, decoRole:'primary',   decoTone:55 },
        { groundRole:'neutral',   groundTone:94, gridRole:'neutral',   gridTone:84, decoRole:'secondary', decoTone:58 },
        { groundRole:'neutral',   groundTone:97, gridRole:'neutral',   gridTone:88, decoRole:'tertiary',  decoTone:52 },
        { groundRole:'primary',   groundTone:93, gridRole:'primary',   gridTone:82, decoRole:'tertiary',  decoTone:60 },
        { groundRole:'neutral',   groundTone:93, gridRole:'neutral',   gridTone:83, decoRole:'secondary', decoTone:54 },
        { groundRole:'primary',   groundTone:94, gridRole:'primary',   gridTone:80, decoRole:'primary',   decoTone:62 },
      ] },
    },

    TIERS, CONDS, EFFECTS, BIOMES, ENEMIES, FAMILIES, BALANCE,
    MAX_TIER: TIERS.length - 1,
    COUNT_BASES: [1, 2, 3, 4, 5, 6],

    CHUNK: 640,
    MINIMAP_CHUNKS: 2,
    WORLD_DECO_PER_CHUNK: 9,

    MAX_FRAMES: 5,
    START_FRAMES: 2,
    INV_LIMIT: 28,
    FRAME_SEG_DELAY: 0.11,
    NEAR_RADIUS: 190,
    NEAR_TICK: 0.25,
    REWARD_KILL_STEP: 12,
    BOSS_INTERVAL: 75,
    BOSS_BASE_HP: 360,
    BOSS_STEP: 0.35,
    BOSS_SPEED: 38,
    BOSS_DMG: 20,
    BOSS_NAMES: ['环带守望者', '裂隙之喉', '暗物质巨影', '无名的信标', '深空遗诏'],

    PLAYER: {
      hp: 100, hpMax: 100, speed: 190, radius: 12,
      fireInterval: 0.42, bulletDmg: 9, bulletSpeed: 430,
      dashSpeed: 660, dashTime: 0.18, dashIFrames: 0.34, dashCd: 2.4,
      pickupR: 38, shieldMax: 70,
    },

    SCORE: { time: 2, kill: 12, boss: 450 },

    QUALITY: {
      ampLinear: 0.12, ampCross: 0.22,
      thrExp: 0.35, segLinear: 0.28, segExp: 0.5, costPow: 1.15, countCostMul: 0.8,
    },
    SHOP_BASE: { part: 18, frame: 120, heal: 22, stat: 40 },
    DROP_EARLY: [0.58, 0.28, 0.10, 0.035, 0.005],
    DROP_LATE:  [0.05, 0.18, 0.30, 0.30, 0.17],
    DROP_DRIFT: 420,

    /* 所有连续演化都由同一个 time（秒）派生 */
    scale(t) {
      return {
        hp:  1 + 0.020 * t + 0.000055 * t * t,
        spd: Math.min(2.1, 1 + 0.0035 * t + 0.000008 * t * t),
        dmg: 1 + 0.014 * t + 0.000035 * t * t,
        rate: Math.min(6.5, 0.9 + 0.010 * t),
      };
    },
    unlocked(t) { return ENEMIES.filter(e => e.unlock <= t); },
    dropWeights(t) {
      const s = Math.max(0, Math.min(1, t / this.DROP_DRIFT));
      return this.DROP_EARLY.map((a, i) => a + (this.DROP_LATE[i] - a) * s);
    },
    partCost(tier, t, refresh) {
      return Math.round(this.SHOP_BASE.part * Math.pow(TIERS[tier].q, this.QUALITY.costPow)
        * (1 + this.BALANCE.priceTimeRate * t) * (1 + this.BALANCE.refreshRate * refresh));
    },
    shopPrice(kind, tier, t, refresh) {
      const q = TIERS[tier].q;
      return Math.round(this.SHOP_BASE[kind] * Math.pow(q, this.QUALITY.costPow)
        * (1 + this.BALANCE.priceTimeRate * t) * (1 + this.BALANCE.refreshRate * refresh));
    },
    bossHp(k, t) {
      return Math.round(this.BOSS_BASE_HP * this.scale(t).hp * (1 + this.BOSS_STEP * (k - 1)));
    },
    bossName(k) {
      const n = this.BOSS_NAMES[(k - 1) % this.BOSS_NAMES.length];
      return k <= this.BOSS_NAMES.length ? n : n + '·再临' + Math.floor((k - 1) / this.BOSS_NAMES.length);
    },
    cond(id) { return CONDS.find(c => c.id === id); },
    effect(id) { return EFFECTS.find(e => e.id === id); },
    tier(i) { return TIERS[Math.max(0, Math.min(TIERS.length - 1, i | 0))]; },
    score(time, kills, bossDown) {
      const s = this.SCORE;
      return Math.floor(time * s.time + kills * s.kill + bossDown * s.boss);
    },
  };

  FW.CFG = CFG;
})();
