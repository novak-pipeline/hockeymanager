/**
 * The club adviser on the Staff page, photographed in the built app on a prepared save: at work, each list of men he can be
 * sent to, a job given, and the offer on a legend's page when the club has nobody.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> node scripts/dev/adviser-snap.mjs <outDir> [language]
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [out, lang] = process.argv.slice(2)
if (!process.env.HOCKEY_USER_DATA || !out) throw new Error('needs HOCKEY_USER_DATA and an out dir')
mkdirSync(out, { recursive: true })
const app = await _electron.launch({ args: [root, '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' } })
const win = await app.firstWindow()
win.on('pageerror', (e) => console.log('page error', String(e)))
win.setDefaultTimeout(30000)
const shot = async (n) => { await win.waitForTimeout(900); await win.screenshot({ path: join(out, `${n}.png`) }) }
const panel = win.locator('[data-testid="adviser"]')
try {
  await win.setViewportSize({ width: 1366, height: 768 })
  if (lang) { await win.evaluate((l) => localStorage.setItem('hm.language', l), lang); await win.reload() }
  await win.locator('.title-item', { hasText: /Load career|Karriere laden/ }).first().click({ timeout: 90000 })
  await win.locator('.savemgr-row button').first().click()
  await win.waitForSelector('.sidebar-item', { timeout: 240000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) await win.keyboard.press('Escape')
  await win.locator('.sidebar-item', { hasText: /^(Staff|Mitarbeiter|Personnel|Stab)$/ }).first().click()
  await panel.scrollIntoViewIfNeeded()
  await shot('1-staff')
  for (const kind of ['kid', 'talk', 'word']) {
    const b = win.locator(`[data-testid="adviser-job-${kind}"]`)
    if (!(await b.count())) { console.log('busy or spent:', await panel.innerText()); break }
    await b.click(); await panel.scrollIntoViewIfNeeded(); await shot(`2-${kind}`)
  }
  const kid = win.locator('[data-testid="adviser-job-kid"]')
  if (await kid.count()) {
    await kid.click()
    await panel.locator('.btn[aria-label]').first().click()
    await win.waitForTimeout(1500); await panel.scrollIntoViewIfNeeded(); await shot('3-given')
  }
  await panel.locator('.btn').last().click(); await shot('4-let-go')
  await win.locator('button.btn', { hasText: /Let him go|Entlassen/ }).last().click()
  await win.waitForTimeout(1500)
  const none = win.locator('[data-testid="adviser-none"]')
  if (await none.count()) {
    await none.scrollIntoViewIfNeeded(); await shot('5-none')
    await none.locator('.player-link').first().click(); await shot('6-legend')
  }
} catch (e) { console.log('stopped', String(e).slice(0, 400)); await win.screenshot({ path: join(out, 'x.png') }).catch(() => {}) }
await app.close()
