/**
 * Photo walk for the profile's development line: one of our men after a breakout summer and
 * one after a lost year. Loads the save written by src/engine/career/devYearSnapSave.harness.test.ts.
 *
 *   node scripts/dev/dev-year-snap.mjs <userDataDir> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1).
 */
import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
const which = 'dev-year'
if (!userData || !outDir) throw new Error('usage: dev-year-snap.mjs <userDataDir> <outDir>')
mkdirSync(outDir, { recursive: true })
const saveName = 'dev-year'
const metaFile = join(userData, `${saveName}.meta.json`)
const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {}
const errors = []

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
const bw = await app.browserWindow(win)
const shot = async (name, wait = 900) => {
  await win.waitForTimeout(wait)
  const f = join(outDir, `${which}-${name}.png`)
  await win.screenshot({ path: f })
  console.log('shot', f)
}
const escape = async () => { for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(200) } }
async function palette(text) {
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(400)
  await win.keyboard.type(text)
  await win.waitForTimeout(900)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(1800)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.evaluate(() => { localStorage.setItem('hockeyMatchRenderer', '2d') })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  await escape()
  await bw.evaluate((b) => { b.setContentSize(1600, 960) })
  await win.waitForTimeout(800)
  // A press conference may be waiting: the PR director takes it.
  const pr = win.locator('button', { hasText: 'Send the PR director' }).first()
  if (await pr.count()) { await pr.click({ timeout: 5000 }).catch(() => {}); await win.waitForTimeout(1200) }
  const decline = win.locator('button:has-text("Decline")')
  if (await decline.count()) { await decline.first().click().catch(() => {}); await win.waitForTimeout(400) }

  for (const kind of ['breakout', 'stall']) {
    await palette(meta[kind][0])
    const line = win.locator('[data-testid="dev-year"]')
    await line.waitFor({ timeout: 20000 })
    await line.scrollIntoViewIfNeeded()
    await shot(kind)
    console.log(kind, meta[kind][0], '|', await line.innerText(), '| title:', await line.getAttribute('title'))
    await escape()
  }
} catch (e) {
  console.error('FAILED', String(e.message ?? e).split('\n')[0])
  await win.screenshot({ path: join(outDir, `${which}-failure.png`) }).catch(() => {})
} finally {
  console.log(`console errors: ${errors.length}`)
  for (const e of errors.slice(0, 6)) console.log('  !', e.slice(0, 300))
  await app.close()
}
