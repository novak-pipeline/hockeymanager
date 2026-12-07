/**
 * Photo walk for the draft, scouting and offseason screens: launch the real
 * built app off a throwaway user-data folder, load one prepared save, and
 * photograph the screens that state exists for.
 *
 *   node scripts/dev/draftside-snap.mjs <userDataDir> <outDir> <saveName> <walk>
 *
 * <userDataDir>/saves comes from src/engine/career/snapSaves.harness.test.ts.
 * walks: reports | shortlist | profile | playoffs | lottery | combine | desk
 * The window stays off every display (HOCKEY_OFFSCREEN=1). Never point this at
 * the real saves.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, saveName, walk] = process.argv.slice(2)
if (!userData || !outDir || !saveName || !walk) throw new Error('usage: draftside-snap.mjs <userDataDir> <outDir> <saveName> <walk>')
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
const bw = await app.browserWindow(win)

const shot = async (name) => {
  await win.waitForTimeout(600)
  await win.screenshot({ path: join(outDir, `${walk}-${name}.png`) })
  note(`shot ${walk}-${name}`)
}
const side = async (label) => {
  await win.locator(`.sidebar-item:has-text("${label}")`).first().click({ timeout: 15000 })
  await win.waitForTimeout(900)
}
const tab = async (label) => {
  await win.getByRole('button', { name: label, exact: true }).first().click({ timeout: 15000 })
  await win.waitForTimeout(900)
}
const text = (sel) => win.locator(sel).first().innerText({ timeout: 8000 }).catch(() => '')
const layout = () => win.evaluate(() => {
  const pane = [...document.querySelectorAll('*')].find((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 500)
  return { w: window.innerWidth, h: window.innerHeight, scrolls: pane ? { cls: pane.className, over: pane.scrollHeight - pane.clientHeight } : null }
})

try {
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  await bw.evaluate((b) => { b.setContentSize(1920, 1080) })
  await win.waitForTimeout(800)

  if (walk === 'reports') {
    await side('Recruitment')
    await tab('Reports')
    note(`layout ${JSON.stringify(await layout())}`)
    note(`waiting: ${await text('[data-testid="reports-waiting"]')}`)
    const first = (await text('[data-testid="report-sheet"]')).split('\n')[0]
    await shot('01-report')
    await win.keyboard.press('l')
    await win.waitForTimeout(1500)
    const second = (await text('[data-testid="report-sheet"]')).split('\n')[0]
    note(`take another look moved on: ${first !== second} ("${first}" -> "${second}")`)
    note(`second looks: ${await text('[data-testid="second-looks"]')}`)
    await shot('02-after-another-look')
    await win.keyboard.press('s')
    await win.waitForTimeout(1500)
    const third = (await text('[data-testid="report-sheet"]')).split('\n')[0]
    note(`shortlist moved on: ${second !== third} ("${third}")`)
    await win.keyboard.press('p')
    await win.waitForTimeout(1500)
    note(`after pass: ${(await text('[data-testid="report-sheet"]')).split('\n')[0]} | waiting ${await text('[data-testid="reports-waiting"]')}`)
    await shot('03-after-three-calls')
  }

  if (walk === 'shortlist') {
    await side('Recruitment')
    await tab('Shortlist')
    await win.waitForTimeout(1500)
    await shot('01-shortlist')
    await win.getByRole('button', { name: 'D', exact: true }).first().click()
    await win.waitForTimeout(1200)
    await shot('02-filtered-defence')
    note(`title: ${await text('.panel-title')}`)
  }

  if (walk === 'profile') {
    await side('Roster')
    await win.locator('tbody tr').nth(4).locator('.player-link, a, [role="link"]').first().click({ timeout: 15000 })
    await win.waitForTimeout(1500)
    note(`draft line: ${await text('[data-testid="pp-draft-line"]')}`)
    await shot('01-profile')
  }

  if (walk === 'playoffs') {
    note(`continue label: ${await text('.btn-hero')}`)
    await side('Competitions')
    await tab('Playoffs')
    note(`skip panel: ${(await text('[data-testid="playoff-skip"]')).replace(/\n/g, ' | ')}`)
    await shot('01-bracket-out')
    await side('Inbox')
    await shot('02-inbox-nightly-scores')
  }

  if (walk === 'lottery') {
    await side('Offseason')
    await tab('Lottery')
    await win.waitForSelector('[data-testid="lottery-show"]', { timeout: 20000 })
    note(`layout ${JSON.stringify(await layout())}`)
    await win.waitForTimeout(1200)
    await shot('01-before')
    await win.click('button:has-text("Start the draw")')
    await win.waitForTimeout(1800)
    await shot('02-tumbling')
    await win.waitForTimeout(4200)
    await shot('03-revealing')
    note(`caption: ${await text('[data-testid="lottery-caption"]')}`)
    // Photograph the moment the ball is in the tray, then the finished board.
    await win.waitForSelector('[data-testid="lottery-winner"]', { timeout: 120000 })
    await win.waitForTimeout(1100)
    await shot('04-ball-drawn')
    note(`caption: ${await text('[data-testid="lottery-caption"]')}`)
    await win.waitForSelector('[data-testid="lottery-show"][data-phase="done"]', { timeout: 120000 })
    await shot('05-done')
    note(`user: ${await text('[data-testid="lottery-user"]')}`)
    await win.click('button:has-text("Watch it again")')
    await win.waitForTimeout(700)
    await win.keyboard.press('Escape')
    await win.waitForTimeout(600)
    note(`skip works: ${(await win.locator('[data-testid="lottery-show"][data-phase="done"]').count()) === 1}`)
  }

  if (walk === 'combine') {
    await side('Offseason')
    await tab('Combine')
    await win.waitForSelector('[data-testid="combine-screen"]', { timeout: 20000 })
    note(`layout ${JSON.stringify(await layout())}`)
    await shot('01-combine')
    note(`slots: ${(await text('[data-testid="combine-slots"]')).replace(/\n/g, ' ')}`)
    await win.locator('button:has-text("Sit down with him")').first().click()
    await win.waitForTimeout(1500)
    note(`slots after: ${(await text('[data-testid="combine-slots"]')).replace(/\n/g, ' ')}`)
    note(`answers: ${(await text('[data-testid="combine-answers"]')).slice(0, 200).replace(/\n/g, ' | ')}`)
    await shot('02-after-interview')
    await win.locator('summary:has-text("results")').click()
    await win.waitForTimeout(600)
    await win.locator('summary:has-text("results")').scrollIntoViewIfNeeded()
    await shot('03-all-results')
  }

  if (walk === 'desk') {
    note(`sidebar: ${(await win.locator('.sidebar-item').allInnerTexts()).slice(0, 5).join(' / ')}`)
    await shot('00-dashboard-rail')
    await side('Offseason')
    await win.waitForSelector('[data-testid="offseason-decisions"]', { timeout: 20000 })
    note(`decisions: ${(await text('[data-testid="offseason-decisions"]')).replace(/\n/g, ' | ').slice(0, 600)}`)
    note(`layout ${JSON.stringify(await layout())}`)
    await shot('01-desk-top')
    await win.evaluate(() => {
      const pane = [...document.querySelectorAll('*')].find((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 500)
      if (pane) pane.scrollTop = 760
    })
    await shot('02-desk-lower')
  }
} catch (e) {
  note(`FAILED: ${e}`)
  await win.screenshot({ path: join(outDir, `${walk}-failed.png`) }).catch(() => {})
} finally {
  writeFileSync(join(outDir, `${walk}-log.txt`), `${log.join('\n')}\n\nconsole errors (${errors.length}):\n${errors.join('\n')}\n`)
  await app.close()
}
