/**
 * The Delegation tab and the sim speed control (work queue 17), driven in the BUILT app: flip switches, check the other
 * screens read the same value, then run +7d slowly and stop it.
 *
 *   node scripts/dev/delegation-snap.mjs <userDataDir> <outDir>     (about a minute; a rerun loads the first run's save)
 *
 * SAFETY: HOCKEY_USER_DATA=<dir>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: delegation-snap.mjs <userDataDir> <outDir>')
mkdirSync(outDir, { recursive: true })
const saves = join(userData, 'saves')
const say = (...a) => console.log('DG', ...a)
let code = 0
const fail = (m) => { code = 1; say('FAILED:', m) }
const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
const shot = async (n) => { await win.waitForTimeout(500); await win.screenshot({ path: join(outDir, `${n}.png`) }); say('shot', n) }
const quiet = async () => { for (let i = 0; i < 3; i++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) } }
try {
  win.on('pageerror', (e) => fail(`page error ${e}`))
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1366, 768) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.addLocatorHandler(win.locator('button:has-text("Decline")').first(), async (b) => { await b.click({ force: true, timeout: 5000 }).catch(() => {}) }, { noWaitAfter: true })
  await win.addLocatorHandler(win.locator('button:text-matches("^(Send the PR director|No comment)$")').first(), async (b) => { await b.click({ force: true, timeout: 5000 }).catch(() => {}) }, { noWaitAfter: true })
  if (existsSync(saves) && readdirSync(saves).some((f) => f.endsWith('.json'))) {
    await win.click('.title-item:has-text("Load career")')
    await win.waitForSelector('.savemgr-row')
    await win.click('.savemgr-actions button:has-text("Load")')
  } else {
    await win.click('.title-item:has-text("New career")')
    await win.click('.nc-cta')
    await win.waitForSelector('.brief-cta, .nc-cta', { timeout: 180000 })
    if (!(await win.locator('[data-testid="ironman"]').count())) await win.locator('.nc-cta').last().click({ timeout: 120000 })
    await win.click('.nc-sign', { timeout: 60000 })
  }
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(4000)
  await quiet()
  const tab = async (name) => { await win.locator('.sidebar-item', { hasText: /^Staff$/ }).first().click(); await win.locator('.subtab', { hasText: name }).click(); await win.waitForTimeout(900) }
  const fits = async (where) => {
    const bad = await win.evaluate(() => [...document.querySelectorAll('.shell-main, .dg, .dg-main, .dg-side, .dg-duty, .topnav-row1')]
      .filter((e) => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2).map((e) => `${e.className} ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`))
    if (bad.length) fail(`${where}: ${bad.join('; ')}`)
  }
  await win.locator('button, a', { hasText: 'Turn off notes' }).first().click({ timeout: 5000 }).catch(() => {})
  await tab('Delegation')
  await win.waitForSelector('.dg-duty')
  await fits('first look')
  await shot('1-delegation')
  // Whole weeks into the season, a stop at a time.
  for (let i = 0; i < 14; i++) {
    if (await win.locator('.choice-backdrop').count()) await win.locator('.choice-backdrop button').first().click().catch(() => {})
    const line = await win.locator('.simrun').innerText().catch(() => '')
    if (line) { say('stopped', line.replace(/\n/g, ' | ')); if (i > 0 && !existsSync(join(outDir, '2-stopped.png'))) await shot('2-stopped') }
    const b = win.locator('.sim-secondary button', { hasText: '+7d' })
    if (await b.isDisabled()) break
    await b.click({ timeout: 8000 }).catch((e) => say('press', String(e).slice(0, 120)))
    await win.waitForTimeout(400)
    for (let k = 0; k < 80 && await b.isDisabled(); k++) await win.waitForTimeout(250)
  }
  say('date', await win.locator('.topnav-date-main').innerText())
  await quiet()
  await tab('Delegation')
  const duty = (name) => win.locator('.dg-duty', { hasText: name })
  await duty('Lines and pairings').locator('.seg-btn').first().click()
  await win.waitForTimeout(700)
  await duty('Staff meetings').locator('.seg-btn').last().click()
  await win.waitForTimeout(700)
  await duty('Staff contracts').locator('.seg-btn').last().click()
  await win.waitForTimeout(700)
  await duty('Press conferences').locator('.seg-btn').last().click()
  const light = duty('practice').locator('.seg-btn').first()
  if (await light.isEnabled()) await light.click()
  await win.waitForTimeout(4500)
  await fits('switched')
  await shot('3-switched')
  await tab('Staff Deals')
  if (!(await win.locator('.sd-switch input').isChecked())) fail('Staff Deals does not show the switch')
  await tab('Delegation')
  await win.locator('.dg-once li.is-live button', { hasText: 'Hand it over' }).last().click()
  await shot('4-hand-over')
  await win.keyboard.press('Escape')
  await win.waitForTimeout(400)
  await win.click('.simspeed-btn')
  await win.locator('.simspeed-pop .seg-btn', { hasText: 'Slow' }).click()
  await shot('5-sim-speed')
  await win.click('.simspeed-btn')
  await win.locator('.sim-secondary button', { hasText: '+7d' }).click()
  await win.waitForSelector('.simrun', { timeout: 20000 })
  await shot('6-running')
  const stopper = win.locator('.simrun button', { hasText: 'Stop' })
  if (await stopper.count()) await stopper.click().catch(() => {})
  await win.waitForTimeout(2500)
  if (await win.locator('.sim-secondary button', { hasText: '+7d' }).isDisabled()) fail('Stop did not stop it')
  const stored = await win.evaluate(() => localStorage.getItem('hm.simSpeed'))
  if (!String(stored).includes('slow')) fail('the pace was not kept')
  // The longest words the tab has to hold.
  await win.locator('.topnav-actions button[title="Settings"]').click()
  await win.locator('button', { hasText: 'Deutsch' }).first().click()
  await win.locator('.sidebar-item', { hasText: /^Mitarbeiter$/ }).first().click()
  await win.locator('.subtab', { hasText: 'Delegieren' }).click()
  await win.waitForTimeout(900)
  await fits('German')
  await win.click('.simspeed-btn')
  await shot('7-german')
} catch (e) {
  fail(String(e).slice(0, 700))
  await win.screenshot({ path: join(outDir, 'failed.png') }).catch(() => {})
} finally {
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {})
}
process.exit(code)
