/* game.js —— 主状态机：单一 time 轴派生一切、暂停、奖励、商店、本地存档与复合计分。
   近似声明：① 存档只保留核心状态，场上敌人/弹体/粒子/未释放段队列不序列化；
   ② 相机用指数平滑跟随，不是瞬时锁定；③ 切后台靠 dt 上限钳制近似暂停。 */
(function () {
  const FW = (window.FW = window.FW || {});
  const { CFG, RNG, Audio, Data, World, Ent, Effects, UI } = FW;

  const G = {
    time: 0, started: false, over: false, paused: true, modal: 'start',
    best: 0, newBest: false,
    rng: RNG.make(1),
    player: FW.Ent.makePlayer(), inv: null, frames: [],
    enemies: [], bullets: [], ebullets: [], drops: [], mines: [],
    particles: [], floats: [], rings: [], chains: [],
    crystals: 0, kills: 0, bossDown: 0, bossK: 0, bossAlive: 0,
    nextBossAt: CFG.BOSS_INTERVAL, bossQueue: [], rewardKills: 0, rewardPending: [],
    spawnAcc: 0, nearAcc: 0, saveAcc: 0,
    shake: 0, flash: 0,
    shop: [], refreshCount: 0,
    rewardOptions: [], rewardReason: '', lastConversion: '',
    view: { w: 800, h: 600, cam: { x:0, y:0 } },
    cam: { x:0, y:0 },
    ctx: null, canvas: null, lastTs: 0, dpr: 1,
    lastRuleLog: -9,
  };
  FW.Game = G;

  /* ---------------- 存档 ---------------- */
  function readBest() {
    try { return parseInt(localStorage.getItem(CFG.BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; }
  }
  function writeBest(v) { try { localStorage.setItem(CFG.BEST_KEY, String(v)); } catch (e) {} }
  G.hasSave = function () { try { return !!localStorage.getItem(CFG.SAVE_KEY); } catch (e) { return false; } };
  function clearSave() {
    if (FW.saveWriteLock && FW.saveWriteLock.active) return;
    try { localStorage.removeItem(CFG.SAVE_KEY); } catch (e) {}
  }

  G.save = function () {
    if (!G.started || G.over) return;
    const p = G.player;
    const snap = {
      v: 1, time: G.time, rngState: G.rng.state,
      kills: G.kills, bossDown: G.bossDown, bossK: G.bossK,
      nextBossAt: G.nextBossAt, bossQueue: G.bossQueue.slice(), rewardKills: G.rewardKills,
      crystals: G.crystals, refreshCount: G.refreshCount,
      spawnAcc: G.spawnAcc, nearAcc: G.nearAcc,
      player: {
        x:p.x, y:p.y, hp:p.hp, hpMax:p.hpMax, shield:p.shield, speed:p.speed,
        fireInterval:p.fireInterval, bulletDmg:p.bulletDmg, dashCd:p.dashCd,
        aimX:p.aimX, aimY:p.aimY, statLv:Object.assign({}, p.statLv),
      },
      inv: Data.serialize(G.frames, G.inv),
      shop: G.shop.map(s => ({ kind:s.kind, label:s.label, desc:s.desc, price:s.price,
        color:s.color, statKey:s.statKey, part:s.part, sold:!!s.sold })),
    };
    /* 导入完成 → 重载之前，禁止定时/pagehide 保存用旧内存状态覆盖新档 */
    if (FW.saveWriteLock && FW.saveWriteLock.active) return;
    try { localStorage.setItem(CFG.SAVE_KEY, JSON.stringify(snap)); } catch (e) {}
  };

  G.resumeSave = function () {
    let s;
    try { s = JSON.parse(localStorage.getItem(CFG.SAVE_KEY) || 'null'); } catch (e) { s = null; }
    if (!s || s.v !== 1) { G.newGame(); return; }
    resetLists();
    G.rng = RNG.make(1); G.rng.state = s.rngState || 1;
    G.time = s.time || 0;
    G.kills = s.kills || 0; G.bossDown = s.bossDown || 0; G.bossK = s.bossK || 0;
    G.nextBossAt = s.nextBossAt || CFG.BOSS_INTERVAL;
    G.bossQueue = (s.bossQueue || []).slice(); G.rewardKills = s.rewardKills || 0;
    G.crystals = s.crystals || 0; G.refreshCount = s.refreshCount || 0;
    G.spawnAcc = s.spawnAcc || 0; G.nearAcc = s.nearAcc || 0;
    const d = Data.deserialize(s.inv);
    G.inv = d.inv; G.frames = d.frames;
    G.player = Ent.makePlayer();
    Object.assign(G.player, s.player || {});
    G.shop = (s.shop || []).filter(x => !x.sold);
    if (!G.shop.length) buildShop();
    G.bossAlive = 0; G.rewardPending.length = 0;
    G.lastConversion = ''; G.over = false; G.newBest = false;
    G.started = true; G.modal = null; G.paused = false;
    G.cam.x = G.player.x; G.cam.y = G.player.y;
    UI.reset(); UI.renderOverlay(G); UI.hud(G, true);
    UI.pushLog('续玩成功 · 时间 ' + UI.fmt(G.time) + '，航段状态原样恢复', 'ok');
    Audio.unlock();
  };

  function resetLists() {
    for (const k of ['enemies','bullets','ebullets','drops','mines','particles','floats','rings','chains'])
      G[k] = [];
    G.shake = 0; G.flash = 0; G.saveAcc = 0;
  }

  G.newGame = function () {
    resetLists();
    G.rng = RNG.make((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) | 0);
    G.time = 0; G.kills = 0; G.bossDown = 0; G.bossK = 0; G.bossAlive = 0;
    G.nextBossAt = CFG.BOSS_INTERVAL; G.bossQueue = []; G.rewardKills = 0;
    G.rewardPending = []; G.crystals = CFG.BALANCE.startCrystals; G.refreshCount = 0;
    G.spawnAcc = 0; G.nearAcc = 0; G.saveAcc = 0;
    G.lastConversion = ''; G.newBest = false; G.over = false;
    G.inv = Data.newInventory(G.rng, 0);
    G.frames = Data.newFrames(G.inv);
    G.player = Ent.makePlayer();
    G.cam.x = 0; G.cam.y = 0;
    buildShop();
    G.started = true; G.modal = null; G.paused = false;
    UI.reset(); UI.renderOverlay(G); UI.hud(G, true);
    UI.pushLog('驶入星域 · 2 条规则已开始自行运转（按 E 编排）', 'ok');
    Audio.unlock();
    G.save();
  };

  /* ---------------- 模态与暂停 ---------------- */
  G.openModal = function (name) {
    if (G.over && name !== 'over') return;
    if (G.modal === name) { G.closeModal(); return; }
    G.modal = name; G.paused = true;
    Audio.play('ui'); UI.renderOverlay(G); UI.hud(G, true);
  };
  G.closeModal = function () {
    G.modal = null; G.paused = G.over;
    UI.renderOverlay(G);
    if (G.rewardPending.length && !G.over) {
      const r = G.rewardPending.shift();
      G.offerReward(r);
    }
  };

  /* ---------------- 日志 ---------------- */
  G.addLog = (text, cls) => UI.pushLog(text, cls);
  G.toast = (text, cls) => UI.toast(text, cls);
  G.ruleLog = function (f, seg) {
    if (G.time - G.lastRuleLog < 1.4) return;
    G.lastRuleLog = G.time;
    UI.pushLog('框#' + (f.id+1) + ' → ' + f.cache.effect.label + ' ×' + seg + ' 段逐段释放', 'rule');
  };

  /* ---------------- 商店 ---------------- */
  G.refreshPrice = () => CFG.BALANCE.refreshBase + CFG.BALANCE.refreshStep * G.refreshCount;

  function buildShop() {
    const t = G.time, r = G.refreshCount;
    const items = [];
    for (let i = 0; i < CFG.BALANCE.shopPartCount; i++) {
      const p = Data.randomPart(G.rng, t);
      items.push({
        kind:'part', part:p, kindLabel:'部件 · ' + ({cond:'条件',effect:'效果',count:'次数'})[p.kind],
        label: Data.tierName(p) + '·' + Data.label(p),
        desc: Data.desc(p) + '（q=' + CFG.tier(p.tier).q.toFixed(2) + '，阈值/段数/成本同步变化）',
        price: CFG.shopPrice('part', p.tier, t, r), color: Data.tierColor(p),
      });
    }
    const B = CFG.BALANCE;
    items.push({ kind:'frame', kindLabel:'航律框', label:'新增一条规则',
      desc:'多一个同时运转的框；已满 ' + CFG.MAX_FRAMES + ' 个则自动转化遗物部件',
      price: CFG.shopPrice('frame', B.shopFrameTier, t, r), color:'#c1a5f2' });
    items.push({ kind:'heal', kindLabel:'补给', label:'回响药剂',
      desc:'恢复 ' + B.shopHeal + ' 生命并附加 ' + B.shopShield + ' 护盾；已满则转星尘',
      price: CFG.shopPrice('heal', 0, t, r), color:'#8ce0a8' });
    const keys = ['hp','speed','dmg','rate'];
    const key = G.rng.pick(keys);
    items.push({ kind:'stat', statKey:key, kindLabel:'属性铭刻', label: statLabel(key),
      desc:'永久提升角色基础属性（最多 ' + B.statMaxLv + ' 级，满级转星尘）',
      price: CFG.shopPrice('stat', B.shopStatTier, t, r), color:'#f0b47a' });
    G.shop = items;
  }
  G.refreshShop = function (free) {
    if (!free) {
      const c = G.refreshPrice();
      if (G.crystals < c) { UI.toast('星尘不足，无法刷新'); return; }
      G.crystals -= c; G.refreshCount++;
      Audio.play('ui');
    }
    buildShop();
    UI.pushLog('商店刷新 · 第 ' + G.refreshCount + ' 次，价格系数 ×'
      + (1 + CFG.BALANCE.refreshRate * G.refreshCount).toFixed(2), 'shop');
  };
  function statLabel(k) {
    const B = CFG.BALANCE;
    return ({
      hp:'生命上限 +' + B.statHp, speed:'移动速度 +' + B.statSpeed,
      dmg:'光子束伤害 +' + B.statDmg, rate:'射击间隔 -' + B.statRate + 's',
    })[k];
  }

  G.buy = function (i) {
    const it = G.shop[i];
    if (!it || it.sold) return;
    if (G.crystals < it.price) { UI.toast('星尘不足'); return; }
    G.crystals -= it.price;
    it.sold = true;
    grant({
      kind: it.kind, part: it.part, statKey: it.statKey,
      label: it.label, kindLabel: it.kindLabel, fromShop: it.kind === 'heal',
    }, '购买 ' + it.label);
    G.shop = G.shop.filter(x => !x.sold);
    if (!G.shop.length) buildShop();
    Audio.play('reward');
  };

  /* ---------------- 奖励：任何一次获取都有实际收益 ---------------- */
  function rewardPool() {
    const kinds = ['frame','part','heal','stat','crystal'];
    const out = [];
    while (out.length < 3 && kinds.length) {
      const k = kinds.splice(G.rng.int(0, kinds.length - 1), 1)[0];
      out.push(makeReward(k));
    }
    return out;
  }
  function makeReward(kind) {
    const t = G.time;
    switch (kind) {
      case 'frame':
        return { kind, kindLabel:'新航律框', label:'第 ' + (G.frames.length+1) + ' 条规则', color:'#c1a5f2',
          desc: G.frames.length < CFG.MAX_FRAMES
            ? '新增一个与其他框同时运转的规则框（当前 ' + G.frames.length + '/' + CFG.MAX_FRAMES + '）'
            : '框位已满 → 自动转化为一件「遗物」品质效果部件，并明确告知' };
      case 'part': {
        const p = Data.randomPart(G.rng, t, { tier: RNG.pickWeighted(CFG.dropWeights(t), G.rng) });
        return { kind, kindLabel:'部件', part:p, label: Data.tierName(p) + '·' + Data.label(p),
          color: Data.tierColor(p), desc: Data.desc(p) };
      }
      case 'heal':
        return { kind, kindLabel:'补给', label:'回响修复 +' + CFG.BALANCE.rewardHeal, color:'#8ce0a8',
          desc:'恢复 ' + CFG.BALANCE.rewardHeal + ' 生命与 ' + CFG.BALANCE.rewardShield + ' 护盾；已满部分自动转星尘' };
      case 'stat': {
        const key = G.rng.pick(['hp','speed','dmg','rate']);
        return { kind, kindLabel:'属性铭刻', statKey:key, label:statLabel(key), color:'#f0b47a',
          desc:'永久提升角色基础属性' };
      }
      default:
        return { kind:'crystal', kindLabel:'星尘', label:'+' + CFG.BALANCE.rewardCrystal + ' 星尘晶',
          color:'#f0b47a', desc:'可直接用于补给站购买与刷新' };
    }
  }

  G.offerReward = function (reason) {
    if (G.over) return;
    if (G.modal) { G.rewardPending.push(reason); return; }
    G.rewardReason = reason === 'boss' ? '星核伏诛' : '累计击败 ' + CFG.REWARD_KILL_STEP + ' 名敌人';
    G.rewardOptions = rewardPool();
    G.openModal('reward');
  };
  G.pickReward = function (i) {
    const o = G.rewardOptions[i];
    if (!o) return;
    grant(o, '遗物匣');
    G.modal = null; G.paused = G.over;
    UI.renderOverlay(G); UI.hud(G, true);
    if (G.rewardPending.length && !G.over) G.offerReward(G.rewardPending.shift());
  };

  function grant(o, why) {
    const P = G.player, B = CFG.BALANCE;
    switch (o.kind) {
      case 'frame': {
        const f = Data.addFrame(G.frames, G.inv);
        if (f) {
          UI.toast('框 #' + (f.id+1) + ' 已加入，规则同时运转', 'ok');
          UI.pushLog(why + '：新增框 #' + (f.id+1) + '，阈值 ' + f.cache.threshold + ' / ' + f.cache.segments + ' 段', 'ok');
        } else {
          // ④ 奖励永不作废：新框溢出 → 最高品质效果部件
          const p = Data.makePart('effect', G.rng.pick(CFG.EFFECTS).id, CFG.MAX_TIER);
          if (Data.addPart(G.inv, p)) {
            G.lastConversion = '框位已达 ' + CFG.MAX_FRAMES + ' 上限 → 新框奖励自动转化为「遗物·' + Data.label(p) + '」效果部件';
          } else {
            G.crystals += B.spill.frame;
            G.lastConversion = '框位与部件库均满 → 新框奖励自动转化为 +' + B.spill.frame + ' 星尘晶';
          }
          UI.toast('框位已满 → 已自动转化为遗物品质效果部件', 'swap');
          UI.pushLog(G.lastConversion, 'swap');
          UI.hud(G, true);
        }
        Audio.play('reward');
        break;
      }
      case 'part': {
        const p = o.part || Data.randomPart(G.rng, G.time);
        if (Data.addPart(G.inv, p)) {
          UI.toast('获得部件 · ' + Data.tierName(p) + '·' + Data.label(p), 'ok');
          UI.pushLog(why + '：获得 ' + Data.tierName(p) + '·' + Data.label(p), 'part');
        } else {
          G.crystals += B.spill.part;
          G.lastConversion = '部件库已满 → 该部件自动转化为 +' + B.spill.part + ' 星尘晶';
          UI.toast(G.lastConversion, 'swap');
          UI.pushLog(G.lastConversion, 'swap');
          UI.hud(G, true);
        }
        Audio.play('reward');
        break;
      }
      case 'heal': {
        const before = P.hp + P.shield;
        P.hp = Math.min(P.hpMax, P.hp + (o.fromShop ? B.shopHeal : B.rewardHeal));
        P.shield = Math.min(CFG.PLAYER.shieldMax, P.shield + (o.fromShop ? B.shopShield : B.rewardShield));
        if (P.hp + P.shield === before) {
          G.crystals += B.spill.heal;
          G.lastConversion = '生命与护盾均满 → 补给自动转化为 +' + B.spill.heal + ' 星尘晶';
          UI.toast(G.lastConversion, 'swap'); UI.pushLog(G.lastConversion, 'swap'); UI.hud(G, true);
        } else {
          UI.toast('生命与护盾已恢复', 'ok'); UI.pushLog(why + '：恢复生命与护盾', 'ok');
        }
        break;
      }
      case 'stat': {
        const k = o.statKey || G.rng.pick(['hp','speed','dmg','rate']);
        if ((P.statLv[k] || 0) >= B.statMaxLv) {
          G.crystals += B.spill.stat;
          G.lastConversion = statLabel(k) + ' 已满级 → 自动转化为 +' + B.spill.stat + ' 星尘晶';
          UI.toast(G.lastConversion, 'swap'); UI.pushLog(G.lastConversion, 'swap'); UI.hud(G, true);
        } else {
          P.statLv[k] = (P.statLv[k] || 0) + 1;
          if (k === 'hp') { P.hpMax += B.statHp; P.hp += B.statHp; }
          if (k === 'speed') P.speed += B.statSpeed;
          if (k === 'dmg') P.bulletDmg += B.statDmg;
          if (k === 'rate') P.fireInterval = Math.max(B.statRateMin, P.fireInterval - B.statRate);
          UI.toast('铭刻生效 · ' + statLabel(k), 'ok');
          UI.pushLog(why + '：' + statLabel(k), 'ok');
        }
        break;
      }
      default: {
        const v = o.kind === 'crystal' ? B.rewardCrystal : B.spill.part;
        G.crystals += v;
        UI.toast('+' + v + ' 星尘晶', 'ok');
        UI.pushLog(why + '：+' + v + ' 星尘晶', 'ok');
      }
    }
  }

  /* ---------------- 结束与计分 ---------------- */
  G.gameOver = function () {
    if (G.over) return;
    G.over = true; G.paused = true;
    const sc = CFG.score(G.time, G.kills, G.bossDown);
    G.newBest = sc > G.best;
    if (G.newBest) { G.best = sc; writeBest(sc); }
    clearSave();
    Audio.play('over');
    G.modal = 'over';
    UI.renderOverlay(G); UI.hud(G, true);
    UI.pushLog('航段收束 · 总分 ' + sc + (G.newBest ? '（新纪录）' : ''), 'boss');
  };

  /* ---------------- 尺寸与主循环 ---------------- */
  G.resize = function () {
    const c = G.canvas; if (!c) return;
    G.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    c.width = Math.round(w * G.dpr); c.height = Math.round(h * G.dpr);
    c.style.width = w + 'px'; c.style.height = h + 'px';
    G.view.w = w; G.view.h = h; G.view.cam = G.cam;
  };

  function render() {
    const ctx = G.ctx; if (!ctx) return;
    const { w, h } = G.view;
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (G.shake > 0) ctx.translate((Math.random()-0.5)*G.shake, (Math.random()-0.5)*G.shake);
    World.drawGround(ctx, G.cam, w, h, G);
    if (G.started) Ent.draw(ctx, G);
    ctx.restore();
    // 暗角
    const vg = ctx.createRadialGradient(w/2, h/2, Math.min(w,h)*0.34, w/2, h/2, Math.max(w,h)*0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, (FW.Theme && FW.Theme.canvas && FW.Theme.canvas.vignette) || 'rgba(2,7,12,0.62)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    if (G.modal && G.started && G.modal !== 'over' && G.modal !== 'start') {
      const sc = FW.Theme && FW.Theme.tokens;
      ctx.fillStyle = sc ? FW.HCT.hexWithAlpha(sc.surfaceContainerLowest, 0.72) : 'rgba(6,13,20,0.55)';
      ctx.fillRect(0, 0, w, h);
    }
  }

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - G.lastTs) / 1000 || 0));
    G.lastTs = ts;
    if (G.started && !G.over && !G.modal) {
      G.paused = false;
      G.time += dt;                       // 唯一时间轴
      Ent.update(G, dt);                  // 由 time 派生：解锁 / 缩放 / 生成 / 星核
      Effects.tick(G, dt);                // 每框 clock / tally / lock 与分段释放
      G.saveAcc += dt;
      if (G.saveAcc >= 5) { G.saveAcc = 0; G.save(); }
      const k = 0.14;
      G.cam.x += (G.player.x - G.cam.x) * k;
      G.cam.y += (G.player.y - G.cam.y) * k;
    } else G.paused = true;
    render();
    UI.hud(G);
    requestAnimationFrame(loop);
  }

  G.init = function () {
    G.canvas = document.getElementById('game');
    G.ctx = G.canvas.getContext('2d');
    G.best = readBest();
    G.resize();
    UI.init(G);
    UI.renderOverlay(G);
    UI.hud(G, true);
    requestAnimationFrame(ts => { G.lastTs = ts; requestAnimationFrame(loop); });
  };

  void Effects; void World; void RNG;
})();
