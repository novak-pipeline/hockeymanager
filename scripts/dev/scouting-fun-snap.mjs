/**
 * Photo walk for the scouting loop (docs/SCOUTING-FUN.md) in the BUILT app, at 1920x1080: a draft kid's Scout tab
 * with our scouts' clues, backing him, the draft rankings, the Scouting Center's reports, and draft day's
 * "Who else wants him" strip with its trade link. Saves come from scoutingFunSnapSave.harness.test.ts.
 *
 *   npx electron-vite build
 *   SFUN_SAVES=<userDataDir> npx vitest run src/engine/career/scoutingFunSnapSave.harness.test.ts --no-file-parallelism
 *   node scripts/dev/scouting-fun-snap.mjs <userDataDir> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen, muted; the real saves folder is
 * fingerprinted before launch and checked unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: scouting-fun-snap.mjs <userDataDir> <outDir>')
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }
mkdirSync(outDir, { recursive: true })
const meta = JSON.parse(readFileSync(join(userData, 'meta.json'), 'utf8'))

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))
const before = fingerprint()
const errors = [], notes = []
let code = 0

async function session(slot, walk) {
  const app = await _electron.launch({
    args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
    env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
  })
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  const bw = await app.browserWindow(win)
  const shot = async (name, wait = 900) => { await win.waitForTimeout(wait); await win.screenshot({ path: join(outDir, `${name}.png`) }); console.log('shot', name) }
  const escape = async () => { for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(200) } }
  const text = async (sel) => (await win.locator(sel).first().innerText().catch(() => '')).trim()
  try {
    await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.setAudioMuted(true) })
    await win.waitForSelector('.title-menu', { timeout: 90000 })
    await win.click('.title-item:has-text("Load career")')
    await win.waitForSelector('.savemgr-row', { timeout: 20000 })
    await win.click(`.savemgr-row:has-text("${slot}") button:has-text("Load")`)
    await win.waitForSelector('.sidebar-item', { timeout: 300000 })
    await win.waitForTimeout(3000)
    await escape()
    await bw.evaluate((b) => { b.setContentSize(1920, 1080) })
    await win.waitForTimeout(800)
    await walk({ win, shot, escape, text })
  } catch (e) {
    code = 1
    console.error('FAILED', slot, String(e.message ?? e).split('\n').slice(0, 4).join(' | '))
    await win.screenshot({ path: join(outDir, `failure-${slot}.png`) }).catch(() => {})
  } finally { await app.close().catch(() => {}) }
}

await session('scouting-winter', async ({ win, shot, escape, text }) => {
  // A presser may be waiting: send the PR man.
  const pr = win.locator('button:has-text("Send the PR director")')
  if (await pr.count()) { await pr.first().click(); await win.waitForTimeout(1200) }
  await escape()
  // The normal way in: Recruitment in the sidebar, the rankings tab, his name.
  const rail = async (label) => { const x = win.locator(`.sidebar-item:has-text("${label}")`); if (await x.count()) { await x.first().click(); await win.waitForTimeout(1800); return true } return false }
  notes.push(`sidebar: ${(await win.locator('.sidebar-item').allInnerTexts()).join(' / ')}`)
  await rail('Recruitment')
  await shot('01-scouting-center')
  await win.locator('text="Reports"').first().click()
  await shot('01b-reports', 1800)
  const rankTab = win.locator('text=/Draft (Prospect )?Rankings|Draft board/i')
  if (await rankTab.count()) await rankTab.first().click()
  await win.waitForTimeout(2000)
  await shot('02-draft-rankings')
  const link = win.locator(`text="${meta.second.name}"`)
  await link.first().click()
  await win.waitForSelector('[data-testid="my-guy"]', { timeout: 20000 })
  await win.locator('.tab:has-text("Scout"), [role="tab"]:has-text("Scout")').last().click()
  await win.waitForSelector('[data-testid="scout-clues"]', { timeout: 15000 })
  await shot('03-scout-tab-clues')
  notes.push(`clues: ${await text('[data-testid="scout-clues"]')}`)
  await win.click('[data-testid="my-guy"]')
  await win.waitForSelector('[data-testid="my-guy-takes"]', { timeout: 20000 })
  await shot('04-backed-him', 4500)
  notes.push(`takes: ${await text('[data-testid="my-guy-takes"]')}`)
  await rail('Recruitment')
  const again = win.locator('text=/Draft (Prospect )?Rankings|Draft board/i')
  if (await again.count()) await again.first().click()
  await shot('05-rankings-your-man', 2500)
})

await session('scouting-draft', async ({ win, shot, escape, text }) => {
  for (let i = 0; i < 4 && !(await win.locator('[data-testid="draft-tab-ours"]').count()); i++) {
    await win.click('.btn-hero').catch(() => {})
    await win.waitForTimeout(3000)
    const c = win.locator('button:text-is("Close")')
    if (await c.count()) await c.last().click().catch(() => {})
    await escape()
  }
  await win.waitForSelector('[data-testid="draft-wanted"]', { timeout: 30000 })
  await shot('06-draft-who-else-wants-him')
  notes.push(`wanted: ${await text('[data-testid="draft-wanted"]')}`)
  const jump = win.locator('[data-testid="draft-wanted"] button.btn')
  if (await jump.count()) {
    await jump.first().click()
    await shot('07-trade-up-from-the-strip', 3500)
    await win.goBack().catch(() => {})
    await win.click('.sidebar-item:has-text("Offseason")')
    await win.waitForTimeout(1500)
    await win.locator('text="Draft"').first().click()
    await win.waitForTimeout(2500)
  } else notes.push('no jump button on this strip')
  const sim = win.locator('button:has-text("Sim to my pick")')
  if (await sim.count()) { await sim.first().click(); await win.waitForTimeout(7000); await escape() }
  await shot('08-on-the-clock')
  notes.push(`wanted on the clock: ${await text('[data-testid="draft-wanted"]')}`)
})

await session('scouting-payoff', async ({ win, shot, escape }) => {
  const m = meta.mail.find((x) => x.by) ?? meta.mail[0]
  await escape()
  await win.click('.sidebar-item:has-text("Inbox")')
  await win.waitForTimeout(1500)
  await win.locator(`text="${m.h}"`).first().click()
  await shot('09-payoff-mail')
  notes.push(`payoff: ${m.h} | ${m.b} | ${m.by}`)
})

writeFileSync(join(outDir, 'notes.txt'), notes.join('\n\n'))
console.log(notes.join('\n\n'))
console.log(`console errors: ${errors.length}`)
for (const e of errors.slice(0, 6)) console.log('  !', e.slice(0, 300))
if (JSON.stringify(before) !== JSON.stringify(fingerprint())) { console.error('REAL SAVES CHANGED'); code = 3 }
process.exit(code)
