/**
 * QA bots — driving the real app like a person: the title screen, a new career,
 * Continue through every gate, the sidebar, tabs, and the checks run on each
 * screen. Shared by every bot.
 */
import { scanScreen, modalState, readTopbar, viewFingerprint } from './detect.mjs'

/**
 * Buttons that move the game on, most specific first (see ui-snapshot.mjs for
 * why order matters: gate RESOLVERS before buttons that merely navigate; the
 * processing overlay's own aria-labelled buttons before the topbar Continue,
 * which sits under its backdrop).
 */
export const ADVANCE_SELECTORS = [
  'button[aria-label="Play the game"]',
  'button[aria-label="Continue to the next day"]',
  'button:has-text("Break camp")',
  'button:has-text("To opening night")',
  'button:has-text("opening night")',
  'button:has-text("set the roster")',
  'button:has-text("Send the AGM")',
  'button:has-text("Run the scrimmage")',
  'button:has-text("Hear the final reads")',
  'button:has-text("Send the staff")',
  'button:has-text("Delegate")',
  'button:has-text("Advance to Day")',
  '.topnav-actions .btn-hero',
  'button:has-text("Continue")',
  'button:has-text("Sim day")',
  'button:has-text("Proceed")',
  'button:has-text("Skip")',
  'button:has-text("Dismiss")',
]

/** Labels the bots never press outside an explicit, owned action. */
export const NEVER_PRESS = /delete|quit|new career|load career|^load$|overwrite|resign (as|from)|leave the club|fire |exit to|main menu|back to title|reset|wipe|uninstall|open .*folder|reveal/i

/** Labels that advance the calendar — the timeline owns these, not the clicker. */
export const ADVANCES = /continue|sim day|sim to|\+7d|to game|to next|advance|play the game|break camp|opening night|skip ahead|simulate|watch|start the season|proceed|next day|end the day/i

/** Ways out of a modal that change nothing. */
const CLOSERS = ['button[aria-label="Close"]', 'button.modal-close', 'button:has-text("Close")', 'button:has-text("Cancel")', 'button:has-text("Not now")', 'button:has-text("Later")', 'button:has-text("Done")', 'button.wr-close', 'button[aria-label="Close Season Wrapped"]', '.ue-root button:text-is("Back")']

export function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
}

export class Driver {
  /**
   * @param session AppSession
   * @param log IssueLog
   * @param opts { slowMs, say }
   */
  constructor(session, log, opts = {}) {
    this.s = session
    this.log = log
    this.slowMs = opts.slowMs ?? 2500
    this.say = opts.say ?? ((m) => console.log(m))
    this.screen = 'title'
    this.phase = ''
    this.lastTop = null
  }

  get win() { return this.s.win }

  /** Attach drained events to the current step; turn errors into issues. */
  async collect(where = this.screen) {
    const events = await this.s.drain()
    this.log.noteEvents(events)
    const excerpt = events.filter((e) => e.type !== 'long-task').map((e) => `[${e.type}] ${e.text}`).slice(-10)
    for (const e of events) {
      const first = e.text.split('\n')[0]
      if (e.type === 'pageerror' || e.type === 'unhandled-rejection') {
        await this.log.add({ kind: 'uncaught-error', severity: 'high', screen: where, phase: this.phase, title: `Uncaught error: ${first.slice(0, 140)}`, key: first.replace(/at .*/, ''), detail: e.text.slice(0, 1200), win: this.win, console: excerpt })
      } else if (e.type === 'console-error') {
        await this.log.add({ kind: 'console-error', severity: 'medium', screen: where, phase: this.phase, title: `Console error: ${first.slice(0, 140)}`, key: first, detail: e.text.slice(0, 1200), win: this.win, console: excerpt })
      } else if (e.type === 'worker-error') {
        await this.log.add({ kind: 'worker-error', severity: 'critical', screen: where, phase: this.phase, title: `Worker error: ${first.slice(0, 140)}`, key: first, detail: e.text, win: this.win, console: excerpt })
      } else if (e.type === 'worker-reply-error') {
        const sev = /timeout|disposed|not implemented|cannot read|undefined|is not a function|TypeError|RangeError/i.test(e.text) ? 'high' : 'low'
        await this.log.add({ kind: 'worker-reply-error', severity: sev, screen: where, phase: this.phase, title: `Worker answered with an error: ${first.slice(0, 140)}`, key: first, detail: e.text, win: this.win, console: excerpt })
      } else if (e.type === 'crash' || e.type === 'main-error' || e.type === 'app-closed') {
        await this.log.add({ kind: 'crash', severity: 'critical', screen: where, phase: this.phase, title: `Crash: ${first.slice(0, 140)}`, key: e.type + first.slice(0, 40), detail: e.text, win: this.win, console: excerpt })
      }
    }
    const longs = events.filter((e) => e.type === 'long-task').map((e) => Number(e.text.replace('ms', '')))
    return { events, longs, excerpt }
  }

