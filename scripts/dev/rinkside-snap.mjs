/**
 * Career-screen look check: load a save into the REAL built app (isolated user
 * data, off-screen, muted), photograph a set of screens at 1920x1080 and
 * 1366x768, and measure each one: text contrast against the pixels actually
 * behind it (a second shot with the text hidden), clipped labels, page scroll
 * and sideways overflow.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 \
 *     node scripts/dev/rinkside-snap.mjs <outDir> <saveNameFragment> [prefix] [slug,slug,…]
 *
 * SNAP_VARS='{"--accent-rgb":"…"}' overrides the shell's theme tokens, to see
 * the screens in another club's colours (clubTheme() in ThemeScope.tsx).
 */
import { _electron } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2]
const saveName = process.argv[3] ?? ''
const prefix = process.argv[4] ?? 'rs'
const only = process.argv[5] ? new Set(process.argv[5].split(',')) : null
if (!process.env.HOCKEY_USER_DATA) throw new Error('set HOCKEY_USER_DATA to a scratch folder: this must never open real saves')
mkdirSync(outDir, { recursive: true })

const SIZES = [[1920, 1080], [1366, 768]]
// [slug, sidebar label, sub-tab label?]
const SCREENS = [
  ['dashboard', 'Home'], ['squad', 'Roster'], ['player', 'Roster', null, 'player'],
  ['inbox', 'Inbox'], ['tactics', 'Tactics'], ['standings', 'Competitions', 'Standings'],
  ['stats', 'Competitions', 'Statistics'], ['trades', 'Transfers'], ['recruitment', 'Recruitment'],
  ['calendar', 'Schedule'], ['finances', 'Finances'], ['staff', 'Staff'], ['feed', 'The Feed'],
  ['dynamics', 'Dynamics'], ['clubinfo', 'Club Info'], ['datahub', 'Data Hub'],
  ['match', 'Schedule', 'Match'], ['meeting', 'Home', 'Staff Meeting'], ['world', 'World'], ['worldintl', 'World', 'International'],
  ['history', 'Competitions', 'History'], ['leagueoverview', 'Competitions', 'Overview'], ['freeagents', 'Free Agents'],
  ['gmcareer', 'GM Career'], ['media', 'GM Career', 'Media'], ['training', 'Training'], ['medical', 'Medical Center'],
  ['reports', 'Recruitment', 'Reports'], ['search', 'Recruitment', 'Search'], ['coverage', 'Recruitment', 'Scouts & Coverage'],
  ['draftboard', 'Recruitment', 'Draft Board'], ['offers', 'Transfers', null, 'tab:Offers'], ['buildtrade', 'Transfers', null, 'tab:Build a Trade'],
  ['cards', 'Card Binder'], ['vision', 'Club Vision'], ['yearbook', 'Competitions', 'Yearbook'], ['negotiation', 'Offseason', null, 'tab:Sit down'],
  // Only in a save parked on that part of the year (a missing item is skipped).
  ['playoffs', 'Playoffs'], ['offseason', 'Offseason'], ['lottery', 'Offseason', 'Lottery'], ['combine', 'Offseason', 'Combine'],
  ['draft', 'Offseason', 'Draft'], ['deadline', 'Home', null, 'beat'], ['watch', 'Home', null, 'watch'],
].filter((s) => !only || only.has(s[0]))

const app = await _electron.launch({ args: [root, '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_MUTE: '1', HOCKEY_OFFSCREEN: '1' } })
const win = await app.firstWindow()
const errors = []
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
const report = {}

async function settle() {
  for (let i = 0; i < 120; i++) {
    if (!(await win.evaluate(() => /Loading…|Loading\.\.\./.test(document.body.innerText)))) break
    await win.waitForTimeout(400)
  }
  await win.waitForTimeout(900)
}

/** Every visible line of text: its box, colour (with ancestor opacity) and size. */
const collectText = () => {
  const out = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const n = walker.currentNode
    const text = n.textContent.trim()
    const el = n.parentElement
    if (!text || !el || /^(SCRIPT|STYLE|OPTION)$/.test(el.tagName)) continue
    // The crawl moves between the two shots, so it is measured by hand.
    if (el.closest('.ticker-track')) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none') continue
    const range = document.createRange()
    range.selectNodeContents(n)
    const r = range.getClientRects()[0]
    if (!r || r.width < 3 || r.height < 5) continue
    let box = { l: r.left, t: r.top, r: r.right, b: r.bottom }
    let alpha = 1
    let disabled = false
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e)
      alpha *= Number(s.opacity)
      if (e.disabled || e.getAttribute('aria-disabled') === 'true') disabled = true
      if (s.overflow !== 'visible') {
        const p = e.getBoundingClientRect()
        box = { l: Math.max(box.l, p.left), t: Math.max(box.t, p.top), r: Math.min(box.r, p.right), b: Math.min(box.b, p.bottom) }
      }
    }
    if (box.r - box.l < 3 || box.b - box.t < 5 || box.t < 0 || box.l < 0 || box.b > innerHeight || box.r > innerWidth) continue
    const hit = document.elementFromPoint((box.l + box.r) / 2, (box.t + box.b) / 2)
    if (hit && !(hit === el || el.contains(hit) || hit.contains(el))) continue
    const ink = el instanceof SVGElement ? cs.fill : cs.webkitTextFillColor || cs.color
    const c = ink.match(/[\d.]+/g)
    if (!c) continue
    // color-mix() computes to color(srgb 0.8 0.4 0.4): channels are 0..1
    if (ink.startsWith('color(')) for (let k = 0; k < 3; k++) c[k] = Number(c[k]) * 255
    const clipped = !(el instanceof SVGElement) && cs.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 1
    out.push({ text: text.slice(0, 48), cls: String(el.getAttribute('class') ?? el.tagName), box, rgb: c.slice(0, 3).map(Number), a: (c[3] === undefined ? 1 : Number(c[3])) * alpha, size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight), disabled, clipped, title: el.closest('[title]') !== null })
  }
  return out
}
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

