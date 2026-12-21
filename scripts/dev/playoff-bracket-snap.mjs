/**
 * Load a save into the REAL app (isolated user data, off-screen, muted) and
 * photograph the playoff bracket at 1366×768 and 1920×1080, a series opened,
 * and the playoff stats tab. Also reports whether the page scrolls and
 * whether any two bracket boxes overlap. Saves come from
 * src/engine/career/playoffSnapSaves.harness.test.ts.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/dev/playoff-bracket-snap.mjs <outDir> <saveNameFragment> [prefix]
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2]
const saveName = process.argv[3] ?? 'po-b'
const prefix = process.argv[4] ?? saveName
mkdirSync(outDir, { recursive: true })
const errors = []
const facts = {}

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_MUTE: '1' } })
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
const bw = await app.browserWindow(win)
/** Size the page (not the window) to w×h CSS pixels: the app's zoom and the
 *  display scale make the two differ, so measure and correct once. */
async function size(w, h) {
  let cw = w, ch = h
  for (let k = 0; k < 3; k++) {
    await bw.evaluate((bwin, [a, b]) => { bwin.setContentSize(Math.round(a), Math.round(b)) }, [cw, ch])
    await win.waitForTimeout(700)
    const [iw, ih] = await win.evaluate(() => [window.innerWidth, window.innerHeight])
    if (Math.abs(iw - w) <= 2 && Math.abs(ih - h) <= 2) break
    cw = cw * (w / iw)
    ch = ch * (h / ih)
  }
  await win.waitForTimeout(500)
}

async function settle() {
  for (let i = 0; i < 120; i++) {
    const busy = await win.evaluate(() => /Loading…|Loading\.\.\./.test(document.body.innerText))
    if (!busy) break
    await win.waitForTimeout(500)
  }
  await win.waitForTimeout(900)
}
async function snap(name) {
  await settle()
  await win.screenshot({ path: join(outDir, `${prefix}-${name}.png`) })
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
/** Page scroll and box overlap, measured in the page. */
async function measure(tag) {
  facts[tag] = await win.evaluate(() => {
    const main = document.querySelector('.shell-main')
    const scroll = main ? { scrollH: main.scrollHeight, clientH: main.clientHeight, scrolls: main.scrollHeight > main.clientHeight + 1 } : null
    const boxes = [...document.querySelectorAll('.po-box')].map((b) => b.getBoundingClientRect())
    let overlaps = 0
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++
    }
    const offscreen = boxes.filter((r) => r.bottom > window.innerHeight + 1 || r.right > window.innerWidth + 1).length
    const narrowest = boxes.length ? Math.round(Math.min(...boxes.map((r) => r.width))) : null
    return { viewport: [window.innerWidth, window.innerHeight], scroll, boxes: boxes.length, overlaps, offscreen, narrowest }
  })
}

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  // A ringing phone covers the bracket's corner: let it go to voicemail (scratch data only).
  async function hangUp() {
    const decline = win.locator('button:has-text("Decline")')
    if (await decline.count()) { await decline.first().click().catch(() => {}); await win.waitForTimeout(600) }
  }
  await hangUp()

  await size(1366, 768)
  await palette('Playoffs')
  await win.waitForSelector('[data-testid="playoff-bracket"]', { timeout: 90000 })
  await hangUp()
  await snap('bracket-1366')
  await measure('bracket1366')
  await size(1920, 1080)
  await snap('bracket-1920')
  await measure('bracket1920')

  const cards = win.locator('[data-testid="series-card"]')
  const n = await cards.count()
  facts.seriesCards = n
  // Open the series with the most games (the richest one to read).
  if (n > 0) {
    let pick = 0, most = -1
    for (let i = 0; i < n; i++) {
      const t = (await cards.nth(i).innerText()).length
      if (t > most) { most = t; pick = i }
    }
    await cards.nth(pick).click()
    await win.waitForSelector('[data-testid="series-story"]', { timeout: 5000 }).catch(() => {})
    await snap('series-1920')
    facts.opened = await win.evaluate(() => document.querySelector('[data-testid="series-story"]')?.innerText ?? null)
    await win.keyboard.press('Escape')
    await win.waitForTimeout(400)
  }

  const toStats = win.locator('[data-testid="to-playoff-stats"]')
  if (await toStats.count()) await toStats.click()
  else await palette('Playoff stats')
  await win.waitForTimeout(1200)
  if (await win.locator('[data-testid="playoff-stats"]').count()) {
    await snap('stats-1920')
    await measure('stats1920')
    facts.statsHead = await win.evaluate(() => document.querySelector('[data-testid="playoff-stats"]')?.innerText.slice(0, 600) ?? document.body.innerText.slice(0, 400))
    await size(1366, 768)
    await snap('stats-1366')
    const goalies = win.locator('button:has-text("Goalies")')
    if (await goalies.count()) {
      await goalies.first().click()
      await win.waitForTimeout(500)
      await snap('stats-goalies-1366')
    }
  }
} catch (e) {
  errors.push(String(e))
  await win.screenshot({ path: join(outDir, `${prefix}-error.png`) }).catch(() => {})
} finally {
  writeFileSync(join(outDir, `${prefix}-facts.json`), JSON.stringify({ facts, errors }, null, 2))
  await app.close()
}