  /** Run the DOM checks on what is showing and log anything wrong. */
  async check(where = this.screen, { size = `${this.s.width}x${this.s.height}`, layout = true } = {}) {
    this.log.counters.scans++
    // With a dialog/overlay up, judge the dialog — the page behind it is not
    // what the player is looking at (and is checked on its own visit).
    const m = await modalState(this.win)
    const r = await scanScreen(this.win, { scope: m.open ? '[data-qa-modal]' : 'body' })
    if (r.error) return r
    const sc = `${where}`
    const ph = this.phase
    for (const t of r.tells) {
      await this.log.add({ kind: 'bad-text', severity: t.tell === 'null word' ? 'low' : 'high', screen: sc, phase: ph, title: `"${t.tell}" in visible text`, key: `${t.tell} ${t.where}`, detail: `${t.text}  —  ${t.where}`, win: this.win })
    }
    for (const b of r.boundary) await this.log.add({ kind: 'crash', severity: 'critical', screen: sc, phase: ph, title: 'Error boundary / crash text on screen', key: b.slice(0, 60), detail: b, win: this.win })
    for (const n of r.notices) await this.log.add({ kind: 'warning-notice', severity: 'medium', screen: sc, phase: ph, title: `Warning notice shown: ${n.text.slice(0, 100)}`, key: n.text.slice(0, 60), detail: `${n.text} — ${n.where}`, win: this.win })
    if (r.mainPresent && r.mainTextLen >= 0 && r.mainTextLen < 25 && !r.loading) {
      await this.log.add({ kind: 'empty-screen', severity: 'high', screen: sc, phase: ph, title: 'Screen is (nearly) empty', key: 'empty', detail: `main pane text length ${r.mainTextLen}`, win: this.win })
    }
    for (const p of r.emptyPanels) await this.log.add({ kind: 'empty-card', severity: 'medium', screen: sc, phase: ph, title: `Empty card${p.title ? ` "${p.title}"` : ''}`, key: `${p.title} ${p.where}`, detail: `${p.where} (${p.size})`, win: this.win })
    if (layout) {
      for (const c of r.clipped) await this.log.add({ kind: 'clipped-text', severity: 'medium', screen: sc, phase: ph, title: `Clipped text at ${size}: "${c.text.slice(0, 50)}"`, key: `${size} ${c.where}`, detail: `${c.where} needs ${c.need}px, has ${c.have}px (${c.axis})`, win: this.win })
      for (const o of r.offscreen) await this.log.add({ kind: 'offscreen', severity: o.kind === 'control' ? 'high' : 'medium', screen: sc, phase: ph, title: `${o.kind === 'control' ? 'Control' : 'Text'} outside the window at ${size}: "${o.text.slice(0, 40)}"`, key: `${size} ${o.kind} ${o.where}`, detail: `${o.where} right=${o.right} bottom=${o.bottom ?? ''} (window ${r.w}x${r.h})`, win: this.win })
      if (r.pageOverflowX > 4) await this.log.add({ kind: 'offscreen', severity: 'medium', screen: sc, phase: ph, title: `Page scrolls sideways at ${size}`, key: `${size} page-overflow`, detail: `document is ${r.pageOverflowX}px wider than the window`, win: this.win })
      for (const o of r.overlaps) await this.log.add({ kind: 'overlap', severity: 'medium', screen: sc, phase: ph, title: `Overlapping text at ${size}: "${o.a.slice(0, 30)}" / "${o.b.slice(0, 30)}"`, key: `${size} ${o.whereA} ${o.whereB}`, detail: `${o.whereA}  ×  ${o.whereB} (${o.pct}% of the smaller box)`, win: this.win })
      if (r.ellipsis.length >= 12) await this.log.add({ kind: 'truncation', severity: 'low', screen: sc, phase: ph, title: `${r.ellipsis.length}+ labels cut with an ellipsis at ${size}`, key: `${size} ellipsis`, detail: r.ellipsis.slice(0, 6).map((e) => `"${e.text.slice(0, 40)}" ${e.where}`).join('\n'), win: this.win })
    }
    return r
  }

