/* settings.js —— 设置与个性化（新建，不是旧主题面板的补丁）
   四个分区：动态色彩 / 外观与动效 / 声音与触感 / 关于
   动态取色走库内 AOSP QuantizerWsmeans + Score（FW.HCT.extractWallpaperSeeds），
   所有状态以 FW.Theme.state 为单一真源，随 Theme.build() 一并落盘。
*/
(function () {
  const FW = (window.FW = window.FW || {});
  const root = document.getElementById('settingsRoot');
  const btn = document.getElementById('settingsBtn');
  if (!root || !btn) return;

  const KEY = 'frostwaste.m3e.settings.v1';
  let isOpen = false, prevModal = null, activeTab = 'color';
  let seedCandidates = [], buildTimer = 0, uiSoundAt = 0;
  let importText = '', pendingParsed = null, systemInfo = null;

  const T = () => FW.Theme;
  const st = () => (FW.Theme && FW.Theme.state) || {};

  /* ---------------- 状态默认值（兼容旧存档） ---------------- */
  function ensureDefaults() {
    const s = st();
    const d = {
      followSystem: false, contrast: 0, fontScale: 1, shapeScale: 1, motionScale: 1,
      sparkleDensity: 1.05, ripple: true, stretch: true, wallpaper: null,
      wallpaperBlur: 18, wallpaperDim: 0.72,
      audioVolume: 1, muted: false, vibrate: true, uiSound: true,
      reducedOverride: null, customHex: null, onlineFonts: true,
    };
    for (const k in d) if (s[k] === undefined) s[k] = d[k];
  }

  function uiBeep() {
    const s = st();
    if (s.uiSound === false || !FW.Audio) return;
    const now = performance.now();
    if (now - uiSoundAt < 140) return;
    uiSoundAt = now;
    try { FW.Audio.play('ui'); } catch (e) {}
  }

  /* ---------------- 即时写入（不等 HCT 重建） ---------------- */
  function writeInstant() {
    const s = st(), r = document.documentElement.style;
    r.setProperty('--m3e-font-scale', String(s.fontScale));
    r.setProperty('--m3e-shape-scale', String(s.shapeScale));
    r.setProperty('--m3e-motion-scale', String(s.motionScale));
    r.setProperty('--m3e-wallpaper-blur', s.wallpaperBlur + 'px');
    r.setProperty('--m3e-wallpaper-dim', String(s.wallpaperDim));
    if (FW.Audio) {
      if (FW.Audio.setVolume) FW.Audio.setVolume(s.audioVolume);
      FW.Audio.setMuted(!!s.muted);
    }
    if (s.reducedOverride !== null && s.reducedOverride !== undefined) {
      FW.reduced = !!s.reducedOverride;
      document.body.classList.toggle('reduced', FW.reduced);
    }
    document.body.classList.toggle('high-contrast', s.contrast >= 2);
    document.body.classList.toggle('medium-contrast', s.contrast === 1);
    if (FW.DynamicColor) {
      FW.DynamicColor.applyWallpaper(s.wallpaper, {
        blur: s.wallpaperBlur, dim: s.wallpaperDim,
      });
    }
  }

  function scheduleBuild() {
    clearTimeout(buildTimer);
    buildTimer = setTimeout(() => {
      try { if (T()) T().build(); } catch (e) { console.warn('[settings] build', e); }
      writeInstant();
    }, 90);
  }

  function commit(patch, opts) {
    ensureDefaults();
    Object.assign(st(), patch);
    /* 在线中文字体开关：即时装卸 CDN link，不重建主题、不重播动画 */
    if ('onlineFonts' in patch && FW.Fonts) FW.Fonts.setEnabled(patch.onlineFonts);
    writeInstant();
    if (!opts || opts.build !== false) scheduleBuild();
    uiBeep();
    // 即时刷新当前面板里受影响的值标签
    if (isOpen) syncLabels();
  }

  function syncLabels() {
    const s = st();
    root.querySelectorAll('[data-m3e-value]').forEach(el => {
      const k = el.dataset.m3eValue;
      const map = {
        contrast: ['标准', '中', '高'][s.contrast] || '标准',
        dark: s.followSystem ? '跟随系统' : (s.dark ? '深色' : '浅色'),
        style: (T() && T().STYLE_SHORT && T().STYLE_SHORT[s.style]) || s.style,
        seed: (T() && T().PRESETS && T().PRESETS[s.seed] && T().PRESETS[s.seed].label) || s.seed,
        customHex: s.customHex || '—',
      };
      if (map[k] !== undefined) el.textContent = map[k];
    });
  }

  /* ---------------- 控件片段 ---------------- */
  function sw(key, label, desc) {
    const on = st()[key] !== false && st()[key] !== 0 && st()[key] !== null;
    return '<div class="m3e-row"><div class="m3e-label"><b>' + label + '</b><small>' + desc + '</small></div>'
      + '<button class="m3-switch" type="button" data-m3e-switch="' + key + '" data-checked="' + (!!on) + '"></button></div>';
  }
  function sl(key, label, desc, min, max, step, unit) {
    return '<div class="m3e-row"><div class="m3e-label"><b>' + label + '</b><small>' + desc + '</small></div>'
      + '<div class="m3-slider-wrap" data-m3e-slider="' + key + '" data-label="' + label + '"'
      + ' data-min="' + min + '" data-max="' + max + '" data-step="' + step + '" data-unit="' + (unit || '') + '"'
      + ' data-value="' + st()[key] + '"></div></div>';
  }
  function seg(key, label, desc, items, current) {
    return '<div class="m3e-row"><div class="m3e-label"><b>' + label + '</b><small>' + desc + '</small></div>'
      + '<div class="seg-group" data-m3e-seg="' + key + '">'
      + items.map(it => '<button type="button" class="seg-btn" data-value="' + it.v + '"'
          + ' aria-selected="' + (String(current) === String(it.v) ? 'true' : 'false') + '">' + it.t + '</button>').join('')
      + '</div></div>';
  }

  /* ---------------- A17 三色拼盘（ColorOptionIconView 四象限，c0==c1 合并上半） ---------------- */
  function paletteTile(hex, cap, attrs, on, darkOverride) {
    const Tm = T();
    let q = ['#00838F', '#00838F', '#B1CBCF', '#B9C6EA'];
    try {
      const pv = Tm && Tm.preview ? Tm.preview(hex, st().style || 'tonal_spot', darkOverride) : null;
      if (pv && pv.active && pv.active.length === 4) q = pv.active;
    } catch (e) {}
    return '<button type="button" class="m3e-seed' + (on ? ' on' : '') + '" ' + attrs
      + ' style="--q0:' + q[0] + ';--q1:' + q[1] + ';--q2:' + q[2] + ';--q3:' + q[3] + '"'
      + ' title="' + cap + ' · A17 四象限预览"><i></i><i></i><i></i><i></i>'
      + '<span class="seed-cap">' + cap + '</span></button>';
  }

  /* ---------------- 分区 ---------------- */
  function colorTab() {
    const s = st(), Tm = T();
    const presets = Tm && Tm.PRESETS ? Object.keys(Tm.PRESETS) : [];
    const presetHTML = presets.map(k => {
      const p = Tm.PRESETS[k];
      const hex = (k === 'custom' || k === 'wild') ? (s.customHex || '#00838F') : (p.hex || '#00838F');
      return paletteTile(hex, p.label.slice(0, 4), 'data-preset="' + k + '"', s.seed === k);
    }).join('');
    const styleItems = (Tm && Tm.STYLE_SHORT ? Object.keys(Tm.STYLE_SHORT) : [])
      .map(k => ({ v: k, t: Tm.STYLE_SHORT[k] }));
    const seeds = seedCandidates.length
      ? seedCandidates.map((h, i) => paletteTile(h, 'S' + (i + 1),
          'data-seedhex="' + h + '"', false, s.dark)).join('')
      : '<span class="m3e-note">上传壁纸后，这里会列出量化打分得到的最多 5 枚候选种子；每枚都显示 A17 四象限派生预览</span>';
    const tones = (Tm && Tm.tokens && Tm.tokens.palettes && Tm.tokens.palettes.primary
      && Tm.tokens.palettes.primary.tones) || [];
    const swatches = tones.map(o => '<i style="background:' + o.hex + '" title="tone ' + o.tone + '"></i>').join('');
    const srcLabel = systemInfo ? systemInfo.label : '未探测 · 点击「读取系统主题」';
    const srcSdk = systemInfo && systemInfo.sdkInt ? ' · API ' + systemInfo.sdkInt : '';
    return ''
      + '<div class="m3e-card" data-coord="' + (FW.Identity ? FW.Identity.sectorCode(0, 1) : 'NGC 224 · 外缘') + '"><h3>壁纸与动态取色<span class="ledger-no">01 / 04</span></h3>'
      + '<p>上传壁纸后按 AOSP Monet 同款 <b>QuantizerWsmeans + Score</b> 量化打分取种，'
      + '再由 HCT 生成完整浅/深色板并应用到全界面与画布色板。壁纸同时作为界面背景。</p>'
      + '<label class="m3e-drop" for="m3eFile">'
      + '  <svg viewBox="0 0 24 24"><path d="M19 7v4H5V7H3v12h2v-4h14v4h2V7h-2zm-2 2H7V5h10v4zM9 17h6v-2H9v2z"/></svg>'
      + '  <b>点击选择 / 拖入壁纸</b><small>JPG · PNG · WebP，本地处理，不上传任何服务器</small></label>'
      + '<input id="m3eFile" class="m3e-file" type="file" accept="image/*">'
      + '<div class="m3e-preview" id="m3ePreview"></div>'
      + '<div class="actions" style="margin-top:12px">'
      + '  <button class="btn ghost small" type="button" data-action="game-seed">从当前画面取色</button>'
      + '  <button class="btn ghost small" type="button" data-action="clear-wallpaper">清除壁纸与取色</button></div>'
      + '<div class="m3e-seeds">' + seeds + '</div>'
      + '<div class="m3e-source"><i class="pulse-dot"></i><span>系统动态色：<b>' + srcLabel + srcSdk + '</b></span>'
      + '<button class="btn ghost small" type="button" data-action="apply-system">读取系统主题</button></div>'
      + '<div class="coord-foot">QUANTIZER · WSMEANS + SCORE / HCT</div>'
      + '<div class="m3e-note" style="margin-top:10px">当前种子：<b data-m3e-value="customHex">' + (s.customHex || '—') + '</b>'
      + ' · 取色源：<b data-m3e-value="seed">' + (Tm.PRESETS[s.seed] ? Tm.PRESETS[s.seed].label : s.seed) + '</b></div>'
      + '</div>'
      + '<div class="m3e-card" data-coord="STYLE · 04 VARIANTS"><h3>配色编排<span class="ledger-no">02 / 04</span></h3><p>种子预设、动态色风格与表面层级，均由 HCT 单一真源派生；默认青蓝整套角色同源派生，非单点换色。</p>'
      + '<div class="m3e-seeds" style="margin-bottom:10px">' + presetHTML + '</div>'
      + seg('style', '动态色风格', 'Tonal Spot / Spritz / Vibrant / Expressive 四种 CoreSpec', styleItems, s.style)
      + seg('dark', '明暗模式', '也可跟随系统 prefers-color-scheme', [
          { v: 'dark', t: '深色' }, { v: 'light', t: '浅色' }, { v: 'system', t: '跟随系统' }],
          s.followSystem ? 'system' : (s.dark ? 'dark' : 'light'))
      + seg('contrast', '对比度', '提高描边与状态层强度', [
          { v: '0', t: '标准' }, { v: '1', t: '中' }, { v: '2', t: '高' }], String(s.contrast))
      + sw('monochrome', '单色方案', '关闭彩度，仅保留中性 tonal palette')
      + sl('hueShift', '色相偏移', '对种子色做 HCT 色相旋转（度）', -180, 180, 5, '°')
      + '<div class="m3e-swatch-row">' + swatches + '</div>'
      + '<div class="m3e-note" style="margin-top:8px">对比度实测：' + (Tm.contrastText ? Tm.contrastText() : '—') + '</div>'
      + '</div>';
  }

  function lookTab() {
    const s = st();
    return '<div class="m3e-card" data-coord="SHAPE · SPRING"><h3>形状与排版 · Expressive<span class="ledger-no">03 / 04</span></h3>'
      + '<p>大圆角、容器形变与 spring 动效是 M3 Expressive 的核心；两档滑块可一路调到克制或张扬。</p>'
      + sl('fontScale', '界面字号', '全局 typescale 缩放', 0.82, 1.34, 0.02, '×')
      + sl('shapeScale', '形状幅度', '圆角倍率：1 = Expressive 默认', 0.45, 1.6, 0.05, '×')
      + sl('motionScale', '动效时长', '平滑 decelerate 时长倍率', 0.4, 1.7, 0.05, '×')
      + '<div class="m3e-note" style="margin-top:8px">字体 · <b>航志宋韵</b>：屏显臻宋标题 / 霞鹜文楷正文 / '
      + 'Google Sans Code 数字坐标（本地离线可用）。在线中文 CDN 不可达时自动回退系统宋楷。</div>'
      + sw('onlineFonts', '在线中文字体', '关闭后只用系统宋楷兜底，适合完全离线 / 弱网')
      + '</div>'
      + '<div class="m3e-card" data-coord="RIPPLE · 450/375/7000"><h3>涟漪与粒子<span class="ledger-no">04 / 04</span></h3>'
      + '<p>Framework RippleShader 真移植：450ms enter / 375ms exit / 7000ms noise、'
      + '三尺度连续亚像素粒子场、turbulence 三圆与 SDF 遮罩；无 WebGL2 时走 Canvas2D 细粒子降级。</p>'
      + sl('sparkleDensity', '金粉飘散密度', '连续粒子场密度（不再有方块量化档）', 0.35, 2.0, 0.05, '×')
      + sw('ripple', '启用涟漪', '关闭后仅保留状态层与形状形变')
      + sw('stretch', 'StretchEdge 越界回弹', '滚动容器 / 滑块越界用 AOSP 欠阻尼弹簧')
      + sw('reducedOverride', '强制减弱动效', '覆盖系统 prefers-reduced-motion')
      + '</div>'
      + '<div class="m3e-card" data-coord="WALLPAPER · FLAT"><h3>壁纸呈现<span class="ledger-no">05 / 04</span></h3>'
      + sl('wallpaperBlur', '背景模糊', '壁纸层高斯模糊半径', 0, 40, 1, 'px')
      + sl('wallpaperDim', '背景压暗', '壁纸之上表面色遮罩不透明度', 0.25, 0.95, 0.01, '')
      + '</div>';
  }

  function soundTab() {
    const s = st();
    return '<div class="m3e-card" data-coord="AUDIO · WEB OSC"><h3>声音<span class="ledger-no">06 / 04</span></h3>'
      + '<p>全部音效由 Web Audio 振荡器实时合成，零音频文件；主增益节点为音量单一真源。</p>'
      + sl('audioVolume', '主音量', '作用于合成器 master gain', 0, 1, 0.02, '')
      + sw('muted', '静音', '保留音量设置，仅暂时无声')
      + sw('uiSound', '界面音效', '切换设置项时的轻反馈音')
      + '</div>'
      + '<div class="m3e-card" data-coord="HAPTIC · 8MS"><h3>触感<span class="ledger-no">07 / 04</span></h3>'
      + sw('vibrate', '轻震动', '开关与按钮点按时的 8ms 触觉反馈（需设备支持）')
      + '<p class="m3e-note" style="margin-top:10px">Android 系统动态色（Monet）没有 Web 标准接口，'
      + 'WebView 无法读取 wallpaperColors；本项目改用「上传壁纸 / 游戏画面截图 + MCU 量化」'
      + '在本页内完成等价取色，深浅色仍可跟随系统。</p>'
      + '</div>';
  }

  function dataTab() {
    const sum = pendingParsed ? pendingParsed.summary : null;
    const fmtT = v => v == null ? '—' : (Math.floor(v / 60) + ':' + String(Math.floor(v % 60)).padStart(2, '0'));
    return '<div class="m3e-card" data-coord="ARCHIVE · FNV-1A"><h3>航志导出 / 导入<span class="ledger-no">09 / 04</span></h3>'
      + '<p>一份 .json 携带完整本机数据：航段进度（FNV-1a 校验信封）、最佳纪录、个性化设置与壁纸。'
      + '导入前先解码校验，任何一步失败零写入；确认后自动重载，让存档、主题与壁纸按同一份数据重建。</p>'
      + '<div class="m3e-data-grid"><div class="m3e-data-actions">'
      + '  <button class="btn ghost small" type="button" data-action="export-file">导出航志文件</button>'
      + '  <button class="btn ghost small" type="button" data-action="import-file">选择航志文件</button>'
      + '  <button class="btn ghost small" type="button" data-action="copy-text">复制为文本</button>'
      + '</div>'
      + '<input id="m3eImportFile" class="m3e-file" type="file" accept="application/json,.json,.txt">'
      + '<textarea id="m3eImportText" class="m3e-textarea" placeholder="也可把导出的 JSON 粘贴到这里，再点「解析文本」">'
      + escText(importText) + '</textarea>'
      + '<div class="m3e-data-actions">'
      + '  <button class="btn ghost small" type="button" data-action="parse-text">解析文本</button>'
      + '  <button class="btn ghost small" type="button" data-action="clear-text">清空</button>'
      + '</div>'
      + (sum ? '<div class="m3e-summary">待导入：<b>' + sum.kind + '</b>'
          + ' · 航时 <b>' + fmtT(sum.time) + '</b> · 清除 <b>' + (sum.kills ?? '—') + '</b>'
          + ' · 星尘 <b>' + (sum.crystals ?? '—') + '</b><br>'
          + '含进度 ' + (sum.hasGame ? '是' : '否') + ' · 含设置 ' + (sum.hasSettings ? '是' : '否')
          + ' · 含壁纸 ' + (sum.hasWallpaper ? '是' : '否')
          + (sum.exportedAt ? '<br>导出于 ' + escText(sum.exportedAt) : '') + '</div>'
          + '<button class="btn primary small" type="button" data-action="confirm-import">确认覆盖并重载</button>' : '')
      + '<div class="coord-foot">FILE · CLIPBOARD · WEBVIEW FALLBACK</div>'
      + '</div></div>';
  }
  function escText(v) {
    return String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
  }

  function aboutTab() {
    return '<div class="m3e-card" data-coord="BUILD · CI"><h3>关于这一版<span class="ledger-no">08 / 04</span></h3>'
      + '<p>全量 Vite 工程：单 module 入口，业务脚本与 CSS 由 Vite 打包，CI 构建 dist 并发布 Pages。'
      + '可视化层按 Material Design 3 Expressive 重写；动态色、涟漪、弹簧与控件几何取自 '
      + 'android-17.0.0_r1 / MDC-Android 1.14.0 / Material Color Utilities 真源码转译。</p>'
      + '<div class="m3e-row"><div class="m3e-label"><b>渲染通道</b><small id="m3eRippleMode">—</small></div>'
      + '<span class="m3e-value" data-action="probe">重新探测</span></div>'
      + '<div class="m3e-row"><div class="m3e-label"><b>个性化数据</b><small>与游戏存档完全隔离，清空不影响进度</small></div>'
      + '<button class="btn ghost small" type="button" data-action="reset">恢复默认</button></div>'
      + '</div>';
  }

  /* ---------------- 渲染 ---------------- */
  const TABS = [
    { k: 'color', t: '动态色彩', fn: colorTab },
    { k: 'look', t: '外观动效', fn: lookTab },
    { k: 'sound', t: '声音触感', fn: soundTab },
    { k: 'data',  t: '航志数据', fn: dataTab },
    { k: 'about', t: '关于', fn: aboutTab },
  ];
  let lastTab = null;
  /* 对话框外壳只在首次打开时创建一次；切页签 / 改设置只替换 body。
     MDC Dialog 的 emphasized 进入动画只在 mount 时播放，重绘整页会让它反复弹入。 */
  function render() {
    ensureDefaults();
    let shell = root.querySelector('.m3e-dialog');
    if (!shell) {
      root.innerHTML =
        '<div class="m3e-dialog" role="dialog" aria-modal="true" aria-label="设置与个性化">'
        + '<div class="m3e-head"><div class="m3e-title"><div class="m3e-eyebrow">MD3 Expressive · 轨道航志</div>'
        + '<h2>设置与个性化</h2></div>'
        + '<button class="m3e-icon-btn" type="button" data-action="close" aria-label="关闭">'
        + '<svg viewBox="0 0 24 24"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></button></div>'
        + '<div class="m3e-tabs" role="tablist">' + TABS.map(x =>
            '<button type="button" class="m3e-tab" role="tab" data-tab="' + x.k + '"'
            + ' aria-selected="false">' + x.t + '</button>').join('') + '</div>'
        + '<div class="m3e-body" data-m3e-stretch></div>'
        + '<div class="m3e-foot"><button class="btn ghost" type="button" data-action="close">完成</button></div>'
        + '</div>';
      shell = root.querySelector('.m3e-dialog');
    }
    const same = lastTab === activeTab;
    shell.querySelectorAll('[data-tab]').forEach(b =>
      b.setAttribute('aria-selected', String(b.dataset.tab === activeTab)));
    const body = shell.querySelector('.m3e-body');
    const keepScroll = same ? body.scrollTop : 0;
    body.innerHTML = (TABS.find(x => x.k === activeTab) || TABS[0]).fn();
    body.scrollTop = keepScroll;
    /* 切页签：内容淡入 200ms（只淡入 + 5px 微移，不缩放不旋转），
       取代 innerHTML 替换后的硬切；同页签改设置不重播，避免拖滑块一直闪。 */
    if (!same) {
      body.classList.remove('m3e-content-in');
      void body.offsetWidth;   // 强制回流，保证连续切页签也能重播
      body.classList.add('m3e-content-in');
    }
    lastTab = activeTab;
    if (FW.M3EControls) FW.M3EControls.mountAll(shell);
    syncLabels();
    const mode = document.getElementById('m3eRippleMode');
    if (mode && FW.Ripple) mode.textContent = 'RippleShader · ' + FW.Ripple.mode;
    updatePreview();
  }

  function updatePreview() {
    const box = document.getElementById('m3ePreview'); if (!box) return;
    const w = st().wallpaper;
    box.innerHTML = w
      ? '<img src="' + w + '" alt="壁纸预览"><div class="m3e-note">壁纸已应用 · 取色与背景同步生效</div>'
      : '<div class="m3e-note">未设置壁纸 · 当前使用内置种子色板</div>';
  }

  /* ---------------- 动态取色 ---------------- */
  async function handleImage(file) {
    if (!file || !FW.DynamicColor) return;
    try {
      const [url, seeds] = await Promise.all([
        FW.DynamicColor.makeWallpaper(file),
        FW.DynamicColor.seedsFrom(file),
      ]);
      seedCandidates = seeds.slice(0, 5);
      commit({ wallpaper: url, seed: 'custom', customHex: seeds[0] });
      render();
    } catch (e) {
      console.warn('[settings] 取色失败', e);
      if (FW.Game && FW.Game.toast) FW.Game.toast('图片解码失败，换一张试试');
    }
  }
  async function gameSeed() {
    if (!FW.DynamicColor) return;
    const seeds = await FW.DynamicColor.seedsFromGameCanvas();
    if (!seeds.length) { if (FW.Game) FW.Game.toast('当前画面不可用，先开始一局'); return; }
    seedCandidates = seeds.slice(0, 5);
    commit({ seed: 'custom', customHex: seeds[0] });
    render();
  }

  /* ---------------- 事件 ---------------- */
  root.addEventListener('m3e-change', e => {
    const k = e.detail.key, v = e.detail.value;
    const map = {
      style: { style: v }, contrast: { contrast: Number(v) },
      fontScale: { fontScale: Number(v) }, shapeScale: { shapeScale: Number(v) },
      motionScale: { motionScale: Number(v) }, sparkleDensity: { sparkleDensity: Number(v) },
      hueShift: { hueShift: Number(v) }, audioVolume: { audioVolume: Number(v) },
      wallpaperBlur: { wallpaperBlur: Number(v) }, wallpaperDim: { wallpaperDim: Number(v) },
      ripple: { ripple: !!v }, stretch: { stretch: !!v }, monochrome: { monochrome: !!v },
      muted: { muted: !!v }, vibrate: { vibrate: !!v }, uiSound: { uiSound: !!v },
      reducedOverride: { reducedOverride: !!v },
    };
    if (k === 'dark') {
      if (v === 'system') commit({ followSystem: true, dark: matchMedia('(prefers-color-scheme: dark)').matches });
      else commit({ followSystem: false, dark: v === 'dark' });
      return;
    }
    if (map[k]) commit(map[k]);
  });

  root.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { activeTab = tab.dataset.tab; render(); return; }
    const act = e.target.closest('[data-action]');
    if (act) {
      const a = act.dataset.action;
      if (a === 'close') { hide(); return; }
      if (a === 'reset') {
        const s = st();
        for (const k in s) delete s[k];
        seedCandidates = [];
        ensureDefaults();
        try { localStorage.removeItem((FW.CFG && FW.CFG.THEME && FW.CFG.THEME.KEY) || 'frostwaste.theme'); } catch (err) {}
        try { localStorage.removeItem(KEY); } catch (err) {}
        systemInfo = null;
        commit({ seed: 'teal', style: 'tonal_spot', dark: true, monochrome: false, hueShift: 0, customHex: null, wallpaper: null });
        render();
        return;
      }
      if (a === 'clear-wallpaper') {
        seedCandidates = [];
        commit({ wallpaper: null, seed: 'teal', customHex: null });
        render(); return;
      }
      if (a === 'game-seed') { gameSeed(); return; }
      if (a === 'probe') { render(); return; }
      if (a === 'apply-system') {
        (async () => {
          try {
            systemInfo = await FW.MonetBridge.applySystem();
            if (FW.Game && FW.Game.toast) FW.Game.toast('系统主题已读取 · ' + systemInfo.label);
            render();
          } catch (e) { if (FW.Game && FW.Game.toast) FW.Game.toast('读取失败，已保留当前配色'); }
        })();
        return;
      }
      if (a === 'export-file') {
        const S = FW.SaveTransfer;
        if (!S) return;
        const text = S.serialize(S.buildBundle());
        importText = text;
        S.download(text, S.fileName());
        if (FW.Game && FW.Game.toast) FW.Game.toast('航志已导出');
        render(); return;
      }
      if (a === 'import-file') {
        const f = root.querySelector('#m3eImportFile'); if (f) f.click(); return;
      }
      if (a === 'copy-text') {
        const S = FW.SaveTransfer; if (!S) return;
        importText = S.serialize(S.buildBundle());
        S.copyText(importText).then(ok => {
          if (FW.Game && FW.Game.toast) FW.Game.toast(ok ? '航志已复制，可粘贴保存' : '复制受限，请长按文本区手动复制');
          render();
        }); return;
      }
      if (a === 'parse-text') {
        const ta = root.querySelector('#m3eImportText');
        importText = ta ? ta.value : '';
        try { pendingParsed = FW.SaveTransfer.parse(importText); }
        catch (e) { pendingParsed = null; if (FW.Game && FW.Game.toast) FW.Game.toast(e.message); }
        render(); return;
      }
      if (a === 'clear-text') { importText = ''; pendingParsed = null; render(); return; }
      if (a === 'confirm-import') {
        if (!pendingParsed) return;
        FW.SaveTransfer.apply(pendingParsed).then(() => {
          if (FW.Game && FW.Game.toast) FW.Game.toast('导入完成 · 正在重建航志');
          setTimeout(() => { try { location.reload(); } catch (e) {} }, 420);
        }).catch(e => { if (FW.Game && FW.Game.toast) FW.Game.toast('导入失败：' + e.message); });
        return;
      }
    }
    const preset = e.target.closest('[data-preset]');
    if (preset) {
      const k = preset.dataset.preset;
      if (k === 'custom' && !st().customHex) { if (FW.Game) FW.Game.toast('先上传壁纸或从画面取色'); return; }
      commit({ seed: k });
      render(); return;
    }
    const seedBtn = e.target.closest('[data-seedhex]');
    if (seedBtn) { commit({ seed: 'custom', customHex: seedBtn.dataset.seedhex }); render(); }
  });

  root.addEventListener('change', e => {
    if (e.target && e.target.id === 'm3eFile' && e.target.files[0]) handleImage(e.target.files[0]);
    if (e.target && e.target.id === 'm3eImportFile' && e.target.files[0]) {
      const F = e.target.files[0];
      FW.SaveTransfer.readFileAsText(F).then(txt => {
        importText = txt;
        try { pendingParsed = FW.SaveTransfer.parse(txt); }
        catch (err) { pendingParsed = null; if (FW.Game && FW.Game.toast) FW.Game.toast(err.message); }
        render();
      }).catch(err => { if (FW.Game && FW.Game.toast) FW.Game.toast(err.message); });
    }
  });
  root.addEventListener('dragover', e => { const d = e.target.closest('.m3e-drop'); if (d) { e.preventDefault(); d.classList.add('dragover'); } });
  root.addEventListener('dragleave', e => { const d = e.target.closest('.m3e-drop'); if (d) d.classList.remove('dragover'); });
  root.addEventListener('drop', e => {
    const d = e.target.closest('.m3e-drop');
    if (!d) return;
    e.preventDefault(); d.classList.remove('dragover');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleImage(f);
  });

  btn.addEventListener('click', show);
  window.addEventListener('keydown', e => {
    if (!isOpen) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); hide(); }
  }, true);

  function show() {
    if (isOpen) return;
    isOpen = true;
    prevModal = FW.Game ? FW.Game.modal : null;
    if (FW.Game) { FW.Game.modal = 'settings'; FW.Game.paused = true; }
    root.classList.remove('hidden');
    ensureDefaults(); writeInstant();
    render();
  }
  function hide() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.add('hidden');
    root.innerHTML = '';
    lastTab = null;
    if (FW.Game) {
      FW.Game.modal = prevModal;
      FW.Game.paused = !!prevModal || !!FW.Game.over;
      if (FW.UI) { try { FW.UI.renderOverlay(FW.Game); } catch (e) {} }
    }
  }

  /* ---------------- 启动与系统跟随 ---------------- */
  function applyStartup() {
    ensureDefaults();
    const s = st();
    if (s.followSystem) s.dark = matchMedia('(prefers-color-scheme: dark)').matches;
    writeInstant();
    try { if (T()) T().build(); } catch (e) {}
    writeInstant();
    /* 只探测、不自动改色：安卓 11 及以下按四级降级链安静回退，绝不抛未处理拒绝 */
    if (FW.MonetBridge) {
      try { FW.MonetBridge.probeSystemColors().then(r => { systemInfo = r; }).catch(() => {}); } catch (e) {}
    }
  }
  function onBoot() { setTimeout(applyStartup, 0); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onBoot);
  else onBoot();

  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  if (mq) {
    const on = () => { if (st().followSystem) commit({ dark: mq.matches }); };
    if (mq.addEventListener) mq.addEventListener('change', on);
    else if (mq.addListener) mq.addListener(on);
  }

  FW.M3ESettings = { show, hide, render, commit, get isOpen() { return isOpen; } };
})();
