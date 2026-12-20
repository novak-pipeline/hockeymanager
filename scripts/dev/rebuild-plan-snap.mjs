/**
 * Rebuild plan UI check (docs/GM-CAREER-AUDIT.md §7): load a save into the REAL app (isolated
 * user data, off-screen, muted), open Club Vision and photograph the rebuild plan panel and the
 * job-security line, then the inbox's plan letters.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/dev/rebuild-plan-snap.mjs <outDir> <saveName>
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2]
const saveName = process.argv[3] ?? 'plan'
mkdirSync(outDir, { recursive: true })
const errors = []
const facts = {}

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_MUTE: '1' } })
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  await bw.evaluate((w) => { w.setSize(1600, 1000) })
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
  await win.waitForTimeout(1500)
}
async function scrollToPanel(title) {
  return win.evaluate((t) => {
    const el = [...document.querySelectorAll('.panel')].find((e) => e.textContent.includes(t))
    el?.scrollIntoView({ block: 'start' })
    return el ? el.innerText.slice(0, 3000) : null
  }, title)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  // The season's Wrapped cards and any welcome overlay come first.
  for (let k = 0; k < 3; k++) {
    const skip = win.locator('button:has-text("Skip")')
    if (await skip.count()) await skip.first().click().catch(() => {})
    await win.keyboard.press('Escape'); await win.waitForTimeout(400)
  }

  await win.locator('a, button, [role=link], li').filter({ hasText: /^\s*Club Vision\s*$/ }).first().click()
  await win.waitForSelector('text=Job security', { timeout: 20000 })
  await win.waitForTimeout(9000) // let the achievement toasts clear
  facts.plan = await scrollToPanel('The rebuild plan')
  await snap('club-vision-plan')
  facts.security = await scrollToPanel('Job security')
  await snap('club-vision-security')

  await palette('Inbox')
  await win.waitForTimeout(1500)
  facts.inbox = await win.evaluate(() => document.querySelector('main, .main, section')?.innerText.slice(0, 3000))
  await snap('inbox')
} catch (e) {
  console.error('FAILED', e)
  await win.screenshot({ path: join(outDir, 'failure.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'facts.json'), JSON.stringify(facts, null, 2))
  writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
  await app.close()
}
