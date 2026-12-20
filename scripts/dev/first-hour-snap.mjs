/**
 * FIRST HOUR (docs/FIRST-HOUR.md, EXCELLENCE B1.2/B1.3): plays a brand-new
 * career in the BUILT app from the title screen to the first regular-season
 * game, the way a new player meets it, and records every step: the date, the
 * phase, the Continue label, the screen the game put him on, the mentor note,
 * the first-encounter hint, any toast or dialog. One screenshot per distinct
 * screen/gate, plus a JSON timeline for the write-up.
 *
 *   npx electron-vite build
 *   node scripts/dev/first-hour-snap.mjs --out=<dir> [--db=fictional|mod] [--club=0] [--steps=220] [--dwell] [--board=sit]
 *
 * --dwell waits on every new screen long enough for its first-encounter hint
 * (lib/hints.ts) to show, the way a new player who reads would; without it the
 * walk acts at once, like a veteran, and the hints stay silent.
 * --every-date also photographs the desk on every new date (the late-summer stops).
 * --board=sit sits in the preseason board meeting and takes the promise options
 * (so the opening-night hook has a promise to cite); default sends the AGM.
 *
 * --db=mod copies the nhl-ehm mod's database (not the facepack) from the main
 * checkout's mods folder into the scratch userData, so the worktree needs no mods.
 *
 * SAFETY (as mentor-snap.mjs): HOCKEY_USER_DATA=<out>/userdata-*, never
 * --user-data-dir; off-screen (HOCKEY_OFFSCREEN=1), muted (--mute-audio,
 * HOCKEY_MUTE=1); the real saves folder is SHA1-fingerprinted before launch and
 * verified unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`))
  return hit ? hit.slice(k.length + 3) : d
}
const DB = arg('db', 'fictional')
const OUT = arg('out', join(root, '.cache', `first-hour-${DB}`))
const CLUB = Number(arg('club', '0'))
const MAX_STEPS = Number(arg('steps', '220'))
const MOD_SRC = arg('modsrc', 'K:/Hockey Game/mods/nhl-ehm')
const DWELL = process.argv.includes('--dwell')
const BOARD = arg('board', 'agm')
const TOUR = process.argv.includes('--tour')
const EVERY_DATE = process.argv.includes('--every-date')
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })
if (DB === 'mod') {
  const dst = join(userData, 'mods', 'nhl-ehm')
  mkdirSync(dst, { recursive: true })
  for (const f of ['database.json', 'faces.json', 'skin-tones.json', 'logos', 'commentary']) {
    if (existsSync(join(MOD_SRC, f))) cpSync(join(MOD_SRC, f), join(dst, f), { recursive: true })
  }
}

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const t0 = Date.now()
const timeline = []
let code = 0
let n = 0
const snapped = new Set()
const snap = async (win, slug) => {
  const file = join(OUT, `${String(++n).padStart(2, '0')}-${slug.replace(/[^a-z0-9-]+/gi, '-').slice(0, 60)}.png`)
  await win.screenshot({ path: file })
  console.log(`  shot ${file}`)
  return file
}

/** What the player is looking at right now. */
const look = (win) => win.evaluate(() => {
  const txt = (sel) => document.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? null
  const all = (sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const active = document.querySelector('.sidebar-item.active, .sidenav-item.active, [aria-current="page"]')
  const modal = document.querySelector('.modal, [role="dialog"], .choice-dialog, .processing-overlay')
  const buttons = all('main button, .modal button, [role="dialog"] button').filter((b) => b.length < 60).slice(0, 14)
  return {
    date: txt('.topnav-date-main'),
    phase: txt('.topnav-date-sub .chip, .topnav-date-sub [class*="chip"]'),
    record: txt('.topnav-club-record'),
    cont: txt('.btn-hero .btn-hero-label'),
    screen: active?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    heading: (() => {
      for (const h of document.querySelectorAll('h1, h2, .screen-title, .page-title')) {
        if (h.closest('nav, aside, .mentor-card, .sidebar, .topnav')) continue
        const r = h.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) return h.textContent?.replace(/\s+/g, ' ').trim().slice(0, 80) ?? null
      }
      return null
    })(),
    mentor: document.querySelector('.mentor-card')?.getAttribute('data-mentor-tip') ?? null,
    mentorTitle: txt('.mentor-card-title'),
    hint: document.querySelector('.hint-line')?.getAttribute('data-hint') ?? null,
    hintText: txt('.hint-line-text'),
    hook: txt('.opening-night'),
    toast: all('.toast, .toast-item').slice(-2),
    modal: modal ? (modal.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 260) : null,
    buttons,
  }
})

