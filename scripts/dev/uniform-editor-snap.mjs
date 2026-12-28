/**
 * UNIFORM EDITOR, driven in the BUILT app at 1366x768: change a sweater, undo, copy one, see the warnings, save, and read the
 * files back; then the same for a painted sheet from the example mod. Prints what a change of clothes costs.
 *
 *   node scripts/dev/uniform-editor-snap.mjs <emptyUserDataDir> <outDir>     (about a minute)
 *
 * SAFETY: HOCKEY_USER_DATA=<dir>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userArg, outArg] = process.argv.slice(2)
if (!userArg || !outArg) throw new Error('usage: uniform-editor-snap.mjs <emptyUserDataDir> <outDir>')
const [userData, outDir] = [resolve(userArg), resolve(outArg)]
mkdirSync(outDir, { recursive: true })
for (const m of ['lakeland-league', 'lakeland-kits']) cpSync(join(root, 'examples', 'mod-examples', m), join(userData, 'mods', m), { recursive: true })
mkdirSync(join(userData, 'mods', 'broken-kits'), { recursive: true })
writeFileSync(join(userData, 'mods', 'broken-kits', 'kits.json'), JSON.stringify({ teams: { 'Lake Bears': { uniforms: { home: { base: 'purplish', sheet: 'nowhere.png' } } } } }))
const say = (...a) => console.log('UE', ...a)
let code = 0
const check = (ok, what) => { say(ok ? 'ok  ' : 'FAIL', what); if (!ok) code = 1 }

const app = await _electron.launch({
  args: [root, '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('pageerror', (e) => { say('page error', String(e)); code = 1 })
const shot = async (name) => { await win.waitForTimeout(900); await win.screenshot({ path: join(outDir, `${name}.png`) }) }
const part = (legend) => win.locator('.ue-part', { has: win.locator(`legend:text-is("${legend}")`) })
const colour = (legend, row, value) => part(legend).locator(`[role="group"][aria-label="${row}"] input[type="color"]`).first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, value)
const choose = (legend, row, value) => part(legend).locator('label.ue-row', { has: win.locator(`span:text-is("${row}")`) }).locator('select').selectOption(value)
const cost = () => win.evaluate(() => Math.round(window.__uniform?.lastPaint ?? -1))
try {
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1366, 768) } })
  await win.setViewportSize({ width: 1366, height: 768 })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Mods")')
  await win.waitForSelector('.mods-row')
  await shot('0-mods')
  check((await win.locator('.mods-problem').allInnerTexts()).some((t) => t.includes('purplish')), 'a broken uniform is named on the Mods screen')
  await win.click('[data-testid="mods-uniforms"]')
  const t0 = Date.now()
  await win.waitForSelector('.ue-man canvas', { timeout: 60000 })
  await win.waitForFunction(() => (window.__uniform?.lastPaint ?? 0) > 0, null, { timeout: 60000 })
  say('the man stands dressed after', Date.now() - t0, 'ms')
  await shot('1-editor')
  await win.click('[data-testid="ue-back"]')
  await shot('2-back')
  await win.click('.ue-turn .mk-chip >> nth=0')
  await colour('Sweater', 'Colour', '#4b2e83')
  await win.click('[data-testid="ue-pat-chestBand"]')
  await choose('Sweater', 'Shoulders', 'yoke')
  await choose('Number and name', 'Number lettering', 'serif')
  await part('Stripes').locator('button:has-text("Add a stripe")').first().click()
  await shot('3-changed')
  say('one change of clothes', await cost(), 'ms')
  await colour('Number and name', 'Number', '#4a3080')
  await win.waitForTimeout(300)
  check((await win.locator('.ue-warn li').allInnerTexts()).some((t) => t.includes('numbers')), 'numbers nobody can read are warned of')
  await win.click('[data-testid="ue-away"]')
  await colour('Sweater', 'Colour', '#4c3186')
  await win.waitForTimeout(300)
  check((await win.locator('.ue-warn li').allInnerTexts()).some((t) => t.includes('too much alike')), 'home and away alike are warned of')
  await shot('4-warnings')
  await win.click('[data-testid="ue-undo"]')
  await win.click('[data-testid="ue-undo"]')
  await win.waitForTimeout(300)
  check(await win.locator('.ue-warn li').count() === 0, 'undo takes both back')
  await win.click('[data-testid="ue-third"]')
  await win.locator('[data-testid="ue-copy"]').evaluate((el) => { const o = el.querySelectorAll('optgroup')[7].querySelectorAll('option')[0]; el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })) })
  await shot('5-copied')
  await win.click('[data-testid="ue-save"]')
  await win.waitForFunction(() => document.querySelector('[data-testid="ue-save"]').disabled, null, { timeout: 10000 })
  await shot('6-saved')
  const kits = join(userData, 'mods', 'my-uniforms', 'kits.json')
  check(existsSync(kits) && Object.values(JSON.parse(readFileSync(kits, 'utf8')).teams)[0].uniforms.home.base === '#4b2e83', 'the file holds the new home sweater')
  // the example league, with a painted sheet
  // the designs and the patterns, picked from their pictures
  await win.click('[data-testid="ue-home"]')
  for (const d of ['jagged', 'fade']) { await win.click(`[data-testid="ue-design-${d}"]`); await shot(`d-${d}`) }
  await win.locator('.ue-looks').nth(1).scrollIntoViewIfNeeded()
  for (const p of ['camo', 'halves', 'bolt', 'shards', 'claws']) { await win.click(`[data-testid="ue-pat-${p}"]`); await shot(`p-${p}`) }
  await win.click('[data-testid="ue-pat-camo"]')
  await win.click('[data-testid="ue-back"]')
  await shot('p-camo-back')
  await win.click('.ue-turn .mk-chip >> nth=0')
  await win.click('[data-testid="ue-save"]')
  await win.waitForFunction(() => document.querySelector('[data-testid="ue-save"]').disabled, null, { timeout: 10000 })
  check(readFileSync(kits, 'utf8').includes('"camo"'), 'a picked pattern is in the file')
  await win.selectOption('.ue-clubs select', 'lakeland-league')
  await win.waitForTimeout(500)
  await win.click('.ue-club:has-text("Northport")')
  await shot('7-example-home')
  await win.click('[data-testid="ue-third"]')
  await shot('8-example-third')
} catch (e) { say('stopped', String(e)); code = 1; await win.screenshot({ path: join(outDir, 'x-stopped.png') }).catch(() => {}) }
await app.close()
process.exit(code)
