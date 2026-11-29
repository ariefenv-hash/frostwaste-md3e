/* world.js —— 星域：无边界、确定性、零贴图、扁平态配色。
   二次转化自 AOSP landroid Universe.kt：恒星—行星—轨道—飞船航迹的概念骨架，
   不复制其 Compose 界面。所有填充为纯色（无 linear/radial gradient），
   星点/轨道/行星均按分块哈希静态生成，视口外裁剪。 */
(function () {
  const FW = (window.FW = window.FW || {});
  const { CFG, RNG } = FW;
  const { hash3, chunkOf } = RNG;
  const cache = new Map();
  function A(hex, a) {
    if (!FW.HCT) return hex;
    const n = FW.HCT.argbFromHex(hex);
    return 'rgba(' + FW.HCT.redFromArgb(n) + ',' + FW.HCT.greenFromArgb(n) + ','
      + FW.HCT.blueFromArgb(n) + ',' + a + ')';
  }

  function getChunk(cx, cy) {
    const key = cx + ',' + cy;
    let c = cache.get(key);
    if (c) return c;
    const seed = CFG.WORLD_SEED;
    const bi = Math.floor(hash3(cx, cy, 1, seed) * CFG.BIOMES.length);
    const biome = CFG.BIOMES[bi];
    const n = Math.min(CFG.WORLD_DECO_PER_CHUNK, biome.density + Math.floor(hash3(cx, cy, 2, seed) * 4));
    const decos = [];
    for (let i = 0; i < n; i++) {
      const j = i * 11 + 3;
      decos.push({
        x: hash3(cx, cy, j, seed) * CFG.CHUNK,
        y: hash3(cx, cy, j + 1, seed) * CFG.CHUNK,
        size: 8 + hash3(cx, cy, j + 2, seed) * 26,
        rot: hash3(cx, cy, j + 3, seed) * Math.PI * 2,
        tone: hash3(cx, cy, j + 4, seed),
        tall: hash3(cx, cy, j + 5, seed) > 0.62,
      });
    }
    // 恒星场：每分块一组确定性星点（与装饰物分开，模拟不同景深）
    const stars = [];
    const sc = 26 + Math.floor(hash3(cx, cy, 71, seed) * 22);
    for (let i = 0; i < sc; i++) {
      const k = i * 7 + 101;
      stars.push({
        x: hash3(cx, cy, k, seed) * CFG.CHUNK,
        y: hash3(cx, cy, k + 1, seed) * CFG.CHUNK,
        r: 0.5 + hash3(cx, cy, k + 2, seed) * 1.6,
        a: 0.18 + hash3(cx, cy, k + 3, seed) * 0.62,
      });
    }
    // 每分块一颗主星 + 一条开普勒轨道（Universe.kt PLANET_ORBIT_RANGE）
    const starR = 6 + hash3(cx, cy, 211, seed) * 16;
    const orbitR = starR * 2.1 + hash3(cx, cy, 213, seed) * 90;
    c = { cx, cy, bi, decos, stars, starR, orbitR,
          starX: CFG.CHUNK * (0.28 + hash3(cx, cy, 217, seed) * 0.44),
          starY: CFG.CHUNK * (0.28 + hash3(cx, cy, 219, seed) * 0.44) };
    cache.set(key, c);
    if (cache.size > 220) cache.delete(cache.keys().next().value);
    return c;
  }

  function visual(bi) {
    const c = FW.Theme && FW.Theme.canvas;
    return (c && c.biomes && c.biomes[bi]) || CFG.BIOMES[bi];
  }
  function canvas() { return (FW.Theme && FW.Theme.canvas) || {}; }
  function biomeAt(x, y) {
    const bi = getChunk(chunkOf(x, CFG.CHUNK), chunkOf(y, CFG.CHUNK)).bi;
    return visual(bi);
  }

  /* 六种星域标记：planet / orbit / station / nebula / beacon / comet
     替换原风貌的 shard/slab/pillar/crack/stele/ice，绘制逻辑全为平涂 + 细描边 */
  function drawDeco(ctx, d, biome, sx, sy) {
    const s = d.size, t = d.tone;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(d.rot);
    ctx.globalAlpha = 0.42 + t * 0.40;
    ctx.fillStyle = biome.deco;
    ctx.strokeStyle = canvas().decoEdge || 'rgba(160,210,225,0.28)';
    ctx.lineWidth = 1;
    switch (biome.shape) {
      case 'orbit': { // 带环行星
        ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.92, s * 0.30, d.rot * 0.3, 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case 'station': { // 空间站：中央舱 + 两片对称翼
        ctx.fillRect(-s * 0.22, -s * 0.30, s * 0.44, s * 0.60);
        ctx.fillRect(-s * 0.92, -s * 0.13, s * 0.62, s * 0.26);
        ctx.fillRect(s * 0.30, -s * 0.13, s * 0.62, s * 0.26);
        ctx.strokeRect(-s * 0.22, -s * 0.30, s * 0.44, s * 0.60);
        break;
      }
      case 'nebula': { // 星云斑：扁平同心纯色块（非渐变）
        for (let k = 3; k >= 1; k--) {
          ctx.globalAlpha = (0.10 + t * 0.10) * (4 - k) / 3;
          ctx.beginPath(); ctx.arc(0, 0, s * 0.36 * k, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'beacon': { // 信标：竖杆 + 顶端脉冲点
        ctx.fillRect(-s * 0.08, -s * (d.tall ? 1.4 : 0.8), s * 0.16, s * (d.tall ? 2.0 : 1.2));
        ctx.beginPath(); ctx.arc(0, -s * (d.tall ? 1.4 : 0.8), s * 0.20, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'comet': { // 彗迹：短线段 + 头部
        ctx.strokeStyle = biome.deco; ctx.lineWidth = 2 + t * 2;
        ctx.beginPath(); ctx.moveTo(-s * 1.1, s * 0.35); ctx.lineTo(s * 0.25, -s * 0.12); ctx.stroke();
        ctx.beginPath(); ctx.arc(s * 0.25, -s * 0.12, s * 0.20, 0, Math.PI * 2); ctx.fill();
        break;
      }
      default: { // planet：圆盘 + 晨昏切线（平涂两色，无渐变）
        ctx.beginPath(); ctx.arc(0, 0, s * 0.50, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha *= 0.45;
        ctx.beginPath(); ctx.arc(0, 0, s * 0.50, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.lineTo(0, s * 0.50); ctx.closePath();
        ctx.fillStyle = canvas().groundBase || '#080F17'; ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawGround(ctx, cam, vw, vh) {
    const C = CFG.CHUNK;
    const x0 = chunkOf(cam.x - vw / 2 - C, C), x1 = chunkOf(cam.x + vw / 2 + C, C);
    const y0 = chunkOf(cam.y - vh / 2 - C, C), y1 = chunkOf(cam.y + vh / 2 + C, C);
    const ox = vw / 2 - cam.x, oy = vh / 2 - cam.y;
    const cv = canvas();

    ctx.fillStyle = cv.groundBase || '#06131B';
    ctx.fillRect(0, 0, vw, vh);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const ch = getChunk(cx, cy), b = visual(ch.bi);
        const sx = cx * C + ox, sy = cy * C + oy;
        /* 分区底色：纯色平涂，边界只用 1px 描边，不再画实线网格方块 */
        ctx.fillStyle = b.ground;
        ctx.fillRect(sx, sy, C + 1, C + 1);
        ctx.setLineDash([2, 8]);
        ctx.strokeStyle = cv.gridEdge || A(b.grid, 0.20);
        ctx.lineWidth = 1;
        for (let k = 1; k < 4; k++) {
          const p = k * C / 4;
          ctx.beginPath();
          ctx.moveTo(sx + p, sy); ctx.lineTo(sx + p, sy + C);
          ctx.moveTo(sx, sy + p); ctx.lineTo(sx + C, sy + p);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.strokeRect(sx + 0.5, sy + 0.5, C, C);

        /* 背景恒星场 */
        ctx.fillStyle = cv.onSurface || '#DCEFF5';
        for (const s of ch.stars) {
          ctx.globalAlpha = s.a;
          ctx.beginPath(); ctx.arc(sx + s.x, sy + s.y, s.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;

        /* 主星 + 开普勒轨道环（Universe.kt PLANET_ORBIT_RANGE ≈ STAR_RADIUS*2 .. UNIVERSE_RANGE*0.75） */
        const hx = sx + ch.starX, hy = sy + ch.starY;
        ctx.strokeStyle = A(b.grid, 0.46); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(hx, hy, ch.orbitR, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = b.deco;
        ctx.beginPath(); ctx.arc(hx, hy, ch.starR, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = cv.outline || A(b.grid, 0.5);
        ctx.beginPath(); ctx.arc(hx, hy, ch.starR + 4, 0, Math.PI * 2); ctx.stroke();

        for (const d of ch.decos) drawDeco(ctx, d, b, sx + d.x, sy + d.y);
      }
    }
    /* 航志原点：母星准星（不是彩色标签） */
    const zx = ox, zy = oy;
    if (zx > -40 && zx < vw + 40 && zy > -40 && zy < vh + 40) {
      ctx.strokeStyle = A(cv.origin || '#00838F', 0.55); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(zx, zy, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zx - 26, zy); ctx.lineTo(zx - 8, zy);
      ctx.moveTo(zx + 8, zy); ctx.lineTo(zx + 26, zy);
      ctx.moveTo(zx, zy - 26); ctx.lineTo(zx, zy - 8);
      ctx.moveTo(zx, zy + 8); ctx.lineTo(zx, zy + 26); ctx.stroke();
    }
    /* 扁平态景深：上下各一条纯色压暗带，替代两道线性渐变雾 */
    ctx.fillStyle = A(cv.surfaceContainerLowest || '#06131B', 0.34);
    ctx.fillRect(0, 0, vw, Math.round(vh * 0.10));
    ctx.fillRect(0, Math.round(vh * 0.90), vw, Math.round(vh * 0.10));
  }

  function drawMinimap(ctx, x, y, w, h, game) {
    const R = CFG.MINIMAP_CHUNKS, C = CFG.CHUNK;
    const span = (2 * R + 1) * C, sc = Math.min(w, h) / span;
    const pcx = chunkOf(game.player.x, C), pcy = chunkOf(game.player.y, C);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = canvas().minimapBg || 'rgba(6,19,27,0.88)'; ctx.fillRect(x, y, w, h);
    const cx0 = x + w / 2 - (game.player.x - pcx * C) * sc;
    const cy0 = y + h / 2 - (game.player.y - pcy * C) * sc;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const ch = getChunk(pcx + dx, pcy + dy), b = visual(ch.bi);
        const bx = cx0 + dx * C * sc, by = cy0 + dy * C * sc;
        ctx.fillStyle = b.ground; ctx.fillRect(bx, by, C * sc + 1, C * sc + 1);
        ctx.strokeStyle = b.grid; ctx.lineWidth = 1; ctx.strokeRect(bx, by, C * sc, C * sc);
        ctx.fillStyle = b.deco;
        ctx.beginPath(); ctx.arc(bx + ch.starX * sc, by + ch.starY * sc, Math.max(1.5, ch.starR * sc), 0, Math.PI * 2); ctx.fill();
      }
    }
    for (const d of game.drops) {
      ctx.fillStyle = canvas().crystal || '#00838F';
      ctx.fillRect(x + w / 2 + (d.x - game.player.x) * sc - 1.5, y + h / 2 + (d.y - game.player.y) * sc - 1.5, 3, 3);
    }
    for (const e of game.enemies) {
      const px = x + w / 2 + (e.x - game.player.x) * sc, py = y + h / 2 + (e.y - game.player.y) * sc;
      /* 小地图与场景同源：用保证可见的敌人色，并按族群给不同尺寸/形状 */
      ctx.fillStyle = e.boss ? (canvas().boss || '#00838F') : (e.color || canvas().minimapEnemy || '#FFB4AB');
      const mr = e.boss ? 4 : (e.family === 'structure' ? 2.6 : 2);
      ctx.beginPath(); ctx.arc(px, py, mr, 0, Math.PI * 2); ctx.fill();
    }
    /* 飞船：三角形航向标记，不是圆点 */
    ctx.fillStyle = canvas().minimapPlayer || '#7FD4E8';
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + h / 2 - 6); ctx.lineTo(x + w / 2 + 5, y + h / 2 + 5);
    ctx.lineTo(x + w / 2, y + h / 2 + 2); ctx.lineTo(x + w / 2 - 5, y + h / 2 + 5);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = A(canvas().minimapPlayer || '#7FD4E8', 0.55);
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = A(canvas().outline || '#8ECDD8', 0.35); ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.restore();
  }

  FW.World = { getChunk, biomeAt, drawGround, drawMinimap, clearCache() { cache.clear(); } };
})();
