// Store screenshots from the real built app at 1920x1080 (docs/STEAM-PAGE.md). A scratch profile only, off every display, silent.
//   HOCKEY_USER_DATA=<scratch> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/release/store/app-shots.mjs <outDir> <jobs.json>
// jobs: [{ "save": "y6-midseason", "steps": [ {"nav":"Tactics"}, {"click":"<selector>"}, {"key":"Escape"}, {"js":"<in the page>"},
//   {"go":"<name in the Ctrl+K palette>"}, {"wait":800}, {"shot":"tactics"} ] }]; a step that fails is printed and the next one is tried.
import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const [out, file] = process.argv.slice(2)
if (!process.env.HOCKEY_USER_DATA || process.env.HOCKEY_OFFSCREEN !== '1') throw new Error('needs HOCKEY_USER_DATA (scratch) and HOCKEY_OFFSCREEN=1')
mkdirSync(out, { recursive: true })
for (const job of JSON.parse(readFileSync(file, 'utf8'))) {
  const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root })
  try {
    const win = await app.firstWindow()
    win.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)))
    const cdp = await app.context().newCDPSession(win)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
    await win.waitForSelector('.title-menu', { timeout: 60000 })
    await win.waitForTimeout(1500)
    await win.click('.title-item:has-text("Load career")', { timeout: 10000 })
    await win.locator('.savemgr-row', { hasText: job.save }).first().locator('button:has-text("Load")').first().click({ timeout: 20000 })
    await win.waitForSelector('nav.sidebar', { timeout: 180000 })
    await win.waitForTimeout(3000)
    // what waits for him on the way in (a reporter, last year's Wrapped, notes for new players) is answered or closed first
    const clear = async () => {
      for (let i = 0; i < 8; i++) {
        let hit = false
        for (const q of ['button:has-text("Send the PR director")', 'button:text-is("Skip")', 'button:has-text("Let it ring")', 'text=Turn off notes', 'button:has-text("Continue the day")', 'button:has-text("Got it")']) {
          try { await win.locator(q).first().click({ timeout: 350 }); hit = true; await win.waitForTimeout(900) } catch { /* not there */ }
        }
        if (!hit) break
      }
    }
    await win.waitForTimeout(job.settle ?? 7000)
    await clear()
    for (const s of job.steps) {
      try {
        if (s.nav) { await win.locator('nav.sidebar button.sidebar-item', { has: win.locator(`.sidebar-label:text-is("${s.nav}")`) }).first().click({ timeout: 4000 }); await win.waitForTimeout(1500) }
        if (s.go) { await win.keyboard.press('Control+k'); await win.waitForTimeout(400); await win.keyboard.type(s.go); await win.waitForTimeout(700); await win.keyboard.press('Enter'); await win.waitForTimeout(1500) }
        if (s.click) await win.locator(s.click).first().click({ timeout: s.t ?? 4000 })
        if (s.hover) await win.locator(s.hover).first().hover({ timeout: 4000 })
        if (s.clear) await clear()
        if (s.key) await win.keyboard.press(s.key)
        if (s.js) console.log('js', JSON.stringify(await win.evaluate(s.js))?.slice(0, s.max ?? 1500))
        if (s.wait) await win.waitForTimeout(s.wait)
        if (s.shot) {
          await win.mouse.move(1918, 1078)
          await win.waitForTimeout(700)
          await win.screenshot({ path: join(out, `${s.shot}.png`) })
          console.log('shot', s.shot)
        }
      } catch (e) { console.log('  no', JSON.stringify(s).slice(0, 120), e.message.split('\n')[0].slice(0, 160)); if (s.nav) { await win.screenshot({ path: join(out, 'stuck.png') }); break } }
    }
  } finally { await app.close() }
}
