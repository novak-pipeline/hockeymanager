/**
 * GM career UI check (docs/GM-CAREER-AUDIT.md): load a save into the REAL app
 * (isolated user data, off-screen, muted) and photograph the fired review,
 * the GM Career screen (reputation, legacy, job market) and a job interview
 * before and after the owner decides.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/dev/gm-career-snap.mjs <outDir> <saveName> [steps]
 *
 * steps (comma list, default all): review, career, interview
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2]
const saveName = process.argv[3] ?? 'fired'
const steps = new Set((process.argv[4] ?? 'review,career,interview').split(','))
mkdirSync(outDir, { recursive: true })
const errors = []
const facts = {}

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_MUTE: '1' } })
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  await bw.evaluate((w) => { w.setSize(1600, 960) })
} catch { /* best effort */ }
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

async function snap(name, full = false) {
  await win.waitForTimeout(900)
  await win.screenshot({ path: join(outDir, `${name}.png`), fullPage: full })
  console.log('snap', name)
}
async function openGmCareer() {
  await win.locator('a, button, [role=link], li').filter({ hasText: /^\s*GM Career\s*$/ }).first().click()
  await win.waitForSelector('text=Career history', { timeout: 20000 })
}
async function palette(text) {
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(300)
  await win.keyboard.type(text)
  await win.waitForTimeout(700)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(1500)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  if (steps.has('review')) {
    await palette('Board')
    const review = win.locator('button:has-text("Shake hands")')
    if (!(await review.count())) {
      await win.click('button:has-text("Continue")').catch(() => {})
      await win.waitForTimeout(2500)
    }
    await snap('review-fired')
    facts.review = await win.evaluate(() => document.querySelector('main, .main, section')?.innerText.slice(0, 2500))
    const shake = win.locator('button:has-text("Shake hands")')
    if (await shake.count()) {
      await shake.first().click()
      await win.waitForTimeout(1500)
      await snap('review-fired-after')
    }
  }

  if (steps.has('career')) {
    await openGmCareer()
    await snap('gm-career-top')
    facts.career = await win.evaluate(() => document.querySelector('.gm-career')?.innerText.slice(0, 4000))
    for (const title of ['What your name does', 'Legacy', 'find your next job', 'GM job market']) {
      const found = await win.evaluate((t) => {
        const el = [...document.querySelectorAll('.panel')].find((e) => e.textContent.includes(t))
        el?.scrollIntoView({ block: 'start' })
        return !!el
      }, title)
      if (found) await snap(`gm-career-${title.split(' ')[0].toLowerCase()}`)
    }
  }

  if (steps.has('interview')) {
    await openGmCareer()
    // An open seat that is not the sure one, if the market has it; else the first.
    const rows = win.locator('tr:has(button:has-text("Interview"))')
    const n = await rows.count()
    facts.interviewRows = n
    let target = rows.first()
    for (let i = 0; i < n; i++) {
      const r = rows.nth(i)
      if (!(await r.locator('text=Will hire you').count())) { target = r; break }
    }
    await target.scrollIntoViewIfNeeded()
    await target.locator('button:has-text("Interview")').click()
    await win.waitForSelector('.gm-interview h2', { timeout: 20000 })
    await win.waitForTimeout(600)
    await snap('interview-questions')
    // The first answer to every question.
    const groups = await win.evaluate(() => [...new Set([...document.querySelectorAll('.gm-interview input[type=radio]')].map((i) => i.name))])
    for (const g of groups) await win.locator(`.gm-interview input[name="${g}"]`).first().check()
    await win.click('.gm-interview button:has-text("Make your case")')
    await win.waitForTimeout(1500)
    await snap('interview-verdict')
    facts.verdict = await win.evaluate(() => document.querySelector('.gm-interview')?.innerText.slice(0, 2500))
    const close = win.locator('.gm-interview button:has-text("Walk away"), .gm-interview button:has-text("Leave")')
    if (await close.count()) await close.first().click()
    await win.waitForTimeout(800)
    await snap('gm-career-after-interview')
  }
} catch (e) {
  console.error('FAILED', e)
  await win.screenshot({ path: join(outDir, 'failure.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'facts.json'), JSON.stringify(facts, null, 2))
  writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
  await app.close()
}
