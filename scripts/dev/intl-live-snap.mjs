/**
 * Photograph a live international tournament in the built app: the World →
 * International page (groups, bracket, next games with Watch), a tournament
 * game watched in the match viewer, and a player's profile with his
 * international section.
 *
 * Needs the save written by src/engine/career/intlSnapSave.harness.test.ts in
 * an ISOLATED user-data folder — never the owner's:
 *
 *   HOCKEY_USER_DATA=<scratch dir with saves/> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 \
 *     node scripts/dev/intl-live-snap.mjs <outDir>          (after electron-vite build)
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
const outDir = process.argv[2] ?? join(root, 'scripts', 'dev', 'ui-snaps')
mkdirSync(outDir, { recursive: true })

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  await bw.evaluate((w) => { w.setSize(1760, 990) })
} catch { /* best effort */ }
const errors = []
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
const snap = async (slug) => {
  const file = join(outDir, `intl-live-${slug}.png`)
  await win.screenshot({ path: file })
  console.log(`  snap ${file}`)
}
const escape = async (n = 3) => { for (let i = 0; i < n; i++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(250) } }
const toInternational = async () => {
  await win.locator('nav.sidebar button.sidebar-item', { hasText: /^World$/ }).first().click({ timeout: 10000 })
  await win.waitForTimeout(800)
  await win.locator('nav.subtabbar button.subtab', { hasText: /^International$/ }).first().click({ timeout: 10000 })
  await win.waitForSelector('text=— live', { timeout: 60000 })
  await win.waitForTimeout(1500)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click('.savemgr-row:has-text("intl-live") button:has-text("Load")')
  await win.waitForSelector('nav.sidebar', { timeout: 240000 })
  await win.waitForTimeout(2500)
  await escape()
  // A press conference may be waiting: the PR director takes it.
  const pr = win.locator('button', { hasText: 'Send the PR director' }).first()
  if (await pr.count()) { await pr.click({ timeout: 5000 }).catch(() => {}); await win.waitForTimeout(1200) }
  await escape()
  await snap('00-dashboard')

  await toInternational()
  await snap('01-international')
  const panel = win.locator('.panel', { hasText: '— live' }).first()
  await panel.screenshot({ path: join(outDir, 'intl-live-02-panel.png') })
  console.log(`  snap ${join(outDir, 'intl-live-02-panel.png')}`)

  // The GM's own player at the tournament: his profile's international section.
  const yours = panel.locator('text="Your players"').locator('xpath=..').locator('.player-link').first()
  if (await yours.count()) {
    await yours.click({ timeout: 5000 }).catch(() => {})
    await win.waitForTimeout(1500)
    await win.locator('button.tab', { hasText: /^Information$/ }).first().click({ timeout: 10000 }).catch(() => {})
    await win.waitForTimeout(1200)
    const intl = win.locator('.panel', { hasText: 'Tournament' }).last()
    if (await intl.count()) await intl.scrollIntoViewIfNeeded().catch(() => {})
    await win.waitForTimeout(500)
    await snap('03-profile-international')
    await toInternational()
  } else {
    console.log('  (no player of yours at the tournament)')
  }

  // Watch a game (one with your players if there is one).
  const rows = panel.locator('tr', { has: win.locator('button', { hasText: /^Watch$/ }) })
  const mineRow = panel.locator('tr', { hasText: 'Yours:' }).filter({ has: win.locator('button', { hasText: /^Watch$/ }) })
  const target = (await mineRow.count()) > 0 ? mineRow.first() : rows.first()
  if (await target.count()) {
    console.log('  watching:', (await target.innerText()).replace(/\s+/g, ' ').slice(0, 120))
    await target.locator('button', { hasText: /^Watch$/ }).click({ timeout: 10000 })
    await win.waitForSelector('.match-fullbleed', { timeout: 240000 })
    await win.waitForTimeout(3000)
    await snap('04-viewer-open')
    for (let i = 0; i < 6; i++) {
      if (await win.locator('text=DROP THE PUCK').count()) break
      const skip = win.locator('button.bc-skip').first()
      if (await skip.count()) await skip.click({ timeout: 2000 }).catch(() => {})
      else await win.keyboard.press('Space').catch(() => {})
      await win.waitForTimeout(1500)
    }
    const full = win.locator('text=Full Game').first()
    if (await full.count()) await full.click({ timeout: 5000 }).catch(() => {})
    await win.waitForTimeout(14000)
    await snap('05-viewer-live')
    await win.waitForTimeout(10000)
    await snap('06-viewer-live-later')
  } else {
    console.log('  no watchable game')
  }
} catch (e) {
  console.log('  failed:', String(e.message ?? e).split('\n')[0])
  await snap('failure').catch(() => {})
} finally {
  console.log(`console errors: ${errors.length}`)
  for (const e of errors.slice(0, 8)) console.log(`  ! ${e.slice(0, 300)}`)
  await app.close()
}
