/**
 * Staff-meeting photo walk: launch the real built app off a throwaway copy of a
 * user-data folder, resume a save held on a staff meeting, and photograph it.
 *
 * Usage: node scripts/dev/staff-meeting-snap.mjs <userDataDir> <outDir> <prefix> [walk|look|profile] [1366x768,1920x1080]
 *   walk    — what came back, each question, a push, a trip to a player and back, the answer
 *   look    — only the first screen
 *   profile — a staffer's page from the meeting, and the Personnel tab
 * <userDataDir>/saves must hold a save parked on a meeting
 * (SR_SAVE=<dir> in src/engine/career/staffRoom.harness.test.ts writes them).
 * ANSWER=<n> picks the nth option. The window stays off every display and
 * silent. Never point this at the real saves.
 */
import { _electron } from 'playwright-core'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, prefix, mode = 'walk', sizes = '1366x768,1920x1080'] = process.argv.slice(2)
if (!userData || !outDir || !prefix) throw new Error('usage: staff-meeting-snap.mjs <userDataDir> <outDir> <prefix> [walk|look|profile] [sizes]')
mkdirSync(outDir, { recursive: true })

for (const size of sizes.split(',')) {
  const [w, h] = size.split('x').map(Number)
  const scratch = mkdtempSync(join(tmpdir(), 'sm-snap-'))
  cpSync(userData, scratch, { recursive: true })
  const errors = []
  const log = []
  const note = (s) => { log.push(s); console.log(`[${size}] ${s}`) }
  const app = await _electron.launch({
    args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
    cwd: root,
    env: { ...process.env, HOCKEY_USER_DATA: scratch, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
  })
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(({ BrowserWindow }, s) => { BrowserWindow.getAllWindows()[0]?.setContentSize(s.w, s.h) }, { w, h })
  await win.setViewportSize({ width: w, height: h })

  /** Nothing on the page may scroll or spill; the argument's own column may scroll. */
  const fit = () => win.evaluate(() => {
    const over = (s) => { const e = document.querySelector(s); return e ? e.scrollHeight - e.clientHeight : null }
    const spill = [...document.querySelectorAll('.sm *, .sp *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0).map((e) => e.className || e.tagName)
    return { page: over('.shell-main'), sm: over('.sm'), case: over('.sm-case'), takes: over('.sm-takes'), back: over('.sm-back-cards'), spill: [...new Set(spill)].slice(0, 6) }
  })
  const shot = async (name) => {
    await win.waitForTimeout(1500)
    await win.screenshot({ path: join(outDir, `staff-${prefix}-${name}-${size}.png`) })
    note(`shot ${name} ${JSON.stringify(await fit())}`)
  }
  const press = async (sel) => { await win.locator(sel).first().click({ timeout: 20000 }); await win.waitForTimeout(1300) }
  const has = async (sel) => (await win.locator(sel).count()) > 0
  const back = 'button:has-text("Back"), button[title*="Back"], button[aria-label*="Back"]'

  try {
    await win.locator('.title-menu button:has-text("Continue")').first().click({ timeout: 120000 })
    await win.locator('.sm, .topbar, .topnav').first().waitFor({ timeout: 180000 })
    await win.waitForTimeout(3500)
    for (let i = 0; i < 3 && (await has('button:text-is("Skip")')); i++) await press('button:text-is("Skip")')
    // The shell sends him to the meeting on Continue when it does not open there.
    if (!(await has('.sm'))) await press('button.continue-btn, .topbar button:has-text("Meeting"), button:has-text("Staff meeting"), button:has-text("Continue")')
    await win.locator('.sm').waitFor({ timeout: 60000 })
    await shot('01-open')
    if (mode === 'profile') {
      if (await has('button:text-is("On to today")')) await press('button:text-is("On to today")')
      await press('.mt-take-name')
      await win.locator('.sp').waitFor({ timeout: 20000 })
      await shot('02-page')
      await press(back)
      await win.locator('.sm').waitFor({ timeout: 20000 })
      note('back at the meeting')
      await win.getByText('Staff', { exact: true }).first().click({ timeout: 20000 })
      await win.waitForTimeout(1500)
      await shot('03-staff-tab')
    }
    if (mode === 'walk') {
      if (await has('button:text-is("On to today")')) await press('button:text-is("On to today")')
      for (let q = 1; q <= 4 && (await has('.mt-stake')); q++) {
        await shot(`q${q}-asked`)
        const opts = win.locator('.mt-stake')
        await opts.nth(Number(process.env.ANSWER ?? 0) % (await opts.count())).click()
        if (await has('.sm-push')) { await win.locator('.sm-push').last().click(); await win.waitForTimeout(900) }
        await shot(`q${q}-pushed`)
        if (q === 1 && (await has('.sm-man-name'))) {
          const title = await win.locator('.sm-case h3').innerText()
          await win.locator('.sm-man-name').first().click()
          await win.waitForTimeout(2500)
          note(`on a profile: ${!(await has('.sm'))}`)
          await press(back)
          await win.locator('.sm').waitFor({ timeout: 20000 })
          note(`and back: same question ${title === (await win.locator('.sm-case h3').innerText())}, still picked ${await win.locator('.mt-stake[aria-checked="true"]').count()}`)
        }
        await press('.mt-confirm')
        if (await has('.sm-done')) { await shot(`q${q}-answered`); await press('.mt-confirm') }
      }
      await shot('after')
    }
  } catch (e) {
    note(`FAILED: ${e}`)
    await win.screenshot({ path: join(outDir, `staff-failed-${prefix}-${size}.png`) }).catch(() => {})
  } finally {
    writeFileSync(join(outDir, `staff-log-${prefix}-${mode}-${size}.txt`), `${log.join('\n')}\n\nconsole errors (${errors.length}):\n${errors.join('\n')}\n`)
    note(`console errors: ${errors.length} ${errors.slice(0, 3).join(' | ').slice(0, 400)}`)
    await app.close()
    rmSync(scratch, { recursive: true, force: true })
  }
}