  /** Wait until the view stops changing (and no "Loading…"), up to `max` ms. */
  async settle(max = 8000) {
    const t0 = Date.now()
    let last = await viewFingerprint(this.win)
    let stable = 0
    while (Date.now() - t0 < max) {
      await this.win.waitForTimeout(150)
      const fp = await viewFingerprint(this.win)
      const loading = await this.win.locator('.notice-info:has-text("Loading")').count().catch(() => 0)
      if (fp === last && !loading) { if (++stable >= 2) break } else stable = 0
      last = fp
    }
    return Date.now() - t0
  }

  async top() {
    const t = await readTopbar(this.win)
    if (t.phase) this.phase = t.phase
    this.lastTop = t
    return t
  }

  // ── title → career ─────────────────────────────────────────────────────────
  async startCareer({ seed, clubIndex = 0, world = 'fictional' }) {
    const win = this.win
    this.screen = 'title'
    await win.waitForSelector('.title-menu', { timeout: 60000 })
    await this.collect('title')
    await this.check('title')
    this.log.step('Title screen → New career')
    await win.click('.title-item:has-text("New career")')
    await win.waitForSelector('.setup-seed-row, .nc-cta', { timeout: 20000 })
    this.screen = 'new-career'
    await this.settle(2000)
    await this.check('new-career')
    // The installed roster mod, when asked for: the first database that is not the fictional one.
    if (world === 'mod') await win.locator('.nc-db').nth(1).click({ timeout: 8000 })
    try {
      await win.click('.setup-seed-toggle', { timeout: 4000 })
      await win.fill('.setup-seed-row input', String(seed), { timeout: 4000 })
      this.log.step(`New career → world seed ${seed}`)
    } catch {
      this.log.step('New career → (could not pin the seed)')
    }
    this.log.step('Build the world')
    const t0 = Date.now()
    await win.click('.nc-cta', { timeout: 8000 })
    await win.waitForSelector('.club-card', { timeout: 180000 })
    const buildMs = Date.now() - t0
    this.screen = 'club-picker'
    await this.settle(2000)
    await this.collect('club-picker')
    await this.check('club-picker')
    const n = await win.locator('.club-card').count()
    const k = ((clubIndex % n) + n) % n
    // (his name before the click: the click goes on to the contract page. The waits are long because the PC is busy at night.)
    const clubName = await win.locator('.club-card').nth(k).innerText().then((t) => t.split('\n')[0].trim()).catch(() => `#${k}`)
    await win.locator('.club-card').nth(k).click({ timeout: 60000 })
    await win.waitForTimeout(400)
    this.log.step(`Club picker → club #${k} (${clubName}) → Sign`)
    await this.check('club-picker (club chosen)')
    const t1 = Date.now()
    await win.click('.brief-cta', { timeout: 60000 })
    // Picking a club sims the year-zero season in the worker.
    await win.waitForSelector('.topnav', { timeout: 600000 })
    const signMs = Date.now() - t1
    this.screen = 'shell'
    await this.settle(4000)
    await this.collect('first load')
    const t = await this.top()
    this.log.context = [`World seed ${seed}`, `Club #${k}: ${t.club || clubName}`]
    this.log.step(`Shell loaded: ${t.date} · ${t.phase} · ${t.season}`)
    return { clubIndex: k, club: t.club || clubName, buildMs, signMs, clubCount: n }
  }

