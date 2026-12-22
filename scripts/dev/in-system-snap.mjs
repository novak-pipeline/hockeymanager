/**
 * IN THE SYSTEM (work queue L): photograph the Roster screen's In the system
 * tab, a late-season call-up, the farm tab's player types and the Roster
 * Planner's next-season lineup board in the BUILT app, on the save written by
 * src/engine/career/inTheSystemSnapSave.harness.test.ts.
 *
 *   npx electron-vite build
 *   node scripts/dev/in-system-snap.mjs <userDataDir> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile, never
 * --user-data-dir), off-screen (HOCKEY_OFFSCREEN=1), muted (--mute-audio,
 * HOCKEY_MUTE=1); the real saves folder is fingerprinted and checked unchanged.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: in-system-snap.mjs <userDataDir> <outDir>')
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }
mkdirSync(outDir, { recursive: true })
const saveName = 'in-system-march'

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))
const before = fingerprint()
const errors = []

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
try {
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  const bw = await app.browserWindow(win)
  const shot = async (name, wait = 900) => {
    await win.waitForTimeout(wait)
    const f = join(outDir, `${name}.png`)
    await win.screenshot({ path: f })
    console.log('shot', f)
  }
  const escape = async () => { for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(200) } }
  const side = async (label) => {
    await win.locator(`.sidebar-item:has-text("${label}")`).first().click({ timeout: 15000 })
    await win.waitForTimeout(1500)
  }
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.setAudioMuted(true) })
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.evaluate(() => { localStorage.setItem('hockeyMatchRenderer', '2d') })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  await escape()
  await bw.evaluate((b) => { b.setContentSize(1760, 1040) })
  await win.waitForTimeout(800)
  const pr = win.locator('button', { hasText: 'Send the PR director' }).first()
  if (await pr.count()) { await pr.click({ timeout: 5000 }).catch(() => {}); await win.waitForTimeout(1200) }

  await side('Roster')
  await win.locator('.tab', { hasText: 'In the system' }).first().click({ timeout: 15000 })
  await win.waitForSelector('text=/In the system: \\d+ prospect/', { timeout: 20000 })
  await shot('01-in-the-system')
  const text = await win.locator('.panel, section').filter({ hasText: /In the system: \d+ prospect/ }).first().innerText().catch(() => '')
  writeFileSync(join(outDir, 'in-the-system.txt'), text)

  // A signed kid whose club is done: call him up.
  const ready = win.locator('tr:has(button:has-text("Call up"):not([disabled]))').first()
  if (await ready.count()) {
    const who = (await ready.locator('td').first().innerText()).split('\n')[0]
    console.log('calling up', who)
    await ready.locator('button:has-text("Call up")').click()
    await shot('02-called-up', 1800)
  } else {
    console.log('nobody can come up today')
  }
  // A blocked row, close up: hover its disabled Call up button.
  await win.locator('button:has-text("Can come up now")').first().click().catch(() => {})
  await shot('03-can-come-up-filter')
  await win.locator('button:has-text("Can come up now")').first().click().catch(() => {})

  await win.locator('.tab', { hasText: 'Farm' }).first().click({ timeout: 15000 })
  await shot('04-farm-types', 1500)

  await side('Inbox')
  await shot('05-inbox', 1200)

  await side('Roster Planner')
  await win.locator('button', { hasText: 'Next season' }).first().click({ timeout: 15000 })
  await win.waitForSelector("text=/Next season's lineup board/", { timeout: 20000 })
  await shot('06-lineup-board', 1500)
  const boardText = await win.locator('.panel, section').filter({ hasText: /lineup board/ }).first().innerText().catch(() => '')
  writeFileSync(join(outDir, 'lineup-board.txt'), boardText)
  await win.mouse.wheel(0, 1600)
  await shot('07-lineup-board-lists', 900)

  await side('Dev. Center')
  await shot('08-development-types', 1500)
} catch (e) {
  code = 1
  console.error('FAILED', String(e).slice(0, 600))
  try { const w = await app.firstWindow(); await w.screenshot({ path: join(outDir, 'failed.png') }) } catch { /* */ }
} finally {
  writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
  console.log('console errors', errors.length)
  await app.close().catch(() => {})
  const after = fingerprint()
  if (JSON.stringify(before) !== JSON.stringify(after)) { console.error('REAL SAVES CHANGED'); code = 3 }
  process.exit(code)
}
