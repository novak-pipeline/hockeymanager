/**
 * One-off: photograph the re-sign screen in the REAL app, on a prepared save
 * sitting in the June window with expiring farm men.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 node scripts/dev/resign-farm-snap.mjs <outDir> <saveName>
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [outDir, saveName] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const errors = []

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env } })
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
const bw = await app.browserWindow(win)

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  await bw.evaluate((b) => { b.setContentSize(1760, 1400) })
  await win.waitForTimeout(800)
  await win.screenshot({ path: join(outDir, '00-landing.png') })
  await win.click('button:has-text("Decline")', { timeout: 2000 }).catch(() => {})
  await win.click('text=Competitions', { timeout: 8000 })
  await win.waitForTimeout(600)
  await win.screenshot({ path: join(outDir, '00b-nav.png') })
  await win.getByText('Offseason', { exact: true }).last().click({ timeout: 8000 })
  await win.waitForSelector('text=/Re-sign your players/', { timeout: 15000 })
  await win.waitForTimeout(1200)
  await win.evaluate(() => {
    const t = [...document.querySelectorAll('table')].find((el) => /Their ask/.test(el.textContent ?? ''))
    t?.scrollIntoView({ block: 'center' })
  })
  await win.waitForTimeout(500)
  await win.screenshot({ path: join(outDir, '01-resign.png') })
  const show = win.locator('button:has-text("Show depth")')
  if (await show.count()) {
    await show.first().click()
    await win.waitForTimeout(500)
    await win.screenshot({ path: join(outDir, '02-resign-depth.png') })
    await win.locator('button:has-text("Clear depth off the list")').first().click()
    await win.waitForTimeout(1200)
    await win.screenshot({ path: join(outDir, '03-resign-cleared.png') })
  }
  const text = await win.evaluate(() => document.body.innerText)
  writeFileSync(join(outDir, 'text.txt'), text)
} finally {
  writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
  await app.close()
}
