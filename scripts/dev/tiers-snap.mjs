/**
 * TWO DIVISIONS on screen, in the BUILT app at 1366x768: a career with promotion and relegation loaded in the playoffs
 * (bracket, standings, league leaders, dashboard, club page, encyclopedia) and one after its first season (history),
 * then the club picker of a new career with the rule on.
 *
 *   node scripts/dev/tiers-snap.mjs <userDataDir with saves/bracket.json and saves/after.json> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<dir>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userArg, outArg] = process.argv.slice(2)
if (!userArg || !outArg) throw new Error('usage: tiers-snap.mjs <userDataDir> <outDir>')
const [userData, outDir] = [resolve(userArg), resolve(outArg)]
mkdirSync(outDir, { recursive: true })
const say = (...a) => console.log('TIERS', ...a)
let code = 0

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('pageerror', (e) => { say('page error', String(e)); code = 1 })
const shot = async (name) => {
  for (let i = 0; i < 60 && await win.evaluate(() => /Loading…/.test(document.body.innerText)); i++) await win.waitForTimeout(500)
  await win.waitForTimeout(700)
  await win.screenshot({ path: join(outDir, `${name}.png`) })
  const said = await win.evaluate(() => (document.body.innerText.match(/[^\n]*\b(?:conference|Group [AB]\b|wild card)[^\n]*/gi) ?? []).slice(0, 5))
  say('shot', name, said.length ? `CONFERENCE WORDS: ${said.join(' | ')}` : '')
}
const go = async (text) => {
  await win.keyboard.press('Escape')
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(400)
  await win.keyboard.type(text)
  await win.waitForTimeout(800)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(2000)
}
const load = async (name) => {
  await win.waitForSelector('.title-menu', { timeout: 120000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 30000 })
  await win.click(`.savemgr-row:has-text("${name}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  await win.getByText('Got it', { exact: true }).click({ timeout: 3000 }).catch(() => {})
}
try {
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1366, 768) } })
  await win.setViewportSize({ width: 1366, height: 768 })
  await load('Bracket')
  await shot('1-dashboard')
  for (const [name, text] of [['2-bracket', 'playoffs'], ['3-standings', 'standings'], ['6-encyclopedia', 'encyclopedia']]) { await go(text); await shot(name) }
  await win.getByText('Season and playoffs', { exact: true }).click()
  await shot('6-encyclopedia-season')
  for (const [name, text] of [['4-league', 'Competitions'], ['5-club', 'Club Info'], ['5-vision', 'Club Vision'], ['7-wrapped', 'The Feed']]) { await win.getByText(text, { exact: true }).first().click(); await win.waitForTimeout(1500); await shot(name) }
  await win.reload()
  await load('After')
  await shot('8-after-dashboard')
  for (const n of [1, 2]) { await win.keyboard.press('ArrowRight'); await shot(`8-wrapped-${n}`) }
  await win.keyboard.press('Escape')
  await win.waitForTimeout(600)
  await win.getByText('Club Vision', { exact: true }).first().click()
  await win.waitForTimeout(1500)
  await shot('8-after-vision')
  await go('history')
  await win.click('.tab:has-text("Seasons")', { timeout: 10000 }).catch(() => say('no Seasons tab'))
  await win.waitForTimeout(800)
  await win.locator('table tbody tr').first().click({ timeout: 5000 }).catch(() => {})
  await shot('9-history')
  await go('inbox')
  await shot('10-inbox')
  await win.reload()
  await win.waitForSelector('.title-menu', { timeout: 120000 })
  await win.click('.title-item:has-text("New")')
  await win.click('[data-testid="league-rules"]')
  await win.click('[data-testid="rule-tiers-three"]')
  await win.click('.lr-foot .mk-cta')
  await win.locator('.mk-cta').last().click()
  await win.waitForSelector('.nc-pick', { timeout: 180000 })
  await shot('11-picker')
  await win.click('.mk-chip:has-text("Division Two")')
  await shot('12-picker-two')
  await win.locator('.nc-pick .mk-cta').last().click()
  await shot('13-offer')
} catch (e) { say('FAIL', String(e).slice(0, 600)); code = 1; await win.screenshot({ path: join(outDir, 'zz-failed.png') }).catch(() => {}) } finally { await app.close() }
process.exit(code)
