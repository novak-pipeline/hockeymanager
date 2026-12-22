/**
 * Work queue R: milestone mail clip, highlight cameras, inline Feed video. Photographs and measures the BUILT app
 * on a prepared save (a career with Feed clips and milestone mails):
 *   1. the inbox: a milestone mail with its Watch button, the clip it opens, and that clip from other cameras;
 *   2. The Feed: inline clips (posters, the one playing), how many renderers the page holds;
 *   3. scroll smoothness: rAF frame times while wheel-scrolling a long timeline of clip posts, inline playback on,
 *      then posters only (hockeyFeedInline = 'posters').
 *
 *   npx electron-vite build
 *   node scripts/dev/feed-inline-snap.mjs --ud=<userDataDir> --out=<dir> --save=<name> [--cam=2d|broadcast] [--mail=<text>]
 *
 * SAFETY: HOCKEY_USER_DATA=<ud> (never the real profile, never --user-data-dir), off-screen (HOCKEY_OFFSCREEN=1),
 * muted (--mute-audio, HOCKEY_MUTE=1, every webContents muted).
 */
import { _electron } from 'playwright-core'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const UD = arg('ud')
const OUT = arg('out')
const SAVE = arg('save', 'hlsnap')
const CAM = arg('cam', '2d')
const MAIL = arg('mail', 'completes the hat trick')
if (!UD || !OUT) throw new Error('usage: feed-inline-snap.mjs --ud=<dir> --out=<dir> --save=<name> [--cam=2d|broadcast]')
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }
mkdirSync(OUT, { recursive: true })
const log = []
const errors = []
const note = (s) => { log.push(s); console.log(s) }

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: UD, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
const shot = async (name, wait = 600) => {
  await win.waitForTimeout(wait)
  const f = join(OUT, `${CAM}-${name}.png`)
  await win.screenshot({ path: f })
  note(`shot ${f}`)
}

async function frames(seconds, during) {
  await win.evaluate(() => {
    window.__ft = []
    window.__rec = true
    let last = performance.now()
    const step = (ts) => { window.__ft.push(ts - last); last = ts; if (window.__rec) requestAnimationFrame(step) }
    requestAnimationFrame(step)
  })
  await during(seconds)
  return win.evaluate(() => {
    window.__rec = false
    const t = window.__ft.slice(2).sort((a, b) => a - b)
    const at = (p) => t[Math.min(t.length - 1, Math.floor(t.length * p))] ?? 0
    const mean = t.reduce((a, b) => a + b, 0) / Math.max(1, t.length)
    return { frames: t.length, fps: +(1000 / mean).toFixed(1), meanMs: +mean.toFixed(2), medianMs: +at(0.5).toFixed(2), p95Ms: +at(0.95).toFixed(2), p99Ms: +at(0.99).toFixed(2), worstMs: +(t[t.length - 1] ?? 0).toFixed(1), over20: t.filter((x) => x > 20).length, over33: t.filter((x) => x > 33.4).length }
  })
}

/** Wheel-scroll the Feed down for `seconds` (a notch every 50 ms, like a person flicking through), then back up. */
async function scrollFeed(seconds) {
  const box = await win.locator('.feed-column').boundingBox()
  await win.mouse.move(box.x + box.width / 2, Math.min(700, box.y + 400))
  const end = Date.now() + seconds * 1000
  let down = true
  let n = 0
  while (Date.now() < end) {
    await win.mouse.wheel(0, down ? 120 : -120)
    await win.waitForTimeout(50)
    if (++n % 60 === 0) down = !down
  }
}

