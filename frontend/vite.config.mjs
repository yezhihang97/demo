import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { quizPageTitles, quizPaths } from './src/catalog.mjs';
import { quizRedirect } from './static.mjs';

const quizDevelopmentPages = {
  name: 'wanxiang-quiz-pages',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      const url = new URL(req.url, 'http://localhost');
      const redirect = quizRedirect(url.pathname);
      if (redirect) {
        res.writeHead(308, { Location: redirect + url.search }).end();
        return;
      }
      if (url.pathname === quizPaths.home || Object.hasOwn(quizPageTitles, url.pathname)) {
        req.url = '/test/index.html' + url.search;
      }
      next();
    });
  }
};

export default defineConfig({
  root: fileURLToPath(new URL('./', import.meta.url)),
  appType: 'mpa',
  publicDir: 'assets',
  plugins: [vue(), quizDevelopmentPages],
  build: {
    // The picker only needs six thumbnails and one full preview at a time.
    assetsInlineLimit(path) {
      if (path.replaceAll('\\', '/').includes('/src/smoke/art/')) return false;
    },
    rollupOptions: {
      input: ['index.html', 'test/index.html', 'smoke/index.html'].map(path => fileURLToPath(new URL(path, import.meta.url)))
    }
  },
  server: {
    host: '127.0.0.1',
    proxy: { '/api': { target: 'http://127.0.0.1:' + (process.env.BACKEND_PORT || 8787), changeOrigin: false } }
  }
});
