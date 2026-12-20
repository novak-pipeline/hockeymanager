/**
 * Steam Deck layout check (docs/STEAM-DECK.md): launch the REAL built app at the Deck's 1280x800, walk the front end
 * and every main career screen (sidebar items and their page tabs), and measure what a Deck player would trip over:
 * page-level horizontal scroll, controls and text cut off at the window's right edge, text clipped inside its box, and
 * text below 12px. Screenshot per screen.
 *
 * Usage:
 *   npm run build
 *   node scripts/dev/deck-1280.mjs [--out=<dir>] [--quick] [--size=1280x800] [--desktop] [--scale=1.4] [--colorsafe]
 *
 *   --scale sets Settings → Accessibility → Text size (90–140%) before the walk: the window stays W x H and the page
 *   lays out at W/scale CSS pixels, so the findings are what a player at that text size trips over.
 *
 *   Runs the app in Deck mode (HOCKEY_DECK=1, as Steam's SteamDeck=1 does on the device) unless --desktop.
 *
 * Safe on the owner's PC: scratch HOCKEY_USER_DATA (never %APPDATA%\hockey-manager), HOCKEY_OFFSCREEN=1,
 * HOCKEY_MUTE=1, --mute-audio, below-normal priority, one app at a time.
 * Output: <out>/NN-<screen>.png, deck.txt (summary + findings) and deck.json.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir, setPriority, constants as osConst } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (name, dflt) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : dflt
}
const QUICK = process.argv.includes('--quick')
const SCALE = Number(arg('scale', '1'))
const COLORSAFE = process.argv.includes('--colorsafe')
const [W, H] = arg('size', '1280x800').split('x').map(Number)
const outDir = arg('out', join(tmpdir(), `hockey-deck-${Date.now()}`))
mkdirSync(outDir, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'hockey-deck-userdata-'))

/** Runs IN THE PAGE: the Deck findings for what is on screen now. */
function measureDeck() {
  const vw = innerWidth
  const vh = innerHeight
  const path = (el) => {
    const parts = []
    for (let e = el; e && e !== document.body && parts.length < 4; e = e.parentElement) {
      let p = e.tagName.toLowerCase()
      if (e.classList.length) p += '.' + [...e.classList].slice(0, 2).join('.')
      parts.unshift(p)
    }
    return parts.join(' > ')
  }
  const se = document.scrollingElement
  const pageScrollX = Math.max(0, se.scrollWidth - se.clientWidth)
  const hScroll = []
  const offRight = []
  const clipped = []
  const small = []
  const unreachable = []
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, summary, [tabindex]:not([tabindex="-1"]), [role="button"], [role="tab"], label'
  let minFont = 99
  let textEls = 0
  const seen = new Set()
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg, canvas, [data-i18n-ignore], .rs-ticker-window')) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    const onScreen = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw
    // A button hidden past the edge of a box that clips and does not scroll (the top bar pushing Continue out of sight).
    if (el.tagName === 'BUTTON' && r.bottom > 0 && r.top < vh) {
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const acs = getComputedStyle(a)
        if (/auto|scroll/.test(acs.overflowX)) break
        if (!/hidden|clip/.test(acs.overflowX)) continue
        const ar = a.getBoundingClientRect()
        const over = Math.max(r.right - ar.right, ar.left - r.left)
        if (over > r.width / 2) offRight.push({ where: path(el), px: Math.round(over), text: ((el.textContent ?? '').trim() || el.getAttribute('aria-label') || 'button').slice(0, 60) })
        break
      }
    }
    if (!onScreen) continue
    // A box that scrolls sideways (a wide table): on a Deck that is a reach with the trackpad.
    if (/auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 40) {
      // The widest thing inside it: what to fix.
      const box = el.getBoundingClientRect()
      let worst = null
      for (const d of el.querySelectorAll('*')) {
        const dr = d.getBoundingClientRect()
        if (dr.width === 0) continue
        if (!worst || dr.right > worst.right + 0.5 || (Math.abs(dr.right - worst.right) <= 0.5 && dr.width < worst.width)) worst = { right: dr.right, width: dr.width, el: d }
      }
      hScroll.push({ where: path(el), px: el.scrollWidth - el.clientWidth, widest: worst && worst.right > box.right + 1 ? path(worst.el) : '' })
    }
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent).join(' ').trim()
    // Clickable but out of reach of Tab and the controller: a pointer cursor with nothing focusable on or around it.
    if (cs.cursor === 'pointer' && !el.matches(FOCUSABLE) && !el.closest(FOCUSABLE) && !el.querySelector(FOCUSABLE)
      && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer')) {
      unreachable.push({ where: path(el), text: (el.textContent ?? '').trim().slice(0, 40) })
    }
    const control = /^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(el.tagName)
    // Cut off by the window: pokes past the right edge with nothing in between that clips or scrolls it.
    if ((own || control) && r.right > vw + 1) {
      let held = false
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const acs = getComputedStyle(a)
        if (acs.overflowX !== 'visible') { const ar = a.getBoundingClientRect(); if (ar.right <= vw + 1) { held = true; break } }
      }
      if (!held) offRight.push({ where: path(el), px: Math.round(r.right - vw), text: (own || el.getAttribute('aria-label') || el.tagName).slice(0, 60) })
    }
    if (!own) continue
    textEls++
    const fs = parseFloat(cs.fontSize)
    minFont = Math.min(minFont, fs)
    if (fs < 11.5) {
      const key = path(el) + fs
      if (!seen.has(key)) { seen.add(key); small.push({ where: path(el), px: fs, text: own.slice(0, 40) }) }
    }
    // Clipped in its own box (not by design ellipsis on a long name — those are reported apart).
    if ((/hidden|clip/.test(cs.overflowX) || cs.textOverflow === 'ellipsis') && el.scrollWidth - el.clientWidth > 1) {
      clipped.push({ where: path(el), px: el.scrollWidth - el.clientWidth, kind: cs.textOverflow === 'ellipsis' ? 'ellipsis' : 'clip', text: own.slice(0, 60) })
      continue
    }
    // Its text pokes out of the nearest box that clips (half a word missing at a panel edge), unless that box scrolls.
    const range = document.createRange()
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue
      range.selectNodeContents(n)
      const tr = range.getBoundingClientRect()
      if (tr.width === 0) continue
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const acs = getComputedStyle(a)
        const scrolls = /auto|scroll/.test(acs.overflowX) || /auto|scroll/.test(acs.overflowY)
        if (scrolls && a.scrollWidth > a.clientWidth + 1) break
        if (!/hidden|clip/.test(acs.overflowX) && !scrolls) continue
        const ar = a.getBoundingClientRect()
        const over = Math.max(tr.right - ar.right, ar.left - tr.left)
        if (over > 2) clipped.push({ where: path(el), px: Math.round(over), kind: 'clip', text: n.textContent.trim().slice(0, 60) })
        break
      }
      break
    }
  }
  return { vw, vh, pageScrollX, hScroll, offRight, clipped, small, unreachable, minFont: minFont === 99 ? null : minFont, textEls }
}

