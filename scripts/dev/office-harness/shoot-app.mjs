// Screenshot The Office in the REAL built app, opened from a loaded career (docs/THE-OFFICE.md).
//   node scripts/dev/office-harness/shoot-app.mjs --userdata=<scratch dir with saves/> --out=<dir>
// Safety (memory: owner-saves isolation): the real saves are SHA1-fingerprinted before and after;
// the app runs on HOCKEY_USER_DATA=<scratch> with HOCKEY_OFFSCREEN=1 (no window on any screen),
// launched only from this checkout's own out/ with its node_modules; the app is always closed.
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const userData = args.userdata
const OUT = args.out || join(root, '.cache', 'office-phase1')
if (!userData || !existsSync(join(userData, 'saves'))) { console.error('need --userdata=<scratch dir containing saves/>'); process.exit(2) }
const REAL_SAVES = join(process.env.APPDATA || '', 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fp = () => (existsSync(REAL_SAVES) ? Object.fromEntries(readdirSync(REAL_SAVES).map((f) => [f, sha1(join(REAL_SAVES, f))])) : {})
{
  const { createRequire } = await import('node:module')
  const req = createRequire(join(root, 'out', 'main', 'index.js'))
  const missing = ['electron', 'electron-updater'].filter((m) => { try { req.resolve(m); return false } catch { return true } })
  if (!existsSync(join(root, 'out', 'main', 'index.js')) || missing.length) { console.error('preflight failed: build out/ and junction node_modules', missing); process.exit(2) }
}
mkdirSync(OUT, { recursive: true })
const before = fp()
const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
  cwd: root,
  // --noart: point the art search at an empty folder to prove the fallback (normal UI, no crash)
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_VIEWER_PROBE: '1', HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', ...(args.noart ? { OFFICE_LAB: join(userData, 'no-office-art') } : {}) },
})
const shot = async (win, name) => { await win.screenshot({ path: join(OUT, `${name}.png`) }); console.log('▶', name) }
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1600, 900) } })
  const errors = []
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr', { timeout: 10000 })
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForSelector('button[aria-label="Open the office"]', { timeout: 180000 })
  await win.waitForTimeout(2500)
  // a pending Season Wrapped plays on load: close it (it stays in the yearbook)
  for (let i = 0; i < 3; i++) {
    if (await win.locator('.wr-close').count()) { await win.click('.wr-close'); await win.waitForTimeout(800) }
  }
  await shot(win, '01-desk-loaded-career')
  if (args.noart) {
    const btn = win.locator('button[aria-label="Open the office"]')
    console.log('office button disabled:', await btn.isDisabled(), '| title:', await btn.getAttribute('title'))
    await win.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {})
    await win.keyboard.press('o'); await win.waitForTimeout(700)
    await shot(win, '12-fallback-no-art')
    console.log('office overlay present:', await win.locator('[aria-label="The office"]').count())
    throw new Error('noart run done')
  }
  await win.click('button[aria-label="Open the office"]')
  await win.waitForFunction(() => !!window.__officeHub, null, { timeout: 120000 })
  await win.waitForTimeout(2500)
  await shot(win, '02-office-hero')
  const glide = async (s, name, wait = 3200) => { await win.evaluate((x) => window.__officeHub.glide(x), s); await win.waitForTimeout(wait); await shot(win, name) }
  await glide('trophies', '03-office-trophy-wall')
  // QA gate: every item counted on the trophy wall must actually be seen from the wall shot
  {
    const wall = await win.evaluate(() => window.__officeHub.wall())
    const vis = await win.evaluate(() => window.__officeHub.visibility())
    const byId = new Map(vis.map((v) => [v.itemId, v]))
    let bad = 0
    for (const it of wall) {
      const v = byId.get(it.id)
      const ok = !!v && v.visible
      if (!ok) bad++
      console.log(`${ok ? '  seen ' : '  HIDDEN'} ${it.slot.padEnd(10)} ${it.model.padEnd(11)} ${v ? `${Math.round(v.w)}x${Math.round(v.h)}px` : 'no mesh'}  ${it.plaque}`)
    }
    console.log(`wall items: ${wall.length}, visible: ${wall.length - bad}`)
  }
  await win.click('.office-btn:has-text("On the wall")'); await win.waitForTimeout(400)
  await shot(win, '03b-office-wall-list')
  // the card for the first item on the wall
  const firstId = await win.evaluate(() => document.querySelector('.office-panel .office-row') ? true : false)
  if (firstId) { await win.click('.office-panel .office-row'); await win.waitForTimeout(600); await shot(win, '04-office-card'); await win.keyboard.press('Escape') }
  // the puck case's own list (paged, searchable)
  if (await win.locator('.office-btn:has-text("Puck case")').count()) {
    await win.click('.office-btn:has-text("Puck case")'); await win.waitForTimeout(400)
    await shot(win, '03c-office-puck-case-list')
    await win.click('.office-btn:has-text("Puck case")'); await win.waitForTimeout(200)
  }
  await glide('hero', '05-office-back-hero', 2800)
  // a glide in the real app: frames every ~80 ms while it travels to the door and back
  if (args.clip) {
    mkdirSync(join(OUT, 'clip'), { recursive: true })
    for (const to of ['door', 'hero', 'trophies', 'hero']) {
      void win.evaluate((x) => window.__officeHub.glide(x), to)
      for (let i = 0; i < 30; i++) { await win.screenshot({ path: join(OUT, 'clip', `${to}_${String(i).padStart(2, '0')}.png`) }); await win.waitForTimeout(60) }
      await win.waitForTimeout(600)
    }
  }
  await glide('door', '06-office-door-meetings')
  await glide('hero', '07-office-hero-again', 2800)
  await glide('phone', '08-office-phone')
  await glide('hero', '08b-hero', 2600)
  await glide('window', '08c-office-window')
  await glide('hero', '08d-hero', 2600)
  await glide('lounge', '08e-office-lounge')
  await glide('hero', '09-hero', 2600)
  await win.click('.office-btn:has-text("Challenges")'); await win.waitForTimeout(600); await shot(win, '10-office-challenges')
  await win.click('.office-btn:has-text("Challenges")')
  await win.click('.office-btn:has-text("Back to the desk")'); await win.waitForTimeout(4000)
  await shot(win, '11-back-at-desk')
  console.log('console errors:', errors.length ? errors.slice(0, 8).join('\n') : 'none')
} catch (e) {
  console.error('✖', e instanceof Error ? e.message : e)
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
  const after = fp()
  const same = JSON.stringify(before) === JSON.stringify(after)
  console.log(same ? '✔ real saves untouched (SHA1 match)' : '✖ REAL SAVES CHANGED', after)
}
