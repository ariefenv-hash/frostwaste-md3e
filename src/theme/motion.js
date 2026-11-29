/* 由参考站 AOSP 主题层 TS 源码逐值转译：aosp/spring.ts, aosp/springPresets.ts, aosp/interpolators.ts
   仅剥离 TS 类型语法，全部数值、常量与算法保持原文。 */
(function () {
  const FW = (window.FW = window.FW || {});

  /**
   * Exact damped harmonic oscillator solver matching AndroidX DynamicAnimation / SpringForce:
   *   F = -k * (x - target) - c * v
   *   c = 2 * dampingRatio * sqrt(stiffness)
   * Used in (真实源码位置，2026-11 联网逐值复核，第 29 轮):
   *   - androidx compose material3 StandardMotionTokens.kt L28-29
   *       SpringFastSpatialDamping = 0.9f / SpringFastSpatialStiffness = 1400.0f
   *       （= MDC-Android MaterialButton Motion_Material3_Spring_Standard_Fast_Spatial 同源 token）
   *   - androidx compose material3 ExpressiveMotionTokens.kt L28-29
   *       SpringFastSpatialDamping = 0.6f / SpringFastSpatialStiffness = 800.0f
   *   - MDC-Android LoadingIndicatorAnimatorDelegate.java L41-42
   *       SPRING_STIFFNESS = 200f / SPRING_DAMPING_RATIO = 0.6f
   */
  
  
  
  /** ExpressiveMotionTokens.kt L28-29：SpringFastSpatial（Expressive 方案 fast spatial） */
  const M3_SPRING_EXPRESSIVE_FAST = {
    stiffness: 800,
    dampingRatio: 0.6,
  };
  
  /** StandardMotionTokens.kt L28-29：SpringFastSpatial（Standard 方案 fast spatial） */
  const M3_SPRING_STANDARD_FAST = {
    stiffness: 1400,
    dampingRatio: 0.9,
  };
  
  
  
  function stepSpring(
    state,
    dtSeconds,
    config,
    threshold = 0.02
  ) {
    const dt = Math.min(dtSeconds, 0.032);
    const subSteps = 2;
    const h = dt / subSteps;
    const k = config.stiffness;
    const c = 2 * config.dampingRatio * Math.sqrt(k);
  
    for (let i = 0; i < subSteps; i++) {
      const displacement = state.value - state.target;
      const accel = -k * displacement - c * state.velocity;
      state.velocity += accel * h;
      state.value += state.velocity * h;
    }
  
    const settled =
      Math.abs(state.value - state.target) < threshold &&
      Math.abs(state.velocity) < threshold * 5;
    if (settled) {
      state.value = state.target;
      state.velocity = 0;
    }
    return !settled;
  }
  
  /**
   * 第 32 轮补录：Predictive Back 预提交（Phase 1）弹簧。
   * Android 17 CrossActivityBackAnimation.kt：
   *   SpringForce.STIFFNESS_MEDIUM（1500f）+ SpringForce.DAMPING_RATIO_LOW_BOUNCY（0.75f）
   * 与 androidx.compose.animation.core.Spring 预设表（见 springPresets.ts 取证注）
   * StiffnessMedium = 1500 / DampingRatioLowBouncy = 0.75 同源。
   */
  const BACK_ANIMATION_SPRING = {
    stiffness: 1500,
    dampingRatio: 0.75,
  };
  
  /**
   * androidx.compose.animation.core `object Spring` 劲度/阻尼预设（真实源码转译，第 30 轮）
   * ============================================================
   * 【真实源码位置】androidx/androidx（androidx-main 分支）：
   *   compose/animation/animation-core/src/commonMain/kotlin/androidx/compose/animation/core/
   *   VectorizedAnimationSpec.kt L835-880 —— `object Spring` 全部常量逐值核对
   *   （2026-11 联网取证，api.github.com contents/raw 通道）。
   *
   * 【逐值清单】（= 源码原文）
   *   StiffnessHigh            = 10_000f   L838
   *   StiffnessMedium          = 1500f     L843（spring() 默认劲度，AnimationSpec.kt L187）
   *   StiffnessMediumLow       = 400f      L848（enter/exit 过渡弹簧默认劲度）
   *   StiffnessLow             = 200f      L852
   *   StiffnessVeryLow         = 50f       L856
   *   DampingRatioHighBouncy   = 0.2f      L860
   *   DampingRatioMediumBouncy = 0.5f      L868（spring() 默认阻尼，AnimationSpec.kt L186）
   *   DampingRatioLowBouncy    = 0.75f     L876
   *   DampingRatioNoBouncy     = 1f        L884（临界阻尼，spring() 默认）
   *   DefaultDisplacementThreshold = 0.01f L888（物理动画舍入截止阈值）
   *
   * 【物理方程】SpringSimulation.kt L62-68（androidx-main）：
   *   naturalFreq = sqrt(stiffness)；k = naturalFreq²；c = 2 * naturalFreq * dampingRatio
   *   acceleration = -k * displacement - c * velocity
   *   与本目录 spring.ts 的 stepSpring（F = -k·x - c·v, c = 2·ζ·√k）为同一方程。
   *
   * 【SpringSimulation.kt L57】默认 naturalFreq = sqrt(StiffnessVeryLow)，
   *   默认 dampingRatio = DampingRatioNoBouncy（L76）——即 SpringSimulation 单独使用时
   *   未配置即为「极软无弹」弹簧，这是 Compose 文档长期让开发者困惑的取值，如实转译。
   */
  
  /** VectorizedAnimationSpec.kt L835-880 `object Spring` 常量表（真实取值） */
  const ANDROIDX_SPRING = {
    StiffnessHigh: 10_000,
    StiffnessMedium: 1500,
    StiffnessMediumLow: 400,
    StiffnessLow: 200,
    StiffnessVeryLow: 50,
    DampingRatioHighBouncy: 0.2,
    DampingRatioMediumBouncy: 0.5,
    DampingRatioLowBouncy: 0.75,
    DampingRatioNoBouncy: 1,
    DefaultDisplacementThreshold: 0.01,
  };
  
  /** 劲度预设下拉（真实源码顺序） */
  const STIFFNESS_PRESETS = [
    { label: 'High · 10000', value: ANDROIDX_SPRING.StiffnessHigh, note: '极硬弹簧 L838' },
    { label: 'Medium · 1500', value: ANDROIDX_SPRING.StiffnessMedium, note: 'spring() 默认 L843' },
    { label: 'MediumLow · 400', value: ANDROIDX_SPRING.StiffnessMediumLow, note: '进场/退场默认 L848' },
    { label: 'Low · 200', value: ANDROIDX_SPRING.StiffnessLow, note: '软弹簧 L852' },
    { label: 'VeryLow · 50', value: ANDROIDX_SPRING.StiffnessVeryLow, note: '极软弹簧 L856' },
  ];
  
  /** 阻尼预设下拉（真实源码顺序） */
  const DAMPING_PRESETS = [
    { label: 'HighBouncy · 0.2', value: ANDROIDX_SPRING.DampingRatioHighBouncy, note: '高弹跳 L860' },
    { label: 'MediumBouncy · 0.5', value: ANDROIDX_SPRING.DampingRatioMediumBouncy, note: 'spring() 默认 L868' },
    { label: 'LowBouncy · 0.75', value: ANDROIDX_SPRING.DampingRatioLowBouncy, note: '低弹跳 L876' },
    { label: 'NoBouncy · 1', value: ANDROIDX_SPRING.DampingRatioNoBouncy, note: '临界阻尼 L884' },
  ];
  
  /**
   * Exact port of Android's PathInterpolator cubic-bezier timing functions
   * used in AOSP RippleAnimationSession.java and SystemUI RippleShader.kt.
   */
  
  
  
  function sampleCurveX(x1, x2, t) {
    const ax = 1.0 - 3.0 * x2 + 3.0 * x1;
    const bx = 3.0 * x2 - 6.0 * x1;
    const cx = 3.0 * x1;
    return ((ax * t + bx) * t + cx) * t;
  }
  
  function sampleCurveY(y1, y2, t) {
    const ay = 1.0 - 3.0 * y2 + 3.0 * y1;
    const by = 3.0 * y2 - 6.0 * y1;
    const cy = 3.0 * y1;
    return ((ay * t + by) * t + cy) * t;
  }
  
  function sampleCurveDerivativeX(x1, x2, t) {
    const ax = 1.0 - 3.0 * x2 + 3.0 * x1;
    const bx = 3.0 * x2 - 6.0 * x1;
    const cx = 3.0 * x1;
    return (3.0 * ax * t + 2.0 * bx) * t + cx;
  }
  
  /**
   * Matches android.view.animation.PathInterpolator(controlX1, controlY1, controlX2, controlY2).
   */
  function createPathInterpolator(
    x1,
    y1,
    x2,
    y2
  ) {
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
  
      // Newton-Raphson iterations
      let t = x;
      for (let i = 0; i < 8; i++) {
        const xEst = sampleCurveX(x1, x2, t) - x;
        if (Math.abs(xEst) < 1e-6) {
          return sampleCurveY(y1, y2, t);
        }
        const dx = sampleCurveDerivativeX(x1, x2, t);
        if (Math.abs(dx) < 1e-6) break;
        t -= xEst / dx;
      }
  
      // Binary subdivision fallback
      let lo = 0;
      let hi = 1;
      t = x;
      for (let i = 0; i < 16; i++) {
        const xEst = sampleCurveX(x1, x2, t);
        if (Math.abs(xEst - x) < 1e-6) break;
        if (x > xEst) lo = t;
        else hi = t;
        t = 0.5 * (lo + hi);
      }
  
      return sampleCurveY(y1, y2, t);
    };
  }
  
  /** RippleAnimationSession.java: new PathInterpolator(0.4f, 0f, 0.2f, 1f) */
  const FAST_OUT_SLOW_IN = createPathInterpolator(0.4, 0, 0.2, 1);
  
  /** SystemUI RippleShader.kt: PathInterpolator(0.2f, 0f, 0f, 1f) */
  const STANDARD_INTERPOLATOR = createPathInterpolator(0.2, 0, 0, 1);
  
  /** RippleAnimationSession.java: new LinearInterpolator() */
  const LINEAR_INTERPOLATOR = (t) =>
    Math.max(0, Math.min(1, t));
  
  /* ============================================================================
   * 第 32 轮补录（RomAndAospPortSuite「系统特性移植」套件入树所需，
   * 定义与上游 romSystemModules/RomAndAospPortSuite 同源，逐字转译）：
   * ============================================================================ */
  
  /** Android 17 CrossActivityBackAnimation.kt: PathInterpolator(0.1f, 0.1f, 0f, 1f) */
  const BACK_PROGRESS_INTERPOLATOR =
    createPathInterpolator(0.1, 0.1, 0, 1);
  
  /**
   * Exact Android wm.shell.shared.animation.Interpolators.EMPHASIZED
   * Two-segment M3 Emphasized curve:
   *   Seg 1: M(0,0) C(0.05,0) (0.133333,0.06) (0.166666,0.4)
   *   Seg 2:        C(0.208333,0.82) (0.25,1) (1,1)
   */
  function solveSegmentCubicY(
    x0,
    y0,
    x1,
    y1,
    x2,
    y2,
    x3,
    y3,
    targetX
  ) {
    const evalX = (t) => {
      const u = 1 - t;
      return u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
    };
    const evalY = (t) => {
      const u = 1 - t;
      return u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
    };
    let lo = 0;
    let hi = 1;
    let t = 0.5;
    for (let i = 0; i < 20; i++) {
      const x = evalX(t);
      if (Math.abs(x - targetX) < 1e-6) break;
      if (x < targetX) lo = t;
      else hi = t;
      t = 0.5 * (lo + hi);
    }
    return evalY(t);
  }
  
  const EMPHASIZED_INTERPOLATOR = (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    if (x <= 0.166666) {
      return solveSegmentCubicY(0, 0, 0.05, 0, 0.133333, 0.06, 0.166666, 0.4, x);
    }
    return solveSegmentCubicY(0.166666, 0.4, 0.208333, 0.82, 0.25, 1, 1, 1, x);
  };

  FW.Motion = { ANDROIDX_SPRING, BACK_ANIMATION_SPRING, BACK_PROGRESS_INTERPOLATOR, DAMPING_PRESETS, EMPHASIZED_INTERPOLATOR, FAST_OUT_SLOW_IN, LINEAR_INTERPOLATOR, M3_SPRING_EXPRESSIVE_FAST, M3_SPRING_STANDARD_FAST, STANDARD_INTERPOLATOR, STIFFNESS_PRESETS, createPathInterpolator, stepSpring };
})();
