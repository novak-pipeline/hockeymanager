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
const types = { '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.json': 'application/json', '.png': 'image/png' }

export default defineConfig({
  root: here,
  cacheDir: resolve(tmpdir(), 'the-show-office-harness-vite'),
  resolve: { alias: { '@render3d': resolve(root, 'src/render3d') } },
  server: { fs: { allow: [root] } },
  plugins: [{
    name: 'office-assets',
    configureServer(server) {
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
