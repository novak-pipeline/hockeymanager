/**
 * COUNTERS (docs/COUNTERS.md): photograph the system matchup in the BUILT app on
 * a fresh fictional career: the match-day frame's "The matchup" card (their
 * system, what fires, the coach's one-game reply), the card after asking the
 * coach, the postgame receipt ("What decided it", the coach's quote, the
 * report), the depth chart's specialties and a specialist's System Fit card.
 *
 *   npx electron-vite build
 *   node scripts/dev/counters-snap.mjs --out=<dir> [--games=3]
 *
 * SAFETY: HOCKEY_USER_DATA=<out>/userdata-*, never --user-data-dir; off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1); the real saves
 * folder is fingerprinted before launch and checked unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const OUT = arg('out', join(root, '.cache', 'counters-snap'))
const GAMES = Number(arg('games', '3'))
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })
const errors = []
const texts = []

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
const snap = async (win, name) => { const f = join(OUT, `${name}.png`); await win.screenshot({ path: f }); console.log('shot', f) }
const nav = async (win, label) => { await win.click(`.sidebar-item:has-text("${label}")`); await win.waitForTimeout(2500) }

// Gates between here and a game: the same order a player who wants to play would press them.
const ADVANCE = [
  'button:has-text("Break camp")',
  'button:has-text("To opening night")',
  'button:has-text("opening night")',
  'button:has-text("set the roster")',
  'button:has-text("Back to your office")',
  'button:has-text("Send the AGM")',
  'button:has-text("Send the PR director")',
  'button:has-text("Run the scrimmage")',
  'button:has-text("Hear the final reads")',
  'button:has-text("Send the staff")',
  'button:has-text("Delegate")',
  'button:has-text("Let the coach name him")',
  'button:has-text("Sign the emergency")',
  'button:has-text("Advance to Day")',
  '.btn-hero',
  'button[aria-label="Continue to the next day"]',
  'button:has-text("Continue")',
  'button:has-text("Proceed")',
  'button:has-text("Dismiss")',
]
const advance = async (win) => {
  for (const sel of ADVANCE) {
    const loc = win.locator(sel)
    const c = Math.min(await loc.count().catch(() => 0), 4)
    for (let k = c - 1; k >= 0; k--) {
      try {
        if (!(await loc.nth(k).isEnabled().catch(() => false))) continue
        await loc.nth(k).click({ timeout: 1500 })
        return sel
      } catch { /* covered */ }
    }
  }
  return null
}
const visible = async (win, text) => (await win.locator(`text=${text}`).first().isVisible().catch(() => false))

try {
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setSize(1760, 1100) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("New career")')
  await win.waitForSelector('.setup-inner', { timeout: 15000 })
  try {
    await win.click('.setup-seed-toggle', { timeout: 4000 })
    await win.fill('.setup-seed-row input', '424242', { timeout: 4000 })
  } catch { console.log('seed not pinned') }
  await win.click('.nc-cta')
  await win.waitForSelector('.club-card', { timeout: 300000 })
  await win.click('.club-card >> nth=0')
  await win.waitForTimeout(500)
  if (await win.locator('.brief-cta').count() === 0) {
    const take = win.locator('.nc-take, button:has-text("Take the job"), button:has-text("Interview")')
    if (await take.count()) await take.first().click().catch(() => {})
  }
  await win.waitForSelector('.brief-cta', { timeout: 15000 })
  await win.click('.brief-cta')
  await win.waitForSelector('.btn-hero', { timeout: 300000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  let played = 0
  let asked = false
  for (let step = 0; step < 400 && played < GAMES; step++) {
    if (await win.locator('.mentor-card button:has-text("Got it")').count()) {
      await win.click('.mentor-card button:has-text("Got it")').catch(() => {})
      await win.waitForTimeout(400)
      continue
    }
    if (await visible(win, 'The matchup')) {
      await win.waitForTimeout(1200)
      await snap(win, `0${played + 1}a-pregame-matchup`)
      const ask = win.locator('button:has-text("Ask the coach")')
      if (!asked && await ask.count()) {
        await ask.first().click()
        await win.waitForTimeout(2500)
        await snap(win, `0${played + 1}b-pregame-asked`)
        asked = true
      }
      await win.click('button[aria-label="Play the game"]')
      await win.waitForTimeout(4000)
      for (let w = 0; w < 30 && !(await visible(win, 'What decided it')) && !(await visible(win, 'From the podium')); w++) await win.waitForTimeout(1500)
      await win.waitForTimeout(1500)
      await snap(win, `0${played + 1}c-postgame`)
      const t = await win.evaluate(() => {
        const all = document.body.innerText
        const a = all.search(/FINAL/i), b = all.search(/Full box score/i)
        return a >= 0 ? all.slice(a, b > a ? b : a + 3000) : null
      }).catch(() => null)
      if (t) texts.push(t.replace(/\s+/g, ' ').trim())
      played++
      for (let k = 0; k < 2; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(300) }
      continue
    }
    const did = await advance(win)
    if (!did) { await win.keyboard.press('Escape'); }
    await win.waitForTimeout(1300)
  }
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  const close = win.locator('button[title="Close (return to your screen)"]')
  if (await close.count()) await close.first().click().catch(() => {})
  // A presser can open on the dashboard after a game; hand it to the PR director.
  for (let k = 0; k < 3; k++) {
    const pr = win.locator('button:has-text("Send the PR director")')
    if (!(await pr.count())) break
    await pr.first().click().catch(() => {})
    await win.waitForTimeout(1200)
  }

  await nav(win, 'Tactics')
  await snap(win, '10-tactics-depth-chart')
  // The first squad row with a system specialty under his name: open his profile.
  const spec = win.locator('.tac-depth tr:has(div[title*=": "]) .player-link').first()
  if (await spec.count()) {
    await spec.scrollIntoViewIfNeeded()
    await snap(win, '11-depth-chart-specialty')
    await spec.click()
    await win.waitForTimeout(3000)
    const card = win.locator('text=System Fit').first()
    if (await card.count()) { await card.scrollIntoViewIfNeeded(); await win.waitForTimeout(800) }
    await snap(win, '12-profile-system-fit')
  } else console.log('no specialist row found')
} catch (e) {
  code = 1
  console.error('FAILED', String(e).slice(0, 500))
  try { const w = await app.firstWindow(); await w.screenshot({ path: join(OUT, 'failed.png') }) } catch { /* */ }
} finally {
  writeFileSync(join(OUT, 'console-errors.txt'), errors.join('\n'))
  writeFileSync(join(OUT, 'postgame-texts.txt'), texts.join('\n\n'))
  console.log('console errors', errors.length)
  await app.close().catch(() => {})
  const after = fingerprint()
  if (JSON.stringify(before) !== JSON.stringify(after)) { console.error('REAL SAVES CHANGED'); code = 3 }
  process.exit(code)
}
