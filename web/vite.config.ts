import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 构建时生成管理后台 PWA 的 Service Worker：每次构建写入新的缓存版本号，客户端据此提示「发现新版本」
function adminServiceWorker() {
  return {
    name: 'zz-admin-sw',
    apply: 'build',
    generateBundle() {
      const tpl = fs.readFileSync(path.resolve(__dirname, 'sw-template.js'), 'utf8');
      const version = `${Date.now()}`;
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: tpl.replace('__CACHE_VERSION__', version),
      });
    },
  };
}

export default defineConfig({
  base: '/admin/',
  plugins: [vue(), adminServiceWorker()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false },
    },
  },
  build: {
    outDir: path.resolve(__dirname, '../public/admin'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          echarts: ['echarts'],
          vue: ['vue', 'vue-router'],
        },
      },
    },
  },
});