/**
 * Advance one step the way a player who wants to get to opening night would:
 * resolve whatever gate is up (sit in, sign, break camp) or press Continue.
 * Meetings are delegated (the decisions would be the player's; the timeline
 * records that they were there).
 */
const ADVANCE = [
  'button[aria-label="Play the game"]',
  'button[aria-label="Continue to the next day"]',
  'button:has-text("Break camp")',
  'button:has-text("To opening night")',
  'button:has-text("opening night")',
  'button:has-text("set the roster")',
  'button:has-text("Back to your office")',
  'button:has-text("Send the AGM")',
  'button:has-text("Send the PR director")',
  'button:has-text("Run the scrimmage")',
  'button:has-text("Hear the final reads")',
  'button:has-text("Send the staff")',
  'button:has-text("Delegate")',
  'button:has-text("Go to July 1")',
  'button:has-text("Let the coach name him")',
  'button:has-text("Sign the emergency")',
  'button:has-text("Advance to Day")',
  '.btn-hero',
  'button:has-text("Continue")',
  'button:has-text("Proceed")',
  'button:has-text("Dismiss")',
]
const advance = async (win) => {
  for (const sel of ADVANCE) {
    const loc = win.locator(sel)
    const c = Math.min(await loc.count().catch(() => 0), 4)
    for (let k = c - 1; k >= 0; k--) {
      try {
        if (!(await loc.nth(k).isEnabled().catch(() => false))) continue
        await loc.nth(k).click({ timeout: 1500 })
        return sel
      } catch { /* covered */ }
    }
  }
  return null
}