async function measure(key) {
  const texts = await win.evaluate(collectText)
  const style = await win.addStyleTag({ content: '*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important} svg text{fill:transparent!important}' })
  const bare = await win.screenshot()
  await style.evaluate((n) => n.remove())
  const { data, info } = await sharp(bare).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const fails = []
  let min = 99
  let n = 0
  for (const t of texts) {
    if (t.disabled) continue
    // Worst pixel behind the text, ignoring the outermost 4% (a border line crossing the box).
    const rs = []
    for (let y = Math.ceil(t.box.t) + 1; y < t.box.b - 1; y += 2) {
      for (let x = Math.ceil(t.box.l); x < t.box.r; x += 2) {
        const i = (y * info.width + x) * 3
        const bg = [data[i], data[i + 1], data[i + 2]]
        rs.push(ratio(t.rgb.map((v, k) => v * t.a + bg[k] * (1 - t.a)), bg))
      }
    }
    if (!rs.length) continue
    rs.sort((a, b) => a - b)
    const r = rs[Math.floor(rs.length * 0.04)]
    const need = t.size >= 24 || (t.size >= 18.66 && t.weight >= 700) ? 3 : 4.5
    n++
    min = Math.min(min, r)
    if (r < need) fails.push({ r: Number(r.toFixed(2)), need, text: t.text, cls: t.cls.slice(0, 60), size: t.size })
  }
  fails.sort((a, b) => a.r - b.r)
  const layout = await win.evaluate(() => {
    const m = document.querySelector('.shell-main')
    const cont = document.querySelector('.topnav-actions .btn-hero')?.getBoundingClientRect()
    return { scrollY: m ? m.scrollHeight - m.clientHeight : 0, scrollX: m ? m.scrollWidth - m.clientWidth : 0, bodyX: document.documentElement.scrollWidth - innerWidth, continueRight: cont ? Math.round(innerWidth - cont.right) : null }
  })
  report[key] = { texts: n, min: Number(min.toFixed(2)), failCount: fails.length, layout, fails: fails.slice(0, 40), cut: texts.filter((t) => t.clipped).map((t) => `${t.text} [${t.cls.slice(0, 40)}]${t.title ? '' : ' NO-TITLE'}`).slice(0, 25) }
  console.log(key, 'texts', n, 'min', min.toFixed(2), 'fails', fails.length, JSON.stringify(layout))
}

try {
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.setViewportSize({ width: 1920, height: 1080 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 30000 })
  await win.waitForTimeout(1500)
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('nav.sidebar', { timeout: 300000 })
  await win.waitForTimeout(4000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  if (process.env.SNAP_VARS) {
    await win.evaluate((vars) => {
      const el = document.querySelector('.app-shell')
      for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v)
    }, JSON.parse(process.env.SNAP_VARS))
  }
  for (const [slug, side, tab, extra] of SCREENS) {
    try {
      await win.locator(`nav.sidebar button.sidebar-item:has(.sidebar-label:text-is("${side}"))`).first().click({ timeout: 6000 })
      await win.waitForTimeout(700)
      if (tab) await win.locator(`.subtabbar button:text-is("${tab}")`).click({ timeout: 4000 })
      await settle()
      if (extra?.startsWith('tab:')) {
        await win.locator('.shell-main .tabs .tab, .shell-main button', { hasText: extra.slice(4) }).first().click({ timeout: 6000 })
        await settle()
      }
      if (extra === 'watch') { // last: it leaves the shell for the match viewer
        // On an off day the button sims to the next one; press until a game opens.
        for (let i = 0; i < 6 && !(await win.locator('.match-head').count()); i++) {
          await win.keyboard.press('Escape')
          await win.locator('.sim-secondary .btn', { hasText: 'Watch' }).click({ timeout: 20000 })
          await win.locator('.match-head').waitFor({ timeout: 30000 }).catch(() => {})
        }
        await win.waitForTimeout(5000)
      }
      if (extra === 'beat') {
        await win.locator('.topnav-beat', { hasText: 'Deadline day' }).first().click({ timeout: 3000 })
        await settle()
      }
      if (extra === 'player') {
        await win.locator('.shell-main table tbody tr .player-link').nth(2).click({ timeout: 6000 })
        await settle()
      }
      for (const [w, h] of SIZES) {
        await win.setViewportSize({ width: w, height: h })
        await win.mouse.move(w / 2, h - 2)
        await win.waitForTimeout(700)
        await win.screenshot({ path: join(outDir, `${prefix}-${slug}-${w}.png`) })
        await measure(`${slug}-${w}`)
      }
    } catch (e) { errors.push(`${slug}: ${String(e).split('\n')[0]}`); console.log('skip', slug, String(e).split('\n')[0]) }
  }
} catch (e) {
  errors.push(String(e))
  await win.screenshot({ path: join(outDir, `${prefix}-error.png`) }).catch(() => {})
} finally {
  writeFileSync(join(outDir, `${prefix}-report.json`), JSON.stringify({ errors, report }, null, 1))
  console.log('errors', errors.length, errors.slice(0, 5))
  await app.close().catch(() => {})
}
