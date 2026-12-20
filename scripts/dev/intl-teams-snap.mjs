/**
 * Photograph the World → International tab: the international calendar, a
 * named squad for an upcoming tournament, and the Teams view of a played one.
 *
 * Needs a save that already holds international history (write one with a
 * scratch Career run) inside an ISOLATED user-data folder — never the owner's:
 *
 *   HOCKEY_USER_DATA=<scratch dir with saves/> HOCKEY_OFFSCREEN=1 \
 *     INTL_SNAP_OUT=<dir> node scripts/dev/intl-teams-snap.mjs   (after electron-vite build)
 *
 * The window is parked off every display (HOCKEY_OFFSCREEN) and the app is
 * closed when done.
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
if (!process.env.HOCKEY_USER_DATA) {
  console.error('HOCKEY_USER_DATA must point at a scratch folder (the owner\'s saves are off limits).')
  process.exit(2)
}
const outDir = process.env.INTL_SNAP_OUT ?? join(root, 'scripts', 'dev', 'ui-snaps')
mkdirSync(outDir, { recursive: true })

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_OFFSCREEN: '1' },
})
const win = await app.firstWindow()
const errors = []
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
const snap = async (slug) => {
  const file = join(outDir, `intl-${slug}.png`)
  await win.screenshot({ path: file, fullPage: false })
  console.log(`  📸 ${file}`)
}
const text = () => win.evaluate(() => (document.querySelector('.shell-main')?.innerText ?? '').replace(/\s+/g, ' '))

try {
  await win.setViewportSize({ width: 1600, height: 1000 }).catch(() => {})
  await win.waitForSelector('text=Load career', { timeout: 60000 })
  // "Continue" resumes the newest save.
  await win.locator('button.title-item', { hasText: /^Continue/ }).first().click({ timeout: 10000 })
  await win.waitForSelector('nav.sidebar', { timeout: 180000 })
  await win.waitForTimeout(2500)
  // A summer save may open on Season Wrapped (or another overlay): close it.
  for (let i = 0; i < 3; i++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(400) }
  await win.locator('nav.sidebar button.sidebar-item', { hasText: /^World$/ }).first().click({ timeout: 10000 })
  await win.waitForTimeout(800)
  await win.locator('nav.subtabbar button.subtab', { hasText: /^International$/ }).first().click({ timeout: 10000 })
  await win.waitForSelector('text=International calendar', { timeout: 60000 })
  await win.waitForTimeout(1500)
  await snap('01-calendar-and-named-squads')
  const t = await text()
  console.log('  calendar:', /International calendar/.test(t), '· named panel:', /squads named/.test(t))

  // Scroll to the played tournaments and open the Teams view.
  const results = win.locator('.panel', { hasText: 'Tournament results' }).first()
  await results.scrollIntoViewIfNeeded()
  await win.waitForTimeout(500)
  await win.getByRole('button', { name: 'Teams', exact: true }).first().click({ timeout: 10000, force: true })
  await win.waitForTimeout(1000)
  await results.screenshot({ path: join(outDir, 'intl-02-teams-view.png') })
  console.log(`  📸 ${join(outDir, 'intl-02-teams-view.png')}`)
  // A second tournament (the World Championship tab, if present).
  const wc = results.locator('button', { hasText: /World Championship/ }).first()
  if (await wc.count()) {
    await wc.click({ force: true })
    await win.waitForTimeout(800)
    await results.screenshot({ path: join(outDir, 'intl-03-teams-world-championship.png') })
    console.log(`  📸 ${join(outDir, 'intl-03-teams-world-championship.png')}`)
  }
  const named = win.locator('.panel', { hasText: 'squads named' }).first()
  if (await named.count()) {
    await named.scrollIntoViewIfNeeded()
    await named.screenshot({ path: join(outDir, 'intl-04-named-squads.png') })
    console.log(`  📸 ${join(outDir, 'intl-04-named-squads.png')}`)
  }
  const cal = win.locator('.panel', { hasText: 'International calendar' }).first()
  await cal.scrollIntoViewIfNeeded()
  await cal.screenshot({ path: join(outDir, 'intl-05-calendar.png') })
  console.log(`  📸 ${join(outDir, 'intl-05-calendar.png')}`)
} catch (e) {
  console.log('  ✗', String(e.message ?? e).split('\n')[0])
  await snap('failure').catch(() => {})
} finally {
  console.log(`console errors: ${errors.length}`)
  for (const e of errors.slice(0, 5)) console.log(`  ⚠ ${e}`)
  await app.close()
}