  // ── advancing ──────────────────────────────────────────────────────────────
  /** Close any modal without choosing anything. Returns true if one closed. */
  async closeModal() {
    for (const sel of CLOSERS) {
      const loc = this.win.locator(sel)
      const n = await loc.count().catch(() => 0)
      for (let i = n - 1; i >= 0; i--) {
        const el = loc.nth(i)
        if (!(await el.isVisible().catch(() => false)) || !(await el.isEnabled().catch(() => false))) continue
        try { await el.click({ timeout: 1200 }); await this.win.waitForTimeout(200); return true } catch { /* covered */ }
      }
    }
    await this.win.keyboard.press('Escape').catch(() => {})
    await this.win.waitForTimeout(150)
    return false
  }

  /**
   * Answer whatever modal/gate is up the way a new player would: the primary
   * option if one is marked, else the first sensible choice. Returns the label
   * pressed, or null.
   */
  async answerModal(policy = 'first', style = 'delegate') {
    const m = await modalState(this.win)
    if (!m.open) return null
    // a live game: pausing it is no answer, going back to the hub is
    if (/match-fullbleed/.test(m.cls)) {
      const out = m.buttons.find((b) => /^(leave game|back to the hub)$/i.test(b))
      if (out && (await this.clickFirst(`button:has-text("${out}")`, { timeout: 4000 }))) return out
    }
    const scope = this.win.locator(m.sel).first()
    const labels = m.buttons.filter((b) => b && !NEVER_PRESS.test(b) && !/^(×|close|back|previous card)$/i.test(b))
    // aria-labelled overlay advance buttons are handled by advance(); here we answer choices.
    const prefer = [...(style === 'self' ? [/pick the c myself/i, /fix it myself/i] : []), /let the coach/i, /let the agm/i, /let the head scout/i, /let the staff/i, /use the staff/i, /sign the emergency/i, /go to july/i, /^accept/i, /agree/i, /^yes/i, /^ok$/i, /got it/i, /^continue/i, /delegate/i, /let .* handle/i, /send the/i]
    let pick = null
    if (policy === 'first') {
      for (const rx of prefer) { pick = labels.find((l) => rx.test(l)); if (pick) break }
      pick ??= labels[0]
    } else {
      pick = labels[Math.floor(Math.random() * labels.length)]
    }
    if (!pick) return null
    const btn = scope.locator('button', { hasText: pick.slice(0, 40) }).first()
    try {
      if (await btn.count()) { await btn.click({ timeout: 1500 }); return pick }
      await this.win.locator(`button[aria-label="${pick.replace(/"/g, '\\"')}"]`).first().click({ timeout: 1500 })
      return pick
    } catch { return null }
  }

  /** Click the first visible, enabled match of `sel` (last-first optional). */
  async clickFirst(sel, { timeout = 1500, last = false } = {}) {
    const loc = this.win.locator(sel)
    const n = Math.min(await loc.count().catch(() => 0), 40)
    const order = [...Array(n).keys()]
    if (last) order.reverse()
    for (const i of order) {
      const el = loc.nth(i)
      if (!(await el.isVisible().catch(() => false)) || !(await el.isEnabled().catch(() => false))) continue
      try { await el.click({ timeout }); return true } catch { /* covered */ }
    }
    return false
  }

