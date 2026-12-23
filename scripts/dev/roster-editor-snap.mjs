/**
 * ROSTER EDITOR and LEAGUE RULES (work queue 18), driven in the BUILT app at 1366x768: open the fictional league, edit a
 * man and a club in the table, break the league and see it refused, save, export, import, set the rules, start a career
 * from the edited league and read back that the edits and rules are in it.
 *
 *   node scripts/dev/roster-editor-snap.mjs <emptyUserDataDir> <outDir>     (about a minute)
 *
 * SAFETY: HOCKEY_USER_DATA=<dir>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userArg, outArg] = process.argv.slice(2)
if (!userArg || !outArg) throw new Error('usage: roster-editor-snap.mjs <emptyUserDataDir> <outDir>')
const [userData, outDir] = [resolve(userArg), resolve(outArg)]
mkdirSync(outDir, { recursive: true })
const say = (...a) => console.log('RE', ...a)
let code = 0
const check = (ok, what) => { say(ok ? 'ok  ' : 'FAIL', what); if (!ok) code = 1 }

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('pageerror', (e) => { say('page error', String(e)); code = 1 })
const shot = async (name) => { await win.waitForTimeout(450); await win.screenshot({ path: join(outDir, `${name}.png`) }) }
const cell = (row, col) => win.locator('.re-row').nth(row).locator('.re-td').nth(col)
const type = async (row, col, text) => { await cell(row, col).click(); await win.keyboard.press('Enter'); await win.keyboard.press('Control+a'); await win.keyboard.type(text); await win.keyboard.press('Enter') }
try {
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1366, 768) } })
  await win.setViewportSize({ width: 1366, height: 768 })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await shot('0-title')
  await win.click('.title-item:has-text("Roster editor")')
  await win.waitForSelector('[data-testid="edit-fictional"]')
  await win.fill('.re-item input[type="number"]', '777')
  await win.click('[data-testid="edit-fictional"]')
  await win.waitForSelector('.re-row', { timeout: 60000 })
  await shot('1-editor')

  // a man: name, age, cap hit, ability; then his club
  await type(0, 1, 'Ulf Testström')
  await type(0, 5, '24')
  await type(0, 11, '7.25')
  await type(0, 12, '88')
  await win.locator('.re-fields .input').nth(0).fill('Moose Bay')
  await win.keyboard.press('Enter')
  await win.locator('.re-fields .input').nth(1).fill('mbl')
  await win.keyboard.press('Enter')
  await win.locator('.re-fields .input').nth(2).fill('Lanterns')
  await win.keyboard.press('Enter')
  await cell(0, 1).click()
  await shot('2-edited')
  check((await win.locator('.re-count').innerText()).startsWith('2 '), 'two changes counted: the man and the club')

  // break it: nobody in goal
  await win.locator('[role="group"] .mk-chip', { hasText: /^G$/ }).click()
  await win.locator('.re-hrow input[type="checkbox"]').click()
  await win.click('.re-foot .btn:has-text("Remove")')
  await shot('3-broken')
  check(await win.locator('[data-testid="edit-play"]').isDisabled(), 'a league without a goalie cannot be played')
  await win.click('[data-testid="edit-undo"]')
  check(await win.locator('[data-testid="edit-play"]').isEnabled(), 'undo brings the goalies back')
  await win.locator('[role="group"] .mk-chip', { hasText: /^All$/ }).click()

  await win.click('[data-testid="view-skaters"]')
  await win.selectOption('.re-clubs', 'big')
  await shot('4-attributes')
  await win.click('[data-testid="view-goalies"]')
  await shot('5-goalies')
  await win.click('[data-testid="view-details"]')
  await win.selectOption('.re-clubs', '')
  await win.fill('.re-find', 'teststrom')
  await win.waitForTimeout(400)
  check(await win.locator('.re-row').count() === 1, 'search finds him without the accent')
  await win.fill('.re-find', '')
  await shot('6-everyone')

  await win.fill('.re-name', 'Moose Bay league')
  await win.click('[data-testid="edit-save"]')
  await win.waitForTimeout(1500)
  const mods = join(userData, 'mods')
  check(existsSync(join(mods, 'edited-moose-bay-league', 'database.json')), 'saved as a mod folder of its own')

  // out and in as a file (the system dialogs answered by the script)
  const file = join(outDir, 'export.json')
  await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }) }, file)
  await win.click('[data-testid="edit-export"]')
  await win.waitForTimeout(1500)
  check(existsSync(file) && readFileSync(file, 'utf8').includes('Testström'), 'exported to a file')
  await win.click('.mk-back')
  await win.click('[data-testid="edit-import"]')
  await win.waitForTimeout(2500)
  check(readdirSync(mods).includes('edited-moose-bay-league-2'), 'imported as a second league')
  writeFileSync(file, '{"conferences": "no"}')
  await win.click('[data-testid="edit-import"]')
  await win.waitForTimeout(1200)
  check(readdirSync(mods).length === 2, 'a broken file is refused')
  await shot('7-leagues')

  // the rules, then a career
  await win.click('.mk-back')
  await win.click('.title-item:has-text("New career")')
  await win.locator('.nc-db', { hasText: 'Moose Bay league' }).first().click()
  await win.click('[data-testid="league-rules"]')
  await win.waitForSelector('.lr-row')
  await shot('8-rules-real')
  for (const r of ['games-56', 'overtime-untilGoal', 'capGrowth-0', 'maxTerm-5', 'draftRounds-4']) await win.click(`[data-testid="rule-${r}"]`)
  await shot('9-rules')
  await win.click('[data-testid="rules-real"]')
  check(await win.locator('[data-testid="rule-games-real"]').getAttribute('aria-checked') === 'true', 'back to the real rules')
  for (const r of ['games-56', 'draftRounds-4']) await win.click(`[data-testid="rule-${r}"]`)
  await win.click('.lr-foot .mk-cta')
  await shot('10-new-career')
  await win.click('.nc-cta')
  await win.waitForSelector('.nc-club', { timeout: 180000 })
  await win.fill('.nc-search input', 'Moose')
  await shot('11-club')
  await win.locator('.nc-club').first().click()
  await win.waitForSelector('.nc-sign', { timeout: 60000 })
  await win.click('.nc-sign')
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  await win.keyboard.press('Escape')
  await win.keyboard.press('F1')
  await win.waitForTimeout(1200)
  const list = win.locator('.ency-toc-item', { hasText: 'The draft' })
  if (await list.count()) { await list.click(); await win.waitForTimeout(600) }
  check((await win.locator('.ency-own').count()) === 1, 'the encyclopedia names this career\'s own rules')
  await shot('12-encyclopedia')
  await win.locator('.sidebar-item', { hasText: 'Roster' }).first().click()
  await win.waitForTimeout(1800)
  check((await win.locator('body').innerText()).includes('Testström'), 'the edited man is on the roster')
  await shot('13-roster')
} catch (e) {
  console.error('failed', String(e).slice(0, 900)); code = 1
  await win.screenshot({ path: join(outDir, 'failed.png') }).catch(() => {})
} finally {
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {})
}
process.exit(code)
