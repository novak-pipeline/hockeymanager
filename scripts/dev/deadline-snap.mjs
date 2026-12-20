/**
 * Deadline-day photo walk: launch the real built app off a throwaway user-data
 * folder, resume a save held on deadline day, and photograph the day.
 *
 * Usage: node scripts/dev/deadline-snap.mjs <userDataDir> <outDir>
 * <userDataDir>/saves must hold a save parked at the deadline. The window stays
 * off every display (HOCKEY_OFFSCREEN=1). Never point this at the real saves.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: deadline-snap.mjs <userDataDir> <outDir>')
mkdirSync(outDir, { recursive: true })

const errors = []
const log = []
const note = (s) => { log.push(s); console.log(s) }

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1' },
})
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.setSize(1760, 990) })

const shot = async (name) => {
  await win.waitForTimeout(500)
  await win.screenshot({ path: join(outDir, `${name}.png`) })
  note(`shot ${name}`)
}
const clockText = () => win.locator('[role="timer"]').getAttribute('aria-label')
const click = async (sel) => { await win.locator(sel).first().click({ timeout: 20000 }) }

try {
await win.locator('.title-menu button:has-text("Continue")').first().click({ timeout: 120000 })
await win.locator('[role="timer"], .topbar, .topnav').first().waitFor({ timeout: 180000 })
await win.waitForTimeout(3000)

// The shell walks the GM to the desk; the top-bar chip is the way back if not.
if ((await win.locator('[role="timer"]').count()) === 0) await click('button:has-text("Deadline day")')
await win.locator('[role="timer"]').waitFor({ timeout: 60000 })
note(`clock: ${await clockText()}`)
await shot('01-morning-8am')

// Shop from the desk: stays on this screen.
const shopBtn = win.locator('button:text-is("Shop")').first()
await shopBtn.click({ timeout: 20000 })
await win.waitForTimeout(800)
note(`after shop, still on desk: ${(await win.locator('[role="timer"]').count()) === 1}; clock ${await clockText()}`)
await shot('02-shopped-from-desk')

// One block by hand, then a jump to an hour, then the sim (it stops on a warning).
await click('button:has-text("To 8:30 AM")')
await win.waitForTimeout(1200)
note(`one block: ${await clockText()}`)
await click('button[title="Jump to 10:00 AM"]')
await win.waitForTimeout(1500)
note(`jump: ${await clockText()}`)
await shot('03-morning-10am')

await click('button[title="Jump to 1:00 PM"]')
await win.waitForTimeout(2000)
note(`midday: ${await clockText()}`)
await shot('04-midday-ticker')

// Scrolled desk: the clock must still be on screen.
const stuck = await win.evaluate(() => {
  const t = document.querySelector('[role="timer"]')
  let s = t?.parentElement
  while (s && !(/(auto|scroll)/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight + 1)) s = s.parentElement
  if (s) s.scrollTop = 500
  const r = t?.getBoundingClientRect()
  return { scroller: s?.className ?? null, scrolled: s?.scrollTop ?? 0, top: r?.top ?? null, visible: !!r && r.top >= 0 && r.bottom <= window.innerHeight }
})
note(`sticky: ${JSON.stringify(stuck)}`)
await shot('05-scrolled-clock-stays')

await click('button:has-text("Sim to the buzzer")')
await win.waitForTimeout(2500)
note(`sim stopped: ${await clockText()}`)
const warned = await win.locator('button:has-text("Make your move")').count()
note(`warnings on screen: ${warned}`)
await shot('06-warning')

// The way into Trade Centre and the way back.
if (warned > 0) await click('button:has-text("Make your move")')
else await click('button:has-text("Open the trade office")')
await win.locator('button:has-text("Back to Deadline Day")').waitFor({ timeout: 20000 })
await shot('07-trade-centre-back-button')
await click('button:has-text("Back to Deadline Day")')
await win.locator('[role="timer"]').waitFor({ timeout: 20000 })
note(`back on desk: ${await clockText()}`)

// Top-bar Continue walks one block.
await click('button:has-text("Continue to")')
await win.waitForTimeout(1500)
note(`continue: ${await clockText()}`)
for (let i = 0; i < 6; i++) {
  if (await win.locator('button:has-text("Continue"):not(.topbar *)').count() && (await clockText()).includes('Window shut')) break
  await click('button:has-text("Sim to the buzzer")')
  await win.waitForTimeout(2500)
  note(`sim: ${await clockText()}`)
  if ((await clockText()).includes('Window shut')) break
  if (i === 0) await shot('08-stopped-again')
}
await shot('09-buzzer')

} catch (e) {
  note(`FAILED: ${e}`)
  await win.screenshot({ path: join(outDir, 'failed.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'log.txt'), `${log.join('\n')}\n\nconsole errors (${errors.length}):\n${errors.join('\n')}\n`)
  await app.close()
}
