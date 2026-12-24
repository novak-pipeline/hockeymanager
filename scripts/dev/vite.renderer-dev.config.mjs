// Renderer-only Vite dev server (no Electron) for UI harness pages, e.g.
//   npx vite --config scripts/dev/vite.renderer-dev.config.mjs
//   → http://localhost:5179/dev/broadcast-harness.html
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const r = (p) => resolve(import.meta.dirname, '..', '..', p)

export default defineConfig({
  root: r('src/renderer'),
  ...(process.env.DEV_CACHE_DIR ? { cacheDir: process.env.DEV_CACHE_DIR } : {}),
  resolve: {
    alias: {
      '@domain': r('src/domain'),
      '@engine': r('src/engine'),
      '@data': r('src/data'),
      '@calibrate': r('src/calibrate'),
      '@render2d': r('src/render2d'),
      '@render3d': r('src/render3d'),
      '@renderer': r('src/renderer'),
    },
  },
  assetsInclude: ['**/*.glb'],
  worker: { format: 'es' },
  // (`vite build` with this config: the match screen as the shipped app runs it, for app-frames.mjs)
  build: { target: 'esnext', minify: false, rollupOptions: { input: r('src/renderer/dev/broadcast-harness.html') } },
  plugins: [react()],
  // (the arena art lives outside the repo, npm run build:arena)
  server: { port: 5179, strictPort: true, fs: { allow: [r('.'), r('../../../node_modules'), `${(process.env.ARENA_LAB || 'K:/arena-lab').replace(/\\/g, '/')}/export`, ...(process.env.DEV_FS_ALLOW ? [process.env.DEV_FS_ALLOW] : [])] } },
})