  /**
   * HARD GATES (engine/career/beatGates.ts routeContinue): the engine cannot sim
   * past them, so the fix is on a screen. A person reads the Continue label /
   * toast and does the thing; so does the bot. `style` 'self' does it by hand
   * (new-player bot), 'delegate' takes the one-click staff route.
   * Returns a label for the breadcrumb, or null when no gate applied.
   */
  async resolveGate(style = 'self') {
    const t = this.lastTop ?? (await this.top())
    const label = t.cont || ''
    const onScreen = async (txt) => (await this.win.locator(`.shell-main :text("${txt}")`).count().catch(() => 0)) > 0
    if (/captain/i.test(label)) {
      if (style === 'self' && (await onScreen('Leadership Group'))) {
        if (await this.clickFirst('.shell-main button.btn-xs:text-is("C")')) return 'named a captain (clicked C)'
      }
      if (await this.clickFirst('button:has-text("Let the coach name him")')) return 'let the coach name the captain'
    }
    // The board's offer to the GM must be answered before the draft (his GM Career page opens and a toast says so).
    if ((await onScreen('offer to you')) && (await this.clickFirst('.shell-main button:text-is("Sign it")'))) {
      await this.settle(1500)
      await this.answerModal('first')
      return 'signed the board\'s offer'
    }
    // A rival's counter waits on the trade desk: turn it down there, as the toast says.
    if (/counter-offer/i.test(label) && (await this.clickFirst('.shell-main button:text-is("Decline")'))) {
      await this.settle(1500)
      await this.answerModal('first')
      return 'declined the counter-offer'
    }
    if (await onScreen('Make your pick') || /draft/i.test(label)) {
      if (style === 'self' && (await onScreen('Sim to my pick') || await onScreen('Draft him'))) {
        // A GM makes his own first pick: sim to it, then take the advisor's man
        // (or the top of Best available), then let the rest of the draft sim.
        if (await this.clickFirst('.shell-main button:has-text("Sim to my pick")')) { await this.settle(8000); await this.waitIdle() }
        let took = (await this.clickFirst('.shell-main button:has-text("Draft him")')) ||
          (await this.clickFirst('.shell-main button:text-is("Draft")'))
        if (!took && (await this.clickFirst('.shell-main button:has-text("Best available")'))) {
          await this.settle(3000)
          took = await this.clickFirst('.shell-main button:text-is("Draft")')
        }
        if (took) {
          await this.settle(4000)
          await this.answerModal('first') // a confirm may follow
          this.log.step('Draft: sim to my pick → Draft him')
          return 'drafted a prospect (Draft him)'
        }
      }
      if (await this.clickFirst('.shell-main button:has-text("Sim entire draft")')) {
        await this.win.waitForTimeout(800)
        await this.answerModal('first')
        return 'simmed the rest of the draft'
      }
    }
    return null
  }

  /** One press of whichever advance button is present. Returns its label or null. */
  async pressAdvance() {
    for (const sel of ADVANCE_SELECTORS) {
      const loc = this.win.locator(sel)
      const count = Math.min(await loc.count().catch(() => 0), 3)
      for (let k = count - 1; k >= 0; k--) {
        const el = loc.nth(k)
        try {
          if (!(await el.isVisible().catch(() => false))) continue
          if (!(await el.isEnabled().catch(() => false))) continue
          const label = ((await el.getAttribute('aria-label')) || (await el.textContent()) || sel).replace(/\s+/g, ' ').trim().slice(0, 60)
          await el.click({ timeout: 1500 })
          return label
        } catch { /* covered/detached */ }
      }
    }
    return null
  }

