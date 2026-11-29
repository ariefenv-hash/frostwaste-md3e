/* m3e-controls.js —— MD3 Expressive 原生控件层（零框架）
   Switch 取 A17 SettingsLib 两态几何（24dp thumb / 28dp 按压 / ✓ 内容图标）；
   Slider 取 BaseSlider active track + handle + ticks + 越界 EdgeEffect；
   Segmented 取 MaterialButtonGroup；Stretch 取 AOSP EdgeEffect 欠阻尼弹簧。
   控件对外只发 m3e-change（bubbles），设置页统一收口。
*/
(function () {
  const FW = (window.FW = window.FW || {});
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function emit(el, value, key) {
    el.dispatchEvent(new CustomEvent('m3e-change', {
      bubbles: true, detail: { value: value, key: key || el.dataset.m3eKey || '' }
    }));
  }

  /* ---------------- Switch（A17 Expressive） ---------------- */
  function mountSwitch(el) {
    if (el.dataset.m3eMounted) return;
    el.dataset.m3eMounted = '1';
    el.classList.add('m3-switch');
    el.setAttribute('role', 'switch');
    el.type = 'button';
    const on = el.dataset.checked === 'true' || el.getAttribute('aria-checked') === 'true';
    el.setAttribute('aria-checked', String(on));
    el.classList.toggle('is-checked', on);
    el.innerHTML = '<span class="m3-switch-track"></span><span class="m3-switch-thumb">' + CHECK + '</span><span class="m3-switch-state"></span>';
    el.addEventListener('click', () => {
      const next = el.getAttribute('aria-checked') !== 'true';
      el.setAttribute('aria-checked', String(next));
      el.classList.toggle('is-checked', next);
      el.dataset.checked = String(next);
      if (navigator.vibrate && FW.Theme && FW.Theme.state && FW.Theme.state.vibrate !== false) navigator.vibrate(8);
      emit(el, next, el.dataset.m3eSwitch);
    });
  }

  /* ---------------- Slider（BaseSlider + 越界 EdgeEffect） ---------------- */
  function mountSlider(el) {
    if (el.dataset.m3eMounted) return;
    el.dataset.m3eMounted = '1';
    const min = Number(el.dataset.min ?? 0), max = Number(el.dataset.max ?? 100);
    const step = Number(el.dataset.step ?? 1), unit = el.dataset.unit || '';
    let value = clamp(Number(el.dataset.value ?? min), min, max);
    const label = el.dataset.label || '';
    el.innerHTML =
      '<div class="m3-slider-label"><span>' + label + '</span><b class="m3-slider-value"></b></div>' +
      '<div class="m3-slider" tabindex="0" role="slider">' +
        '<i class="m3-slider-inactive"></i><i class="m3-slider-active"></i>' +
        '<i class="m3-slider-handle"></i></div>' +
      '<div class="m3-slider-ticks"><span class="m3-slider-stop"></span><span class="m3-slider-stop"></span><span class="m3-slider-stop"></span></div>';
    const track = el.querySelector('.m3-slider');
    const active = el.querySelector('.m3-slider-active');
    const handle = el.querySelector('.m3-slider-handle');
    const out = el.querySelector('.m3-slider-value');

    function paint() {
      const p = (value - min) / (max - min || 1);
      active.style.width = (p * 100) + '%';
      handle.style.left = (p * 100) + '%';
      out.textContent = (Math.round(value * 100) / 100) + unit;
      el.dataset.value = String(value);
      track.setAttribute('aria-valuenow', String(value));
      track.setAttribute('aria-valuemin', String(min));
      track.setAttribute('aria-valuemax', String(max));
      track.setAttribute('aria-label', label);
    }
    function fromClientX(cx, raw) {
      const r = track.getBoundingClientRect();
      const p = clamp((cx - r.left) / (r.width || 1), 0, 1);
      const rawVal = min + p * (max - min);
      const snapped = Math.round(rawVal / step) * step;
      value = clamp(snapped, min, max);
      // 越界时给 AOSP EdgeEffect 拉伸（同 Md3Slider 的 over-range 视觉）
      const over = raw > r.right ? raw - r.right : (raw < r.left ? r.left - raw : 0);
      const stretch = over > 0 ? Math.min(18, over * 0.18) : 0;
      track.style.transform = stretch ? 'translateX(' + (raw > r.right ? stretch : -stretch) + 'px)' : '';
      paint();
    }
    let dragging = false;
    track.addEventListener('pointerdown', e => {
      dragging = true; track.classList.add('is-pressed');
      try { track.setPointerCapture(e.pointerId); } catch (err) {}
      fromClientX(e.clientX, e.clientX);
      e.preventDefault();
    });
    track.addEventListener('pointermove', e => { if (dragging) fromClientX(e.clientX, e.clientX); });
    const up = e => {
      if (!dragging) return;
      dragging = false; track.classList.remove('is-pressed');
      track.style.transform = '';
      try { track.releasePointerCapture(e.pointerId); } catch (err) {}
      emit(el, value, el.dataset.m3eSlider);
    };
    track.addEventListener('pointerup', up);
    track.addEventListener('pointercancel', up);
    track.addEventListener('keydown', e => {
      let d = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') d = step;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') d = -step;
      else if (e.key === 'Home') { value = min; d = 0; paint(); emit(el, value, el.dataset.m3eSlider); return; }
      else if (e.key === 'End') { value = max; d = 0; paint(); emit(el, value, el.dataset.m3eSlider); return; }
      else return;
      e.preventDefault(); value = clamp(value + d, min, max); paint(); emit(el, value, el.dataset.m3eSlider);
    });
    el.setValue = v => { value = clamp(Number(v), min, max); paint(); };
    paint();
  }

  /* ---------------- Segmented Button ---------------- */
  function mountSeg(el) {
    if (el.dataset.m3eMounted) return;
    el.dataset.m3eMounted = '1';
    el.setAttribute('role', 'tablist');
    const buttons = [...el.querySelectorAll('[data-value]')];
    buttons.forEach(b => {
      b.type = 'button'; b.classList.add('seg-btn'); b.setAttribute('role', 'tab');
      b.addEventListener('click', () => {
        buttons.forEach(x => x.setAttribute('aria-selected', String(x === b)));
        emit(el, b.dataset.value, el.dataset.m3eSeg);
      });
    });
  }

  /* ---------------- StretchEdge（AOSP 欠阻尼弹簧） ---------------- */
  function mountStretch(el) {
    if (el.dataset.m3eMounted) return;
    el.dataset.m3eMounted = '1';
    el.classList.add('m3e-stretch');
    let offset = 0, raf = 0, idle = 0;
    const set = v => { el.style.transform = Math.abs(v) < 0.2 ? '' : 'translateY(' + v.toFixed(2) + 'px)'; };
    function springBack() {
      cancelAnimationFrame(raf);
      const t0 = performance.now(), A = offset;
      const tick = now => {
        const t = (now - t0) / 1000;
        // ζ≈0.55，ω≈22 rad/s 的欠阻尼回弹，与 AOSP EdgeEffect 位移包络同形
        const v = A * Math.exp(-11 * t) * Math.cos(20 * t);
        offset = v; set(v);
        if (Math.abs(v) > 0.25 && t < 1.2) raf = requestAnimationFrame(tick);
        else { offset = 0; set(0); el.classList.remove('is-stretching'); }
      };
      raf = requestAnimationFrame(tick);
    }
    function nudge(delta) {
      if (!FW.Theme || !FW.Theme.state || FW.Theme.state.stretch === false) return;
      offset = clamp(offset + delta * 0.16, -56, 56);
      el.classList.add('is-stretching'); set(offset);
      clearTimeout(idle); idle = setTimeout(springBack, 110);
    }
    el.addEventListener('wheel', e => {
      const atTop = el.scrollTop <= 0, atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if ((atTop && e.deltaY < 0) || (atBottom && e.deltaY > 0)) nudge(-e.deltaY);
    }, { passive: true });
    let ty = null;
    el.addEventListener('touchstart', e => { ty = e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (ty === null) return;
      const y = e.touches[0].clientY, dy = y - ty;
      const atTop = el.scrollTop <= 0, atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if ((atTop && dy > 0) || (atBottom && dy < 0)) nudge(dy);
      ty = y;
    }, { passive: true });
    el.addEventListener('touchend', () => { ty = null; if (Math.abs(offset) > 0.5) springBack(); }, { passive: true });
  }

  function mountAll(root) {
    const r = root || document;
    r.querySelectorAll('[data-m3e-switch]').forEach(mountSwitch);
    r.querySelectorAll('[data-m3e-slider]').forEach(mountSlider);
    r.querySelectorAll('[data-m3e-seg]').forEach(mountSeg);
    r.querySelectorAll('[data-m3e-stretch]').forEach(mountStretch);
  }

  // overlay / dialog 动态重建后自动补挂
  const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType === 1 && (n.id === 'overlay' || n.classList?.contains('panel'))) mountAll(n);
    }
  }) : null;
  if (mo && document.body) mo.observe(document.body, { childList: true, subtree: true });

  FW.M3EControls = { mountAll, mountSwitch, mountSlider, mountSeg, mountStretch };
})();
