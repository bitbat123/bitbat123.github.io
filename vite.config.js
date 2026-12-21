import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 主页部署在域名根路径：https://bitbat123.github.io/
// 拆包：单文件太大会让 CDN 限速下几乎打不开，拆开后可并行下载
export default defineConfig({
  base: '/',
  plugins: [react()],
  build: {
    modulePreload: {
      // 大块依赖（CloudBase / Monaco）不预加载：先让页面画出来，用到时再拉
      resolveDependencies: (f, deps) => deps.filter((d) => !/cloudbase|monaco/i.test(d)),
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('monaco-editor') || id.includes('@monaco-editor')) return 'monaco';
          if (id.includes('@cloudbase')) return 'cloudbase';
          if (id.includes('marked') || id.includes('dompurify')) return 'md';
          if (id.includes('react-dom') || /node_modules[\\/]react[\\/]/.test(id) || id.includes('scheduler')) return 'react';
          return 'vendor';
        },
      },
    },
    chunkSizeWarningLimit: 4096,
  },});