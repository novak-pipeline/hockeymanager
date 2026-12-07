/**
 * One-off: load a saved long-history career into the REAL app (isolated user
 * data, off-screen) and photograph Club Info (own club + a rival), a player
 * profile with a club standing, the squad with badges, and Club Vision.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 node scripts/dev/club-pages-snap.mjs <outDir> <rivalName>
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2]
const rival = process.argv[3] ?? ''
mkdirSync(outDir, { recursive: true })
const errors = []

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env } })
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  await bw.evaluate((w) => { w.setSize(1760, 990) })
} catch { /* best effort */ }
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

async function snap(name) {
  await win.waitForTimeout(900)
  await win.evaluate(() => { for (const el of document.querySelectorAll('*')) { if (el.scrollTop) el.scrollTop = 0 } })
  await win.screenshot({ path: join(outDir, `${name}.png`) })
  console.log('snap', name)
}
async function full(name) {
  // Tall capture of the scroll container so the whole page is visible.
  await win.waitForTimeout(600)
  const h = await win.evaluate(() => {
    let best = null
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el)
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 40) {
        if (!best || el.scrollHeight - el.clientHeight > best.scrollHeight - best.clientHeight) best = el
      }
    }
    return best ? best.scrollHeight - best.clientHeight : 0
  })
  let i = 0
  for (let y = 0; y <= h; y += 800) {
    await win.evaluate((yy) => {
      let best = null
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el)
        if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 40) {
          if (!best || el.scrollHeight - el.clientHeight > best.scrollHeight - best.clientHeight) best = el
        }
      }
      if (best) best.scrollTop = yy
    }, y)
    await win.waitForTimeout(300)
    await win.screenshot({ path: join(outDir, `${name}-${i++}.png`) })
  }
  console.log('full', name, i)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click('.savemgr-row:has-text("autopilot") button:has-text("Load")')
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  // Close anything modal that greets a load.
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  await win.click('nav >> text=Club Info', { timeout: 10000 }).catch(async () => { await win.click('text=Club Info') })
  await win.waitForSelector('.ci-hero', { timeout: 20000 })
  await full('club-info-own')

  await win.click('nav >> text=Club Vision', { timeout: 10000 }).catch(async () => { await win.click('text=Club Vision') })
  await win.waitForSelector('text=Objectives', { timeout: 20000 })
  await full('club-vision')

  await win.click('nav >> text=Roster', { timeout: 10000 }).catch(() => {})
  await win.waitForTimeout(1200)
  await snap('squad-badges')

  if (rival) {
    await win.keyboard.press('Control+k')
    await win.waitForTimeout(300)
    await win.keyboard.type(rival.split(' ').slice(-1)[0])
    await win.waitForTimeout(900)
    await win.click(`text=${rival}`, { timeout: 5000 })
    await win.waitForSelector('.ci-hero', { timeout: 20000 })
    await full('club-info-rival')
    // A legend's profile from the wall.
    const link = win.locator('.ci-card-legend .ci-card-name .player-link').first()
    if (await link.count()) {
      await link.click()
      await win.waitForTimeout(1500)
      await snap('profile-legend')
    }
  }
} catch (e) {
  console.error('FAILED', e)
  await win.screenshot({ path: join(outDir, 'failure.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
  await app.close()
}