  /** Wait while the app is busy (Continue shows "…"). */
  async waitIdle(max = 120000) {
    const t0 = Date.now()
    while (Date.now() - t0 < max) {
      const busy = await this.win.evaluate(() => {
        const b = document.querySelector('.topnav-actions .btn-hero')
        return !!b && (b.disabled || (b.textContent || '').trim() === '…')
      }).catch(() => false)
      if (!busy) return Date.now() - t0
      await this.win.waitForTimeout(200)
    }
    return Date.now() - t0
  }

  /**
   * Move the game forward one step. Tries the advance buttons, then answers or
   * closes modals, then escape hatches (Home, Escape). If the date does not move
   * after all of that for `patience` rounds, that is a DEAD END.
   * Returns { moved, label, top, stuck }.
   */
  async advance({ answer = 'first', patience = 6, gateStyle = 'self' } = {}) {
    const before = await this.top()
    const fp0 = await viewFingerprint(this.win)
    let label = null
    for (let round = 0; round < patience; round++) {
      // Let entry animations finish: an overlay fading in is not yet clickable,
      // and deciding too early made the bot close the match-day frame it needed.
      await this.settle(round === 0 ? 1200 : 2500)
      // A dialog that is not the match-day/processing overlay (a press
      // conference, a phone call, a choice) covers the topbar: answer it first.
      label = null
      const m = await modalState(this.win)
      if (m.open && !m.buttons.some((b) => /^(Play the game|Continue to the next day)$/.test(b))) {
        const a = await this.answerModal(answer, gateStyle)
        if (a) { label = `answered "${a}"`; await this.settle(2000) }
      }
      // After a press bounced (round ≥ 1), try the hard-gate fixes first.
      // Known hard gates (captain, draft) are fixed on their screen straight away.
      if (!label && (round >= 1 || /captain|draft/i.test(before.cont))) label = await this.resolveGate(gateStyle)
      if (label) { await this.win.waitForTimeout(500); await this.waitIdle() }
      label ??= await this.pressAdvance()
      if (!label) {
        const a = await this.answerModal(answer, gateStyle)
        if (a) label = `answered "${a}"`
      }
      if (!label) {
        // escape hatches a person would try
        if (round === 1) { await this.closeModal(); label = 'closed a modal' }
        else if (round === 2) { await this.goHome(); label = 'went Home' }
        else await this.win.keyboard.press('Escape').catch(() => {})
      }
      await this.win.waitForTimeout(250)
      await this.waitIdle()
      const after = await this.top()
      const fp1 = await viewFingerprint(this.win)
      if (after.date !== before.date || after.phase !== before.phase) {
        this.log.counters.advances++
        return { moved: true, label, top: after, stuck: false }
      }
      if (fp1 !== fp0 && label) return { moved: false, label, top: after, stuck: false } // something happened (gate opened/answered)
    }
    return { moved: false, label, top: await this.top(), stuck: true }
  }

  async goHome() {
    try {
      await this.win.locator('nav.sidebar button.sidebar-item').first().click({ timeout: 2000 })
      await this.win.waitForTimeout(300)
      this.screen = 'Home'
    } catch { /* sidebar covered */ }
  }

  // ── navigation ─────────────────────────────────────────────────────────────
  async sidebarLabels() {
    return this.win
      .$$eval('nav.sidebar button.sidebar-item', (els) => els.map((el) => (el.querySelector('.sidebar-label')?.textContent || el.getAttribute('title') || '').trim()))
      .catch(() => [])
  }

