/* effects.js —— 规则引擎：事件广播 → 只匹配该条件的框累计 → 达阈值触发 → 分段延迟释放。
   每框独立维护 clock / tally / lock；lock.segLeft 是「本次触发还剩几段没放」。
   近似声明：① 同一帧内多次达阈值会合并进同一段队列（上限 40 段），近似高频率下的释放节奏；
   ② 段间只按固定延迟切分，不模拟真实施法前摇；③ 连锁跳跃用「最近未命中」近似寻路。 */
(function () {
  const FW = (window.FW = window.FW || {});
  const { CFG, Audio, Data } = FW;
  const TAU = Math.PI * 2;
  function CV() { return (FW.Theme && FW.Theme.canvas) || {}; }

  function fire(game, f) {
    const c = f.cache;
    if (!c || !c.ready) return;
    f.fires++;
    f.lock.total = c.segments;
    f.lock.segLeft = Math.min(40, f.lock.segLeft + c.segments);
    f.lock.timer = 0;
    f.lock.pulse = 1;
    Audio.play('rule');
    const Ent = FW.Ent;
    Ent.ring(game, game.player.x, game.player.y,
      { r0:8, r1:48, life:0.32, color: CV().ringRule || '#C1A5F2', width:2, soft:true });
    game.ruleLog(f, c.segments);
  }

  function emit(game, event, payload) {
    // 广播给所有框，只有条件匹配的框累计 tally
    for (const f of game.frames) {
      const c = f.cache;
      if (!c || !c.ready) continue;
      if (c.cond.kind !== 'event' || c.cond.event !== event) continue;
      f.tally++;
      let guard = 0;
      while (f.tally >= c.threshold && guard++ < 8) {
        f.tally -= c.threshold;
        fire(game, f);
      }
    }
    void payload;
  }

  function tick(game, dt) {
    // 附近存在敌人：按固定节拍广播一次事件，让「敌影环伺」条件可累计
    game.nearAcc += dt;
    while (game.nearAcc >= CFG.NEAR_TICK) {
      game.nearAcc -= CFG.NEAR_TICK;
      const p = game.player;
      let found = false;
      for (const e of game.enemies) {
        const dx = e.x - p.x, dy = e.y - p.y;
        if (dx*dx + dy*dy < CFG.NEAR_RADIUS * CFG.NEAR_RADIUS) { found = true; break; }
      }
      if (found) emit(game, 'near', {});
    }
    for (const f of game.frames) {
      const c = f.cache;
      if (!c || !c.ready) continue;
      if (c.cond.kind === 'clock') {
        f.clock += dt;                 // 定时类条件自行累加时间
        let guard = 0;
        while (f.clock >= c.threshold && guard++ < 8) {
          f.clock -= c.threshold;
          fire(game, f);
        }
      }
      const L = f.lock;
      if (L.segLeft > 0) {
        L.timer += dt;
        let guard = 0;
        while (L.timer >= CFG.FRAME_SEG_DELAY && L.segLeft > 0 && guard++ < 12) {
          L.timer -= CFG.FRAME_SEG_DELAY;
          L.segLeft--;
          exec(game, f, L.total - L.segLeft);   // 段序号，从 1 开始
        }
      }
    }
  }

  function exec(game, f, segIdx) {
    const Ent = FW.Ent;
    const c = f.cache, p = game.player, P = c.power;
    const id = c.effect.id;
    Audio.play('seg');
    // 每段都留一个可见脉冲：品质越高段数越多，节奏本身越密
    Ent.ring(game, p.x, p.y, { r0:4, r1:26 + segIdx * 2, life:0.22,
      color: c.qe >= 1.9 ? (CV().bulletRule || '#F0B47A') : (CV().ring || '#8FD3E8'), width:1.5, soft:true });
    Ent.fx(game, p.x, p.y, { vx:(Math.random()-0.5)*120, vy:(Math.random()-0.5)*120,
      life:0.3, r:2.4, color: CV().particle || '#C1A5F2' });

    const target = Ent.nearestEnemy(game, p.x, p.y);
    let ax = p.aimX, ay = p.aimY;
    if (target) {
      const d = Math.hypot(target.x - p.x, target.y - p.y) || 1;
      ax = (target.x - p.x) / d; ay = (target.y - p.y) / d;
    }

    const E = c.effect;                 // 效果规格全部来自 config 的 EFFECTS 表
    switch (id) {
      case 'volley': {
        for (let i = 0; i < E.shots; i++) {
          const a = Math.atan2(ay, ax) + (i - (E.shots - 1) / 2) * E.spread;
          Ent.bullet(game, p.x, p.y, Math.cos(a), Math.sin(a),
            CFG.PLAYER.bulletSpeed * E.speedMul, P * E.per,
            { pierce:E.pierce, r:4, color: CV().bulletRule || '#F0B47A', rule:true });
        }
        break;
      }
      case 'nova': {
        const R = Math.min(E.rCap, E.rBase + P * E.rPer);
        Ent.ring(game, p.x, p.y, { r0:12, r1:R, life:0.42, color: CV().bulletRule || '#F0B47A', width:3 });
        for (const e of game.enemies) {
          const dx = e.x - p.x, dy = e.y - p.y;
          if (dx*dx + dy*dy < R*R) Ent.damageEnemy(game, e, P, { color: CV().bulletRule || '#F0B47A' });
        }
        Ent.shake(game, 2);
        break;
      }
      case 'chain': {
        let cur = target, from = { x:p.x, y:p.y };
        const hit = new Set();
        for (let i = 0; i < E.jumps && cur; i++) {
          hit.add(cur);
          game.chains.push({ x1:from.x, y1:from.y, x2:cur.x, y2:cur.y, life:0.28, max:0.28 });
          Ent.damageEnemy(game, cur, P * (1 - i * E.falloff), { color: CV().ringRule || '#C1A5F2' });
          from = { x:cur.x, y:cur.y };
          let nxt = null, bd = E.jumpRange * E.jumpRange;
          for (const e of game.enemies) {
            if (e.dead || hit.has(e)) continue;
            const dx = e.x - from.x, dy = e.y - from.y, d2 = dx*dx + dy*dy;
            if (d2 < bd) { bd = d2; nxt = e; }
          }
          cur = nxt;
        }
        break;
      }
      case 'heal': {
        const before = p.hp;
        p.hp = Math.min(p.hpMax, p.hp + P);
        if (p.hp === before) p.shield = Math.min(CFG.PLAYER.shieldMax, p.shield + P * E.shieldRatio); // 不空手
        Ent.floatText(game, p.x, p.y - 26, '+' + Math.round(P), CV().heal || '#8CE0A8');
        break;
      }
      case 'shield': {
        const before = p.shield;
        p.shield = Math.min(CFG.PLAYER.shieldMax, p.shield + P);
        if (p.shield === before) p.hp = Math.min(p.hpMax, p.hp + P * E.healRatio);
        break;
      }
      case 'pull': {
        const R = Math.min(E.rCap, E.rBase + P * E.rPer);
        Ent.ring(game, p.x, p.y, { r0:R, r1:20, life:0.5, color: CV().ring || '#7FD4E8', width:2 });
        for (const e of game.enemies) {
          const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
          if (d < R) {
            e.x += dx / d * P * E.pullPer; e.y += dy / d * P * E.pullPer;
            e.slow = E.slow;
          }
        }
        break;
      }
      case 'mine': {
        game.mines.push({ x:p.x, y:p.y, fuse:E.fuse, fuseMax:E.fuse,
          r:Math.min(E.rCap, E.rBase + P * E.rPer), dmg:P * E.dmgMul });
        break;
      }
      case 'haste': {
        p.hasteAmt = Math.min(E.cap, Math.max(p.hasteAmt, P));
        p.hasteT = E.tBase + P * E.tPer;
        break;
      }
      default: break;
    }
    void Data; void TAU;
  }

  FW.Effects = { emit, tick, fire, exec };
})();
