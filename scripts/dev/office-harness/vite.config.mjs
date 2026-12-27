// Standalone dev harness for The Office prototype (no Electron, no worker).
//   npx vite --config scripts/dev/office-harness/vite.config.mjs --port 5181
// The baked GLB, env map and manifest are NOT in the repo (Poly Haven CC0 props + the owner's
// look decision): they are served from OFFICE_ASSETS (default K:/office-lab/export) under /office-assets/.
// Query params: ?shot=hero|computer|phone|trophies|door  &w=1920&h=1080  &exposure= &bake= &env= &window= &bloom=
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { defineConfig } from 'vite'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../..')
const assets = process.env.OFFICE_ASSETS || 'K:/office-lab/export'
const arenaAssets = `${(process.env.ARENA_LAB || 'K:/arena-lab').replace(/\\/g, '/')}/export`
const types = { '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' }

export default defineConfig({
  root: here,
  cacheDir: resolve(tmpdir(), 'the-show-office-harness-vite'),
  resolve: { alias: Object.fromEntries(['render3d', 'render2d', 'domain', 'engine', 'data'].map((d) => [`@${d}`, resolve(root, 'src', d)])) },
  server: { fs: { allow: [root] } },
  plugins: [{
    name: 'office-assets',
    configureServer(server) {
      // the arena art for the window (npm run build:arena), read-only
      server.middlewares.use('/arena-assets', (req, res, next) => {
        const name = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '')
        if (!/^[a-z_]{1,24}\.(json|png|jpg)$/.test(name)) return next()
        const f = resolve(arenaAssets, name)
        if (!existsSync(f)) return next()
        res.setHeader('Content-Type', types[f.slice(f.lastIndexOf('.'))] || 'application/octet-stream')
        createReadStream(f).pipe(res)
      })
      server.middlewares.use('/office-assets', (req, res, next) => {
        const f = resolve(assets, '.' + decodeURIComponent((req.url || '/').split('?')[0]))
        if (!f.startsWith(resolve(assets)) || !existsSync(f) || !statSync(f).isFile()) return next()
        const ext = f.slice(f.lastIndexOf('.'))
        res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
        res.setHeader('Cache-Control', 'no-store')
        createReadStream(f).pipe(res)
      })
    },
  }],
})
