/* main.js —— 输入层与启动入口。键盘 + 触屏虚拟摇杆；reduced-motion 只收敛粒子与闪光。 */
(function () {
  const FW = (window.FW = window.FW || {});
  const Input = { moveX: 0, moveY: 0, keys: {}, joy: { active:false, id:null, dx:0, dy:0 } };
  FW.Input = Input;

  function keysToMove() {
    if (Input.joy.active) return;
    const k = Input.keys;
    let x = 0, y = 0;
    if (k.a || k.arrowleft)  x -= 1;
    if (k.d || k.arrowright) x += 1;
    if (k.w || k.arrowup)    y -= 1;
    if (k.s || k.arrowdown)  y += 1;
    Input.moveX = x; Input.moveY = y;
  }

  function bindKeys() {
    window.addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if ([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k)) e.preventDefault();
      if (Input.keys[k]) return;
      Input.keys[k] = true;
      keysToMove();
      const G = FW.Game;
      if (k === 'e') {
        FW.Audio.unlock();
        if (!G.over && (G.modal === null || G.modal === 'assemble')) G.openModal('assemble');
      } else if (k === ' ' || k === 'shift') {
        if (!G.modal && !G.over) { FW.Audio.unlock(); FW.Ent.doDash(G); }
      } else if (k === 'm') {
        FW.Audio.setMuted(!FW.Audio.muted);
        FW.UI.renderOverlay(G);
      } else if (k === 'r' && G.over) {
        G.newGame();
      } else if (k === 'escape' && G.modal === 'assemble') {
        G.closeModal();
      }
    });
    window.addEventListener('keyup', e => {
      Input.keys[e.key.toLowerCase()] = false;
      keysToMove();
    });
    window.addEventListener('blur', () => {
      Input.keys = {}; Input.joy.active = false;
      Input.moveX = 0; Input.moveY = 0;
      const knob = document.getElementById('stickKnob');
      if (knob) knob.style.transform = 'translate(-50%,-50%)';
    });
  }

  function bindTouch() {
    const zone = document.getElementById('stick');
    const knob = document.getElementById('stickKnob');
    if (!zone || !knob) return;
    const R = 52;
    function center() {
      const r = zone.getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2 };
    }
    function move(e) {
      const c = center();
      let dx = e.clientX - c.x, dy = e.clientY - c.y;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      Input.joy.dx = dx / R; Input.joy.dy = dy / R;
      Input.moveX = Input.joy.dx; Input.moveY = Input.joy.dy;
    }
    zone.addEventListener('pointerdown', e => {
      e.preventDefault();
      FW.Audio.unlock();
      Input.joy.active = true; Input.joy.id = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      move(e);
    });
    zone.addEventListener('pointermove', e => {
      if (!Input.joy.active || e.pointerId !== Input.joy.id) return;
      e.preventDefault(); move(e);
    });
    function end(e) {
      if (e.pointerId !== Input.joy.id) return;
      Input.joy.active = false; Input.joy.id = null;
      Input.joy.dx = 0; Input.joy.dy = 0;
      Input.moveX = 0; Input.moveY = 0;
      knob.style.transform = 'translate(-50%,-50%)';
      keysToMove();
    }
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    // 双指在 canvas 上快速下滑也可触发冲刺（触屏补充手势）
    let lastTap = 0;
    const cv = document.getElementById('game');
    cv.addEventListener('pointerdown', e => {
      const now = performance.now();
      if (now - lastTap < 280) { FW.Ent.doDash(FW.Game); lastTap = 0; }
      else lastTap = now;
      void e;
    });
  }

  function bindMotion() {
    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const apply = () => {
      FW.reduced = !!(mq && mq.matches);
      document.body.classList.toggle('reduced', FW.reduced);
    };
    apply();
    if (mq) {
      if (mq.addEventListener) mq.addEventListener('change', apply);
      else if (mq.addListener) mq.addListener(apply);
    }
  }

  function boot() {
    FW.reduced = false;
    bindMotion();
    FW.Theme.init();               // Monet HCT → --md-sys-color 全套表面层级 → 画布色板
    bindKeys();
    bindTouch();
    window.addEventListener('resize', () => FW.Game.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => FW.Game.resize(), 180));
    FW.Widgets.mount(document);    // HUD 常驻的 Wavy 领主倒计时
    FW.Game.init();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
