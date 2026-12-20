/**
 * i18n overflow checker — launch the REAL Electron app in a language (default: German, the longest), walk the front end and the main career screens, and report every piece of text that is clipped or spills out of its box, with a screenshot per screen.
 *
 * Usage:
 *   npm run build
 *   node scripts/dev/i18n-overflow.mjs [--lang=de] [--out=<dir>] [--quick] [--size=1280x800]
 *
 *   --quick  front end only (title, settings, new career, club picker): no
 *            career, ~20 s instead of minutes.
 *
 * Safe on the owner's PC: scratch HOCKEY_USER_DATA (never %APPDATA%\hockey-manager),
 * HOCKEY_OFFSCREEN=1, HOCKEY_MUTE=1, below-normal priority, one app at a time.
 * Output: <out>/NN-<screen>.png, overflow.txt (human) and overflow.json.
 * Exit code 1 when anything overflows, so it can gate.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir, setPriority, constants as osConst } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (name, dflt) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : dflt
}
const LANG = arg('lang', 'de')
const QUICK = process.argv.includes('--quick')
// The window's CONTENT size (default 1280x800, the smallest supported layout): --size=1440x900
const [SIZE_W, SIZE_H] = arg('size', '1280x800').split('x').map(Number)
const outDir = arg('out', join(tmpdir(), `hockey-i18n-${LANG}-${Date.now()}`))
mkdirSync(outDir, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'hockey-i18n-userdata-'))

/**
 * Runs IN THE PAGE. Finds text that does not fit its box:
 *  - clipped: an element that hides overflow (overflow hidden/clip, or an
 *    ellipsis) whose content is wider/taller than its box;
 *  - spill:   a text run whose rendered rect pokes outside the nearest ancestor
 *    that clips (so the reader sees half a word), or outside its own button /
 *    chip / header cell.
 * Off-screen and invisible elements are skipped; scroll containers that are
 * MEANT to scroll (overflow auto/scroll) are not findings.
 */
function scanOverflow() {
  const out = []
  const seen = new Set()
  const vis = (el) => {
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
  }
  const path = (el) => {
    const parts = []
    for (let e = el; e && e !== document.body && parts.length < 4; e = e.parentElement) {
      let p = e.tagName.toLowerCase()
      if (e.classList.length) p += '.' + [...e.classList].slice(0, 2).join('.')
      parts.unshift(p)
    }
    return parts.join(' > ')
  }
  const clips = (cs) => /hidden|clip/.test(cs.overflowX) || /hidden|clip/.test(cs.overflowY)
  const add = (el, kind, px, text) => {
    const key = path(el) + '|' + text
    if (seen.has(key) || !text.trim()) return
    seen.add(key)
    out.push({ kind, px: Math.round(px), where: path(el), text: text.trim().slice(0, 80) })
  }

  for (const el of document.querySelectorAll('body *')) {
    // Marquees (the title-screen LED ticker) scroll text through a window by design.
    if (el.closest('svg, canvas, [data-i18n-ignore], .rs-ticker-window')) continue
    if (!vis(el)) continue
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent).join(' ')
    const text = own || (el.children.length === 0 ? el.textContent ?? '' : '')
    const cs = getComputedStyle(el)

    // 1) The element itself clips and its content does not fit.
    if (text && (clips(cs) || cs.textOverflow === 'ellipsis')) {
      const dx = el.scrollWidth - el.clientWidth
      const dy = el.scrollHeight - el.clientHeight
      if (dx > 1) add(el, cs.textOverflow === 'ellipsis' ? 'ellipsis' : 'clipped-x', dx, text)
      else if (dy > 2 && cs.whiteSpace !== 'nowrap') add(el, 'clipped-y', dy, text)
    }

    // 2) Its text runs poke out of a box that should contain them.
    if (!own) continue
    const range = document.createRange()
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue
      range.selectNodeContents(n)
      const tr = range.getBoundingClientRect()
      if (tr.width === 0) continue
      // own CONTENT box (inside padding + border), for controls whose label
      // must sit inside them: a centred label that is too wide pokes out of the
      // padding on both sides by a pixel or two, which the outer box misses.
      const control = el.closest('button, th, label, a, .chip, .tab, .subtab, .btn, .badge, .sidebar-item')
      if (control) {
        const r = control.getBoundingClientRect()
        const ccs = getComputedStyle(control)
        const left = r.left + parseFloat(ccs.borderLeftWidth) + parseFloat(ccs.paddingLeft)
        const right = r.right - parseFloat(ccs.borderRightWidth) - parseFloat(ccs.paddingRight)
        const over = Math.max(tr.right - right, left - tr.left)
        if (over > 1.5) add(el, 'spill-own', over, n.textContent)
      }
      // nearest clipping ancestor (a panel, a card, the sidebar) — unless the
      // text sits in a scroller that really scrolls (a wide stats table).
      let scrolls = false
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const acs = getComputedStyle(a)
        if (/auto|scroll/.test(acs.overflowX) && a.scrollWidth > a.clientWidth + 1) { scrolls = true; break }
      }
      if (scrolls) continue
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const acs = getComputedStyle(a)
        if (!clips(acs)) continue
        if (/auto|scroll/.test(acs.overflowX) || /auto|scroll/.test(acs.overflowY)) break
        const ar = a.getBoundingClientRect()
        const over = Math.max(tr.right - ar.right, ar.left - tr.left, tr.bottom - ar.bottom - 2)
        if (over > 2) add(el, 'spill-clipped', over, n.textContent)
        break
      }
    }
  }
  return out
}

