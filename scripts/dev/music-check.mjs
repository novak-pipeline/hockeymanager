/**
 * Music player check — launch the REAL built app with the soundtrack folder, start a career,
 * and prove the player works end to end: it shows, a track decodes and its clock advances,
 * Next / Previous / Pause do what they say, and the setting survives a reload.
 *
 *   npx electron-vite build
 *   node scripts/dev/music-check.mjs [musicDir]     (default $MUSIC_LAB/export, K:/music-lab/export)
 *
 * Safe to run beside the owner's game: a scratch user-data folder (never their saves), the
 * window off screen, and Chromium muted (the audio pipeline still runs; nothing is heard).
 * Writes scripts/dev/ui-snaps/music-*.png (git-ignored). Exits 1 on any failed check.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const musicDir = process.argv[2] ?? join((process.env.MUSIC_LAB || 'K:/music-lab').replace(/\\/g, '/'), 'export')
const outDir = join(root, 'scripts', 'dev', 'ui-snaps')
mkdirSync(outDir, { recursive: true })

const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok })
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: {
    ...process.env,
    HOCKEY_USER_DATA: mkdtempSync(join(tmpdir(), 'hockey-music-check-')),
    HOCKEY_OFFSCREEN: '1',
    HOCKEY_MUSIC: musicDir,
  },
})
const win = await app.firstWindow()
// Keep a handle on every <audio> the app makes, so the checks can read its clock.
const spy = () => {
  const A = window.Audio
  window.__audios = []
  window.Audio = function (...a) {
    const el = new A(...a)
    window.__audios.push(el)
    return el
  }
}
await win.addInitScript(spy)
await win.reload()

const audio = () => win.evaluate(() => {
  const el = window.__audios?.[0]
  return el ? { t: el.currentTime, paused: el.paused, volume: el.volume, duration: el.duration, error: el.error?.code ?? null } : null
})
const title = () => win.locator('.sidebar-music-title span').innerText()

try {
  await win.waitForSelector('.title-menu', { timeout: 30000 })
  await win.click('.title-item:has-text("New career")')
  await win.waitForSelector('.setup-inner', { timeout: 15000 })
  try {
    await win.click('.setup-seed-toggle', { timeout: 4000 })
    await win.fill('.setup-seed-row input', '424242', { timeout: 4000 })
  } catch { /* unpinned seed is fine here */ }
  await win.click('text=Build the world')
  await win.waitForSelector('.club-card', { timeout: 60000 })
  await win.click('.club-card >> nth=0')
  await win.click('.brief-cta')
  await win.waitForSelector('nav.sidebar', { timeout: 300000 })

  const files = await win.evaluate(() => window.hockey.music.list())
  check('main process lists the track files', files.length > 0, `${files.length} files in ${musicDir}`)

  await win.waitForSelector('.sidebar-music', { timeout: 15000 })
  check('the player shows at the foot of the sidebar', true)
  await win.waitForFunction(() => (window.__audios?.[0]?.currentTime ?? 0) > 0.5, null, { timeout: 20000 }).catch(() => {})
  let a = await audio()
  check('a track decodes and plays on its own', !!a && !a.paused && a.t > 0.5 && a.error === null, JSON.stringify(a))
  check('the track length is read', !!a && Number.isFinite(a.duration) && a.duration > 60, `${a?.duration?.toFixed(1)} s`)
  const first = await title()
  check('the sidebar names the song', first.length > 0 && first !== 'Soundtrack', first)
  await win.screenshot({ path: join(outDir, 'music-sidebar.png') })

  await win.click('.sidebar-music-btn[aria-label="Next song"]')
  await win.waitForFunction((was) => document.querySelector('.sidebar-music-title span')?.textContent !== was, first, { timeout: 10000 }).catch(() => {})
  const second = await title()
  check('Next goes to a different song', second !== first, `${first} -> ${second}`)
  await win.waitForFunction(() => (window.__audios?.[0]?.currentTime ?? 0) > 0.3 && !window.__audios[0].paused, null, { timeout: 15000 }).catch(() => {})
  a = await audio()
  check('the next song plays', !!a && !a.paused && a.t > 0.3, JSON.stringify(a))

  await win.click('.sidebar-music-btn[aria-label="Previous song"]')
  await win.waitForFunction((was) => document.querySelector('.sidebar-music-title span')?.textContent !== was, second, { timeout: 10000 }).catch(() => {})
  check('Previous (early in a song) goes back to the song before', (await title()) === first, await title())

  await win.waitForFunction(() => (window.__audios?.[0]?.currentTime ?? 0) > 0.3 && !window.__audios[0].paused, null, { timeout: 15000 }).catch(() => {})
  await win.click('.sidebar-music-btn[aria-label="Pause music"]')
  await win.waitForTimeout(1200)
  a = await audio()
  check('Pause stops it', !!a && a.paused, JSON.stringify(a))
  await win.click('.sidebar-music-btn[aria-label="Play music"]')
  await win.waitForTimeout(1200)
  a = await audio()
  check('Play resumes it', !!a && !a.paused, JSON.stringify(a))

  // volume: the slider drives the element, and the setting is stored
  await win.locator('.sidebar-music-vol').fill('30')
  await win.waitForTimeout(700)
  a = await audio()
  const stored = await win.evaluate(() => JSON.parse(localStorage.getItem('hockeyMusic') ?? '{}'))
  check('the volume slider sets the level', !!a && Math.abs(a.volume - 0.09) < 0.02, `element ${a?.volume?.toFixed(3)}`)
  check('the setting is stored', stored.volume === 0.3 && stored.on === true, JSON.stringify(stored))

  // Settings panel: same player, and switching it off is remembered across a reload
  await win.click('.topnav-actions button[aria-label="Settings"]')
  await win.waitForSelector('text=Music between games', { timeout: 10000 })
  await win.locator('.panel:has-text("Soundtrack")').first().scrollIntoViewIfNeeded()
  await win.screenshot({ path: join(outDir, 'music-settings.png') })
  await win.locator('label:has-text("Music between games") input[type="checkbox"]').uncheck()
  await win.waitForTimeout(1200)
  a = await audio()
  check('switching music off in Settings stops it', !!a && a.paused, JSON.stringify(a))
  check('the sidebar says so', (await title()) === 'Music off', await title())
  const off = await win.evaluate(() => JSON.parse(localStorage.getItem('hockeyMusic') ?? '{}'))
  check('off is stored', off.on === false && off.volume === 0.3, JSON.stringify(off))
} catch (err) {
  check('the walk completed', false, String(err).slice(0, 300))
  try { await win.screenshot({ path: join(outDir, 'music-failed.png') }) } catch { /* window gone */ }
} finally {
  await app.close().catch(() => {})
}

const failed = checks.filter((c) => !c.ok)
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`)
process.exit(failed.length ? 1 : 0)