try {
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1600, 960) } })
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.evaluate((c) => { localStorage.setItem('hockeyHighlightCamera', c); localStorage.removeItem('hockeyFeedInline') }, CAM)
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click(`.savemgr-row:has-text("${SAVE}") button:has-text("Load")`)
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  const decline = win.locator('button:has-text("Decline")')
  if (await decline.count()) { await decline.first().click().catch(() => {}); await win.waitForTimeout(400) }

  // ── 1. the milestone mail ──
  await win.locator('.sidebar-item:has-text("Inbox")').first().click()
  await win.waitForTimeout(1500)
  const row = win.getByText(MAIL, { exact: false }).first()
  await row.scrollIntoViewIfNeeded()
  await row.click()
  await win.waitForTimeout(800)
  const watch = win.locator('button.feed-clip')
  note(`mail "${MAIL}": watch buttons ${await watch.count()}`)
  await shot('01-mail', 500)
  if (await watch.count()) {
    await watch.first().click()
    await win.waitForSelector('.hl .rp-view canvas', { timeout: 90000 })
    await shot('02-mail-clip', 2500)
    note(`caption: ${await win.locator('.hl-caption').innerText().catch(() => '(none)')}`)
    for (const c of ['action', 'helmet', 'overhead', 'replay']) {
      await win.selectOption('.hl select[aria-label="Camera"]', c)
      await win.waitForSelector('.hl .rp-view canvas', { timeout: 90000 })
      await shot(`03-cam-${c}`, c === 'action' && CAM === '2d' ? 6000 : 2500)
    }
    await win.selectOption('.hl select[aria-label="Camera"]', CAM)
    await win.waitForTimeout(800)
    note(`remembered camera after the switch back: ${await win.evaluate(() => localStorage.getItem('hockeyHighlightCamera'))}`)
    await win.keyboard.press('Escape')
    await win.waitForTimeout(600)
  }

  // ── 2. The Feed, inline ──
  const feedItem = win.locator('.sidebar-item:has-text("Feed")')
  if (await feedItem.count()) await feedItem.first().click()
  else await win.getByRole('button', { name: /The Feed/ }).first().click({ timeout: 15000 })
  await win.waitForSelector('.feed-inline', { timeout: 30000 })
  await win.locator('.feed-inline').first().scrollIntoViewIfNeeded()
  await win.waitForTimeout(7000)
  await shot('04-feed-inline', 200)
  const census = async () => win.evaluate(() => ({
    clipPosts: document.querySelectorAll('.feed-inline').length,
    withPoster: document.querySelectorAll('.feed-inline img.feed-inline-poster').length,
    playing: document.querySelectorAll('.feed-inline.live').length,
    stages: document.querySelectorAll('.clip-stage').length,
    canvasesInFeed: document.querySelectorAll('.feed-column canvas').length,
  }))
  note(`feed census (still): ${JSON.stringify(await census())}`)
  // a poster frame, as drawn (a blank read-back would be a tiny file)
  const poster = await win.evaluate(async () => {
    const src = document.querySelector('.feed-inline img.feed-inline-poster')?.getAttribute('src')
    if (!src) return null
    const b = await (await fetch(src)).blob()
    return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b) })
  })
  if (poster) { writeFileSync(join(OUT, `${CAM}-poster.jpg`), Buffer.from(poster.split(',')[1], 'base64')); note(`poster bytes ${Math.round(poster.length * 0.75)}`) }

  // load a long timeline first (the next page arrives as the end comes into view)
  for (let k = 0; k < 8; k++) {
    const more = win.locator('.feed-more')
    if (!(await more.count())) break
    await more.first().click().catch(() => {})
    await win.waitForTimeout(500)
  }
  await win.evaluate(() => { const el = document.querySelector('.feed-inline'); el && el.scrollIntoView({ block: 'center' }) })
  await win.waitForTimeout(4000)
  note(`clip posts on the timeline: ${(await census()).clipPosts}`)

  // ── 3. scroll smoothness ──
  const idle = await frames(4, (s) => win.waitForTimeout(s * 1000))
  note(`frames, still, clip playing: ${JSON.stringify(idle)}`)
  const on = await frames(8, scrollFeed)
  note(`frames, scrolling, inline playback ON: ${JSON.stringify(on)}`)
  // the moment the scrolling stops: posters for what is in view, the clip most in view starts
  note(`frames, the 3 s after the scroll stops (posters + the switch): ${JSON.stringify(await frames(3, (x) => win.waitForTimeout(x * 1000)))}`)
  note(`feed census (after scrolling): ${JSON.stringify(await census())}`)
  await shot('05-feed-after-scroll', 200)
  await win.evaluate(() => localStorage.setItem('hockeyFeedInline', 'posters'))
  await win.mouse.wheel(0, 120)
  await win.waitForTimeout(1500)
  note(`frames, still, posters only (nothing drawing): ${JSON.stringify(await frames(4, (x) => win.waitForTimeout(x * 1000)))}`)
  const off = await frames(8, scrollFeed)
  note(`frames, scrolling, posters only: ${JSON.stringify(off)}`)
  await win.evaluate(() => localStorage.removeItem('hockeyFeedInline'))
  // tap: the full player over the Feed, the inline clip held
  await win.evaluate(() => { const el = document.querySelector('.feed-inline'); el && el.scrollIntoView({ block: 'center' }) })
  await win.waitForTimeout(2500)
  await win.locator('.feed-inline').first().click()
  await win.waitForSelector('.hl .rp-view canvas', { timeout: 90000 })
  await shot('06-feed-tap-player', 2500)
  note(`with the full player open: ${JSON.stringify(await census())}`)
  await win.keyboard.press('Escape')
} catch (e) {
  note(`FAILED: ${e}`)
  await win.screenshot({ path: join(OUT, `${CAM}-failed.png`) }).catch(() => {})
} finally {
  writeFileSync(join(OUT, `${CAM}-log.txt`), `${log.join('\n')}\n\nconsole errors (${errors.length}):\n${errors.join('\n')}\n`)
  await app.close()
}
