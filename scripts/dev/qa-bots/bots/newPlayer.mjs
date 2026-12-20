/**
 * NEW PLAYER bot — starts a career from the title screen and plays a full year
 * using only what is on screen: Continue through every gate (picking the
 * captain and drafting by hand), a tour of every screen and tab each time the
 * season enters a new period, and the main GM actions when they come up:
 * set lines, re-sign a player, sign a free agent, make a trade offer, draft,
 * read the inbox, open player profiles, look at Settings.
 */
import { playYear } from '../lib/year.mjs'
import { viewFingerprint, modalState } from '../lib/detect.mjs'
import { tour, openProfiles, rng } from './common.mjs'

export async function runNewPlayer(d, { seed, clubIndex, budgetMs, days }) {
  const r = rng(seed ^ 0x51ed)
  const career = await d.startCareer({ seed, clubIndex })
  const done = new Set()
  const meta = { club: career.club }

  /** Try an action; failures become a low "could not do X" issue with a screenshot. */
  async function act(name, fn) {
    d.log.step(`ACTION: ${name}`)
    let ok = false
    try { ok = await fn() } catch (e) { d.log.step(`ACTION ${name} threw: ${String(e.message ?? e).split('\n')[0]}`) }
    await d.collect(d.screen)
    if (!ok) {
      await d.log.add({ kind: 'action-failed', severity: 'low', screen: d.screen, phase: d.phase, title: `New player could not finish: ${name}`, key: name, detail: 'the controls a player would use for this were not found or did not respond', win: d.win })
    }
    return ok
  }

  /** Click a button by visible text inside the main pane; true if something changed. */
  async function press(text, { scope = '.shell-main', exact = false } = {}) {
    const loc = d.win.locator(`${scope} button`).filter({ hasText: exact ? new RegExp(`^\\s*${text}\\s*$`) : text })
    const n = await loc.count().catch(() => 0)
    for (let i = 0; i < n; i++) {
      const el = loc.nth(i)
      if (!(await el.isVisible().catch(() => false)) || !(await el.isEnabled().catch(() => false))) continue
      const before = await viewFingerprint(d.win, { markup: true })
      try { await el.click({ timeout: 2500 }) } catch { continue }
      d.log.counters.controlsClicked++
      await d.settle(6000)
      d.log.step(`Click "${text}"`)
      const after = await viewFingerprint(d.win, { markup: true })
      if (after === before) {
        await d.log.add({ kind: 'dead-control', severity: 'medium', screen: d.screen, phase: d.phase, title: `Button "${text}" did nothing`, key: `press ${text}`, win: d.win })
        return false
      }
      return true
    }
    return false
  }

  async function negotiate() {
    // On the negotiation screen: table whatever the builder pre-seeded.
    await d.settle(4000)
    d.screen = 'Negotiation'
    await d.check('Negotiation')
    const ok = await press('Table the offer')
    if (ok) {
      await d.check('Negotiation (after an offer)')
      const m = await modalState(d.win)
      if (m.open) await d.answerModal('first')
    }
    return ok
  }

  async function setLines() {
    if (!(await d.visit('Tactics')).ok) return false
    const asked = await press('Ask the coach to set lines')
    // Then move one man by hand: drag a slotted player onto another slot.
    const drag = d.win.locator('.shell-main [draggable="true"]')
    const n = await drag.count().catch(() => 0)
    let moved = false
    if (n >= 4) {
      const before = await viewFingerprint(d.win, { markup: true })
      try {
        await drag.nth(0).dragTo(drag.nth(3), { timeout: 4000 })
        await d.settle(4000)
        moved = (await viewFingerprint(d.win, { markup: true })) !== before
        d.log.step('Tactics → drag a player from slot 1 onto slot 4')
      } catch { /* not draggable this way */ }
      if (!moved) await d.log.add({ kind: 'dead-control', severity: 'low', screen: 'Tactics', phase: d.phase, title: 'Dragging a player between line slots changed nothing', key: 'drag-lines', detail: `${n} draggable items`, win: d.win })
    }
    await d.check('Tactics (lines set)')
    return asked || moved
  }

  async function reSign() {
    // The offseason desk lists who is up; "Sit down →" opens talks.
    if (!(await d.visit('Offseason')).ok) return false
    if (await press('Sit down')) return negotiate()
    // Nothing to re-sign is a fine outcome, not a failure.
    if (await d.win.locator('.shell-main :text("No expiring contracts")').count().catch(() => 0)) { d.log.step('Offseason desk: no expiring contracts to re-sign'); return true }
    // fallback: the player's own action menu
    return false
  }

  async function signFreeAgent() {
    if (!(await d.visit('Free Agents')).ok) return false
    for (const t of ['Offer his ask', 'Table offer (his ask)']) {
      if (await press(t)) { await d.check('Free Agents (offer tabled)'); const m = await modalState(d.win); if (m.open) await d.answerModal('first'); return true }
    }
    for (const t of ['Talks', 'Open talks']) if (await press(t)) return negotiate()
    return false
  }

  async function tradeOffer() {
    if (!(await d.visit('Transfers')).ok) return false
    if (!(await press('Build a Trade'))) return false
    d.screen = 'Transfers › Build a Trade'
    // partner: the custom dropdown (button.select), pick the 2nd+ option
    const sel = d.win.locator('.shell-main button.select').first()
    if (await sel.count()) {
      try {
        await sel.click({ timeout: 2500 })
        await d.win.waitForTimeout(300)
        const opts = d.win.locator('.shell-main [role="listbox"] button, .shell-main [role="option"]')
        const k = await opts.count()
        if (k) { await opts.nth(1 + Math.floor(r() * Math.max(1, k - 1))).click({ timeout: 2500 }); d.log.step('Build a Trade → pick a partner club') }
        else {
          // TradesScreen's own popup: buttons inside the open list after the select
          const pop = d.win.locator('.shell-main button.select ~ div button')
          const kk = await pop.count()
          if (kk) { await pop.nth(Math.floor(r() * kk)).click({ timeout: 2500 }); d.log.step('Build a Trade → pick a partner club') }
        }
      } catch { /* dropdown did not open */ }
    }
    await d.settle(5000)
    // assets: full-width row buttons in the two columns
    const n = await d.win.evaluate(() => {
      let k = 0
      for (const b of document.querySelectorAll('.shell-main button[type="button"]')) {
        const st = b.getAttribute('style') || ''
        if (/width: 100%/.test(st) && /space-between/.test(st) && !b.disabled && !b.hasAttribute('aria-expanded')) { b.setAttribute('data-qa-asset', String(k++)) }
      }
      return k
    }).catch(() => 0)
    if (n >= 2) {
      for (const k of [0, Math.floor(n / 2) + Math.floor(r() * Math.max(1, n / 2 - 1))]) {
        await d.win.locator(`[data-qa-asset="${k}"]`).click({ timeout: 2500 }).catch(() => {})
        await d.win.waitForTimeout(400)
      }
      d.log.step('Build a Trade → add one asset from each side')
    }
    await d.check('Transfers › Build a Trade (deal built)')
    return press('Send official offer')
  }

  async function readInbox() {
    if (!(await d.visit('Inbox')).ok) return false
    // Mail rows are grid buttons (InboxScreen renderRow): thumbnail column + text.
    const rows = d.win.locator('.shell-main button[type="button"][style*="grid-template-columns: 44px"]')
    const item = (await rows.count().catch(() => 0)) > 1 ? rows.nth(1) : rows.first()
    if (!(await item.count())) return false
    const before = await viewFingerprint(d.win, { markup: true })
    await item.click({ timeout: 2500 }).catch(() => {})
    await d.settle(4000)
    d.log.step('Inbox → open the newest mail')
    await d.check('Inbox (mail open)')
    return (await viewFingerprint(d.win, { markup: true })) !== before
  }

  async function settings() {
    try {
      await d.win.click('button[aria-label="Settings"]', { timeout: 3000 })
      await d.settle(4000)
      d.screen = 'Settings'
      d.log.step('Topbar → Settings')
      await d.collect('Settings')
      await d.check('Settings')
      return true
    } catch { return false }
  }

  // ── first look: everything, both sizes, like a new player poking around ──
  await tour(d, { large: true })
  await act('open player profiles', () => openProfiles(d, 3, r).then((n) => n > 0))
  await act('read the inbox', readInbox)
  await act('open Settings', settings)
  await d.goHome()

  const res = await playYear(d, {
    budgetMs,
    days,
    gateStyle: 'self',
    onPeriod: async (period) => {
      if (period.startsWith('draft & re-sign') && done.size === 0) return // just toured
      await tour(d, {})
      if (/preseason|training camp/.test(period) && !done.has('lines')) { done.add('lines'); await act('set the lines (coach, then a drag)', setLines) }
      if (/early season|mid season/.test(period) && !done.has('trade')) { done.add('trade'); await act('make a trade offer', tradeOffer) }
      if (/trade deadline/.test(period) && !done.has('trade2')) { done.add('trade2'); await act('make a deadline trade offer', tradeOffer) }
      await act('open player profiles', () => openProfiles(d, 1, r).then((n) => n > 0))
      await d.goHome()
    },
    onAdvance: async (n, top) => {
      const label = top.cont || ''
      if (/re-signing window/i.test(label) && !done.has(`resign${top.season}`)) {
        done.add(`resign${top.season}`)
        await act('re-sign a player', reSign)
        await d.goHome()
      }
      if (/free agency day [2-6]/i.test(label) && !done.has(`fa${top.season}`)) {
        done.add(`fa${top.season}`)
        await act('sign a free agent', signFreeAgent)
        await d.goHome()
      }
      if (n % 15 === 0) {
        // wander: two random screens and the inbox
        const labels = await d.sidebarLabels()
        for (let i = 0; i < 2 && labels.length; i++) await d.visit(labels[Math.floor(r() * labels.length)])
        await readInbox()
        await d.goHome()
      }
    },
  })
  if (![...d.log.trail].some((s) => /Draft him|drafted a prospect/.test(s)) && /completed/.test(res.status)) {
    await d.log.add({ kind: 'action-failed', severity: 'low', screen: 'Draft', phase: d.phase, title: 'New player never got to draft a prospect by hand during the year', key: 'no-draft', win: d.win })
  }
  return { ...meta, ...res }
}
