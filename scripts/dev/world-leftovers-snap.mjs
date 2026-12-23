/**
 * Photo walk for the national-team page, "Go see him" and college class years in the BUILT app, at 1920x1080
 * and 1366x768. Needs a career saved as slot "world" and a meta.json { seen, fresh, gold } beside the saves
 * folder: `seen` a kid the GM has been to see, `fresh` one he could, `gold` a country that has played.
 *
 *   node scripts/dev/world-leftovers-snap.mjs <userDataDir> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen, muted.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: world-leftovers-snap.mjs <userDataDir> <outDir>')
mkdirSync(outDir, { recursive: true })
const meta = JSON.parse(readFileSync(join(userData, 'meta.json'), 'utf8'))
const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('pageerror', (e) => console.log('PAGE ERROR', String(e)))
const bw = await app.browserWindow(win)
const size = async (w, h) => { await bw.evaluate((b, s) => { b.setContentSize(s[0], s[1]) }, [w, h]); await win.waitForTimeout(700) }
const shot = async (name) => {
  for (const [w, h] of [[1920, 1080], [1366, 768]]) { await size(w, h); await win.screenshot({ path: join(outDir, `${name}-${w}.png`) }) }
  await size(1920, 1080)
  console.log('shot', name)
}
const escape = async () => { for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(200) } }
const rail = async (label) => { await win.locator('nav.sidebar button.sidebar-item', { hasText: new RegExp(`^${label}$`) }).first().click({ timeout: 10000 }); await win.waitForTimeout(2000) }
let code = 0
try {
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.setAudioMuted(true) })
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click('.savemgr-row:has-text("world") button:has-text("Load")')
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  await escape()
  const pr = win.locator('button:has-text("Send the PR director")')
  if (await pr.count()) { await pr.first().click(); await win.waitForTimeout(1200) }
  await size(1920, 1080)
  await win.waitForTimeout(3000)
  await rail('World')
  await win.locator('nav.subtabbar button.subtab', { hasText: /^International$/ }).first().click({ timeout: 10000 })
  await win.waitForTimeout(2500)
  await shot('01-international')
  await win.locator(`button.player-link:text-is("${meta.gold}")`).first().click()
  await win.waitForSelector('[data-testid="nation-page"]', { timeout: 20000 })
  await win.waitForTimeout(800)
  await shot('02-nation-page')
  await win.locator('button.chip:text-is("Senior")').click()
  await shot('03-nation-senior-projected')
  await rail('Recruitment')
  await win.locator('text=/Draft (Prospect )?Rankings|Draft board/i').first().click()
  await win.waitForTimeout(2200)
  await shot('04-draft-rankings')
  const open = async (name) => {
    await win.locator(`text="${name}"`).first().click()
    await win.waitForSelector('[data-testid="gm-visit"]', { timeout: 20000 })
    await win.waitForTimeout(1500)
  }
  await open(meta.fresh)
  await shot('05-go-see-him')
  await win.click('[data-testid="gm-visit"]')
  await win.waitForTimeout(4500)
  await shot('06-booked')
  await rail('Recruitment')
  await win.locator('text=/Draft (Prospect )?Rankings|Draft board/i').first().click()
  await win.waitForTimeout(2200)
  await open(meta.seen)
  await win.locator('.tab:has-text("Scout"), [role="tab"]:has-text("Scout")').last().click()
  await win.waitForSelector('[data-testid="gm-nights"]', { timeout: 15000 })
  await shot('07-nights-you-were-there')
} catch (e) {
  code = 1
  console.error('FAILED', String(e.message ?? e).split('\n').slice(0, 4).join(' | '))
  await win.screenshot({ path: join(outDir, 'failure.png') }).catch(() => {})
} finally { await app.close().catch(() => {}) }
process.exit(code)
