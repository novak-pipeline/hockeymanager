/**
 * Photo walk for the scouting read (docs/SCOUTING-ACCURACY.md): launch the real built
 * app off a throwaway user-data folder, load a draft-day save, and photograph the draft
 * board's potential ranges, your scouts' board and a prospect's profile.
 *
 *   node scripts/dev/scouting-snap.mjs <userDataDir> <outDir> <saveName>
 *
 * <userDataDir>/saves comes from src/engine/career/snapSaves.harness.test.ts (f-draft).
 * The window stays off every display (HOCKEY_OFFSCREEN=1), audio muted. Never point
 * this at the real saves.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, saveName] = process.argv.slice(2)
if (!userData || !outDir || !saveName) throw new Error('usage: scouting-snap.mjs <userDataDir> <outDir> <saveName>')
mkdirSync(outDir, { recursive: true })

const errors = []
const log = []
const note = (s) => { log.push(s); console.log(s) }

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
const bw = await app.browserWindow(win)

const shot = async (name) => {
  await win.waitForTimeout(700)
  await win.screenshot({ path: join(outDir, `scouting-${name}.png`) })
  note(`shot scouting-${name}`)
}
const text = (sel) => win.locator(sel).first().innerText({ timeout: 8000 }).catch(() => '')

try {
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.waitForSelector('.title-item:has-text("Load career"):not([disabled])', { timeout: 90000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  await bw.evaluate((b) => { b.setContentSize(1920, 1080) })
  await win.waitForTimeout(800)

  // Draft day: Continue routes into the draft room while the draft is pending.
  await win.locator('.btn-hero').first().click({ timeout: 15000 })
  await win.waitForTimeout(2500)
  await win.locator('button:has-text("Decline")').first().click({ timeout: 3000 }).catch(() => {})
  await win.getByRole('button', { name: /Best available/ }).first().click({ timeout: 15000 }).catch((e) => note(`best available: ${e}`))
  await win.waitForTimeout(1500)
  const cells = await win.locator('[data-testid="draft-potential"]').allInnerTexts().catch(() => [])
  note(`draft potential cells: ${cells.length} · first: ${cells.slice(0, 8).map((c) => c.replace(/\n/g, ' ')).join(' | ')}`)
  await shot('01-draft-board')

  // A prospect's profile from the board.
  await win.locator('[data-testid="draft-potential"]').nth(2).locator('xpath=ancestor::tr').locator('.player-link, a, [role="link"], button').first().click({ timeout: 15000 })
  await win.waitForTimeout(2000)
  note(`profile potential: ${(await text('[data-testid="potential-confidence"]')).replace(/\n/g, ' ')}`)
  await shot('02-prospect-profile')
  await win.keyboard.press('Escape')
  await win.goBack?.().catch(() => {})
  await win.waitForTimeout(800)

  // Your scouts' board (Recruitment → Draft Board → Your Scouts' Board).
  await win.locator('.sidebar-item:has-text("Recruitment")').first().click({ timeout: 15000 })
  await win.waitForTimeout(1000)
  await win.getByRole('button', { name: 'Draft Board', exact: true }).first().click({ timeout: 15000 }).catch((e) => note(`draft board tab: ${e}`))
  await win.waitForTimeout(1200)
  await win.getByRole('button', { name: /Your Scouts/ }).first().click({ timeout: 15000 }).catch((e) => note(`scouts board toggle: ${e}`))
  await win.waitForTimeout(1500)
  await win.evaluate(() => {
    const h = [...document.querySelectorAll('*')].find((el) => el.children.length === 0 && /STAFF CONSENSUS|Staff consensus —/.test(el.textContent ?? ''))
    h?.scrollIntoView({ block: 'start' })
  })
  await shot('03-scouts-board')
} catch (e) {
  note(`FAILED: ${e}`)
  await win.screenshot({ path: join(outDir, 'scouting-failed.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'scouting-log.txt'), `${log.join('\n')}\n\nconsole errors (${errors.length}):\n${errors.join('\n')}\n`)
  await app.close()
}
