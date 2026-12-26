/**
 * Deadline-day photo walk: launch the real built app off a throwaway copy of a
 * user-data folder, resume a save held on deadline day, and photograph the day.
 *
 * Usage: node scripts/dev/deadline-snap.mjs <userDataDir> <outDir> [walk|delegate|look] [1366x768,1920x1080]
 *   walk     — answer each question, stop at a quiet half-hour, breaking deals, the buzzer
 *   delegate — leave the desk to the assistant from 8:00
 *   look     — only the first screen
 * <userDataDir>/saves must hold a save parked at the deadline
 * (DR_SAVE=<dir> in src/engine/career/deadlineRoom.harness.test.ts writes them).
 * ANSWER=<n> picks the nth option at each question. The window stays off every
 * display and silent. Never point this at the real saves.
 */
import { _electron } from 'playwright-core'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, mode = 'walk', sizes = '1366x768,1920x1080'] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: deadline-snap.mjs <userDataDir> <outDir> [walk|delegate|look] [sizes]')
mkdirSync(outDir, { recursive: true })

for (const size of sizes.split(',')) {
  const [w, h] = size.split('x').map(Number)
  const scratch = mkdtempSync(join(tmpdir(), 'dd-snap-'))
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

  const clock = () => win.locator('[role="timer"]').getAttribute('aria-label')
  /** Nothing on the page may scroll or spill; the lists inside may scroll. */
  const fit = () => win.evaluate(() => {
    const main = document.querySelector('.shell-main')
    const dd = document.querySelector('.dd')
    const room = document.querySelector('.dd-room')
    const spill = [...document.querySelectorAll('.dd *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0 && !e.closest('.dd-ticker')).map((e) => e.className || e.tagName)
    return { view: [innerWidth, innerHeight], pageScroll: main ? main.scrollHeight - main.clientHeight : null, ddOver: dd ? dd.scrollHeight - dd.clientHeight : null, roomOver: room ? room.scrollHeight - room.clientHeight : null, spill: [...new Set(spill)].slice(0, 6) }
  })
  const shot = async (name) => {
    await win.waitForTimeout(1500)
    await win.screenshot({ path: join(outDir, `${name}-${size}.png`) })
    note(`shot ${name} at ${await clock().catch(() => '?')} ${JSON.stringify(await fit())}`)
  }
  const press = async (sel) => { await win.locator(sel).first().click({ timeout: 20000 }); await win.waitForTimeout(1300) }
  const has = async (sel) => (await win.locator(sel).count()) > 0

  try {
    await win.locator('.title-menu button:has-text("Continue")').first().click({ timeout: 120000 })
    await win.locator('.dd, .topbar, .topnav').first().waitFor({ timeout: 180000 })
    await win.waitForTimeout(3500)
    // Last season's Wrapped can be waiting on top of a second-year save.
    for (let i = 0; i < 3 && (await has('button:text-is("Skip")')); i++) await press('button:text-is("Skip")')
    if (!(await has('.dd'))) await press('button:has-text("Deadline day")')
    await win.locator('.dd').waitFor({ timeout: 60000 })
    await shot('01-open')
    if (mode === 'look' && (await has('td:has-text("Bad contract")'))) {
      await win.locator('td:has-text("Bad contract")').first().scrollIntoViewIfNeeded()
      await shot('bad-contract')
    }
    if (mode === 'delegate') {
      await press('button:has-text("Leave it to")')
      await shot('02-leave-it-to-him')
      await press('.dd-top button:text-is("Leave it to him")')
      await win.waitForTimeout(3000)
      await shot('03-delegated')
    }
    if (mode === 'walk') {
      const taken = new Set()
      let q = 0, quiet = 0, broke = 0, lower = 0
      for (let i = 0; i < 60; i++) {
        if (await has('.dd-breaking')) {
          if (broke++ < 2) await shot(`breaking-${broke}`)
          await press('.dd-breaking .btn-primary')
          continue
        }
        if (await has('.mt-stakes')) {
          q++
          const opts = win.locator('.mt-stake')
          const n = Number(process.env.ANSWER ?? 1) % (await opts.count())
          await shot(`question-${q}`)
          await opts.nth(n).click()
          await shot(`question-${q}-picked`)
          if (q === 1) {
            // A trip to his profile and back lands on the same moment.
            const before = await clock()
            await win.locator('.dd-facts .player-link, .dd-facts button, .dd-facts a').first().click()
            await win.waitForTimeout(2500)
            await win.screenshot({ path: join(outDir, `profile-trip-${size}.png`) })
            await press('button:has-text("Back"), button[title*="Back"], button[aria-label*="Back"]')
            await win.locator('.dd').waitFor({ timeout: 20000 })
            note(`profile and back: ${before} -> ${await clock()}; still picked: ${await win.locator('.mt-stake[aria-checked="true"]').count()}`)
          }
          if ((await win.locator('.mt-confirm').innerText()).includes('trade desk')) {
            // A package is only a suggestion: it opens the trade desk filled in, and nothing has been sent.
            await press('.mt-confirm')
            await win.waitForTimeout(2500)
            await win.screenshot({ path: join(outDir, `package-${q}-${size}.png`) })
            await press('button:has-text("Back"), button[title*="Back"], button[aria-label*="Back"]')
            await win.locator('.dd').waitFor({ timeout: 20000 })
            note(`package and back: question still open ${await win.locator('.mt-stakes').count()}`)
            await win.locator('.mt-stake').last().click()
          }
          await press('.mt-confirm')
          await shot(`answered-${q}`)
          continue
        }
        if ((await clock()).includes('3:00 PM')) break
        if (await has('.dd-studio.is-quiet') && quiet++ === 0) await shot('quiet')
        if (await has('.dd-onair .dd-deal') && lower++ === 0) await shot('lower-third')
        // The same places in the day every run: before ten, one o'clock, the last stop.
        for (const [k, at] of [['early', '9:30 AM'], ['mid', '1:00 PM'], ['late', '2:30 PM']]) {
          if (!(await clock()).includes(`: ${at}`) || taken.has(k)) continue
          taken.add(k)
          await shot(k)
          if (k === 'mid' && (await has('.dd-tabs button:has-text("Around the league")'))) {
            await press('.dd-tabs button:has-text("Around the league")')
            await shot('mid-league')
          }
          if (k === 'mid' && (await has('button:text-is("Open")'))) {
            await press('button:text-is("Open")')
            await win.waitForTimeout(2500)
            await win.screenshot({ path: join(outDir, `counter-${size}.png`) })
            await press('button:has-text("Back"), button[title*="Back"], button[aria-label*="Back"]')
            await win.locator('.dd').waitFor({ timeout: 20000 })
            note(`counter and back: ${await clock()}, offers ${await win.locator('.dd-call').count()}, tab ${await win.locator('.dd-tabs [aria-selected="true"]').innerText()}`)
          }
        }
        const was = await clock()
        await press('.dd-next')
        // A real-roster half-hour takes longer: wait for the clock to move.
        for (let k = 0; k < 60 && (await clock()) === was; k++) await win.waitForTimeout(250)
      }
      await shot('buzzer')
    }
  } catch (e) {
    note(`FAILED: ${e}`)
    await win.screenshot({ path: join(outDir, `failed-${size}.png`) }).catch(() => {})
  } finally {
    writeFileSync(join(outDir, `log-${mode}-${size}.txt`), `${log.join('\n')}\n\nconsole errors (${errors.length}):\n${errors.join('\n')}\n`)
    note(`console errors: ${errors.length} ${errors.slice(0, 3).join(' | ').slice(0, 400)}`)
    await app.close()
    rmSync(scratch, { recursive: true, force: true })
  }
}
