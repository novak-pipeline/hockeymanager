/**
 * Photo of the Tactics board after the head coach sets the lines (docs/ROLES.md
 * "Coach-built lines"): loads the save written by the LC_SNAP step of
 * src/engine/audit/lineChemAudit.harness.test.ts, opens Tactics, presses
 * "Ask the coach to set lines" and shoots the board with each line's
 * chemistry read.
 *
 *   node scripts/dev/lines-snap.mjs <userDataDir> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1).
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: lines-snap.mjs <userDataDir> <outDir>')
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
const shot = async (name, wait = 900) => {
  await win.waitForTimeout(wait)
  const f = join(outDir, `lines-${name}.png`)
  await win.screenshot({ path: f })
  console.log('shot', f)
}
const escape = async () => { for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(200) } }

try {
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click('.savemgr-row:has-text("lines-snap") button:has-text("Load")')
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  await escape()
  await bw.evaluate((b) => { b.setContentSize(1600, 1000) })
  await win.waitForTimeout(800)
  const pr = win.locator('button', { hasText: 'Send the PR director' }).first()
  if (await pr.count()) { await pr.click({ timeout: 5000 }).catch(() => {}); await win.waitForTimeout(1200) }
  await win.locator('.sidebar-item:has-text("Tactics")').first().click({ timeout: 15000 })
  await win.waitForTimeout(2000)
  await shot('01-before')
  await win.locator('button', { hasText: 'Ask the coach to set lines' }).first().click({ timeout: 15000 })
  await win.waitForTimeout(2500)
  await shot('02-coach-lines')
  const body = await win.locator('body').innerText()
  const reads = body.split('\n').filter((l) => /chemistry/i.test(l)).slice(0, 12)
  console.log('chemistry reads:\n  ' + reads.join('\n  '))
} catch (e) {
  console.error('FAILED', String(e.message ?? e).split('\n')[0])
  await win.screenshot({ path: join(outDir, 'lines-failure.png') }).catch(() => {})
} finally {
  console.log(`console errors: ${errors.length}`)
  for (const e of errors.slice(0, 6)) console.log('  !', e.slice(0, 300))
  await app.close()
}
