// Card packs round two in the REAL built app: rare finishes in the binder, a pack with a rare finish, Rookie
// Card and legend fronts and backs, and All Careers across several saves.
//   node scripts/dev/card-finishes-snap.mjs --userdata=<scratch dir with saves/> --out=<dir> [--names="First save,Second save"] [--clip] [--packs=1] [--reduced] [--mods=<folder holding mods/>]
// Loads every named save in turn (each files its cards), then films the last one. Same safety as cards-snap.mjs.
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const OUT = args.out || join(root, '.cache', 'finishes')
if (!args.userdata || !existsSync(join(args.userdata, 'saves'))) { console.error('need --userdata=<scratch dir containing saves/>'); process.exit(2) }
const REAL = join(process.env.APPDATA || '', 'hockey-manager')
const fp = () => {
  const one = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).filter((f) => f.isFile() && (d.endsWith('saves') || f.name.startsWith('card-collection'))).map((f) => [f.name, createHash('sha1').update(readFileSync(join(d, f.name))).digest('hex')]) : [])
  return JSON.stringify([one(REAL), one(join(REAL, 'saves'))])
}
mkdirSync(OUT, { recursive: true })
const before = fp()
const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
  cwd: args.mods || root,
  env: { ...process.env, HOCKEY_USER_DATA: args.userdata, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const b of BrowserWindow.getAllWindows()) { b.webContents.setAudioMuted(true); b.setContentSize(1600, 900) } })
  if (args.reduced) await win.emulateMedia({ reducedMotion: 'reduce' })
  const errors = []
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  const shot = async (name) => { await win.screenshot({ path: join(OUT, `${name}.png`) }); console.log('▶', name) }
  const calm = async () => { for (let i = 0; i < 4; i++) if (await win.locator('.wr-close').count()) { await win.click('.wr-close'); await win.waitForTimeout(700) } }
  const load = async (name) => {
    const inGame = await win.locator('.sidebar').count()
    if (inGame) await win.click('button:text-is("Saves")')
    else { await win.waitForSelector('.title-menu', { timeout: 60000 }); await win.click('.title-item:has-text("Load career")') }
    await win.waitForSelector('.savemgr', { timeout: 10000 }); await win.waitForTimeout(500)
    await win.locator('.savemgr-list > *').filter({ hasText: name }).filter({ has: win.locator('button:has-text("Load")') }).first().locator('button:has-text("Load")').click()
    await win.waitForSelector('.savemgr', { state: 'detached', timeout: 180000 })
    await win.waitForSelector('.sidebar', { timeout: 180000 }); await win.waitForTimeout(2500); await calm()
  }
  const binder = async () => { await win.click('.sidebar-item:has-text("Card Binder")'); await win.waitForSelector('.bn', { timeout: 20000 }); await win.waitForTimeout(900) }
  const tab = async (t) => { await win.click(`.bn-tab:has-text("${t}")`); await win.waitForTimeout(700) }
  const phase = () => win.evaluate(() => { const e = document.querySelector('.po'); return e ? [e.dataset.phase, Number(e.dataset.at)] : null })
  const until = async (want, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { const p = await phase(); if (p && want(p)) return p; await win.waitForTimeout(25) } throw new Error('opening stuck at ' + JSON.stringify(await phase())) }
  const names = (args.names || 'Fictional career,Main career').split(',')
  for (const n of names) { await load(n); await binder(); await shot(`binder-${n.replace(/\W+/g, '-').toLowerCase()}`) }

  // a card up close, the light carried across it
  const sweep = async (ms, loops = 1) => {
    const b = await win.locator('.cd .gc').first().boundingBox()
    for (const t0 = Date.now(); Date.now() - t0 < ms;) { const t = ((Date.now() - t0) / ms) * Math.PI * 2 * loops; await win.mouse.move(b.x + b.width * (0.5 + 0.44 * Math.sin(t)), b.y + b.height * (0.45 + 0.36 * Math.sin(t * 0.5 + 0.6))); await win.waitForTimeout(12) }
  }

  let rec = null
  if (args.clip) {
    const dir = join(OUT, 'clip'); mkdirSync(dir, { recursive: true })
    const cdp = await win.context().newCDPSession(win)
    const stamps = []
    cdp.on('Page.screencastFrame', (f) => {
      writeFileSync(join(dir, `f${String(stamps.length).padStart(4, '0')}.jpg`), Buffer.from(f.data, 'base64'))
      stamps.push(Math.round(f.metadata.timestamp * 1000))
      void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    })
    rec = {
      start: () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 }),
      stop: async () => {
        await cdp.send('Page.stopScreencast')
        writeFileSync(join(dir, 'list.txt'), stamps.map((t, i) => `file 'f${String(i).padStart(4, '0')}.jpg'\nduration ${(((stamps[i + 1] ?? t + 400) - t) / 1000).toFixed(3)}`).join('\n'))
        console.log('clip frames', stamps.length, 'ms', stamps[stamps.length - 1] - stamps[0])
      },
    }
  }
  const finishes = ['holo', 'prism', 'gold', 'one']
  for (const [i, f] of finishes.entries()) {
    await win.selectOption('select[aria-label="Finish"]', f); await win.waitForTimeout(350)
    if (!(await win.locator('.bn-cell').count())) { console.log('no', f, 'card'); continue }
    await win.locator('.bn-cell').first().click(); await win.waitForSelector('.cd .gc')
    if (rec) { if (i === 0) { await win.waitForTimeout(400); await rec.start() } await sweep(2200); continue }
    const b = await win.locator('.cd .gc').first().boundingBox()
    for (const [k, x, y] of [['a', 0.2, 0.25], ['b', 0.82, 0.7]]) { await win.mouse.move(b.x + b.width * x, b.y + b.height * y); await win.waitForTimeout(600); await shot(`finish-${f}-${k}`) }
    await win.keyboard.press('Escape')
  }
  if (rec) await win.keyboard.press('Escape')
  await win.selectOption('select[aria-label="Finish"]', '')

  if (!rec) {
    for (const [name, label] of [['rookie', 'Rookie cards'], ['legend', 'Legends'], ['signed', 'Signed']]) {
      const value = await win.evaluate((l) => [...document.querySelectorAll('select[aria-label="Set"] option')].find((o) => o.textContent.startsWith(l))?.value, label)
      if (!value) { console.log('no', label); continue }
      await win.selectOption('select[aria-label="Set"]', value); await win.waitForTimeout(500); await shot(`set-${name}`)
      await win.locator('.bn-cell').first().click(); await win.waitForTimeout(900); await shot(`${name}-front-back`)
      await win.keyboard.press('ArrowRight'); await win.waitForTimeout(700); await shot(`${name}-front-back-2`)
      await win.keyboard.press('Escape')
    }
    await win.selectOption('select[aria-label="Set"]', '')
  }

  // the pack
  const sealed = await win.locator('.bn-pack').count()
  console.log('sealed packs', sealed)
  for (let k = 0; k < Math.min(sealed, Number(args.packs || 1)); k++) {
    const tag = k ? `pack${k + 1}-` : ''
    await win.locator('.bn-pack').first().scrollIntoViewIfNeeded(); await win.locator('.bn-pack').first().click()
    await until(([p]) => p === 'sealed'); await win.waitForTimeout(500)
    await win.keyboard.press('Space'); await until(([p]) => p === 'dealt'); await win.waitForTimeout(500)
    for (let i = 0; i < 5; i++) {
      await win.keyboard.press('Space')
      const p = await until(([ph, at]) => at === i && (ph === 'charge' || ph === 'up'))
      if (p[0] === 'charge' && !rec) for (const ms of [300, 600, 601]) { await win.waitForTimeout(ms); if ((await phase())[0] === 'charge') await shot(`${tag}open-${i + 1}-tell-${ms}`) }
      await until(([ph, at]) => at === i && ph === 'up')
      const last = i === 4
      await win.waitForTimeout(rec ? (last ? 900 : 350) : 900)
      if (!rec) await shot(`${tag}open-${i + 1}-up`)
      if (last && rec) { const s = { x: 640 * 1.25, y: 290 * 1.25 }; for (const t0 = Date.now(); Date.now() - t0 < 2200;) { const t = (Date.now() - t0) / 1000; await win.mouse.move(s.x + Math.sin(t * 3.4) * 130, s.y + Math.cos(t * 2.6) * 150); await win.waitForTimeout(12) } }
    }
    await win.keyboard.press('Space'); await until(([p]) => p === 'done'); await win.waitForTimeout(rec ? 900 : 900)
    if (rec) { await rec.stop(); rec = null }
    await shot(`${tag}open-done`)
    await win.click('.po-done button'); await win.waitForTimeout(900)
  }
  await tab('All Careers'); await win.waitForSelector('.ac-top', { timeout: 20000 }); await win.waitForTimeout(800); await shot('all-careers')
  const count = () => win.evaluate(() => document.querySelector('.ac-figs dd').textContent)
  const was = await count()
  if (await win.locator('.ac-shelf button').count() > 2) {
    await win.locator('.ac-shelf button').nth(2).click(); await win.waitForTimeout(500); await shot('all-careers-one')
    await win.locator('.bn-cell').first().click(); await win.waitForTimeout(900); await shot('all-careers-detail'); await win.keyboard.press('Escape')
  }
  // load an old save again: nothing is filed twice
  await load(names[names.length - 1]); await binder(); await tab('All Careers'); await win.waitForSelector('.ac-top'); await win.waitForTimeout(600)
  console.log((await count()) === was ? '✔ the same number of cards after loading the save again' : '✖ cards were filed twice', was, await count())
  console.log('console errors:', errors.length ? errors.slice(0, 8).join('\n') : 'none')
} catch (e) {
  console.error('✖', e instanceof Error ? e.message : e)
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
  console.log(before === fp() ? '✔ real saves untouched' : '✖ REAL SAVES CHANGED')
}
