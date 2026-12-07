/**
 * One-off: load an autopilot career into the REAL app (isolated user data,
 * off-screen) and photograph the draft grades: the History tab, each piece read
 * back from it, and the articles in the inbox.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 node scripts/dev/draft-grades-snap.mjs <outDir>
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2]
mkdirSync(outDir, { recursive: true })
if (!process.env.HOCKEY_USER_DATA || process.env.HOCKEY_OFFSCREEN !== '1') throw new Error('Set HOCKEY_USER_DATA and HOCKEY_OFFSCREEN=1')
const errors = []

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env } })
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  await bw.evaluate((w) => { w.setSize(1760, 990) })
} catch { /* best effort */ }
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

async function snap(name) {
  await win.waitForTimeout(800)
  await win.screenshot({ path: join(outDir, `${name}.png`) })
  console.log('snap', name)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click('.savemgr-row:has-text("autopilot") button:has-text("Load")')
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  await win.click('button:text-is("Decline")', { timeout: 3000 }).catch(() => {})
  await win.click('nav >> text=Competitions', { timeout: 10000 })
  await win.waitForTimeout(800)
  await win.click('button:text-is("History")', { timeout: 10000 })
  await win.waitForSelector('button.tab:has-text("Draft Grades")', { timeout: 20000 })
  await win.click('button.tab:has-text("Draft Grades")')
  await snap('01-history-draft-grades')

  // Oldest class: it has both re-grades.
  const years = await win.locator('.tabs button.tab').allTextContents()
  const oldest = years.filter((t) => /^\d{4}$/.test(t.trim())).pop()
  if (oldest) {
    await win.click(`button.tab:text-is("${oldest.trim()}")`)
    await snap('02-oldest-class-table')
    const pieces = win.locator('button.btn:has-text("Regrade"), button.btn:has-text("Your class"), button.btn:has-text("League report card"), button.btn:has-text("Front-office review")')
    const n = await pieces.count()
    console.log('pieces', n)
    for (let i = 0; i < n; i++) {
      await pieces.nth(i).click()
      await win.waitForTimeout(300)
      await win.locator('p').first().scrollIntoViewIfNeeded()
      await snap(`03-piece-${i}`)
      await pieces.nth(i).click()
    }
  }

  await win.click('nav >> text=Inbox', { timeout: 10000 })
  await win.waitForTimeout(1500)
  await snap('04-inbox')
  for (const [i, text] of ['draft grades', 'draft:', 'draft grade', 'report card'].entries()) {
    const mail = win.locator(`text=/${text}/i`).first()
    if (await mail.count()) {
      await mail.click({ timeout: 3000 }).catch(() => {})
      await snap(`05-inbox-article-${i}`)
    }
  }
} catch (e) {
  console.log('FAILED', e)
  await win.screenshot({ path: join(outDir, 'failed.png') }).catch(() => {})
}
writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
await app.close()
