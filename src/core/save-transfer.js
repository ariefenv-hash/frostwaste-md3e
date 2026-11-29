/* save-transfer.js —— 航志存档导入 / 导出
   真源模式：graphite-workshop-v3/src/game/saveTransfer.ts
     一个 .json 携带完整本机数据：游戏进度（校验信封）+ 个性化设置 + 壁纸资源；
     三种输入（完整包 / 裸存档 / 纯进度）、校验失败零写入、文本通道兜底。
   本作差异：存档为 FW.Game 的 JSON（storage key 保持 frostwaste.save.v1 兼容旧档），
     校验采用 FNV-1a 32 位，壁纸为 data URL 随包携带。
*/
(function () {
  const FW = (window.FW = window.FW || {});
  const FORMAT = 'orbital-drift-save';
  const VERSION = 1;
  const MAX_BYTES = 32 * 1024 * 1024;
  const KEY_SAVE = 'frostwaste.save.v1';
  const KEY_BEST = 'frostwaste.best.v1';
  const KEY_THEME = 'frostwaste.theme.v1';
  let writeLock = false;   // 导入后重载前，阻止任何自动保存覆盖新档

  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('00000000' + h.toString(16)).slice(-8);
  }
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  function lockedSet(k, v) { if (writeLock && k === KEY_SAVE) return; set(k, v); }
  FW.saveWriteLock = { get active() { return writeLock; }, set(v) { writeLock = !!v; },
                       guard: lockedSet };

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error || new Error('读取资源失败'));
      r.readAsDataURL(blob);
    });
  }
  function dataUrlToBlob(u) {
    const m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(u);
    if (!m) throw new Error('资源编码格式不正确');
    const mime = m[1] || 'application/octet-stream';
    if (m[2]) {
      let bin; try { bin = atob(m[3].replace(/\s/g, '')); } catch (e) { throw new Error('资源 base64 已损坏'); }
      const buf = new ArrayBuffer(bin.length), bytes = new Uint8Array(buf);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([buf], { type: mime });
    }
    return new Blob([decodeURIComponent(m[3])], { type: mime });
  }
  function wallpaperDataUrl() {
    const w = FW.Theme && FW.Theme.state && FW.Theme.state.wallpaper;
    return typeof w === 'string' && w.startsWith('data:') ? w : null;
  }
  function gameEnvelope() {
    const raw = get(KEY_SAVE);
    if (!raw) return null;
    let state; try { state = JSON.parse(raw); } catch (e) { return null; }
    return { version: 1, checksum: fnv1a(JSON.stringify(state)), state: state };
  }
  function buildBundle() {
    return {
      format: FORMAT, formatVersion: VERSION, exportedAt: new Date().toISOString(),
      app: { name: '星墟 · 轨道航志', saveKey: KEY_SAVE },
      game: gameEnvelope(),
      best: get(KEY_BEST),
      settings: (() => { try { return JSON.parse(get(KEY_THEME) || 'null'); } catch (e) { return null; } })(),
      wallpaper: wallpaperDataUrl(),
    };
  }
  function serialize(bundle) { return JSON.stringify(bundle, null, 2); }
  function fileName(d) {
    d = d || new Date();
    const p = n => String(n).padStart(2, '0');
    return '星墟-航志-' + d.getFullYear() + p(d.getMonth()+1) + p(d.getDate())
      + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json';
  }
  function download(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
  }
  function asObj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  function normalizeGame(env) {
    const o = asObj(env); if (!o || !asObj(o.state)) throw new Error('存档包缺少航段进度');
    const serialized = JSON.stringify(o.state);
    if (typeof o.checksum === 'string' && o.checksum && fnv1a(serialized) !== o.checksum)
      throw new Error('FNV-1a 校验失败，文件可能被修改或已损坏');
    return { version: 1, checksum: fnv1a(serialized), state: o.state };
  }
  function looksLikeState(o) {
    return o && ('time' in o || 'kills' in o || 'crystals' in o || 'frames' in o || 'inv' in o);
  }
  function parse(text) {
    const s = String(text || '').trim();
    if (!s) throw new Error('内容为空');
    if (s.length > MAX_BYTES) throw new Error('文件超过 32MB，疑似不是存档');
    let doc; try { doc = JSON.parse(s); } catch (e) { throw new Error('不是有效的 JSON 文件'); }
    const o = asObj(doc); if (!o) throw new Error('存档内容格式不正确');
    let game = null, settings = null, wallpaper = null, best = null, kind, exportedAt = null;
    if (o.format === FORMAT) {
      if (o.formatVersion !== VERSION) throw new Error('存档包版本 v' + o.formatVersion + ' 不兼容');
      kind = '完整航志包'; exportedAt = o.exportedAt || null;
      game = o.game ? normalizeGame(o.game) : null;
      settings = asObj(o.settings);
      wallpaper = typeof o.wallpaper === 'string' && o.wallpaper.startsWith('data:') ? o.wallpaper : null;
      best = o.best != null ? String(o.best) : null;
      if (!game && !settings && !wallpaper) throw new Error('存档包内没有可恢复的数据');
    } else if (o.state && (o.checksum || o.version)) {
      kind = '裸存档信封'; game = normalizeGame(o);
    } else if (looksLikeState(o)) {
      kind = '纯进度 JSON'; game = { version: 1, checksum: fnv1a(JSON.stringify(o)), state: o };
    } else throw new Error('无法识别的存档格式');
    const st = game && game.state;
    return { game, settings, wallpaper, best, kind, summary: {
      kind, exportedAt,
      time: st && typeof st.time === 'number' ? st.time : null,
      kills: st && typeof st.kills === 'number' ? st.kills : null,
      crystals: st && typeof st.crystals === 'number' ? st.crystals : null,
      hasGame: !!game, hasSettings: !!settings, hasWallpaper: !!wallpaper,
    }};
  }
  /** 全部解码完成才加锁落地；任何一步失败零写入。 */
  async function apply(parsed) {
    let wpBlob = null;
    if (parsed.wallpaper) wpBlob = dataUrlToBlob(parsed.wallpaper); // 先解码，失败则零写入
    writeLock = true;
    try {
      if (parsed.settings) set(KEY_THEME, JSON.stringify(parsed.settings));
      if (parsed.best !== null) set(KEY_BEST, parsed.best);
      if (parsed.game) set(KEY_SAVE, JSON.stringify(parsed.game.state));
      if (wpBlob) {
        const url = await blobToDataUrl(wpBlob);
        if (FW.Theme && FW.Theme.state) { FW.Theme.state.wallpaper = url; FW.Theme.save && FW.Theme.save(); }
        if (FW.DynamicColor) FW.DynamicColor.applyWallpaper(url, {});
      }
    } catch (e) { writeLock = false; throw e; }
    return true;
  }
  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(r.error || new Error('读取文件失败'));
      r.readAsText(file, 'utf-8');
    });
  }
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e) { return false; }
  }
  FW.SaveTransfer = { buildBundle, serialize, fileName, download, parse, apply,
                      readFileAsText, copyText, fnv1a, FORMAT, VERSION };
})();
