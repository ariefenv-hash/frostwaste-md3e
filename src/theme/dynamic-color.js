/* dynamic-color.js —— 壁纸动态取色（AOSP QuantizerWsmeans + Score 真管线）
   复用库内 FW.HCT.extractWallpaperSeeds(rgbaBytes, maxSeeds)，
   与 Android Monet 同一套 Lab 聚类 + hue population 打分，不引入外部依赖。
*/
(function () {
  const FW = (window.FW = window.FW || {});
  const SAMPLE = 128, MAX_SIDE = 1280;

  function loadImage(src) {
    return new Promise((res, rej) => {
      const url = typeof src === 'string' ? src : URL.createObjectURL(src);
      const img = new Image(); img.decoding = 'async';
      img.onload = () => { if (typeof src !== 'string') setTimeout(() => URL.revokeObjectURL(url), 4000); res(img); };
      img.onerror = () => { if (typeof src !== 'string') URL.revokeObjectURL(url); rej(new Error('图片解码失败')); };
      img.src = url;
    });
  }

  // 压缩为最长边 1280 的 JPEG，便于写入 localStorage 而不撑爆配额
  async function makeWallpaper(blob) {
    const img = await loadImage(blob);
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    return cv.toDataURL('image/jpeg', 0.82);
  }

  // 从任意图源提取 128×128 RGBA → MCU 量化打分 → 种子 hex（最多 5 个候选）
  async function seedsFrom(source) {
    const img = await loadImage(source);
    const cv = document.createElement('canvas'); cv.width = SAMPLE; cv.height = SAMPLE;
    const ctx = cv.getContext('2d', { willReadFrequently:true });
    ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
    const bytes = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
    const seeds = FW.HCT.extractWallpaperSeeds(bytes, 5);
    return Array.isArray(seeds) && seeds.length ? seeds : ['#4285F4'];
  }

  // 从当前游戏画面取色（无需上传）
  function seedsFromGameCanvas() {
    const c = document.getElementById('game');
    if (!c) return Promise.resolve([]);
    const cv = document.createElement('canvas'); cv.width = SAMPLE; cv.height = SAMPLE;
    const ctx = cv.getContext('2d', { willReadFrequently:true });
    try { ctx.drawImage(c, 0, 0, SAMPLE, SAMPLE); } catch (e) { return Promise.resolve([]); }
    return Promise.resolve(FW.HCT.extractWallpaperSeeds(ctx.getImageData(0,0,SAMPLE,SAMPLE).data, 5));
  }

  function applyWallpaper(dataUrl, opts) {
    const layer = document.getElementById('wallpaperLayer'); if (!layer) return;
    const o = opts || {};
    if (dataUrl) {
      document.documentElement.style.setProperty('--m3e-wallpaper', 'url(' + JSON.stringify(dataUrl).slice(1,-1) + ')');
      document.documentElement.style.setProperty('--m3e-wallpaper-blur', (o.blur ?? 18) + 'px');
      document.documentElement.style.setProperty('--m3e-wallpaper-dim', String(o.dim ?? 0.72));
      layer.classList.add('has-wallpaper');
      document.body.classList.add('has-wallpaper');
    } else {
      layer.classList.remove('has-wallpaper');
      document.body.classList.remove('has-wallpaper');
      document.documentElement.style.removeProperty('--m3e-wallpaper');
    }
  }

  FW.DynamicColor = { makeWallpaper, seedsFrom, seedsFromGameCanvas, applyWallpaper };
})();
