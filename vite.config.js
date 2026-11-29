/* vite.config.js —— Vite 壳 + file:// 直开双轨。
   源码用传统 <script src> 顺序加载 + 全局 FW 命名空间（不用 ES Module），
   因此同一份 index.html 既能被 Vite dev/preview 服务，也能被 file:// 双击打开。
   build 用空入口 + write:false：Vite 只负责起 dev server / 提供 npm 脚本，
   产物由 dual-track 插件把源码目录原样复制到 dist/，保证构建产物与源码同构。 */
import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

function dualTrack() {
  return {
    name: 'frostwaste-dual-track',
    apply: 'build',
    closeBundle() {
      const out = path.resolve(ROOT, 'dist');
      fs.rmSync(out, { recursive: true, force: true });
      fs.mkdirSync(out, { recursive: true });
      fs.cpSync(path.resolve(ROOT, 'js'), path.join(out, 'js'), { recursive: true });
      for (const f of ['index.html', 'styles.css', 'README.md', '设计决策说明.md']) {
        const src = path.resolve(ROOT, f);
        if (fs.existsSync(src)) fs.copyFileSync(src, path.join(out, f));
      }
      // 零外部素材：产物里没有任何图片 / 字体 / 音频 / 打包 chunk
      console.log('[dual-track] dist/ 已与源码同构，可直接 file:// 打开');
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [dualTrack()],
  server: { port: 5173, strictPort: false },
  build: {
    target: 'es2020',
    outDir: 'dist',
    emptyOutDir: true,
    write: false,
    rollupOptions: { input: path.resolve(ROOT, 'vite-entry.js') },
  },
});
