// Film a pack opening with made-up cards, silent and offscreen: no save and no build needed.
//   node scripts/dev/pack-film.mjs --out=<dir> [--shots=wraps,binder,3,holo,prism,gold,one,cup] [--theme=opening] [--clip] [--drag] [--reduced] [--soft] [--size=1280x720]
// Each shot name is the best card of the pack (0–3 a plain tier, a finish, or cup). --clip also writes <shot>/f*.jpg + list.txt for
// ffmpeg's concat demuxer. --soft draws without the graphics card. Runs a bare Electron window of its own; it never opens the game or its data.
import { _electron } from 'playwright-core'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const OUT = resolve(args.out || join(root, '.cache', 'pack-film'))
mkdirSync(OUT, { recursive: true })
const [W, H] = (args.size || '1280x720').split('x').map(Number)
const alias = Object.fromEntries(['domain', 'engine', 'data', 'calibrate', 'render2d', 'render3d', 'renderer'].map((n) => [`@${n}`, resolve(root, 'src', n)]))
const server = await createServer({ configFile: false, root, plugins: [react()], resolve: { alias }, cacheDir: join(OUT, 'vite'), server: { port: 5397, fs: { strict: false }, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.config.server.port}/scripts/dev/card-sheet/pack.html`
const main = join(OUT, 'main.cjs')
writeFileSync(main, `const { app, BrowserWindow } = require('electron'); app.commandLine.appendSwitch('mute-audio')
app.whenReady().then(() => { const w = new BrowserWindow({ show: false, width: ${W}, height: ${H}, useContentSize: true, webPreferences: { offscreen: true, backgroundThrottling: false } }); w.webContents.setAudioMuted(true); w.webContents.setFrameRate(60); w.loadURL('about:blank') })`)
const app = await _electron.launch({ args: [main, `--user-data-dir=${join(OUT, 'ud')}`, '--mute-audio', ...(args.soft ? ['--disable-gpu'] : [])], timeout: 180000 })
try {
  const win = await app.firstWindow({ timeout: 180000 })
  win.setDefaultTimeout(240000)
  win.on('pageerror', (e) => console.error('✖', String(e)))
  win.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()) })
  if (args.reduced) await win.emulateMedia({ reducedMotion: 'reduce' })
  const phase = () => win.evaluate(() => { const e = document.querySelector('.po'); return e ? [e.dataset.phase, Number(e.dataset.at)] : null })
  const until = async (want, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { const p = await phase(); if (p && want(p)) return p; await win.waitForTimeout(20) } throw new Error('stuck at ' + JSON.stringify(await phase())) }
  for (const s of (args.shots || 'wraps,3').split(',')) {
    if (s === 'wraps') {
      await win.goto(`${base}?view=wraps&w=${args.w || 178}`); await win.waitForSelector('.pk'); await win.waitForTimeout(1500)
      await win.screenshot({ path: join(OUT, 'wraps.png') }); console.log('▶ wraps'); continue
    }
    if (s === 'binder') {
      const snap = async (n) => { await win.waitForTimeout(500); await win.screenshot({ path: join(OUT, `binder-${n}.png`) }); console.log('▶ binder', n) }
      await win.goto(`${base}?view=binder&best=one`); await win.waitForSelector('.bn-cell'); await snap('cards')
      await win.click('.bn-tab:has-text("Sets")'); await snap('sets')
      await win.click('.pocket button'); await win.waitForSelector('.cd'); await snap('card'); await win.keyboard.press('Escape')
      await win.click('.bn-tab:has-text("Cards")'); await win.click('.bn-front .bn-cell'); await win.waitForSelector('.cd'); await snap('one')
      continue
    }
    const dir = join(OUT, `${args.theme || 'opening'}-${s}${args.reduced ? '-reduced' : ''}`)
    mkdirSync(dir, { recursive: true })
    await win.goto(`${base}?theme=${args.theme || 'opening'}&best=${s}`)
    await until(([p]) => p === 'sealed', 240000); await win.waitForTimeout(1200)
    let stop = null
    if (args.clip) {
      const cdp = await win.context().newCDPSession(win), stamps = []
      cdp.on('Page.screencastFrame', (f) => {
        writeFileSync(join(dir, `f${String(stamps.length).padStart(4, '0')}.jpg`), Buffer.from(f.data, 'base64')); stamps.push(Math.round(f.metadata.timestamp * 1000))
        void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
      })
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 })
      stop = async () => {
        await cdp.send('Page.stopScreencast')
        writeFileSync(join(dir, 'list.txt'), stamps.map((t, i) => `file 'f${String(i).padStart(4, '0')}.jpg'\nduration ${(((stamps[i + 1] ?? t + 400) - t) / 1000).toFixed(3)}`).join('\n'))
        console.log('  frames', stamps.length, 'ms', stamps[stamps.length - 1] - stamps[0])
      }
    }
    const shot = async (n) => { if (!stop) await win.screenshot({ path: join(dir, `${n}.png`) }) }
    await shot('01-sealed')
    const t0 = Date.now()
    if (args.drag) {
      // by hand: let go early (it closes again), then all the way
      const b = await win.locator('.po-pack').boundingBox(), y = b.y + b.height * 0.1
      const tear = () => win.evaluate(() => Number(getComputedStyle(document.querySelector('.po-pack')).getPropertyValue('--tear')).toFixed(2))
      const pull = async (to) => { await win.mouse.move(b.x + 6, y); await win.mouse.down(); for (let k = 1; k <= 12; k++) { await win.mouse.move(b.x + 6 + (b.width * to * k) / 12, y); await win.waitForTimeout(16) } }
      await pull(0.3); console.log('  pulled', await tear(), await phase()); await shot('01-half'); await win.mouse.up(); await win.waitForTimeout(900); console.log('  let go', await tear(), await phase())
      await pull(0.85); await win.mouse.up()
    } else await win.keyboard.press('Space')
    if (!stop && !args.reduced) for (let k = 0; k < 6; k++) { await shot(`02-tear-${k}`); if ((await phase())[0] === 'dealt') break; await win.waitForTimeout(90) }
    await until(([p]) => p === 'dealt'); console.log('  dealt after', Date.now() - t0); await win.waitForTimeout(700); await shot('03-dealt')
    for (let i = 0; i < 5; i++) {
      await win.keyboard.press('Space')
      const p = await until(([ph, at]) => at === i && (ph === 'charge' || ph === 'up'))
      if (p[0] === 'charge' && !stop) for (let k = 0; k < 4 && (await phase())[0] === 'charge'; k++) { await win.waitForTimeout(260); await shot(`04-card${i + 1}-charge${k}`) }
      await until(([ph, at]) => at === i && ph === 'up'); await win.waitForTimeout(200); if (i > 2) await shot(`05-card${i + 1}-turning`)
      await win.waitForTimeout(1100); if (i === 0 || i > 2) await shot(`05-card${i + 1}-up`)
    }
    if (args.clip) await win.waitForTimeout(900)
    await win.keyboard.press('Space'); await until(([p]) => p === 'done'); await win.waitForTimeout(1300); await shot('06-done')
    if (stop) await stop()
    console.log('▶', s)
  }
} catch (e) { console.error('✖', e instanceof Error ? e.message : e); process.exitCode = 1 } finally { await app.close().catch(() => {}); await server.close() }
process.exit(process.exitCode ?? 0)
