/* m3e-controls.js —— AOSP A17 控件层（零框架，原生 JS 逐值转译）
   真源：graphite-workshop-v3/src/components/md3/Md3Switch.tsx、Md3Slider.tsx
         与 src/aosp/SliderSpec.ts（其上游为 AOSP MaterialSwitch / SwitchTokens.kt
         / com.google.android.material.slider.BaseSlider.java / SliderTokens.kt）
   --------------------------------------------------------------------------
   SWITCH_SPEC = { TRACK_WIDTH 52, TRACK_HEIGHT 32, OUTLINE 2,
     UNSELECTED_HANDLE 16, UNSELECTED_HANDLE_WITH_ICON 24,
     SELECTED_HANDLE 24, PRESSED_HANDLE 28, STATE_LAYER 40 }
   SLIDER_SPEC = { HANDLE_HEIGHT 44, HANDLE_WIDTH_REST 4, HANDLE_WIDTH_PRESSED 2,
     THUMB_TRACK_GAP 6, TRACK_INSIDE_CORNER 2, STOP_INDICATOR 4,
     TRACK_HEIGHT_XSMALL 16, SMALL 24, MEDIUM 40 }
   全部尺寸、行程、图标、状态层与越界阻尼弹簧按真源，不用自绘圆点。
   ★ Md3Switch.tsx 默认 showUncheckedIcon=true → 关闭/开启 thumb 恒 24dp（带 ✓/✕），
     仅按压 28dp；16dp / OFF_PLAIN 是「显式关闭未选图标」的真源变体，本项目不启用。
*/
(function () {
  const FW = (window.FW = window.FW || {});
  /* 触摸/鼠标按压后浏览器可能给出 :focus-visible 亮色 outline（3px primary），
     在浅色/高亮主题下就是松手瞬间「白色一闪」。键盘 Tab/方向键导航仍保留焦点环。 */
  try {
    window.addEventListener('pointerdown', () => document.body.classList.add('using-pointer'), { passive:true, capture:true });
    window.addEventListener('keydown', e => {
      if (e.key === 'Tab' || e.key.startsWith('Arrow') || e.key === 'Enter' || e.key === ' ')
        document.body.classList.remove('using-pointer');
    }, true);
  } catch (err) {}
  /* SliderSpec.ts SWITCH_SPEC 逐值；H16/OFF_PLAIN 是无图标变体，保留但不启用 */
  const SPEC_SW = { TRACK_W:52, TRACK_H:32, OUTLINE:2, H16:16, H24:24, H28:28,
                    STATE:40, OFF_ICON:2, OFF_PLAIN:6, ON:22 };
  const SPEC_SL = { HANDLE_H:44, W_REST:4, W_PRESSED:2, GAP:6, INSIDE:2, STOP:4 };
  const CHECK = '<svg class="ico-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';
  const CROSS = '<svg class="ico-x" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.71 12 12.01 5.71 5.7 4.3 7.11l6.29 6.3-6.3 6.29 1.41 1.41 6.3-6.29 6.29 6.3 1.41-1.41-6.29-6.3 6.3-6.29z"/></svg>';
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  function emit(el,value,key){el.dispatchEvent(new CustomEvent('m3e-change',{bubbles:true,detail:{value,key:key||el.dataset.m3eKey||''}}));}
  function spring(){return FW.Motion && FW.Motion.spring ? FW.Motion.spring : null;}

  /* ---------------- Switch（A17 SettingsLib Expressive，带手柄 + ✓/✕ + 40dp 状态层） ---------------- */
  function paintSwitch(el){
    const on=el.getAttribute('aria-checked')==='true';
    const pressed=el.classList.contains('is-pressed');
    // Md3Switch.tsx: targetSize / targetOffsetX / centeredOffsetX（默认带 ✕，恒 24dp）
    const size=pressed?SPEC_SW.H28:SPEC_SW.H24;
    const offsetX=on?SPEC_SW.ON:SPEC_SW.OFF_ICON;
    const base=SPEC_SW.H24;
    const centered=offsetX-(size-base)*0.5;
    const stateX=centered+size*0.5-SPEC_SW.STATE*0.5;
    el.style.setProperty('--gw-thumb',size+'px');
    el.style.setProperty('--gw-thumb-x',centered+'px');
    el.style.setProperty('--gw-state-x',stateX+'px');
  }
  function mountSwitch(el){
    if(el.dataset.m3eMounted)return;
    el.dataset.m3eMounted='1';
    el.classList.add('m3-switch');el.setAttribute('role','switch');el.type='button';
    const on=el.dataset.checked==='true'||el.getAttribute('aria-checked')==='true';
    el.setAttribute('aria-checked',String(on));el.classList.toggle('is-checked',on);
    el.innerHTML='<span class="m3-switch-track"></span>'
      +'<span class="m3-switch-state"></span>'
      +'<span class="m3-switch-thumb">'+CHECK+CROSS+'</span>';
    paintSwitch(el);
    const down=()=>{el.classList.add('is-pressed');paintSwitch(el);};
    const up=()=>{el.classList.remove('is-pressed');paintSwitch(el);};
    el.addEventListener('pointerdown',down);
    el.addEventListener('pointerup',up);
    el.addEventListener('pointercancel',up);
    el.addEventListener('pointerleave',up);
    el.addEventListener('click',()=>{
      const next=el.getAttribute('aria-checked')!=='true';
      el.setAttribute('aria-checked',String(next));
      el.classList.toggle('is-checked',next);el.dataset.checked=String(next);
      up();paintSwitch(el);
      if(navigator.vibrate&&FW.Theme&&FW.Theme.state&&FW.Theme.state.vibrate!==false)navigator.vibrate(8);
      emit(el,next,el.dataset.m3eSwitch);
    });
  }

  /* ---------------- Slider（BaseSlider：44dp 竖手柄 + 6dp gap + 越界 EdgeEffect） ---------------- */
  function mountSlider(el){
    if(el.dataset.m3eMounted)return;
    el.dataset.m3eMounted='1';
    const min=Number(el.dataset.min??0),max=Number(el.dataset.max??100);
    const step=Number(el.dataset.step??1),unit=el.dataset.unit||'';
    let value=clamp(Number(el.dataset.value??min),min,max);
    const label=el.dataset.label||'';
    el.innerHTML=
      '<div class="m3-slider-label"><span>'+label+'</span><b class="m3-slider-value"></b></div>'+
      '<div class="m3-slider" tabindex="0" role="slider">'+
        '<i class="m3-slider-inactive"></i><i class="m3-slider-active"></i>'+
        '<i class="m3-slider-handle"></i></div>'+
      '<div class="m3-slider-ticks"><span class="m3-slider-stop"></span><span class="m3-slider-stop"></span><span class="m3-slider-stop"></span></div>';
    const track=el.querySelector('.m3-slider'),active=el.querySelector('.m3-slider-active');
    const handle=el.querySelector('.m3-slider-handle'),out=el.querySelector('.m3-slider-value');
    function paint(){
      const p=(value-min)/(max-min||1),W=track.clientWidth||280;
      const center=4+(W-8)*p;
      // Md3Slider.tsx: activeWidthCss = handleCenter - (gap + halfHandle)
      active.style.width=Math.max(0,center-SPEC_SL.GAP-SPEC_SL.W_REST*0.5)+'px';
      handle.style.left=center+'px';
      out.textContent=(Math.round(value*100)/100)+unit;
      el.dataset.value=String(value);
      track.setAttribute('aria-valuenow',String(value));
      track.setAttribute('aria-valuemin',String(min));track.setAttribute('aria-valuemax',String(max));
      track.setAttribute('aria-label',label);
    }
    /* AOSP EdgeEffect 欠阻尼回弹：ζ≈0.55，ω≈22 rad/s（与石墨工坊 Md3Slider 同源） */
    let stretch=0,raf=0;
    function tick(now){
      const t=(now-t0)/1000,v=A*Math.exp(-11*t)*Math.cos(20*t);
      stretch=v;track.style.setProperty('--gw-stretch',v.toFixed(2)+'px');
      track.classList.toggle('is-stretching',Math.abs(v)>0.25);
      if(Math.abs(v)>0.25&&t<1.2)raf=requestAnimationFrame(tick);
      else{stretch=0;track.style.setProperty('--gw-stretch','0px');track.classList.remove('is-stretching');}
    }
    let t0=0,A=0;
    function pullEdge(sign,over){
      if(FW.reduced||(FW.Theme&&FW.Theme.state&&FW.Theme.state.stretch===false))return;
      A=clamp(sign*Math.min(16,over*0.16),-18,18);
      if(!raf){t0=performance.now();raf=requestAnimationFrame(tick);}
    }
    function fromClientX(cx){
      const r=track.getBoundingClientRect();
      const raw=(cx-(r.left+4))/Math.max(1,r.width-8);
      const p=clamp(raw,0,1);
      const rawVal=min+p*(max-min);
      value=clamp(Math.round(rawVal/step)*step,min,max);
      if(raw<0)pullEdge(-1,-raw*(r.width||280));
      else if(raw>1)pullEdge(1,(raw-1)*(r.width||280));
      paint();
    }
    let dragging=false;
    track.addEventListener('pointerdown',e=>{
      dragging=true;track.classList.add('is-pressed');
      try{track.setPointerCapture(e.pointerId);}catch(err){}
      fromClientX(e.clientX);e.preventDefault();
      /* 涟漪由 theme.js 的全局 bindRipple 统一派发（RIPPLE_SEL 含 .m3-slider）。
         此处再 spawn 一次会叠加两个 session，release 时同时进入 exit → 松手白闪。 */
    });
    track.addEventListener('pointermove',e=>{if(dragging)fromClientX(e.clientX);});
    const up=e=>{
      if(!dragging)return;dragging=false;track.classList.remove('is-pressed');
      try{track.releasePointerCapture(e.pointerId);}catch(err){}
      emit(el,value,el.dataset.m3eSlider);
    };
    track.addEventListener('pointerup',up);track.addEventListener('pointercancel',up);
    track.addEventListener('keydown',e=>{
      let d=0;
      if(e.key==='ArrowRight'||e.key==='ArrowUp')d=step;
      else if(e.key==='ArrowLeft'||e.key==='ArrowDown')d=-step;
      else if(e.key==='Home'){value=min;d=0;paint();emit(el,value,el.dataset.m3eSlider);return;}
      else if(e.key==='End'){value=max;d=0;paint();emit(el,value,el.dataset.m3eSlider);return;}
      else return;
      e.preventDefault();value=clamp(value+d,min,max);paint();emit(el,value,el.dataset.m3eSlider);
    });
    el.setValue=v=>{value=clamp(Number(v),min,max);paint();};
    paint();
    if(typeof ResizeObserver!=='undefined')new ResizeObserver(paint).observe(track);
  }

  /* ---------------- Segmented Button（MaterialButtonGroup） ---------------- */
  function mountSeg(el){
    if(el.dataset.m3eMounted)return;el.dataset.m3eMounted='1';
    el.setAttribute('role','tablist');
    const buttons=[...el.querySelectorAll('[data-value]')];
    buttons.forEach(b=>{
      b.type='button';b.classList.add('seg-btn');b.setAttribute('role','tab');
      b.addEventListener('click',()=>{
        buttons.forEach(x=>x.setAttribute('aria-selected',String(x===b)));
        emit(el,b.dataset.value,el.dataset.m3eSeg);
      });
    });
  }

  /* ---------------- StretchEdge（页面/弹窗滚动，AOSP 欠阻尼弹簧） ---------------- */
  function mountStretch(el){
    if(el.dataset.m3eMounted)return;el.dataset.m3eMounted='1';
    el.classList.add('m3e-stretch');
    let offset=0,raf=0,idle=0;
    const set=v=>{el.style.transform=Math.abs(v)<0.2?'':'translateY('+v.toFixed(2)+'px)';};
    function springBack(){
      cancelAnimationFrame(raf);const t0=performance.now(),A0=offset;
      const tk=now=>{const t=(now-t0)/1000,v=A0*Math.exp(-11*t)*Math.cos(20*t);
        offset=v;set(v);
        if(Math.abs(v)>0.25&&t<1.2)raf=requestAnimationFrame(tk);
        else{offset=0;set(0);el.classList.remove('is-stretching');}};
      raf=requestAnimationFrame(tk);
    }
    function nudge(delta){
      if(!FW.Theme||!FW.Theme.state||FW.Theme.state.stretch===false)return;
      offset=clamp(offset+delta*0.16,-56,56);el.classList.add('is-stretching');set(offset);
      clearTimeout(idle);idle=setTimeout(springBack,110);
    }
    el.addEventListener('wheel',e=>{
      const atTop=el.scrollTop<=0,atBottom=el.scrollTop+el.clientHeight>=el.scrollHeight-1;
      if((atTop&&e.deltaY<0)||(atBottom&&e.deltaY>0))nudge(-e.deltaY);
    },{passive:true});
    let ty=null;
    el.addEventListener('touchstart',e=>{ty=e.touches[0].clientY;},{passive:true});
    el.addEventListener('touchmove',e=>{
      if(ty===null)return;const y=e.touches[0].clientY,dy=y-ty;
      const atTop=el.scrollTop<=0,atBottom=el.scrollTop+el.clientHeight>=el.scrollHeight-1;
      if((atTop&&dy>0)||(atBottom&&dy<0))nudge(dy);ty=y;
    },{passive:true});
    el.addEventListener('touchend',()=>{ty=null;if(Math.abs(offset)>0.5)springBack();},{passive:true});
  }

  function mountAll(root){
    const r=root||document;
    r.querySelectorAll('[data-m3e-switch]').forEach(mountSwitch);
    r.querySelectorAll('[data-m3e-slider]').forEach(mountSlider);
    r.querySelectorAll('[data-m3e-seg]').forEach(mountSeg);
    r.querySelectorAll('[data-m3e-stretch]').forEach(mountStretch);
  }
  const mo=typeof MutationObserver!=='undefined'?new MutationObserver(muts=>{
    for(const m of muts)for(const n of m.addedNodes){
      if(n.nodeType===1&&(n.id==='overlay'||n.classList?.contains('panel')))mountAll(n);
    }
  }):null;
  if(mo&&document.body)mo.observe(document.body,{childList:true,subtree:true});
  FW.M3EControls={mountAll,mountSwitch,mountSlider,mountSeg,mountStretch,SPEC_SW,SPEC_SL};
})();
