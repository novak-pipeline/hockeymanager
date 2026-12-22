import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { RESIGN_WINDOW_DAYS, resignWindowClock } from '@engine/league/resignWindow'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Work queue J (Max 2026-12-21): on 27 Jun the Continue label read "day 2", the
 * stage chip, the decisions header and the panel title "window day 0 of 4", and
 * the panel "July 1 arrives after 4 more presses". One clock now feeds them all.
 */

/** A career on day 0 of the June window, with one veteran's deal (not an RFA) running out. */
function atWindow(seed: number): any {
  const data = generateLeague({ seed })
  const c: any = new Career(data, seed, data.league.teams[0]!)
  const farm = c.data.teams.get(c.userTeam.affiliateId)
  for (const pid of [...c.userTeam.roster, ...(farm?.roster ?? [])]) c.data.players.get(pid).contract.yearsRemaining = 2
  const vet = c.data.players.get(c.userTeam.roster[0])
  vet.age = 32
  vet.contract.yearsRemaining = 0
  c.phase = 'offseason'
  c.offseason = { year: c.year, stage: 'resign', draft: null, faDay: 0, resignDay: 0 }
  c.devCampPending = false
  c.openResignList()
  return c
}

/** Every label on the screen that names the day, read at once. */
function labels(c: any): { cont: string; chip: string; stage: string; clock: any; title: string } {
  const dash = c.getDashboard()
  const os = c.getOffseason()
  const clock = os.resignClock
  const title = clock.camp ? 'Re-sign your players — the window opens when camp ends' : `Re-sign your players — ${clock.todayLabel}`
  return { cont: dash.continueLabel, chip: dash.offseasonStageLabel, stage: os.stageLabel, clock, title }
}

describe('re-signing window: one day count everywhere (J)', () => {
  it('the pure clock counts June 27..30 as day 1..4 and July 1 as the last day', () => {
    expect(resignWindowClock(0).todayLabel).toBe(`window day 1 of ${RESIGN_WINDOW_DAYS}`)
    expect(resignWindowClock(0).nextLabel).toBe('Continue — re-signing window, day 2')
    expect(resignWindowClock(0).pressesToJulyFirst).toBe(RESIGN_WINDOW_DAYS)
    expect(resignWindowClock(RESIGN_WINDOW_DAYS - 1).nextLabel).toBe('Continue — re-signing window, last day')
    expect(resignWindowClock(RESIGN_WINDOW_DAYS).todayLabel).toBe('last day, July 1')
    expect(resignWindowClock(RESIGN_WINDOW_DAYS).pressesToJulyFirst).toBe(0)
    // Camp comes before the window: its presses count toward July 1, and the window hasn't started.
    expect(resignWindowClock(0, 1).pressesToJulyFirst).toBe(3 + RESIGN_WINDOW_DAYS)
    expect(resignWindowClock(0, 3).nextLabel).toBe('Continue — re-signing window, day 1')
    expect(resignWindowClock(0, 3).pressesToJulyFirst).toBe(1 + RESIGN_WINDOW_DAYS)
  })

  it('Continue, the chip, the stage label, the panel title and the presses line agree on every window day', () => {
    const c = atWindow(311)
    let promised: number | null = null
    const startPresses = labels(c).clock.pressesToJulyFirst
    let pressed = 0
    for (let guard = 0; guard < 12; guard++) {
      if (c.offseason.stage !== 'resign') break
      const l = labels(c)
      const r = c.offseason.resignDay
      // Today's day, the same on every surface.
      expect(l.clock.camp).toBe(false)
      expect(l.clock.day).toBe(r + 1)
      expect(l.stage).toBe(`Re-sign your players — ${l.clock.todayLabel}`)
      expect(l.chip).toBe(`Re-signing window — ${l.clock.todayLabel.replace(/^window /, '')}`)
      expect(l.title).toContain(l.clock.todayLabel)
      expect(l.clock.pressesToJulyFirst).toBe(startPresses - pressed)
      // Yesterday's Continue promised the day we landed on.
      if (promised !== null) expect(l.clock.day).toBe(promised)
      const m = /re-signing window, day (\d+)$/.exec(l.cont)
      promised = m ? Number(m[1]) : /last day$/.test(l.cont) ? RESIGN_WINDOW_DAYS + 1 : null
      if (l.clock.pressesToJulyFirst > 0) expect(l.cont).toBe(l.clock.nextLabel)
      c.step()
      pressed++
    }
    // The presses line was true: July 1 came after exactly that many presses.
    expect(c.offseasonDateISO().slice(5)).toBe('07-01')
  })

  it('during development camp no surface counts a window day, and camp presses are in the count', () => {
    const c = atWindow(312)
    c.devCampPending = true
    expect(c.devCampInvitees().invitees.length).toBeGreaterThan(0)
    const seen: number[] = []
    for (let guard = 0; guard < 6; guard++) {
      const l = labels(c)
      if (!l.clock.camp) break
      seen.push(l.clock.campDay)
      expect(l.stage.toLowerCase()).toBe(l.clock.todayLabel.toLowerCase())
      expect(l.chip).toBe('Development camp')
      expect(l.stage).not.toMatch(/window day/)
      expect(l.cont).toBe(l.clock.nextLabel)
      expect(l.clock.pressesToJulyFirst).toBe(3 - l.clock.campDay + 1 + RESIGN_WINDOW_DAYS)
      c.step()
    }
    expect(seen).toEqual([1, 2, 3])
    const after = labels(c)
    expect(after.clock.camp).toBe(false)
    expect(after.clock.day).toBe(1)
    expect(after.clock.pressesToJulyFirst).toBe(RESIGN_WINDOW_DAYS)
  })
})
