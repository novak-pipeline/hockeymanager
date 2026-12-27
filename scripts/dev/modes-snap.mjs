/**
 * RULES AND MODES, driven in the BUILT app at 1366x768: the rules screen, a fantasy draft played on the clock (a pick, a
 * queue, sim to my pick, the rest by the staff) and the career that opens from it, then a career with promotion and
 * relegation: its standings and the finances screen.
 *
 *   node scripts/dev/modes-snap.mjs <emptyUserDataDir> <outDir>     (two or three minutes)
 *
 * SAFETY: HOCKEY_USER_DATA=<dir>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userArg, outArg] = process.argv.slice(2)
if (!userArg || !outArg) throw new Error('usage: modes-snap.mjs <emptyUserDataDir> <outDir>')
const [userData, outDir] = [resolve(userArg), resolve(outArg)]
mkdirSync(outDir, { recursive: true })
const say = (...a) => console.log('MODES', ...a)
let code = 0
const check = (ok, what) => { say(ok ? 'ok  ' : 'FAIL', what); if (!ok) code = 1 }

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('pageerror', (e) => { say('page error', String(e)); code = 1 })
const shot = async (name) => { await win.waitForTimeout(500); await win.screenshot({ path: join(outDir, `${name}.png`) }); say('shot', name) }
const tap = (id) => win.click(`[data-testid="${id}"]`, { timeout: 120000 })
try {
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1366, 768) } })
  await win.setViewportSize({ width: 1366, height: 768 })
  await win.waitForSelector('.title-menu', { timeout: 120000 })
  await win.click('.title-item:has-text("New")')
  await tap('league-rules')
  await shot('1-rules-top')
  await tap('fantasy-on')
  await shot('2-fantasy-settings')
  await tap('rule-points-threeTwoOne')
  await win.locator('[data-testid="rule-tiers-three"]').scrollIntoViewIfNeeded()
  await shot('3-rules-bottom')
  await win.click('.lr-foot .mk-cta')
  await shot('4-setup')
  await win.locator('.mk-cta').last().click()
  await win.waitForSelector('.nc-pick', { timeout: 180000 })
  await shot('5-picker')
  say('picker text', (await win.locator('.nc-pick').innerText()).slice(0, 300).replace(/\n/g, ' | '))
  await win.locator('.nc-pick .mk-cta').last().click()
  await win.waitForTimeout(800)
  await shot('6-terms')
  if (!(await win.locator('[data-testid="fd-board"]').count())) await win.locator('.mk-cta').last().click()
  await win.waitForSelector('[data-testid="fd-board"]', { timeout: 180000 })
  await shot('7-draft')
  if (await win.locator('[data-testid="fd-tome"]').isEnabled()) { await tap('fd-tome'); await win.waitForTimeout(3000) }
  await shot('8-my-pick')
  await win.locator('[data-testid="fd-auto"]').click({ timeout: 60000 }).catch(() => say('no auto button'))
  await win.waitForTimeout(3000)
  await shot('9-after-pick')
  await tap('fd-rest')
  await win.locator('button', { hasText: 'Let the staff finish' }).last().click()
  await win.waitForSelector('[data-testid="fd-open"]', { timeout: 180000 })
  await shot('10-drafted')
  await tap('fd-open')
  await win.waitForSelector('.sidebar, nav', { timeout: 240000 })
  await win.waitForTimeout(6000)
  await shot('11-career')
  check(true, 'the drafted career opened')

  // a career with two divisions
  await win.reload()
  await win.waitForSelector('.title-menu', { timeout: 120000 })
  await win.click('.title-item:has-text("New")')
  await tap('league-rules')
  await tap('rule-tiers-three')
  await win.click('.lr-foot .mk-cta')
  await win.locator('.mk-cta').last().click()
  await win.waitForSelector('.nc-pick', { timeout: 180000 })
  await win.locator('.nc-pick .mk-cta').last().click()
  await win.waitForTimeout(800)
  await win.locator('.mk-cta').last().click()
  await win.waitForSelector('.sidebar, nav', { timeout: 240000 })
  await win.waitForTimeout(6000)
  await shot('12-tiers-career')
  await win.getByText('Got it', { exact: true }).click({ timeout: 5000 }).catch(() => {})
  await win.locator('.sidebar, nav').getByText('Competitions', { exact: true }).first().click()
  await win.waitForTimeout(2500)
  await shot('12b-competitions')
  if (!(await win.locator('.tab:has-text("Conference")').count())) await win.getByText('Standings', { exact: true }).first().click()
  await win.waitForTimeout(1500)
  await win.click('.tab:has-text("Conference")')
  await shot('13-division-one')
  await win.click('.tab:has-text("Division Two")')
  await shot('14-division-two')
} catch (e) { say('FAIL', String(e).slice(0, 600)); code = 1; await shot('zz-failed').catch(() => {}) } finally { await app.close() }
process.exit(code)