const mins = () => ((Date.now() - t0) / 60000).toFixed(1)
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setSize(1760, 1100) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await snap(win, 'title')
  await win.click('.title-item:has-text("New career")')
  await win.waitForSelector('.setup-inner', { timeout: 15000 })
  if (DB === 'mod') {
    const tiles = win.locator('.nc-db')
    const c = await tiles.count()
    for (let i = 0; i < c; i++) {
      const t = (await tiles.nth(i).textContent()) ?? ''
      if (!/Fictional/i.test(t) && !/None installed/i.test(t)) { await tiles.nth(i).click(); break }
    }
  } else {
    try {
      await win.click('.setup-seed-toggle', { timeout: 4000 })
      await win.fill('.setup-seed-row input', process.env.UI_SNAP_SEED ?? '424242', { timeout: 4000 })
    } catch { console.log('  seed not pinned') }
  }
  await snap(win, 'new-career')
  await win.click('.nc-cta')
  await win.waitForSelector('.club-card', { timeout: 300000 })
  await snap(win, 'club-picker')
  await win.click(`.club-card >> nth=${CLUB}`)
  await win.waitForTimeout(500)
  if (await win.locator('.brief-cta').count() === 0 || !(await win.locator('.nc-mentor').count())) {
    // The picker's "take the job" step before the contract.
    const take = win.locator('.nc-take, button:has-text("Take the job"), button:has-text("Interview")')
    if (await take.count()) await take.first().click().catch(() => {})
  }
  await win.waitForSelector('.brief-cta', { timeout: 15000 })
  await snap(win, 'contract')
  await win.click('.brief-cta')
  await win.waitForSelector('.btn-hero', { timeout: 300000 })
  await win.waitForTimeout(2500)
  timeline.push({ step: 0, at: mins(), action: 'career started', ...(await look(win)) })
  let prevKey = ''
  let stall = 0
  let lastScreen = ''
  for (let step = 1; step <= MAX_STEPS; step++) {
    if (DWELL) {
      const pre = await look(win)
      const sk = `${pre.screen}|${pre.heading}`
      if (sk !== lastScreen) { lastScreen = sk; await win.waitForTimeout(3300) }
    }
    const s = await look(win)
    const key = `${s.screen}|${s.heading}|${s.cont}|${s.mentor}|${s.hint}|${s.modal ? s.modal.slice(0, 40) : ''}`
    let shot = null
    const shotKey = `${s.screen}|${s.heading}|${s.mentor}|${s.hint}|${s.modal ? s.modal.slice(0, 30) : ''}${EVERY_DATE ? `|${s.date}` : ''}`
    if (!snapped.has(shotKey)) { snapped.add(shotKey); shot = await snap(win, `${s.screen ?? 'x'}-${s.mentor ?? ''}-${s.hint ?? ''}${EVERY_DATE ? `-${s.date ?? ''}` : ''}`) }
    // The first regular-season game played: stop.
    const gp = s.record?.match(/(\d+)\s*[-–—]\s*(\d+)\s*[-–—]\s*(\d+)/)
    if (gp && Number(gp[1]) + Number(gp[2]) + Number(gp[3]) >= 1 && /Regular|Season/i.test(s.phase ?? '')) {
      timeline.push({ step, at: mins(), action: 'first game played — stop', shot, ...s })
      await snap(win, 'after-first-game')
      break
    }
    // A player who reads: file the assistant GM's note, then act.
    if (s.mentor && await win.locator('.mentor-card button:has-text("Got it")').count()) {
      await win.click('.mentor-card button:has-text("Got it")').catch(() => {})
      timeline.push({ step, at: mins(), action: `read note: ${s.mentorTitle}`, shot, ...s })
      await win.waitForTimeout(500)
      continue
    }
    // A hint line: a player who reads it and moves on.
    if (s.hint && await win.locator('.hint-line-x').count()) {
      timeline.push({ step, at: mins(), action: `saw hint: ${s.hintText}`, shot, ...s })
    }
    // Sit in the board meeting: take the promise on each item where there is one.
    if (BOARD === 'sit' && /Preseason Board Meeting/.test(s.heading ?? '') && await win.locator('[data-hint="sendAgm"]').count()) {
      const opts = win.locator('button:has(div.muted)')
      const texts = await opts.allTextContents().catch(() => [])
      let k = texts.findIndex((x) => /^Promise/.test(x.trim()))
      if (k < 0) k = texts.findIndex((x) => /^Accept/.test(x.trim()))
      if (k < 0) k = 0
      if (texts.length) {
        await opts.nth(k).click({ timeout: 2000 }).catch(() => {})
        timeline.push({ step, at: mins(), action: `board: ${texts[k]?.trim().slice(0, 60)}`, shot, ...s })
        await win.waitForTimeout(900)
        continue
      }
    }
    // The opening-night hook on the desk: photograph it once.
    if (s.hook && s.screen === 'Home' && !snapped.has(`hook:${s.hook}`)) { snapped.add(`hook:${s.hook}`); await snap(win, 'hook-dashboard') }
    // --tour: once the first notes are read, look round the club like a new GM would.
    if (TOUR && !snapped.has('tour') && !s.mentor && s.screen === 'Home') {
      snapped.add('tour')
      for (const item of ['Inbox', 'Tactics', 'Roster', 'Transfers']) {
        await win.click(`.sidebar-item:has-text("${item}")`, { timeout: 5000 }).catch(() => {})
        await win.waitForTimeout(3600)
        const v = await look(win)
        timeline.push({ step, at: mins(), action: `tour: ${item}${v.hint ? ` (hint: ${v.hintText})` : ''}`, shot: await snap(win, `tour-${item}-${v.hint ?? ''}`), ...v })
      }
      await win.click('.sidebar-item:has-text("Home")', { timeout: 5000 }).catch(() => {})
      await win.waitForTimeout(1200)
      continue
    }
    const did = await advance(win)
    timeline.push({ step, at: mins(), action: did ?? 'NOTHING TO PRESS', shot, ...s })
    if (!did) { stall++; if (stall > 3) break } else stall = 0
    stall = key === prevKey ? stall + 1 : stall
    if (stall > 8) { console.log('  stalled'); break }
    prevKey = key
    await win.waitForTimeout(1300)
  }
} catch (e) {
  console.error('FAILED', e?.message?.split('\n')[0])
  code = 1
} finally {
  writeFileSync(join(OUT, 'timeline.json'), JSON.stringify(timeline, null, 1))
  console.log(`  timeline ${join(OUT, 'timeline.json')} (${timeline.length} steps, ${mins()} min)`)
  await app.close().catch(() => {})
  const after = fingerprint()
  const same = JSON.stringify(before) === JSON.stringify(after)
  console.log(same ? '  real saves untouched' : '  REAL SAVES CHANGED')
  if (!same) code = 3
}
process.exit(code)
