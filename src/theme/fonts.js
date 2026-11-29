/* fonts.js —— 航志宋韵字体编排层
   ------------------------------------------------------------------
   来源：资源仓 md3e-try 第 39 轮「在线字体馆 42 项」
   （docs/reference/online-fonts/gallery-source.html）。用户裁决采用「航志宋韵」组：

     标题 / 品牌   → 屏显臻宋   Clear Han Serif   (ZeoSeven 79)
     正文 / 日志   → 霞鹜文楷   LXGW WenKai       (ZeoSeven 292)
     数字 / 坐标   → Google Sans Code             (Google Fonts，latin 分片已本地化)

   【白屏纪律】石墨工坊 v3.1 教训：阻塞式 <link rel=stylesheet> 加载外链字体，
   WebView 里 TLS 握手挂起会一直挡住后面的 type=module 脚本 → 纯白屏。三条硬约束：
     ① 全部字体 CSS 由 JS 动态注入，动态 link 不阻塞 module 挂载；
     ② Google Sans Code 的 latin / latin-ext 分片随包入库，APK 完全离线可用；
     ③ 中文 CDN 失败 / 超时 / 无网络一律静默回退到 CSS 里的系统宋楷兜底栈，
        不报错、不顶掉游戏、不写全屏提示。
*/
(function () {
  const FW = (window.FW = window.FW || {});
  const KEY = 'frostwaste.fonts.v1';

  const CDNS = [
    { name: '屏显臻宋', href: 'https://fontsapi.zeoseven.com/79/main/result.css' },
    { name: '霞鹜文楷', href: 'https://fontsapi.zeoseven.com/292/main/result.css' },
  ];

  let enabled = true;
  try { if (localStorage.getItem(KEY) === 'off') enabled = false; } catch (err) {}

  const status = { local: 'pending', remote: 'off', loaded: [], failed: [] };
  const cdnLinks = [];

  function inject(href, tag, onDone) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    /* 不设 crossOrigin：字体 CSS 是普通样式表，不需要 CORS 凭据；
       设了 anonymous 反而要求 CDN 返回 ACAO，用户侧能访问也会被拒。 */
    link.href = href;
    if (tag) { link.dataset.fontCdn = '1'; cdnLinks.push(link); }
    let settled = false;
    const done = ok => {
      if (settled) return;
      settled = true; clearTimeout(timer); onDone(ok);
    };
    /* 超时只表示「不再等待」，link 留着让浏览器继续，不算失败也不抛错 */
    const timer = setTimeout(() => done(false), 6000);
    link.onload = () => done(true);
    link.onerror = () => done(false);
    document.head.appendChild(link);
  }

  function loadLocal() {
    /* public/fonts/ 由 Vite 原样复制到 dist/fonts/；base './' 下用 baseURI 解析，
       Pages 子路径与 Capacitor WebView 本地根都成立。 */
    const href = new URL('fonts/google-sans-code.css', document.baseURI).href;
    inject(href, false, ok => {
      status.local = ok ? 'ready' : 'fallback';
      (ok ? status.loaded : status.failed).push('Google Sans Code');
      document.documentElement.dataset.fontLocal = status.local;
    });
  }

  function loadRemote() {
    if (!enabled) {
      status.remote = 'disabled';
      document.documentElement.dataset.fontRemote = 'disabled';
      return;
    }
    status.remote = 'loading';
    let left = CDNS.length, cdnOk = 0;
    for (const f of CDNS) {
      inject(f.href, true, ok => {
        if (ok) cdnOk++;
        (ok ? status.loaded : status.failed).push(f.name);
        if (--left === 0) {
          status.remote = cdnOk === CDNS.length ? 'ready' : cdnOk ? 'partial' : 'fallback';
          document.documentElement.dataset.fontRemote = status.remote;
        }
      });
    }
  }

  FW.Fonts = {
    get enabled() { return enabled; },
    status: () => ({ ...status, loaded: [...status.loaded], failed: [...status.failed] }),
    setEnabled(v) {
      enabled = !!v;
      try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (err) {}
      if (!enabled) {
        for (const l of cdnLinks) if (l.parentNode) l.parentNode.removeChild(l);
        cdnLinks.length = 0;
        status.remote = 'disabled';
        document.documentElement.dataset.fontRemote = 'disabled';
      } else if (status.remote === 'disabled') {
        loadRemote();
      }
    },
  };

  loadLocal();
  loadRemote();
})();
