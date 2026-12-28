// Photograph the card sheet (scripts/dev/card-sheet/) in the real app's window: finishes, frames, portraits.
//   node scripts/dev/card-sheet.mjs --out=<dir> [--views=finishes,mixed,prints,names,rookie,legend,backs,portraits,pool?men=1@28] [--w=300] [--dpr=2] [--size=1400x520] [--fps] [--soft] [--mods=<folder holding mods/>]
// --soft draws without the graphics card. Needs a build (npm run build) for the main process. Offscreen, muted, throwaway user data.
import { _electron } from 'playwright-core'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const OUT = args.out || join(root, '.cache', 'sheet')
mkdirSync(OUT, { recursive: true })
const data = join(root, '.cache', 'sheet-userdata')
mkdirSync(data, { recursive: true })
const [W, H] = (args.size || '1400x520').split('x').map(Number)
const alias = Object.fromEntries(['domain', 'engine', 'data', 'calibrate', 'render2d', 'render3d', 'renderer'].map((n) => [`@${n}`, resolve(root, 'src', n)]))
const server = await createServer({ configFile: false, root, plugins: [react()], resolve: { alias }, cacheDir: join(root, '.cache', 'vite-sheet'), server: { port: 5391, fs: { strict: false }, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.config.server.port}/scripts/dev/card-sheet/index.html`
const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio', ...(args.dpr ? [`--force-device-scale-factor=${args.dpr}`] : []), '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(args.soft ? ['--disable-gpu'] : [])], cwd: args.mods || root,
  env: { ...process.env, HOCKEY_USER_DATA: data, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', ELECTRON_RENDERER_URL: `${base}?view=plain` },
})
try {
  const win = await app.firstWindow()
  win.setDefaultNavigationTimeout(180000)
  win.on('pageerror', (e) => console.error('✖', String(e)))
  win.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()) })
  await app.evaluate(({ BrowserWindow }, [w, h]) => { for (const b of BrowserWindow.getAllWindows()) b.setContentSize(w, h) }, [W, H])
  for (const v of (args.views || 'plain,finishes,rookie,legend,backs').split(/,(?=[a-z])/)) {
    const [name, extra = ''] = v.split('?')
    await win.goto(`${base}?view=${name}&w=${args.w || 300}${extra ? `&${extra}` : ''}`)
    await win.waitForSelector('.gc', { timeout: 60000 })
    await win.waitForTimeout(1200)
    await win.screenshot({ path: join(OUT, `${name}${extra ? `-${extra.replace(/\W+/g, '').slice(0, 40)}` : ''}.png`) })
    if (name === 'finishes') for (const [i, p] of [[1, [0.15, 0.2]], [2, [0.85, 0.7]]]) {
      // every card under the same light, from two sides
      await win.evaluate(([x, y]) => { for (const e of document.querySelectorAll('.gc')) { e.style.setProperty('--px', x); e.style.setProperty('--py', y); e.style.setProperty('--lit', '1') } }, p)
      await win.waitForTimeout(500)
      await win.screenshot({ path: join(OUT, `${name}-tilt${i}.png`) })
    }
    if (args.fps) {
      const f = await win.evaluate(() => new Promise((done) => { let k = 0; const t = performance.now(); const el = document.querySelector('#root > div'); const go = () => { k++; el.scrollTop += 2; if (performance.now() - t < 3000) requestAnimationFrame(go); else done(Math.round((k / (performance.now() - t)) * 1000)) }; requestAnimationFrame(go) }))
      console.log(name, 'fps while scrolling', f)
    }
    console.log('▶', name)
  }
} finally { await app.close().catch(() => {}); await server.close() }
process.exit(0)
