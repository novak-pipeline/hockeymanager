/**
 * Once a draft's order is known, a pick is its slot (owner, 2026-12-06: "i
 * went from 1st 6th overall to 2nd overall just by adding in a 6th round
 * pick"; "i should see what overall the current years picks are").
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { DraftPick, TeamId } from '@domain'
import { classTiltedSlotValues, pickValue, slotMarketValue } from '@engine/league/trades'
import { Career } from './career'

type Inner = {
  offseason: { draft?: { year: number; order: DraftPick[]; selections: unknown[] } } | null
  picks: DraftPick[]
  userTeamId: TeamId
  year: number
  pickId(p: DraftPick): string
  gmRep: { contacts: unknown[] }
}
const inner = (c: Career): Inner => c as unknown as Inner

/** Play a season and stop on the draft floor, before the first pick. */
function atTheDraft(seed: number): Career {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[0]!)
  for (let i = 0; i < 3000; i++) {
    const d = c.getDashboard()
    if (d.draftPending) return c
    if (d.captainsPending) c.nameCaptainByCoach()
    const gate = c.counterOfferGate()
    if (gate) c.rejectTrade(gate.offerId)
    try { c.step() } catch { c.signEmergencyCover(); c.step() }
  }
  throw new Error('never reached the draft')
}

/** The club's own non-binding word, on a clean call log. */
function lean(c: Career, partner: TeamId, give: DraftPick[], receive: DraftPick[]): string {
  inner(c).gmRep.contacts = []
  return c.gaugeTradeInterest({
    partnerTeamId: partner as string, givePlayerIds: [], givePickIds: give.map((p) => inner(c).pickId(p)),
    receivePlayerIds: [], receivePickIds: receive.map((p) => inner(c).pickId(p)),
  }).lean
}

describe('the table', () => {
  it('is steep at the top and counts a round as a round in any size of league', () => {
    expect(slotMarketValue(1, 1, 32)).toBeCloseTo(100, 6)
    expect(slotMarketValue(1, 2, 32)).toBeCloseTo(72.69, 1)
    expect(slotMarketValue(1, 2, 32) - slotMarketValue(1, 6, 32)).toBeGreaterThan(25)
    // A 16-club league's 2nd round is still a 2nd round.
    expect(slotMarketValue(2, 1, 16)).toBeLessThan(slotMarketValue(1, 16, 16))
    expect(slotMarketValue(2, 1, 16)).toBeCloseTo(slotMarketValue(2, 2, 32), 6)
  })

  it('the class tilts a slot, never past the cap, and never out of order', () => {
    const base = Array.from({ length: 32 }, (_, i) => slotMarketValue(1, i + 1, 32))
    // Two franchise talents, then a cliff.
    const cliff = [100, 95, 40, 38, 36, ...Array.from({ length: 27 }, (_, i) => 30 - i * 0.5)]
    const tilted = classTiltedSlotValues(base, cliff)
    for (let i = 1; i < tilted.length; i++) expect(tilted[i]!).toBeLessThanOrEqual(tilted[i - 1]! + 1e-9)
    for (let i = 0; i < tilted.length; i++) {
      expect(tilted[i]! / base[i]!).toBeGreaterThanOrEqual(0.85 - 1e-9)
      expect(tilted[i]! / base[i]!).toBeLessThanOrEqual(1.15 + 1e-9)
    }
    // The gap across the cliff is wider than the table alone says.
    expect(tilted[1]! - tilted[2]!).toBeGreaterThan(base[1]! - base[2]!)
    // No class to read: the table as published.
    expect(classTiltedSlotValues(base, [])).toEqual(base)
  })
})

