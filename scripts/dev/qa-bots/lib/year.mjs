/**
 * QA bots — walking the calendar. `playYear` presses Continue (through every
 * gate) until a full year has passed or the time budget runs out, calls the
 * bot's hooks when the season enters a new period, and reports dead ends,
 * slow days and anything that breaks on the way.
 */
import { modalState } from './detect.mjs'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "22 Jun 2026" → Date (UTC) or null. */
export function parseDate(s) {
  const m = String(s ?? '').match(/(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4})/)
  if (!m) return null
  return new Date(Date.UTC(Number(m[3]), MONTHS.indexOf(m[2]), Number(m[1])))
}

/** Which part of the hockey year a topbar date/phase is in. */
export function yearPeriod(top) {
  const d = parseDate(top.date)
  if (!d) return 'unknown'
  const m = d.getUTCMonth()
  const y = d.getUTCFullYear()
  if (/playoff/i.test(top.phase)) return `playoffs ${y}`
  if (/offseason/i.test(top.phase)) {
    if (m === 5) return `draft & re-sign window ${y}` // June: awards, lottery, draft, re-signing
    if (m === 6 || m === 7) return `free agency summer ${y}`
    if (m >= 8) return `preseason ${y}`
    return `offseason ${y}`
  }
  if (m === 8) return `training camp ${y}`
  if (m === 9 || m === 10) return `early season ${y}`
  if (m === 11 || m === 0) return `mid season ${y}`
  if (m === 1 || m === 2) return `trade deadline stretch ${y}`
  if (m === 3) return `season's end ${y}`
  return `late season ${MONTHS[m]} ${y}`
}

/**
 * @param d       Driver
 * @param opts    { budgetMs, days = 372, gateStyle, onPeriod(period, top), onAdvance(n, top, r), slowDayMs }
 * @returns       { status, reached, advances, periods[] }
 */
export async function playYear(d, opts) {
  const { budgetMs, days = 372, gateStyle = 'self', onPeriod = async () => {}, onAdvance = async () => {}, slowDayMs = 20000 } = opts
  const t0 = Date.now()
  d.deadline = t0 + budgetMs // tours and sweeps stop early when the budget is spent
  let top = await d.top()
  const start = parseDate(top.date)
  let period = null
  const periods = []
  let noMove = 0
  let recoveries = 0
  let labelMoves = 0
  let n = 0
  let status = days >= 365 ? 'completed a full year' : `played ${days} days`
  for (;;) {
    if (!d.s.alive()) {
      await d.collect('Continue')
      await d.log.add({ kind: 'crash', severity: 'critical', screen: d.screen, phase: d.phase, title: 'The app closed or the window died mid-career', key: 'app-gone', detail: `last date ${top.date}` })
      status = 'app died'
      break
    }
    const cur = parseDate(top.date)
    if (start && cur && (cur - start) / 86400000 >= days) break
    if (Date.now() - t0 > budgetMs) { status = `time budget hit at ${top.date}`; break }
    const p = yearPeriod(top)
    if (p !== period) {
      period = p
      periods.push(p)
      d.log.step(`— Reached ${p} (${top.date})`)
      try { await onPeriod(p, top) } catch (e) { d.log.step(`(period hook failed: ${String(e.message ?? e).split('\n')[0]})`) }
      if (!d.s.alive()) continue
      top = await d.top()
    }

    const before = top
    const ta = Date.now()
    const r = await d.advance({ gateStyle })
    const ms = Date.now() - ta
    const overlay = await modalState(d.win)
    const where = overlay.open ? `Overlay: ${overlay.buttons.slice(-1)[0] ?? overlay.cls}` : `${d.screen} (after Continue)`
    const { longs } = await d.collect(where)
    const worst = Math.max(0, ...longs)
    if (worst >= 5000) await d.log.add({ kind: 'long-task', severity: worst >= 15000 ? 'high' : 'medium', screen: 'Continue', phase: d.phase, title: `Main thread blocked ${(worst / 1000).toFixed(1)}s during a Continue`, key: 'longtask-continue', detail: `"${r.label}" ${before.date} → ${r.top.date}; long tasks: ${longs.join(', ')}ms`, win: d.win })
    top = r.top
    if (r.moved) {
      n++
      noMove = 0
      recoveries = 0
      labelMoves = 0
      d.log.stepAdvance(before.date, top.date, r.label)
      if (ms > slowDayMs) {
        await d.log.add({ kind: 'slow-advance', severity: ms > 3 * slowDayMs ? 'high' : 'medium', screen: 'Continue', phase: d.phase, title: `One Continue took ${(ms / 1000).toFixed(0)}s (${before.date} → ${top.date})`, key: `slow-advance ${yearPeriod(before)}`, detail: `"${r.label}" ${before.date} → ${top.date} in ${ms}ms`, win: d.win })
      }
      // What the player sees after each press (match-day frame, receipts, dashboard).
      await d.check(where, { layout: n % 4 === 0 })
      try { await onAdvance(n, top, r) } catch (e) { d.log.step(`(advance hook failed: ${String(e.message ?? e).split('\n')[0]})`) }
      continue
    }
    if (r.label) d.log.step(`Continue → ${r.label}`)
    // The Continue label moving on is progress even when the date holds:
    // deadline day's clock ("Continue to 11:30 AM" → "12:00 PM"), the July 1
    // market opening, a gate being cleared. Bounded so a flip-flop still trips.
    if (r.top.cont && r.top.cont !== before.cont && labelMoves < 60) { labelMoves++; noMove = 0; continue }
    noMove++
    if (r.stuck || noMove >= 8) {
      const m = await modalState(d.win)
      await d.log.add({
        kind: 'dead-end', severity: 'critical', screen: d.screen, phase: d.phase,
        title: `Dead end: Continue cannot advance past ${top.date} ("${top.cont}")`,
        key: `dead-end ${top.cont}`,
        detail: `Continue label: "${top.cont}" (enabled: ${top.contEnabled}); modal: ${m.open ? `${m.cls} buttons=${JSON.stringify(m.buttons)} text="${m.text.slice(0, 160)}"` : 'none'}; last thing pressed: ${r.label ?? 'nothing found to press'}`,
        win: d.win,
      })
      recoveries++
      if (recoveries > 3) { status = `dead end at ${top.date} ("${top.cont}")`; break }
      // recovery a stubborn player would try: close everything, go Home, Sim day
      await d.closeModal()
      await d.goHome()
      await d.clickFirst('.topnav button:has-text("Sim day")')
      await d.waitIdle()
      noMove = 0
      top = await d.top()
    }
  }
  return { status, reached: `${top.date} · ${top.phase}`, advances: n, periods, minutes: ((Date.now() - t0) / 60000).toFixed(1) }
}
