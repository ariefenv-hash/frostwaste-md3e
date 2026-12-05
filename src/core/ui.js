/* ui.js —— HUD、可点击的自然语言句子、编排/商店/奖励/结算界面。
   所有模态期间世界完全暂停；overlay 只在状态变化时重建，HUD 按 0.1s 节流更新。 */
(function () {
  const FW = (window.FW = window.FW || {});
  const { CFG, Data, Audio } = FW;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));

  let sel = { frame: 0, slot: 'c' };
  let tab = 'assemble';
  let lastHud = 0, hudTick = 0;
  const logs = [];
  let toastTimer = null;

  function toast(text, cls) {
    const el = $('toast');
    if (!el) return;
    /* MDC snackbar 规格要求 #toast > div 承载容器；旧实现直接写容器文本，
       导致 inverseSurface / level3 / 信号条形态全部没生效 */
    const item = document.createElement('div');
    item.className = cls || '';
    item.textContent = text;
    el.replaceChildren(item);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.replaceChildren(); }, 2600);
  }

  function pushLog(text, cls) {
    logs.unshift({ text, cls: cls || '' });
    if (logs.length > 9) logs.pop();
    const el = $('log');
    if (el) el.innerHTML = logs.map(l => '<div class="li ' + l.cls + '">' + esc(l.text) + '</div>').join('');
  }

  function fmt(t) {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* ---------------- HUD ---------------- */
  function hud(game, force) {
    const now = performance.now();
    if (!force && now - lastHud < 100) return;
    lastHud = now; hudTick++;
    const p = game.player;
    $('sTime').textContent = fmt(game.time);
    $('sKill').textContent = game.kills;
    $('sBoss').textContent = game.bossDown;
    $('sScore').textContent = CFG.score(game.time, game.kills, game.bossDown);
    $('sBest').textContent = game.best;
    $('sCrystal').textContent = game.crystals;
    $('sBiome').textContent = FW.World.biomeAt(p.x, p.y).name;
    $('sPos').textContent = Math.round(p.x) + ', ' + Math.round(p.y);
    $('hpText').textContent = Math.ceil(p.hp) + ' / ' + p.hpMax;
    $('hpFill').style.width = Math.max(0, p.hp / p.hpMax * 100) + '%';
    $('shFill').style.width = Math.min(100, p.shield / CFG.PLAYER.shieldMax * 100) + '%';
    $('shText').textContent = p.shield > 0 ? '护盾 ' + Math.ceil(p.shield) : '护盾 —';
    const cd = p.dashCd / CFG.PLAYER.dashCd;
    $('dashFill').style.width = (1 - cd) * 100 + '%';
    $('dashText').textContent = p.dashCd > 0 ? p.dashCd.toFixed(1) + 's' : '就绪';

    const next = Math.max(0, game.nextBossAt - game.time);
    $('sNextBoss').textContent = game.bossQueue.length
      ? '待登场 ' + game.bossQueue.length + ' 位' : fmt(next);
    const wave = $('bossWave');
    if (wave && wave._m3set)
      wave._m3set(1 - Math.min(1, next / CFG.BOSS_INTERVAL)); // Wavy 确定态：接近 0.95 振幅收敛为 0

    $('frameHud').innerHTML = game.frames.map(f => {
      const c = f.cache;
      if (!c || !c.ready) return '<div class="fh empty">框#' + (f.id+1) + ' · 空框</div>';
      const prog = c.cond.kind === 'clock'
        ? Math.min(1, f.clock / c.threshold) : Math.min(1, f.tally / c.threshold);
      const q = f.lock.segLeft > 0 ? '<b class="firing">释放中 ' + f.lock.segLeft + ' 段</b>' : '';
      const compact = c.cond.label + ' → ' + c.effect.label + ' ×' + c.segments;
      return '<div class="fh' + (f.lock.pulse > 0 ? ' pulse' : '') + '">'
        + '<div class="ft"><span>框#' + (f.id+1) + '</span> ' + esc(compact) + q + '</div>'
        + '<div class="fb"><i style="width:' + (prog*100).toFixed(1) + '%"></i></div>'
        + '<div class="fm">阈值 ' + c.threshold + (c.cond.kind==='clock'?'秒':'次')
        + ' · 段 ' + c.segments + ' · 累计 ' + f.fires + ' 次触发</div></div>';
    }).join('');

    const cv = $('minimap');
    if (cv) {
      const ctx = cv.getContext('2d');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w*dpr) || cv.height !== Math.round(h*dpr)) {
        cv.width = Math.round(w*dpr); cv.height = Math.round(h*dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      FW.World.drawMinimap(ctx, 0, 0, w, h, game);
    }
    const conv = $('conversion');
    if (conv) {
      conv.textContent = game.lastConversion || '';
      conv.style.display = game.lastConversion ? 'block' : 'none';
    }
  }

  /* ---------------- 编排界面 ---------------- */
  function partChip(p, game, act) {
    const owner = Data.ownerText(game.frames, p.uid);
    const owned = owner !== '库存';
    return '<button class="chip ' + (owned ? 'owned' : '') + '" data-act="' + act + '" data-uid="' + p.uid + '">'
      + '<span class="chip-grip" aria-hidden="true">⠿</span>'
      + '<span class="cn" style="color:' + Data.tierColor(p) + '">' + esc(Data.label(p)) + '</span>'
      + '<span class="cq">' + esc(Data.tierName(p)) + ' · q' + CFG.tier(p.tier).q.toFixed(2) + '</span>'
      + '<span class="co">' + (owned ? '已装于 ' + owner + '（点击交换）' : '库存 · ' + Data.costOf(p) + ' 星尘') + '</span>'
      + '</button>';
  }

  function frameCard(f, game) {
    const c = f.cache;
    const detail = c && c.ready
      ? '<div class="metrics">'
        + '<span>阈值 <b>' + c.threshold + (c.cond.kind==='clock'?' 秒':' 次') + '</b></span>'
        + '<span>段数 <b>' + c.segments + '</b></span>'
        + '<span>强度 <b>' + (c.effect.ratio ? (c.power*100).toFixed(0)+'%' : c.power.toFixed(1)) + '</b></span>'
        + '<span>成本 <b>' + c.cost + '</b></span>'
        + '<span>共鸣 <b>×' + c.amp.toFixed(2) + '</b></span>'
        + '</div>'
        + '<div class="metrics sub">条件 q' + c.qc.toFixed(2) + ' × 效果 q' + c.qe.toFixed(2)
        + ' · 基数 ' + c.nBase + ' 段 → 实际 ' + c.segments + ' 段 · 已触发 ' + f.fires + ' 次</div>'
      : '<div class="metrics sub">空框：点击下方槽位装部件</div>';
    return '<div class="fcard' + (sel.frame === f.id ? ' active' : '') + '">'
      + '<div class="fhead">框 #' + (f.id+1) + '<span>clock ' + f.clock.toFixed(2) + ' / tally ' + f.tally
      + (f.lock.segLeft ? ' / 队列 ' + f.lock.segLeft : '') + '</span></div>'
      + '<div class="sentence">' + Data.sentenceHTML(f, game.inv) + '</div>'
      + detail + '</div>';
  }

  function assembleHTML(game) {
    const parts = game.inv.parts.filter(p => p.kind === ({ c:'cond', e:'effect', n:'count' })[sel.slot]);
    const cur = game.frames[sel.frame] || game.frames[0];
    const slotName = { c:'触发条件', e:'战斗效果', n:'触发次数' }[sel.slot];
    return '<div class="pause-note">世界完全暂停 · 不推进时间 / 不生成敌人 / 不结算触发；关闭后从原状态继续</div>'
      + '<div class="asm-grid"><div class="col frames">'
      + game.frames.map(f => frameCard(f, game)).join('')
      + '</div><div class="col picker">'
      + '<h3>框 #' + (cur.id+1) + ' · 更换「' + slotName + '」</h3>'
      + '<p class="hint">点击句子中任意一段可切换槽位；也可<b>直接拖拽部件 / 按住 ⠿ 把手</b>丢到目标槽位。选中已装于别的框的部件 → 两框<b>互换</b>，绝不复制。</p>'
      + '<div class="slot-tabs">'
      + ['c','e','n'].map(s => '<button data-act="sel-slot" data-slot="' + s + '" class="'
          + (sel.slot===s?'on':'') + '">' + ({c:'条件',e:'效果',n:'次数'})[s] + '</button>').join('')
      + '</div>'
      + '<div class="chips">' + parts.map(p => partChip(p, game, 'equip')).join('') + '</div>'
      + '<div class="invtitle">全部持有部件（' + game.inv.parts.length + ' / ' + CFG.INV_LIMIT + '）</div>'
      + '<div class="chips small">' + game.inv.parts.map(p => partChip(p, game, 'equip')).join('') + '</div>'
      + '</div></div>';
  }

  function shopHTML(game) {
    return '<div class="pause-note">补给站同样处于暂停态。价格随生存时间与刷新次数共同上涨。</div>'
      + '<div class="shopbar"><span>持有星尘 <b>' + game.crystals + '</b></span>'
      + '<span>已刷新 <b>' + game.refreshCount + '</b> 次 · 价格系数 ×'
      + (1 + CFG.BALANCE.refreshRate * game.refreshCount).toFixed(2) + '</span>'
      + '<button class="btn small" data-act="refresh">刷新（' + game.refreshPrice() + ' 星尘）</button></div>'
      + '<div class="shopgrid">' + game.shop.map((it, i) => {
        const afford = game.crystals >= it.price;
        return '<div class="shopitem"><div class="si-kind">' + esc(it.kindLabel) + '</div>'
          + '<div class="si-name" style="color:' + (it.color || '#cdefff') + '">' + esc(it.label) + '</div>'
          + '<div class="si-desc">' + esc(it.desc) + '</div>'
          + '<button class="btn buy' + (afford ? '' : ' off') + '" data-act="buy" data-i="' + i + '">'
          + it.price + ' 星尘</button></div>';
      }).join('') + '</div>'
      + '<div class="shopnote">框位已达上限时购买「新框」会自动转化为一件「遗物」品质效果部件，并明确告知。</div>';
  }

  /* ---------------- 主题编排面板（MD3E 内部样式语言） ---------------- */
  function themeHTML() {
    const T = FW.Theme, H = FW.HCT, M = FW.Monet;
    const s = T.state, t = T.tokens, hex = T.seedHex;
    const hct = H.Hct.fromInt(H.argbFromHex(hex));
    const labels = T.STYLE_SHORT;
    const seeds = Object.keys(T.PRESETS).map(k => {
      const p = T.PRESETS[k];
      return '<button class="theme-chip' + (s.seed === k ? ' on' : '') + '" data-act="seed" data-seed="' + k + '">'
        + esc(p.label) + '<small>' + esc(p.note) + '</small></button>';
    }).join('');
    const styles = Object.keys(M.THEME_STYLE_SPECS).map(k =>
      '<button class="style-card' + (s.style === k ? ' on' : '') + '" data-act="style" data-style="' + k + '">'
      + '<canvas class="m3-ball" data-widget="ball" data-style="' + k + '" data-seed="' + hex + '"'
      + ' data-dark="' + s.dark + '"></canvas>' + esc(labels[k]) + '</button>').join('');
    const swatches = (t.palettes.primary.tones || []).map(o =>
      '<span class="swatch" style="background:' + o.hex + '" title="tone ' + o.tone + '"></span>').join('');
    const setting = (key, title, desc, checked, extra) =>
      '<div class="setting-row"><div><div class="st">' + esc(title) + '</div><div class="sd">' + esc(desc) + '</div></div>'
      + '<button class="m3-switch" data-widget="switch" data-key="' + key + '"'
      + ' data-checked="' + (checked ? 'true' : 'false') + '"' + (extra || '') + '></button></div>';
    return '<div class="pause-note">主题编排期间世界同样完全暂停。切换种子 / 风格会即时重建全部 --md-sys-color 表面层级与画布色板，游戏素材形状照常程序化绘制。</div>'
      + '<div class="theme-layout"><div class="theme-section">'
      + '<h3>壁纸种子 · QuantizerWsmeans + Score</h3>'
      + '<p class="desc">预设种子或按当前坐标哈希「星域取色」；种子经 HCT 驱动全站 Material You 表面层级。</p>'
      + '<div class="seed-row m3-group" data-widget="group" data-spring="expressive">' + seeds + '</div>'
      + '<div class="ball-row"><canvas class="m3-ball" data-widget="ball" data-style="' + s.style + '"'
      + ' data-seed="' + hex + '" data-dark="' + s.dark + '"></canvas>'
      + '<div class="ball-meta" id="ballMeta"><b>' + esc(hex) + '</b><br>H ' + hct.hue.toFixed(0) + '° · C '
      + hct.chroma.toFixed(0) + ' · T ' + hct.tone.toFixed(0) + '<br>'
      + '四象限取自 ColorOptionIconView.kt</div></div>'
      + '<div class="swatches">' + swatches + '</div>'
      + '<div class="theme-metrics" id="contrastMetrics">WCAG 2.1 AA 自动校准 · <b>' + esc(T.contrastText()) + '</b></div>'
      + '<div class="theme-hue"><div class="theme-hue-label">HCT 色相旋转（实时重算全站配色）</div>'
      + '<div data-widget="slider" data-bind="hue" data-min="0" data-max="359" data-step="1"'
      + ' data-value="' + Math.round(s.hueShift) + '" data-format="deg"></div></div>'
      + '<div class="hue-actions"><button class="btn small" data-act="rotate" data-deg="180">HCT +180°</button>'
      + '<button class="btn small" data-act="rotate" data-deg="120">HCT +120°</button>'
      + '<button class="btn small" data-act="rotate" data-deg="0">重置</button></div>'
      + '</div><div class="theme-section">'
      + '<h3>ColorScheme.java · 主题风格</h3>'
      + '<p class="desc">TONAL_SPOT / SPRITZ / VIBRANT / EXPRESSIVE 四组 CoreSpec，逐值取自 Android 17 ColorScheme.kt L158-195。</p>'
      + '<div class="style-grid">' + styles + '</div>'
      + '<h3>Expressive Controls · 系统开关</h3>'
      + setting('dark', '深色表面', 'surface tone 6 / 98 两套层级', s.dark)
      + setting('monochrome', 'Monochrome 单色', '三条 accent 色板 chroma 归零', s.monochrome)
      + setting('ripple', '状态层涟漪', '450ms 入场 + 375ms 退场（AOSP RippleShader WebGL2 真移植）', s.ripple)
      + setting('audio', '实时合成音效', '振荡器与噪声，不加载音频文件', !Audio.muted)
      + '<div class="theme-source">取值出处：AOSP RippleShader.java / RippleAnimationSession.java · SystemUI RippleShader.kt · '
      + 'ColorScheme.kt L158-195 · QuantizerWsmeans.java · Score.java · Contrast.java foregroundTone · '
      + 'MDC-Android 1.14.0 MaterialButtonGroup.java / BaseSlider.java / mtrl_switch_thumb.xml · '
      + 'Compose M3 Expressive WavyProgressIndicator.kt · ThemePicker ColorOptionIconView.kt · '
      + 'androidx SpringSimulation.kt L62-68 / ExpressiveMotionTokens.kt L28-29。</div>'
      + '</div></div>';
  }

  /* ---------------- 各模态 ---------------- */
  function overlayHTML(game) {
    const m = game.modal;
    if (!m) return '';
    if (m === 'start') {
      const has = game.hasSave();
      return '<div class="panel start"><div class="brand"><div class="sub">ORBITAL DRIFT · 无限星域</div>'
        + '<h1>星墟 · 轨道航志</h1><p>冷调星域与遗迹之间，你装的不是技能，是<b>规则本身</b>。</p></div>'
        + '<div class="rules">'
        + '<div>① 每个框是一句可点击的规则：<i>当 [条件] 时，触发 [效果] N 次。</i></div>'
        + '<div>② 部件唯一：选中已占用的部件会与那个框<b>互换</b>；编排时世界完全暂停。</div>'
        + '<div>③ 品质同时改变强度、阈值、段数与成本；高档条件配高档效果会共振放大。</div>'
        + '<div>④ 框满时的新框奖励自动转成最高品质效果部件；⑤ 难度与掉落随时间连续演化。</div>'
        + '<div>⑥ 无边界确定性星域，全程序化画面与实时合成音效，零外部素材。</div>'
        + '</div><div class="help">键盘：WASD / 方向键移动 · 空格 冲刺（无敌帧）· E 编排 · M 静音<br>'
        + '触屏：左侧摇杆移动 · 右侧「冲刺」「编排」按钮 · 自动瞄准射击</div>'
        + '<div class="actions"><button class="btn primary" data-act="start"><span class="m3-label">开始新的一局</span></button>'
        + (has ? '<button class="btn" data-act="continue"><span class="m3-label">继续上一局（自动存档）</span></button>' : '')
        + '<button class="btn ghost" data-act="mute"><span class="m3-label">' + (Audio.muted ? '开启音效' : '静音') + '</span></button></div>'
        + '<div class="bestline">本地最佳记录：<b>' + game.best + '</b></div></div>';
    }
    if (m === 'assemble') {
      return '<div class="panel wide"><div class="ph"><h2>规则编排 · MD3E 主题</h2>'
        + '<div class="tabs m3-group connected" data-widget="group">'
        + '<button data-act="tab" data-tab="assemble" class="' + (tab==='assemble'?'on':'') + '"><span class="m3-label">航律框</span></button>'
        + '<button data-act="tab" data-tab="shop" class="' + (tab==='shop'?'on':'') + '"><span class="m3-label">补给站</span></button>'
        + '<button data-act="tab" data-tab="theme" class="' + (tab==='theme'?'on':'') + '"><span class="m3-label">主题编排</span></button></div>'
        + '<button class="btn primary" data-act="close">回到星域 ▸</button></div>'
        + (tab === 'assemble' ? assembleHTML(game) : tab === 'shop' ? shopHTML(game) : themeHTML())
        + '</div>';
    }
    if (m === 'reward') {
      return '<div class="panel"><div class="brand"><div class="sub">遗物匣 · ' + esc(game.rewardReason) + '</div>'
        + '<h2>三选一 · 奖励永不作废</h2><p>任何一次获取都有实际收益；框满时自动转化并告知。</p></div>'
        + '<div class="rewards">' + game.rewardOptions.map((o, i) =>
          '<div class="rcard"><div class="rk">' + esc(o.kindLabel) + '</div>'
          + '<div class="rn" style="color:' + (o.color||'#cdefff') + '">' + esc(o.label) + '</div>'
          + '<div class="rd">' + esc(o.desc) + '</div>'
          + '<button class="btn primary" data-act="reward" data-i="' + i + '">领取</button></div>').join('')
        + '</div></div>';
    }
    if (m === 'over') {
      const sc = CFG.score(game.time, game.kills, game.bossDown);
      return '<div class="panel"><div class="brand"><div class="sub">星域记下了这一程</div>'
        + '<h1>总分 ' + sc + '</h1><p>' + (game.newBest ? '✦ 新的本地最佳记录' : '本地最佳 ' + game.best) + '</p></div>'
        + '<div class="scoreline"><div><span>生存 ' + fmt(game.time) + '</span><b>' + Math.floor(game.time*CFG.SCORE.time) + '</b></div>'
        + '<div><span>击杀 ' + game.kills + '</span><b>' + game.kills*CFG.SCORE.kill + '</b></div>'
        + '<div><span>星核 ' + game.bossDown + '</span><b>' + game.bossDown*CFG.SCORE.boss + '</b></div></div>'
        + '<div class="scoreline small"><div><span>到达坐标</span><b>' + Math.round(game.player.x) + ', ' + Math.round(game.player.y) + '</b></div>'
        + '<div><span>航律框</span><b>' + game.frames.length + ' / ' + CFG.MAX_FRAMES + '</b></div></div>'
        + '<div class="actions"><button class="btn primary" data-act="restart">再来一局</button>'
        + '<button class="btn ghost" data-act="mute">' + (Audio.muted?'开启音效':'静音') + '</button></div></div>';
    }
    return '';
  }

  let lastModal = null;
  function renderOverlay(game) {
    const ov = $('overlay');
    if (!ov) return;
    if (!game.modal) {
      ov.className = 'hidden'; ov.innerHTML = ''; lastModal = null;
      document.body.classList.remove('modal-open'); return;
    }
    /* 同一模态内的重绘（切 tab / 选槽 / 购买 / 刷新）不重播弹入动画，
       也不丢滚动位置；只有模态真正切换或首次打开才播放 emphasized 进入。 */
    const same = lastModal === game.modal;
    const prevScroll = ov.querySelector('.panel') ? ov.querySelector('.panel').scrollTop : 0;
    ov.className = same ? 'no-anim' : '';
    ov.innerHTML = overlayHTML(game);
    const panel = ov.querySelector('.panel');
    if (panel && same) {
      panel.scrollTop = prevScroll;
      /* 同模态重绘（切 tab / 选槽 / 购买 / 刷新）：只给内容层一次柔和淡入，
         panel 自身仍受 no-anim 约束不重播弹入，避免「整页又弹一次」也避免硬切。 */
      for (const child of panel.children) {
        child.classList.remove('m3e-content-in');
        void child.offsetWidth;
        child.classList.add('m3e-content-in');
      }
    }
    lastModal = game.modal;
    document.body.classList.add('modal-open');
    if (FW.Widgets) FW.Widgets.mount(ov);   // 按钮组挤压 / 滑块 / 开关 / 波形 / 预览球
  }

  function init(game) {
    /* ---------------- 部件拖拽：抓着词条直接丢到句子槽位 ----------------
       触控与鼠标统一 Pointer Events；未超过阈值仍是普通点击。 */
    let suppressClick = false;
    let drag = null;
    const DRAG_TH = 8;
    const slotAt = (x, y) => {
      const el = document.elementFromPoint(x, y);
      return el ? el.closest('.slot[data-frame][data-slot]') : null;
    };
    /* 拖拽中靠近滚动容器上下边缘时自动滚，让上方句子槽位进入视野 */
    function autoScroll() {
      if (!drag || !drag.active) { if (drag) drag.autoRaf = 0; return; }
      const sc = drag.scroller;
      if (sc && sc.scrollHeight > sc.clientHeight + 1) {
        const r = sc.getBoundingClientRect(), EDGE = 76, y = drag.lastY;
        if (y < r.top + EDGE) sc.scrollTop -= Math.min(20, (r.top + EDGE - y) * 0.4);
        else if (y > r.bottom - EDGE) sc.scrollTop += Math.min(20, (y - (r.bottom - EDGE)) * 0.4);
      }
      drag.autoRaf = requestAnimationFrame(autoScroll);
    }
    const dragCleanup = () => {
      if (!drag) return;
      if (drag.autoRaf) cancelAnimationFrame(drag.autoRaf);
      if (drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
      if (drag.src) drag.src.classList.remove('is-dragging');
      document.querySelectorAll('.slot.drag-target').forEach(s => s.classList.remove('drag-target'));
      document.body.classList.remove('dragging-part');
      drag = null;
    };
    document.addEventListener('pointerdown', e => {
      if (e.button !== undefined && e.button !== 0) return;
      const grip = e.target.closest('.chip-grip');
      const chip = grip ? grip.closest('.chip[data-uid]') : e.target.closest('.chip[data-uid]');
      const slot = e.target.closest('.slot[data-frame][data-slot]');
      let uid = null, src = null, label = '';
      if (chip) {
        uid = chip.dataset.uid; src = chip;
        label = (chip.querySelector('.cn') || chip).textContent.trim();
      } else if (slot) {
        const f = game.frames[+slot.dataset.frame];
        uid = f ? f[slot.dataset.slot] : null;
        if (uid) { src = slot; label = slot.textContent.trim(); }
      }
      if (!uid || !src || !$('overlay')) return;
      drag = { uid, src, label, x0:e.clientX, y0:e.clientY, pid:e.pointerId,
               fromGrip:!!grip, lastY:e.clientY, autoRaf:0,
               scroller:(src.closest('.panel') || document.scrollingElement),
               active:false, ghost:null, target:null };
    }, { passive:true });
    document.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.pid) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      drag.lastY = e.clientY;
      if (!drag.active) {
        if (Math.sqrt(dx*dx + dy*dy) < (drag.fromGrip ? 3 : DRAG_TH)) return;
        drag.active = true;
        drag.src.classList.add('is-dragging');
        document.body.classList.add('dragging-part');
        const g = document.createElement('div');
        g.className = 'part-drag-ghost';
        g.textContent = drag.label || '部件';
        document.body.appendChild(g);
        drag.ghost = g;
        try { drag.src.setPointerCapture(e.pointerId); } catch (err) {}
        drag.autoRaf = requestAnimationFrame(autoScroll);
      }
      if (e.cancelable) e.preventDefault();
      if (drag.ghost) {
        drag.ghost.style.left = (e.clientX - drag.ghost.offsetWidth / 2) + 'px';
        drag.ghost.style.top = (e.clientY - drag.ghost.offsetHeight / 2) + 'px';
      }
      document.querySelectorAll('.slot.drag-target').forEach(s => s.classList.remove('drag-target'));
      const s = slotAt(e.clientX, e.clientY);
      if (s) s.classList.add('drag-target');
      drag.target = s;
    }, { passive:false });
    document.addEventListener('pointerup', e => {
      if (!drag || e.pointerId !== drag.pid) return;
      const wasActive = drag.active, uid = drag.uid;
      const s = wasActive ? (slotAt(e.clientX, e.clientY) || drag.target) : null;
      dragCleanup();
      if (!wasActive) return;                 // 纯点击，交回原 click 链路
      suppressClick = true;                  // 抑制紧随的 click，避免二次装配
      setTimeout(() => { suppressClick = false; }, 0);
      if (!s) return;
      const f = game.frames[+s.dataset.frame];
      if (!f) return;
      const r = Data.assign(game.frames, f, s.dataset.slot, uid, game.inv);
      if (r.ok) {
        toast(r.swapped ? '已与 框#' + (r.withFrame.id + 1) + ' 互换部件'
                        : '已装入 框#' + (f.id + 1), r.swapped ? 'swap' : 'ok');
        renderOverlay(game); hud(game, true);
      } else toast(r.reason || '无法编排');
    });
    document.addEventListener('pointercancel', dragCleanup);

    document.addEventListener('click', e => {
      if (suppressClick) return;
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      Audio.unlock();
      switch (act) {
        case 'start': case 'restart': Audio.play('ui'); game.newGame(); break;
        case 'continue': Audio.play('ui'); game.resumeSave(); break;
        case 'mute': Audio.setMuted(!Audio.muted); Audio.play('ui'); renderOverlay(game); break;
        case 'close': Audio.play('ui'); game.closeModal(); break;
        case 'tab': tab = el.dataset.tab; Audio.play('ui'); renderOverlay(game); break;
        case 'sel-slot': sel.slot = el.dataset.slot; Audio.play('ui'); renderOverlay(game); break;
        case 'slot': {
          sel.frame = +el.dataset.frame; sel.slot = el.dataset.slot; tab = 'assemble';
          Audio.play('ui'); renderOverlay(game); break;
        }
        case 'equip': {
          const f = game.frames[sel.frame];
          if (!f) break;
          const r = Data.assign(game.frames, f, sel.slot, el.dataset.uid, game.inv);
          if (r.ok) {
            if (r.swapped) {
              toast('已与 框#' + (r.withFrame.id+1) + ' 交换部件', 'swap');
              pushLog('框#' + (f.id+1) + ' ⇄ 框#' + (r.withFrame.id+1) + ' 互换；阈值与段数已重算', 'swap');
            } else {
              toast('已装入 框#' + (f.id+1), 'ok');
              pushLog('框#' + (f.id+1) + ' 换装 ' + Data.label(Data.byUid(game.inv, el.dataset.uid)) + '，规则已重算', 'ok');
            }
          } else toast(r.reason || '无法编排');
          renderOverlay(game); hud(game, true);
          break;
        }
        case 'buy': game.buy(+el.dataset.i); renderOverlay(game); hud(game, true); break;
        case 'refresh': game.refreshShop(); renderOverlay(game); hud(game, true); break;
        case 'reward': game.pickReward(+el.dataset.i); break;
        case 'seed': FW.Theme.set({ seed: el.dataset.seed }, true); break;
        case 'style': FW.Theme.set({ style: el.dataset.style }, true); break;
        case 'rotate': {
          const deg = +el.dataset.deg;
          if (deg === 0) FW.Theme.set({ hueShift: 0 }, true);
          else FW.Theme.rotateHue(deg);
          break;
        }
      }
    });
    // MD3E 组件几何的自定义事件（滑块拖动手感不被整体重建打断）
    document.addEventListener('m3input', e => {
      const el = e.target.closest('[data-widget="slider"]');
      if (!el || el.dataset.bind !== 'hue') return;
      FW.Theme.setHueShift(+e.detail.value);
      const ov = $('overlay');
      ov.querySelectorAll('[data-widget="ball"]').forEach(b => { b.dataset.seed = FW.Theme.seedHex; });
      FW.Widgets.refreshBalls(ov);
      const meta = $('ballMeta');
      if (meta) {
        const h = FW.HCT.Hct.fromInt(FW.HCT.argbFromHex(FW.Theme.seedHex));
        meta.innerHTML = '<b>' + esc(FW.Theme.seedHex) + '</b><br>H ' + h.hue.toFixed(0) + '° · C '
          + h.chroma.toFixed(0) + ' · T ' + h.tone.toFixed(0) + '<br>四象限取自 ColorOptionIconView.kt';
      }
      const cm = $('contrastMetrics');
      if (cm) cm.innerHTML = 'WCAG 2.1 AA 自动校准 · <b>' + esc(FW.Theme.contrastText()) + '</b>';
    });
    document.addEventListener('m3change', e => {
      const el = e.target.closest('[data-widget="switch"]');
      if (!el) return;
      const key = el.dataset.key, v = !!e.detail.checked;
      if (key === 'audio') { Audio.setMuted(!v); renderOverlay(game); }
      else FW.Theme.set({ [key]: v }, true);
    });
    const press = (el, fn) => el.addEventListener('pointerdown', e => { e.preventDefault(); fn(); });
    press($('btnAsm'), () => {
      Audio.unlock();
      if (!game.over && (game.modal === null || game.modal === 'assemble')) game.openModal('assemble');
    });
    press($('btnDash'), () => { Audio.unlock(); FW.Ent.doDash(game); });
  }

  FW.UI = {
    init, hud, toast, pushLog, renderOverlay, fmt,
    get selected() { return sel; },
    setTab(t) { tab = t; },
    reset() { sel = { frame:0, slot:'c' }; tab = 'assemble'; logs.length = 0; },
  };
})();
