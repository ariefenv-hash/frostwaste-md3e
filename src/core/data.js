/* data.js —— 玩家装的是语法：部件实例 / 航律框 / 品质派生 / 占位交换。
   唯一真源：inv.parts 是拥有的全部部件实例；frame.c/e/n 只是 uid 引用，
   因此「同一个部件只能装进一个框」由 findOwner 反查保证，绝不复制实例。 */
(function () {
  const FW = (window.FW = window.FW || {});
  const { CFG, RNG, Audio } = FW;
  let seq = 1;

  function uid() { return 'p' + (seq++) + '_' + Math.floor(Math.random() * 1e6).toString(36); }

  function makePart(kind, id, tier, n) {
    return {
      uid: uid(), kind, id,
      tier: RNG.clamp(tier | 0, 0, CFG.MAX_TIER),
      n: kind === 'count' ? (n || 1) : undefined,
    };
  }

  function randomPart(rng, t, opt) {
    opt = opt || {};
    const kind = opt.kind || rng.pick(['cond', 'effect', 'count']);
    let tier = RNG.pickWeighted(CFG.dropWeights(t), rng);
    if (opt.minTier) tier = Math.max(tier, opt.minTier);
    if (opt.tier !== undefined) tier = opt.tier;
    tier = RNG.clamp(tier, 0, CFG.MAX_TIER);
    if (kind === 'cond')   return makePart('cond',   rng.pick(CFG.CONDS).id, tier);
    if (kind === 'effect') return makePart('effect', rng.pick(CFG.EFFECTS).id, tier);
    return makePart('count', 'count', tier, rng.pick(CFG.COUNT_BASES));
  }

  function tierName(p) { return CFG.tier(p.tier).name; }
  function tierColor(p) { return CFG.tier(p.tier).color; }

  function label(p) {
    if (!p) return '—';
    if (p.kind === 'cond')   return CFG.cond(p.id).label;
    if (p.kind === 'effect') return CFG.effect(p.id).label;
    return p.n + ' 连段';
  }

  function desc(p) {
    if (!p) return '';
    if (p.kind === 'count') return '基数 ' + p.n + ' 段；品质与搭配会再放大实际段数';
    const d = p.kind === 'cond' ? CFG.cond(p.id) : CFG.effect(p.id);
    return d.desc;
  }

  function costOf(p) {
    // 获取成本复用 CFG.partCost 的唯一公式；次数部件按配置折扣。
    const k = p.kind === 'count' ? CFG.QUALITY.countCostMul : 1;
    return Math.round(CFG.partCost(p.tier, 0, 0) * k);
  }

  function makeFrame(id) {
    return {
      id, c: null, e: null, n: null,
      clock: 0, tally: 0,
      lock: { segLeft: 0, timer: 0, total: 0, pulse: 0 },
      cache: null,
      fires: 0,
    };
  }

  function byUid(inv, u) {
    if (!u) return null;
    return inv.map.get(u) || null;
  }

  function indexInv(inv) {
    inv.map = new Map();
    for (const p of inv.parts) inv.map.set(p.uid, p);
    return inv;
  }

  /* ③ 品质系数同时驱动四件事：强度 / 触发阈值 / 连续释放段数 / 获取成本。
     ③ 附加：条件品质与效果品质通过 amp 的交叉项轻微互相放大。 */
  function derive(frame, inv) {
    const c = byUid(inv, frame.c), e = byUid(inv, frame.e), n = byUid(inv, frame.n);
    if (!c || !e || !n) {
      frame.cache = { ready:false, threshold:0, segments:0, power:0, amp:1, cost:0, cond:null, text:'（空框）' };
      return frame.cache;
    }
    const A = CFG.QUALITY;
    const qc = CFG.tier(c.tier).q, qe = CFG.tier(e.tier).q;
    const dc = qc - 1, de = qe - 1;
    const amp = 1 + A.ampLinear * dc + A.ampLinear * de + A.ampCross * dc * de;
    const cd = CFG.cond(c.id), ed = CFG.effect(e.id);

    const raw = cd.base / (qc * Math.pow(amp, A.thrExp));
    const threshold = cd.kind === 'clock'
      ? Math.max(0.25, Math.round(raw * 10) / 10)
      : Math.max(1, Math.ceil(raw));

    const segments = Math.max(1, Math.round(
      n.n * (1 + A.segLinear * dc + A.segLinear * de) * Math.pow(amp, A.segExp)));

    const rawPower = ed.base * qe * amp;
    const power = ed.ratio ? Math.min(ed.cap, rawPower) : rawPower;
    const cost = costOf(e);

    frame.cache = {
      ready: true, threshold, segments, power, amp, cost,
      qc, qe, cond: cd, effect: ed, nBase: n.n,
      text: '当 ' + label(c) + ' 时，触发 ' + label(e) + ' ' + segments + ' 次。',
    };
    return frame.cache;
  }

  function recalc(frame, inv) { derive(frame, inv); return frame; }
  function recalcAll(frames, inv) { for (const f of frames) recalc(f, inv); }

  function slotHTML(frame, slot, inv) {
    const p = byUid(inv, frame[slot]);
    const val = slot === 'n' ? (frame.cache && frame.cache.ready ? frame.cache.segments : '—') : label(p);
    const q = p ? '<i class="q" style="color:' + tierColor(p) + '">·' + tierName(p) + '</i>' : '';
    return '<button class="slot" data-act="slot" data-frame="' + frame.id + '" data-slot="' + slot + '"'
      + ' title="点击更换' + ({ c:'触发条件', e:'战斗效果', n:'触发次数' })[slot] + '">'
      + '<span>' + val + '</span>' + (slot === 'n' ? '' : q) + '</button>';
  }

  function sentenceHTML(frame, inv) {
    if (!frame.cache || !frame.cache.ready) return '<span class="empty">（空框 · 点击槽位装部件）</span>';
    return '当 ' + slotHTML(frame, 'c', inv) + ' 时，触发 '
      + slotHTML(frame, 'e', inv) + ' ' + slotHTML(frame, 'n', inv) + ' 次。';
  }

  function findOwner(frames, u) {
    for (const f of frames) {
      if (f.c === u) return { frame: f, slot: 'c' };
      if (f.e === u) return { frame: f, slot: 'e' };
      if (f.n === u) return { frame: f, slot: 'n' };
    }
    return null;
  }

  function ownerText(frames, u) {
    const o = findOwner(frames, u);
    return o ? '框#' + (o.frame.id + 1) : '库存';
  }

  /* ② 占位与交换：选中的部件若已在别的框，就与那个框的对应部件互换，不复制。
     未编排的部件被选中时，原部件退回库存（它本就在 inv.parts 全集里）。 */
  function assign(frames, frame, slot, u, inv) {
    const p = byUid(inv, u);
    if (!p) return { ok:false, reason:'部件不存在' };
    const want = { c:'cond', e:'effect', n:'count' }[slot];
    if (p.kind !== want) return { ok:false, reason:'槽位类型不匹配' };
    const owner = findOwner(frames, u);
    if (owner && owner.frame.id === frame.id) return { ok:false, reason:'已在本框' };
    const oldUid = frame[slot];
    if (owner) owner.frame[owner.slot] = oldUid;
    frame[slot] = u;
    recalc(frame, inv);
    if (owner) recalc(owner.frame, inv);
    if (owner) Audio.play('swap'); else Audio.play('ui');
    return { ok:true, swapped:!!owner, withFrame: owner ? owner.frame : null, withSlot: owner ? owner.slot : null, oldUid };
  }

  function addPart(inv, p) {
    if (inv.parts.length >= CFG.INV_LIMIT) return false;
    inv.parts.push(p); inv.map.set(p.uid, p); return true;
  }

  function newInventory(rng, t) {
    const inv = { parts: [], map: new Map() };
    const fixed = [
      makePart('cond', 'timer', 1), makePart('effect', 'volley', 1), makePart('count', 'count', 1, 2),
      makePart('cond', 'hit',   1), makePart('effect', 'nova',   1), makePart('count', 'count', 1, 1),
      makePart('cond', 'kill',  0), makePart('effect', 'heal',   0), makePart('count', 'count', 2, 3),
      makePart('cond', 'near',  2), makePart('effect', 'chain',  2),
      makePart('cond', 'dash',  1), makePart('effect', 'shield', 1),
      makePart('cond', 'hurt',  1), makePart('effect', 'pull',   1),
      makePart('count', 'count', 0, 1), makePart('count', 'count', 2, 4),
    ];
    for (const p of fixed) addPart(inv, p);
    return inv;
  }

  function newFrames(inv) {
    const frames = [];
    for (let i = 0; i < CFG.START_FRAMES; i++) frames.push(makeFrame(i));
    // 初始两框各装一套，保证开局就能看到规则在跑
    frames[0].c = inv.parts[0].uid; frames[0].e = inv.parts[1].uid; frames[0].n = inv.parts[2].uid;
    frames[1].c = inv.parts[3].uid; frames[1].e = inv.parts[4].uid; frames[1].n = inv.parts[5].uid;
    recalcAll(frames, inv);
    return frames;
  }

  function addFrame(frames, inv) {
    if (frames.length >= CFG.MAX_FRAMES) return null;
    const f = makeFrame(frames.length);
    // 新框自动从库存里挑未占用的一套；不足则现造三件，保证新框立刻能运转
    const free = k => inv.parts.find(p => p.kind === k && !findOwner(frames, p.uid));
    const pick = k => free(k) || (() => { const p = randomPart(FW.Game.rng, FW.Game.time, { kind:k }); addPart(inv, p); return p; })();
    f.c = pick('cond').uid; f.e = pick('effect').uid; f.n = pick('count').uid;
    frames.push(f); recalc(f, inv);
    return f;
  }

  function serialize(frames, inv) {
    return {
      parts: inv.parts.map(p => ({ uid:p.uid, kind:p.kind, id:p.id, tier:p.tier, n:p.n })),
      frames: frames.map(f => ({ id:f.id, c:f.c, e:f.e, n:f.n, clock:f.clock, tally:f.tally, fires:f.fires })),
    };
  }

  function deserialize(s) {
    const inv = { parts: [], map: new Map() };
    for (const p of s.parts) {
      const q = { uid:p.uid, kind:p.kind, id:p.id, tier:p.tier, n:p.n };
      inv.parts.push(q); inv.map.set(q.uid, q);
    }
    // 近似：未释放的分段队列（lock）不存档，续玩时从干净状态重新计时。
    const frames = s.frames.map(o => {
      const f = makeFrame(o.id);
      f.c = o.c; f.e = o.e; f.n = o.n;
      f.clock = o.clock || 0; f.tally = o.tally || 0; f.fires = o.fires || 0;
      return f;
    });
    recalcAll(frames, inv);
    return { inv, frames };
  }

  FW.Data = {
    uid, makePart, randomPart, tierName, tierColor, label, desc, costOf,
    makeFrame, byUid, indexInv, derive, recalc, recalcAll,
    slotHTML, sentenceHTML, findOwner, ownerText, assign, addPart,
    newInventory, newFrames, addFrame, serialize, deserialize,
  };
})();
