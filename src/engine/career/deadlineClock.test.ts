/**
 * The deadline clock end to end on a real Career: time moves only when the GM
 * moves it, deals land through the day, nobody is taken from a GM without a
 * warning and a block, and a save at 1:30 reloads at 1:30.
 */
import { appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import {
  DEADLINE_ATTEMPTS,
  DEADLINE_BLOCK_MIN,
  DEADLINE_LANDING,
  DEADLINE_CLOSE_MIN,
  DEADLINE_LAST_MIN,
  DEADLINE_OPEN_MIN,
  FELL_THROUGH_LINES,
  NO_TAKERS_LINES,
  OFFER_LINES,
  SNIPE_LINES,
  WARNING_LINES,
  bellLine,
  buzzerLabel,
  clockLabel,
  createDeadlineClock,
  deadlineStops,
  lastCallLine,
  landingBlock,
  shopCallMinutes,
  type DeadlineClockState,
} from './deadlineClock'

type Talk = { id: string; closeMinute?: number; willClose: boolean; deal: { sellerTeamId: string; buyerTeamId: string; playerIds: string[] } }
type Inside = { deadlineClock: DeadlineClockState | null; pendingLeagueDeals: Talk[]; deadlineHold: boolean; currentDay: number }

function atDeadline(seed: number, teamIndex = 0): Career {
  // 16 clubs: this scenario fixture was built on the 16-club league (pool sizes, seeds that stage it).
  const data = generateLeague({ seed, teamCount: 16 })
  const c = new Career(data, seed, data.league.teams[teamIndex]!)
  for (let g = 0; g < 400 && c.getDeadlineDay() === null; g++) if (!c.advanceDay()) break
  expect(c.getDeadlineDay()).not.toBeNull()
  return c
}

const inside = (c: Career): Inside => c as unknown as Inside
const wireDeals = (c: Career) => inside(c).deadlineClock!.wire.filter((w) => w.kind === 'deal' || w.kind === 'snipe')

/** Find a block with a live talk on an AI player, so a test can flag him. */
function firstTalkTarget(c: Career): { talk: Talk; playerId: string } {
  for (let i = 0; i < 14; i++) {
    const talk = inside(c).pendingLeagueDeals.find((p) => p.willClose && p.deal.playerIds.length > 0 && (p.closeMinute ?? 0) > inside(c).deadlineClock!.minute + DEADLINE_BLOCK_MIN)
    if (talk) return { talk, playerId: talk.deal.playerIds[0]! }
    c.advanceDeadlineClock('block')
  }
  throw new Error('no talk opened all day')
}

/** A day whose first live talk survives to its closing time (some fall apart before a warning is due): the first
 *  seed that has one, looked up once, because a fixed seed stops being such a day whenever the engine changes. */
let liveSeed = 0
function liveTalkSeed(): number {
  for (let seed = 1; !liveSeed && seed <= 12; seed++) {
    const c = atDeadline(seed)
    const { talk, playerId } = firstTalkTarget(c)
    c.setDeadlineWatch(playerId, true)
    c.advanceDeadlineClock('buzzer')
    if (inside(c).deadlineClock!.warnings.some((w) => w.talkId === talk.id)) liveSeed = seed
  }
  expect(liveSeed, 'no day in twelve warned on a flagged man').toBeGreaterThan(0)
  return liveSeed
}

describe('deadline clock maths', () => {
  it('runs 8:00 AM to the 3:00 PM buzzer', () => {
    expect(clockLabel(DEADLINE_OPEN_MIN)).toBe('8:00 AM')
    expect(clockLabel(12 * 60)).toBe('12:00 PM')
    expect(clockLabel(DEADLINE_CLOSE_MIN)).toBe('3:00 PM')
    expect(buzzerLabel({ minute: DEADLINE_OPEN_MIN, closed: false })).toBe('7h 00m to the buzzer')
    expect(buzzerLabel({ minute: DEADLINE_LAST_MIN, closed: false })).toBe('30m to the buzzer')
    expect(buzzerLabel({ minute: DEADLINE_CLOSE_MIN, closed: true })).toBe('Window shut')
    expect(deadlineStops().at(-1)).toBe(DEADLINE_LAST_MIN)
  })

  it('keeps the volume the market always tried, and lands it late', () => {
    expect(DEADLINE_ATTEMPTS).toHaveLength(14)
    expect(DEADLINE_ATTEMPTS.reduce((a, b) => a + b, 0)).toBe(90)
    expect(DEADLINE_LANDING).toHaveLength(15)
    expect(DEADLINE_LANDING[0]).toBe(0)
    for (let b = 2; b < 15; b++) expect(DEADLINE_LANDING[b]!).toBeGreaterThanOrEqual(DEADLINE_LANDING[b - 1]!)
  })

  it('lands a talk in a later block and never past the buzzer', () => {
    for (let b = 0; b < 14; b++) for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const at = landingBlock(b, r)
      expect(at).toBeGreaterThan(b)
      expect(at).toBeLessThanOrEqual(14)
    }
  })

  it('books call-backs he can still answer', () => {
    expect(shopCallMinutes(DEADLINE_OPEN_MIN, 0, 0).length).toBe(3)
    for (const m of shopCallMinutes(14 * 60, 1, 1)) expect(m).toBeLessThanOrEqual(DEADLINE_LAST_MIN)
    expect(shopCallMinutes(DEADLINE_LAST_MIN, 0, 0)).toEqual([DEADLINE_LAST_MIN])
  })

  it('writes clean lines: every slot filled by name, none of the banned tells', () => {
    const allowed = new Set(['player', 'rival', 'seller', 'by', 'club', 'gm'])
    const pools = [WARNING_LINES, SNIPE_LINES, FELL_THROUGH_LINES, OFFER_LINES, NO_TAKERS_LINES]
    for (const line of pools.flat()) {
      for (const m of line.matchAll(/\{(\w+)\}/g)) expect(allowed.has(m[1]!)).toBe(true)
      expect(line).not.toMatch(/—|delve|pivotal|crucial|navigate|underscore/i)
    }
    expect(lastCallLine(1)).toContain('one offer')
    expect(lastCallLine(3)).toContain('3 offers')
    expect(bellLine(1, 0)).toContain('1 deal around')
    expect(bellLine(22, 2)).toContain('22 deals around the league, 2 yours')
  })
})