const report = []
let shot = 0
async function check(win, slug) {
  await win.waitForTimeout(400)
  // Every scroller back to the top-left, so the shot and the numbers are of the screen as it opens.
  await win.evaluate(() => { for (const el of document.querySelectorAll('*')) { if (el.scrollLeft) el.scrollLeft = 0 } })
  shot += 1
  const file = join(outDir, `${String(shot).padStart(2, '0')}-${slug}.png`)
  // Playwright's own shot crops to the unzoomed viewport when text is scaled; Electron's capture is the whole window.
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
  writeFileSync(file, Buffer.from(png, 'base64'))
  const m = await win.evaluate(measureDeck)
  report.push({ screen: slug, screenshot: file, ...m })
  console.log(`  ${slug}: pageX=${m.pageScrollX} hScroll=${m.hScroll.length} offRight=${m.offRight.length} clipped=${m.clipped.length} small=${m.small.length} unreachable=${m.unreachable.length} minFont=${m.minFont}`)
}

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', ...(process.argv.includes('--desktop') ? {} : { HOCKEY_DECK: '1' }) },
})
try { setPriority(app.process().pid, osConst.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  // The Deck's screen IS the window (fullscreen): the page gets the whole 1280x800.
  // The app already parks the window beside the displays (HOCKEY_OFFSCREEN); moving it further changes its DPI.
  // Size the window until the page's own viewport is exactly W x H (setContentSize alone misses on Windows).
  await bw.evaluate((w) => w.setMinimumSize(640, 400))
  await win.waitForLoadState('domcontentloaded')
  for (let i = 0; i < 5; i++) {
    const [iw, ih] = await win.evaluate(() => [innerWidth, innerHeight])
    if (iw === W && ih === H) break
    await bw.evaluate((w, [dw, dh]) => { const [ww, wh] = w.getSize(); w.setSize(ww + dw, wh + dh) }, [W - iw, H - ih])
    await win.waitForTimeout(300)
  }
} catch { /* best effort */ }
await win.addInitScript?.(() => {
  const mute = (m) => { m.muted = true; m.volume = 0 }
  document.addEventListener('play', (e) => mute(e.target), true)
}).catch?.(() => {})

let exitCode = 0
try {
  await win.waitForSelector('.title-menu', { timeout: 30000 })
  await win.evaluate(() => localStorage.setItem('hm.language', 'en'))
  await win.reload()
  await win.waitForSelector('.title-menu', { timeout: 30000 })
  const size = await win.evaluate(() => [innerWidth, innerHeight])
  console.log(`viewport ${size[0]}x${size[1]}`)
  if (size[0] !== W || size[1] !== H) throw new Error(`viewport is ${size[0]}x${size[1]}, not ${W}x${H}`)
  if (SCALE !== 1 || COLORSAFE) {
    await win.evaluate(([s, c]) => localStorage.setItem('hm.a11y', JSON.stringify({ textScale: s, colorSafe: c, reducedMotion: false })), [SCALE, COLORSAFE])
    await win.reload()
    await win.waitForSelector('.title-menu', { timeout: 30000 })
    console.log(`text scale ${SCALE}: page lays out at ${(await win.evaluate(() => [innerWidth, innerHeight])).join('x')}`)
  }
  await check(win, 'title')
  await win.locator('.title-item').nth(-2).click()
  await win.waitForSelector('.menu-settings', { timeout: 5000 })
  await check(win, 'settings')
  await win.click('.menu-settings .mk-back')
  await win.waitForSelector('.title-menu')
  await win.locator('button.mt-hero-new, .menu-item.title-item:not([disabled])').first().click()
  await win.waitForSelector('.setup-inner', { timeout: 15000 })
  await win.click('.setup-seed-toggle')
  await win.fill('.setup-seed-row input', process.env.UI_SNAP_SEED ?? '424242')
  await check(win, 'new-career')
  await win.click('.nc-world .nc-cta')
  await win.waitForSelector('.club-card', { timeout: 180000 })
  await check(win, 'club-picker')

  if (!QUICK) {
    await win.click('.club-card >> nth=0')
    await win.waitForSelector('.nc-contract', { timeout: 10000 })
    await check(win, 'contract')
    await win.click('.nc-sign')
    await win.waitForSelector('.topnav', { timeout: 300000 })
    await win.waitForTimeout(1500)
    for (let i = 0; i < 3; i++) {
      const close = win.locator('.modal-backdrop button.btn-ghost').first()
      if (await close.count()) await close.click({ timeout: 1500 }).catch(() => {})
    }
    await check(win, 'shell-home')

    const side = win.locator('.sidebar-item')
    const count = await side.count()
    for (let i = 1; i < count; i++) {
      const label = ((await side.nth(i).textContent()) ?? `item-${i}`).trim()
      await side.nth(i).click().catch(() => {})
      await win.waitForTimeout(900)
      await check(win, `nav-${String(i).padStart(2, '0')}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`)
      const tabs = win.locator('.subtabbar .subtab:not([disabled])')
      const tn = await tabs.count()
      for (let k = 1; k < tn; k++) {
        const tl = ((await tabs.nth(k).textContent()) ?? `tab-${k}`).trim()
        await tabs.nth(k).click().catch(() => {})
        await win.waitForTimeout(700)
        await check(win, `nav-${String(i).padStart(2, '0')}-${k}-${tl.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`)
      }
    }
    await win.locator('.topnav-actions .topnav-saves').click()
    await win.waitForSelector('.savemgr', { timeout: 5000 })
    await check(win, 'save-manager')
    await win.keyboard.press('Escape')
  }
} catch (err) {
  console.error('walk failed:', err?.message ?? err)
  exitCode = 2
} finally {
  await app.close().catch(() => {})
}

const sum = (k) => report.reduce((n, r) => n + (Array.isArray(r[k]) ? r[k].length : r[k] > 0 ? 1 : 0), 0)
const fonts = report.map((r) => r.minFont).filter((f) => f != null)
const lines = [
  `Deck layout check — ${W}x${H}${SCALE !== 1 ? ` at ${Math.round(SCALE * 100)}% text` : ''}, ${report.length} screens`,
  `screens with page horizontal scroll: ${sum('pageScrollX')}`,
  `sideways scrollers on screen: ${sum('hScroll')}`,
  `cut off at the right edge: ${sum('offRight')}`,
  `text clipped in its box: ${report.reduce((n, r) => n + r.clipped.filter((c) => c.kind === 'clip').length, 0)} (+ ${report.reduce((n, r) => n + r.clipped.filter((c) => c.kind === 'ellipsis').length, 0)} ellipsis)`,
  `text under 11.5px: ${sum('small')} elements; smallest font ${fonts.length ? Math.min(...fonts) : '-'}px`,
  `clickable but not focusable (Tab / controller cannot reach): ${sum('unreachable')}`,
]
for (const r of report) {
  const bad = r.pageScrollX || r.hScroll.length || r.offRight.length || r.small.length || r.unreachable.length || r.clipped.some((c) => c.kind === 'clip')
  if (!bad) continue
  lines.push(`\n## ${r.screen}  (${r.screenshot})`)
  if (r.pageScrollX) lines.push(`  page scrolls sideways by ${r.pageScrollX}px`)
  for (const f of r.hScroll) lines.push(`  [hscroll ${f.px}px] ${f.where}${f.widest ? `  (widest: ${f.widest})` : ''}`)
  for (const f of r.offRight) lines.push(`  [off-right ${f.px}px] "${f.text}" — ${f.where}`)
  for (const f of r.clipped.filter((c) => c.kind === 'clip')) lines.push(`  [clip ${f.px}px] "${f.text}" — ${f.where}`)
  for (const f of r.small.slice(0, 12)) lines.push(`  [${f.px}px] "${f.text}" — ${f.where}`)
  if (r.small.length > 12) lines.push(`  … ${r.small.length - 12} more small-text elements`)
  for (const f of r.unreachable.slice(0, 12)) lines.push(`  [no focus] "${f.text}" — ${f.where}`)
  if (r.unreachable.length > 12) lines.push(`  … ${r.unreachable.length - 12} more unreachable controls`)
}
writeFileSync(join(outDir, 'deck.txt'), lines.join('\n') + '\n')
writeFileSync(join(outDir, 'deck.json'), JSON.stringify({ size: [W, H], report }, null, 2))
console.log(lines.slice(0, 7).join('\n'))
console.log(`\nreport: ${join(outDir, 'deck.txt')}`)
process.exitCode = exitCode
