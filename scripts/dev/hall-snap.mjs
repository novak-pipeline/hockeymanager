/**
 * One-off: load a save into the REAL app (isolated user data, off-screen) and
 * photograph the Hall tab, the Job Market's former players, a retired man's
 * profile and his Actions menu, plus a retired man who said no.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 node scripts/dev/hall-snap.mjs <outDir> [saveNameFragment]
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2]
const saveName = process.argv[3] ?? 'autopilot'
mkdirSync(outDir, { recursive: true })
const errors = []
const facts = {}

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env } })
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  await bw.evaluate((w) => { w.setSize(1760, 990) })
} catch { /* best effort */ }
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

async function snap(name) {
  await win.waitForTimeout(900)
  await win.screenshot({ path: join(outDir, `${name}.png`) })
  console.log('snap', name)
}
async function palette(text) {
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(300)
  await win.keyboard.type(text)
  await win.waitForTimeout(700)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(1200)
}
const actionLabels = () => win.evaluate(() => [...document.querySelectorAll('.pa-menu .pa-label, .pa-menu .pa-group')].map((e) => e.textContent))

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  await palette('History')
  await win.click('button.tab:has-text("The Hall")', { timeout: 15000 })
  await win.waitForSelector('text=The Calendar', { timeout: 15000 })
  await snap('hall-top')
  facts.hallCalendar = await win.evaluate(() => [...document.querySelectorAll('.panel, section')].find((e) => e.textContent.includes('The Calendar'))?.innerText.slice(0, 300))
  await win.evaluate(() => { const t = [...document.querySelectorAll('input')].find((i) => i.placeholder?.startsWith('Name or class')); t?.scrollIntoView({ block: 'start' }) })
  await snap('hall-members')
  await win.fill('input[placeholder^="Name or class"]', '2026')
  await snap('hall-class-2026')
  await win.fill('input[placeholder^="Name or class"]', '')
  await win.selectOption('select[aria-label="Category"]', 'builder')
  await snap('hall-builders')

  await palette('Job Market')
  await win.waitForSelector('text=Former Players Looking for Work', { timeout: 15000 })
  await win.evaluate(() => { [...document.querySelectorAll('.panel')].find((e) => e.textContent.includes('Former Players'))?.scrollIntoView({ block: 'start' }) })
  await snap('job-market-former-players')

  const link = win.locator('.panel:has-text("Former Players") .player-link').first()
  facts.openMan = await link.textContent()
  await link.click()
  await win.waitForSelector('text=After hockey', { timeout: 15000 })
  await snap('retired-profile')
  await win.click('button.pp-actions')
  await win.waitForTimeout(400)
  facts.openActions = await actionLabels()
  await snap('retired-profile-actions')
  await win.click('.pa-menu button:has-text("Offer a staff job")')
  await win.waitForTimeout(400)
  facts.openJobs = await actionLabels()
  await snap('retired-profile-jobs')
  await win.keyboard.press('Escape')

  // A real hire through the Job Market: the first former player a click can take.
  await palette('Job Market')
  await win.waitForSelector('text=Former Players Looking for Work', { timeout: 15000 })
  const row = win.locator('.panel:has-text("Former Players") tr:has(button:has-text("Assistant coach"))').first()
  facts.hiredMan = await row.locator('.player-link').textContent()
  await row.locator('button:has-text("Assistant coach")').click()
  await win.waitForTimeout(600)
  await snap('job-market-confirm')
  const confirm = win.locator('button:has-text("Hire him")')
  if (await confirm.count()) await confirm.click()
  await win.waitForTimeout(1500)
  await snap('job-market-after-hire')
  facts.stillListed = await win.locator(`.panel:has-text("Former Players") .player-link:text-is("${facts.hiredMan}")`).count()
  await win.click('button:has-text("Staff"), a:has-text("Staff")').catch(() => {})
  await win.waitForTimeout(1200)
  facts.onStaffPage = await win.locator(`text=${facts.hiredMan}`).count()
  await snap('staff-after-hire')
} catch (e) {
  console.error('FAILED', e)
  await win.screenshot({ path: join(outDir, 'failure.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'facts.json'), JSON.stringify(facts, null, 2))
  writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
  await app.close()
}
