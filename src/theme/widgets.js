/* widgets.js —— MD3E 组件级几何移植（参照 AOSP Ripple Port 内部组件）。
   取值出处：MDC-Android 1.14.0 MaterialButtonGroup.java / m3_button_group_child_size_change.xml /
   BaseSlider.java / mtrl_switch_thumb.xml / Compose M3 Expressive WavyProgressIndicator.kt /
   ThemePicker ColorOptionIconView.kt。全部几何与弹簧常量见各段注释。
   近似声明：① 波形按 x 均匀取样近似官方弧长取段（官方亦标注线性比例修正，非逐点精确解）；
   ② 按钮组「文本布局宽保护」用 Web 端 label 实测宽近似 getTextLayoutWidth()；
   ③ 开关 thumb 为 button 直接子元素（track 是空壳，见 m3e.css 的 display:none）；
   ④ 圆角弹簧作用域为 Web 侧近似（源码弹簧挂于 MaterialShapeDrawable 内部）。 */
(function () {
  const FW = (window.FW = window.FW || {});
  const { Motion, Monet, HCT, Theme } = FW;
  const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
  const TAU = Math.PI * 2;
  const reduced = () => !!FW.reduced;

  /* ============ 1. MaterialButtonGroup：整排宽度守恒挤压 ============
     spacing 12dp · widthChange 15% · spring 1400/0.9（Standard）/ 800/0.6（Expressive）
     中间按钮向两侧扩张、首尾只向内侧半幅；邻钮让位受文本布局宽保护钳制。 */
  function mountGroup(el) {
    if (el._m3mounted) return;
    el._m3mounted = true;
    const btns = Array.from(el.children).filter(c => c.tagName === 'BUTTON');
    if (!btns.length) return;
    const cfg = el.dataset.spring === 'expressive'
      ? Motion.M3_SPRING_EXPRESSIVE_FAST : Motion.M3_SPRING_STANDARD_FAST;
    const measured = [], springs = [];
    for (const b of btns) {
      const label = b.querySelector('.m3-label') || b;
      const original = b.offsetWidth || b.getBoundingClientRect().width || 64;
      const textW = label.scrollWidth || 24;
      const pad = 24;
      measured.push({ original, allowedDec: Math.max(0, original - textW - pad) });
      springs.push({ value:0, velocity:0, target:0 });
    }
    let dec = new Array(btns.length).fill(0);
    let pressed = -1, raf = null, last = 0;

    function write() {
      for (let i = 0; i < btns.length; i++) {
        const w = Math.max(24, Math.round(measured[i].original + springs[i].value - dec[i]));
        btns[i].style.width = w + 'px';
        btns[i].style.borderRadius = pressed === i ? '8px' : '';
      }
    }
    function tick(now) {
      const dt = Math.min(0.032, (now - (last || now)) / 1000); last = now;
      let active = false;
      for (const s of springs) if (Motion.stepSpring(s, dt, cfg, 0.02)) active = true;
      write();
      if (active || pressed >= 0) raf = requestAnimationFrame(tick);
      else { raf = null; last = 0; }
    }
    function start() { if (raf === null) { last = 0; raf = requestAnimationFrame(tick); } }

    /* 真源：MDC m3_button_group_child_size_change.xml 只有 state_pressed=true→15%
       与默认 0% 两档，布局在 measure 阶段就定好，press 只改变宽度、不重排。
       旧实现挂载时不写 width，首次按压才写 → 未点击/点击后布局不一致。
       这里在布局稳定后重测基准并写一次，之后 press 前后完全同构。 */
    requestAnimationFrame(() => {
      for (let i = 0; i < btns.length; i++) {
        const w = btns[i].getBoundingClientRect().width;
        if (w > 0) measured[i].original = w;
      }
      write();
    });

    function setPressed(i, on) {
      if (on) {
        pressed = i;
        const m = measured[i];
        const prev = i > 0 ? measured[i-1].allowedDec : 0;
        const next = i < measured.length-1 ? measured[i+1].allowedDec : 0;
        let inc = Math.min(0.15 * m.original, prev + next);
        if (i === 0 || i === measured.length-1) inc = Math.min(inc, Math.floor(inc / 2)); // 首尾有效上限减半
        springs[i].target = inc;
        dec = new Array(btns.length).fill(0);
        // 双邻各让位一半；首尾只向内侧让位
        const half = inc / 2;
        if (i > 0) dec[i-1] = (i === measured.length-1) ? inc : half;
        if (i < measured.length-1) dec[i+1] = (i === 0) ? inc : half;
      } else {
        if (pressed === i) pressed = -1;
        springs[i].target = 0;
        dec = new Array(btns.length).fill(0);
      }
      start();
    }
    btns.forEach((b, i) => {
      b.addEventListener('pointerdown', () => setPressed(i, true));
      for (const ev of ['pointerup','pointerleave','pointercancel','blur']) b.addEventListener(ev, () => setPressed(i, false));
    });
    el._m3destroy = () => { if (raf) cancelAnimationFrame(raf); btns.forEach(b => b.style.width = ''); };
  }

  /* ============ 2. AOSP Expressive Slider ============
     4dp 手柄 → 按下 2dp（THUMB_WIDTH_PRESSED_RATIO 0.5）· handle 44dp
     thumbTrackGapSize 6dp · stop indicator 4dp · 分段只画内部 tick。 */
  function mountSlider(el) {
    if (el._m3mounted) return;
    el._m3mounted = true;
    const min = +el.dataset.min || 0, max = +el.dataset.max || 100, step = +el.dataset.step || 1;
    let value = +el.dataset.value || 0;
    const fmt = el.dataset.format === 'deg' ? (v => Math.round(v) + '°')
      : el.dataset.format === 'pct' ? (v => Math.round(v) + '%')
      : (v => Math.round(v));
    el.innerHTML =
      '<div class="m3-slider-wrap">'
      + '<div class="m3-slider-inactive"></div>'
      + '<div class="m3-slider-active"></div>'
      + '<div class="m3-slider-ticks"></div>'
      + '<span class="m3-slider-stop"></span>'
      + '<div class="m3-slider-handle" tabindex="0" role="slider"></div>'
      + '<div class="m3-slider-label"></div></div>';
    const wrap = el.querySelector('.m3-slider-wrap');
    const inactive = el.querySelector('.m3-slider-inactive');
    const active = el.querySelector('.m3-slider-active');
    const ticks = el.querySelector('.m3-slider-ticks');
    const stop = el.querySelector('.m3-slider-stop');
    const handle = el.querySelector('.m3-slider-handle');
    const label = el.querySelector('.m3-slider-label');
    const REST = 4, PRESSED = 2, GAP = 6, STOP = 4;

    const ratio = () => max > min ? (value - min) / (max - min) : 0;
    function draw() {
      const W = wrap.clientWidth || 200, r = ratio(), pct = r * 100;
      const hw = el.dataset.pressed ? PRESSED : REST;
      const halfGap = hw * 0.5 + GAP;
      handle.style.width = hw + 'px';
      handle.style.left = pct + '%';
      active.style.width = 'calc(' + pct + '% - ' + halfGap + 'px)';
      inactive.style.left = 'calc(' + pct + '% + ' + halfGap + 'px)';
      inactive.style.width = 'calc(' + (100 - pct) + '% - ' + halfGap + 'px)';
      // 尾端 stop indicator：随头部逼近逐步收缩至消失
      const stopInset = 2, stopX = W - STOP / 2 - stopInset;
      const headX = r * W + REST;
      const size = Math.max(0, Math.min(STOP, stopX - headX + STOP / 2));
      stop.style.width = stop.style.height = size + 'px';
      stop.style.left = stopX + 'px';
      stop.style.opacity = size > 0.4 ? 1 : 0;
      label.textContent = fmt(value);
      label.style.left = pct + '%';
      label.style.opacity = el.dataset.pressed ? 1 : 0;
      // 分段 tick 只画内部步进，不含尾端
      const count = Math.round((max - min) / step);
      if (count > 1 && count <= 24 && !ticks._built) {
        ticks._built = true;
        for (let i = 1; i < count; i++) {
          const t = document.createElement('i');
          t.style.left = (i / count * 100) + '%';
          ticks.appendChild(t);
        }
      }
    }
    function setValue(v, emit) {
      const snapped = clamp(Math.round((v - min) / step) * step + min, min, max);
      if (snapped === value) return;
      value = snapped;
      el.dataset.value = value;
      draw();
      if (emit) el.dispatchEvent(new CustomEvent('m3input', { detail:{ value }, bubbles:true }));
    }
    function fromClientX(x) {
      const r = wrap.getBoundingClientRect();
      return min + clamp((x - r.left) / Math.max(1, r.width), 0, 1) * (max - min);
    }
    handle.addEventListener('pointerdown', e => {
      e.preventDefault(); FW.Audio.unlock();
      el.dataset.pressed = '1'; draw();
      handle.setPointerCapture(e.pointerId);
      setValue(fromClientX(e.clientX), true);
    });
    handle.addEventListener('pointermove', e => {
      if (el.dataset.pressed) setValue(fromClientX(e.clientX), true);
    });
    const up = () => { if (el.dataset.pressed) { delete el.dataset.pressed; draw(); } };
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
    handle.addEventListener('keydown', e => {
      const d = { ArrowLeft:-step, ArrowDown:-step, ArrowRight:step, ArrowUp:step,
                  Home:-(max-min), End:max-min, PageDown:-step*10, PageUp:step*10 }[e.key];
      if (d !== undefined) { e.preventDefault(); setValue(value + d, true); }
    });
    el._m3value = () => value;
    el._m3draw = draw;
    new ResizeObserver(() => draw()).observe(wrap);
    requestAnimationFrame(draw);
  }

  /* ============ 3. AOSP MaterialSwitch ============
     真源：MDC-Android 1.14.0 materialswitch/res/values/tokens.xml（track 52×32）、
     graphite-workshop-v3/src/components/md3/Md3Switch.tsx（默认 showUncheckedIcon=true）、
     src/aosp/SliderSpec.ts（UNSELECTED_HANDLE_WITH_ICON 24 / SELECTED 24 / PRESSED 28）。
     ★ 关闭态与开启态 thumb 恒 24dp（带 ✓/✕），只有按压 28dp；
       真源的 16dp 仅用于「显式不显示未选图标」的变体，本项目不启用，不得自造分支。
     travel 16→36（圆心，= offset 2/22 + 描边2 + 半径12）· 中线 26 · 死区 4px · 甩动 0.35px/ms
     松手弹簧 FastSpatial k=800 ζ=0.6（ExpressiveMotionTokens.kt L28-29）。 */
  /* 与 src/ui/m3e-controls.js 同源的 ✓/✕ thumbContent（A17 SettingsLib） */

  const SW_CHECK = '<svg class="ico-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';

  const SW_CROSS = '<svg class="ico-x" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.71 12 12.01 5.71 5.7 4.3 7.11l6.29 6.3-6.3 6.29 1.41 1.41 6.3-6.29 6.29 6.3 1.41-1.41-6.29-6.3 6.3-6.29z"/></svg>';

  function mountSwitch(el) {
    if (el._m3mounted) return;
    el._m3mounted = true;
    const TRACK_W = 52, TRACK_H = 32, LAYER = 40, OUTLINE = 2;
    /* .m3-switch 有 2px 描边；absolute 子的 top/left 相对 padding box（描边内侧），
       按 border box 直接写值会让 thumb 与 halo 整体偏右/偏下 2px。统一扣掉 OUTLINE。 */
    const MIN = TRACK_H / 2, MAX = TRACK_W - TRACK_H / 2, MID = (MIN + MAX) / 2;
    const DEAD = 4, FLING = 0.35;
    let checked = el.dataset.checked === 'true';
    let pressed = false, dragging = false, raf = null, last = 0;
    const spring = { value: checked ? MAX : MIN, velocity:0, target: checked ? MAX : MIN };
    el.setAttribute('role', 'switch');
    el.setAttribute('aria-checked', String(checked));
    /* 原实现把 thumb 嵌在 .m3-switch-track 里，而 m3e.css 把 track 设为 display:none
       → thumb 连带被隐藏，屏幕上只剩轨道。按同仓 m3e-controls.js 的原码把 thumb
       提为 button 直接子元素，track 保留为空壳。 */
    el.innerHTML = '<span class="m3-switch-track"></span>'
      + '<span class="m3-switch-state"></span>'
      + '<span class="m3-switch-thumb">' + SW_CHECK + SW_CROSS + '</span>';
    const thumb = el.querySelector('.m3-switch-thumb');

    function write() {
      /* 真源恒定：默认带 ✕ 图标 → 关闭/开启都是 24dp，不随 checked 变化 */
      const size = pressed ? 28 : 24;
      thumb.style.width = thumb.style.height = size + 'px';
      thumb.style.left = (spring.value - size / 2 - OUTLINE) + 'px';
      thumb.style.top = ((TRACK_H - size) / 2 - OUTLINE) + 'px';
      /* .m3-switch-thumb 的 transform 归 [data-m3e-switch] 专用；本实现走 left/top */
      thumb.style.transform = 'none';
      el.style.setProperty('--gw-state-x', (spring.value - LAYER / 2 - OUTLINE) + 'px');
      el.classList.toggle('is-checked', checked);
      el.classList.toggle('is-pressed', pressed);
      el.setAttribute('aria-checked', String(checked));
      void LAYER;
    }
    function tick(now) {
      const dt = Math.min(0.032, (now - (last || now)) / 1000); last = now;
      const active = Motion.stepSpring(spring, dt, Motion.M3_SPRING_EXPRESSIVE_FAST, 0.02);
      write();
      if (active) raf = requestAnimationFrame(tick); else { raf = null; last = 0; }
    }
    function start() { if (raf === null) { last = 0; raf = requestAnimationFrame(tick); } }
    function commit(v) {
      checked = v; spring.target = v ? MAX : MIN;
      start();
      el.dispatchEvent(new CustomEvent('m3change', { detail:{ checked:v }, bubbles:true }));
    }
    let d = null;
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); pressed = true; dragging = false;
      if (FW.Audio && FW.Audio.unlock) { try { FW.Audio.unlock(); } catch (err) {} }
      d = { x0:e.clientX, rest:spring.value, v:0, lastT:performance.now(), cur:spring.value };
      /* 合成事件 / 部分 WebView 下 setPointerCapture 会抛 InvalidPointerId；
         不包 try 会中断整个 handler，按压态 28px 与 write() 都写不进去。 */
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      write();
    });
    el.addEventListener('pointermove', e => {
      if (!d) return;
      const now = performance.now(), dt = Math.max(1, now - d.lastT);
      const dx = e.clientX - d.x0;
      if (!dragging && Math.abs(dx) > DEAD) dragging = true;
      if (dragging) {
        const raw = clamp(d.rest + dx, MIN, MAX);
        d.v = (raw - d.cur) / dt; d.cur = raw; d.lastT = now;
        spring.value = raw; spring.velocity = 0;
        write();
      }
    });
    const end = () => {
      if (!d) return;
      const projected = d.cur + (Math.abs(d.v) > FLING ? d.v * 80 : 0);
      commit(dragging ? projected >= MID : !checked);
      pressed = false; d = null; dragging = false; write();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); commit(!checked); }
    });
    el._m3set = v => { if (v !== checked) { checked = v; spring.value = spring.target = v ? MAX : MIN; write(); } };
    write();
  }

  /* ============ 4. Wavy LinearProgressIndicator（确定态） ============
     WaveHeight 10dp · ActiveThickness 4dp · CY 5 · GAP 4dp · StopSize 4dp
     λ=40dp · 二次贝塞尔锚点每 λ/2、控制点 ±6（峰值 ±3dp）
     振幅 500ms tween（增大 EasingStandard 0.2,0,0,1 / 减小 EmphasizedAccelerate 0.3,0,0.8,0.15）
     p≤0.10 或 ≥0.95 收敛为 0 · 相位 1 波长/秒 · prefer-reduced-motion 定格。 */
  const EASE_STD = Motion.createPathInterpolator(0.2, 0, 0, 1);
  const EASE_ACC = Motion.createPathInterpolator(0.3, 0, 0.8, 0.15);
  function mountWave(cv) {
    if (cv._m3mounted) return;
    cv._m3mounted = true;
    const WAVE_H = 10, STROKE = 4, CY = WAVE_H / 2, GAP = 4, STOP = 4, LAMBDA = 40;
    const CTRL = WAVE_H - STROKE; // 6 → 二次曲线峰值 ±3dp
    let p = clamp(+cv.dataset.progress || 0, 0, 1);
    let amp = reduced() ? targetAmp(p) : 0;
    let tween = null, offset = 0, last = 0;

    function targetAmp(v) { return (v <= 0.10 || v >= 0.95) ? 0 : 1; }
    function sampleWave(x, phase, amplitude) {
      // 近似：按 x 均匀取样二次贝塞尔（官方按弧长取段，标注线性比例修正）
      const u = ((x + phase) % LAMBDA + LAMBDA) % LAMBDA;
      const seg = Math.floor(u / (LAMBDA / 2));
      const t = (u - seg * (LAMBDA / 2)) / (LAMBDA / 2);
      const sign = seg % 2 === 0 ? 1 : -1;
      const y = (1-t)*(1-t)*CY + 2*(1-t)*t*(CY + sign*CTRL) + t*t*CY;
      return CY + (y - CY) * amplitude;
    }
    function draw() {
      if (!cv.isConnected) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = cv.clientWidth || 180, H = cv.clientHeight || WAVE_H;
      if (cv.width !== Math.round(W*dpr) || cv.height !== Math.round(H*dpr)) {
        cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr);
      }
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
      const th = FW.Theme.tokens;
      const waveColor = th ? th.primary : '#7FD4E8';
      const trackColor = th ? th.secondaryContainer : '#E3E0F9';
      const capW = STROKE / 2;
      const head = clamp(p * W, capW, W - capW);
      const tail = capW;
      const adjGap = p*W < capW ? 0 : Math.min(p*W - capW, GAP);
      const spacing = p*W >= capW ? adjGap + capW*2 : adjGap;
      const trackStart = Math.max(capW, head + spacing), trackEnd = W - capW;
      if (trackEnd > trackStart) {
        ctx.strokeStyle = trackColor; ctx.lineWidth = STROKE; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(trackStart, CY); ctx.lineTo(trackEnd, CY); ctx.stroke();
      }
      if (head > tail) {
        ctx.strokeStyle = waveColor; ctx.lineWidth = STROKE; ctx.lineCap = 'round';
        ctx.beginPath();
        const steps = Math.max(8, Math.ceil((head - tail) / 3));
        const phase = amp > 0 ? offset * LAMBDA : 0;
        for (let i = 0; i <= steps; i++) {
          const x = tail + (head - tail) * i / steps;
          const y = sampleWave(x, phase, amp);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // 停止点：随头部逼近逐步收缩至消失
      let stopSize = Math.min(STROKE, STOP);
      let stopX = W - stopSize - (stopSize === STROKE ? 0 : STROKE/4);
      if (stopX <= p*W + capW) { stopSize = Math.max(0, stopSize - (p*W + capW - stopX)); stopX = p*W + capW; }
      if (stopSize > 0) {
        ctx.fillStyle = trackColor;
        ctx.beginPath(); ctx.arc(stopX, CY, stopSize/2, 0, TAU); ctx.fill();
      }
    }
    function loop(now) {
      if (!cv.isConnected) return;
      const dt = last ? Math.min(100, now - last) : 16; last = now;
      if (!reduced()) {
        const target = targetAmp(p);
        if (target !== amp && !tween) tween = { from:amp, to:target, start:now, ease: target > amp ? EASE_STD : EASE_ACC };
        if (tween) {
          const k = clamp((now - tween.start) / 500, 0, 1);
          amp = tween.from + (tween.to - tween.from) * tween.ease(k);
          if (k >= 1) { amp = tween.to; tween = null; }
        }
        offset += dt / 1000; // 每秒 1 波长
      } else { amp = targetAmp(p); offset = 0; }
      draw();
      requestAnimationFrame(loop);
    }
    cv._m3set = v => { p = clamp(v, 0, 1); draw(); };
    draw(); requestAnimationFrame(loop);
  }

  /* ============ 5. ThemePicker 四象限预览球 ============
     ColorOptionIconView.kt：color3 [0°,90°] 右下 / color2 [90°,180°] 左下 /
     color0 [180°,270°] 左上 / color1 [270°,360°] 右上；color0==color1 合并上半圆。 */
  function drawBall(cv) {
    const style = cv.dataset.style || 'tonal_spot';
    const seed = cv.dataset.seed || FW.Theme.seedHex;
    const dark = cv.dataset.dark !== 'false';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth || 56, H = cv.clientHeight || 56;
    if (cv.width !== Math.round(W*dpr) || cv.height !== Math.round(H*dpr)) {
      cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
    let colors;
    try { colors = Monet.buildSchemePreviewColors(seed, style, dark).colors; }
    catch (e) { colors = ['#5A5892','#5A5892','#E3E0F9','#FFD8EA']; }
    const cx = W/2, cy = H/2, r = Math.min(W,H)/2 - 2;
    // Canvas 角度 0°=3点顺时针：color3 0-90 / color2 90-180 / color0 180-270 / color1 270-360
    const quad = [colors[3], colors[2], colors[0], colors[1]];
    for (let q = 0; q < 4; q++) {
      ctx.fillStyle = quad[q];
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, q * Math.PI/2, (q+1) * Math.PI/2);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = HCT.hexWithAlpha(FW.Theme.tokens ? FW.Theme.tokens.outline : '#777680', 0.6);
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx,cy,r,0,TAU); ctx.stroke();
  }

  /* ============ 挂载 / 卸载 ============ */
  function mount(root) {
    if (!root) return;
    root.querySelectorAll('[data-widget="group"]').forEach(mountGroup);
    root.querySelectorAll('[data-widget="slider"]').forEach(mountSlider);
    root.querySelectorAll('[data-widget="switch"]').forEach(mountSwitch);
    root.querySelectorAll('[data-widget="wave"]').forEach(mountWave);
    root.querySelectorAll('[data-widget="ball"]').forEach(drawBall);
  }
  function refreshBalls(root) {
    (root || document).querySelectorAll('[data-widget="ball"]').forEach(drawBall);
  }

  FW.Widgets = { mount, refreshBalls, drawBall, mountWave, mountGroup, mountSlider, mountSwitch };
  void Theme;
})();