  /** Open a sidebar destination by label; time it; return { ok, ms }. */
  async visit(label, { checkIt = true } = {}) {
    const items = this.win.locator('nav.sidebar button.sidebar-item', { has: this.win.locator('.sidebar-label', { hasText: label }) })
    const n = await items.count().catch(() => 0)
    if (!n) return { ok: false, ms: 0, why: 'not in sidebar' }
    await this.closeModalIfAny()
    await this.collect(this.screen) // pin earlier events/long tasks to where they happened
    const t0 = Date.now()
    let clicked = false
    let err = null
    for (let k = 0; k < 2 && !clicked; k++) {
      try { await items.first().click({ timeout: 10000 }); clicked = true } catch (e) { err = e; await this.closeModalIfAny() }
    }
    if (!clicked) {
      const e = err
      await this.log.add({ kind: 'dead-control', severity: 'high', screen: label, phase: this.phase, title: `Sidebar item "${label}" cannot be clicked`, key: 'sidebar', detail: String(e.message ?? e).split('\n')[0], win: this.win })
      return { ok: false, ms: 0 }
    }
    this.screen = label
    this.log.counters.screensVisited++
    const ms = await this.settle(15000)
    this.log.step(`Sidebar → ${label}`)
    const { longs } = await this.collect(label)
    if (ms > this.slowMs) await this.log.add({ kind: 'slow-screen', severity: ms > 3 * this.slowMs ? 'high' : 'medium', screen: label, phase: this.phase, title: `Slow to render: ${label} took ${(ms / 1000).toFixed(1)}s`, key: 'slow', detail: `settled after ${ms}ms; long tasks: ${longs.join(', ') || 'none'}`, win: this.win })
    const worst = Math.max(0, ...longs)
    if (worst >= 1500) await this.log.add({ kind: 'long-task', severity: worst > 5000 ? 'high' : 'medium', screen: label, phase: this.phase, title: `Main thread blocked ${(worst / 1000).toFixed(1)}s opening ${label}`, key: 'longtask', detail: `long tasks: ${longs.join(', ')}ms`, win: this.win })
    if (checkIt) await this.check(label)
    return { ok: true, ms }
  }

  /** Clear whatever modal is up (press conference, phone call, dialog): close it
   *  if it can be closed, else answer it the way a player would. */
  async closeModalIfAny() {
    for (let i = 0; i < 4; i++) {
      const m = await modalState(this.win)
      if (!m.open) return
      await this.closeModal()
      await this.win.waitForTimeout(250)
      const still = await modalState(this.win)
      if (still.open && still.text === m.text) {
        const a = await this.answerModal('first')
        if (a) this.log.step(`Answered a dialog that could not be closed: "${a}"`)
        await this.settle(2000)
      }
    }
  }

  /** Tabs and sub-tabs on the current screen (label list). */
  async tabLabels() {
    return this.win
      .$$eval('.shell-main nav.subtabbar > button.subtab, .shell-main .tabs > button.tab, nav.subtabbar > button.subtab', (els) => {
        const out = []
        for (const el of els) {
          const t = (el.textContent || '').replace(/\s+/g, ' ').trim()
          if (t && !out.includes(t) && !el.disabled) out.push(t)
        }
        return out
      })
      .catch(() => [])
  }

  async clickTab(label) {
    const loc = this.win.locator('nav.subtabbar > button.subtab, .shell-main .tabs > button.tab').filter({ hasText: label }).first()
    const t0 = Date.now()
    await this.collect(this.screen)
    const before = await viewFingerprint(this.win, { markup: true })
    try { await loc.click({ timeout: 2500 }) } catch { return { ok: false } }
    const ms = await this.settle(12000)
    const after = await viewFingerprint(this.win, { markup: true })
    const where = `${this.screen.split(' › ')[0]} › ${label}`
    this.log.counters.screensVisited++
    this.log.step(`Tab → ${where}`)
    const { longs } = await this.collect(where)
    if (ms > this.slowMs) await this.log.add({ kind: 'slow-screen', severity: ms > 3 * this.slowMs ? 'high' : 'medium', screen: where, phase: this.phase, title: `Slow to render: ${where} took ${(ms / 1000).toFixed(1)}s`, key: 'slow', detail: `settled after ${ms}ms; long tasks: ${longs.join(', ') || 'none'}`, win: this.win })
    return { ok: true, ms: Date.now() - t0, changed: before !== after, where }
  }
}
