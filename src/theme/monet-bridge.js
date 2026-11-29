/* monet-bridge.js —— Android 系统动态色桥（capacitor-material-you 插件）
   真源：graphite-workshop-v3 的 capacitorClient.ts / monetStore.ts / capacitorClient 降级链，
         以及 local_modules/capacitor-material-you 的 MaterialYouPlugin.java。
   --------------------------------------------------------------------------
   关键纪律（修复 Android 11 上的 "MaterialYou.then() is not implemented"）：
     registerPlugin() 返回 thenable Proxy，async 函数直接 return 它会触发
     PromiseResolve 读 .then → 原生端无此方法 → 抛错并顶掉已挂载界面。
     这里 Proxy 只活在局部变量，对外只返回纯数据对象，函数永不 reject。
   四级降级：
     SDK >= 31        → Monet 完整角色（插件 light/dark）
     27 <= SDK < 31   → 壁纸种子色，Web 侧 HCT 生成完整色板（同款算法族）
     SDK < 27 / 插件缺失 / 抛错 / source=none → 内置青蓝完整色板
     纯浏览器          → 内置青蓝 + 壁纸/画面截图取色
*/
(function () {
  const FW = (window.FW = window.FW || {});
  const FALLBACK = '#00838F';
  const MODE_LABEL = {
    monet: 'Android 12+ · 系统完整动态色板',
    wallpaper: 'Android 8.1–11 · 壁纸种子派生完整色板',
    compat: '兼容模式 · 内置青蓝完整色板',
    browser: '浏览器 · 内置青蓝 + 截图取色',
  };
  let lastProbe = null;

  function withTimeout(p, ms) {
    return new Promise(resolve => {
      let done = false;
      const finish = v => { if (!done) { done = true; resolve(v); } };
      setTimeout(() => finish(null), ms);
      Promise.resolve(p).then(finish, () => finish(null));
    });
  }
  /* 只取原生桥上已注册的插件，不 import @capacitor/core，网页侧零依赖 */
  async function getPlugin() {
    try {
      const P = window.Capacitor && window.Capacitor.Plugins;
      if (P && P.MaterialYou) return P.MaterialYou;
    } catch (e) {}
    return null;
  }
  function hex(v) {
    return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
  }
  /** 永不 reject；返回纯数据，不返回任何 Proxy。 */
  async function probeSystemColors() {
    const base = { reason: 'compat', sdkInt: null, mode: 'compat', label: MODE_LABEL.compat,
                   seedHex: FALLBACK, payload: null, isDark: null };
    try {
      if (!window.Capacitor) { base.mode = 'browser'; base.label = MODE_LABEL.browser; lastProbe = base; return base; }
      const plugin = await getPlugin();
      if (!plugin) { lastProbe = base; return base; }
      const info = await withTimeout(
        plugin.getSystemColors ? plugin.getSystemColors() : Promise.resolve(null), 2500);
      if (!info) { lastProbe = base; return base; }
      const sdk = Number(info.sdkInt) || 0;
      base.sdkInt = sdk;
      base.isDark = typeof info.isDark === 'boolean' ? info.isDark : null;
      base.payload = info;
      const seed = hex(info.seedHex);
      if (sdk >= 31 && info.source === 'monet' && info.light && info.dark) {
        base.reason = 'monet'; base.mode = 'monet'; base.label = MODE_LABEL.monet;
        base.seedHex = hex(info.light.primary) || seed || FALLBACK;
      } else if (sdk >= 27 && seed) {
        base.reason = 'wallpaper'; base.mode = 'wallpaper'; base.label = MODE_LABEL.wallpaper;
        base.seedHex = seed;
      } else if (seed) {
        base.reason = 'seed'; base.mode = 'wallpaper'; base.label = MODE_LABEL.wallpaper;
        base.seedHex = seed;
      } else {
        base.reason = 'none';
      }
    } catch (e) { base.reason = 'error'; }
    lastProbe = base;
    return base;
  }
  /** 把探测结果应用到主题单一真源；手动取色种子优先保留。 */
  async function applySystem(opts) {
    const o = opts || {};
    const r = await probeSystemColors();
    const T = FW.Theme;
    if (!T) return r;
    const manual = T.state.manualSeed;
    const seed = manual || r.seedHex || FALLBACK;
    T.state.seed = 'custom';
    T.state.customHex = seed;
    if (r.isDark !== null && o.followDark !== false) {
      T.state.dark = r.isDark;
      T.state.followSystem = false;
    }
    try { T.build(); } catch (e) {}
    return r;
  }
  FW.MonetBridge = { probeSystemColors, applySystem, get last() { return lastProbe; },
                     MODE_LABEL, FALLBACK };
})();
