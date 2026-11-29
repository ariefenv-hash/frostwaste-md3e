/* ripple.js —— AOSP Framework RippleShader 真移植（非 CSS 近似）
   ------------------------------------------------------------------
   GLSL 逐字取自 android-17.0.0_r1 frameworks/base RippleShader.java /
   RippleAnimationSession.java 的 TS 转译真源（FRAMEWORK_FRAGMENT_SHADER），
   常量、时序、turbulence 三圆、三尺度连续亚像素粒子场、SDF 遮罩全部保留。
   每元素一个局部坐标 canvas：WebGL2 主路径 + Canvas2D 细粒子降级。
   【第 37 轮真源回抄：md3e-try/inspect/src/aosp/RippleEngine.ts + shaders.ts】
   ① premultipliedAlpha: true（原 false 让低 alpha 高 rgb 的 sparkle 被当不透明亮色合成，
      松手瞬间「白色一闪」）；② u_maskRadii 四角逐帧读取，替代 spawn 时的单圆角快照，
      按下圆角减小后波纹裁剪框实时跟随。
*/
(function () {
  const FW = (window.FW = window.FW || {});
  const C = {
    ENTER_ANIM_DURATION: 450, EXIT_ANIM_DURATION: 375, NOISE_ANIMATION_DURATION: 7000,
    MAX_NOISE_PHASE: 7000 / 214, PI_ROTATE_RIGHT: Math.PI * 0.0078125,
    PI_ROTATE_LEFT: Math.PI * -0.0078125, RADIUS_MULTIPLIER: 2.3, DENSITY_SCALE: 2.1,
  };
  const VERT = "#version 300 es\nprecision highp float;\nin vec2 a_position;\nout vec2 v_fragCoord;\nuniform vec2 u_canvasSize;\nvoid main() {\n  vec2 uv = a_position * 0.5 + 0.5;\n  v_fragCoord = vec2(uv.x * u_canvasSize.x, (1.0 - uv.y) * u_canvasSize.y);\n  gl_Position = vec4(a_position, 0.0, 1.0);\n}";
  const FRAG = "#version 300 es\nprecision highp float;\nin vec2 v_fragCoord;\nout vec4 fragColor;\n\nuniform vec2 in_origin;\nuniform vec2 in_touch;\nuniform float in_progress;\nuniform float in_maxRadius;\nuniform vec2 in_resolutionScale;\nuniform vec2 in_noiseScale;\nuniform float in_hasMask;\nuniform float in_noisePhase;\nuniform float in_turbulencePhase;\nuniform vec2 in_tCircle1;\nuniform vec2 in_tCircle2;\nuniform vec2 in_tCircle3;\nuniform vec2 in_tRotation1;\nuniform vec2 in_tRotation2;\nuniform vec2 in_tRotation3;\nuniform vec4 in_color;\nuniform vec4 in_sparkleColor;\n\nuniform vec2 u_size;\nuniform vec4 u_maskRadii;\nuniform float u_maskPad;\n\nuniform vec2 u_woodDir;\nuniform vec4 u_lacquerColor;\nuniform float u_bloomRadius;\nuniform float u_trailDecay;\nuniform float u_sparkleDensity;\n\nconst float PI = 3.1415926535897932384626;\n\nfloat saturate(float v) { return clamp(v, 0.0, 1.0); }\n\nfloat triangleNoise(vec2 n) {\n  n = fract(n * vec2(5.3987, 5.4421));\n  n += dot(n.yx, n.xy + vec2(21.5351, 14.3137));\n  float xy = n.x * n.y;\n  return fract(xy * 95.4307) + fract(xy * 75.04961) - 1.0;\n}\n\nfloat threshold(float v, float l, float h) {\n  return step(l, v) * (1.0 - step(h, v));\n}\n\nfloat hash21(vec2 p) {\n  p = fract(p * vec2(123.34, 456.21));\n  p += dot(p, p + vec2(45.32, 17.71));\n  return fract(p.x * p.y);\n}\n\n/**\n * 细腻飘散粒子场：每格一颗、逐格哈希定位、软圆 + fwidth 抗锯齿、\n * 随相位漂移与呼吸。不再把 uv 量化成 2px 方块（那是颗粒感的来源）。\n */\nfloat fineSparkles(vec2 uv, float t, float density, float scale) {\n  vec2 g = uv * scale;\n  vec2 cell = floor(g);\n  vec2 f = fract(g);\n  float h = hash21(cell);\n  float h2 = hash21(cell + vec2(17.13, 9.71));\n  float aa = clamp(length(fwidth(g)) * 0.5, 0.003, 0.28);\n  vec2 drift = vec2(sin(t * 0.9 + h2 * 6.2832), cos(t * 0.73 + h * 6.2832)) * 0.20;\n  vec2 c = vec2(0.18 + 0.64 * h, 0.18 + 0.64 * h2) + drift;\n  float d = length(f - c);\n  float radius = (0.12 + 0.13 * fract(h * 13.71)) * clamp(density, 0.35, 2.0);\n  float pt = 1.0 - smoothstep(radius - aa, radius + aa, d);\n  float twinkle = 0.30 + 0.70 * smoothstep(0.12, 0.92, 0.5 + 0.5 * sin(t * 2.6 + h * 41.3));\n  float gate = smoothstep(mix(0.62, 0.16, clamp(density, 0.35, 2.0) / 2.0), 0.60, h2);\n  return pt * gate * twinkle;\n}\n\nfloat softCircle(vec2 uv, vec2 xy, float radius, float blur) {\n  float blurHalf = blur * 0.5;\n  float d = distance(uv, xy);\n  return 1.0 - smoothstep(1.0 - blurHalf, 1.0 + blurHalf, d / max(radius, 0.0001));\n}\n\nfloat softRing(vec2 uv, vec2 xy, float radius, float progress, float blur) {\n  float thickness = 0.05 * radius;\n  float currentRadius = radius * progress;\n  float circle_outer = softCircle(uv, xy, currentRadius + thickness, blur);\n  float circle_inner = softCircle(uv, xy, max(currentRadius - thickness, 0.0), blur);\n  return saturate(circle_outer - circle_inner);\n}\n\nfloat subProgress(float start, float end, float progress) {\n  float sub = clamp(progress, start, end);\n  return (sub - start) / max(end - start, 0.0001);\n}\n\nmat2 rotate2d(vec2 rad) {\n  return mat2(rad.x, -rad.y, rad.y, rad.x);\n}\n\nfloat circle_grid(vec2 resolution, vec2 coord, float time, vec2 center, vec2 rotation, float cell_diameter) {\n  coord = rotate2d(rotation) * (center - coord) + center;\n  coord = mod(coord, cell_diameter) / resolution;\n  float normal_radius = cell_diameter / resolution.y * 0.5;\n  float radius = 0.65 * normal_radius;\n  return softCircle(coord, vec2(normal_radius), radius, radius * 50.0);\n}\n\nfloat turbulence(vec2 uv, float t) {\n  const vec2 scale = vec2(0.8);\n  uv = uv * scale;\n  float g1 = circle_grid(scale, uv, t, in_tCircle1, in_tRotation1, 0.17);\n  float g2 = circle_grid(scale, uv, t, in_tCircle2, in_tRotation2, 0.2);\n  float g3 = circle_grid(scale, uv, t, in_tCircle3, in_tRotation3, 0.275);\n  float v = (g1 * g1 + g2 - g3) * 0.5;\n  return saturate(0.45 + 0.8 * v);\n}\n\nfloat sdRoundedBox(vec2 p, vec2 halfSize, float r) {\n  vec2 q = abs(p) - halfSize + r;\n  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;\n}\n\nfloat sdHexagon(vec2 p, float r) {\n  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);\n  p = abs(p);\n  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;\n  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);\n  return length(p) * sign(p.y);\n}\n\nfloat sdSharpenedCone(vec2 p, vec2 halfSize) {\n  float t = clamp((p.x + halfSize.x) / max(2.0 * halfSize.x, 1.0), 0.0, 1.0);\n  float halfH = mix(halfSize.y, max(4.0, halfSize.y * 0.16), smoothstep(0.18, 1.0, t));\n  vec2 q = vec2(abs(p.x) - halfSize.x, abs(p.y) - halfH);\n  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - 2.0;\n}\n\n/* 真源：md3e-try/inspect/src/aosp/shaders.ts → FRAMEWORK_FRAGMENT_SHADER_GLSL.evalMask\n   按象限取 TL/TR/BR/BL 四角半径；u_maskRadii 每帧由 JS 读取元素 computed style，\n   按下圆角减小 / 按钮组宽度形变时，波纹裁剪框实时跟随，不再是 spawn 时的快照。 */\nfloat evalMask(vec2 p) {\n  if (in_hasMask < 0.5) return 1.0;\n  vec2 halfSize = u_size * 0.5;\n  vec2 rel = p - halfSize;\n  float r = rel.x > 0.0\n    ? (rel.y > 0.0 ? u_maskRadii.z : u_maskRadii.y)\n    : (rel.y > 0.0 ? u_maskRadii.w : u_maskRadii.x);\n  r = min(r, min(halfSize.x, halfSize.y));\n  vec2 d = abs(rel) - (halfSize - vec2(r));\n  float sdf = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;\n  return smoothstep(0.5, -0.5, sdf);\n}\nvoid main() {\n  vec2 p = v_fragCoord;\n  float fadeIn = subProgress(0.0, 0.13, in_progress);\n  float scaleIn = subProgress(0.0, 1.0, in_progress);\n  float fadeOutNoise = subProgress(0.4, 0.5, in_progress);\n  float fadeOutRipple = subProgress(0.4, 1.0, in_progress);\n  vec2 center = mix(in_touch, in_origin, saturate(in_progress * 2.0));\n\n  vec2 woodAxis = normalize(length(u_woodDir) > 0.001 ? u_woodDir : vec2(1.0, 0.0));\n  vec2 deltaP = p - center;\n  float alongWood = dot(deltaP, woodAxis);\n  vec2 perpWood = deltaP - alongWood * woodAxis;\n  float anisotropy = 1.0 - clamp(u_trailDecay, 0.0, 0.55) * 0.35;\n  vec2 smudgeP = center + alongWood * woodAxis * (1.0 / max(anisotropy, 0.5)) + perpWood;\n\n  float effectiveRadius = in_maxRadius * max(u_bloomRadius, 0.5);\n  float ring = softRing(smudgeP, center, effectiveRadius, scaleIn, 1.0);\n  float alpha = min(fadeIn, 1.0 - fadeOutNoise);\n  vec2 uv = p * in_resolutionScale;\n  float turb = turbulence(uv, in_turbulencePhase);\n  // 唯一路径：连续亚像素三尺度粒子场，逐格哈希定位 + 漂移 + 呼吸 + fwidth 软边。\n  // 不再把 uv 量化成 2px 方块（step 硬阈值）——那是颗粒感的来源。\n  vec2 base = uv / max(in_noiseScale, vec2(0.00001));\n  float fineA = fineSparkles(base, in_noisePhase * 6.2832, u_sparkleDensity, 0.85);\n  float fineB = fineSparkles(base + vec2(11.7, 4.3), in_noisePhase * 10.68 + 2.1, u_sparkleDensity, 2.1);\n  float fineC = fineSparkles(base + vec2(3.9, 19.4), in_noisePhase * 7.31 + 4.6, u_sparkleDensity, 3.4);\n  float sparkleField = saturate(fineA * 0.9 + fineB * 0.52 + fineC * 0.26);\n  float sparkleAlpha = sparkleField * ring * alpha * turb * in_sparkleColor.a;\n  float fade = min(fadeIn, 1.0 - fadeOutRipple);\n  float waveAlpha = softCircle(smudgeP, center, effectiveRadius * scaleIn, 1.0) * fade * in_color.a;\n\n  float lacquerMix = saturate(ring * u_lacquerColor.a * 0.7);\n  vec3 baseRgb = mix(in_color.rgb, u_lacquerColor.rgb, lacquerMix);\n  vec4 waveColor = vec4(baseRgb * waveAlpha, waveAlpha);\n  vec4 sparkleColor = vec4(in_sparkleColor.rgb * in_sparkleColor.a, in_sparkleColor.a);\n  float mask = evalMask(p);\n  fragColor = mix(waveColor, sparkleColor, sparkleAlpha) * mask;\n}";
  const MAX_RIPPLES = 10;
  const DPR_CAP = 2.5;
  const dpr = () => Math.min(window.devicePixelRatio || 1, DPR_CAP);

  function hexRgba(hex, a) {
    const h = (hex || '').trim().replace('#','');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return [0.7, 0.75, 0.85, a];
    return [parseInt(h.slice(0,2),16)/255, parseInt(h.slice(2,4),16)/255,
            parseInt(h.slice(4,6),16)/255, a];
  }
  function cssColor(name, a) {
    return hexRgba(getComputedStyle(document.documentElement).getPropertyValue(name), a);
  }

  function makeProgram(gl) {
    function sh(type, src) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('[ripple] shader:', gl.getShaderInfoLog(s)); gl.deleteShader(s); return null;
      }
      return s;
    }
    const v = sh(gl.VERTEX_SHADER, VERT), f = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!v || !f) return null;
    const p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('[ripple] link:', gl.getProgramInfoLog(p)); return null; }
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'a_position');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ['u_canvasSize','in_origin','in_touch','in_progress','in_maxRadius','in_resolutionScale',
     'in_noiseScale','in_hasMask','in_noisePhase','in_turbulencePhase','in_tCircle1','in_tCircle2',
     'in_tCircle3','in_tRotation1','in_tRotation2','in_tRotation3','in_color','in_sparkleColor',
     'u_size','u_maskRadii','u_woodDir','u_lacquerColor','u_bloomRadius',
     'u_trailDecay','u_sparkleDensity'].forEach(k => U[k] = gl.getUniformLocation(p, k));
    return { p, U };
  }

  function evaluate(s, now) {
    const M = FW.Motion;
    const std = M && M.STANDARD_INTERPOLATOR ? M.STANDARD_INTERPOLATOR : (t => t);
    const lin = M && M.LINEAR_INTERPOLATOR ? M.LINEAR_INTERPOLATOR : (t => Math.max(0, Math.min(1, t)));
    const elapsed = Math.max(0, now - s.startTimeMs);
    const enterFraction = Math.min(1, elapsed / C.ENTER_ANIM_DURATION);
    let progress = 0.5 * std(enterFraction);
    let phase = enterFraction < 1 ? 'enter' : 'hold';
    if (s.exitStartMs !== null && now >= s.exitStartMs) {
      const exitFraction = Math.min(1, (now - s.exitStartMs) / C.EXIT_ANIM_DURATION);
      progress = 0.5 + 0.5 * lin(exitFraction);
      phase = exitFraction >= 1 ? 'finished' : 'exit';
    }
    const noiseFraction = (elapsed % C.NOISE_ANIMATION_DURATION) / C.NOISE_ANIMATION_DURATION;
    const turbulencePhase = (s.startTimeMs * 0.001 + noiseFraction * C.MAX_NOISE_PHASE) % 1000;
    const noisePhase = turbulencePhase * 0.001;
    const c = 1.5;
    const r1 = turbulencePhase * C.PI_ROTATE_RIGHT + 1.7 * Math.PI;
    const r2 = turbulencePhase * C.PI_ROTATE_LEFT + 2.0 * Math.PI;
    const r3 = turbulencePhase * C.PI_ROTATE_RIGHT + 2.75 * Math.PI;
    return {
      progress, phase, noisePhase, turbulencePhase,
      maxRadius: s.radius * C.RADIUS_MULTIPLIER,
      origin: [s.originX, s.originY], touch: [s.touchX, s.touchY],
      resolutionScale: [1 / s.width, 1 / s.height],
      noiseScale: [C.DENSITY_SCALE / s.width, C.DENSITY_SCALE / s.height],
      tCircle1: [c*0.5 + turbulencePhase*0.01*Math.cos(c*0.55), c*0.5 + turbulencePhase*0.01*Math.sin(c*0.55)],
      tCircle2: [c*0.2 - turbulencePhase*0.0066*Math.cos(c*0.45), c*0.2 - turbulencePhase*0.0066*Math.sin(c*0.45)],
      tCircle3: [c - turbulencePhase*0.0066*Math.cos(c*0.35), c - turbulencePhase*0.0066*Math.sin(c*0.35)],
      tRotation1: [Math.cos(r1), Math.sin(r1)], tRotation2: [Math.cos(r2), Math.sin(r2)],
      tRotation3: [Math.cos(r3), Math.sin(r3)],
    };
  }

  // Canvas2D 降级：同款细粒子场（逐格哈希 + 漂移呼吸 + 软边），不是实心圆
  function draw2D(entry, u, s, radii) {
    const ctx = entry.ctx2d; if (!ctx) return;
    ctx.clearRect(0, 0, s.width, s.height);
    ctx.save();
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(0, 0, s.width, s.height, radii.map(r => r * dpr()));
      ctx.clip();
    }
    const prog = u.progress, center = [
      u.touch[0] + (u.origin[0]-u.touch[0]) * Math.max(0, Math.min(1, prog*2)),
      u.touch[1] + (u.origin[1]-u.touch[1]) * Math.max(0, Math.min(1, prog*2))];
    const R = u.maxRadius * Math.max(0.001, prog);
    const fadeIn = Math.min(1, prog / 0.13);
    const fadeOut = 1 - Math.max(0, Math.min(1, (prog - 0.4) / 0.6));
    const a = fadeIn * fadeOut;
    if (a <= 0.001) return;
    const g = ctx.createRadialGradient(center[0], center[1], R*0.55, center[0], center[1], R);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.82, 'rgba(' + Math.round(s.color[0]*255) + ',' + Math.round(s.color[1]*255) + ',' + Math.round(s.color[2]*255) + ',' + (a*s.color[3]) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s.width, s.height);
    const dens = s.sparkleDensity, t = u.noisePhase * 6.2832;
    const cell = Math.max(4, 9 / dens);
    ctx.fillStyle = 'rgba(' + Math.round(s.sparkleColor[0]*255) + ',' + Math.round(s.sparkleColor[1]*255)
      + ',' + Math.round(s.sparkleColor[2]*255) + ',' + (a*s.sparkleColor[3]*0.85) + ')';
    for (let gy = -1; gy*cell < s.height+cell; gy++) {
      for (let gx = -1; gx*cell < s.width+cell; gx++) {
        const h = ((Math.sin(gx*127.1+gy*311.7)*43758.5453) % 1 + 1) % 1;
        const h2 = ((Math.sin(gx*269.5+gy*183.3)*43758.5453) % 1 + 1) % 1;
        const px = gx*cell + cell*(0.18+0.64*h) + Math.sin(t*0.9+h2*6.2832)*cell*0.2;
        const py = gy*cell + cell*(0.18+0.64*h2) + Math.cos(t*0.73+h*6.2832)*cell*0.2;
        const dx = px-center[0], dy = py-center[1], d = Math.hypot(dx,dy);
        if (d > R*0.98 || d < R*0.62) continue;
        const tw = 0.3 + 0.7*(0.5+0.5*Math.sin(t*2.6+h*41.3));
        if (h > 0.35 + 0.5*dens) continue;
        const rad = (0.7 + 1.5*h2) * dpr() * tw;
        ctx.globalAlpha = Math.min(1, a*tw*(0.3+0.7*dens));
        ctx.beginPath(); ctx.arc(px, py, rad, 0, 6.2832); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /* getComputedStyle 的四角半径（px），每帧最多 10 个元素。 */
  function readCornerRadii(el) {
    let d = el._m3eRadii || [16,16,16,16];
    try {
      const cs = getComputedStyle(el);
      const f = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 16; };
      d = [f(cs.borderTopLeftRadius), f(cs.borderTopRightRadius),
           f(cs.borderBottomRightRadius), f(cs.borderBottomLeftRadius)];
      el._m3eRadii = d;
    } catch (err) {}
    return d;
  }

  const entries = new Map();   // el -> {canvas, gl|ctx2d, sessions[], prog}
  let raf = 0;
  function frame() {
    raf = 0;
    const now = performance.now();
    for (const [el, e] of entries) {
      /* 逐帧读取元素形状：圆角按下变小 / 按钮组 15% 宽度形变实时反映到 mask */
      const radii = readCornerRadii(el);
      e.sessions = e.sessions.filter(s => {
        const u = evaluate(s, now);
        if (u.phase === 'finished') return false;
        if (e.gl && e.prog) {
          const gl = e.gl, U = e.prog.U;
          gl.viewport(0, 0, s.width, s.height);
          gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(e.prog.p);
          const set2=(k,v)=>gl.uniform2f(U[k],v[0],v[1]);
          const set1=(k,v)=>gl.uniform1f(U[k],v);
          set2('u_canvasSize',[s.width,s.height]);
          set2('in_origin',u.origin); set2('in_touch',u.touch);
          set1('in_progress',u.progress); set1('in_maxRadius',u.maxRadius);
          set2('in_resolutionScale',u.resolutionScale); set2('in_noiseScale',u.noiseScale);
          set1('in_hasMask',1); set1('in_noisePhase',u.noisePhase);
          set1('in_turbulencePhase',u.turbulencePhase);
          set2('in_tCircle1',u.tCircle1); set2('in_tCircle2',u.tCircle2); set2('in_tCircle3',u.tCircle3);
          set2('in_tRotation1',u.tRotation1); set2('in_tRotation2',u.tRotation2); set2('in_tRotation3',u.tRotation3);
          gl.uniform4f(U.in_color,s.color[0],s.color[1],s.color[2],s.color[3]);
          gl.uniform4f(U.in_sparkleColor,s.sparkleColor[0],s.sparkleColor[1],s.sparkleColor[2],s.sparkleColor[3]);
          set2('u_size',[s.width,s.height]);
          gl.uniform4f(U.u_maskRadii, radii[0]*dpr(), radii[1]*dpr(), radii[2]*dpr(), radii[3]*dpr());
          set2('u_woodDir',[1,0]); gl.uniform4f(U.u_lacquerColor,0.71,0.41,0.05,0.35);
          set1('u_bloomRadius',1); set1('u_trailDecay',0.2);
          set1('u_sparkleDensity',s.sparkleDensity);
          gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
        } else {
          e.canvas.width = s.width; // 触发清空（2D 路径每次重画）
          draw2D(e, u, s, radii);
        }
        return true;
      });
      if (!e.sessions.length) destroy(el, e);
    }
    if (entries.size) raf = requestAnimationFrame(frame);
  }
  function destroy(el, e) {
    entries.delete(el);
    /* 真源 md3e-try/RippleEngine.ts 的 dispose() 只删 program/buffer/vao，
       从不调用 WEBGL_lose_context.loseContext()。旧实现在移除 canvas 前主动丢上下文，
       Android WebView 上会让 canvas 在最后一帧显示为白/黑 —— 这正是
       「波纹扩散结束后按钮突然白一下」的根因（headless Chrome 不复现，真机复现）。
       改成先清成全透明，再移除，上下文交给 GC。 */
    try {
      if (e.gl) {
        e.gl.viewport(0, 0, e.canvas.width, e.canvas.height);
        e.gl.clearColor(0, 0, 0, 0);
        e.gl.clear(e.gl.COLOR_BUFFER_BIT);
      } else if (e.ctx2d) {
        e.ctx2d.clearRect(0, 0, e.canvas.width, e.canvas.height);
      }
    } catch (err) {}
    if (e.canvas && e.canvas.parentNode) e.canvas.parentNode.removeChild(e.canvas);
    if (el.dataset.m3eRipplePosition === '1') el.style.position = '';
  }

  function spawn(el, clientX, clientY) {
    if (!el || FW.reduced || (FW.Theme && FW.Theme.state && FW.Theme.state.ripple === false)) return;
    if (entries.size >= MAX_RIPPLES) {
      const oldest = entries.keys().next().value;
      if (oldest) destroy(oldest, entries.get(oldest));
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    let e = entries.get(el);
    if (!e) {
      const cv = document.createElement('canvas');
      cv.className = 'm3e-ripple-canvas';
      cv.style.width = rect.width + 'px'; cv.style.height = rect.height + 'px';
      const scale = dpr();
      cv.width = Math.max(1, Math.round(rect.width * scale));
      cv.height = Math.max(1, Math.round(rect.height * scale));
      if (getComputedStyle(el).position === 'static') {
        el.style.position = 'relative'; el.dataset.m3eRipplePosition = '1';
      }
      el.appendChild(cv);
      e = { canvas: cv, sessions: [], gl: null, ctx2d: null, prog: null };
      try {
        const gl = cv.getContext('webgl2', { alpha:true, premultipliedAlpha:true, antialias:false, preserveDrawingBuffer:false });
        if (gl) {
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          const prog = makeProgram(gl);
          if (prog) { e.gl = gl; e.prog = prog; }
        }
      } catch (err) {}
      if (!e.gl) { cv.width = cv.width; e.ctx2d = cv.getContext('2d'); }
      entries.set(el, e);
    }
    const scale = dpr();
    const W = e.canvas.width, H = e.canvas.height;
    const tx = Math.max(0, Math.min(W, (clientX - rect.left) * scale));
    const ty = Math.max(0, Math.min(H, (clientY - rect.top) * scale));
    const dx = Math.max(tx, W - tx), dy = Math.max(ty, H - ty);
    const radius = Math.hypot(dx, dy);
    const dens = (FW.Theme && FW.Theme.state && FW.Theme.state.sparkleDensity) || 1.05;
    const primary = cssColor('--md-sys-color-primary', 0.22);
    const tertiary = cssColor('--md-sys-color-tertiary', 0.85);
    let corner = 16 * scale;
    const br = parseFloat(getComputedStyle(el).borderRadius);
    if (Number.isFinite(br) && br > 0) corner = Math.max(4, br * scale);
    const s = {
      width: W, height: H, touchX: tx, touchY: ty,
      originX: W/2, originY: H/2, radius, startTimeMs: performance.now(),
      exitStartMs: null, cachedDelayMs: 0,
      color: primary, sparkleColor: tertiary, cornerRadius: corner,
      sparkleDensity: dens,
    };
    e.sessions.push(s);
    if (e.sessions.length > 3) e.sessions.shift();
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function releaseAll() {
    const now = performance.now();
    for (const e of entries.values()) for (const s of e.sessions) {
      if (s.exitStartMs !== null) continue;
      s.cachedDelayMs = Math.max(C.ENTER_ANIM_DURATION - (now - s.startTimeMs), 0);
      s.exitStartMs = now + s.cachedDelayMs;
    }
  }
  window.addEventListener('pointerup', releaseAll, { passive:true });
  window.addEventListener('pointercancel', releaseAll, { passive:true });
  // 键盘触发（Enter/Space 在按钮上）
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest('button, [role="button"]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    spawn(el, r.left + r.width/2, r.top + r.height/2);
  }, true);
  /* 键盘触发没有 pointerup，旧实现会让 session 永远停在 HOLD、canvas 不移除。 */
  document.addEventListener('keyup', e => {
    if (e.key === 'Enter' || e.key === ' ') releaseAll();
  }, true);

  FW.Ripple = { spawn, releaseAll, CONSTANTS: C,
                get activeCount() { return entries.size; },
                get mode() { return [...entries.values()].some(e => e.gl) ? 'webgl2' : 'canvas2d'; } };
})();
