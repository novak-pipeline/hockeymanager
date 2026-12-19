/**
 * Store screenshots for the Steam page (docs/STEAM-PAGE.md).
 *
 * Resumes the newest save in a SCRATCH profile and photographs chosen screens at exactly
 * 1920x1080. Never runs against the owner's profile: HOCKEY_USER_DATA and HOCKEY_OFFSCREEN=1
 * are required, and the window stays off every display.
 *
 *   HOCKEY_USER_DATA=<scratch> HOCKEY_OFFSCREEN=1 node scripts/dev/steam-shots.mjs <outDir> [weeks]
 *
 * Build first (electron-vite build). Make the scratch save with ui-snapshot.mjs or by hand.
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2] ?? join(root, 'build', 'steam-shots', 'shots')
const weeks = Number(process.argv[3] ?? 2)
if (!process.env.HOCKEY_USER_DATA || process.env.HOCKEY_OFFSCREEN !== '1') {
  throw new Error('steam-shots needs HOCKEY_USER_DATA (scratch) and HOCKEY_OFFSCREEN=1')
}
mkdirSync(outDir, { recursive: true })

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root })
const win = await app.firstWindow()
const cdp = await app.context().newCDPSession(win)
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })

let n = 0
async function shot(slug) {
  try { await win.click('text=Turn off notes', { timeout: 500 }) } catch { /* none */ }
  await win.waitForTimeout(1800)
  await win.evaluate(() => { window.scrollTo(0, 0); for (const el of document.querySelectorAll('*')) { if (el.scrollTop) el.scrollTop = 0 } })
  n += 1
  const file = join(outDir, `${String(n).padStart(2, '0')}-${slug}.png`)
  await win.screenshot({ path: file })
  console.log(`  shot ${file}`)
}
async function tryClick(sel, timeout = 2500) {
  try { await win.click(sel, { timeout }); return true } catch { return false }
}
async function clearGates() {
  // Deadline day and the day's processing overlay both hold the shell; clear them.
  for (let i = 0; i < 6; i++) {
    const hit =
      (await tryClick('button:has-text("Sim to the buzzer")', 800)) ||
      (await tryClick('button[aria-label="Continue to the next day"]', 800)) ||
      (await tryClick('button:has-text("Got it, next")', 500))
    if (!hit) break
    await win.waitForTimeout(1500)
  }
}
async function nav(label) {
  await clearGates()
  const item = win.locator('nav.sidebar button.sidebar-item', { has: win.locator(`.sidebar-label:text-is("${label}")`) })
  await item.first().click({ timeout: 4000 })
  await win.waitForTimeout(900)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 30000 })
  await win.waitForTimeout(3500)
  await shot('title')
  await win.click('.mt-hero.title-item', { timeout: 10000 })
  await win.waitForSelector('nav.sidebar', { timeout: 180000 })
  await win.waitForTimeout(2500)
  await clearGates()
  for (let w = 0; w < weeks; w++) {
    await clearGates()
    if (!(await tryClick('button:has-text("+7d")', 3000))) break
    await win.waitForTimeout(2500)
  }
  await clearGates()
  for (const [label, slug] of [
    ['Home', 'home'], ['Inbox', 'inbox'], ['The Feed', 'feed'], ['Roster', 'roster'], ['Tactics', 'tactics'],
    ['Dynamics', 'dynamics'], ['Data Hub', 'datahub'], ['Scouting', 'scouting'], ['Recruitment', 'recruitment'],
    ['Transfers', 'transfers'], ['Competitions', 'competitions'], ['Club Info', 'club-info'], ['GM Career', 'gm-career'],
    ['Finances', 'finances'], ['Card Binder', 'cards'],
  ]) {
    try { await nav(label); await shot(slug) } catch (e) { console.log(`  skip ${label}: ${e.message.split('\n')[0]}`) }
  }
} finally {
  await app.close()
}
