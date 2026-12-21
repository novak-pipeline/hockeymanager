/**
 * Value pass UI checks (scratch; not shipped). Loads a COPY of a save in the
 * BUILT worktree app and screenshots:
 *  1. the squad list (value tiers),
 *  2. Trade Block tab ("Your block"),
 *  3. Deal Balance: a goalie block (ask for one of their two goalies),
 *  4. Deal Balance: a cap block (send them more salary than they can carry),
 *  5. Deal Balance: a plain price read, with the cap sheet.
 * Names come from --plan=<json> written beforehand from the save.
 *
 * SAFETY: HOCKEY_USER_DATA=<out>/userdata, HOCKEY_OFFSCREEN=1, muted, real
 * saves SHA1-fingerprinted before and after.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = 'K:/Hockey Game/.claude/worktrees/agent-a1745b93f5e14fd0f'
const arg = (k, d) => { const hit = process.argv.find((a) => a.startsWith(`--${k}=`)); return hit ? hit.slice(k.length + 3) : d }
const OUT = arg('out')
const SAVE = arg('save')
const plan = JSON.parse(readFileSync(arg('plan'), 'utf8'))
const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, 'userdata')
rmSync(userData, { recursive: true, force: true })
mkdirSync(join(userData, 'saves'), { recursive: true })
copyFileSync(SAVE, join(userData, 'saves', 'slot-1.json'))

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
const texts = {}
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setSize(1600, 1300) } })
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr', { timeout: 10000 })
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2000)
  await win.screenshot({ path: join(OUT, '0-loaded.png') })
  // Clear anything that holds the screen (a presser goes to the PR director).
  for (const label of ['Send the PR director', 'Close', 'Later']) {
    const b = win.locator('button', { hasText: label }).first()
    if (await b.count() && await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await win.waitForTimeout(800) }
  }
  await win.keyboard.press('Escape').catch(() => {})
  const nav = async (label) => {
    await win.locator('nav.sidebar button.sidebar-item', { hasText: label }).first().click({ timeout: 8000 })
    await win.waitForTimeout(1500)
  }
  // 1. Squad list.
  await nav('Roster')
  await win.screenshot({ path: join(OUT, '1-roster.png') })

  // 2. Trade block tab.
  await nav('Transfers')
  await win.locator('button.tab', { hasText: 'Trade Block' }).first().click({ timeout: 5000 })
  await win.waitForTimeout(1200)
  await win.screenshot({ path: join(OUT, '2-trade-block.png') })
  const block = win.locator('[data-testid="my-block"]').first()
  texts.block = (await block.count()) ? await block.innerText() : '(no block panel)'

  const search = win.locator('input[placeholder="Find a player…"]')
  const pickRow = async (panelIndex, name) => {
    await search.nth(panelIndex).fill(name)
    await win.waitForTimeout(500)
    await win.evaluate(({ name, panelIndex }) => {
      const panels = [...document.querySelectorAll('input[placeholder="Find a player…"]')].map((i) => i.closest('.stack'))
      const btn = [...(panels[panelIndex]?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.includes(name))
      btn?.click()
    }, { name, panelIndex })
    await win.waitForTimeout(500)
    await search.nth(panelIndex).fill('')
  }
  const desk = async (tag, partner, give, get) => {
    await win.locator('button.tab', { hasText: 'Build a Trade' }).first().click({ timeout: 5000 })
    await win.waitForTimeout(800)
    await win.locator('button.select').first().click()
    await win.locator('button', { hasText: partner }).last().click()
    await win.waitForTimeout(1500)
    for (const n of give) await pickRow(0, n)
    for (const n of get) await pickRow(1, n)
    await win.waitForTimeout(2000)
    const d = win.locator('.panel', { hasText: 'Deal balance' }).first()
    if (await d.count()) {
      await d.scrollIntoViewIfNeeded()
      await d.screenshot({ path: join(OUT, `${tag}.png`) })
      texts[tag] = await d.innerText()
    } else texts[tag] = '(no deal panel)'
    await win.screenshot({ path: join(OUT, `${tag}-full.png`) })
    // Clear the board for the next case.
    const clear = win.locator('button', { hasText: /^Clear/ }).first()
    if (await clear.count()) await clear.click().catch(() => {})
    await win.waitForTimeout(600)
  }
  for (const c of plan.cases) await desk(c.tag, c.partner, c.give, c.get)
} catch (e) {
  console.error('✖', e)
  code = 1
} finally {
  writeFileSync(join(OUT, 'texts.json'), JSON.stringify(texts, null, 2))
  await app.close().catch(() => {})
  const after = fingerprint()
  const moved = Object.keys({ ...before, ...after }).filter((f) => before[f] !== after[f])
  if (moved.length) { console.error(`✖ REAL SAVES CHANGED: ${moved.join(', ')}`); code = 3 } else console.log('▶ real saves unchanged (SHA1)')
}
process.exit(code)
