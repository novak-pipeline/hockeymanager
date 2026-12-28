/**
 * THE EXPANSION CLUB, driven in the BUILT app at 1366x768 without the graphics card: the mode's switch, the club's own
 * screen, the contract, the expansion draft (a man taken, an offer answered, the app closed and the draft taken up again, the
 * rest by the staff) and the career it opens. A bookmark that can't be read is dropped on the way in.
 *
 *   node scripts/dev/expansion-snap.mjs <emptyUserDataDir> <outDir>     (two or three minutes)
 *
 * SAFETY: HOCKEY_USER_DATA=<dir>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userArg, outArg] = process.argv.slice(2)
if (!userArg || !outArg) throw new Error('usage: expansion-snap.mjs <emptyUserDataDir> <outDir>')
const [userData, outDir] = [resolve(userArg), resolve(outArg)]
mkdirSync(outDir, { recursive: true })
const say = (...a) => console.log('EXPANSION', ...a)
let code = 0
const check = (ok, what) => { say(ok ? 'ok  ' : 'FAIL', what); if (!ok) code = 1 }

const launch = () => _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', HOCKEY_GPU: '0' },
})
let app, win
const open = async () => {
  app = await launch()
  win = await app.firstWindow()
  win.on('pageerror', (e) => { say('page error', String(e)); code = 1 })
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1366, 768) } })
  await win.setViewportSize({ width: 1366, height: 768 })
  await win.waitForSelector('.title-menu', { timeout: 120000 })
}
const shot = async (name) => { await win.waitForTimeout(700); await win.screenshot({ path: join(outDir, `${name}.png`), timeout: 120000 }); say('shot', name) }
const tap = (id) => win.click(`[data-testid="${id}"]`, { timeout: 120000 })
const settled = () => win.waitForFunction(() => !document.querySelector('[data-testid="xd-rest"]')?.disabled, null, { timeout: 120000 })
try {
  await open()
  await win.evaluate(() => localStorage.setItem('dhm.openDraft', '{"v":1,"kind":"expansion","seed":4,"modId":"","team":{"teamId":"exp0","name":"Us"},"form":{}}'))
  await app.close()
  await open()
  check(await win.getByText("The draft you left couldn't be read").count() === 1 && await win.locator('text=Continue your draft').count() === 0, 'an unreadable bookmark is dropped, and the GM is told')
  await shot('0-unreadable')
  await win.click('.title-item:has-text("New")')
  await tap('league-rules')
  await tap('expansion-on')
  await win.locator('[data-testid="expansion-on"]').scrollIntoViewIfNeeded()
  await shot('1-modes')
  await win.click('.lr-foot .mk-cta')
  await shot('2-setup')
  await win.locator('.mk-cta').last().click()
  await win.waitForSelector('[data-testid="expansion-club"]', { timeout: 240000 })
  await shot('3-club')
  await win.fill('[data-testid="xc-abbr"]', 'B')
  await shot('4-club-wrong')
  check(await win.locator('[data-testid="xc-next"]').isDisabled(), 'a club with a short form of one letter cannot go on')
  await win.locator('.xc-panel .mk-chip').nth(4).click()
  await shot('5-club-other')
  await tap('xc-next')
  await win.waitForSelector('[data-testid="expansion-club"]', { state: 'detached', timeout: 240000 })
  await shot('6-contract')
  await win.locator('.mk-cta').last().click()
  await win.waitForSelector('[data-testid="expansion-draft"]', { timeout: 120000 })
  await shot('7-draft')
  await win.locator('[data-testid="xd-board"] .fd-take').first().click()
  await settled()
  const offer = win.locator('.xd-offers li').first()
  if (await offer.count()) { await offer.locator('button', { hasText: 'Ask for more' }).click(); await settled(); await offer.locator('button', { hasText: 'Accept' }).click(); await settled() }
  await shot('8-picked')
  const state = () => win.evaluate(() => [...document.querySelectorAll('.xd-club span, .xd-offers li, .xd-morning b, .fd-club h2')].map((e) => e.textContent).join('|'))
  const left = await state()
  await win.locator('.fd-top .mk-back').click()
  await shot('8a-leave')
  await win.getByText('Leave', { exact: true }).last().click()
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await shot('8b-title')
  await app.close()
  await open()
  await win.click('.title-item:has-text("Continue your draft")')
  await win.waitForSelector('[data-testid="expansion-draft"]', { timeout: 240000 })
  await shot('8c-back')
  check(await state() === left, 'the app closed and opened again: the same club, picks and deals')
  await tap('xd-everyone')
  await shot('9-everyone')
  await tap('xd-rest')
  await settled()
  await shot('10-filled')
  check(await win.locator('[data-testid="xd-done"]').isEnabled(), 'the staff fills a list that meets the rules')
  await tap('xd-done')
  await win.waitForTimeout(500)
  await shot('11-confirm')
  await win.locator('button', { hasText: 'Hand in the list' }).last().click()
  await win.waitForSelector('.sidebar, nav.side, .topbar', { timeout: 240000 })
  await win.waitForTimeout(6000)
  await shot('12-career')
  await win.getByText('Got it', { exact: true }).click({ timeout: 5000 }).catch(() => {})
  for (const page of ['Inbox', 'Roster', 'Tactics', 'Competitions', 'Offseason']) {
    await win.locator('.sidebar, nav').getByText(page, { exact: true }).first().click({ timeout: 8000 }).then(() => win.waitForTimeout(2500)).then(() => shot(`13-${page.toLowerCase()}`)).catch(() => say('no page', page))
  }
  for (const tab of ['Lottery', 'Draft']) {
    await win.getByText(tab, { exact: true }).first().click({ timeout: 8000 }).then(() => win.waitForTimeout(2500)).then(() => shot(`14-${tab.toLowerCase()}`)).catch(() => say('no tab', tab))
  }
  check(true, 'the career opened')
} catch (e) { say('FAIL', String(e).slice(0, 600)); code = 1; await shot('zz-failed').catch(() => {}) } finally { await app.close() }
process.exit(code)
