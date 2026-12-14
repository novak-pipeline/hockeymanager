/**
 * Mentor + storylines snapshot (docs/MENTOR.md, docs/STORYLINES.md): starts a
 * fresh career in the BUILT app and photographs the first-season mentor — the
 * contract-screen switch, the first notes, "Show me", a few summer stages —
 * and the in-career Settings switch. With --save=<snapshot.json> it instead
 * opens that career (a harness export with a live storyline) and photographs
 * the dashboard Storylines panel, the scene in the inbox and the profile card.
 *
 *   npx electron-vite build
 *   node scripts/dev/mentor-snap.mjs --out=<dir> [--save=<career snapshot json>]
 *
 * SAFETY (as trade-texts-snap.mjs): HOCKEY_USER_DATA=<out>/userdata, never
 * --user-data-dir; off-screen (HOCKEY_OFFSCREEN=1), muted (--mute-audio,
 * HOCKEY_MUTE=1); the real saves folder is SHA1-fingerprinted before launch
 * and verified unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`))
  return hit ? hit.slice(k.length + 3) : d
}
const OUT = arg('out', join(root, '.cache', 'mentor-snap'))
const SAVE = arg('save', '')
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })
if (SAVE) copyFileSync(SAVE, join(userData, 'saves', 'autosave.json'))

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
let n = 0
const snap = async (win, slug) => {
  const file = join(OUT, `${String(++n).padStart(2, '0')}-${slug}.png`)
  await win.screenshot({ path: file })
  console.log(`  shot ${file}`)
}
const tipId = async (win) => (await win.locator('.mentor-card').count()) ? win.locator('.mentor-card').getAttribute('data-mentor-tip') : null
const pressContinue = async (win) => {
  for (const sel of ['button[aria-label="Continue to the next day"]', 'button:has-text("Send the AGM")', 'button:has-text("Delegate")', 'button:has-text("Continue")']) {
    const loc = win.locator(sel)
    const c = await loc.count().catch(() => 0)
    for (let k = c - 1; k >= 0; k--) {
      try { if (await loc.nth(k).isEnabled()) { await loc.nth(k).click({ timeout: 1500 }); return true } } catch { /* covered */ }
    }
  }
  return false
}
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setSize(1760, 1100) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  if (SAVE) {
    await win.click('.title-item:has-text("Continue")', { timeout: 10000 })
    await win.waitForSelector('text=Continue', { timeout: 120000 })
    await win.waitForTimeout(2500)
    // A presser may be up on load: send the PR director so the shell is clickable.
    for (let i = 0; i < 3; i++) {
      const pr = win.locator('button:has-text("Send the PR director")')
      if (!(await pr.count())) break
      await pr.first().click({ timeout: 3000 }).catch(() => {})
      await win.waitForTimeout(800)
    }
    await snap(win, 'story-dashboard')
    const card = win.locator('.sl-item').first()
    if (await card.count()) {
      await card.locator('.sl-title').click()
      await win.waitForTimeout(1500)
      await win.locator('text=Storylines').first().scrollIntoViewIfNeeded().catch(() => {})
      await snap(win, 'story-profile')
    }
    await win.click('.sidebar-item:has-text("Inbox")', { timeout: 8000 }).catch(() => {})
    await win.waitForTimeout(1500)
    await snap(win, 'story-inbox')
  } else {
    await win.click('.title-item:has-text("New career")')
    await win.waitForSelector('.setup-inner', { timeout: 15000 })
    try {
      await win.click('.setup-seed-toggle', { timeout: 4000 })
      await win.fill('.setup-seed-row input', process.env.UI_SNAP_SEED ?? '424242', { timeout: 4000 })
    } catch { console.log('  seed not pinned') }
    await win.click('text=Build the world')
    await win.waitForSelector('.club-card', { timeout: 60000 })
    await win.click('.club-card >> nth=0')
    await win.waitForSelector('.nc-mentor', { timeout: 10000 })
    await snap(win, 'contract-mentor-switch')
    await win.click('.brief-cta')
    await win.waitForSelector('text=Continue', { timeout: 300000 })
    await win.waitForSelector('.mentor-card', { timeout: 30000 })
    await win.waitForTimeout(1200)
    await snap(win, 'mentor-welcome')
    // Show me → the inbox, the note stays up.
    await win.click('.mentor-card-show')
    await win.waitForTimeout(1000)
    await snap(win, 'mentor-showme-inbox')
    // Got it → the next note.
    const seen = new Set()
    for (let i = 0; i < 40 && seen.size < 6; i++) {
      const id = await tipId(win)
      if (id && !seen.has(id)) {
        seen.add(id)
        if (id !== 'welcome') await snap(win, `mentor-${id}`)
        await win.click('.mentor-card button:has-text("Got it")')
        await win.waitForTimeout(700)
        continue
      }
      if (!(await pressContinue(win))) break
      await win.waitForTimeout(1500)
    }
    console.log(`  notes seen: ${[...seen].join(', ')}`)
    // The in-career Settings switch.
    await win.click('button[title*="Settings"], .topnav-util-btn[title*="Settings"]', { timeout: 5000 }).catch(async () => {
      await win.keyboard.press('Escape')
    })
    await win.waitForTimeout(1000)
    if (await win.locator('text=First-season mentor').count()) await snap(win, 'settings-mentor')
    else console.log('  settings: switch not found from the topbar')
  }
} catch (e) {
  console.error('FAILED', e?.message?.split('\n')[0])
  code = 1
} finally {
  await app.close().catch(() => {})
  const after = fingerprint()
  const same = JSON.stringify(before) === JSON.stringify(after)
  console.log(same ? '  real saves untouched' : '  REAL SAVES CHANGED')
  if (!same) code = 3
}
process.exit(code)
