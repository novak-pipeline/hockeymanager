// Walk the card packs in the REAL built app: open a sealed pack, browse the binder, save, reload.
//   node scripts/dev/cards-snap.mjs --userdata=<scratch dir with saves/> --out=<dir> [--clip] [--theme=cup] [--size=1600x900] [--reduced] [--office]
// Make the scratch save with src/engine/career/cardPacks.harness.test.ts (CARD_SAVE). Same safety as the
// office capture: scratch HOCKEY_USER_DATA, offscreen, muted, the real saves fingerprinted before and after.
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const OUT = args.out || join(root, '.cache', 'cards')
if (!args.userdata || !existsSync(join(args.userdata, 'saves'))) { console.error('need --userdata=<scratch dir containing saves/>'); process.exit(2) }
const [W, H] = (args.size || '1600x900').split('x').map(Number)
const REAL = join(process.env.APPDATA || '', 'hockey-manager', 'saves')
const fp = () => (existsSync(REAL) ? JSON.stringify(readdirSync(REAL).map((f) => [f, createHash('sha1').update(readFileSync(join(REAL, f))).digest('hex')])) : '')
mkdirSync(OUT, { recursive: true })
const before = fp()
const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
  // --mods=<folder holding mods/>: where mod faces are read from (default: this checkout)
  cwd: args.mods || root,
  env: { ...process.env, HOCKEY_USER_DATA: args.userdata, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }, [w, h]) => { for (const b of BrowserWindow.getAllWindows()) { b.webContents.setAudioMuted(true); b.setContentSize(w, h) } }, [W, H])
  if (args.reduced) await win.emulateMedia({ reducedMotion: 'reduce' })
  const errors = []
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  const shot = async (name) => { await win.screenshot({ path: join(OUT, `${name}.png`) }); console.log('▶', name) }
  const load = async () => {
    await win.waitForSelector('.title-menu', { timeout: 60000 })
    await win.click('.title-item:has-text("Load career")')
    await win.waitForSelector('.savemgr', { timeout: 10000 })
    await win.click('.savemgr-actions button:has-text("Load")')
    await win.waitForSelector('.sidebar', { timeout: 180000 })
    await win.waitForTimeout(2000)
    for (let i = 0; i < 3; i++) if (await win.locator('.wr-close').count()) { await win.click('.wr-close'); await win.waitForTimeout(700) }
  }
  const binder = async () => { await win.click('.sidebar-item:has-text("Card Binder")'); await win.waitForSelector('.bn', { timeout: 20000 }); await win.waitForTimeout(700) }
  const phase = () => win.evaluate(() => { const e = document.querySelector('.po'); return e ? [e.dataset.phase, Number(e.dataset.at)] : null })
  const until = async (want, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const p = await phase(); if (p && want(p)) return p; await win.waitForTimeout(25) } throw new Error('opening stuck at ' + JSON.stringify(await phase())) }
  await load()
  await shot('00-home')
  await win.click('.sidebar-item:has-text("Inbox")'); await win.waitForTimeout(900); await shot('01-inbox')
  await binder(); await shot('02-binder')
  const packs = await win.locator('.bn-pack').count()
  console.log('sealed packs:', packs)
  if (packs > 0) {
    const pick = args.theme ? win.locator(`.bn-pack:has(.why b:text-is("${args.theme}"))`).first() : win.locator('.bn-pack').first()
    await pick.scrollIntoViewIfNeeded(); await pick.click()
    await until(([p]) => p === 'sealed'); await win.waitForTimeout(900); await shot('03-sealed')
    let rec = null
    if (args.clip) {
      const dir = join(OUT, 'clip'); mkdirSync(dir, { recursive: true })
      const cdp = await win.context().newCDPSession(win)
      const { writeFileSync } = await import('node:fs')
      const stamps = []
      cdp.on('Page.screencastFrame', (f) => {
        writeFileSync(join(dir, `f${String(stamps.length).padStart(4, '0')}.jpg`), Buffer.from(f.data, 'base64'))
        stamps.push(Math.round(f.metadata.timestamp * 1000))
        void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
      })
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 })
      // frames and their times, for ffmpeg's concat list
      rec = async () => {
        await cdp.send('Page.stopScreencast')
        writeFileSync(join(dir, 'list.txt'), stamps.map((t, i) => `file 'f${String(i).padStart(4, '0')}.jpg'\nduration ${(((stamps[i + 1] ?? t + 400) - t) / 1000).toFixed(3)}`).join('\n'))
        console.log('clip frames', stamps.length, 'ms', stamps[stamps.length - 1] - stamps[0])
      }
      await win.waitForTimeout(900)
    }
    await win.keyboard.press('Space')
    await until(([p]) => p === 'tearing'); await win.waitForTimeout(700); if (!rec) await shot('04-tear')
    await until(([p]) => p === 'dealt'); await win.waitForTimeout(750); if (!rec) await shot('05-dealt')
    for (let i = 0; i < 5; i++) {
      await win.keyboard.press('Space')
      const p = await until(([ph, at]) => at === i && (ph === 'charge' || ph === 'up'))
      if (p[0] === 'charge' && !rec) { await win.waitForTimeout(420); await shot(`06-card${i + 1}-charge`) }
      await until(([ph, at]) => at === i && ph === 'up'); await win.waitForTimeout(i === 4 && !rec ? 260 : 120)
      if (!rec) await shot(`06-card${i + 1}-turning`)
      await win.waitForTimeout(rec ? 1150 : 900); if (!rec) await shot(`06-card${i + 1}-up`)
    }
    await win.keyboard.press('Space'); await until(([p]) => p === 'done'); await win.waitForTimeout(rec ? 1800 : 900)
    if (rec) await rec()
    await shot('07-all-five')
    await win.click('.po-done button'); await win.waitForTimeout(900)
    console.log('day unchanged, opening closed:', (await phase()) === null)
  }
  await shot('08-binder-after')
  await win.locator('.bn-cell').first().click(); await win.waitForTimeout(500)
  const box = await win.locator('.cd .gc').first().boundingBox()
  if (box) { await win.mouse.move(box.x + box.width * 0.66, box.y + box.height * 0.3); await win.waitForTimeout(350) }
  await shot('09-detail')
  await win.keyboard.press('ArrowRight'); await win.waitForTimeout(350); await shot('10-detail-next'); await win.keyboard.press('Escape')
  await win.selectOption('select[aria-label="Sort by"]', 'trend'); await win.waitForTimeout(300); await shot('11-by-trend')
  await win.click('.bn-tab:has-text("Sets")'); await win.waitForTimeout(400); await shot('12-sets')
  await win.locator('.bn-set:not(.done) button:has-text("Chase this set")').first().click(); await win.waitForSelector('.bn-set.chased'); await win.waitForTimeout(300); await shot('12-sets-chased')
  await win.click('.bn-tab:has-text("Missions")'); await win.waitForTimeout(300); await shot('12-missions')
  await win.click('.bn-tab:has-text("Office archive")'); await win.waitForTimeout(300); await shot('13-archive')
  await win.click('.bn-tab:has-text("Cards (")')
  const count = () => win.evaluate(() => [document.querySelector('.bn-top p')?.textContent, document.querySelector('.bn-figs b')?.textContent, document.querySelectorAll('.bn-pack').length])
  const was = await count()
  // save over the slot, go round the loader, and compare
  await win.click('button[aria-label="Save career"], button[title^="Save"], button:has-text("Save")').catch(() => {})
  await win.waitForTimeout(800); await shot('14-save')
  // load that save back through the save manager and compare the binder
  await win.click('button:text-is("Saves")'); await win.waitForSelector('.savemgr', { timeout: 10000 }); await win.waitForTimeout(400)
  const row = win.locator('.savemgr-list > *').filter({ hasNotText: /autosave/i }).filter({ has: win.locator('button:has-text("Load")') }).first()
  await row.locator('button:has-text("Load")').click(); await win.waitForSelector('.savemgr', { state: 'detached', timeout: 90000 }); await win.waitForTimeout(1500)
  await binder()
  const now = await count()
  console.log(JSON.stringify(was) === JSON.stringify(now) ? '✔ binder the same after save and load' : '✖ binder changed after reload', JSON.stringify(was), JSON.stringify(now))
  if (args.office) {
    await win.keyboard.press('Escape'); await win.waitForTimeout(300)
    await win.click('button[aria-label="Open the office"]'); await win.waitForSelector('.office-top', { timeout: 120000 }); await win.waitForTimeout(2500)
    await win.click('.office-btn:has-text("Binder")'); await win.waitForTimeout(900); await shot('15-office-binder')
  }
  console.log('console errors:', errors.length ? errors.slice(0, 8).join('\n') : 'none')
} catch (e) {
  console.error('✖', e instanceof Error ? e.message : e)
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
  console.log(before === fp() ? '✔ real saves untouched' : '✖ REAL SAVES CHANGED')
}
