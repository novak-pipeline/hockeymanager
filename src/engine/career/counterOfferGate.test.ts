/**
 * The counter-offer gate (owner, 2026-12-06): "if a team sends a trade counter
 * offer, it should forbid you from simming forward."
 *
 * A rival's answer to an offer the GM made himself holds the calendar until he
 * answers it. Driven through the real Career API: a real counter, the real
 * dashboard flag, the shell's own routing law, and every way out.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { playerValue } from '@engine/league/trades'
import { routeContinue } from './beatGates'
import { Career } from './career'

/** Send a package that draws a counter and run the days until it lands. */
function careerWithCounter(seed: number): { c: Career; offerId: string; partnerId: string } | null {
  const data = generateLeague({ seed })
  const userId = data.league.teams[0]!
  const c = new Career(data, seed, userId)
  c.startAtOffseason()
  const mine = data.teams.get(userId)!.roster.map((id) => data.players.get(id)!)
    .filter((p) => p && !p.contract.noTradeClause && p.injuryStatus === null)
  for (const pid of data.league.teams) {
    if (pid === userId) continue
    for (const R of data.teams.get(pid)!.roster.map((id) => data.players.get(id)!).filter(Boolean)) {
      if (R.contract.noTradeClause || R.injuryStatus !== null) continue
      const rv = playerValue(R)
      for (const give of mine) {
        const v = playerValue(give)
        if (v < rv * 0.85 || v > rv * 1.15) continue
        const proposal = { partnerTeamId: pid as string, givePlayerIds: [give.id as string], givePickIds: [], receivePlayerIds: [R.id as string], receivePickIds: [] }
        // A lab instrument, not a GM: clear the call log between reads.
        ;(c as unknown as { gmRep: { contacts: unknown[] } }).gmRep.contacts = []
        if (c.gaugeTradeInterest(proposal).lean !== 'tepid') continue
        if (c.proposeTrade(proposal).verdict !== 'pending') continue
        for (let g = 0; g < 6 && !c.counterOfferGate(); g++) c.advanceOffseason()
        const gate = c.counterOfferGate()
        if (gate) return { c, offerId: gate.offerId, partnerId: gate.partnerTeamId }
        return null
      }
    }
  }
  return null
}

function firstWithCounter(): { c: Career; offerId: string; partnerId: string } {
  for (const seed of [4242, 3131, 909, 55, 616, 71, 808]) {
    const got = careerWithCounter(seed)
    if (got) return got
  }
  throw new Error('no seed produced a counter-offer')
}

describe('a pending counter-offer stops the sim', () => {
  it('flags the dashboard, routes Continue to the trade desk, and refuses every way of advancing', () => {
    const { c, offerId } = firstWithCounter()
    const d = c.getDashboard()
    expect(d.counterOfferGate).toMatch(/waiting on your answer to his counter-offer/)
    expect(d.continueLabel).toBe('Continue — answer the counter-offer')
    // The counter is on the desk to be answered, and says the calendar waits.
    const card = c.getTrades().incoming.find((o) => o.offerId === offerId)!
    expect(card.counter).toBe(true)
    expect(card.expiryLabel).toMatch(/waits on your answer/)

    // The shell's own law: a hard gate that points at the trade desk.
    const away = routeContinue({ dashboard: d, screen: 'dashboard', lastRoute: null })
    expect(away).toMatchObject({ kind: 'hardGate', screen: 'trades', alreadyThere: false })
    const there = routeContinue({ dashboard: d, screen: 'trades', lastRoute: null })
    expect(there).toMatchObject({ kind: 'hardGate', screen: 'trades', alreadyThere: true })
    if (there.kind === 'hardGate') expect(there.message).toBe(d.counterOfferGate)

    // The engine is the backstop: Continue, Sim day, +7d and To game all refuse.
    const before = JSON.stringify([d.day, d.date, d.phase])
    expect(() => c.step()).toThrow(/counter-offer/)
    expect(() => c.advance(1)).toThrow(/counter-offer/)
    expect(() => c.advance(7)).toThrow(/counter-offer/)
    expect(() => c.advanceToNextGame()).toThrow(/counter-offer/)
    const after = c.getDashboard()
    expect(JSON.stringify([after.day, after.date, after.phase])).toBe(before)
  })

  it('declining it lets the calendar move', () => {
    const { c, offerId } = firstWithCounter()
    c.rejectTrade(offerId)
    expect(c.counterOfferGate()).toBeNull()
    expect(c.getDashboard().counterOfferGate).toBeUndefined()
    expect(() => c.step()).not.toThrow()
  })

  it('accepting it lets the calendar move', () => {
    const { c, offerId } = firstWithCounter()
    const card = c.getTrades().incoming.find((o) => o.offerId === offerId)!
    if (card.blockedReason) return // cap-blocked on this seed: declining is covered above
    expect(c.acceptTrade(offerId).ok).toBe(true)
    expect(c.counterOfferGate()).toBeNull()
    expect(() => c.step()).not.toThrow()
  })

  it('a new offer to the same club is an answer', () => {
    const { c, offerId, partnerId } = firstWithCounter()
    const card = c.getTrades().incoming.find((o) => o.offerId === offerId)!
    // Send his own counter back to him as our offer: it supersedes his paper.
    c.proposeTrade({
      partnerTeamId: partnerId,
      givePlayerIds: card.give.players.map((p) => p.playerId),
      givePickIds: card.give.picks.map((p) => p.id),
      receivePlayerIds: card.receive.players.map((p) => p.playerId),
      receivePickIds: card.receive.picks.map((p) => p.id),
    })
    expect(c.getTrades().incoming.some((o) => o.offerId === offerId)).toBe(false)
  })

  it('an offer a rival opens on his own is not this gate', () => {
    const data = generateLeague({ seed: 5 })
    const c = new Career(data, 5, data.league.teams[0]!)
    for (let i = 0; i < 60; i++) {
      if (c.getDashboard().captainsPending) c.nameCaptainByCoach()
      c.step()
      // Their calls are the AGM's to pass on when simmed past; never a hard stop.
      expect(c.counterOfferGate()).toBeNull()
    }
  })
})

describe('a pending counter-offer survives save and load (playtest 2026-12-14 #5)', () => {
  it('the counter, its gate and its offer come back after a round trip', () => {
    const { c, offerId } = firstWithCounter()
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-12-14T00:00:00Z')))
    const back = Career.fromSnapshot(snap)
    const gate = back.counterOfferGate()
    expect(gate?.offerId).toBe(offerId)
    expect(back.getDashboard().counterOfferGate).toMatch(/counter-offer/)
    expect(back.getTrades().incoming.some((o) => o.offerId === offerId)).toBe(true)
  }, 120_000)
})
