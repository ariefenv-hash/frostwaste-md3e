/* world.js —— 无边界、确定性、零贴图的荒野。
   近似声明：① 地面网格线只是视觉引导，不参与任何碰撞或寻路；
   ② 装饰物按分块哈希静态摆放，不模拟真实地质分布；
   ③ 视口外的分块不绘制，属于可见性裁剪而非地图边界；
   ④ 雾层用两道线性渐变近似大气散射。 */
(function () {
  const FW = (window.FW = window.FW || {});
  const { CFG, RNG } = FW;
  const { hash3, chunkOf } = RNG;
  const cache = new Map();
  function HCT_A(hex, a) {
    if (!FW.HCT) return hex;
    const n = FW.HCT.argbFromHex(hex);
    return 'rgba(' + FW.HCT.redFromArgb(n) + ',' + FW.HCT.greenFromArgb(n) + ','
      + FW.HCT.blueFromArgb(n) + ',' + a + ')';
  }

  function getChunk(cx, cy) {
    const key = cx + ',' + cy;
    let c = cache.get(key);
    if (c) return c;                       // 已生成过的分块重复使用
    const seed = CFG.WORLD_SEED;
    const bi = Math.floor(hash3(cx, cy, 1, seed) * CFG.BIOMES.length);
    const biome = CFG.BIOMES[bi];
    const n = Math.min(CFG.WORLD_DECO_PER_CHUNK, biome.density + Math.floor(hash3(cx, cy, 2, seed) * 4));
    const decos = [];
    for (let i = 0; i < n; i++) {
      const j = i * 11 + 3;
      decos.push({
        x: hash3(cx, cy, j,     seed) * CFG.CHUNK,
        y: hash3(cx, cy, j + 1, seed) * CFG.CHUNK,
        size: 8 + hash3(cx, cy, j + 2, seed) * 26,
        rot:  hash3(cx, cy, j + 3, seed) * Math.PI * 2,
        tone: hash3(cx, cy, j + 4, seed),
        tall: hash3(cx, cy, j + 5, seed) > 0.62,
      });
    }
    decos.sort((a, b) => a.y - b.y);       // 近似：仅按 y 排序模拟遮挡，不做真实深度缓冲
    c = { cx, cy, bi, decos };
    cache.set(key, c);
    // 缓存有界：无限走动时丢弃最旧的分块，需要时会按同一哈希原样重建。
    if (cache.size > 220) cache.delete(cache.keys().next().value);
    return c;
  }

  // 风貌视觉：形状/密度由坐标哈希决定，颜色由当前 Monet HCT 色板派生。
  function visual(bi) {
    const c = FW.Theme && FW.Theme.canvas;
    return (c && c.biomes && c.biomes[bi]) || CFG.BIOMES[bi];
  }
  function canvas() { return (FW.Theme && FW.Theme.canvas) || {}; }

  function biomeAt(x, y) {
    const bi = getChunk(chunkOf(x, CFG.CHUNK), chunkOf(y, CFG.CHUNK)).bi;
    return visual(bi);
  }

  function drawDeco(ctx, d, biome, sx, sy, reduced) {
    const s = d.size, t = d.tone;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(d.rot);
    ctx.fillStyle = biome.deco;
    ctx.globalAlpha = 0.30 + t * 0.34;
    ctx.strokeStyle = (canvas().decoEdge || 'rgba(150,205,225,0.18)');
    ctx.lineWidth = 1;
    switch (biome.shape) {
      case 'pillar':
        ctx.fillRect(-s * 0.30, -s * (d.tall ? 1.5 : 0.75), s * 0.60, s * (d.tall ? 2.4 : 1.2));
        ctx.fillRect(-s * 0.45, -s * (d.tall ? 1.6 : 0.82), s * 0.90, s * 0.20);
        break;
      case 'stele':
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, s * 0.5); ctx.lineTo(-s * 0.26, -s * 1.1);
        ctx.lineTo(0, -s * 1.4); ctx.lineTo(s * 0.26, -s * 1.1);
        ctx.lineTo(s * 0.34, s * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
        break;
      case 'slab':
        ctx.fillRect(-s * 0.7, -s * 0.36, s * 1.4, s * 0.72);
        ctx.strokeRect(-s * 0.7, -s * 0.36, s * 1.4, s * 0.72);
        break;
      case 'crack':
        ctx.strokeStyle = biome.deco; ctx.lineWidth = 2 + t * 2;
        ctx.beginPath(); ctx.moveTo(-s, 0);
        ctx.lineTo(-s * 0.3, -s * 0.28); ctx.lineTo(s * 0.15, s * 0.22); ctx.lineTo(s, -s * 0.1);
        ctx.stroke();
        break;
      case 'ice':
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = k / 6 * Math.PI * 2, r = s * (0.5 + 0.28 * t);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        break;
      default: // shard
        ctx.beginPath();
        ctx.moveTo(-s * 0.5, s * 0.4); ctx.lineTo(0, -s * 0.9); ctx.lineTo(s * 0.5, s * 0.4);
        ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawGround(ctx, cam, vw, vh, game) {
    const C = CFG.CHUNK;
    const x0 = chunkOf(cam.x - vw / 2 - C, C);
    const x1 = chunkOf(cam.x + vw / 2 + C, C);
    const y0 = chunkOf(cam.y - vh / 2 - C, C);
    const y1 = chunkOf(cam.y + vh / 2 + C, C);
    const ox = vw / 2 - cam.x, oy = vh / 2 - cam.y;
    const reduced = !!FW.reduced;

    ctx.fillStyle = canvas().groundBase || '#080f17';
    ctx.fillRect(0, 0, vw, vh);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const ch = getChunk(cx, cy), b = visual(ch.bi);
        const sx = cx * C + ox, sy = cy * C + oy;
        ctx.fillStyle = b.ground;
        ctx.fillRect(sx, sy, C + 1, C + 1);
        ctx.strokeStyle = b.grid; ctx.lineWidth = 1;
        for (let k = 1; k < 4; k++) {
          const p = k * C / 4;
          ctx.beginPath();
          ctx.moveTo(sx + p, sy); ctx.lineTo(sx + p, sy + C);
          ctx.moveTo(sx, sy + p); ctx.lineTo(sx + C, sy + p);
          ctx.stroke();
        }
        ctx.strokeStyle = canvas().gridEdge || 'rgba(120,170,195,0.10)';
        ctx.strokeRect(sx + 0.5, sy + 0.5, C, C);
        for (const d of ch.decos) drawDeco(ctx, d, b, sx + d.x, sy + d.y, reduced);
      }
    }
    // 坐标原点标记：让玩家确认「世界有坐标、但没有边界」
    const zx = ox, zy = oy;
    if (zx > -40 && zx < vw + 40 && zy > -40 && zy < vh + 40) {
      ctx.strokeStyle = HCT_A(canvas().origin || '#F0B47A', 0.35); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(zx, zy, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zx - 24, zy); ctx.lineTo(zx + 24, zy);
      ctx.moveTo(zx, zy - 24); ctx.lineTo(zx, zy + 24); ctx.stroke();
    }
    // 冷调雾层
    const g = ctx.createLinearGradient(0, 0, 0, vh);
    g.addColorStop(0, canvas().fogTop || 'rgba(8,18,28,0.34)');
    g.addColorStop(0.5, HCT_A(canvas().groundBase || '#080F17', 0));
    g.addColorStop(1, canvas().fogBottom || 'rgba(6,14,22,0.48)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, vw, vh);
  }

  function drawMinimap(ctx, x, y, w, h, game) {
    const R = CFG.MINIMAP_CHUNKS, C = CFG.CHUNK;
    const span = (2 * R + 1) * C, sc = Math.min(w, h) / span;
    const pcx = chunkOf(game.player.x, C), pcy = chunkOf(game.player.y, C);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = canvas().minimapBg || 'rgba(8,16,24,0.82)'; ctx.fillRect(x, y, w, h);
    const cx0 = x + w / 2 - (game.player.x - pcx * C) * sc;
    const cy0 = y + h / 2 - (game.player.y - pcy * C) * sc;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const ch = getChunk(pcx + dx, pcy + dy);
        ctx.fillStyle = visual(ch.bi).ground;
        ctx.fillRect(cx0 + dx * C * sc, cy0 + dy * C * sc, C * sc + 1, C * sc + 1);
        ctx.strokeStyle = visual(ch.bi).grid; ctx.lineWidth = 1;
        ctx.strokeRect(cx0 + dx * C * sc, cy0 + dy * C * sc, C * sc, C * sc);
      }
    }
    for (const d of game.drops) {
      ctx.fillStyle = canvas().crystal || '#F0B47A';
      ctx.fillRect(x + w / 2 + (d.x - game.player.x) * sc - 1.5, y + h / 2 + (d.y - game.player.y) * sc - 1.5, 3, 3);
    }
    for (const e of game.enemies) {
      const px = x + w / 2 + (e.x - game.player.x) * sc;
      const py = y + h / 2 + (e.y - game.player.y) * sc;
      ctx.fillStyle = e.boss ? (canvas().boss || '#F0B47A') : (canvas().minimapEnemy || '#D2707A');
      ctx.beginPath(); ctx.arc(px, py, e.boss ? 4 : 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = canvas().minimapPlayer || '#A8E6FF';
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = HCT_A(canvas().minimapPlayer || '#A8E6FF', 0.55);
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = HCT_A(canvas().outline || '#A0C8DC', 0.35); ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.restore();
  }

  FW.World = { getChunk, biomeAt, drawGround, drawMinimap, clearCache() { cache.clear(); } };
})();