const report = []
let shot = 0
async function check(win, slug) {
  await win.waitForTimeout(350)
  shot += 1
  const file = join(outDir, `${String(shot).padStart(2, '0')}-${slug}.png`)
  await win.screenshot({ path: file })
  const findings = await win.evaluate(scanOverflow)
  report.push({ screen: slug, screenshot: file, findings })
  console.log(`  ${findings.length ? '✗' : '✓'} ${slug}: ${findings.length} overflow${findings.length === 1 ? '' : 's'}`)
}

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
try { setPriority(app.process().pid, osConst.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  await bw.evaluate((w, [cw, ch]) => { w.setContentSize(cw, ch); w.setPosition(-32000, -32000) }, [SIZE_W, SIZE_H])
} catch { /* best effort */ }
// Belt and braces on silence: nothing in the page may play sound.
await win.addInitScript?.(() => {
  const mute = (m) => { m.muted = true; m.volume = 0 }
  document.addEventListener('play', (e) => mute(e.target), true)
}).catch?.(() => {})

let exitCode = 0
try {
  await win.waitForSelector('.title-menu', { timeout: 30000 })
  await win.evaluate((lang) => localStorage.setItem('hm.language', lang), LANG)
  await win.reload()
  await win.waitForSelector('.title-menu', { timeout: 30000 })
  // Window chrome and DPI rounding make setContentSize land a few px off: correct once against the real viewport.
  try {
    for (let i = 0; i < 4; i++) {
      const [iw, ih] = await win.evaluate(() => [innerWidth, innerHeight])
      if (iw === SIZE_W && ih === SIZE_H) break
      const bw2 = await app.browserWindow(win)
      await bw2.evaluate((w, [cw, ch]) => { const [x, y] = w.getContentSize(); w.setContentSize(x + cw, y + ch) }, [SIZE_W - iw, SIZE_H - ih])
      await win.waitForTimeout(300)
    }
  } catch { /* best effort */ }
  // Still off (Windows DPI rounding at 150%)? Pin the page viewport itself.
  try {
    const [iw, ih] = await win.evaluate(() => [innerWidth, innerHeight])
    if (iw !== SIZE_W || ih !== SIZE_H) await win.setViewportSize({ width: SIZE_W, height: SIZE_H })
  } catch { /* best effort */ }
  const vp = await win.evaluate(() => `${innerWidth}x${innerHeight} @${devicePixelRatio}`)
  console.log(`  viewport ${vp} (asked ${SIZE_W}x${SIZE_H})`)
  await check(win, 'title')

  await win.locator('.title-item').nth(-2).click() // Settings (second to last: Quit is last)
  await win.waitForSelector('.menu-settings', { timeout: 5000 })
  await check(win, 'settings')
  // Live switch: the picker must re-render the page without a restart.
  if (LANG !== 'en') {
    const before = await win.locator('.menu-settings .ms-title').textContent()
    await win.click('[data-lang="en"]')
    const english = await win.locator('.menu-settings .ms-title').textContent()
    await win.click(`[data-lang="${LANG}"]`)
    const back = await win.locator('.menu-settings .ms-title').textContent()
    const ok = english === 'Settings' && back === before && before !== 'Settings'
    console.log(`  ${ok ? '✓' : '✗'} live switch: "${before}" → "${english}" → "${back}"`)
    if (!ok) process.exitCode = 3
  }
  await win.click('.menu-settings .mk-back')

  await win.waitForSelector('.title-menu')
  // New career: the hero card on a fresh profile, else the first menu item
  // (with a save on file the hero card is Continue).
  await win.locator('button.mt-hero-new, .menu-item.title-item:not([disabled])').first().click()
  await win.waitForSelector('.setup-inner', { timeout: 15000 })
  await win.click('.setup-seed-toggle')
  await win.fill('.setup-seed-row input', process.env.UI_SNAP_SEED ?? '424242')
  await check(win, 'new-career')
  await win.click('.nc-world .nc-cta')
  await win.waitForSelector('.club-card', { timeout: 120000 })
  await check(win, 'club-picker')

  if (!QUICK) {
    await win.click('.club-card >> nth=0') // a club tile opens its offer
    await win.waitForSelector('.nc-contract', { timeout: 10000 })
    await check(win, 'contract')
    await win.click('.nc-sign')
    await win.waitForSelector('.topnav', { timeout: 300000 })
    await win.waitForTimeout(1500)
    // A processing overlay may be up after the pre-arrival sim: close it.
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
      await check(win, `nav-${String(i).padStart(2, '0')}-${label.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-')}`)
      // Every page tab under this destination, too.
      const tabs = win.locator('.subtabbar .subtab:not([disabled])')
      const tn = await tabs.count()
      for (let k = 1; k < tn; k++) {
        const tl = ((await tabs.nth(k).textContent()) ?? `tab-${k}`).trim()
        await tabs.nth(k).click().catch(() => {})
        await win.waitForTimeout(700)
        await check(win, `nav-${String(i).padStart(2, '0')}-${k}-${tl.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-')}`)
      }
    }

    await win.locator('.topnav-actions .topnav-saves').click()
    await win.waitForSelector('.savemgr', { timeout: 5000 })
    await check(win, 'save-manager')
  }
} catch (err) {
  console.error('walk failed:', err?.message ?? err)
  exitCode = 2
} finally {
  await app.close().catch(() => {})
}

