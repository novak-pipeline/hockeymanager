// Photograph the club kit sheet (scripts/dev/kit-sheet/): every default-league club's crest and kits.
//   node scripts/dev/kit-sheet.mjs [--out=<dir>] [--views=sheet,sizes]
// Writes <out>/kit-sheet.png (default out: build/kits). Needs a build (npm run build) for the main
// process. Offscreen, muted, throwaway user data.
import { _electron } from 'playwright-core'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const OUT = args.out || join(root, 'build', 'kits')
mkdirSync(OUT, { recursive: true })
const data = join(root, '.cache', 'kit-sheet-userdata')
mkdirSync(data, { recursive: true })
const alias = Object.fromEntries(['domain', 'engine', 'data', 'calibrate', 'render2d', 'render3d', 'renderer'].map((n) => [`@${n}`, resolve(root, 'src', n)]))
const server = await createServer({ configFile: false, root, plugins: [react()], resolve: { alias }, cacheDir: join(root, '.cache', 'vite-kit-sheet'), server: { port: 5393, fs: { strict: false }, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.config.server.port}/scripts/dev/kit-sheet/index.html`
const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: data, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', ELECTRON_RENDERER_URL: `${base}?view=sizes` },
})
try {
  const win = await app.firstWindow()
  win.on('pageerror', (e) => console.error('✖', String(e)))
  win.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()) })
  for (const v of (args.views || 'sheet,sizes').split(',')) {
    const [name, extra = ''] = v.split('?')
    await win.goto(`${base}?view=${name}${extra ? `&${extra}` : ''}`)
    await win.waitForSelector('svg', { timeout: 60000 })
    // crest art and portraits load as images: let them land before the picture
    await win.waitForLoadState('networkidle').catch(() => {})
    const box = await win.evaluate(() => { const e = document.querySelector('#root > div'); const r = e.getBoundingClientRect(); return { w: Math.ceil(r.width), h: Math.ceil(r.height) } })
    await app.evaluate(({ BrowserWindow }, [w, h]) => { for (const b of BrowserWindow.getAllWindows()) b.setContentSize(w, h) }, [box.w, box.h])
    await win.waitForTimeout(2500)
    const file = join(OUT, name === 'sheet' ? 'kit-sheet.png' : `kit-${name}${extra ? '-' + extra.replace(/[^a-z0-9]+/gi, '_') : ''}.png`)
    await win.screenshot({ path: file, fullPage: true })
    console.log('▶', file)
  }
} finally { await app.close().catch(() => {}); await server.close() }
process.exit(0)
