/**
 * Photo walk for decision scenes: loads a save written by
 * src/engine/career/sceneSnapSave.harness.test.ts and photographs the open
 * scene in the Inbox.
 *
 *   node scripts/dev/scene-snap.mjs <userDataDir> <outDir> <scene-a|scene-b>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1).
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, saveName] = process.argv.slice(2)
if (!userData || !outDir || !saveName) throw new Error('usage: scene-snap.mjs <userDataDir> <outDir> <save>')
mkdirSync(outDir, { recursive: true })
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
const escape = async () => { for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(200) } }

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
  await win.locator('.sidebar-item:has-text("Inbox")').first().click({ timeout: 15000 })
  await win.waitForTimeout(2000)
  const f = join(outDir, `${saveName}-inbox.png`)
  await win.screenshot({ path: f })
  console.log('shot', f)
  const card = win.locator('.panel:has(button:has-text("assistant GM"))').first()
  if (await card.count()) {
    const c = join(outDir, `${saveName}-card.png`)
    await card.screenshot({ path: c })
    console.log('shot', c)
    console.log('card text:', (await card.innerText()).replace(/\n+/g, ' | ').slice(0, 1200))
  } else console.log('no scene card found')
} catch (e) {
  console.error('FAILED', String(e.message ?? e).split('\n')[0])
  await win.screenshot({ path: join(outDir, `${saveName}-failure.png`) }).catch(() => {})
} finally {
  console.log(`console errors: ${errors.length}`)
  for (const e of errors.slice(0, 6)) console.log('  !', e.slice(0, 300))
  await app.close()
}
