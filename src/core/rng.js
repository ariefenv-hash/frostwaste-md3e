/* rng.js —— 确定性坐标哈希 + 可序列化的伪随机流。
   地形/装饰用坐标哈希（跨局一致）；战斗随机用可存 state 的 PRNG（跨续玩连续）。 */
(function () {
  const FW = (window.FW = window.FW || {});

  function hash2(x, y, seed) {
    // 整数坐标哈希；Math.imul 保证 32 位溢出行为在浏览器间一致。
    let h = (seed | 0) ^ 0x9e3779b9;
    h = Math.imul(h ^ (x | 0), 0x85ebca6b);
    h = Math.imul(h ^ (y | 0), 0xc2b2ae35);
    h ^= h >>> 15;
    h = Math.imul(h, 0x27d4eb2f);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  function hash3(x, y, z, seed) {
    return hash2(Math.imul(x | 0, 73856093) ^ Math.imul(z | 0, 83492791),
                 Math.imul(y | 0, 19349663) ^ (z | 0), seed);
  }

  function make(seed) {
    // mulberry32：state 是单个 32 位整数，存档只需存它即可完整续上随机序列。
    let s = (seed | 0) || 1;
    return {
      get state() { return s >>> 0; },
      set state(v) { s = (v | 0) || 1; },
      next() {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      range(a, b) { return a + this.next() * (b - a); },
      int(a, b) { return Math.floor(this.range(a, b + 1)); },
      pick(arr) { return arr[Math.floor(this.next() * arr.length)]; },
    };
  }

  function pickWeighted(weights, rnd) {
    let total = 0;
    for (const w of weights) total += Math.max(0, w);
    let r = rnd.next() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= Math.max(0, weights[i]);
      if (r <= 0) return i;
    }
    return weights.length - 1;
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, s) => a + (b - a) * s;
  // 负数安全的分块索引（不能用 |0 截断，负数会向零取整）。
  const chunkOf = (v, size) => Math.floor(v / size);

  FW.RNG = { hash2, hash3, make, pickWeighted, clamp, lerp, chunkOf };
})();
