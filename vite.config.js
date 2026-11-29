import { defineConfig } from 'vite';

// 全量 Vite 工程：单 module 入口，业务脚本与 CSS 均由 Vite 打包。
// 不再保留 file:// 双轨与 dual-track 复制插件；base './' 保证 Pages 项目子路径可用。
export default defineConfig({
  base: './',
  build: { target: 'es2020', outDir: 'dist', emptyOutDir: true, cssCodeSplit: false, assetsInlineLimit: 0 },
  server: { host: '0.0.0.0' },
});