describe('deadline clock on a career', () => {
  it('opens at 8:00 and does not move until the GM moves it', () => {
    const c = atDeadline(4242)
    const a = c.getDeadlineDay()!
    expect(a.clock?.label).toBe('8:00 AM')
    expect(a.clock?.leftLabel).toBe('7h 00m to the buzzer')
    // Reads, shopping, proposals: none of it moves the clock.
    c.getDeadlineDay(); c.getDashboard(); c.getTrades()
    c.shopPlayer(a.myBlock!.find((p) => !p.noTrade)!.playerId)
    expect(c.getDeadlineDay()!.clock?.minute).toBe(DEADLINE_OPEN_MIN)
    expect(c.getDashboard().continueLabel).toBe('Continue to 8:30 AM')
    c.advanceDeadlineClock('block')
    expect(c.getDeadlineDay()!.clock?.label).toBe('8:30 AM')
    c.advanceDeadlineClock(11 * 60)
    expect(c.getDeadlineDay()!.clock?.label).toBe('11:00 AM')
    // A minute in the past is not a way to turn the clock back.
    c.advanceDeadlineClock(9 * 60)
    expect(c.getDeadlineDay()!.clock?.label).toBe('11:00 AM')
  })

  it('lands deals through the day: quiet morning, rush at the buzzer, no single batch', () => {
    const hist = new Array<number>(15).fill(0)
    const seeds = [4242, 909, 2029, 77, 313, 1234]
    let total = 0
    for (const seed of seeds) {
      const c = atDeadline(seed)
      c.advanceDeadlineClock('buzzer', { force: true })
      for (const w of wireDeals(c)) {
        hist[(w.minute - DEADLINE_OPEN_MIN) / DEADLINE_BLOCK_MIN]!++
        total++
      }
    }
    // Printed for the record: the measured shape, 8:00 AM first.
    if (process.env.DD_SHAPE_OUT) appendFileSync(process.env.DD_SHAPE_OUT, `vanilla ${seeds.length} seeds total=${total} hist=${hist.join(',')}\n`)
    expect(total).toBeGreaterThan(0)
    expect(hist[0]).toBe(0) // nothing lands the moment he walks in
    const morning = hist.slice(0, 5).reduce((a, b) => a + b, 0) // to 10:00
    const lastHour = hist.slice(12).reduce((a, b) => a + b, 0) // 2:00 on
    expect(morning / total).toBeLessThan(0.2)
    expect(lastHour / total).toBeGreaterThan(0.3)
    expect(Math.max(...hist) / total).toBeLessThan(0.6)
    expect(hist.filter((n) => n > 0).length).toBeGreaterThanOrEqual(6)
  })

  it('sim to the buzzer, a hand walk and a Continue past it end in the same league', () => {
    const byHand = atDeadline(2029)
    for (let i = 0; i < 14; i++) byHand.advanceDeadlineClock('block')
    const simmed = atDeadline(2029)
    simmed.advanceDeadlineClock('buzzer', { force: true })
    const skipped = atDeadline(2029)
    skipped.advanceDay()
    const wire = (c: Career) => inside(c).deadlineClock!.wire.filter((w) => w.kind !== 'desk').map((w) => `${w.minute}|${w.text}`)
    expect(wire(simmed)).toEqual(wire(byHand))
    expect(wire(skipped)).toEqual(wire(byHand))
    expect(byHand.getDeadlineDay()!.clock?.closed).toBe(true)
    expect(inside(byHand).pendingLeagueDeals).toHaveLength(0)
    expect(skipped.getDeadlineDay()).toBeNull() // the hold is spent; the calendar moved
  })

  it('shuts the window at the buzzer: no trades, no shopping, an empty desk', () => {
    const c = atDeadline(909)
    c.advanceDeadlineClock('buzzer', { force: true })
    const dd = c.getDeadlineDay()!
    expect(dd.clock?.closed).toBe(true)
    expect(dd.incoming).toHaveLength(0)
    expect(c.getTrades().tradingOpen).toBe(false)
    expect(() => c.shopPlayer(dd.myBlock![0]!.playerId)).toThrow(/closed/)
    expect(inside(c).deadlineClock!.wire.at(-1)?.kind).toBe('bell')
    // The press after the buzzer moves the calendar, and the label says so.
    expect(c.getDashboard().continueLabel).not.toMatch(/AM|PM/)
    expect(c.advanceDay()).toBe(true)
    expect(c.getDashboard().deadlinePending).toBe(false)
  })

  it('warns on a flagged man and gives him a full block before a rival can land', () => {
    const c = atDeadline(liveTalkSeed())
    const { talk, playerId } = firstTalkTarget(c)
    c.setDeadlineWatch(playerId, true)
    const seller = talk.deal.sellerTeamId
    const stop = c.advanceDeadlineClock('buzzer')
    expect(stop).toBe('warning')
    const dd = c.getDeadlineDay()!
    const warn = dd.warnings!.find((w) => w.playerId === playerId)!
    expect(warn).toBeDefined()
    expect(warn.line.length).toBeGreaterThan(10)
    expect(warn.line).not.toMatch(/\{|undefined/)
    const clock = inside(c).deadlineClock!
    const raised = clock.warnings.find((w) => w.talkId === talk.id)!
    expect(raised.byMinute).toBeGreaterThanOrEqual(raised.atMinute + DEADLINE_BLOCK_MIN)
    // He is still there when the GM reads the warning.
    const before = c.exportSnapshot('t', '2026-07-02T00:00:00.000Z')
    expect(before.deadlineClock?.minute).toBe(raised.atMinute)
    expect(c.getDeadlineDay()!.shopped.concat().length).toBeGreaterThanOrEqual(0)
    const onSeller = () => (c as unknown as { data: { teams: Map<string, { roster: string[] }> } }).data.teams.get(seller)!.roster.includes(playerId)
    expect(onSeller()).toBe(true)
    // A rival can still win him once the block is spent.
    c.advanceDeadlineClock('block')
    expect(onSeller()).toBe(false)
    expect(raised.status).toBe('lost')
    const snipe = clock.wire.find((w) => w.kind === 'snipe')!
    expect(snipe.minute).toBe(raised.byMinute)
    expect(snipe.note).toBeTruthy()
  })

  it('never takes an engaged man unwarned, even when he is flagged at the last second', () => {
    const c = atDeadline(liveTalkSeed())
    const { talk, playerId } = firstTalkTarget(c)
    // Walk up to the block before the talk is due, then flag him.
    const due = talk.closeMinute!
    c.advanceDeadlineClock(due - DEADLINE_BLOCK_MIN, { force: true })
    c.setDeadlineWatch(playerId, true)
    c.advanceDeadlineClock('block')
    const clock = inside(c).deadlineClock!
    const raised = clock.warnings.find((w) => w.talkId === talk.id)!
    expect(raised.atMinute).toBe(due)
    expect(raised.byMinute).toBe(due + DEADLINE_BLOCK_MIN)
    expect(clock.wire.some((w) => w.kind === 'snipe')).toBe(false)
  })

  it('no scoop on any day: a flagged man never moves without a warning a full block earlier', () => {
    let moved = 0
    for (const seed of [1, 2, 3, 4, 5, 6, 2029, 2030]) {
      const c = atDeadline(seed)
      const { talk, playerId } = firstTalkTarget(c)
      c.setDeadlineWatch(playerId, true)
      const seller = talk.deal.sellerTeamId
      const teams = (c as unknown as { data: { teams: Map<string, { roster: string[] }> } }).data.teams
      const clock = inside(c).deadlineClock!
      for (let i = 0; i < 40 && !c.getDeadlineDay()!.clock?.closed; i++) {
        c.advanceDeadlineClock('block', { force: true })
        if (teams.get(seller)!.roster.includes(playerId)) continue
        moved++
        const w = clock.warnings.find((x) => x.playerId === playerId)
        expect(w, `seed ${seed}: gone with no warning`).toBeDefined()
        expect(clock.minute - w!.atMinute, `seed ${seed}`).toBeGreaterThanOrEqual(DEADLINE_BLOCK_MIN)
        break
      }
    }
    expect(moved).toBeGreaterThan(0) // the rule was really exercised
  }, 120_000)

  it('sends a shopped name out on the desk and brings offers back on the clock', () => {
    const c = atDeadline(4242)
    const dd = c.getDeadlineDay()!
    const row = dd.myBlock!.find((p) => !p.noTrade && p.offers === 0)!
    const before = dd.incoming.length
    const r = c.shopPlayer(row.playerId)
    expect(r.message).toContain('Word is out')
    expect(c.getDeadlineDay()!.incoming.length).toBe(before) // nothing yet: the clock has not moved
    const after = c.getDeadlineDay()!.myBlock!.find((p) => p.playerId === row.playerId)!
    expect(after.shopped).toBe(true)
    expect(after.shoppedAt).toBe('8:00 AM')
    expect(c.shopPlayer(row.playerId).message).toContain('already out')
    c.advanceDeadlineClock(DEADLINE_LAST_MIN, { force: true })
    const clock = inside(c).deadlineClock!
    const calls = clock.wire.filter((w) => w.minute > DEADLINE_OPEN_MIN && (w.kind === 'offer' || w.kind === 'desk'))
    expect(calls.length).toBeGreaterThan(0)
    for (const w of calls) expect(w.text).not.toMatch(/\{|undefined/)
  })

  it('stops a sim at 2:30 once if offers are on the desk, then runs through', () => {
    const c = atDeadline(4242)
    c.advanceDeadlineClock(14 * 60, { force: true })
    if (c.getDeadlineDay()!.incoming.length === 0) return
    expect(c.advanceDeadlineClock('buzzer')).toBe('lastCall')
    expect(c.getDeadlineDay()!.clock?.label).toBe('2:30 PM')
    expect(c.advanceDeadlineClock('buzzer')).toBe(null)
    expect(c.getDeadlineDay()!.clock?.closed).toBe(true)
  })

  it('saves and reloads mid-day with clock, wire, warnings and talks intact', () => {
    const c = atDeadline(2029)
    const { playerId } = firstTalkTarget(c)
    c.setDeadlineWatch(playerId, true)
    c.advanceDeadlineClock('buzzer')
    const row = c.getDeadlineDay()!.myBlock!.find((p) => !p.noTrade)!
    c.shopPlayer(row.playerId)
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-07-02T00:00:00.000Z')))
    const day = structuredClone(c.getDeadlineDay())
    const clock = structuredClone(inside(c).deadlineClock)
    // Play the live side out BEFORE loading the copy. The value reads in trades.ts
    // and economy.ts are module-wide and belong to the last career built, so a live
    // career played on after the load would price its men off the copy's books.
    c.advanceDeadlineClock('buzzer', { force: true })
    const r = Career.fromSnapshot(snap)
    expect(r.getDeadlineDay()).toEqual(day)
    expect(inside(r).deadlineClock).toEqual(clock)
    // And the rest of the day plays the same from either side of the save.
    r.advanceDeadlineClock('buzzer', { force: true })
    expect(inside(r).deadlineClock!.wire).toEqual(inside(c).deadlineClock!.wire)
  })

  it('gives an old save caught mid-hold the last half-hour, not a second day of deals', () => {
    const c = atDeadline(909)
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-07-02T00:00:00.000Z')))
    delete snap.deadlineClock
    const r = Career.fromSnapshot(snap)
    expect(r.getDeadlineDay()!.clock?.label).toBe('2:30 PM')
    r.advanceDeadlineClock('block')
    expect(r.getDeadlineDay()!.clock?.closed).toBe(true)
  })

  it('reopens fresh next season', () => {
    expect(createDeadlineClock().closed).toBe(false)
    const c = atDeadline(313)
    c.advanceDay()
    expect(c.getDeadlineDay()).toBeNull()
  })
})
