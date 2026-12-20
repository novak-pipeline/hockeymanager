/**
 * One-off: photograph the contract screens in the REAL app, on a prepared save.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 node scripts/dev/contracts-snap.mjs <outDir> <saveName> <prospect> <rfa> <freeAgent> <structured>
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [outDir, saveName, prospect, rfa, freeAgent, structured] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const errors = []

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env } })
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))

const bw = await app.browserWindow(win)
async function size(w, h) {
  await bw.evaluate((b, [ww, hh]) => { b.setContentSize(ww, hh) }, [w, h])
  await win.waitForTimeout(500)
}

/** Open a player's profile through the global search. */
async function openPlayer(name) {
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(300)
  await win.keyboard.type(name)
  await win.waitForTimeout(1200)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(1500)
}

async function menuItem(label) {
  await win.click('button.pp-actions', { timeout: 8000 })
  await win.waitForTimeout(300)
  await win.click(`[role="menuitem"]:has-text("${label}")`, { timeout: 8000 })
  await win.waitForTimeout(1800)
}

async function shots(name) {
  for (const [w, h] of [[2000, 1125], [1366, 768]]) {
    await size(w, h)
    await win.waitForTimeout(700)
    await win.screenshot({ path: join(outDir, `${name}-${w}.png`) })
    // Below the fold at this size, if there is any.
    const scrolled = await win.evaluate(() => {
      let best = null
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el)
        if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 40) {
          if (!best || el.scrollHeight - el.clientHeight > best.scrollHeight - best.clientHeight) best = el
        }
      }
      if (!best) return false
      best.scrollTop = best.scrollHeight
      return true
    })
    if (scrolled) {
      await win.waitForTimeout(400)
      await win.screenshot({ path: join(outDir, `${name}-${w}-lower.png`) })
      await win.evaluate(() => { for (const el of document.querySelectorAll('*')) { if (el.scrollTop) el.scrollTop = 0 } })
    }
  }
  console.log('shot', name)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  await size(2000, 1125)

  for (const [name, who, label] of [
    ['offer-prospect', prospect, 'Offer entry-level'],
    ['offer-resign', rfa, 'Re-sign'],
    ['offer-freeagent', freeAgent, 'Offer a contract'],
  ]) {
    try {
      await openPlayer(who)
      await menuItem(label)
      await win.waitForSelector('text=His demand', { timeout: 15000 })
      await win.waitForTimeout(700)
      await shots(name)
      if (name === 'offer-resign') {
        await win.click('button:has-text("Front-loaded")').catch(() => {})
        await win.waitForTimeout(700)
        await shots(`${name}-frontloaded`)
      }
    } catch (e) {
      console.log('FAILED', name, String(e).slice(0, 300))
      await win.screenshot({ path: join(outDir, `${name}-failed.png`) })
    }
    await win.keyboard.press('Escape')
  }

  try {
    await openPlayer(structured)
    await menuItem('View contract')
    await win.waitForTimeout(1000)
    await shots('contract-detail')
  } catch (e) { console.log('FAILED detail', String(e).slice(0, 300)) }

  try {
    await openPlayer(prospect)
    await menuItem('View contract')
    await win.waitForTimeout(800)
    await shots('contract-prospect')
    await win.click('button.pp-actions', { timeout: 8000 })
    await win.waitForTimeout(400)
    await size(1366, 768)
    await win.screenshot({ path: join(outDir, 'actions-menu-prospect.png') })
  } catch (e) { console.log('FAILED prospect tab', String(e).slice(0, 300)) }
} finally {
  writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
  console.log('errors', errors.length)
  await app.close().catch(() => {})
}