describe('with the order known', () => {
  const c = atTheDraft(616)
  const { draft } = inner(c).offseason!
  const order = draft!.order
  const user = inner(c).userTeamId

  it('every pick in this draft carries its overall number and its slot value', () => {
    expect(order.length).toBeGreaterThan(60)
    order.forEach((p, i) => {
      expect(p.overall).toBe(i + 1)
      expect(p.slotValue).toBeGreaterThan(0)
      expect(pickValue(p, { year: inner(c).year })).toBe(p.slotValue)
      if (i > 0) expect(p.slotValue!).toBeLessThanOrEqual(order[i - 1]!.slotValue!)
    })
    // 2nd overall against 6th is a real gap, not a rounding error.
    expect(order[1]!.slotValue! - order[5]!.slotValue!).toBeGreaterThan(20)
    // Next year's picks have no number yet.
    for (const p of inner(c).picks.filter((x) => x.year !== draft!.year)) {
      expect(p.overall).toBeUndefined()
      expect(p.slotValue).toBeUndefined()
    }
  })

  it('the trade builder shows the overall number on this year\'s picks only', () => {
    const tv = c.getTrades()
    const all = [...tv.myPicks, ...tv.partners.flatMap((p) => p.picks)]
    const thisYear = all.filter((p) => p.year === draft!.year)
    const later = all.filter((p) => p.year !== draft!.year)
    expect(thisYear.length).toBeGreaterThan(60)
    for (const p of thisYear) {
      expect(p.overall).toBeGreaterThan(0)
      expect(p.label).toMatch(new RegExp(`^${p.year} \\d(st|nd|rd|th) · \\d+(st|nd|rd|th) overall$`))
    }
    for (const p of later) {
      expect(p.overall).toBeUndefined()
      expect(p.label).not.toMatch(/overall/)
    }
    expect(all.find((p) => p.overall === 2)!.label).toMatch(/· 2nd overall$/)
    expect(all.find((p) => p.overall === 11)!.label).toMatch(/· 11th overall$/)
    // And in the deal balance rows.
    const mine = tv.myPicks.find((p) => p.year === draft!.year)
    const theirs = tv.partners[0]!.picks.find((p) => p.year === draft!.year)
    if (mine && theirs) {
      const d = c.evaluateTradeDraft({ partnerTeamId: tv.partners[0]!.teamId, givePlayerIds: [], givePickIds: [mine.id], receivePlayerIds: [], receivePickIds: [theirs.id] })
      expect(d.give[0]!.name).toMatch(/overall$/)
      expect(d.give[0]!.overall).toBe(mine.overall)
      expect(d.receive[0]!.name).toMatch(/overall$/)
    }
  })

  it('6th overall plus a 6th-rounder for 2nd overall is refused by every club; the fair price is taken', () => {
    const second = order[1]!
    const sixth = order[5]!
    const sixthRounder = order.find((p) => p.round === 6)!
    const sweeteners = [order[11]!, order[19]!, order[25]!, order[33]!]
    const hold = [sixth, sixthRounder, ...sweeteners]
    const before = hold.map((p) => p.ownerTeamId)
    const secondOwner = second.ownerTeamId
    for (const p of hold) p.ownerTeamId = user
    let clubs = 0
    const prices: number[] = []
    try {
      for (const club of (c.getTrades().partners.map((p) => p.teamId as TeamId))) {
        second.ownerTeamId = club
        clubs++
        // The owner's trade: a 6th-round pick does not bridge four slots at the top.
        expect(['cool', 'blocked'], `${club as string}`).toContain(lean(c, club, [sixth, sixthRounder], [second]))
        // Pay the gap in real picks and it is a deal.
        const give = [sixth]
        let took = lean(c, club, give, [second]) === 'warm'
        for (const s of sweeteners) {
          if (took) break
          give.push(s)
          took = lean(c, club, give, [second]) === 'warm'
        }
        expect(took, `${club as string} would not take 6th overall and ${give.length - 1} more picks`).toBe(true)
        prices.push(give.reduce((n, p) => n + p.slotValue!, 0) / second.slotValue!)
      }
    } finally {
      hold.forEach((p, i) => { p.ownerTeamId = before[i]! })
      second.ownerTeamId = secondOwner
    }
    expect(clubs).toBeGreaterThan(8)
    // A fair price by the table: more than the pick is worth, not twice it.
    for (const r of prices) {
      expect(r).toBeGreaterThan(1)
      expect(r).toBeLessThan(1.6)
    }
  })

  it('a selection renumbers nothing and revalues what is left', () => {
    const c2 = atTheDraft(909)
    const d2 = inner(c2).offseason!.draft!
    const third = d2.order[2]!
    c2.simNextPick()
    if (d2.selections.length === 0) return // the GM held the first pick on this seed
    expect(third.overall).toBe(3)
    expect(third.slotValue).toBeGreaterThan(0)
    expect(d2.order[0]!.overall === undefined || d2.order[0]!.overall === 1).toBe(true)
  })
})

describe('before the order is known', () => {
  it('a pick is valued by projection and carries no number', () => {
    const data = generateLeague({ seed: 616 })
    const c = new Career(data, 616, data.league.teams[0]!)
    for (const p of c.getTrades().myPicks) {
      expect(p.overall).toBeUndefined()
      expect(p.label).not.toMatch(/overall/)
    }
  })
})