// Split findings: CHROME (the text is one of this language's strings — the
// translation caused or shares the overflow, so it fails the run) and CONTENT
// (engine prose, names, numbers — still English in slice 1, and ellipsis on a
// long mail subject is by design; reported for information only).
const table = readFileSync(join(root, 'src', 'renderer', 'i18n', `${LANG}.ts`), 'utf8')
// Values may be single- or double-quoted ("l'équipe" in French).
const values = [
  ...table.matchAll(/'[\w.]+':\s*'((?:[^'\\]|\\.)*)'/g), ...table.matchAll(/(?:one|few|many|other|two|zero):\s*'((?:[^'\\]|\\.)*)'/g),
  ...table.matchAll(/'[\w.]+':\s*"((?:[^"\\]|\\.)*)"/g), ...table.matchAll(/(?:one|few|many|other|two|zero):\s*"((?:[^"\\]|\\.)*)"/g),
]
  .map((m) => m[1].replace(/\\'/g, "'").replace(/\\"/g, '"'))
  .map((v) => ({ whole: v.trim(), parts: v.split(/\{\w+\}/).map((s) => s.trim()).filter((s) => s.length >= 2), slotted: /\{\w+\}/.test(v) }))
  .filter((v) => v.parts.length)
// Unslotted strings must match whole; slotted ones by all their fixed parts.
// A fixed part must sit on word edges: 'Cap {amount}' is not in 'Capitol City'.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
for (const v of values) v.res = v.parts.map((p) => new RegExp(`(?<![\\p{L}\\d])${esc(p)}(?![\\p{L}\\d])`, 'u'))
const isChrome = (text) => values.some((v) => (v.slotted ? v.res.every((re) => re.test(text)) : text.trim() === v.whole))
const lines = []
let total = 0
let content = 0
for (const r of report) {
  if (!r.findings.length) continue
  const chrome = r.findings.filter((f) => isChrome(f.text))
  const rest = r.findings.filter((f) => !isChrome(f.text))
  content += rest.length
  if (chrome.length) lines.push(`\n## ${r.screen}  (${r.screenshot})`)
  for (const f of chrome) {
    total++
    lines.push(`  [${f.kind} ${f.px}px] "${f.text}"  — ${f.where}`)
  }
  r.chrome = chrome.length
}
lines.push(`\n(${content} content findings — untranslated engine text/names, usually ellipsis by design — are in overflow.json)`)
lines.unshift(`i18n overflow — lang=${LANG}, ${report.length} screens, ${total} chrome findings`)
writeFileSync(join(outDir, 'overflow.txt'), lines.join('\n') + '\n')
writeFileSync(join(outDir, 'overflow.json'), JSON.stringify({ lang: LANG, report }, null, 2))
console.log(lines.join('\n'))
console.log(`\nreport: ${join(outDir, 'overflow.txt')}`)
process.exitCode = exitCode || process.exitCode || (total > 0 ? 1 : 0)
